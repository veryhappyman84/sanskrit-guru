-- Stage 01.1 security tasks (design only; not applied to any cloud project).
--
-- SEC-021: content_editors() returned the UUIDs of everyone who edited a row and was
--          executable by anon/authenticated (and therefore callable through the REST API).
--          Fix: the trigger functions run as SECURITY DEFINER (caller identity is still
--          derived from the role setting and the JWT, see invoker_role()), so clients no
--          longer need EXECUTE on any internal helper. All helpers are revoked from
--          clients; only current_app_role(), used inside RLS policies, stays callable.
--
-- SEC-022: revisions recorded before migration 000300 have change_kind = NULL. They were
--          ignored by content_editors(), so an editor from that period could later verify
--          their own work. Fix: rows with an unknown kind count as edits (conservative), and
--          new rows must carry change_kind and initiator_type.

-- ---------------------------------------------------------------------------
-- SEC-022: conservative treatment of legacy history
-- ---------------------------------------------------------------------------
create or replace function public.content_editors(tbl text, rid uuid)
returns uuid[]
language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(distinct changed_by) filter (where changed_by is not null), '{}')
  from public.content_revisions
  where table_name = tbl
    and row_id = rid
    -- NULL = recorded before change kinds existed: we cannot prove it was not an edit.
    and (change_kind is null or change_kind in ('create', 'content'))
$$;

-- Every new history row must say what kind of change it was and who initiated it.
-- NOT VALID: legacy rows (NULL) are kept as they are; history is append-only.
alter table public.content_revisions
  add constraint content_revisions_kind_required
  check (change_kind is not null and initiator_type is not null) not valid;

-- ---------------------------------------------------------------------------
-- SEC-021: run trigger logic with definer rights, then lock the helpers down
-- ---------------------------------------------------------------------------
-- Caller identity inside these functions comes from invoker_role() (the "role" setting)
-- and auth.uid() (the JWT), both of which are unaffected by SECURITY DEFINER.
alter function public.review_guard() security definer;
alter function public.guard_profile() security definer;

revoke all on function
  public.content_editors(text, uuid),
  public.role_of(uuid),
  public.is_privileged(),
  public.invoker_role(),
  public.current_actor(),
  public.current_initiator(),
  public.touch_updated_at(),
  public.guard_profile(),
  public.review_guard(),
  public.record_revision(),
  public.deny_change()
from public, anon, authenticated;

-- Needed by RLS policies, which are evaluated with the caller's privileges.
grant execute on function public.current_app_role() to anon, authenticated;

-- Functions created by later migrations must not become callable by clients by default
-- (Supabase grants EXECUTE on new functions in "public" to anon/authenticated).
-- Per-schema defaults only add to global defaults, so both levels are revoked.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
