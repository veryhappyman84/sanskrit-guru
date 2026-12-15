-- Security tests for profiles (A-001), review integrity (A-002) and revision history (A-006).
-- Runs on a throwaway database after supabase_stubs.sql and all migrations.
-- Each check prints "PASS <label>"; any failure raises and aborts (ON_ERROR_STOP).
\set ON_ERROR_STOP on
\set QUIET on

-- ---------------------------------------------------------------------------
-- Test helpers (run with the caller's privileges)
-- ---------------------------------------------------------------------------
create schema t;
grant usage on schema t to anon, authenticated, service_role;

create function t.ok(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FAIL %', label; end if;
  raise notice 'PASS %', label;
end $$;

create function t.expect_error(stmt text, expected_state text, label text) returns void language plpgsql as $$
declare raised boolean := false;
begin
  begin
    execute stmt;
  exception when others then
    if sqlstate <> expected_state then
      raise exception 'FAIL %: expected SQLSTATE %, got % (%)', label, expected_state, sqlstate, sqlerrm;
    end if;
    raised := true;
  end;
  if not raised then raise exception 'FAIL %: statement succeeded but should fail', label; end if;
  raise notice 'PASS %', label;
end $$;

create function t.affected(stmt text) returns int language plpgsql as $$
declare n int;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
end $$;

grant execute on all functions in schema t to anon, authenticated, service_role;

-- Fixed ids
\set A   '''00000000-0000-0000-0000-00000000000a'''
\set B   '''00000000-0000-0000-0000-00000000000b'''
\set R1  '''00000000-0000-0000-0000-0000000000c1'''
\set R2  '''00000000-0000-0000-0000-0000000000c2'''
\set ADM '''00000000-0000-0000-0000-0000000000ad'''
\set N1  '''00000000-0000-0000-0000-0000000000e1'''
\set N2  '''00000000-0000-0000-0000-0000000000e2'''
\set N3  '''00000000-0000-0000-0000-0000000000e3'''

-- ---------------------------------------------------------------------------
-- Fixtures (as migration owner = privileged)
-- ---------------------------------------------------------------------------
insert into auth.users (id) values (:A), (:B), (:R1), (:R2), (:ADM), (:N1), (:N2), (:N3);
insert into public.profiles (id, display_name, role) values
  (:A, 'Learner A', 'learner'), (:B, 'Learner B', 'learner'),
  (:R1, 'Reviewer 1', 'reviewer'), (:R2, 'Reviewer 2', 'reviewer'), (:ADM, 'Admin', 'admin');
insert into public.content_sources (id, slug, kind, authors, title, license, license_note) values
  ('20000000-0000-0000-0000-000000000001', 'whitney-sanskrit-grammar', 'grammar', array['W. D. Whitney'],
   'Sanskrit Grammar', 'public-domain', 'author died 1894');
insert into public.courses (id, slug, level, order_index, title) values
  ('10000000-0000-0000-0000-000000000001', 'devanagari', 'foundation', 1, '{"en":"Devanagari","ru":"Деванагари"}');
-- Verified + published lesson and an unverified draft (reviewed by R1, authored by nobody)
insert into public.lessons (id, course_id, slug, order_index, title, validation_status, reviewed_by, reviewed_at, published)
values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'vowels', 1,
        '{"en":"Vowels","ru":"Гласные"}', 'verified', :R1, now(), true);
insert into public.lessons (id, course_id, slug, order_index, title)
values ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'draft', 2,
        '{"en":"Draft","ru":"Черновик"}');
insert into public.glyphs (id, devanagari, iast, category, order_index, validation_status, reviewed_by, reviewed_at)
values ('40000000-0000-0000-0000-000000000001', 'अ', 'a', 'vowel', 1, 'verified', :R1, now()),
       ('40000000-0000-0000-0000-000000000002', 'आ', 'ā', 'vowel', 2, 'unverified', null, null);
insert into public.vocabulary (id, lemma_devanagari, lemma_iast, gloss, part_of_speech, validation_status, reviewed_by, reviewed_at)
values ('50000000-0000-0000-0000-000000000001', 'योग', 'yoga', '{"en":"yoga","ru":"йога"}', 'noun', 'verified', :R1, now()),
       ('50000000-0000-0000-0000-000000000002', 'धर्म', 'dharma', '{"en":"dharma","ru":"дхарма"}', 'noun', 'unverified', null, null);
