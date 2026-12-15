-- Privileges and Row Level Security (design only; not applied to any cloud project yet).
-- Principle: deny by default. Table/column privileges decide WHAT a client may touch;
-- RLS decides WHICH ROWS; triggers (previous migration) enforce review integrity.
-- service_role (server only) bypasses RLS.

-- Supabase grants broad default privileges to anon/authenticated on new tables.
-- Reset them and grant only what is needed.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
-- Helpers called by RLS policies and by (non-definer) triggers in the caller's context.
-- role_of() reveals only the role of a given user id (learner/reviewer/admin); see SECURITY.md.
grant execute on function public.current_app_role(), public.is_privileged(), public.role_of(uuid)
  to anon, authenticated;

grant usage on schema public to anon, authenticated;

-- Read-only reference data
grant select on public.courses, public.content_sources, public.texts to anon, authenticated;
-- Reviewable content: rows filtered by RLS
grant select on public.lessons, public.glyphs, public.vocabulary, public.text_passages to anon, authenticated;
grant insert, update on public.lessons, public.glyphs, public.vocabulary, public.text_passages to authenticated;

-- Profiles (A-001): the "role" column is NOT updatable or insertable by clients.
grant select on public.profiles to authenticated;
grant insert (id, display_name, ui_locale, preferred_script) on public.profiles to authenticated;
grant update (display_name, ui_locale, preferred_script) on public.profiles to authenticated;

-- Learner data
grant select, insert, update, delete on public.lesson_progress to authenticated;
grant select on public.xp_events to authenticated;

-- AI output: reviewers may update only review columns; output is immutable (trigger).
grant select on public.ai_generations to authenticated;
grant update (validation_status, review_note) on public.ai_generations to authenticated;
grant select on public.ai_cross_checks, public.content_revisions to authenticated;

alter table public.profiles          enable row level security;
alter table public.content_sources   enable row level security;
alter table public.courses           enable row level security;
alter table public.lessons           enable row level security;
alter table public.glyphs            enable row level security;
alter table public.vocabulary        enable row level security;
alter table public.texts             enable row level security;
alter table public.text_passages     enable row level security;
alter table public.lesson_progress   enable row level security;
alter table public.xp_events         enable row level security;
alter table public.ai_generations    enable row level security;
alter table public.ai_cross_checks   enable row level security;
alter table public.content_revisions enable row level security;

-- ---------------------------------------------------------------------------
-- Profiles (A-001). No policy queries public.profiles directly: role lookups go
-- through the SECURITY DEFINER helper current_app_role(), so there is no recursion.
-- ---------------------------------------------------------------------------
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());
create policy profiles_insert_own on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- ---------------------------------------------------------------------------
-- Reference data
-- ---------------------------------------------------------------------------
create policy courses_read on public.courses for select to anon, authenticated using (true);
create policy sources_read on public.content_sources for select to anon, authenticated using (true);
create policy texts_read on public.texts for select to anon, authenticated using (true);

-- ---------------------------------------------------------------------------
-- Reviewable content (A-002): learners see only published+verified lessons and
-- verified glyphs/vocabulary/passages; reviewers see and edit everything.
-- ---------------------------------------------------------------------------
create policy lessons_read_public on public.lessons
  for select to anon, authenticated using (published and validation_status = 'verified');
create policy glyphs_read_public on public.glyphs
  for select to anon, authenticated using (validation_status = 'verified');
create policy vocabulary_read_public on public.vocabulary
  for select to anon, authenticated using (validation_status = 'verified');
create policy passages_read_public on public.text_passages
  for select to anon, authenticated using (validation_status = 'verified');

do $$
declare
  t text;
begin
  foreach t in array array['lessons', 'glyphs', 'vocabulary', 'text_passages'] loop
    execute format(
      'create policy %1$s_reviewers_read on public.%1$I for select to authenticated
         using (public.current_app_role() in (''reviewer'', ''admin''))', t);
    execute format(
      'create policy %1$s_reviewers_insert on public.%1$I for insert to authenticated
         with check (public.current_app_role() in (''reviewer'', ''admin''))', t);
    execute format(
      'create policy %1$s_reviewers_update on public.%1$I for update to authenticated
         using (public.current_app_role() in (''reviewer'', ''admin''))
         with check (public.current_app_role() in (''reviewer'', ''admin''))', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Learner data
-- ---------------------------------------------------------------------------
create policy progress_own on public.lesson_progress
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy xp_read_own on public.xp_events
  for select to authenticated using (user_id = auth.uid());
-- XP is awarded only by the server (service_role); no client insert policy on purpose.

-- ---------------------------------------------------------------------------
-- AI output and audit data
-- ---------------------------------------------------------------------------
create policy ai_read_own on public.ai_generations
  for select to authenticated using (user_id = auth.uid());
create policy ai_reviewers_read on public.ai_generations
  for select to authenticated using (public.current_app_role() in ('reviewer', 'admin'));
create policy ai_reviewers_update on public.ai_generations
  for update to authenticated
  using (public.current_app_role() in ('reviewer', 'admin'))
  with check (public.current_app_role() in ('reviewer', 'admin'));

create policy cross_checks_reviewers on public.ai_cross_checks
  for select to authenticated using (public.current_app_role() in ('reviewer', 'admin'));
create policy revisions_reviewers on public.content_revisions
  for select to authenticated using (public.current_app_role() in ('reviewer', 'admin'));
