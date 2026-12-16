-- A01-009: idempotent learning events. Runs after rls_test.sql in the same database
-- (reuses its helpers in schema "t" and the learner profiles A and B).
\set ON_ERROR_STOP on
\set QUIET on

\set A   '''00000000-0000-0000-0000-00000000000a'''
\set D   '''00000000-0000-0000-0000-00000000000d'''
\set E1  '''10000000-0000-4000-8000-000000000001'''
\set E2  '''10000000-0000-4000-8000-000000000002'''
\set E3  '''10000000-0000-4000-8000-000000000003'''
\set E4  '''10000000-0000-4000-8000-000000000004'''
\set E5  '''10000000-0000-4000-8000-000000000005'''
\set E6  '''10000000-0000-4000-8000-000000000006'''
\set E7  '''10000000-0000-4000-8000-000000000007'''
\set E8  '''10000000-0000-4000-8000-000000000008'''
\set E9  '''10000000-0000-4000-8000-000000000009'''

-- A second learner created only for these tests (deleted at the end).
insert into auth.users (id) values (:D);
insert into public.profiles (id, display_name) values (:D, 'Learner D');

create function t.ev(id uuid, kind text, epoch int, payload jsonb, at timestamptz default now())
returns text language sql as $$
  select public.record_learning_event(id, kind::public.learning_event_kind, epoch, at, payload)
$$;
grant execute on function t.ev(uuid, text, int, jsonb, timestamptz) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select t.expect_error($$select public.record_learning_event(gen_random_uuid(), 'symbol_learned', 0, now(), '{"symbolId":"c-ka"}')$$, '42501',
  'LEV-01 anon cannot record learning events');
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', :A, false);
select t.expect_error($$insert into public.learning_events (user_id, event_id, kind, epoch, payload, occurred_at, outcome)
  values (auth.uid(), gen_random_uuid(), 'symbol_learned', 0, '{}', now(), 'applied')$$, '42501',
  'LEV-02 clients cannot insert events directly');
select t.expect_error($$insert into public.learner_lessons values (auth.uid(), 'l01-simple-vowels', gen_random_uuid(), 100, now())$$, '42501',
  'LEV-03 clients cannot write lesson completions directly');
select t.expect_error($$update public.learner_symbol_stats set mistakes = 0$$, '42501',
  'LEV-04 clients cannot update projections directly');
select t.expect_error($$update public.profiles set progress_epoch = 99 where id = auth.uid()$$, '42501',
  'LEV-05 clients cannot change their progress epoch');

-- ---------------------------------------------------------------------------
-- Idempotency
-- ---------------------------------------------------------------------------
select t.ok(t.ev(:E1, 'quiz_completed', 0,
  '{"lessonId":"l03-velars","exerciseType":"mixed","total":10,"correct":8,"score":80,"mistakes":["c-kha","c-kha"]}') = 'applied',
  'LEV-06 a valid quiz event is applied');
select t.ok(t.ev(:E1, 'quiz_completed', 0,
  '{"lessonId":"l03-velars","exerciseType":"mixed","total":10,"correct":8,"score":80,"mistakes":["c-kha","c-kha"]}',
  (select occurred_at from public.learning_events where event_id = :E1)) = 'duplicate',
  'LEV-07 replaying the same event id returns duplicate');
select t.ok((select count(*) from public.learner_quiz_attempts) = 1
  and (select mistakes from public.learner_symbol_stats where symbol_id = 'c-kha') = 2
  and (select count(*) from public.learning_events) = 1,
  'LEV-08 a replay does not increment anything twice');
select t.expect_error($$select t.ev('10000000-0000-4000-8000-000000000001', 'quiz_completed', 0,
  '{"lessonId":"l03-velars","exerciseType":"mixed","total":10,"correct":10,"score":100,"mistakes":[]}')$$, '23505',
  'LEV-09 reusing an event id with different content is rejected');

-- Lesson evidence: first pass kept, later results do not change it.
-- Note: each step is its own statement; PostgreSQL may evaluate AND operands in any order.
select t.ok(t.ev(:E2, 'quiz_completed', 0,
  '{"lessonId":"l03-velars","exerciseType":"mixed","total":10,"correct":10,"score":100,"mistakes":[]}') = 'applied',
  'LEV-10a a second passing attempt is recorded');
select t.ok(t.ev(:E3, 'quiz_completed', 0,
  '{"lessonId":"l03-velars","exerciseType":"mixed","total":10,"correct":2,"score":20,"mistakes":["c-ka","c-ka","c-ka","c-ka","c-ka","c-ka","c-ka","c-ka"]}') = 'applied',
  'LEV-10b a failed retake is recorded');
select t.ok((select quiz_event_id = :E1 and score = 80 from public.learner_lessons where lesson_id = 'l03-velars'),
  'LEV-11 lesson completion keeps the first passing attempt; a failed retake does not remove it');

