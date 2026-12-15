-- Sanskrit Guru AI — initial schema (Stage 00: design only, not applied to any cloud project).
-- Target: PostgreSQL 15+ / Supabase. See docs/DATA_MODEL.md.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enumerations
-- ---------------------------------------------------------------------------
create type public.ui_locale as enum ('en', 'ru');
create type public.script_id as enum ('devanagari', 'iast');
create type public.course_level as enum ('foundation', 'beginner', 'intermediate', 'advanced');
create type public.content_source as enum ('curated', 'ai_generated');
create type public.validation_status as enum ('unverified', 'in_review', 'verified', 'rejected');
create type public.progress_state as enum ('not_started', 'in_progress', 'completed');
create type public.app_role as enum ('learner', 'reviewer', 'admin');

-- ---------------------------------------------------------------------------
-- Users
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  ui_locale public.ui_locale not null default 'en',
  preferred_script public.script_id not null default 'devanagari',
  role public.app_role not null default 'learner',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Curriculum (curated, reviewable)
-- ---------------------------------------------------------------------------
create table public.courses (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  level public.course_level not null,
  order_index int not null,
  title jsonb not null, -- {"en": "...", "ru": "..."}
  created_at timestamptz not null default now(),
  constraint courses_title_locales check (title ? 'en' and title ? 'ru')
);

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  slug text not null,
  order_index int not null,
  title jsonb not null,
  body jsonb not null default '{}'::jsonb, -- structured lesson blocks
  source public.content_source not null default 'curated',
  validation_status public.validation_status not null default 'unverified',
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, slug),
  constraint lessons_title_locales check (title ? 'en' and title ? 'ru'),
  -- A lesson can be published only after verification.
  constraint lessons_publish_requires_verified check (not published or validation_status = 'verified'),
  -- Verified AI content must record who reviewed it.
  constraint lessons_ai_review_recorded check (
    source <> 'ai_generated' or validation_status <> 'verified'
    or (reviewed_by is not null and reviewed_at is not null)
  )
);

-- Devanagari alphabet reference (letters, mātrās, marks)
create table public.glyphs (
  id uuid primary key default gen_random_uuid(),
  devanagari text not null unique,
  iast text not null,
  category text not null check (category in ('vowel', 'vowel_sign', 'consonant', 'mark', 'digit')),
  order_index int not null,
  notes jsonb not null default '{}'::jsonb
);

create table public.vocabulary (
  id uuid primary key default gen_random_uuid(),
  lemma_devanagari text not null,
  lemma_iast text not null,
  gloss jsonb not null, -- {"en": "...", "ru": "..."}
  part_of_speech text,
  source public.content_source not null default 'curated',
  validation_status public.validation_status not null default 'unverified',
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (lemma_devanagari, part_of_speech)
);

-- ---------------------------------------------------------------------------
-- Library of classical texts (public-domain originals; translations are our own)
-- ---------------------------------------------------------------------------
create table public.texts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title jsonb not null,
  tradition text,
  license_note text not null, -- provenance / public-domain justification
  created_at timestamptz not null default now()
);

create table public.text_passages (
  id uuid primary key default gen_random_uuid(),
  text_id uuid not null references public.texts (id) on delete cascade,
  ref text not null, -- e.g. "1.1"
  order_index int not null,
  devanagari text not null,
  iast text not null,
  translation jsonb not null default '{}'::jsonb,
  validation_status public.validation_status not null default 'unverified',
  unique (text_id, ref)
);

-- ---------------------------------------------------------------------------
-- Learner progress and gamification
-- ---------------------------------------------------------------------------
create table public.lesson_progress (
  user_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  state public.progress_state not null default 'not_started',
  score smallint check (score between 0 and 100),
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

create table public.xp_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount int not null check (amount > 0),
  reason text not null,
  created_at timestamptz not null default now()
);
create index xp_events_user_idx on public.xp_events (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- AI generations: audit log + review queue. AI output never lands directly in
-- curated tables; a reviewer must promote it.
-- ---------------------------------------------------------------------------
create table public.ai_generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  provider text not null,
  model text not null,
  purpose text not null,
  output text not null,
  validation_status public.validation_status not null default 'unverified',
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index ai_generations_review_idx on public.ai_generations (validation_status, created_at);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.current_app_role()
returns public.app_role
language sql stable security definer set search_path = public
as $$
  select coalesce((select role from public.profiles where id = auth.uid()), 'learner'::public.app_role)
$$;

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger lessons_touch before update on public.lessons
  for each row execute function public.touch_updated_at();
