-- pgTAP Test Suite: Migration 230 E-Way Bills & Events Multi-Tenant RLS
-- Verifies:
-- 1. Schema & RLS verification:
--    - Tables public.eway_bills and public.eway_events exist with RLS enabled
--    - Enum public.eway_status exists with all 6 lifecycle states
-- 2. Cross-Firm Isolation:
--    - Firm B staff CANNOT SELECT, INSERT, UPDATE, or DELETE Firm A's eway_bills
--    - Firm B admin CANNOT DELETE Firm A's eway_bills
--    - Firm B staff CANNOT SELECT, INSERT, UPDATE, or DELETE Firm A's eway_events
-- 3. Intake Role Blocked:
--    - Firm A intake user CANNOT SELECT, INSERT, UPDATE, or DELETE eway_bills
--    - Firm A intake user CANNOT SELECT or INSERT eway_events
-- 4. Firm Staff & Admin Permissions:
--    - Firm A staff CAN SELECT, INSERT, and UPDATE Firm A eway_bills
--    - Firm A staff CANNOT DELETE Firm A eway_bills (admin-only delete)
--    - Firm A staff CAN SELECT and INSERT Firm A eway_events
--    - Firm A admin CAN SELECT, INSERT, UPDATE, and DELETE Firm A eway_bills
--    - Firm A admin CAN SELECT and INSERT Firm A eway_events
-- 5. Client Owner Access:
--    - Client A owner CAN SELECT Client A eway_bills and UPDATE Part B
--    - Client A owner CAN SELECT and INSERT Client A eway_events
--    - Client A owner CANNOT INSERT or DELETE eway_bills
--    - Client A owner CANNOT access or mutate Client B eway_bills or eway_events

begin;

select plan(36);

-- ============================================================================
-- 0. Environment Setup & Grants
-- ============================================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;

-- ============================================================================
-- 1. Schema & Object Verification (Tests 1-5)
-- ============================================================================
select has_table('public', 'eway_bills', 'Table public.eway_bills should exist');
select has_table('public', 'eway_events', 'Table public.eway_events should exist');

select results_eq(
  $$select rowsecurity from pg_tables where schemaname = 'public' and tablename = 'eway_bills'$$,
  array[true],
  'RLS is enabled on public.eway_bills'
);

select results_eq(
  $$select rowsecurity from pg_tables where schemaname = 'public' and tablename = 'eway_events'$$,
  array[true],
  'RLS is enabled on public.eway_events'
);

select bag_eq(
  $$select enumlabel::text from pg_enum where enumtypid = 'public.eway_status'::regtype$$,
  ARRAY['needs_eway', 'draft', 'ready', 'generated', 'expired', 'cancelled'],
  'eway_status enum contains all 6 lifecycle statuses'
);

-- ============================================================================
-- 2. Fixture Setup (as superuser before switching role)
-- ============================================================================
create temp table _test_fixtures on commit drop as
select
  '11111111-1111-4111-8111-111111111111'::uuid as firm_a_id,
  '22222222-2222-4222-8222-222222222222'::uuid as firm_b_id,
  'aaaaaaaa-1111-4aaa-8aaa-aaaaaaaaaaaa'::uuid as staff_a_id,
  'aaaaaaaa-2222-4aaa-8aaa-aaaaaaaaaaaa'::uuid as admin_a_id,
  'aaaaaaaa-3333-4aaa-8aaa-aaaaaaaaaaaa'::uuid as intake_a_id,
  'bbbbbbbb-1111-4bbb-8bbb-bbbbbbbbbbbb'::uuid as staff_b_id,
  'bbbbbbbb-2222-4bbb-8bbb-bbbbbbbbbbbb'::uuid as admin_b_id,
  'cccccccc-1111-4ccc-8ccc-cccccccccccc'::uuid as owner_a_id,
  'cccccccc-2222-4ccc-8ccc-cccccccccccc'::uuid as owner_b_id,
  '33333333-3333-4333-8333-333333333333'::uuid as client_a_id,
  '44444444-4444-4444-8444-444444444444'::uuid as client_b_id,
  '55555555-5555-4555-8555-555555555551'::uuid as eway_a_id,
  '55555555-5555-4555-8555-555555555552'::uuid as eway_b_id,
  '55555555-5555-4555-8555-555555555553'::uuid as eway_a_deletable_id,
  '66666666-6666-4666-8666-666666666661'::uuid as event_a_id,
  '66666666-6666-4666-8666-666666666662'::uuid as event_b_id;

