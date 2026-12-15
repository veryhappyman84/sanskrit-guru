-- RLS and constraint checks. Runs after migrations on a throwaway database.
-- Any failed assertion raises an exception and aborts with a non-zero exit (ON_ERROR_STOP).
\set ON_ERROR_STOP on

grant usage on schema public to anon, authenticated;
grant select on all tables in schema public to anon, authenticated;
grant insert, update, delete on public.profiles, public.lesson_progress, public.lessons to authenticated;

-- Fixtures (as table owner, RLS bypassed)
insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000000a'),
  ('00000000-0000-0000-0000-00000000000b'),
  ('00000000-0000-0000-0000-0000000000cc');
insert into public.profiles (id, role) values
  ('00000000-0000-0000-0000-00000000000a', 'learner'),
  ('00000000-0000-0000-0000-00000000000b', 'learner'),
  ('00000000-0000-0000-0000-0000000000cc', 'reviewer');
insert into public.courses (id, slug, level, order_index, title) values
  ('10000000-0000-0000-0000-000000000001', 'devanagari', 'foundation', 1, '{"en":"Devanagari","ru":"Деванагари"}');
insert into public.lessons (course_id, slug, order_index, title, validation_status, published) values
  ('10000000-0000-0000-0000-000000000001', 'vowels', 1, '{"en":"Vowels","ru":"Гласные"}', 'verified', true),
  ('10000000-0000-0000-0000-000000000001', 'draft', 2, '{"en":"Draft","ru":"Черновик"}', 'unverified', false);
insert into public.lesson_progress (user_id, lesson_id, state, score)
  select '00000000-0000-0000-0000-00000000000b', id, 'completed', 80 from public.lessons where slug = 'vowels';

-- 1. Constraint: cannot publish unverified lesson
do $$ begin
  begin
    insert into public.lessons (course_id, slug, order_index, title, published)
      values ('10000000-0000-0000-0000-000000000001', 'bad', 3, '{"en":"x","ru":"x"}', true);
    raise exception 'FAIL: unverified lesson was published';
  exception when check_violation then raise notice 'PASS publish_requires_verified';
  end;
end $$;

-- 2. Constraint: verified AI lesson requires reviewer
do $$ begin
  begin
    insert into public.lessons (course_id, slug, order_index, title, source, validation_status)
      values ('10000000-0000-0000-0000-000000000001', 'ai', 4, '{"en":"x","ru":"x"}', 'ai_generated', 'verified');
    raise exception 'FAIL: AI lesson verified without reviewer';
  exception when check_violation then raise notice 'PASS ai_review_recorded';
  end;
end $$;

-- 3. Anonymous: sees only published lessons
set role anon;
do $$ begin
  if (select count(*) from public.lessons) <> 1 then raise exception 'FAIL: anon lesson visibility'; end if;
  if (select count(*) from public.lesson_progress) <> 0 then raise exception 'FAIL: anon sees progress'; end if;
  raise notice 'PASS anon visibility';
end $$;
reset role;

-- 4. Learner A: cannot see learner B's progress or profile
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $$ begin
  if (select count(*) from public.lesson_progress) <> 0 then raise exception 'FAIL: learner sees foreign progress'; end if;
  if (select count(*) from public.profiles) <> 1 then raise exception 'FAIL: learner sees foreign profiles'; end if;
  if (select count(*) from public.lessons) <> 1 then raise exception 'FAIL: learner sees drafts'; end if;
  raise notice 'PASS learner isolation';
end $$;

-- 5. Learner A cannot escalate own role
do $$ begin
  begin
    update public.profiles set role = 'admin' where id = auth.uid();
    raise exception 'FAIL: learner escalated role';
  exception when insufficient_privilege then raise notice 'PASS no role escalation';
  end;
end $$;

-- 6. Learner A cannot write progress for learner B
do $$ begin
  begin
    insert into public.lesson_progress (user_id, lesson_id, state)
      select '00000000-0000-0000-0000-00000000000b', id, 'in_progress' from public.lessons limit 1;
    raise exception 'FAIL: wrote foreign progress';
  exception when insufficient_privilege then raise notice 'PASS no foreign progress write';
  end;
end $$;

-- 7. Reviewer sees drafts
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000cc', false);
do $$ begin
  if (select count(*) from public.lessons) <> 2 then raise exception 'FAIL: reviewer lesson visibility'; end if;
  raise notice 'PASS reviewer visibility';
end $$;
reset role;

select 'ALL RLS CHECKS PASSED' as result;
