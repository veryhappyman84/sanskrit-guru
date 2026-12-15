-- Review integrity and role protection (audit A-001, A-002, A-006).
-- Design only; not applied to any cloud project yet.
--
-- Actors
--   anon / authenticated : browser clients (Supabase anon key + user JWT); subject to RLS and these triggers
--   anything else        : "privileged" server context (service_role, migrations); bypasses RLS,
--                          still subject to CHECK constraints and the integrity parts of these triggers

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- NOT security definer: must see the caller's role.
create or replace function public.is_privileged()
returns boolean
language sql stable
set search_path = public, pg_temp
as $$
  select current_user not in ('anon', 'authenticated')
$$;

-- Security definer: reads profiles without RLS, so policies never query profiles recursively (A-001).
create or replace function public.role_of(uid uuid)
returns public.app_role
language sql stable security definer
set search_path = public, pg_temp
as $$
  select role from public.profiles where id = uid
$$;

create or replace function public.current_app_role()
returns public.app_role
language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.role_of(auth.uid()), 'learner'::public.app_role)
$$;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- A-001: profiles — clients can never set or change a role
-- (Primary control: column privileges in the RLS migration. This trigger is defence in depth.)
-- ---------------------------------------------------------------------------
create or replace function public.guard_profile()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if public.is_privileged() then
    return new;
  end if;
  if tg_op = 'INSERT' and new.role <> 'learner' then
    raise exception 'profiles: clients may only create learner profiles' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then
    if new.role is distinct from old.role then
      raise exception 'profiles: role changes are server-only' using errcode = '42501';
    end if;
    if new.id is distinct from old.id then
      raise exception 'profiles: id is immutable' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

create trigger profiles_guard before insert or update on public.profiles
  for each row execute function public.guard_profile();
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- A-002: review guard for lessons, glyphs, vocabulary, text_passages, ai_generations
--
-- Rules
--  1. Clients create content only as unverified/unpublished; author/editor = caller.
--  2. Any content change: revision + 1, status -> unverified, reviewer cleared, unpublished.
--     (A verified row can never be edited and stay verified.)
--  3. Only reviewers/admins change status or publication. reviewed_by/reviewed_at are set
--     by the database to the caller and now() — they cannot be forged by clients.
--  4. No self-review: reviewer must differ from author and last editor.
--  5. reviewed_by must hold the reviewer or admin role (also for privileged writes).
--  6. revision is managed by the database.
--  7. With argument 'immutable_content' (ai_generations) content cannot change at all.
-- ---------------------------------------------------------------------------
create or replace function public.review_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  meta constant text[] := array[
    'validation_status', 'reviewed_by', 'reviewed_at', 'review_note', 'published',
    'revision', 'authored_by', 'last_edited_by', 'updated_at', 'created_at'
  ];
  immutable_content constant boolean := coalesce(tg_argv[0], '') = 'immutable_content';
  privileged constant boolean := public.is_privileged();
  actor constant uuid := auth.uid();
  n jsonb := to_jsonb(new);
  o jsonb;
  has_published constant boolean := to_jsonb(new) ? 'published';
  has_authorship constant boolean := to_jsonb(new) ? 'authored_by';
  patch jsonb := '{}'::jsonb;
  content_changed boolean := false;
  status_changed boolean := false;
  reviewer_touched boolean := false;
  publish_changed boolean := false;
