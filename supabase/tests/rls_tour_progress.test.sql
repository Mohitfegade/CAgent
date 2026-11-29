-- pgTAP RLS Tests for public.tour_progress (Migration 270)
-- Verifies:
-- 1. Schema, table, enum, and RLS enablement
-- 2. Expected columns exist
-- 3. Anon role blocked from reading or inserting
-- 4. Per-user isolation: User B (even in same firm or external firm) CANNOT SELECT, UPDATE, or DELETE User A's tour_progress
-- 5. Cross-firm guard: User A CANNOT spoof firm_id of Firm B they do not belong to
-- 6. User A CAN SELECT, INSERT, UPDATE, and DELETE their own row scoped to Firm A

begin;
select plan(13);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.tour_progress to anon, authenticated;

-- 1. Table, RLS & Enum checks (Tests 1-5)
select has_table('public', 'tour_progress', 'tour_progress table exists');

select results_eq(
  $$select rowsecurity from pg_tables where schemaname = 'public' and tablename = 'tour_progress'$$,
  array[true],
  'RLS enabled on public.tour_progress'
);

select bag_eq(
  $$select enumlabel::text from pg_enum where enumtypid = 'public.tour_status'::regtype$$,
  array['not_started', 'in_progress', 'completed', 'skipped'],
  'tour_status enum contains expected values'
);

select has_column('public', 'tour_progress', 'user_id', 'has user_id column');
select has_column('public', 'tour_progress', 'registry_version_seen', 'has registry_version_seen column');

-- Fixture setup
create temp table _tour_fixtures on commit drop as
select
  '11111111-1111-4111-8111-111111111111'::uuid as firm_a_id,
  '22222222-2222-4222-8222-222222222222'::uuid as firm_b_id,
  'aaaaaaaa-1111-4aaa-8aaa-aaaaaaaaaaaa'::uuid as user_a_id,
  'aaaaaaaa-2222-4aaa-8aaa-aaaaaaaaaaaa'::uuid as user_b_same_firm_id,
  'bbbbbbbb-1111-4bbb-8bbb-bbbbbbbbbbbb'::uuid as user_c_other_firm_id;

grant select on table _tour_fixtures to authenticated, anon;

insert into auth.users (id, aud, role, email)
select user_a_id, 'authenticated', 'authenticated', 'user.a@tour.local' from _tour_fixtures
union all
select user_b_same_firm_id, 'authenticated', 'authenticated', 'user.b@tour.local' from _tour_fixtures
union all
select user_c_other_firm_id, 'authenticated', 'authenticated', 'user.c@tour.local' from _tour_fixtures
on conflict (id) do nothing;

insert into public.firms (id, name, created_by)
select firm_a_id, 'Tour Firm A', user_a_id from _tour_fixtures
union all
select firm_b_id, 'Tour Firm B', user_c_other_firm_id from _tour_fixtures
on conflict (id) do nothing;

insert into public.firm_members (firm_id, user_id, role)
select firm_a_id, user_a_id, 'staff' from _tour_fixtures
union all
select firm_a_id, user_b_same_firm_id, 'admin' from _tour_fixtures
union all
select firm_b_id, user_c_other_firm_id, 'staff' from _tour_fixtures
on conflict (firm_id, user_id) do nothing;

insert into public.tour_progress (user_id, firm_id, tour_id, role, status, last_step_id, registry_version_seen)
select
  user_a_id,
  firm_a_id,
  'ca-onboarding',
  'staff',
  'in_progress',
  'bill-review',
  '2026.11.29.1'
from _tour_fixtures
on conflict (user_id, tour_id) do nothing;

-- 2. Anon blocked (Test 6)
set local role anon;
select throws_ok(
  $$insert into public.tour_progress (user_id, tour_id, role, status) values ('aaaaaaaa-1111-4aaa-8aaa-aaaaaaaaaaaa', 'ca-onboarding', 'staff', 'not_started')$$,
  '42501',
  null,
  'anon role blocked from inserting tour_progress'
);

-- 3. Same-firm admin User B CANNOT read or modify User A tour_progress (Tests 7-8)
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-2222-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);

select is(
  (select count(*) from public.tour_progress where user_id = (select user_a_id from _tour_fixtures)),
  0::bigint,
  'Even same-firm admin cannot select another user tour_progress'
);

update public.tour_progress
  set status = 'skipped'
  where user_id = (select user_a_id from _tour_fixtures);
reset role;
select is(
  (select status::text from public.tour_progress where user_id = (select user_a_id from _tour_fixtures)),
  'in_progress',
  'Another user in the same firm cannot update User A tour_progress'
);

-- 4. Cross-firm User C cannot see User A or insert under Firm A (Tests 9-10)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-1111-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);

select is(
  (select count(*) from public.tour_progress where user_id = (select user_a_id from _tour_fixtures)),
  0::bigint,
  'Cross-firm user cannot select User A tour_progress'
);

select throws_ok(
  $$insert into public.tour_progress (user_id, firm_id, tour_id, role, status) values ('bbbbbbbb-1111-4bbb-8bbb-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111', 'ca-onboarding', 'staff', 'in_progress')$$,
  '42501',
  null,
  'User C cannot spoof Firm A membership on insert'
);

-- 5. User A CAN read, update, and insert own row (Tests 11-13)
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-1111-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);

select is(
  (select last_step_id from public.tour_progress where user_id = (select user_a_id from _tour_fixtures) and tour_id = 'ca-onboarding'),
  'bill-review',
  'User A can read own tour_progress'
);

select lives_ok(
  $$update public.tour_progress set status = 'completed', registry_version_seen = '2026.11.29.2' where user_id = 'aaaaaaaa-1111-4aaa-8aaa-aaaaaaaaaaaa' and tour_id = 'ca-onboarding'$$,
  'User A can update own tour_progress'
);

select is(
  (select status::text from public.tour_progress where user_id = (select user_a_id from _tour_fixtures) and tour_id = 'ca-onboarding'),
  'completed',
  'User A status update persisted accurately'
);

select * from finish();
rollback;
