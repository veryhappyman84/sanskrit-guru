-- Sanskrit Guru AI — schema (design only; not applied to any cloud project yet).
-- Target: PostgreSQL 15+ / Supabase. See docs/DATA_MODEL.md.
-- Revised in Stage 00.1 (audit A-002, A-006) before first application.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enumerations
-- ---------------------------------------------------------------------------
create type public.ui_locale as enum ('en', 'ru');
create type public.script_id as enum ('devanagari', 'iast');
create type public.course_level as enum ('foundation', 'beginner', 'intermediate', 'advanced');
-- Origin of educational material. ("developer_fixture" exists only in test data, never in the DB.)
create type public.content_origin as enum ('project_original', 'public_domain', 'licensed', 'ai_generated');
create type public.validation_status as enum ('unverified', 'in_review', 'verified', 'rejected');
create type public.progress_state as enum ('not_started', 'in_progress', 'completed');
create type public.app_role as enum ('learner', 'reviewer', 'admin');
create type public.license_id as enum (
  'public-domain', 'CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-4.0', 'project-proprietary', 'reference-only', 'unspecified'
);

-- ---------------------------------------------------------------------------
-- Users
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  ui_locale public.ui_locale not null default 'en',
  preferred_script public.script_id not null default 'devanagari',
  -- Changed only by the server (service_role). See 20261215000100_review_integrity.sql.
  role public.app_role not null default 'learner',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Provenance (A-006): registry of works that material may be taken from or cite
-- ---------------------------------------------------------------------------
create table public.content_sources (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  kind text not null check (kind in ('textbook', 'grammar', 'dictionary', 'text_edition', 'translation')),
  authors text[] not null check (cardinality(authors) > 0),
  title text not null,
  edition text,
  publisher text,
  year int,
  url text,
  license public.license_id not null,
  license_note text not null,
  bibliography_confirmed boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Curriculum
-- Every reviewable table carries the same review/provenance columns:
--   origin, source_id, authored_by, last_edited_by, revision, validation_status,
--   reviewed_by, reviewed_at, review_note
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
  body jsonb not null default '{}'::jsonb,
  origin public.content_origin not null default 'project_original',
  source_id uuid references public.content_sources (id),
  authored_by uuid references public.profiles (id),
  last_edited_by uuid references public.profiles (id),
  revision int not null default 1 check (revision > 0),
  validation_status public.validation_status not null default 'unverified',
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  review_note text,
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, slug),
  constraint lessons_title_locales check (title ? 'en' and title ? 'ru'),
  constraint lessons_publish_requires_verified check (not published or validation_status = 'verified'),
  constraint lessons_review_fields check (
    (validation_status in ('verified', 'rejected')) = (reviewed_by is not null and reviewed_at is not null)
  ),
  constraint lessons_source_required check (origin not in ('public_domain', 'licensed') or source_id is not null),
  constraint lessons_no_self_review check (
    reviewed_by is null or (reviewed_by is distinct from authored_by and reviewed_by is distinct from last_edited_by)
  )
);

-- Devanagari alphabet reference (letters, mātrās, marks)
create table public.glyphs (
  id uuid primary key default gen_random_uuid(),
  devanagari text not null unique,
  iast text not null,
  category text not null check (category in ('vowel', 'vowel_sign', 'consonant', 'mark', 'digit')),
  order_index int not null,
  notes jsonb not null default '{}'::jsonb,
  origin public.content_origin not null default 'project_original',
  source_id uuid references public.content_sources (id),
  authored_by uuid references public.profiles (id),
  last_edited_by uuid references public.profiles (id),
  revision int not null default 1 check (revision > 0),
  validation_status public.validation_status not null default 'unverified',
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  review_note text,
  constraint glyphs_review_fields check (
    (validation_status in ('verified', 'rejected')) = (reviewed_by is not null and reviewed_at is not null)
  ),
  constraint glyphs_source_required check (origin not in ('public_domain', 'licensed') or source_id is not null),
  constraint glyphs_no_self_review check (
    reviewed_by is null or (reviewed_by is distinct from authored_by and reviewed_by is distinct from last_edited_by)
  )
);

