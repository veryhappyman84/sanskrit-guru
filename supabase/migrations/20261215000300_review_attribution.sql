-- Final Stage 00.1 conditions (owner decisions 2026-12-15). Design only; not applied to any cloud project.
--
-- 1. Only a human reviewer acting in their OWN authenticated session can record a review
--    decision (verified / rejected) or publish. The server (service_role, migrations, AI
--    pipelines) can never do it and cannot pass a reviewer id to impersonate one.
-- 2. Server edits are attributed: on behalf of an established user (app.on_behalf_of) or as
--    "system". Every server write must state a reason (app.change_reason). History records
--    initiator type, actor, operation kind, changed fields and reason.
-- 3. Independence uses the full edit history, not only last_edited_by: anyone who ever
--    created or edited the content cannot verify it. A NULL last_edited_by proves nothing.
-- 4. Changing ONLY order_index keeps verification, reviewer, revision and publication, and is
--    recorded as an "order" change. Any other field change in the same statement resets review.
--
-- From this migration on, migrations are append-only.

-- ---------------------------------------------------------------------------
-- Caller identity
-- ---------------------------------------------------------------------------

-- The effective role of the CALLER, also correct inside SECURITY DEFINER functions:
-- PostgREST/Supabase switch roles with SET [LOCAL] ROLE, which sets the "role" setting;
-- SECURITY DEFINER changes current_user but not that setting.
create or replace function public.invoker_role()
returns text
language sql stable
set search_path = public, pg_temp
as $$
  select case
    when coalesce(current_setting('role', true), 'none') = 'none' then session_user::text
    else current_setting('role', true)
  end
$$;

create or replace function public.is_privileged()
returns boolean
language sql stable
set search_path = public, pg_temp
as $$
  select public.invoker_role() not in ('anon', 'authenticated')
$$;

-- The human on whose behalf a change is made:
--   client session  → auth.uid() (from the verified JWT)
--   server session  → app.on_behalf_of, if the server established the user; otherwise NULL ("system")
-- app.on_behalf_of is ignored for client sessions, so clients cannot impersonate anyone.
create or replace function public.current_actor()
returns uuid
language sql stable
set search_path = public, pg_temp
as $$
  select case
    when public.is_privileged() then nullif(current_setting('app.on_behalf_of', true), '')::uuid
    else auth.uid()
  end
$$;

create or replace function public.current_initiator()
returns text
language sql stable
set search_path = public, pg_temp
as $$
  select case
    when not public.is_privileged() then 'user'
    when nullif(current_setting('app.on_behalf_of', true), '') is not null then 'server_on_behalf'
    else 'system'
  end
$$;

-- ---------------------------------------------------------------------------
-- History columns
-- ---------------------------------------------------------------------------
alter table public.content_revisions
  add column change_kind text check (change_kind in ('create', 'content', 'order', 'review', 'publication', 'metadata')),
  add column initiator_type text check (initiator_type in ('user', 'server_on_behalf', 'system')),
  add column changed_fields text[],
  add column reason text,
  add column details jsonb;

comment on column public.content_revisions.changed_by is
  'Human actor (auth.uid() or app.on_behalf_of). NULL for system operations — not evidence of independence.';

-- Everyone who ever created or edited the content of a row (full history).
create or replace function public.content_editors(tbl text, rid uuid)
returns uuid[]
language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(distinct changed_by) filter (where changed_by is not null), '{}')
  from public.content_revisions
  where table_name = tbl and row_id = rid and change_kind in ('create', 'content')
$$;

-- ---------------------------------------------------------------------------
-- Review guard (replaces the Stage 00.1 version)
-- ---------------------------------------------------------------------------
create or replace function public.review_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  -- Columns that are not linguistic content.
  meta constant text[] := array[
    'validation_status', 'reviewed_by', 'reviewed_at', 'review_note', 'published',
    'revision', 'authored_by', 'last_edited_by', 'updated_at', 'created_at', 'order_index'
  ];
  immutable_content constant boolean := coalesce(tg_argv[0], '') = 'immutable_content';
  privileged constant boolean := public.is_privileged();
  actor constant uuid := public.current_actor();
  reason constant text := nullif(current_setting('app.change_reason', true), '');
  n jsonb := to_jsonb(new);
  o jsonb;
  has_published constant boolean := to_jsonb(new) ? 'published';
  has_authorship constant boolean := to_jsonb(new) ? 'authored_by';
  patch jsonb := '{}'::jsonb;
  content_changed boolean := false;
  status_changed boolean := false;
  reviewer_touched boolean := false;
  publish_changed boolean := false;
  decision boolean := false;
