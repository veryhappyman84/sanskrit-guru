-- =============================================================================
-- A01-009: durable, idempotent learning events (groundwork for Stage 02 sync).
--
-- Clients never write progress tables directly. Every learning action is sent as an
-- event with a client-generated id (UUID) through record_learning_event(). The
-- event is stored under (user_id, event_id); a replay of the same id is answered
-- "duplicate" and changes nothing. Event row and effects are written in one
-- transaction, under a per-user row lock, so concurrent replays apply once.
--
-- Reset / stale devices (D02.6): profiles.progress_epoch is bumped by a reset.
-- Events carry the epoch the device knew; events from an older epoch are recorded
-- as "stale" and not applied, so a stale device cannot restore reset progress.
--
-- Progress stays self-reported learning data, not evidence for certificates,
-- rankings or rewards. No XP is awarded here.
-- =============================================================================

create type public.learning_event_kind as enum (
  'symbol_learned', 'symbol_unlearned', 'quiz_completed', 'flashcard_reviewed', 'writing_practiced', 'progress_reset'
);

alter table public.profiles add column progress_epoch int not null default 0 check (progress_epoch >= 0);

-- Content ids of the Academy are code-level keys (e.g. "c-ka", "l03-velars").
create domain public.academy_key as text check (value ~ '^[a-z0-9][a-z0-9-]{0,39}$');

create table public.learning_events (
  user_id uuid not null references public.profiles (id) on delete cascade,
  event_id uuid not null,
  kind public.learning_event_kind not null,
  epoch int not null check (epoch >= 0),
  payload jsonb not null,
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  outcome text not null check (outcome in ('applied', 'stale')),
  primary key (user_id, event_id)
);

create table public.learner_symbols (
  user_id uuid not null references public.profiles (id) on delete cascade,
  symbol_id public.academy_key not null,
  learned boolean not null,
  -- Last-writer-wins by (occurred_at, event_id), independent of arrival order.
  changed_at timestamptz not null,
  changed_by_event uuid not null,
  primary key (user_id, symbol_id)
);

create table public.learner_lessons (
  user_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id public.academy_key not null,
  -- Durable completion evidence (A01-007): the first passing attempt, never trimmed.
  quiz_event_id uuid not null,
  score smallint not null check (score between 80 and 100),
  completed_at timestamptz not null,
  primary key (user_id, lesson_id)
);

create table public.learner_quiz_attempts (
  user_id uuid not null references public.profiles (id) on delete cascade,
  event_id uuid not null,
  lesson_id public.academy_key,
  exercise_type text not null check (exercise_type ~ '^[a-z_]{1,40}$'),
  total smallint not null check (total between 1 and 50),
  correct smallint not null check (correct >= 0 and correct <= total),
  score smallint not null check (score = round(correct * 100.0 / total)),
  occurred_at timestamptz not null,
  primary key (user_id, event_id),
  check (lesson_id is null or total = 10)
);
create index learner_quiz_attempts_recent on public.learner_quiz_attempts (user_id, occurred_at desc);

create table public.learner_symbol_stats (
  user_id uuid not null references public.profiles (id) on delete cascade,
  symbol_id public.academy_key not null,
  mistakes int not null default 0 check (mistakes >= 0),
  writing_practice int not null default 0 check (writing_practice >= 0),
  flashcard_box smallint check (flashcard_box between 1 and 5),
  flashcard_reviews int not null default 0 check (flashcard_reviews >= 0),
  primary key (user_id, symbol_id)
);

-- ---------------------------------------------------------------------------
-- Privileges: read own rows only; no direct writes by clients.
-- ---------------------------------------------------------------------------
revoke all on public.learning_events, public.learner_symbols, public.learner_lessons,
  public.learner_quiz_attempts, public.learner_symbol_stats from public, anon, authenticated;
grant select on public.learning_events, public.learner_symbols, public.learner_lessons,
  public.learner_quiz_attempts, public.learner_symbol_stats to authenticated;

alter table public.learning_events       enable row level security;
alter table public.learner_symbols       enable row level security;
alter table public.learner_lessons       enable row level security;
alter table public.learner_quiz_attempts enable row level security;
alter table public.learner_symbol_stats  enable row level security;