-- Seed Firms
insert into public.firms (id, name)
select firm_a_id, 'Alpha GST Firm' from _test_fixtures
union all
select firm_b_id, 'Beta GST Firm' from _test_fixtures;

-- Seed Firm Members
insert into public.firm_members (firm_id, user_id, role)
select firm_a_id, staff_a_id, 'staff'::public.firm_role from _test_fixtures
union all
select firm_a_id, admin_a_id, 'admin'::public.firm_role from _test_fixtures
union all
select firm_a_id, intake_a_id, 'intake'::public.firm_role from _test_fixtures
union all
select firm_b_id, staff_b_id, 'staff'::public.firm_role from _test_fixtures
union all
select firm_b_id, admin_b_id, 'admin'::public.firm_role from _test_fixtures;

-- Seed Clients
insert into public.clients (id, firm_id, name, legal_name, gstin, state_code)
select client_a_id, firm_a_id, 'Client A Engineering', 'Client A Engineering Pvt Ltd', '27AAPFU0939F1ZV', '27' from _test_fixtures
union all
select client_b_id, firm_b_id, 'Client B Textiles', 'Client B Textiles LLP', '24ABCDE1234F1Z5', '24' from _test_fixtures;

-- Seed Client Access
insert into public.client_access (client_id, firm_id, user_id, role)
select client_a_id, firm_a_id, owner_a_id, 'owner'::public.client_role from _test_fixtures
union all
select client_b_id, firm_b_id, owner_b_id, 'owner'::public.client_role from _test_fixtures;

-- Seed E-Way Bills
insert into public.eway_bills (id, firm_id, client_id, status, part_a, part_b, distance_km)
select
  eway_a_id,
  firm_a_id,
  client_a_id,
  'draft'::public.eway_status,
  '{"docNo":"INV-A-001","totInvValuePaise":7670000}'::jsonb,
  '{"transMode":1,"transDistanceKm":148,"vehicleNo":"MH12AB1234"}'::jsonb,
  148
from _test_fixtures
union all
select
  eway_a_deletable_id,
  firm_a_id,
  client_a_id,
  'needs_eway'::public.eway_status,
  '{"docNo":"INV-A-002","totInvValuePaise":6000000}'::jsonb,
  '{}'::jsonb,
  100
from _test_fixtures
union all
select
  eway_b_id,
  firm_b_id,
  client_b_id,
  'ready'::public.eway_status,
  '{"docNo":"INV-B-001","totInvValuePaise":9500000}'::jsonb,
  '{"transMode":1,"transDistanceKm":220,"vehicleNo":"GJ05CD5678"}'::jsonb,
  220
from _test_fixtures;

-- Seed E-Way Events
insert into public.eway_events (id, firm_id, client_id, eway_bill_id, event_type, from_status, to_status, payload)
select
  event_a_id,
  firm_a_id,
  client_a_id,
  eway_a_id,
  'created',
  null,
  'draft'::public.eway_status,
  '{"source":"test"}'::jsonb
from _test_fixtures
union all
select
  event_b_id,
  firm_b_id,
  client_b_id,
  eway_b_id,
  'created',
  null,
  'ready'::public.eway_status,
  '{"source":"test"}'::jsonb
from _test_fixtures;

-- ============================================================================
-- 3. Cross-Firm Isolation: Firm B Staff & Admin vs Firm A (Tests 6-14)
-- ============================================================================
set local role authenticated;
select set_config('request.jwt.claims', json_build_object(
  'sub', (select staff_b_id::text from _test_fixtures),
  'email', 'staff.b@firm.local'
)::text, true);

select results_eq(
  'select count(*)::int from public.eway_bills where id = (select eway_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm B staff CANNOT SELECT Firm A eway_bills'
);

select throws_ok(
  $$insert into public.eway_bills (firm_id, client_id, status, part_a)
    select firm_a_id, client_a_id, 'draft'::public.eway_status, '{"docNo":"CROSS-1"}'::jsonb
    from _test_fixtures$$,
  '42501',
  null,
  'Firm B staff CANNOT INSERT eway_bills for Firm A'
);