insert into public.texts (id, slug, title, source_id, license, license_note)
values ('60000000-0000-0000-0000-000000000001', 'sample', '{"en":"Sample","ru":"Пример"}',
        '20000000-0000-0000-0000-000000000001', 'public-domain', 'test');
insert into public.text_passages (id, text_id, ref, order_index, devanagari, iast, source_id, validation_status, reviewed_by, reviewed_at)
values ('70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', '1.1', 1, 'नमः', 'namaḥ',
        '20000000-0000-0000-0000-000000000001', 'verified', :R1, now());
insert into public.ai_generations (id, user_id, provider, model, purpose, output) values
  ('80000000-0000-0000-0000-000000000001', :A, 'mock', 'mock-1', 'explanation', 'text A'),
  ('80000000-0000-0000-0000-000000000002', :B, 'mock', 'mock-1', 'explanation', 'text B');
insert into public.lesson_progress (user_id, lesson_id, state, score)
values (:B, '30000000-0000-0000-0000-000000000001', 'completed', 80);

-- =====================================================================
-- A-001  Profiles
-- =====================================================================
select t.ok(
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'profiles'
     and (coalesce(qual, '') ~* 'profiles' or coalesce(with_check, '') ~* 'profiles')) = 0,
  'A001-01 no profiles policy queries the profiles table (no recursion)');

set role authenticated;
select set_config('request.jwt.claim.sub', :A, false);
select t.ok((select count(*) from public.profiles) = 1, 'A001-02 learner sees only own profile');
select t.ok(t.affected($$update public.profiles set display_name = 'Learner A2' where id = auth.uid()$$) = 1,
            'A001-03a learner updates own display_name (1 row)');
select t.ok((select display_name from public.profiles) = 'Learner A2',
            'A001-03b updated display_name is stored');
select t.ok(t.affected($$update public.profiles set ui_locale = 'ru', preferred_script = 'iast' where id = auth.uid()$$) = 1,
            'A001-04 learner updates own locale and script');
select t.expect_error($$update public.profiles set role = 'admin' where id = auth.uid()$$, '42501',
            'A001-05 learner cannot escalate own role');
select t.expect_error($$update public.profiles set display_name = 'x', role = 'reviewer' where id = auth.uid()$$, '42501',
            'A001-06 mixed update with role is rejected as a whole');
select t.ok((select display_name from public.profiles) = 'Learner A2', 'A001-07 rejected statement changed nothing');
select t.ok(t.affected(format($$update public.profiles set display_name = 'hacked' where id = %L$$, :B)) = 0,
            'A001-08 learner cannot update another profile (0 rows)');
select t.expect_error(format($$update public.profiles set id = %L where id = auth.uid()$$, :N3), '42501',
            'A001-09 learner cannot change profile id');
select t.expect_error(format($$insert into public.profiles (id, display_name) values (%L, 'x')$$, :N3), '42501',
            'A001-10 learner cannot create a profile for another user');
select t.expect_error($$delete from public.profiles where id = auth.uid()$$, '42501',
            'A001-11 learner cannot delete profiles');

select set_config('request.jwt.claim.sub', :N1, false);
select t.ok(t.affected($$insert into public.profiles (id, display_name) values (auth.uid(), 'New')$$) = 1,
            'A001-12a new user creates own profile');
select t.ok((select role from public.profiles) = 'learner', 'A001-12b self-created profile is a learner');
select set_config('request.jwt.claim.sub', :N2, false);
select t.expect_error($$insert into public.profiles (id, role) values (auth.uid(), 'admin')$$, '42501',
            'A001-13 new user cannot self-register with a role');

select set_config('request.jwt.claim.sub', :R1, false);
select t.expect_error($$update public.profiles set role = 'admin' where id = auth.uid()$$, '42501',
            'A001-14 reviewer cannot escalate own role');
select set_config('request.jwt.claim.sub', :ADM, false);
select t.expect_error(format($$update public.profiles set role = 'reviewer' where id = %L$$, :B), '42501',
            'A001-15 admin client session cannot change roles (server-only)');
reset role;

set role anon;
select set_config('request.jwt.claim.sub', '', false);
select t.expect_error($$select * from public.profiles$$, '42501', 'A001-16 anon cannot read profiles');
reset role;

-- Defence in depth: even if a future migration wrongly grants the role column, the trigger blocks it.
grant update (role) on public.profiles to authenticated;
set role authenticated;
select set_config('request.jwt.claim.sub', :A, false);
select t.expect_error($$update public.profiles set role = 'admin' where id = auth.uid()$$, '42501',
            'A001-17 trigger blocks role change even with a mistaken column grant');