-- ---------------------------------------------------------------------------
-- Validation (server-side, A01-001 / A01-008)
-- ---------------------------------------------------------------------------
select t.expect_error($$select t.ev(gen_random_uuid(), 'quiz_completed', 0, '{"lessonId":null,"exerciseType":"mixed","total":5,"correct":6,"score":120,"mistakes":[]}')$$, '22023', 'LEV-12 correct > total rejected');
select t.expect_error($$select t.ev(gen_random_uuid(), 'quiz_completed', 0, '{"lessonId":null,"exerciseType":"mixed","total":5,"correct":5,"score":90,"mistakes":[]}')$$, '22023', 'LEV-13 score inconsistent with correct/total rejected');
select t.expect_error($$select t.ev(gen_random_uuid(), 'quiz_completed', 0, '{"lessonId":"l01-simple-vowels","exerciseType":"mixed","total":1,"correct":1,"score":100,"mistakes":[]}')$$, '22023', 'LEV-14 lesson quiz with wrong question count rejected');
select t.expect_error($$select t.ev(gen_random_uuid(), 'quiz_completed', 0, '{"lessonId":null,"exerciseType":"mixed","total":5,"correct":4,"score":80,"mistakes":[]}')$$, '22023', 'LEV-15 mistakes inconsistent with wrong answers rejected');
select t.expect_error($$select t.ev(gen_random_uuid(), 'quiz_completed', 0, '{"lessonId":null,"exerciseType":"mixed","total":5,"correct":5,"score":100,"mistakes":[],"xp":1000}')$$, '22023', 'LEV-16 unknown payload fields rejected');
select t.expect_error($$select t.ev(gen_random_uuid(), 'quiz_completed', 0, '{"lessonId":null,"exerciseType":"mixed","total":5.5,"correct":5,"score":91,"mistakes":[]}')$$, '22023', 'LEV-17 non-integer counts rejected');
select t.expect_error($$select t.ev(gen_random_uuid(), 'symbol_learned', 0, '{"symbolId":"C KA"}')$$, '22023', 'LEV-18 malformed symbol id rejected');
select t.expect_error($$select t.ev(gen_random_uuid(), 'symbol_learned', 0, '{"symbolId":"c-ka"}', now() + interval '6 minutes')$$, '22023', 'LEV-19 timestamp beyond the 5-minute clock skew rejected');
select t.ok(t.ev(:E4, 'symbol_learned', 0, '{"symbolId":"c-ka"}', now() + interval '4 minutes') = 'applied', 'LEV-20 timestamp within the clock skew accepted');
select t.expect_error($$select t.ev(gen_random_uuid(), 'symbol_learned', 0, '{"symbolId":"c-ka"}', '2025-12-31T23:00:00Z')$$, '22023', 'LEV-21 timestamp before 2026 rejected');
select t.expect_error($$select t.ev(gen_random_uuid(), 'symbol_learned', 5, '{"symbolId":"c-ka"}')$$, '22023', 'LEV-22 a future epoch is rejected');

-- ---------------------------------------------------------------------------
-- Deterministic concurrent updates: last writer by occurred_at, not by arrival
-- ---------------------------------------------------------------------------
select t.ok(t.ev(:E5, 'symbol_unlearned', 0, '{"symbolId":"c-ga"}', now() - interval '1 minute') = 'applied', 'LEV-23a newer event applied');
select t.ok(t.ev(:E6, 'symbol_learned', 0, '{"symbolId":"c-ga"}', now() - interval '2 minutes') = 'applied', 'LEV-23b older event recorded');
select t.ok((select learned from public.learner_symbols where symbol_id = 'c-ga') = false,
  'LEV-23 an older event arriving later does not override a newer one');

-- ---------------------------------------------------------------------------
-- Cross-account isolation
-- ---------------------------------------------------------------------------
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', :D, false);
select t.ok((select count(*) from public.learning_events) = 0 and (select count(*) from public.learner_quiz_attempts) = 0
  and (select count(*) from public.learner_symbol_stats) = 0 and (select count(*) from public.learner_lessons) = 0,
  'LEV-24 another learner sees none of A''s events or progress');
select t.ok(t.ev(:E1, 'symbol_learned', 0, '{"symbolId":"v-a"}') = 'applied',
  'LEV-25 event ids are scoped per user (D can use the same UUID independently)');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', :A, false);
select t.ok((select count(*) from public.learner_symbols where symbol_id = 'v-a') = 0, 'LEV-26 D''s event did not touch A''s progress');

-- ---------------------------------------------------------------------------
-- Reset and stale devices
-- ---------------------------------------------------------------------------
select t.ok(t.ev(:E7, 'progress_reset', 0, '{}') = 'applied', 'LEV-27a reset applied');
select t.ok((select progress_epoch from public.profiles where id = auth.uid()) = 1
  and (select count(*) from public.learner_quiz_attempts) = 0 and (select count(*) from public.learner_lessons) = 0
  and (select count(*) from public.learner_symbols) = 0 and (select count(*) from public.learner_symbol_stats) = 0,
  'LEV-27 reset clears all progress and starts a new epoch');
select t.ok(t.ev(:E7, 'progress_reset', 0, '{}', (select occurred_at from public.learning_events where event_id = :E7)) = 'duplicate', 'LEV-28a replayed reset is a duplicate');
select t.ok((select progress_epoch from public.profiles where id = auth.uid()) = 1,
  'LEV-28 a replayed reset does not reset twice');
select t.ok(t.ev(:E8, 'quiz_completed', 0,
  '{"lessonId":"l03-velars","exerciseType":"mixed","total":10,"correct":10,"score":100,"mistakes":[]}') = 'stale', 'LEV-29a old-epoch event is answered stale');
select t.ok((select count(*) from public.learner_lessons) = 0,
  'LEV-29 an event from a stale device (old epoch) cannot restore reset progress');
select t.ok(t.ev(:E9, 'symbol_learned', 1, '{"symbolId":"c-ka"}') = 'applied', 'LEV-30a current-epoch event applied');
select t.ok((select count(*) from public.learner_symbols) = 1,
  'LEV-30 events in the current epoch apply after a reset');
reset role;

-- Account deletion cascades to learning data (D02.9 groundwork).
select t.ok((select count(*) from public.learning_events where user_id = :D) > 0, 'LEV-31 fixture: D has events');
delete from auth.users where id = :D;
select t.ok((select count(*) from public.learning_events where user_id = :D) = 0
  and (select count(*) from public.learner_symbols where user_id = :D) = 0,
  'LEV-32 deleting the account deletes its learning data');
