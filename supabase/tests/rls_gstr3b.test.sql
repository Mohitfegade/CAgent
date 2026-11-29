-- pgTAP Test Suite: Migration 240 GSTR-3B Pre-Filing Check & Payment Plan Multi-Tenant RLS
-- Verifies:
-- 1. Schema & RLS verification:
--    - Tables public.gstr3b_runs, public.gstr3b_portal_imports, public.gstr3b_diffs exist with RLS enabled
--    - Enums public.gstr3b_run_status and public.gstr3b_diff_category contain all expected values
-- 2. Cross-Firm Isolation:
--    - Firm B staff CANNOT SELECT, INSERT, UPDATE, or DELETE Firm A's runs, portal imports, or diffs
--    - Firm B admin CANNOT DELETE Firm A's runs, portal imports, or diffs
-- 3. Intake Role Blocked:
--    - Firm A intake user CANNOT SELECT, INSERT, UPDATE, or DELETE on any of the 3 GSTR-3B tables
-- 4. Firm A Staff & Admin Permissions:
--    - Firm A staff CAN SELECT, INSERT, UPDATE Firm A runs & diffs, and SELECT, INSERT portal imports
--    - Firm A staff CANNOT DELETE any Firm A GSTR-3B records (admin-only delete)
--    - Firm A admin CAN SELECT, INSERT, UPDATE, and DELETE Firm A runs, portal imports, and diffs
-- 5. Client Owner Access & Isolation:
--    - Client A owner CAN SELECT Client A gstr3b_runs and gstr3b_diffs
--    - Client A owner CANNOT SELECT, INSERT, UPDATE, or DELETE gstr3b_portal_imports
--    - Client A owner CANNOT INSERT, UPDATE, or DELETE gstr3b_runs or gstr3b_diffs
--    - Client A owner CANNOT access Client B's gstr3b_runs, gstr3b_portal_imports, or gstr3b_diffs

begin;

select plan(67);

-- ============================================================================
-- 0. Environment Setup & Grants
-- ============================================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;

-- ============================================================================
-- 1. Schema, RLS & Enum Verification (Tests 1-8)
-- ============================================================================
select has_table('public', 'gstr3b_runs', 'Table public.gstr3b_runs should exist');
select has_table('public', 'gstr3b_portal_imports', 'Table public.gstr3b_portal_imports should exist');
select has_table('public', 'gstr3b_diffs', 'Table public.gstr3b_diffs should exist');

select results_eq(
  $$select rowsecurity from pg_tables where schemaname = 'public' and tablename = 'gstr3b_runs'$$,
  array[true],
  'RLS is enabled on public.gstr3b_runs'
);

select results_eq(
  $$select rowsecurity from pg_tables where schemaname = 'public' and tablename = 'gstr3b_portal_imports'$$,
  array[true],
  'RLS is enabled on public.gstr3b_portal_imports'
);

select results_eq(
  $$select rowsecurity from pg_tables where schemaname = 'public' and tablename = 'gstr3b_diffs'$$,
  array[true],
  'RLS is enabled on public.gstr3b_diffs'
);

select bag_eq(
  $$select enumlabel::text from pg_enum where enumtypid = 'public.gstr3b_run_status'::regtype$$,
  ARRAY['draft', 'imported', 'diff_review', 'ready_to_file', 'filed_manually'],
  'gstr3b_run_status enum contains all 5 workflow statuses'
);