create table public.vocabulary (
  id uuid primary key default gen_random_uuid(),
  lemma_devanagari text not null,
  lemma_iast text not null,
  gloss jsonb not null, -- {"en": "...", "ru": "..."}
  part_of_speech text,
  origin public.content_origin not null default 'project_original',
  source_id uuid references public.content_sources (id),
  authored_by uuid references public.profiles (id),
  last_edited_by uuid references public.profiles (id),
  revision int not null default 1 check (revision > 0),
  validation_status public.validation_status not null default 'unverified',
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (lemma_devanagari, part_of_speech),
  constraint vocabulary_review_fields check (
    (validation_status in ('verified', 'rejected')) = (reviewed_by is not null and reviewed_at is not null)
  ),
  constraint vocabulary_source_required check (origin not in ('public_domain', 'licensed') or source_id is not null),
  constraint vocabulary_no_self_review check (
    reviewed_by is null or (reviewed_by is distinct from authored_by and reviewed_by is distinct from last_edited_by)
  )
);

-- ---------------------------------------------------------------------------
-- Library of classical texts (public-domain originals; translations own or openly licensed)
-- ---------------------------------------------------------------------------
create table public.texts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title jsonb not null,
  tradition text,
  source_id uuid not null references public.content_sources (id),
  license public.license_id not null check (license in ('public-domain', 'CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-4.0')),
  license_note text not null,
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
  translation_source_id uuid references public.content_sources (id), -- null = project's own translation
  origin public.content_origin not null default 'public_domain',
  source_id uuid references public.content_sources (id),
  authored_by uuid references public.profiles (id),
  last_edited_by uuid references public.profiles (id),
  revision int not null default 1 check (revision > 0),
  validation_status public.validation_status not null default 'unverified',
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  review_note text,
  unique (text_id, ref),
  constraint passages_review_fields check (
    (validation_status in ('verified', 'rejected')) = (reviewed_by is not null and reviewed_at is not null)
  ),
  constraint passages_source_required check (origin not in ('public_domain', 'licensed') or source_id is not null),
  constraint passages_no_self_review check (
    reviewed_by is null or (reviewed_by is distinct from authored_by and reviewed_by is distinct from last_edited_by)
  )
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
-- AI generations: audit log + human review queue. Output is immutable.
-- ---------------------------------------------------------------------------
create table public.ai_generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  provider text not null,
  model text not null,
  purpose text not null,
  output text not null,
  revision int not null default 1 check (revision > 0),
  validation_status public.validation_status not null default 'unverified',
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  constraint ai_generations_review_fields check (
    (validation_status in ('verified', 'rejected')) = (reviewed_by is not null and reviewed_at is not null)
  )
);
create index ai_generations_review_idx on public.ai_generations (validation_status, created_at);

-- AI cross-validation (owner decision 4): recorded separately, NEVER counts as human verification.
create table public.ai_cross_checks (
  id uuid primary key default gen_random_uuid(),
  target_table text not null check (target_table in ('lessons', 'glyphs', 'vocabulary', 'text_passages', 'ai_generations')),
  target_id uuid not null,
  target_revision int not null,
  provider text not null,
  model text not null,
  verdict text not null check (verdict in ('agrees', 'disagrees', 'uncertain')),
  notes text,
  created_at timestamptz not null default now()
);
create index ai_cross_checks_target_idx on public.ai_cross_checks (target_table, target_id);

-- Revision history (A-006): one snapshot per insert/update of reviewable content.
create table public.content_revisions (
  id bigint generated always as identity primary key,
  table_name text not null,
  row_id uuid not null,
  revision int not null,
  validation_status public.validation_status not null,
  snapshot jsonb not null,
  changed_by uuid, -- auth.uid() of the actor; null for server/service operations
  changed_at timestamptz not null default now()
);
create index content_revisions_row_idx on public.content_revisions (table_name, row_id, revision);
