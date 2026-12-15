-- SEC-022 upgrade scenario, part 1: runs after migrations up to 000200 only (the Stage 00.1
-- schema, before change_kind existed). A reviewer edits a lesson; the history row written by
-- that version has change_kind = NULL.
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null
\set R1  '''00000000-0000-0000-0000-0000000000c1'''
\set R2  '''00000000-0000-0000-0000-0000000000c2'''

insert into auth.users (id) values (:R1), (:R2);
insert into public.profiles (id, display_name, role) values (:R1, 'Reviewer 1', 'reviewer'), (:R2, 'Reviewer 2', 'reviewer');
insert into public.courses (id, slug, level, order_index, title)
  values ('10000000-0000-0000-0000-000000000001', 'devanagari', 'foundation', 1, '{"en":"D","ru":"Д"}');
insert into public.lessons (id, course_id, slug, order_index, title)
  values ('30000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000001', 'legacy', 1, '{"en":"L","ru":"Л"}');

set role authenticated;
select set_config('request.jwt.claim.sub', :R1, false);
update public.lessons set body = '{"blocks":["edited by R1 before 000300"]}' where slug = 'legacy';
reset role;
select set_config('request.jwt.claim.sub', '', false);