reset role;
revoke update (role) on public.profiles from authenticated;

set role service_role;
select set_config('request.jwt.claim.sub', '', false);
select t.ok(t.affected(format($$update public.profiles set role = 'reviewer' where id = %L$$, :B)) = 1,
            'A001-18 server (service_role) can change roles');
update public.profiles set role = 'learner' where id = :B;
reset role;
select t.ok((select display_name from public.profiles where id = :B) = 'Learner B',
            'A001-19 other user profile unchanged');

-- =====================================================================
-- A-002  Review integrity
-- =====================================================================
-- Constraints / privileged writes
select t.expect_error($$insert into public.lessons (course_id, slug, order_index, title, validation_status)
  values ('10000000-0000-0000-0000-000000000001', 'x1', 9, '{"en":"x","ru":"x"}', 'verified')$$, '23514',
  'A002-01 verified without reviewer is rejected (even for the server)');
select t.expect_error(format($$insert into public.lessons (course_id, slug, order_index, title, validation_status, reviewed_by, reviewed_at)
  values ('10000000-0000-0000-0000-000000000001', 'x2', 9, '{"en":"x","ru":"x"}', 'verified', %L, now())$$, :A), '23514',
  'A002-02 reviewed_by must hold the reviewer role');
select t.expect_error($$insert into public.lessons (course_id, slug, order_index, title, published)
  values ('10000000-0000-0000-0000-000000000001', 'x3', 9, '{"en":"x","ru":"x"}', true)$$, '23514',
  'A002-03 unverified lesson cannot be published');
select t.expect_error($$insert into public.lessons (course_id, slug, order_index, title, origin)
  values ('10000000-0000-0000-0000-000000000001', 'x4', 9, '{"en":"x","ru":"x"}', 'public_domain')$$, '23514',
  'A002-04 public-domain material requires a source');
select t.expect_error(format($$insert into public.lessons (course_id, slug, order_index, title, authored_by, validation_status, reviewed_by, reviewed_at)
  values ('10000000-0000-0000-0000-000000000001', 'x5', 9, '{"en":"x","ru":"x"}', %L, 'verified', %L, now())$$, :R1, :R1), '42501',
  'A002-05 author cannot be the reviewer (even for the server)');

-- Learners
set role authenticated;
select set_config('request.jwt.claim.sub', :A, false);
select t.ok((select count(*) from public.lessons) = 1, 'A002-06 learner sees only published verified lessons');
select t.expect_error($$insert into public.lessons (course_id, slug, order_index, title)
  values ('10000000-0000-0000-0000-000000000001', 'l1', 9, '{"en":"x","ru":"x"}')$$, '42501',
  'A002-07 learner cannot create lessons');
select t.ok(t.affected($$update public.lessons set title = '{"en":"h","ru":"h"}'$$) = 0,
  'A002-08 learner cannot edit lessons (0 rows)');
select t.ok(t.affected($$update public.lessons set validation_status = 'unverified', published = false$$) = 0,
  'A002-09 learner cannot change review status (0 rows)');
reset role;

-- Reviewer workflow
set role authenticated;
select set_config('request.jwt.claim.sub', :R1, false);
select t.expect_error($$insert into public.lessons (course_id, slug, order_index, title, validation_status)
  values ('10000000-0000-0000-0000-000000000001', 'r1', 9, '{"en":"x","ru":"x"}', 'verified')$$, '42501',
  'A002-10 reviewer cannot create content as verified');
select t.expect_error($$insert into public.lessons (course_id, slug, order_index, title, published)
  values ('10000000-0000-0000-0000-000000000001', 'r2', 9, '{"en":"x","ru":"x"}', true)$$, '42501',
  'A002-11 reviewer cannot create content as published');
insert into public.lessons (id, course_id, slug, order_index, title, authored_by, revision)
  values ('30000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-000000000001', 'new', 3,
          '{"en":"New","ru":"Новый"}', :R2, 42);
select t.ok((select authored_by = :R1 and last_edited_by = :R1 and revision = 1 and validation_status = 'unverified'
             from public.lessons where slug = 'new'),
  'A002-12 author/editor forced to caller, revision starts at 1');
select t.expect_error($$update public.lessons set validation_status = 'verified' where slug = 'new'$$, '42501',
  'A002-13 author cannot verify own lesson');
