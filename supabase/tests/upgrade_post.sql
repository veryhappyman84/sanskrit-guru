-- SEC-022 upgrade scenario, part 2: runs after the remaining migrations (000300+).
\set ON_ERROR_STOP on
\set QUIET on
\set R1  '''00000000-0000-0000-0000-0000000000c1'''
\set R2  '''00000000-0000-0000-0000-0000000000c2'''

create schema t;
create function t.ok(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FAIL %', label; end if;
  raise notice 'PASS %', label;
end $$;
create function t.expect_error(stmt text, expected_state text, label text) returns void language plpgsql as $$
declare raised boolean := false;
begin
  begin execute stmt;
  exception when others then
    if sqlstate <> expected_state then
      raise exception 'FAIL %: expected SQLSTATE %, got % (%)', label, expected_state, sqlstate, sqlerrm;
    end if;
    raised := true;
  end;
  if not raised then raise exception 'FAIL %: statement succeeded but should fail', label; end if;
  raise notice 'PASS %', label;
end $$;
grant usage on schema t to authenticated;
grant execute on all functions in schema t to authenticated;

select t.ok(
  (select count(*) from public.content_revisions
    where row_id = '30000000-0000-0000-0000-000000000009' and change_kind is null and changed_by = :R1) >= 1,
  'UPG-01 legacy history row from R1 exists with change_kind NULL');
select t.ok((select :R1::uuid = any (public.content_editors('lessons', '30000000-0000-0000-0000-000000000009'))),
  'UPG-02 legacy NULL-kind rows count as edits in content_editors()');
select t.ok((select last_edited_by from public.lessons where slug = 'legacy') = :R1::uuid,
  'UPG-03 precondition: last_edited_by is R1');

-- A later system edit clears last_edited_by; only the legacy history row remembers R1.
select set_config('app.change_reason', 'post-upgrade normalisation', false);
update public.lessons set body = '{"blocks":["system edit after upgrade"]}' where slug = 'legacy';
select t.ok((select last_edited_by is null from public.lessons where slug = 'legacy'), 'UPG-04 system edit cleared last_edited_by');

set role authenticated;
select set_config('request.jwt.claim.sub', :R1, false);
select t.expect_error($$update public.lessons set validation_status = 'verified' where slug = 'legacy'$$, '42501',
  'UPG-05 R1 (editor recorded only in legacy history) cannot verify');
select set_config('request.jwt.claim.sub', :R2, false);
update public.lessons set validation_status = 'verified' where slug = 'legacy';
select t.ok((select validation_status = 'verified' and reviewed_by = :R2::uuid from public.lessons where slug = 'legacy'),
  'UPG-06 an independent reviewer can verify');
reset role;

\set QUIET off
select 'ALL UPGRADE CHECKS PASSED' as result;