select bag_eq(
  $$select enumlabel::text from pg_enum where enumtypid = 'public.gstr3b_diff_category'::regtype$$,
  ARRAY['missing_in_gstr1', 'ims_action_differs', 'period_shift', 'rounding', 'rcm_mismatch', 'unknown'],
  'gstr3b_diff_category enum contains all 6 diff categories'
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
  '77777777-7777-4777-8777-777777777771'::uuid as run_a_id,
  '77777777-7777-4777-8777-777777777772'::uuid as run_b_id,
  '77777777-7777-4777-8777-777777777773'::uuid as run_a_deletable_id,
  '88888888-8888-4888-8888-888888888881'::uuid as import_a_id,
  '88888888-8888-4888-8888-888888888882'::uuid as import_b_id,
  '88888888-8888-4888-8888-888888888883'::uuid as import_a_deletable_id,
  '99999999-9999-4999-8999-999999999991'::uuid as diff_a_id,
  '99999999-9999-4999-8999-999999999992'::uuid as diff_b_id,
  '99999999-9999-4999-8999-999999999993'::uuid as diff_a_deletable_id;

grant select on table _test_fixtures to authenticated, anon;

-- Seed auth users
insert into auth.users (id, aud, role, email)
select staff_a_id, 'authenticated', 'authenticated', 'staff.a@firm.local' from _test_fixtures
union all
select admin_a_id, 'authenticated', 'authenticated', 'admin.a@firm.local' from _test_fixtures
union all
select intake_a_id, 'authenticated', 'authenticated', 'intake.a@firm.local' from _test_fixtures
union all
select staff_b_id, 'authenticated', 'authenticated', 'staff.b@firm.local' from _test_fixtures
union all
select admin_b_id, 'authenticated', 'authenticated', 'admin.b@firm.local' from _test_fixtures
union all
select owner_a_id, 'authenticated', 'authenticated', 'owner.a@client.local' from _test_fixtures
union all
select owner_b_id, 'authenticated', 'authenticated', 'owner.b@client.local' from _test_fixtures
on conflict (id) do nothing;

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
select client_a_id, firm_a_id, 'Client A Stationery', 'Client A Stationery Pvt Ltd', '27AAPFU0939F1ZV', '27' from _test_fixtures
union all
select client_b_id, firm_b_id, 'Client B Textiles', 'Client B Textiles LLP', '24ABCDE1234F1Z5', '24' from _test_fixtures;

-- Seed Client Access
insert into public.client_access (client_id, firm_id, user_id, role)
select client_a_id, firm_a_id, owner_a_id, 'owner'::public.client_role from _test_fixtures
union all
select client_b_id, firm_b_id, owner_b_id, 'owner'::public.client_role from _test_fixtures;

-- Seed GSTR-3B Runs
insert into public.gstr3b_runs (id, firm_id, client_id, period, status, computed, input_hashes)
select
  run_a_id,
  firm_a_id,
  client_a_id,
  '112026',
  'diff_review'::public.gstr3b_run_status,
  '{"period":"112026","totalCashPayablePaise":3600000}'::jsonb,
  '{"outward":"sha-a1","inward":"sha-a2"}'::jsonb
from _test_fixtures
union all
select
  run_a_deletable_id,
  firm_a_id,
  client_a_id,
  '102026',
  'draft'::public.gstr3b_run_status,
  '{"period":"102026","totalCashPayablePaise":0}'::jsonb,
  '{"outward":"sha-a3"}'::jsonb
from _test_fixtures
union all
select
  run_b_id,
  firm_b_id,
  client_b_id,
  '112026',
  'ready_to_file'::public.gstr3b_run_status,
  '{"period":"112026","totalCashPayablePaise":1800000}'::jsonb,
  '{"outward":"sha-b1"}'::jsonb
from _test_fixtures;

-- Seed GSTR-3B Portal Imports
insert into public.gstr3b_portal_imports (id, firm_id, client_id, run_id, raw, parsed)
select
  import_a_id,
  firm_a_id,
  client_a_id,
  run_a_id,
  '{"gstin":"27AAPFU0939F1ZV","ret_period":"112026"}'::jsonb,
  '{"adapterVersion":"2024.1-gstn-auto3b","gstin":"27AAPFU0939F1ZV"}'::jsonb
from _test_fixtures
union all
select
  import_a_deletable_id,
  firm_a_id,
  client_a_id,
  run_a_id,
  '{"gstin":"27AAPFU0939F1ZV","ret_period":"112026","rev":2}'::jsonb,
  '{"adapterVersion":"2024.1-gstn-auto3b","gstin":"27AAPFU0939F1ZV"}'::jsonb
from _test_fixtures
union all
select
  import_b_id,
  firm_b_id,
  client_b_id,
  run_b_id,
  '{"gstin":"24ABCDE1234F1Z5","ret_period":"112026"}'::jsonb,
  '{"adapterVersion":"2024.1-gstn-auto3b","gstin":"24ABCDE1234F1Z5"}'::jsonb
from _test_fixtures;

-- Seed GSTR-3B Diffs
insert into public.gstr3b_diffs (id, firm_id, client_id, run_id, table_ref, our_paise, portal_paise, category, explanation_code)
select
  diff_a_id,
  firm_a_id,
  client_a_id,
  run_a_id,
  '3.1(a).cgst',
  4500000,
  3600000,
  'missing_in_gstr1'::public.gstr3b_diff_category,
  'OUTWARD_INV_MISSING_IN_GSTR1'
from _test_fixtures
union all
select
  diff_a_deletable_id,
  firm_a_id,
  client_a_id,
  run_a_id,
  '4A(5).igst',
  720000,
  1260000,
  'ims_action_differs'::public.gstr3b_diff_category,
  'IMS_PENDING_EXCLUDED'
from _test_fixtures
union all
select
  diff_b_id,
  firm_b_id,
  client_b_id,
  run_b_id,
  '3.1(d).igst',
  100000,
  0,
  'rcm_mismatch'::public.gstr3b_diff_category,
  'RCM_NOT_AUTO_POPULATED'
from _test_fixtures;

-- ============================================================================
-- 3. Cross-Firm Isolation: Firm B Staff & Admin vs Firm A (Tests 9-23)
-- ============================================================================
set local role authenticated;
select set_config('request.jwt.claims', json_build_object(
  'sub', (select staff_b_id::text from _test_fixtures),
  'email', 'staff.b@firm.local'
)::text, true);

-- gstr3b_runs cross-firm
select results_eq(
  'select count(*)::int from public.gstr3b_runs where id = (select run_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm B staff CANNOT SELECT Firm A gstr3b_runs'
);

select throws_ok(
  $$insert into public.gstr3b_runs (firm_id, client_id, period, status)
    select firm_a_id, client_a_id, '092026', 'draft'::public.gstr3b_run_status
    from _test_fixtures$$,
  '42501',
  null,
  'Firm B staff CANNOT INSERT gstr3b_runs for Firm A'
);

select results_eq(
  $$with upd as (
      update public.gstr3b_runs set status = 'ready_to_file'::public.gstr3b_run_status
      where id = (select run_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm B staff CANNOT UPDATE Firm A gstr3b_runs'
);

select results_eq(
  $$with del as (
      delete from public.gstr3b_runs
      where id = (select run_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm B staff CANNOT DELETE Firm A gstr3b_runs'
);

-- gstr3b_portal_imports cross-firm
select results_eq(
  'select count(*)::int from public.gstr3b_portal_imports where id = (select import_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm B staff CANNOT SELECT Firm A gstr3b_portal_imports'
);

select throws_ok(
  $$insert into public.gstr3b_portal_imports (firm_id, client_id, run_id, raw, parsed)
    select firm_a_id, client_a_id, run_a_id, '{}'::jsonb, '{}'::jsonb
    from _test_fixtures$$,
  '42501',
  null,
  'Firm B staff CANNOT INSERT gstr3b_portal_imports for Firm A'
);

select results_eq(
  $$with upd as (
      update public.gstr3b_portal_imports set parsed = '{"tamper":true}'::jsonb
      where id = (select import_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm B staff CANNOT UPDATE Firm A gstr3b_portal_imports'
);

select results_eq(
  $$with del as (
      delete from public.gstr3b_portal_imports
      where id = (select import_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm B staff CANNOT DELETE Firm A gstr3b_portal_imports'
);

-- gstr3b_diffs cross-firm
select results_eq(
  'select count(*)::int from public.gstr3b_diffs where id = (select diff_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm B staff CANNOT SELECT Firm A gstr3b_diffs'
);

select throws_ok(
  $$insert into public.gstr3b_diffs (firm_id, client_id, run_id, table_ref, our_paise, portal_paise, explanation_code)
    select firm_a_id, client_a_id, run_a_id, '3.1(a).igst', 100, 0, 'CROSS_FIRM'
    from _test_fixtures$$,
  '42501',
  null,
  'Firm B staff CANNOT INSERT gstr3b_diffs for Firm A'
);

select results_eq(
  $$with upd as (
      update public.gstr3b_diffs set resolved = true
      where id = (select diff_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm B staff CANNOT UPDATE Firm A gstr3b_diffs'
);

select results_eq(
  $$with del as (
      delete from public.gstr3b_diffs
      where id = (select diff_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm B staff CANNOT DELETE Firm A gstr3b_diffs'
);

-- Firm B admin also cannot DELETE Firm A records
select set_config('request.jwt.claims', json_build_object(
  'sub', (select admin_b_id::text from _test_fixtures),
  'email', 'admin.b@firm.local'
)::text, true);

select results_eq(
  $$with del as (
      delete from public.gstr3b_runs
      where id = (select run_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm B admin CANNOT DELETE Firm A gstr3b_runs'
);

select results_eq(
  $$with del as (
      delete from public.gstr3b_portal_imports
      where id = (select import_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm B admin CANNOT DELETE Firm A gstr3b_portal_imports'
);

select results_eq(
  $$with del as (
      delete from public.gstr3b_diffs
      where id = (select diff_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm B admin CANNOT DELETE Firm A gstr3b_diffs'
);

-- ============================================================================
-- 4. Intake Role Strictly Blocked: Firm A Intake vs Firm A (Tests 24-33)
-- ============================================================================
select set_config('request.jwt.claims', json_build_object(
  'sub', (select intake_a_id::text from _test_fixtures),
  'email', 'intake.a@firm.local'
)::text, true);

select results_eq(
  'select count(*)::int from public.gstr3b_runs where firm_id = (select firm_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm A intake user CANNOT SELECT Firm A gstr3b_runs'
);

select throws_ok(
  $$insert into public.gstr3b_runs (firm_id, client_id, period, status)
    select firm_a_id, client_a_id, '082026', 'draft'::public.gstr3b_run_status
    from _test_fixtures$$,
  '42501',
  null,
  'Firm A intake user CANNOT INSERT gstr3b_runs'
);

select results_eq(
  $$with upd as (
      update public.gstr3b_runs set status = 'ready_to_file'::public.gstr3b_run_status
      where id = (select run_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm A intake user CANNOT UPDATE gstr3b_runs'
);

select results_eq(
  $$with del as (
      delete from public.gstr3b_runs
      where id = (select run_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm A intake user CANNOT DELETE gstr3b_runs'
);

select results_eq(
  'select count(*)::int from public.gstr3b_portal_imports where firm_id = (select firm_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm A intake user CANNOT SELECT Firm A gstr3b_portal_imports'
);

select throws_ok(
  $$insert into public.gstr3b_portal_imports (firm_id, client_id, run_id, raw, parsed)
    select firm_a_id, client_a_id, run_a_id, '{}'::jsonb, '{}'::jsonb
    from _test_fixtures$$,
  '42501',
  null,
  'Firm A intake user CANNOT INSERT gstr3b_portal_imports'
);

select results_eq(
  $$with upd as (
      update public.gstr3b_portal_imports set parsed = '{"intake":true}'::jsonb
      where id = (select import_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm A intake user CANNOT UPDATE gstr3b_portal_imports'
);

select results_eq(
  'select count(*)::int from public.gstr3b_diffs where firm_id = (select firm_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm A intake user CANNOT SELECT Firm A gstr3b_diffs'
);

select throws_ok(
  $$insert into public.gstr3b_diffs (firm_id, client_id, run_id, table_ref, our_paise, portal_paise, explanation_code)
    select firm_a_id, client_a_id, run_a_id, '3.1(a).igst', 100, 0, 'INTAKE_TRY'
    from _test_fixtures$$,
  '42501',
  null,
  'Firm A intake user CANNOT INSERT gstr3b_diffs'
);

select results_eq(
  $$with upd as (
      update public.gstr3b_diffs set resolved = true
      where id = (select diff_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm A intake user CANNOT UPDATE gstr3b_diffs'
);

-- ============================================================================
-- 5. Firm A Staff Permissions (Tests 34-44)
-- ============================================================================
select set_config('request.jwt.claims', json_build_object(
  'sub', (select staff_a_id::text from _test_fixtures),
  'email', 'staff.a@firm.local'
)::text, true);

select results_eq(
  'select count(*)::int from public.gstr3b_runs where id = (select run_a_id from _test_fixtures)',
  ARRAY[1],
  'Firm A staff CAN SELECT Firm A gstr3b_runs'
);

select lives_ok(
  $$insert into public.gstr3b_runs (firm_id, client_id, period, status, computed)
    select firm_a_id, client_a_id, '072026', 'draft'::public.gstr3b_run_status, '{"period":"072026"}'::jsonb
    from _test_fixtures$$,
  'Firm A staff CAN INSERT Firm A gstr3b_runs'
);

select results_eq(
  $$with upd as (
      update public.gstr3b_runs set status = 'imported'::public.gstr3b_run_status
      where id = (select run_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[1],
  'Firm A staff CAN UPDATE Firm A gstr3b_runs'
);

select results_eq(
  $$with del as (
      delete from public.gstr3b_runs
      where id = (select run_a_deletable_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm A staff CANNOT DELETE Firm A gstr3b_runs (admin only)'
);

select results_eq(
  'select count(*)::int from public.gstr3b_portal_imports where id = (select import_a_id from _test_fixtures)',
  ARRAY[1],
  'Firm A staff CAN SELECT Firm A gstr3b_portal_imports'
);

select lives_ok(
  $$insert into public.gstr3b_portal_imports (firm_id, client_id, run_id, raw, parsed)
    select firm_a_id, client_a_id, run_a_id, '{"gstin":"27AAPFU0939F1ZV"}'::jsonb, '{"adapterVersion":"2024.1-gstn-auto3b"}'::jsonb
    from _test_fixtures$$,
  'Firm A staff CAN INSERT Firm A gstr3b_portal_imports'
);

select results_eq(
  $$with del as (
      delete from public.gstr3b_portal_imports
      where id = (select import_a_deletable_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm A staff CANNOT DELETE Firm A gstr3b_portal_imports (admin only)'
);

select results_eq(
  'select count(*)::int from public.gstr3b_diffs where id = (select diff_a_id from _test_fixtures)',
  ARRAY[1],
  'Firm A staff CAN SELECT Firm A gstr3b_diffs'
);

select lives_ok(
  $$insert into public.gstr3b_diffs (firm_id, client_id, run_id, table_ref, our_paise, portal_paise, category, explanation_code)
    select firm_a_id, client_a_id, run_a_id, '3.1(a).sgst', 4500000, 3600000, 'missing_in_gstr1'::public.gstr3b_diff_category, 'OUTWARD_INV_MISSING_IN_GSTR1'
    from _test_fixtures$$,
  'Firm A staff CAN INSERT Firm A gstr3b_diffs'
);

select results_eq(
  $$with upd as (
      update public.gstr3b_diffs set resolved = true, resolution_note = 'GSTR-1A amendment queued'
      where id = (select diff_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[1],
  'Firm A staff CAN UPDATE Firm A gstr3b_diffs'
);

select results_eq(
  $$with del as (
      delete from public.gstr3b_diffs
      where id = (select diff_a_deletable_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm A staff CANNOT DELETE Firm A gstr3b_diffs (admin only)'
);

-- ============================================================================
-- 6. Client Owner Access & Isolation (Tests 45-59)
-- ============================================================================
select set_config('request.jwt.claims', json_build_object(
  'sub', (select owner_a_id::text from _test_fixtures),
  'email', 'owner.a@client.local'
)::text, true);

-- Own gstr3b_runs (SELECT only)
select results_eq(
  'select count(*)::int from public.gstr3b_runs where id = (select run_a_id from _test_fixtures)',
  ARRAY[1],
  'Client A owner CAN SELECT their own gstr3b_runs'
);

select throws_ok(
  $$insert into public.gstr3b_runs (firm_id, client_id, period, status)
    select firm_a_id, client_a_id, '062026', 'draft'::public.gstr3b_run_status
    from _test_fixtures$$,
  '42501',
  null,
  'Client A owner CANNOT INSERT gstr3b_runs'
);

select results_eq(
  $$with upd as (
      update public.gstr3b_runs set status = 'filed_manually'::public.gstr3b_run_status
      where id = (select run_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Client A owner CANNOT UPDATE gstr3b_runs'
);

select results_eq(
  $$with del as (
      delete from public.gstr3b_runs
      where id = (select run_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Client A owner CANNOT DELETE gstr3b_runs'
);

-- Own gstr3b_diffs (SELECT only)
select results_eq(
  'select count(*)::int from public.gstr3b_diffs where id = (select diff_a_id from _test_fixtures)',
  ARRAY[1],
  'Client A owner CAN SELECT their own gstr3b_diffs'
);

select throws_ok(
  $$insert into public.gstr3b_diffs (firm_id, client_id, run_id, table_ref, our_paise, portal_paise, explanation_code)
    select firm_a_id, client_a_id, run_a_id, '3.1(a).igst', 100, 0, 'OWNER_TRY'
    from _test_fixtures$$,
  '42501',
  null,
  'Client A owner CANNOT INSERT gstr3b_diffs'
);

select results_eq(
  $$with upd as (
      update public.gstr3b_diffs set resolved = true
      where id = (select diff_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Client A owner CANNOT UPDATE gstr3b_diffs'
);

select results_eq(
  $$with del as (
      delete from public.gstr3b_diffs
      where id = (select diff_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Client A owner CANNOT DELETE gstr3b_diffs'
);

-- Own gstr3b_portal_imports (strictly NO access)
select results_eq(
  'select count(*)::int from public.gstr3b_portal_imports where id = (select import_a_id from _test_fixtures)',
  ARRAY[0],
  'Client A owner CANNOT SELECT gstr3b_portal_imports'
);

select throws_ok(
  $$insert into public.gstr3b_portal_imports (firm_id, client_id, run_id, raw, parsed)
    select firm_a_id, client_a_id, run_a_id, '{}'::jsonb, '{}'::jsonb
    from _test_fixtures$$,
  '42501',
  null,
  'Client A owner CANNOT INSERT gstr3b_portal_imports'
);

select results_eq(
  $$with upd as (
      update public.gstr3b_portal_imports set parsed = '{"owner":true}'::jsonb
      where id = (select import_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Client A owner CANNOT UPDATE gstr3b_portal_imports'
);

select results_eq(
  $$with del as (
      delete from public.gstr3b_portal_imports
      where id = (select import_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Client A owner CANNOT DELETE gstr3b_portal_imports'
);

-- Other Client B isolation
select results_eq(
  'select count(*)::int from public.gstr3b_runs where id = (select run_b_id from _test_fixtures)',
  ARRAY[0],
  'Client A owner CANNOT SELECT another client''s gstr3b_runs'
);

select results_eq(
  'select count(*)::int from public.gstr3b_diffs where id = (select diff_b_id from _test_fixtures)',
  ARRAY[0],
  'Client A owner CANNOT SELECT another client''s gstr3b_diffs'
);

select results_eq(
  'select count(*)::int from public.gstr3b_portal_imports where id = (select import_b_id from _test_fixtures)',
  ARRAY[0],
  'Client A owner CANNOT SELECT another client''s gstr3b_portal_imports'
);

-- ============================================================================
-- 7. Firm A Admin Permissions including DELETE (Tests 60-67)
-- ============================================================================
select set_config('request.jwt.claims', json_build_object(
  'sub', (select admin_a_id::text from _test_fixtures),
  'email', 'admin.a@firm.local'
)::text, true);

select lives_ok(
  $$insert into public.gstr3b_runs (firm_id, client_id, period, status, computed)
    select firm_a_id, client_a_id, '052026', 'draft'::public.gstr3b_run_status, '{"period":"052026"}'::jsonb
    from _test_fixtures$$,
  'Firm A admin CAN INSERT Firm A gstr3b_runs'
);

select results_eq(
  $$with upd as (
      update public.gstr3b_runs set status = 'ready_to_file'::public.gstr3b_run_status
      where id = (select run_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[1],
  'Firm A admin CAN UPDATE Firm A gstr3b_runs'
);

select lives_ok(
  $$insert into public.gstr3b_portal_imports (firm_id, client_id, run_id, raw, parsed)
    select firm_a_id, client_a_id, run_a_id, '{"gstin":"27AAPFU0939F1ZV","admin":true}'::jsonb, '{"adapterVersion":"2024.1-gstn-auto3b"}'::jsonb
    from _test_fixtures$$,
  'Firm A admin CAN INSERT Firm A gstr3b_portal_imports'
);

select lives_ok(
  $$insert into public.gstr3b_diffs (firm_id, client_id, run_id, table_ref, our_paise, portal_paise, category, explanation_code)
    select firm_a_id, client_a_id, run_a_id, '3.1(d).igst', 50000, 0, 'rcm_mismatch'::public.gstr3b_diff_category, 'RCM_ADMIN_ADD'
    from _test_fixtures$$,
  'Firm A admin CAN INSERT Firm A gstr3b_diffs'
);

select results_eq(
  $$with upd as (
      update public.gstr3b_diffs set resolution_note = 'Verified by partner'
      where id = (select diff_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[1],
  'Firm A admin CAN UPDATE Firm A gstr3b_diffs'
);

select results_eq(
  $$with del as (
      delete from public.gstr3b_portal_imports
      where id = (select import_a_deletable_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[1],
  'Firm A admin CAN DELETE Firm A gstr3b_portal_imports'
);

select results_eq(
  $$with del as (
      delete from public.gstr3b_diffs
      where id = (select diff_a_deletable_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[1],
  'Firm A admin CAN DELETE Firm A gstr3b_diffs'
);

select results_eq(
  $$with del as (
      delete from public.gstr3b_runs
      where id = (select run_a_deletable_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[1],
  'Firm A admin CAN DELETE Firm A gstr3b_runs'
);

select * from finish();

rollback;