select t.expect_error(format($$update public.lessons set authored_by = %L where slug = 'new'$$, :R2), '42501',
  'A002-14 authored_by cannot be reassigned by clients');

select set_config('request.jwt.claim.sub', :R2, false);
update public.lessons set validation_status = 'verified', reviewed_by = :ADM, reviewed_at = '2000-01-01'
  where slug = 'new';
select t.ok((select reviewed_by = :R2 and reviewed_at > now() - interval '1 hour' and validation_status = 'verified'
             from public.lessons where slug = 'new'),
  'A002-15 reviewer identity and timestamp are set by the DB (forgery ignored)');
update public.lessons set published = true where slug = 'new';
select t.ok((select published and reviewed_by = :R2 from public.lessons where slug = 'new'),
  'A002-16 reviewer publishes verified lesson; review record kept');
update public.lessons set revision = 99 where slug = 'new';
select t.ok((select revision = 1 from public.lessons where slug = 'new'),
  'A002-17 revision cannot be set manually');

update public.lessons set body = '{"blocks":["edited"]}' where slug = 'new';
select t.ok((select validation_status = 'unverified' and not published and reviewed_by is null and reviewed_at is null
                    and revision = 2 and last_edited_by = :R2
             from public.lessons where slug = 'new'),
  'A002-18 editing verified+published content resets review, unpublishes, bumps revision');
update public.lessons set body = '{"blocks":["edit 2"]}', validation_status = 'verified', published = true
  where slug = 'new';
select t.ok((select validation_status = 'unverified' and not published and revision = 3 from public.lessons where slug = 'new'),
  'A002-19 edit + verify in one statement still ends unverified');
select t.expect_error($$update public.lessons set validation_status = 'verified' where slug = 'new'$$, '42501',
  'A002-20 last editor cannot verify the edit');
select set_config('request.jwt.claim.sub', :R1, false);
select t.expect_error($$update public.lessons set validation_status = 'verified' where slug = 'new'$$, '42501',
  'A002-21 original author still cannot verify');
select set_config('request.jwt.claim.sub', :ADM, false);
update public.lessons set validation_status = 'verified' where slug = 'new';
select t.ok((select validation_status = 'verified' and reviewed_by = :ADM from public.lessons where slug = 'new'),
  'A002-22 independent reviewer (admin) verifies');
update public.lessons set published = true where slug = 'new';
update public.lessons set validation_status = 'in_review' where slug = 'new';
select t.ok((select validation_status = 'in_review' and not published and reviewed_by is null from public.lessons where slug = 'new'),
  'A002-23 moving back to in_review clears reviewer and unpublishes');
reset role;

-- Server edits are also not allowed to keep verified status
set role service_role;
select set_config('request.jwt.claim.sub', '', false);
update public.lessons set title = '{"en":"Vowels!","ru":"Гласные!"}' where slug = 'vowels';
select t.ok((select validation_status = 'unverified' and not published and revision = 2 from public.lessons where slug = 'vowels'),
  'A002-24 server-side edit of verified content also resets review');
update public.lessons set validation_status = 'verified', reviewed_by = :R1, reviewed_at = now() where slug = 'vowels';
update public.lessons set published = true where slug = 'vowels';
reset role;

-- Glyphs, vocabulary, passages
set role anon;
select t.ok((select count(*) from public.glyphs) = 1 and (select count(*) from public.vocabulary) = 1
            and (select count(*) from public.text_passages) = 1,
  'A002-25 anon sees only verified glyphs, vocabulary and passages');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', :A, false);
select t.ok(t.affected($$update public.glyphs set validation_status = 'verified'$$) = 0
            and t.affected($$update public.vocabulary set gloss = '{"en":"x","ru":"x"}'$$) = 0,
  'A002-26 learner cannot edit or verify glyphs/vocabulary');
select set_config('request.jwt.claim.sub', :R2, false);
update public.glyphs set iast = 'a' where devanagari = 'अ';
select t.ok((select validation_status = 'verified' and revision = 1 from public.glyphs where devanagari = 'अ'),
  'A002-27 no-op update keeps verified status');
update public.glyphs set notes = '{"en":"edited"}' where devanagari = 'अ';
update public.vocabulary set gloss = '{"en":"union","ru":"союз"}' where lemma_iast = 'yoga';
update public.text_passages set translation = '{"en":"salutation"}' where ref = '1.1';
select t.ok((select validation_status from public.glyphs where devanagari = 'अ') = 'unverified'
            and (select validation_status from public.vocabulary where lemma_iast = 'yoga') = 'unverified'
            and (select validation_status from public.text_passages where ref = '1.1') = 'unverified',
  'A002-28 edits reset verified glyphs, vocabulary and passages');