begin
  if tg_op = 'INSERT' then
    if not privileged then
      if new.validation_status <> 'unverified' or new.reviewed_by is not null or new.reviewed_at is not null
         or (has_published and coalesce((n ->> 'published')::boolean, false)) then
        raise exception '%: new content must start unverified and unpublished', tg_table_name
          using errcode = '42501';
      end if;
      if has_authorship then
        patch := patch || jsonb_build_object('authored_by', actor, 'last_edited_by', actor);
      end if;
    end if;
    patch := patch || jsonb_build_object('revision', 1);
    status_changed := new.validation_status in ('verified', 'rejected');
  else
    o := to_jsonb(old);
    content_changed := (n - meta) is distinct from (o - meta);
    status_changed := new.validation_status is distinct from old.validation_status;
    reviewer_touched := new.reviewed_by is distinct from old.reviewed_by
                        or new.reviewed_at is distinct from old.reviewed_at;
    publish_changed := has_published and (n -> 'published') is distinct from (o -> 'published');

    if has_authorship and not privileged
       and (n -> 'authored_by') is distinct from (o -> 'authored_by') then
      raise exception '%: authored_by is immutable for clients', tg_table_name using errcode = '42501';
    end if;

    if content_changed then
      if immutable_content then
        raise exception '%: content is immutable', tg_table_name using errcode = '42501';
      end if;
      -- Rule 2: editing always invalidates review, whatever the same statement tried to set.
      patch := jsonb_build_object(
        'revision', old.revision + 1,
        'validation_status', 'unverified',
        'reviewed_by', null,
        'reviewed_at', null
      );
      if has_published then
        patch := patch || jsonb_build_object('published', false);
      end if;
      if has_authorship and not privileged then
        patch := patch || jsonb_build_object('last_edited_by', actor);
      end if;
      status_changed := false;
      reviewer_touched := false;
    else
      if has_authorship and not privileged
         and (n -> 'last_edited_by') is distinct from (o -> 'last_edited_by') then
        raise exception '%: last_edited_by is managed by the database', tg_table_name using errcode = '42501';
      end if;
      patch := jsonb_build_object('revision', old.revision);

      if status_changed or reviewer_touched or publish_changed then
        if not privileged and public.current_app_role() not in ('reviewer', 'admin') then
          raise exception '%: only reviewers can change review or publication status', tg_table_name
            using errcode = '42501';
        end if;
        if new.validation_status in ('verified', 'rejected') then
          if (status_changed or reviewer_touched) and not privileged then
            patch := patch || jsonb_build_object('reviewed_by', actor, 'reviewed_at', now());
          end if;
        else
          patch := patch || jsonb_build_object('reviewed_by', null, 'reviewed_at', null);
          if has_published then
            patch := patch || jsonb_build_object('published', false);
          end if;
        end if;
      end if;
    end if;
  end if;

  new := jsonb_populate_record(new, patch);
  n := to_jsonb(new);

  -- Rules 4 and 5 apply whenever a review decision is (re)recorded.
  if (status_changed or reviewer_touched) and new.reviewed_by is not null then
    if public.role_of(new.reviewed_by) is null
       or public.role_of(new.reviewed_by) not in ('reviewer', 'admin') then
      raise exception '%: reviewed_by must be a reviewer or admin', tg_table_name using errcode = '23514';
    end if;
    if has_authorship and (
         new.reviewed_by::text = (n ->> 'authored_by')
         or new.reviewed_by::text = (n ->> 'last_edited_by')) then
      raise exception '%: self-review is not allowed', tg_table_name using errcode = '42501';
    end if;
  end if;

  return new;
end $$;

-- ---------------------------------------------------------------------------
-- A-006: revision history (security definer so clients need no access to the history table)
-- ---------------------------------------------------------------------------
create or replace function public.record_revision()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' or (to_jsonb(new) - 'updated_at') is distinct from (to_jsonb(old) - 'updated_at') then
    insert into public.content_revisions (table_name, row_id, revision, validation_status, snapshot, changed_by)
    values (tg_table_name, new.id, new.revision, new.validation_status, to_jsonb(new), auth.uid());
  end if;
  return null;
end $$;

-- Wire triggers. BEFORE triggers fire in name order: "a_review_guard" runs before "b_touch".
do $$
declare
  t text;
begin
  foreach t in array array['lessons', 'glyphs', 'vocabulary', 'text_passages'] loop
    execute format(
      'create trigger a_review_guard before insert or update on public.%I
         for each row execute function public.review_guard()', t);
    execute format(
      'create trigger z_record_revision after insert or update on public.%I
         for each row execute function public.record_revision()', t);
  end loop;
end $$;

create trigger a_review_guard before insert or update on public.ai_generations
  for each row execute function public.review_guard('immutable_content');
create trigger z_record_revision after insert or update on public.ai_generations
  for each row execute function public.record_revision();

create trigger b_touch before update on public.lessons
  for each row execute function public.touch_updated_at();
create trigger b_touch before update on public.vocabulary
  for each row execute function public.touch_updated_at();

-- History is append-only.
create or replace function public.deny_change()
returns trigger
language plpgsql
as $$
begin
  raise exception '%: append-only', tg_table_name using errcode = '42501';
end $$;

create trigger content_revisions_append_only before update or delete on public.content_revisions
  for each row execute function public.deny_change();