create policy learning_events_own       on public.learning_events       for select to authenticated using (user_id = auth.uid());
create policy learner_symbols_own       on public.learner_symbols       for select to authenticated using (user_id = auth.uid());
create policy learner_lessons_own       on public.learner_lessons       for select to authenticated using (user_id = auth.uid());
create policy learner_quiz_attempts_own on public.learner_quiz_attempts for select to authenticated using (user_id = auth.uid());
create policy learner_symbol_stats_own  on public.learner_symbol_stats  for select to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- record_learning_event: the only write path for learner progress.
-- Returns 'applied', 'duplicate' or 'stale'. Raises 22023 for invalid events,
-- 23505 when an event id is reused with different content, 28000 without a user.
-- ---------------------------------------------------------------------------
create function public.record_learning_event(
  p_event_id uuid,
  p_kind public.learning_event_kind,
  p_epoch int,
  p_occurred_at timestamptz,
  p_payload jsonb
) returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  cur_epoch int;
  existing public.learning_events;
  v_symbol text;
  v_lesson text;
  v_total int;
  v_correct int;
  v_score int;
  v_mistakes jsonb;
  m text;
  v_knew boolean;
begin
  if uid is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  if p_event_id is null or p_kind is null or p_epoch is null or p_occurred_at is null or p_payload is null
     or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'invalid event' using errcode = '22023';
  end if;
  if octet_length(p_payload::text) > 8192 then
    raise exception 'event payload too large' using errcode = '22023';
  end if;
  -- Timestamp policy (A01-008): same bounds as the client (5 minutes clock skew).
  if p_occurred_at > now() + interval '5 minutes' or p_occurred_at < timestamptz '2026-01-01 00:00:00+00' then
    raise exception 'event timestamp outside the accepted range' using errcode = '22023';
  end if;

  -- Serialize all events of this user (concurrent replays, reset vs. writes).
  select progress_epoch into cur_epoch from public.profiles where id = uid for update;
  if not found then
    raise exception 'profile not found' using errcode = '28000';
  end if;

  select * into existing from public.learning_events where user_id = uid and event_id = p_event_id;
  if found then
    if existing.kind <> p_kind or existing.payload <> p_payload or existing.epoch <> p_epoch
       or existing.occurred_at <> p_occurred_at then
      raise exception 'event id reused with different content' using errcode = '23505';
    end if;
    return 'duplicate';
  end if;

  if p_epoch > cur_epoch then
    raise exception 'unknown progress epoch' using errcode = '22023';
  end if;

  -- Validate the payload for every kind before deciding stale vs. applied.
  case p_kind
    when 'symbol_learned', 'symbol_unlearned', 'writing_practiced' then
      v_symbol := p_payload ->> 'symbolId';
      if v_symbol is null or v_symbol !~ '^[a-z0-9][a-z0-9-]{0,39}$' or (select count(*) from jsonb_object_keys(p_payload)) <> 1 then
        raise exception 'invalid event payload' using errcode = '22023';
      end if;
    when 'flashcard_reviewed' then
      v_symbol := p_payload ->> 'symbolId';
      if v_symbol is null or v_symbol !~ '^[a-z0-9][a-z0-9-]{0,39}$' or jsonb_typeof(p_payload -> 'knew') <> 'boolean'
         or (select count(*) from jsonb_object_keys(p_payload)) <> 2 then
        raise exception 'invalid event payload' using errcode = '22023';
      end if;
      v_knew := (p_payload ->> 'knew')::boolean;
    when 'quiz_completed' then
      if jsonb_typeof(p_payload -> 'total') <> 'number' or jsonb_typeof(p_payload -> 'correct') <> 'number'
         or jsonb_typeof(p_payload -> 'score') <> 'number' or jsonb_typeof(p_payload -> 'mistakes') <> 'array'
         or jsonb_typeof(p_payload -> 'exerciseType') <> 'string'
         or (p_payload ? 'lessonId' and jsonb_typeof(p_payload -> 'lessonId') not in ('string', 'null'))
         or (select count(*) from jsonb_object_keys(p_payload) k where k not in ('lessonId', 'exerciseType', 'total', 'correct', 'score', 'mistakes')) > 0 then
        raise exception 'invalid event payload' using errcode = '22023';
      end if;
      v_lesson := p_payload ->> 'lessonId';
      v_total := (p_payload ->> 'total')::numeric;
      v_correct := (p_payload ->> 'correct')::numeric;
      v_score := (p_payload ->> 'score')::numeric;
      v_mistakes := p_payload -> 'mistakes';
      if (p_payload ->> 'total')::numeric <> v_total or (p_payload ->> 'correct')::numeric <> v_correct
         or (p_payload ->> 'score')::numeric <> v_score
         or v_total not between 1 and 50 or v_correct not between 0 and v_total
         or v_score <> round(v_correct * 100.0 / v_total)
         or (v_lesson is not null and (v_lesson !~ '^[a-z0-9][a-z0-9-]{0,39}$' or v_total <> 10))
         or (p_payload ->> 'exerciseType') !~ '^[a-z_]{1,40}$'
         or jsonb_array_length(v_mistakes) <> v_total - v_correct
         or exists (select 1 from jsonb_array_elements(v_mistakes) e
                     where jsonb_typeof(e) <> 'string' or (e #>> '{}') !~ '^[a-z0-9][a-z0-9-]{0,39}$') then
        raise exception 'invalid quiz result' using errcode = '22023';
      end if;
    when 'progress_reset' then
      if p_payload <> '{}'::jsonb then
        raise exception 'invalid event payload' using errcode = '22023';
      end if;
  end case;

  if p_epoch < cur_epoch then
    -- From a device that has not seen the latest reset: keep it for idempotency, apply nothing.
    insert into public.learning_events (user_id, event_id, kind, epoch, payload, occurred_at, outcome)
    values (uid, p_event_id, p_kind, p_epoch, p_payload, p_occurred_at, 'stale');
    return 'stale';
  end if;

  insert into public.learning_events (user_id, event_id, kind, epoch, payload, occurred_at, outcome)
  values (uid, p_event_id, p_kind, p_epoch, p_payload, p_occurred_at, 'applied');

  case p_kind
    when 'symbol_learned', 'symbol_unlearned' then
      insert into public.learner_symbols as s (user_id, symbol_id, learned, changed_at, changed_by_event)
      values (uid, v_symbol, p_kind = 'symbol_learned', p_occurred_at, p_event_id)
      on conflict (user_id, symbol_id) do update
        set learned = excluded.learned, changed_at = excluded.changed_at, changed_by_event = excluded.changed_by_event
        where (s.changed_at, s.changed_by_event) < (excluded.changed_at, excluded.changed_by_event);
    when 'writing_practiced' then
      insert into public.learner_symbol_stats as s (user_id, symbol_id, writing_practice)
      values (uid, v_symbol, 1)
      on conflict (user_id, symbol_id) do update set writing_practice = s.writing_practice + 1;
    when 'flashcard_reviewed' then
      insert into public.learner_symbol_stats as s (user_id, symbol_id, flashcard_box, flashcard_reviews)
      values (uid, v_symbol, case when v_knew then 2 else 1 end, 1)
      on conflict (user_id, symbol_id) do update
        set flashcard_box = case when v_knew then least(5, coalesce(s.flashcard_box, 1) + 1) else 1 end,
            flashcard_reviews = s.flashcard_reviews + 1;
    when 'quiz_completed' then
      insert into public.learner_quiz_attempts (user_id, event_id, lesson_id, exercise_type, total, correct, score, occurred_at)
      values (uid, p_event_id, v_lesson, p_payload ->> 'exerciseType', v_total, v_correct, v_score, p_occurred_at);
      for m in select e #>> '{}' from jsonb_array_elements(v_mistakes) e loop
        insert into public.learner_symbol_stats as s (user_id, symbol_id, mistakes)
        values (uid, m, 1)
        on conflict (user_id, symbol_id) do update set mistakes = s.mistakes + 1;
      end loop;
      if v_lesson is not null and v_score >= 80 then
        insert into public.learner_lessons (user_id, lesson_id, quiz_event_id, score, completed_at)
        values (uid, v_lesson, p_event_id, v_score, p_occurred_at)
        on conflict (user_id, lesson_id) do nothing;
      end if;
    when 'progress_reset' then
      delete from public.learner_symbols where user_id = uid;
      delete from public.learner_lessons where user_id = uid;
      delete from public.learner_quiz_attempts where user_id = uid;
      delete from public.learner_symbol_stats where user_id = uid;
      update public.profiles set progress_epoch = progress_epoch + 1 where id = uid;
  end case;
  return 'applied';
end
$$;

revoke all on function public.record_learning_event(uuid, public.learning_event_kind, int, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.record_learning_event(uuid, public.learning_event_kind, int, timestamptz, jsonb) to authenticated;