begin
  if privileged and reason is null then
    raise exception '%: server-side changes must set app.change_reason', tg_table_name using errcode = '23514';
  end if;

  if tg_op = 'INSERT' then
    if new.validation_status <> 'unverified' or new.reviewed_by is not null or new.reviewed_at is not null
       or (has_published and coalesce((n ->> 'published')::boolean, false)) then
      raise exception '%: new content must start unverified and unpublished', tg_table_name using errcode = '42501';
    end if;
    if has_authorship then
      if actor is not null or not privileged then
        patch := jsonb_build_object('authored_by', actor, 'last_edited_by', actor);
      else
        -- System import: authored_by may carry declared attribution; nobody is a trusted editor.
        patch := jsonb_build_object('last_edited_by', null);
      end if;
    end if;
    patch := patch || jsonb_build_object('revision', 1);
    return jsonb_populate_record(new, patch);
  end if;

  o := to_jsonb(old);
  content_changed := (n - meta) is distinct from (o - meta);
  status_changed := new.validation_status is distinct from old.validation_status;
  reviewer_touched := new.reviewed_by is distinct from old.reviewed_by or new.reviewed_at is distinct from old.reviewed_at;
  publish_changed := has_published and (n -> 'published') is distinct from (o -> 'published');

  if has_authorship and (n -> 'authored_by') is distinct from (o -> 'authored_by') then
    if not privileged or actor is not null then
      raise exception '%: authored_by can only be corrected by a system operation', tg_table_name using errcode = '42501';
    end if;
    content_changed := true; -- attribution correction is treated as a content change
  end if;

  if content_changed then
    if immutable_content then
      raise exception '%: content is immutable', tg_table_name using errcode = '42501';
    end if;
    -- Any content change resets review and publication, whatever else the statement tried to set.
    patch := jsonb_build_object('revision', old.revision + 1, 'validation_status', 'unverified',
                                'reviewed_by', null, 'reviewed_at', null);
    if has_published then patch := patch || jsonb_build_object('published', false); end if;
    if has_authorship then patch := patch || jsonb_build_object('last_edited_by', actor); end if;
    return jsonb_populate_record(new, patch);
  end if;

  -- No content change (possibly an order-only change): revision and editor stay as they were.
  patch := jsonb_build_object('revision', old.revision);
  if has_authorship then patch := patch || jsonb_build_object('last_edited_by', old.last_edited_by); end if;

  if status_changed or reviewer_touched or publish_changed then
    decision := (new.validation_status in ('verified', 'rejected') and (status_changed or reviewer_touched))
                or (publish_changed and coalesce((n ->> 'published')::boolean, false));
    if decision then
      if privileged then
        raise exception '%: review and publication decisions require a human reviewer session', tg_table_name
          using errcode = '42501';
      end if;
      if actor is null or public.current_app_role() not in ('reviewer', 'admin') then
        raise exception '%: only reviewers can verify, reject or publish', tg_table_name using errcode = '42501';
      end if;
    elsif not privileged and public.current_app_role() not in ('reviewer', 'admin') then
      raise exception '%: only reviewers can change review or publication status', tg_table_name using errcode = '42501';
    end if;

    if new.validation_status in ('verified', 'rejected') then
      if status_changed or reviewer_touched then
        -- Identity and time come from the session, never from the statement.
        patch := patch || jsonb_build_object('reviewed_by', actor, 'reviewed_at', now());
      end if;
    else
      patch := patch || jsonb_build_object('reviewed_by', null, 'reviewed_at', null);
      if has_published then patch := patch || jsonb_build_object('published', false); end if;
    end if;
  end if;

  new := jsonb_populate_record(new, patch);
  n := to_jsonb(new);

  if new.validation_status in ('verified', 'rejected') and (status_changed or reviewer_touched) then
    if public.role_of(new.reviewed_by) is null or public.role_of(new.reviewed_by) not in ('reviewer', 'admin') then
      raise exception '%: reviewed_by must be a reviewer or admin', tg_table_name using errcode = '23514';
    end if;
    if new.reviewed_by::text = (n ->> 'authored_by')
       or new.reviewed_by::text = (n ->> 'last_edited_by')
       or new.reviewed_by = any (public.content_editors(tg_table_name, new.id)) then
      raise exception '%: self-review is not allowed (reviewer authored or edited this content)', tg_table_name
        using errcode = '42501';
    end if;
  end if;

  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Revision history (replaces the Stage 00.1 version)
-- ---------------------------------------------------------------------------
create or replace function public.record_revision()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  n jsonb := to_jsonb(new);
  o jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else null end;
  kind text;
  fields text[];
  info jsonb := null;
begin
  if tg_op = 'INSERT' then
    kind := 'create';
  else
    select coalesce(array_agg(k order by k), '{}') into fields
    from jsonb_object_keys(n) as k
    where k <> 'updated_at' and (n -> k) is distinct from (o -> k);

    if cardinality(fields) = 0 then
      return null; -- no-op update
    elsif new.revision <> old.revision then
      kind := 'content';
    elsif fields = array['order_index'] then
      kind := 'order';
      info := jsonb_build_object('from', o -> 'order_index', 'to', n -> 'order_index');
    elsif (n -> 'validation_status') is distinct from (o -> 'validation_status')
          or (n -> 'reviewed_by') is distinct from (o -> 'reviewed_by') then
      kind := 'review';
    elsif (n -> 'published') is distinct from (o -> 'published') then
      kind := 'publication';
    else
      kind := 'metadata';
    end if;
  end if;

  insert into public.content_revisions
    (table_name, row_id, revision, validation_status, snapshot, changed_by,
     change_kind, initiator_type, changed_fields, reason, details)
  values
    (tg_table_name, new.id, new.revision, new.validation_status, n, public.current_actor(),
     kind, public.current_initiator(), fields, nullif(current_setting('app.change_reason', true), ''), info);
  return null;
end $$;

-- Curriculum ordering history (owner decision 3): separately auditable.
create view public.curriculum_order_history
with (security_invoker = true)
as
select table_name, row_id, revision, details ->> 'from' as order_from, details ->> 'to' as order_to,
       changed_by, initiator_type, reason, changed_at
from public.content_revisions
where change_kind = 'order';

-- ---------------------------------------------------------------------------
-- Privileges for the new objects (deny by default, as in the RLS migration)
-- ---------------------------------------------------------------------------
revoke all on function public.invoker_role(), public.current_actor(), public.current_initiator(),
  public.content_editors(text, uuid) from public, anon, authenticated;
grant execute on function public.invoker_role(), public.is_privileged(), public.current_actor(),
  public.current_initiator(), public.content_editors(text, uuid) to anon, authenticated;
revoke all on public.curriculum_order_history from anon, authenticated;
grant select on public.curriculum_order_history to authenticated; -- rows filtered by content_revisions RLS
