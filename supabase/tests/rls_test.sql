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
-- Fixtures. Server writes need a reason (app.change_reason). Since the server can no
-- longer verify or publish, verified fixtures are produced by reviewer R1 in a session.
-- ---------------------------------------------------------------------------
select set_config('app.change_reason', 'test fixtures', false);
insert into auth.users (id) values (:A), (:B), (:R1), (:R2), (:ADM), (:N1), (:N2), (:N3);
insert into public.profiles (id, display_name, role) values
  (:A, 'Learner A', 'learner'), (:B, 'Learner B', 'learner'),
  (:R1, 'Reviewer 1', 'reviewer'), (:R2, 'Reviewer 2', 'reviewer'), (:ADM, 'Admin', 'admin');
insert into public.content_sources (id, slug, kind, authors, title, license, license_note) values
  ('20000000-0000-0000-0000-000000000001', 'whitney-sanskrit-grammar', 'grammar', array['W. D. Whitney'],
   'Sanskrit Grammar', 'public-domain', 'author died 1894');
insert into public.courses (id, slug, level, order_index, title) values
  ('10000000-0000-0000-0000-000000000001', 'devanagari', 'foundation', 1, '{"en":"Devanagari","ru":"Деванагари"}'),
  ('10000000-0000-0000-0000-000000000002', 'grammar', 'beginner', 2, '{"en":"Grammar","ru":"Грамматика"}');