select set_config('request.jwt.claim.sub', :R1, false);
update public.vocabulary set validation_status = 'rejected', review_note = 'gloss too narrow' where lemma_iast = 'yoga';
select t.ok((select validation_status = 'rejected' and reviewed_by = :R1 from public.vocabulary where lemma_iast = 'yoga'),
  'A002-29 rejection records reviewer identity');
reset role;

-- AI generations
set role authenticated;
select set_config('request.jwt.claim.sub', :A, false);
select t.ok((select count(*) from public.ai_generations) = 1, 'A002-30 learner sees only own AI generations');
select t.ok(t.affected($$update public.ai_generations set validation_status = 'verified'$$) = 0,
  'A002-31 learner cannot verify AI output (0 rows)');
select set_config('request.jwt.claim.sub', :R1, false);
select t.expect_error($$update public.ai_generations set output = 'changed'$$, '42501',
  'A002-32 reviewer cannot change AI output (column privilege)');
update public.ai_generations set validation_status = 'verified', review_note = 'ok'
  where id = '80000000-0000-0000-0000-000000000001';
select t.ok((select validation_status = 'verified' and reviewed_by = :R1 and reviewed_at is not null
             from public.ai_generations where id = '80000000-0000-0000-0000-000000000001'),
  'A002-33 reviewer verifies AI output; identity recorded');
reset role;
select t.expect_error($$update public.ai_generations set output = 'server change'
  where id = '80000000-0000-0000-0000-000000000002'$$, '42501',
  'A002-34 AI output is immutable even for the server');

-- AI cross-checks do not verify anything (owner decision 4)
insert into public.ai_cross_checks (target_table, target_id, target_revision, provider, model, verdict)
values ('ai_generations', '80000000-0000-0000-0000-000000000002', 1, 'mock', 'mock-1', 'agrees');
select t.ok((select validation_status = 'unverified' from public.ai_generations
             where id = '80000000-0000-0000-0000-000000000002'),
  'A002-35 an AI cross-check leaves status unverified');
set role authenticated;
select set_config('request.jwt.claim.sub', :A, false);
select t.ok((select count(*) from public.ai_cross_checks) = 0, 'A002-36 learners cannot read cross-checks');
reset role;

-- Learner progress
set role authenticated;
select set_config('request.jwt.claim.sub', :A, false);
select t.ok((select count(*) from public.lesson_progress) = 0, 'A002-37 learner cannot see others'' progress');
select t.expect_error(format($$insert into public.lesson_progress (user_id, lesson_id, state)
  values (%L, '30000000-0000-0000-0000-000000000001', 'in_progress')$$, :B), '42501',
  'A002-38 learner cannot write others'' progress');
select t.ok(t.affected($$insert into public.lesson_progress (user_id, lesson_id, state)
  values (auth.uid(), '30000000-0000-0000-0000-000000000001', 'in_progress')$$) = 1,
  'A002-39 learner writes own progress');
select t.expect_error($$insert into public.xp_events (user_id, amount, reason) values (auth.uid(), 1000, 'cheat')$$, '42501',
  'A002-40 learner cannot award themselves XP');
reset role;

-- =====================================================================
-- A-006  Revision history
-- =====================================================================
select t.ok((select array_agg(revision order by id) from public.content_revisions
             where table_name = 'lessons' and row_id = '30000000-0000-0000-0000-0000000000f1')
            = array[1, 1, 1, 2, 3, 3, 3, 3]::int[],
  'A006-01 every change of a lesson is recorded with its revision');
select t.ok((select changed_by = :R2 from public.content_revisions
             where row_id = '30000000-0000-0000-0000-0000000000f1' and revision = 2 limit 1),
  'A006-02 revision records the acting user');
select t.expect_error($$update public.content_revisions set revision = 0$$, '42501',
  'A006-03 revision history is append-only');
set role authenticated;
select set_config('request.jwt.claim.sub', :A, false);
select t.ok((select count(*) from public.content_revisions) = 0, 'A006-04 learners cannot read revision history');
select set_config('request.jwt.claim.sub', :R1, false);
select t.ok((select count(*) from public.content_revisions) > 0, 'A006-05 reviewers can read revision history');
reset role;

\set QUIET off
select 'ALL DATABASE CHECKS PASSED' as result;
