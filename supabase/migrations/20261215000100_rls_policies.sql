-- Row Level Security design (Stage 00: design only, not applied to any cloud project).
-- Principle: deny by default; learners see published/verified content and their own data;
-- reviewers manage the review queue; service_role (server only) bypasses RLS.

alter table public.profiles        enable row level security;
alter table public.courses         enable row level security;
alter table public.lessons         enable row level security;
alter table public.glyphs          enable row level security;
alter table public.vocabulary      enable row level security;
alter table public.texts           enable row level security;
alter table public.text_passages   enable row level security;
alter table public.lesson_progress enable row level security;
alter table public.xp_events       enable row level security;
alter table public.ai_generations  enable row level security;

-- Profiles: a user reads/updates only their own row, and cannot change their role.
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());
create policy profiles_insert_own on public.profiles
  for insert to authenticated with check (id = auth.uid() and role = 'learner');
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid() and role = (select p.role from public.profiles p where p.id = auth.uid()));

-- Public reference content: readable by everyone (anon included).
create policy courses_read on public.courses for select to anon, authenticated using (true);
create policy glyphs_read on public.glyphs for select to anon, authenticated using (true);
create policy texts_read on public.texts for select to anon, authenticated using (true);

-- Lessons: learners see only published ones; reviewers/admins see all.
create policy lessons_read_published on public.lessons
  for select to anon, authenticated using (published);
create policy lessons_read_reviewers on public.lessons
  for select to authenticated using (public.current_app_role() in ('reviewer', 'admin'));
create policy lessons_write_reviewers on public.lessons
  for all to authenticated
  using (public.current_app_role() in ('reviewer', 'admin'))
  with check (public.current_app_role() in ('reviewer', 'admin'));

-- Vocabulary and passages: learners see only verified entries.
create policy vocabulary_read_verified on public.vocabulary
  for select to anon, authenticated using (validation_status = 'verified');
create policy vocabulary_reviewers on public.vocabulary
  for all to authenticated
  using (public.current_app_role() in ('reviewer', 'admin'))
  with check (public.current_app_role() in ('reviewer', 'admin'));
create policy passages_read_verified on public.text_passages
  for select to anon, authenticated using (validation_status = 'verified');

-- Progress and XP: strictly per user.
create policy progress_own on public.lesson_progress
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy xp_read_own on public.xp_events
  for select to authenticated using (user_id = auth.uid());
-- XP is awarded only by the server (service_role); no client insert policy on purpose.

-- AI generations: a user reads their own; reviewers read/update all. Inserts come from the server.
create policy ai_read_own on public.ai_generations
  for select to authenticated using (user_id = auth.uid());
create policy ai_reviewers_read on public.ai_generations
  for select to authenticated using (public.current_app_role() in ('reviewer', 'admin'));
create policy ai_reviewers_update on public.ai_generations
  for update to authenticated
  using (public.current_app_role() in ('reviewer', 'admin'))
  with check (public.current_app_role() in ('reviewer', 'admin'));