insert into public.lessons (id, course_id, slug, order_index, title) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'vowels', 1, '{"en":"Vowels","ru":"Гласные"}'),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'draft', 2, '{"en":"Draft","ru":"Черновик"}'),
  ('30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 'consonants', 3, '{"en":"Consonants","ru":"Согласные"}'),
  ('30000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 'signs', 4, '{"en":"Signs","ru":"Знаки"}');
insert into public.glyphs (id, devanagari, iast, category, order_index) values
  ('40000000-0000-0000-0000-000000000001', 'अ', 'a', 'vowel', 1),
  ('40000000-0000-0000-0000-000000000002', 'आ', 'ā', 'vowel', 2);
insert into public.vocabulary (id, lemma_devanagari, lemma_iast, gloss, part_of_speech) values
  ('50000000-0000-0000-0000-000000000001', 'योग', 'yoga', '{"en":"yoga","ru":"йога"}', 'noun'),
  ('50000000-0000-0000-0000-000000000002', 'धर्म', 'dharma', '{"en":"dharma","ru":"дхарма"}', 'noun');
insert into public.texts (id, slug, title, source_id, license, license_note)
values ('60000000-0000-0000-0000-000000000001', 'sample', '{"en":"Sample","ru":"Пример"}',
        '20000000-0000-0000-0000-000000000001', 'public-domain', 'test');
insert into public.text_passages (id, text_id, ref, order_index, devanagari, iast, source_id)
values ('70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', '1.1', 1, 'नमः', 'namaḥ',
        '20000000-0000-0000-0000-000000000001');
insert into public.ai_generations (id, user_id, provider, model, purpose, output) values
  ('80000000-0000-0000-0000-000000000001', :A, 'mock', 'mock-1', 'explanation', 'text A'),
  ('80000000-0000-0000-0000-000000000002', :B, 'mock', 'mock-1', 'explanation', 'text B'),
  ('80000000-0000-0000-0000-000000000003', :B, 'mock', 'mock-1', 'explanation', 'text C');
insert into public.lesson_progress (user_id, lesson_id, state, score)
values (:B, '30000000-0000-0000-0000-000000000001', 'completed', 80);

set role authenticated;
select set_config('request.jwt.claim.sub', :R1, false);
update public.lessons set validation_status = 'verified'
  where slug in ('vowels', 'consonants', 'signs');
update public.lessons set published = true where slug in ('vowels', 'consonants', 'signs');
update public.glyphs set validation_status = 'verified' where devanagari = 'अ';
update public.vocabulary set validation_status = 'verified' where lemma_iast = 'yoga';
update public.text_passages set validation_status = 'verified' where ref = '1.1';
reset role;
select set_config('request.jwt.claim.sub', '', false);
select t.ok((select count(*) from public.lessons where published and validation_status = 'verified' and reviewed_by = :R1) = 3,
  'FIX-01 fixtures verified and published by reviewer session');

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

-- CHECK constraints hold on their own (triggers disabled for these four checks only).
alter table public.lessons disable trigger a_review_guard;
select t.expect_error($$insert into public.lessons (course_id, slug, order_index, title, validation_status)
  values ('10000000-0000-0000-0000-000000000001', 'c1', 9, '{"en":"x","ru":"x"}', 'verified')$$, '23514',
  'A002-01 CHECK: verified requires reviewer and timestamp');
select t.expect_error($$insert into public.lessons (course_id, slug, order_index, title, published)
  values ('10000000-0000-0000-0000-000000000001', 'c2', 9, '{"en":"x","ru":"x"}', true)$$, '23514',
  'A002-02 CHECK: publication requires verification');
select t.expect_error($$insert into public.lessons (course_id, slug, order_index, title, origin)
  values ('10000000-0000-0000-0000-000000000001', 'c3', 9, '{"en":"x","ru":"x"}', 'public_domain')$$, '23514',
  'A002-03 CHECK: public-domain material requires a source');
select t.expect_error(format($$insert into public.lessons (course_id, slug, order_index, title, authored_by, validation_status, reviewed_by, reviewed_at)
  values ('10000000-0000-0000-0000-000000000001', 'c4', 9, '{"en":"x","ru":"x"}', %L, 'verified', %L, now())$$, :R1, :R1), '23514',
  'A002-04 CHECK: author cannot be the reviewer');
alter table public.lessons enable trigger a_review_guard;

-- Owner decision 1: the server can never verify, reject or publish, and cannot impersonate a reviewer.
select t.expect_error(format($$insert into public.lessons (course_id, slug, order_index, title, validation_status, reviewed_by, reviewed_at)
  values ('10000000-0000-0000-0000-000000000001', 's1', 9, '{"en":"x","ru":"x"}', 'verified', %L, now())$$, :R1), '42501',
  'A002-05 server cannot create verified content (with a real reviewer id)');
select t.expect_error($$insert into public.lessons (course_id, slug, order_index, title, published)
  values ('10000000-0000-0000-0000-000000000001', 's2', 9, '{"en":"x","ru":"x"}', true)$$, '42501',
  'A002-06 server cannot create published content');
select t.expect_error(format($$update public.lessons set validation_status = 'verified', reviewed_by = %L, reviewed_at = now()
  where slug = 'draft'$$, :R2), '42501',
  'A002-07 server cannot verify by passing a reviewer id');
select t.expect_error($$update public.lessons set validation_status = 'rejected' where slug = 'draft'$$, '42501',
  'A002-08 server cannot reject');
select set_config('app.on_behalf_of', :R2, false);
select t.expect_error($$update public.lessons set validation_status = 'verified' where slug = 'draft'$$, '42501',
  'A002-09 server acting on behalf of a reviewer still cannot verify');
select set_config('app.on_behalf_of', '', false);
set role service_role;
select set_config('request.jwt.claim.sub', :R2, false);
select t.expect_error($$update public.lessons set validation_status = 'verified' where slug = 'draft'$$, '42501',
  'A002-10 service_role with a forged JWT subject cannot verify');
select set_config('request.jwt.claim.sub', '', false);
select t.expect_error($$update public.ai_generations set validation_status = 'verified'
  where id = '80000000-0000-0000-0000-000000000003'$$, '42501',
  'A002-12 server (e.g. an AI pipeline) cannot verify AI output');
reset role;
select t.expect_error(format($$update public.lessons set reviewed_by = %L where slug = 'vowels'$$, :R2), '42501',
  'A002-13 server cannot rewrite the reviewer of verified content');
select t.expect_error($$update public.lessons set published = true where slug = 'draft'$$, '42501',
  'A002-14 server cannot publish');
select t.ok(t.affected($$update public.lessons set published = false where slug = 'signs'$$) = 1,
  'A002-15 server may unpublish (a negative decision)');
select t.ok((select validation_status = 'verified' and reviewed_by = :R1 and not published from public.lessons where slug = 'signs'),
  'A002-16 unpublishing keeps the human review record');

-- Learners
set role authenticated;
select set_config('request.jwt.claim.sub', :A, false);
select t.ok((select count(*) from public.lessons) = 2, 'A002-17 learner sees only published verified lessons');
select t.expect_error($$insert into public.lessons (course_id, slug, order_index, title)
  values ('10000000-0000-0000-0000-000000000001', 'l1', 9, '{"en":"x","ru":"x"}')$$, '42501',
  'A002-18 learner cannot create lessons');
select t.ok(t.affected($$update public.lessons set title = '{"en":"h","ru":"h"}'$$) = 0,
  'A002-19 learner cannot edit lessons (0 rows)');
select t.ok(t.affected($$update public.lessons set validation_status = 'unverified', published = false$$) = 0,
  'A002-20 learner cannot change review status (0 rows)');
reset role;

-- Reviewer workflow
set role authenticated;
select set_config('request.jwt.claim.sub', :R1, false);
select t.expect_error($$insert into public.lessons (course_id, slug, order_index, title, validation_status)
  values ('10000000-0000-0000-0000-000000000001', 'r1', 9, '{"en":"x","ru":"x"}', 'verified')$$, '42501',
  'A002-21 reviewer cannot create content as verified');
insert into public.lessons (id, course_id, slug, order_index, title, authored_by, last_edited_by, revision)
  values ('30000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-000000000001', 'new', 5,
          '{"en":"New","ru":"Новый"}', :R2, :R2, 42);
select t.ok((select authored_by = :R1 and last_edited_by = :R1 and revision = 1 and validation_status = 'unverified'
             from public.lessons where slug = 'new'),
  'A002-22 author/editor forced to the session user; revision starts at 1');
select t.expect_error($$update public.lessons set validation_status = 'verified' where slug = 'new'$$, '42501',
  'A002-23 author cannot verify own lesson');
select t.expect_error(format($$update public.lessons set authored_by = %L where slug = 'new'$$, :R2), '42501',
  'A002-24 clients cannot reassign authorship');

select set_config('request.jwt.claim.sub', :R2, false);
update public.lessons set validation_status = 'verified', reviewed_by = :ADM, reviewed_at = '2000-01-01' where slug = 'new';
select t.ok((select reviewed_by = :R2 and reviewed_at > now() - interval '1 hour' and validation_status = 'verified'
             from public.lessons where slug = 'new'),
  'A002-25 reviewer identity and time come from the session (forged values ignored)');
update public.lessons set published = true where slug = 'new';
select t.ok((select published and reviewed_by = :R2 from public.lessons where slug = 'new'),
  'A002-26 reviewer publishes; review record kept');
update public.lessons set revision = 99, last_edited_by = :ADM where slug = 'new';
select t.ok((select revision = 1 and last_edited_by = :R1 from public.lessons where slug = 'new'),
  'A002-27 revision and last_edited_by cannot be set directly');
update public.lessons set body = '{"blocks":["edited"]}' where slug = 'new';
select t.ok((select validation_status = 'unverified' and not published and reviewed_by is null and reviewed_at is null
                    and revision = 2 and last_edited_by = :R2 from public.lessons where slug = 'new'),
  'A002-28 editing verified+published content resets review and publication, bumps revision');
update public.lessons set body = '{"blocks":["edit 2"]}', validation_status = 'verified', published = true where slug = 'new';
select t.ok((select validation_status = 'unverified' and not published and revision = 3 from public.lessons where slug = 'new'),
  'A002-29 edit + verify in one statement still ends unverified');
select t.expect_error($$update public.lessons set validation_status = 'verified' where slug = 'new'$$, '42501',
  'A002-30 last editor cannot verify');
select set_config('request.jwt.claim.sub', :R1, false);
select t.expect_error($$update public.lessons set validation_status = 'verified' where slug = 'new'$$, '42501',
  'A002-31 original author cannot verify');
select set_config('request.jwt.claim.sub', :ADM, false);
update public.lessons set validation_status = 'verified' where slug = 'new';
select t.ok((select validation_status = 'verified' and reviewed_by = :ADM from public.lessons where slug = 'new'),
  'A002-32 independent reviewer (admin) verifies');
update public.lessons set validation_status = 'in_review' where slug = 'new';
select t.ok((select validation_status = 'in_review' and not published and reviewed_by is null from public.lessons where slug = 'new'),
  'A002-33 back to in_review clears reviewer and unpublishes');
reset role;

-- Glyphs, vocabulary, passages
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select t.ok((select count(*) from public.glyphs) = 1 and (select count(*) from public.vocabulary) = 1
            and (select count(*) from public.text_passages) = 1,
  'A002-34 anon sees only verified glyphs, vocabulary and passages');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', :A, false);
select t.ok(t.affected($$update public.glyphs set validation_status = 'verified'$$) = 0
            and t.affected($$update public.vocabulary set gloss = '{"en":"x","ru":"x"}'$$) = 0,
  'A002-35 learner cannot edit or verify glyphs/vocabulary');
select set_config('request.jwt.claim.sub', :R2, false);
update public.glyphs set iast = 'a' where devanagari = 'अ';
select t.ok((select validation_status = 'verified' and revision = 1 from public.glyphs where devanagari = 'अ'),
  'A002-36 no-op update keeps verified status');
update public.glyphs set notes = '{"en":"edited"}' where devanagari = 'अ';
update public.vocabulary set gloss = '{"en":"union","ru":"союз"}' where lemma_iast = 'yoga';
update public.text_passages set translation = '{"en":"salutation"}' where ref = '1.1';
select t.ok((select validation_status from public.glyphs where devanagari = 'अ') = 'unverified'
            and (select validation_status from public.vocabulary where lemma_iast = 'yoga') = 'unverified'
            and (select validation_status from public.text_passages where ref = '1.1') = 'unverified',
  'A002-37 edits reset verified glyphs, vocabulary and passages');
select set_config('request.jwt.claim.sub', :R1, false);
update public.vocabulary set validation_status = 'rejected', review_note = 'gloss too narrow' where lemma_iast = 'yoga';
select t.ok((select validation_status = 'rejected' and reviewed_by = :R1 from public.vocabulary where lemma_iast = 'yoga'),
  'A002-38 rejection records reviewer identity');
reset role;

-- AI generations
set role authenticated;
select set_config('request.jwt.claim.sub', :A, false);
select t.ok((select count(*) from public.ai_generations) = 1, 'A002-39 learner sees only own AI generations');
select t.ok(t.affected($$update public.ai_generations set validation_status = 'verified'$$) = 0,
  'A002-40 learner cannot verify AI output (0 rows)');
select set_config('request.jwt.claim.sub', :R1, false);
select t.expect_error($$update public.ai_generations set output = 'changed'$$, '42501',
  'A002-41 reviewer cannot change AI output (column privilege)');
update public.ai_generations set validation_status = 'verified', review_note = 'ok'
  where id = '80000000-0000-0000-0000-000000000001';
select t.ok((select validation_status = 'verified' and reviewed_by = :R1 and reviewed_at is not null
             from public.ai_generations where id = '80000000-0000-0000-0000-000000000001'),
  'A002-42 human reviewer verifies AI output; identity recorded');
reset role;
select set_config('request.jwt.claim.sub', '', false);
select t.expect_error($$update public.ai_generations set output = 'server change'
  where id = '80000000-0000-0000-0000-000000000002'$$, '42501',
  'A002-43 AI output is immutable even for the server');
insert into public.ai_cross_checks (target_table, target_id, target_revision, provider, model, verdict)
values ('ai_generations', '80000000-0000-0000-0000-000000000002', 1, 'mock', 'mock-1', 'agrees');
select t.ok((select validation_status = 'unverified' from public.ai_generations
             where id = '80000000-0000-0000-0000-000000000002'),
  'A002-44 an AI cross-check leaves status unverified');
set role authenticated;
select set_config('request.jwt.claim.sub', :A, false);
select t.ok((select count(*) from public.ai_cross_checks) = 0, 'A002-45 learners cannot read cross-checks');

-- Learner data
select t.ok((select count(*) from public.lesson_progress) = 0, 'A002-46 learner cannot see others'' progress');
select t.expect_error(format($$insert into public.lesson_progress (user_id, lesson_id, state)
  values (%L, '30000000-0000-0000-0000-000000000001', 'in_progress')$$, :B), '42501',
  'A002-47 learner cannot write others'' progress');
select t.ok(t.affected($$insert into public.lesson_progress (user_id, lesson_id, state)
  values (auth.uid(), '30000000-0000-0000-0000-000000000001', 'in_progress')$$) = 1,
  'A002-48 learner writes own progress');
select t.expect_error($$insert into public.xp_events (user_id, amount, reason) values (auth.uid(), 1000, 'cheat')$$, '42501',
  'A002-49 learner cannot award themselves XP');
reset role;

-- =====================================================================
-- SRV  Server-side edits and attribution (owner decision 2)
-- =====================================================================
select set_config('request.jwt.claim.sub', '', false);
select set_config('app.on_behalf_of', '', false);
select set_config('app.change_reason', '', false);
select t.expect_error($$update public.lessons set body = '{"x":1}' where slug = 'consonants'$$, '23514',
  'SRV-01 server writes without a reason are rejected');
select set_config('app.change_reason', 'bulk import fix', false);
update public.lessons set body = '{"blocks":["system edit"]}', last_edited_by = :ADM where slug = 'consonants';
select t.ok((select validation_status = 'unverified' and not published and reviewed_by is null and revision = 2
                    and last_edited_by is null from public.lessons where slug = 'consonants'),
  'SRV-02 system edit: review and publication reset, revision bumped, last_edited_by NULL (forgery ignored)');
select t.ok((select initiator_type = 'system' and changed_by is null and reason = 'bulk import fix'
                    and change_kind = 'content' and 'body' = any (changed_fields)
             from public.content_revisions
             where row_id = '30000000-0000-0000-0000-000000000003' and revision = 2 and change_kind = 'content'),
  'SRV-03 history records initiator=system, reason, operation kind and changed fields');

select set_config('app.on_behalf_of', :R2, false);
select set_config('app.change_reason', 'editor request #12', false);
update public.lessons set body = '{"blocks":["edit on behalf of R2"]}' where slug = 'consonants';
select set_config('app.on_behalf_of', '', false);
select t.ok((select last_edited_by = :R2 and revision = 3 from public.lessons where slug = 'consonants'),
  'SRV-04 server edit on behalf of a user is attributed to that user');
select t.ok((select initiator_type = 'server_on_behalf' and changed_by = :R2 from public.content_revisions
             where row_id = '30000000-0000-0000-0000-000000000003' and revision = 3 and change_kind = 'content'),
  'SRV-05 history records initiator=server_on_behalf and the user');

select set_config('app.change_reason', 'system normalisation', false);
update public.lessons set body = '{"blocks":["system edit 2"]}' where slug = 'consonants';
select t.ok((select last_edited_by is null and revision = 4 from public.lessons where slug = 'consonants'),
  'SRV-06 a later system edit clears last_edited_by');
set role authenticated;
select set_config('request.jwt.claim.sub', :R2, false);
select t.expect_error($$update public.lessons set validation_status = 'verified' where slug = 'consonants'$$, '42501',
  'SRV-07 bypass blocked: R2 edited earlier (via server), last_edited_by is NULL, R2 still cannot verify');
select set_config('app.on_behalf_of', :ADM, false);
update public.lessons set body = '{"blocks":["client edit"]}' where slug = 'consonants';
select t.ok((select last_edited_by = :R2 from public.lessons where slug = 'consonants'),
  'SRV-08 app.on_behalf_of is ignored in client sessions (no impersonation)');
select set_config('app.on_behalf_of', '', false);
select set_config('request.jwt.claim.sub', :R1, false);
update public.lessons set validation_status = 'verified' where slug = 'consonants';
select t.ok((select validation_status = 'verified' and reviewed_by = :R1 from public.lessons where slug = 'consonants'),
  'SRV-09 an independent reviewer (never edited) can verify after server edits');
reset role;
select set_config('request.jwt.claim.sub', '', false);
select t.ok((select array_agg(initiator_type order by id) from public.content_revisions
             where row_id = '30000000-0000-0000-0000-000000000003' and change_kind in ('create', 'content'))
            = array['system', 'system', 'server_on_behalf', 'system', 'user'],
  'SRV-10 history keeps every previous editor and initiator type');

-- Authorship correction
select set_config('app.change_reason', 'attribution correction', false);
update public.lessons set authored_by = :R2 where slug = 'draft';
select t.ok((select authored_by = :R2 and revision = 2 and validation_status = 'unverified' from public.lessons where slug = 'draft'),
  'SRV-11 system attribution correction is a content change');
select set_config('app.on_behalf_of', :R2, false);
select t.expect_error(format($$update public.lessons set authored_by = %L where slug = 'draft'$$, :ADM), '42501',
  'SRV-12 attribution cannot be changed on behalf of a user');
select set_config('app.on_behalf_of', '', false);

-- =====================================================================
-- ORD  Curriculum order (owner decision 3)
-- =====================================================================
set role authenticated;
select set_config('request.jwt.claim.sub', :R2, false);
update public.lessons set order_index = 10 where slug = 'vowels';
select t.ok((select order_index = 10 and validation_status = 'verified' and reviewed_by = :R1 and published and revision = 1
             from public.lessons where slug = 'vowels'),
  'ORD-01 order_index-only change keeps verification, reviewer, revision and publication');
select t.ok((select reviewed_at from public.lessons where slug = 'vowels')
            = (select (snapshot ->> 'reviewed_at')::timestamptz from public.content_revisions
               where row_id = '30000000-0000-0000-0000-000000000001' and change_kind = 'review'
               order by id desc limit 1),
  'ORD-02 review timestamp unchanged by reordering');
select t.ok((select order_from = '1' and order_to = '10' and changed_by = :R2 and initiator_type = 'user'
             from public.curriculum_order_history where row_id = '30000000-0000-0000-0000-000000000001'),
  'ORD-03 reorder recorded in curriculum order history (from, to, who)');
update public.lessons set order_index = 11, title = '{"en":"Vowels 2","ru":"Гласные 2"}' where slug = 'vowels';
select t.ok((select order_index = 11 and validation_status = 'unverified' and not published and revision = 2
             from public.lessons where slug = 'vowels'),
  'ORD-04 order_index + content change in one statement resets review');
update public.lessons set course_id = '10000000-0000-0000-0000-000000000002' where slug = 'signs';
select t.ok((select validation_status = 'unverified' and revision = 2 from public.lessons where slug = 'signs'),
  'ORD-05 course_id change is a content change');
select set_config('request.jwt.claim.sub', :A, false);
select t.ok(t.affected($$update public.lessons set order_index = 99$$) = 0, 'ORD-06 learners cannot reorder');
select t.ok((select count(*) from public.curriculum_order_history) = 0, 'ORD-07 learners cannot read order history');
reset role;
select set_config('request.jwt.claim.sub', '', false);
select set_config('app.change_reason', 'curriculum re-sequencing', false);
update public.lessons set order_index = 7 where slug = 'consonants';
select t.ok((select validation_status = 'verified' and revision = 5 from public.lessons where slug = 'consonants'),
  'ORD-08 server reordering also keeps verification');
select t.ok((select initiator_type = 'system' and reason = 'curriculum re-sequencing' and order_to = '7'
             from public.curriculum_order_history where row_id = '30000000-0000-0000-0000-000000000003'),
  'ORD-09 server reorder recorded with initiator and reason');
update public.glyphs set order_index = 5 where devanagari = 'आ';
select t.ok((select revision = 1 from public.glyphs where devanagari = 'आ'),
  'ORD-10 glyph reordering is also order-only');

-- =====================================================================
-- A-006  Revision history
-- =====================================================================
select t.ok((select array_agg(change_kind order by id) from public.content_revisions
             where table_name = 'lessons' and row_id = '30000000-0000-0000-0000-0000000000f1')
            = array['create', 'review', 'publication', 'content', 'content', 'review', 'review'],
  'A006-01 every change of a lesson is recorded with its kind');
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

-- =====================================================================
-- SEC-021  Internal helpers are not callable by clients
-- =====================================================================
set role authenticated;
select set_config('request.jwt.claim.sub', :R1, false);
select t.expect_error($$select public.content_editors('lessons', '30000000-0000-0000-0000-0000000000f1')$$, '42501',
  'SEC021-01 reviewer cannot call content_editors() (no editor UUID disclosure)');
select set_config('request.jwt.claim.sub', :A, false);
select t.expect_error($$select public.content_editors('lessons', '30000000-0000-0000-0000-0000000000f1')$$, '42501',
  'SEC021-02 learner cannot call content_editors()');
select t.expect_error(format($$select public.role_of(%L)$$, :R1), '42501',
  'SEC021-03 clients cannot look up other users'' roles via role_of()');
select t.expect_error($$select public.is_privileged()$$, '42501', 'SEC021-04 is_privileged() not callable by clients');
select t.expect_error($$select public.current_actor()$$, '42501', 'SEC021-05 current_actor() not callable by clients');
select t.expect_error($$select public.record_revision()$$, '42501', 'SEC021-06 trigger functions not callable by clients');
select t.ok((select public.current_app_role()) = 'learner', 'SEC021-07 current_app_role() still works for RLS');
reset role;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select t.expect_error($$select public.content_editors('lessons', '30000000-0000-0000-0000-0000000000f1')$$, '42501',
  'SEC021-08 anon cannot call content_editors()');
reset role;
select t.ok(
  (select count(*) from information_schema.routine_privileges
    where routine_schema = 'public' and grantee in ('anon', 'authenticated', 'PUBLIC') and privilege_type = 'EXECUTE'
      and not (routine_name = 'current_app_role'
               or (routine_name = 'record_learning_event' and grantee = 'authenticated'))) = 0,
  'SEC021-09 clients can execute only current_app_role() (and authenticated: record_learning_event, A01-009)');
select t.ok((select prosecdef from pg_proc where proname = 'review_guard') and (select prosecdef from pg_proc where proname = 'guard_profile'),
  'SEC021-10 trigger logic runs as SECURITY DEFINER');
-- The review workflow (A002, SRV, ORD above) ran after these privilege changes, proving triggers still work.

-- SEC-022 (constraint part; the upgrade scenario is in upgrade_test.sql)
select t.expect_error($$insert into public.content_revisions (table_name, row_id, revision, validation_status, snapshot)
  values ('lessons', '30000000-0000-0000-0000-000000000001', 1, 'unverified', '{}')$$, '23514',
  'SEC022-01 new history rows must carry change_kind and initiator_type');

\set QUIET off
select 'ALL DATABASE CHECKS PASSED' as result;