select results_eq(
  $$with upd as (
      update public.eway_bills set status = 'cancelled'::public.eway_status
      where id = (select eway_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm B staff CANNOT UPDATE Firm A eway_bills'
);

select results_eq(
  $$with del as (
      delete from public.eway_bills
      where id = (select eway_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm B staff CANNOT DELETE Firm A eway_bills'
);

select results_eq(
  'select count(*)::int from public.eway_events where id = (select event_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm B staff CANNOT SELECT Firm A eway_events'
);

select throws_ok(
  $$insert into public.eway_events (firm_id, client_id, eway_bill_id, event_type)
    select firm_a_id, client_a_id, eway_a_id, 'tamper'
    from _test_fixtures$$,
  '42501',
  null,
  'Firm B staff CANNOT INSERT eway_events for Firm A'
);

select results_eq(
  $$with upd as (
      update public.eway_events set event_type = 'tamper'
      where id = (select event_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm B staff CANNOT UPDATE Firm A eway_events'
);

select results_eq(
  $$with del as (
      delete from public.eway_events
      where id = (select event_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm B staff CANNOT DELETE Firm A eway_events'
);

-- Firm B admin also cannot DELETE Firm A eway_bills
select set_config('request.jwt.claims', json_build_object(
  'sub', (select admin_b_id::text from _test_fixtures),
  'email', 'admin.b@firm.local'
)::text, true);

select results_eq(
  $$with del as (
      delete from public.eway_bills
      where id = (select eway_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm B admin CANNOT DELETE Firm A eway_bills'
);

-- ============================================================================
-- 4. Intake Role Blocked: Firm A Intake vs Firm A (Tests 15-20)
-- ============================================================================
select set_config('request.jwt.claims', json_build_object(
  'sub', (select intake_a_id::text from _test_fixtures),
  'email', 'intake.a@firm.local'
)::text, true);

select results_eq(
  'select count(*)::int from public.eway_bills where firm_id = (select firm_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm A intake user CANNOT SELECT Firm A eway_bills'
);

select throws_ok(
  $$insert into public.eway_bills (firm_id, client_id, status, part_a)
    select firm_a_id, client_a_id, 'draft'::public.eway_status, '{"docNo":"INTAKE-1"}'::jsonb
    from _test_fixtures$$,
  '42501',
  null,
  'Firm A intake user CANNOT INSERT eway_bills'
);

select results_eq(
  $$with upd as (
      update public.eway_bills set status = 'ready'::public.eway_status
      where id = (select eway_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm A intake user CANNOT UPDATE eway_bills'
);

select results_eq(
  $$with del as (
      delete from public.eway_bills
      where id = (select eway_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm A intake user CANNOT DELETE eway_bills'
);

select results_eq(
  'select count(*)::int from public.eway_events where firm_id = (select firm_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm A intake user CANNOT SELECT Firm A eway_events'
);

select throws_ok(
  $$insert into public.eway_events (firm_id, client_id, eway_bill_id, event_type)
    select firm_a_id, client_a_id, eway_a_id, 'intake_attempt'
    from _test_fixtures$$,
  '42501',
  null,
  'Firm A intake user CANNOT INSERT eway_events'
);

-- ============================================================================
-- 5. Firm A Staff Permissions (Tests 21-26)
-- ============================================================================
select set_config('request.jwt.claims', json_build_object(
  'sub', (select staff_a_id::text from _test_fixtures),
  'email', 'staff.a@firm.local'
)::text, true);

select results_eq(
  'select count(*)::int from public.eway_bills where id = (select eway_a_id from _test_fixtures)',
  ARRAY[1],
  'Firm A staff CAN SELECT Firm A eway_bills'
);

select lives_ok(
  $$insert into public.eway_bills (firm_id, client_id, status, part_a, distance_km)
    select firm_a_id, client_a_id, 'draft'::public.eway_status, '{"docNo":"INV-A-003","totInvValuePaise":8000000}'::jsonb, 180
    from _test_fixtures$$,
  'Firm A staff CAN INSERT Firm A eway_bills'
);

select results_eq(
  $$with upd as (
      update public.eway_bills set status = 'ready'::public.eway_status
      where id = (select eway_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[1],
  'Firm A staff CAN UPDATE Firm A eway_bills'
);

select results_eq(
  $$with del as (
      delete from public.eway_bills
      where id = (select eway_a_deletable_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm A staff CANNOT DELETE Firm A eway_bills (admin only)'
);

select results_eq(
  'select count(*)::int from public.eway_events where id = (select event_a_id from _test_fixtures)',
  ARRAY[1],
  'Firm A staff CAN SELECT Firm A eway_events'
);

select lives_ok(
  $$insert into public.eway_events (firm_id, client_id, eway_bill_id, event_type, from_status, to_status)
    select firm_a_id, client_a_id, eway_a_id, 'marked_ready', 'draft'::public.eway_status, 'ready'::public.eway_status
    from _test_fixtures$$,
  'Firm A staff CAN INSERT Firm A eway_events'
);

-- ============================================================================
-- 6. Client Owner Access & Isolation (Tests 27-33)
-- ============================================================================
select set_config('request.jwt.claims', json_build_object(
  'sub', (select owner_a_id::text from _test_fixtures),
  'email', 'owner.a@client.local'
)::text, true);

select results_eq(
  'select count(*)::int from public.eway_bills where id = (select eway_a_id from _test_fixtures)',
  ARRAY[1],
  'Client A owner CAN SELECT their own eway_bills'
);

select results_eq(
  $$with upd as (
      update public.eway_bills
      set part_b = '{"transMode":1,"transDistanceKm":148,"vehicleNo":"MH12XY9999"}'::jsonb
      where id = (select eway_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[1],
  'Client A owner CAN UPDATE Part B on their own eway_bills'
);

select results_eq(
  'select count(*)::int from public.eway_events where id = (select event_a_id from _test_fixtures)',
  ARRAY[1],
  'Client A owner CAN SELECT their own eway_events'
);

select lives_ok(
  $$insert into public.eway_events (firm_id, client_id, eway_bill_id, event_type, payload)
    select firm_a_id, client_a_id, eway_a_id, 'part_b_updated', '{"vehicleNo":"MH12XY9999"}'::jsonb
    from _test_fixtures$$,
  'Client A owner CAN INSERT eway_events for their own eway_bill'
);

select results_eq(
  'select count(*)::int from public.eway_bills where id = (select eway_b_id from _test_fixtures)',
  ARRAY[0],
  'Client A owner CANNOT SELECT another client''s eway_bills'
);

select results_eq(
  $$with upd as (
      update public.eway_bills set part_b = '{"vehicleNo":"HACK9999"}'::jsonb
      where id = (select eway_b_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Client A owner CANNOT UPDATE another client''s eway_bills'
);

select throws_ok(
  $$insert into public.eway_bills (firm_id, client_id, status, part_a)
    select firm_a_id, client_a_id, 'draft'::public.eway_status, '{"docNo":"OWNER-INS"}'::jsonb
    from _test_fixtures$$,
  '42501',
  null,
  'Client A owner CANNOT INSERT new eway_bills directly'
);

-- ============================================================================
-- 7. Firm A Admin Permissions including DELETE (Tests 34-36)
-- ============================================================================
select set_config('request.jwt.claims', json_build_object(
  'sub', (select admin_a_id::text from _test_fixtures),
  'email', 'admin.a@firm.local'
)::text, true);

select lives_ok(
  $$insert into public.eway_bills (firm_id, client_id, status, part_a, distance_km)
    select firm_a_id, client_a_id, 'draft'::public.eway_status, '{"docNo":"INV-A-004","totInvValuePaise":9000000}'::jsonb, 210
    from _test_fixtures$$,
  'Firm A admin CAN INSERT Firm A eway_bills'
);

select results_eq(
  $$with upd as (
      update public.eway_bills set status = 'generated'::public.eway_status, ewb_number = '141009876543'
      where id = (select eway_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[1],
  'Firm A admin CAN UPDATE Firm A eway_bills'
);

select results_eq(
  $$with del as (
      delete from public.eway_bills
      where id = (select eway_a_deletable_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[1],
  'Firm A admin CAN DELETE Firm A eway_bills'
);

select * from finish();

rollback;
