-- pgTAP Test Suite: Migration 250 Income-Tax TDS (Section 393, Income-tax Act, 2025) Multi-Tenant RLS
-- Verifies:
-- 1. Schema, RLS & Enum verification:
--    - Tables public.tds_deductor_profiles, public.vendors, public.tds_nature_map,
--      public.tds_entries, public.tds_deposits, public.tds_audit_log exist with RLS enabled
--    - Enums public.tds_pan_status, public.tds_entity_type, public.tds_entry_status contain all expected values
-- 2. Cross-Firm Isolation:
--    - Firm B staff CANNOT SELECT, INSERT, UPDATE, or DELETE Firm A records across all 6 tables
--    - Firm B admin CANNOT DELETE Firm A records across all 6 tables
-- 3. Intake Role Strictly Blocked:
--    - Firm A intake user CANNOT SELECT, INSERT, UPDATE, or DELETE on any of the 6 TDS tables
-- 4. Firm A Staff Permissions:
--    - Firm A staff CAN SELECT, INSERT, UPDATE Firm A records (except tds_audit_log UPDATE, which is immutable)
--    - Firm A staff CANNOT DELETE any Firm A TDS records (admin-only delete; tds_audit_log delete blocked for all)
-- 5. Client Owner Access & Isolation:
--    - Client A owner CAN SELECT own tds_deductor_profiles, vendors, tds_entries, tds_deposits (read-only)
--    - Client A owner CANNOT SELECT tds_nature_map or tds_audit_log
--    - Client A owner CANNOT INSERT, UPDATE, or DELETE any of the 6 TDS tables
--    - Client A owner CANNOT access Client B records across any of the 6 TDS tables
-- 6. Firm A Admin Permissions:
--    - Firm A admin CAN INSERT, UPDATE, and DELETE Firm A records on mutable TDS tables
--    - tds_audit_log remains immutable (UPDATE/DELETE blocked even for Firm A admin)

begin;

select plan(141);

-- ============================================================================
-- 0. Environment Setup & Grants
-- ============================================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;

-- ============================================================================
-- 1. Schema, RLS & Enum Verification (Tests 1-15)
-- ============================================================================
select has_table('public', 'tds_deductor_profiles', 'Table public.tds_deductor_profiles should exist');
select has_table('public', 'vendors', 'Table public.vendors should exist');
select has_table('public', 'tds_nature_map', 'Table public.tds_nature_map should exist');
select has_table('public', 'tds_entries', 'Table public.tds_entries should exist');
select has_table('public', 'tds_deposits', 'Table public.tds_deposits should exist');
select has_table('public', 'tds_audit_log', 'Table public.tds_audit_log should exist');

select results_eq(
  $$select rowsecurity from pg_tables where schemaname = 'public' and tablename = 'tds_deductor_profiles'$$,
  array[true],
  'RLS is enabled on public.tds_deductor_profiles'
);

select results_eq(
  $$select rowsecurity from pg_tables where schemaname = 'public' and tablename = 'vendors'$$,
  array[true],
  'RLS is enabled on public.vendors'
);

select results_eq(
  $$select rowsecurity from pg_tables where schemaname = 'public' and tablename = 'tds_nature_map'$$,
  array[true],
  'RLS is enabled on public.tds_nature_map'
);

select results_eq(
  $$select rowsecurity from pg_tables where schemaname = 'public' and tablename = 'tds_entries'$$,
  array[true],
  'RLS is enabled on public.tds_entries'
);

select results_eq(
  $$select rowsecurity from pg_tables where schemaname = 'public' and tablename = 'tds_deposits'$$,
  array[true],
  'RLS is enabled on public.tds_deposits'
);

select results_eq(
  $$select rowsecurity from pg_tables where schemaname = 'public' and tablename = 'tds_audit_log'$$,
  array[true],
  'RLS is enabled on public.tds_audit_log'
);

select bag_eq(
  $$select enumlabel::text from pg_enum where enumtypid = 'public.tds_pan_status'::regtype$$,
  ARRAY['valid', 'missing', 'invalid', 'inoperative'],
  'tds_pan_status enum contains all 4 PAN statuses'
);

select bag_eq(
  $$select enumlabel::text from pg_enum where enumtypid = 'public.tds_entity_type'::regtype$$,
  ARRAY['individual', 'huf', 'company', 'firm', 'aop', 'boi', 'trust', 'local_authority', 'govt', 'unknown'],
  'tds_entity_type enum contains all 10 entity types'
);

select bag_eq(
  $$select enumlabel::text from pg_enum where enumtypid = 'public.tds_entry_status'::regtype$$,
  ARRAY['not_applicable', 'below_threshold', 'to_deduct', 'deducted', 'deposited'],
  'tds_entry_status enum contains all 5 workflow statuses'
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
  '33333333-3333-4333-8333-333333333331'::uuid as client_a_id,
  '33333333-3333-4333-8333-333333333332'::uuid as client_a2_id,
  '33333333-3333-4333-8333-333333333333'::uuid as client_a3_id,
  '44444444-4444-4444-8444-444444444444'::uuid as client_b_id,
  '51111111-1111-4111-8111-000000000001'::uuid as profile_a_id,
  '51111111-1111-4111-8111-000000000002'::uuid as profile_b_id,
  '52222222-2222-4222-8222-000000000001'::uuid as vendor_a_id,
  '52222222-2222-4222-8222-000000000002'::uuid as vendor_a_deletable_id,
  '52222222-2222-4222-8222-000000000003'::uuid as vendor_b_id,
  '53333333-3333-4333-8333-000000000001'::uuid as nature_a_id,
  '53333333-3333-4333-8333-000000000002'::uuid as nature_a_deletable_id,
  '53333333-3333-4333-8333-000000000003'::uuid as nature_b_id,
  '54444444-4444-4444-8444-000000000001'::uuid as entry_a_id,
  '54444444-4444-4444-8444-000000000002'::uuid as entry_a_deletable_id,
  '54444444-4444-4444-8444-000000000003'::uuid as entry_b_id,
  '55555555-5555-4555-8555-000000000001'::uuid as deposit_a_id,
  '55555555-5555-4555-8555-000000000002'::uuid as deposit_a_deletable_id,
  '55555555-5555-4555-8555-000000000003'::uuid as deposit_b_id,
  '56666666-6666-4666-8666-000000000001'::uuid as audit_a_id,
  '56666666-6666-4666-8666-000000000002'::uuid as audit_b_id;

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
select firm_a_id, 'Alpha Tax Advisors' from _test_fixtures
union all
select firm_b_id, 'Beta Tax Advisors' from _test_fixtures;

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
select client_a_id, firm_a_id, 'Client A Manufacturing', 'Client A Manufacturing Pvt Ltd', '27AAPFU0939F1ZV', '27' from _test_fixtures
union all
select client_a2_id, firm_a_id, 'Client A2 Logistics', 'Client A2 Logistics LLP', '27AABCU9603R1ZM', '27' from _test_fixtures
union all
select client_a3_id, firm_a_id, 'Client A3 Traders', 'Client A3 Traders Pvt Ltd', '27AADCB2230M1Z2', '27' from _test_fixtures
union all
select client_b_id, firm_b_id, 'Client B Textiles', 'Client B Textiles LLP', '24ABCDE1234F1Z5', '24' from _test_fixtures;

-- Seed Client Access
insert into public.client_access (client_id, firm_id, user_id, role)
select client_a_id, firm_a_id, owner_a_id, 'owner'::public.client_role from _test_fixtures
union all
select client_b_id, firm_b_id, owner_b_id, 'owner'::public.client_role from _test_fixtures;

-- Seed tds_deductor_profiles (1 per client due to uq_tds_deductor_client; client_a2 & client_a3 left empty for INSERT tests)
insert into public.tds_deductor_profiles (id, firm_id, client_id, tan, entity_type, prev_fy_turnover_paise, tax_audit_applicable)
select profile_a_id, firm_a_id, client_a_id, 'MUMC12345A', 'company'::public.tds_entity_type, 4500000000, true from _test_fixtures
union all
select profile_b_id, firm_b_id, client_b_id, 'AHMB54321B', 'firm'::public.tds_entity_type, 2200000000, true from _test_fixtures;

-- Seed vendors
insert into public.vendors (id, firm_id, client_id, name, pan, pan_status, entity_type, lower_deduction_cert)
select vendor_a_id, firm_a_id, client_a_id, 'Sahyadri Logistics Pvt Ltd', 'AAACS1234F', 'valid'::public.tds_pan_status, 'company'::public.tds_entity_type, null from _test_fixtures
union all
select vendor_a_deletable_id, firm_a_id, client_a_id, 'Temp Vendor A', null, 'missing'::public.tds_pan_status, 'unknown'::public.tds_entity_type, null from _test_fixtures
union all
select vendor_b_id, firm_b_id, client_b_id, 'Gujarat Freight LLP', 'AABFG9988K', 'valid'::public.tds_pan_status, 'firm'::public.tds_entity_type, null from _test_fixtures;

-- Seed tds_nature_map
insert into public.tds_nature_map (id, firm_id, client_id, bill_category, match_keyword, nature_code, payment_code, confirmed_by)
select nature_a_id, firm_a_id, client_a_id, 'Freight & Transport', 'transport', 'CONTRACTOR_OTHER', '94C', staff_a_id from _test_fixtures
union all
select nature_a_deletable_id, firm_a_id, client_a_id, 'Temp Category', 'temp', 'TECHNICAL_FEES', '94J', staff_a_id from _test_fixtures
union all
select nature_b_id, firm_b_id, client_b_id, 'Office Rent', 'rent', 'RENT_LAND_BLDG', '94I', staff_b_id from _test_fixtures;

-- Seed tds_entries
insert into public.tds_entries (
  id, firm_id, client_id, vendor_id, fy, period, nature_code, payment_code, nature_confirmed,
  gross_paise, gst_paise, base_paise, rate_bps, tds_paise, net_payable_paise,
  credit_date, payment_date, deduct_date, due_date, status, blocker_codes, version
)
select
  entry_a_id, firm_a_id, client_a_id, vendor_a_id, '2026-27', '112026', 'CONTRACTOR_OTHER', '94C', true,
  5310000, 810000, 4500000, 200, 90000, 5220000,
  '2026-11-10'::date, '2026-11-12'::date, '2026-11-10'::date, '2026-12-07'::date, 'to_deduct'::public.tds_entry_status, '{}'::text[], 1
from _test_fixtures
union all
select
  entry_a_deletable_id, firm_a_id, client_a_id, vendor_a_deletable_id, '2026-27', '112026', 'CONTRACTOR_OTHER', '94C', true,
  4720000, 720000, 4000000, 2000, 800000, 3920000,
  '2026-11-15'::date, null, '2026-11-15'::date, '2026-12-07'::date, 'to_deduct'::public.tds_entry_status, ARRAY['MISSING_PAN'], 1
from _test_fixtures
union all
select
  entry_b_id, firm_b_id, client_b_id, vendor_b_id, '2026-27', '112026', 'RENT_LAND_BLDG', '94I', true,
  7670000, 1170000, 6500000, 1000, 650000, 7020000,
  '2026-11-01'::date, '2026-11-02'::date, '2026-11-01'::date, '2026-12-07'::date, 'deducted'::public.tds_entry_status, '{}'::text[], 1
from _test_fixtures;

-- Seed tds_deposits
insert into public.tds_deposits (
  id, firm_id, client_id, fy, period, payment_code, bsr_code, challan_ref,
  amount_paise, interest_paise, late_fee_paise, deposited_on
)
select
  deposit_a_id, firm_a_id, client_a_id, '2026-27', '102026', '94I', '0510002', 'CHLN-281-A001',
  650000, 0, 0, '2026-11-05'::date
from _test_fixtures
union all
select
  deposit_a_deletable_id, firm_a_id, client_a_id, '2026-27', '102026', '94C', '0510002', 'CHLN-281-A002',
  90000, 0, 0, '2026-11-06'::date
from _test_fixtures
union all
select
  deposit_b_id, firm_b_id, client_b_id, '2026-27', '102026', '94I', '0220005', 'CHLN-281-B001',
  500000, 0, 0, '2026-11-05'::date
from _test_fixtures;

-- Seed tds_audit_log
insert into public.tds_audit_log (id, firm_id, client_id, entity_type, entity_id, actor_id, action, payload)
select
  audit_a_id, firm_a_id, client_a_id, 'tds_entry', entry_a_id, staff_a_id, 'ENTRY_CREATED', '{"rateBps":200}'::jsonb
from _test_fixtures
union all
select
  audit_b_id, firm_b_id, client_b_id, 'tds_entry', entry_b_id, staff_b_id, 'ENTRY_CREATED', '{"rateBps":1000}'::jsonb
from _test_fixtures;

-- ============================================================================
-- 3. Cross-Firm Isolation: Firm B Staff & Admin vs Firm A (Tests 16-45)
-- ============================================================================
set local role authenticated;
select set_config('request.jwt.claims', json_build_object(
  'sub', (select staff_b_id::text from _test_fixtures),
  'email', 'staff.b@firm.local'
)::text, true);

-- 3a. tds_deductor_profiles cross-firm (Firm B staff)
select results_eq(
  'select count(*)::int from public.tds_deductor_profiles where id = (select profile_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm B staff CANNOT SELECT Firm A tds_deductor_profiles'
);

select throws_ok(
  $$insert into public.tds_deductor_profiles (firm_id, client_id, tan, entity_type)
    select firm_a_id, client_a2_id, 'MUMX99999X', 'company'::public.tds_entity_type
    from _test_fixtures$$,
  '42501',
  null,
  'Firm B staff CANNOT INSERT tds_deductor_profiles for Firm A'
);

select results_eq(
  $$with upd as (
      update public.tds_deductor_profiles set tan = 'MUMX00000X'
      where id = (select profile_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm B staff CANNOT UPDATE Firm A tds_deductor_profiles'
);

select results_eq(
  $$with del as (
      delete from public.tds_deductor_profiles
      where id = (select profile_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm B staff CANNOT DELETE Firm A tds_deductor_profiles'
);

-- 3b. vendors cross-firm (Firm B staff)
select results_eq(
  'select count(*)::int from public.vendors where id = (select vendor_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm B staff CANNOT SELECT Firm A vendors'
);

select throws_ok(
  $$insert into public.vendors (firm_id, client_id, name, pan_status, entity_type)
    select firm_a_id, client_a_id, 'Rogue Vendor', 'missing'::public.tds_pan_status, 'company'::public.tds_entity_type
    from _test_fixtures$$,
  '42501',
  null,
  'Firm B staff CANNOT INSERT vendors for Firm A'
);

select results_eq(
  $$with upd as (
      update public.vendors set name = 'Tampered Vendor'
      where id = (select vendor_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm B staff CANNOT UPDATE Firm A vendors'
);

select results_eq(
  $$with del as (
      delete from public.vendors
      where id = (select vendor_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm B staff CANNOT DELETE Firm A vendors'
);

-- 3c. tds_nature_map cross-firm (Firm B staff)
select results_eq(
  'select count(*)::int from public.tds_nature_map where id = (select nature_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm B staff CANNOT SELECT Firm A tds_nature_map'
);

select throws_ok(
  $$insert into public.tds_nature_map (firm_id, client_id, bill_category, nature_code, payment_code)
    select firm_a_id, client_a_id, 'Cross Firm', 'PROFESSIONAL_FEES', '94J'
    from _test_fixtures$$,
  '42501',
  null,
  'Firm B staff CANNOT INSERT tds_nature_map for Firm A'
);

select results_eq(
  $$with upd as (
      update public.tds_nature_map set nature_code = 'RENT_LAND_BLDG'
      where id = (select nature_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm B staff CANNOT UPDATE Firm A tds_nature_map'
);

select results_eq(
  $$with del as (
      delete from public.tds_nature_map
      where id = (select nature_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm B staff CANNOT DELETE Firm A tds_nature_map'
);

-- 3d. tds_entries cross-firm (Firm B staff)
select results_eq(
  'select count(*)::int from public.tds_entries where id = (select entry_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm B staff CANNOT SELECT Firm A tds_entries'
);

select throws_ok(
  $$insert into public.tds_entries (
      firm_id, client_id, vendor_id, fy, period, nature_code, payment_code,
      gross_paise, gst_paise, base_paise, rate_bps, tds_paise, net_payable_paise,
      credit_date, deduct_date, due_date
    )
    select firm_a_id, client_a_id, vendor_a_id, '2026-27', '112026', 'CONTRACTOR_OTHER', '94C',
           100000, 0, 100000, 200, 2000, 98000,
           '2026-11-20'::date, '2026-11-20'::date, '2026-12-07'::date
    from _test_fixtures$$,
  '42501',
  null,
  'Firm B staff CANNOT INSERT tds_entries for Firm A'
);

select results_eq(
  $$with upd as (
      update public.tds_entries set status = 'deposited'::public.tds_entry_status
      where id = (select entry_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm B staff CANNOT UPDATE Firm A tds_entries'
);

select results_eq(
  $$with del as (
      delete from public.tds_entries
      where id = (select entry_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm B staff CANNOT DELETE Firm A tds_entries'
);

-- 3e. tds_deposits cross-firm (Firm B staff)
select results_eq(
  'select count(*)::int from public.tds_deposits where id = (select deposit_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm B staff CANNOT SELECT Firm A tds_deposits'
);

select throws_ok(
  $$insert into public.tds_deposits (firm_id, client_id, fy, period, payment_code, challan_ref, amount_paise, deposited_on)
    select firm_a_id, client_a_id, '2026-27', '112026', '94C', 'CROSS-CHLN', 10000, '2026-11-25'::date
    from _test_fixtures$$,
  '42501',
  null,
  'Firm B staff CANNOT INSERT tds_deposits for Firm A'
);

select results_eq(
  $$with upd as (
      update public.tds_deposits set challan_ref = 'TAMPERED'
      where id = (select deposit_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm B staff CANNOT UPDATE Firm A tds_deposits'
);

select results_eq(
  $$with del as (
      delete from public.tds_deposits
      where id = (select deposit_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm B staff CANNOT DELETE Firm A tds_deposits'
);

-- 3f. tds_audit_log cross-firm (Firm B staff)
select results_eq(
  'select count(*)::int from public.tds_audit_log where id = (select audit_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm B staff CANNOT SELECT Firm A tds_audit_log'
);

select throws_ok(
  $$insert into public.tds_audit_log (firm_id, client_id, entity_type, entity_id, action)
    select firm_a_id, client_a_id, 'tds_entry', entry_a_id, 'CROSS_FIRM_LOG'
    from _test_fixtures$$,
  '42501',
  null,
  'Firm B staff CANNOT INSERT tds_audit_log for Firm A'
);

select results_eq(
  $$with upd as (
      update public.tds_audit_log set action = 'TAMPERED'
      where id = (select audit_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm B staff CANNOT UPDATE Firm A tds_audit_log'
);

select results_eq(
  $$with del as (
      delete from public.tds_audit_log
      where id = (select audit_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm B staff CANNOT DELETE Firm A tds_audit_log'
);

-- 3g. Firm B admin also cannot DELETE Firm A records across all 6 tables
select set_config('request.jwt.claims', json_build_object(
  'sub', (select admin_b_id::text from _test_fixtures),
  'email', 'admin.b@firm.local'
)::text, true);

select results_eq(
  $$with del as (
      delete from public.tds_deductor_profiles where id = (select profile_a_id from _test_fixtures) returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm B admin CANNOT DELETE Firm A tds_deductor_profiles'
);

select results_eq(
  $$with del as (
      delete from public.vendors where id = (select vendor_a_id from _test_fixtures) returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm B admin CANNOT DELETE Firm A vendors'
);

select results_eq(
  $$with del as (
      delete from public.tds_nature_map where id = (select nature_a_id from _test_fixtures) returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm B admin CANNOT DELETE Firm A tds_nature_map'
);

select results_eq(
  $$with del as (
      delete from public.tds_entries where id = (select entry_a_id from _test_fixtures) returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm B admin CANNOT DELETE Firm A tds_entries'
);

select results_eq(
  $$with del as (
      delete from public.tds_deposits where id = (select deposit_a_id from _test_fixtures) returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm B admin CANNOT DELETE Firm A tds_deposits'
);

select results_eq(
  $$with del as (
      delete from public.tds_audit_log where id = (select audit_a_id from _test_fixtures) returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm B admin CANNOT DELETE Firm A tds_audit_log'
);

-- ============================================================================
-- 4. Intake Role Strictly Blocked: Firm A Intake vs Firm A (Tests 46-69)
-- ============================================================================
select set_config('request.jwt.claims', json_build_object(
  'sub', (select intake_a_id::text from _test_fixtures),
  'email', 'intake.a@firm.local'
)::text, true);

-- 4a. tds_deductor_profiles (intake blocked)
select results_eq(
  'select count(*)::int from public.tds_deductor_profiles where firm_id = (select firm_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm A intake user CANNOT SELECT Firm A tds_deductor_profiles'
);

select throws_ok(
  $$insert into public.tds_deductor_profiles (firm_id, client_id, tan, entity_type)
    select firm_a_id, client_a2_id, 'MUMX11111X', 'company'::public.tds_entity_type
    from _test_fixtures$$,
  '42501',
  null,
  'Firm A intake user CANNOT INSERT tds_deductor_profiles'
);

select results_eq(
  $$with upd as (
      update public.tds_deductor_profiles set tan = 'INTAKE000X'
      where id = (select profile_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm A intake user CANNOT UPDATE tds_deductor_profiles'
);

select results_eq(
  $$with del as (
      delete from public.tds_deductor_profiles
      where id = (select profile_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm A intake user CANNOT DELETE tds_deductor_profiles'
);

-- 4b. vendors (intake blocked)
select results_eq(
  'select count(*)::int from public.vendors where firm_id = (select firm_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm A intake user CANNOT SELECT Firm A vendors'
);

select throws_ok(
  $$insert into public.vendors (firm_id, client_id, name, pan_status, entity_type)
    select firm_a_id, client_a_id, 'Intake Vendor', 'missing'::public.tds_pan_status, 'unknown'::public.tds_entity_type
    from _test_fixtures$$,
  '42501',
  null,
  'Firm A intake user CANNOT INSERT vendors'
);

select results_eq(
  $$with upd as (
      update public.vendors set name = 'Intake Edit'
      where id = (select vendor_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm A intake user CANNOT UPDATE vendors'
);

select results_eq(
  $$with del as (
      delete from public.vendors
      where id = (select vendor_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm A intake user CANNOT DELETE vendors'
);

-- 4c. tds_nature_map (intake blocked)
select results_eq(
  'select count(*)::int from public.tds_nature_map where firm_id = (select firm_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm A intake user CANNOT SELECT Firm A tds_nature_map'
);

select throws_ok(
  $$insert into public.tds_nature_map (firm_id, client_id, bill_category, nature_code, payment_code)
    select firm_a_id, client_a_id, 'Intake Cat', 'CONTRACTOR_OTHER', '94C'
    from _test_fixtures$$,
  '42501',
  null,
  'Firm A intake user CANNOT INSERT tds_nature_map'
);

select results_eq(
  $$with upd as (
      update public.tds_nature_map set nature_code = 'TECHNICAL_FEES'
      where id = (select nature_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm A intake user CANNOT UPDATE tds_nature_map'
);

select results_eq(
  $$with del as (
      delete from public.tds_nature_map
      where id = (select nature_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm A intake user CANNOT DELETE tds_nature_map'
);

-- 4d. tds_entries (intake blocked)
select results_eq(
  'select count(*)::int from public.tds_entries where firm_id = (select firm_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm A intake user CANNOT SELECT Firm A tds_entries'
);

select throws_ok(
  $$insert into public.tds_entries (
      firm_id, client_id, vendor_id, fy, period, nature_code, payment_code,
      gross_paise, gst_paise, base_paise, rate_bps, tds_paise, net_payable_paise,
      credit_date, deduct_date, due_date
    )
    select firm_a_id, client_a_id, vendor_a_id, '2026-27', '112026', 'CONTRACTOR_OTHER', '94C',
           100000, 0, 100000, 200, 2000, 98000,
           '2026-11-20'::date, '2026-11-20'::date, '2026-12-07'::date
    from _test_fixtures$$,
  '42501',
  null,
  'Firm A intake user CANNOT INSERT tds_entries'
);

select results_eq(
  $$with upd as (
      update public.tds_entries set status = 'deducted'::public.tds_entry_status
      where id = (select entry_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm A intake user CANNOT UPDATE tds_entries'
);

select results_eq(
  $$with del as (
      delete from public.tds_entries
      where id = (select entry_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm A intake user CANNOT DELETE tds_entries'
);

-- 4e. tds_deposits (intake blocked)
select results_eq(
  'select count(*)::int from public.tds_deposits where firm_id = (select firm_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm A intake user CANNOT SELECT Firm A tds_deposits'
);

select throws_ok(
  $$insert into public.tds_deposits (firm_id, client_id, fy, period, payment_code, challan_ref, amount_paise, deposited_on)
    select firm_a_id, client_a_id, '2026-27', '112026', '94C', 'INTAKE-CHLN', 10000, '2026-11-25'::date
    from _test_fixtures$$,
  '42501',
  null,
  'Firm A intake user CANNOT INSERT tds_deposits'
);

select results_eq(
  $$with upd as (
      update public.tds_deposits set challan_ref = 'INTAKE-EDIT'
      where id = (select deposit_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm A intake user CANNOT UPDATE tds_deposits'
);

select results_eq(
  $$with del as (
      delete from public.tds_deposits
      where id = (select deposit_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm A intake user CANNOT DELETE tds_deposits'
);

-- 4f. tds_audit_log (intake blocked)
select results_eq(
  'select count(*)::int from public.tds_audit_log where firm_id = (select firm_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm A intake user CANNOT SELECT Firm A tds_audit_log'
);

select throws_ok(
  $$insert into public.tds_audit_log (firm_id, client_id, entity_type, entity_id, action)
    select firm_a_id, client_a_id, 'tds_entry', entry_a_id, 'INTAKE_TRY'
    from _test_fixtures$$,
  '42501',
  null,
  'Firm A intake user CANNOT INSERT tds_audit_log'
);

select results_eq(
  $$with upd as (
      update public.tds_audit_log set action = 'INTAKE_UPD'
      where id = (select audit_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm A intake user CANNOT UPDATE tds_audit_log'
);

select results_eq(
  $$with del as (
      delete from public.tds_audit_log
      where id = (select audit_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm A intake user CANNOT DELETE tds_audit_log'
);

-- ============================================================================
-- 5. Firm A Staff Permissions (Tests 70-93)
-- ============================================================================
select set_config('request.jwt.claims', json_build_object(
  'sub', (select staff_a_id::text from _test_fixtures),
  'email', 'staff.a@firm.local'
)::text, true);

-- 5a. tds_deductor_profiles (staff)
select results_eq(
  'select count(*)::int from public.tds_deductor_profiles where id = (select profile_a_id from _test_fixtures)',
  ARRAY[1],
  'Firm A staff CAN SELECT Firm A tds_deductor_profiles'
);

select lives_ok(
  $$insert into public.tds_deductor_profiles (firm_id, client_id, tan, entity_type, prev_fy_turnover_paise, tax_audit_applicable)
    select firm_a_id, client_a2_id, 'MUMD22222B', 'firm'::public.tds_entity_type, 1500000000, true
    from _test_fixtures$$,
  'Firm A staff CAN INSERT Firm A tds_deductor_profiles'
);

select results_eq(
  $$with upd as (
      update public.tds_deductor_profiles set prev_fy_turnover_paise = 4600000000
      where id = (select profile_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[1],
  'Firm A staff CAN UPDATE Firm A tds_deductor_profiles'
);

select results_eq(
  $$with del as (
      delete from public.tds_deductor_profiles
      where id = (select profile_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm A staff CANNOT DELETE Firm A tds_deductor_profiles (admin only)'
);

-- 5b. vendors (staff)
select results_eq(
  'select count(*)::int from public.vendors where id = (select vendor_a_id from _test_fixtures)',
  ARRAY[1],
  'Firm A staff CAN SELECT Firm A vendors'
);

select lives_ok(
  $$insert into public.vendors (firm_id, client_id, name, pan, pan_status, entity_type)
    select firm_a_id, client_a_id, 'Staff Added Consultant', 'AABFC4455M', 'valid'::public.tds_pan_status, 'firm'::public.tds_entity_type
    from _test_fixtures$$,
  'Firm A staff CAN INSERT Firm A vendors'
);

select results_eq(
  $$with upd as (
      update public.vendors set phone = '+919820012345'
      where id = (select vendor_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[1],
  'Firm A staff CAN UPDATE Firm A vendors'
);

select results_eq(
  $$with del as (
      delete from public.vendors
      where id = (select vendor_a_deletable_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm A staff CANNOT DELETE Firm A vendors (admin only)'
);

-- 5c. tds_nature_map (staff)
select results_eq(
  'select count(*)::int from public.tds_nature_map where id = (select nature_a_id from _test_fixtures)',
  ARRAY[1],
  'Firm A staff CAN SELECT Firm A tds_nature_map'
);

select lives_ok(
  $$insert into public.tds_nature_map (firm_id, client_id, bill_category, match_keyword, nature_code, payment_code)
    select firm_a_id, client_a_id, 'Legal Retainer', 'advocate', 'PROFESSIONAL_FEES', '94J'
    from _test_fixtures$$,
  'Firm A staff CAN INSERT Firm A tds_nature_map'
);

select results_eq(
  $$with upd as (
      update public.tds_nature_map set match_keyword = 'logistics'
      where id = (select nature_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[1],
  'Firm A staff CAN UPDATE Firm A tds_nature_map'
);

select results_eq(
  $$with del as (
      delete from public.tds_nature_map
      where id = (select nature_a_deletable_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm A staff CANNOT DELETE Firm A tds_nature_map (admin only)'
);

-- 5d. tds_entries (staff)
select results_eq(
  'select count(*)::int from public.tds_entries where id = (select entry_a_id from _test_fixtures)',
  ARRAY[1],
  'Firm A staff CAN SELECT Firm A tds_entries'
);

select lives_ok(
  $$insert into public.tds_entries (
      firm_id, client_id, vendor_id, fy, period, nature_code, payment_code, nature_confirmed,
      gross_paise, gst_paise, base_paise, rate_bps, tds_paise, net_payable_paise,
      credit_date, deduct_date, due_date, status
    )
    select firm_a_id, client_a_id, vendor_a_id, '2026-27', '112026', 'CONTRACTOR_OTHER', '94C', true,
           2360000, 360000, 2000000, 200, 40000, 2320000,
           '2026-11-22'::date, '2026-11-22'::date, '2026-12-07'::date, 'to_deduct'::public.tds_entry_status
    from _test_fixtures$$,
  'Firm A staff CAN INSERT Firm A tds_entries'
);

select results_eq(
  $$with upd as (
      update public.tds_entries set status = 'deducted'::public.tds_entry_status
      where id = (select entry_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[1],
  'Firm A staff CAN UPDATE Firm A tds_entries'
);

select results_eq(
  $$with del as (
      delete from public.tds_entries
      where id = (select entry_a_deletable_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm A staff CANNOT DELETE Firm A tds_entries (admin only)'
);

-- 5e. tds_deposits (staff)
select results_eq(
  'select count(*)::int from public.tds_deposits where id = (select deposit_a_id from _test_fixtures)',
  ARRAY[1],
  'Firm A staff CAN SELECT Firm A tds_deposits'
);

select lives_ok(
  $$insert into public.tds_deposits (firm_id, client_id, fy, period, payment_code, bsr_code, challan_ref, amount_paise, deposited_on)
    select firm_a_id, client_a_id, '2026-27', '112026', '94C', '0510002', 'CHLN-281-STAFF-01', 90000, '2026-11-28'::date
    from _test_fixtures$$,
  'Firm A staff CAN INSERT Firm A tds_deposits'
);

select results_eq(
  $$with upd as (
      update public.tds_deposits set bsr_code = '0510099'
      where id = (select deposit_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[1],
  'Firm A staff CAN UPDATE Firm A tds_deposits'
);

select results_eq(
  $$with del as (
      delete from public.tds_deposits
      where id = (select deposit_a_deletable_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm A staff CANNOT DELETE Firm A tds_deposits (admin only)'
);

-- 5f. tds_audit_log (staff: SELECT + INSERT allowed; UPDATE + DELETE blocked because immutable)
select results_eq(
  'select count(*)::int from public.tds_audit_log where id = (select audit_a_id from _test_fixtures)',
  ARRAY[1],
  'Firm A staff CAN SELECT Firm A tds_audit_log'
);

select lives_ok(
  $$insert into public.tds_audit_log (firm_id, client_id, entity_type, entity_id, actor_id, action, payload)
    select firm_a_id, client_a_id, 'tds_entry', entry_a_id, staff_a_id, 'MARKED_DEDUCTED', '{"status":"deducted"}'::jsonb
    from _test_fixtures$$,
  'Firm A staff CAN INSERT Firm A tds_audit_log'
);

select results_eq(
  $$with upd as (
      update public.tds_audit_log set action = 'TAMPERED'
      where id = (select audit_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm A staff CANNOT UPDATE Firm A tds_audit_log (immutable)'
);

select results_eq(
  $$with del as (
      delete from public.tds_audit_log
      where id = (select audit_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm A staff CANNOT DELETE Firm A tds_audit_log (immutable)'
);

-- ============================================================================
-- 6. Client Owner Access & Isolation (Tests 94-123)
-- ============================================================================
select set_config('request.jwt.claims', json_build_object(
  'sub', (select owner_a_id::text from _test_fixtures),
  'email', 'owner.a@client.local'
)::text, true);

-- 6a. Own tds_deductor_profiles (SELECT only)
select results_eq(
  'select count(*)::int from public.tds_deductor_profiles where id = (select profile_a_id from _test_fixtures)',
  ARRAY[1],
  'Client A owner CAN SELECT their own tds_deductor_profiles'
);

select throws_ok(
  $$insert into public.tds_deductor_profiles (firm_id, client_id, tan, entity_type)
    select firm_a_id, client_a3_id, 'MUMO00001A', 'company'::public.tds_entity_type
    from _test_fixtures$$,
  '42501',
  null,
  'Client A owner CANNOT INSERT tds_deductor_profiles'
);

select results_eq(
  $$with upd as (
      update public.tds_deductor_profiles set tan = 'OWNEREDIT1'
      where id = (select profile_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Client A owner CANNOT UPDATE tds_deductor_profiles'
);

select results_eq(
  $$with del as (
      delete from public.tds_deductor_profiles
      where id = (select profile_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Client A owner CANNOT DELETE tds_deductor_profiles'
);

-- 6b. Own vendors (SELECT only)
select results_eq(
  'select count(*)::int from public.vendors where id = (select vendor_a_id from _test_fixtures)',
  ARRAY[1],
  'Client A owner CAN SELECT their own vendors'
);

select throws_ok(
  $$insert into public.vendors (firm_id, client_id, name, pan_status, entity_type)
    select firm_a_id, client_a_id, 'Owner Added Vendor', 'missing'::public.tds_pan_status, 'unknown'::public.tds_entity_type
    from _test_fixtures$$,
  '42501',
  null,
  'Client A owner CANNOT INSERT vendors'
);

select results_eq(
  $$with upd as (
      update public.vendors set name = 'Owner Edited Vendor'
      where id = (select vendor_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Client A owner CANNOT UPDATE vendors'
);

select results_eq(
  $$with del as (
      delete from public.vendors
      where id = (select vendor_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Client A owner CANNOT DELETE vendors'
);

-- 6c. Own tds_entries (SELECT only)
select results_eq(
  'select count(*)::int from public.tds_entries where id = (select entry_a_id from _test_fixtures)',
  ARRAY[1],
  'Client A owner CAN SELECT their own tds_entries'
);

select throws_ok(
  $$insert into public.tds_entries (
      firm_id, client_id, vendor_id, fy, period, nature_code, payment_code,
      gross_paise, gst_paise, base_paise, rate_bps, tds_paise, net_payable_paise,
      credit_date, deduct_date, due_date
    )
    select firm_a_id, client_a_id, vendor_a_id, '2026-27', '112026', 'CONTRACTOR_OTHER', '94C',
           100000, 0, 100000, 200, 2000, 98000,
           '2026-11-22'::date, '2026-11-22'::date, '2026-12-07'::date
    from _test_fixtures$$,
  '42501',
  null,
  'Client A owner CANNOT INSERT tds_entries'
);

select results_eq(
  $$with upd as (
      update public.tds_entries set status = 'deposited'::public.tds_entry_status
      where id = (select entry_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Client A owner CANNOT UPDATE tds_entries'
);

select results_eq(
  $$with del as (
      delete from public.tds_entries
      where id = (select entry_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Client A owner CANNOT DELETE tds_entries'
);

-- 6d. Own tds_deposits (SELECT only)
select results_eq(
  'select count(*)::int from public.tds_deposits where id = (select deposit_a_id from _test_fixtures)',
  ARRAY[1],
  'Client A owner CAN SELECT their own tds_deposits'
);

select throws_ok(
  $$insert into public.tds_deposits (firm_id, client_id, fy, period, payment_code, challan_ref, amount_paise, deposited_on)
    select firm_a_id, client_a_id, '2026-27', '112026', '94C', 'OWNER-CHLN', 5000, '2026-11-25'::date
    from _test_fixtures$$,
  '42501',
  null,
  'Client A owner CANNOT INSERT tds_deposits'
);

select results_eq(
  $$with upd as (
      update public.tds_deposits set challan_ref = 'OWNER-EDIT'
      where id = (select deposit_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Client A owner CANNOT UPDATE tds_deposits'
);

select results_eq(
  $$with del as (
      delete from public.tds_deposits
      where id = (select deposit_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Client A owner CANNOT DELETE tds_deposits'
);

-- 6e. tds_nature_map (strictly NO access for client owner)
select results_eq(
  'select count(*)::int from public.tds_nature_map where id = (select nature_a_id from _test_fixtures)',
  ARRAY[0],
  'Client A owner CANNOT SELECT tds_nature_map'
);

select throws_ok(
  $$insert into public.tds_nature_map (firm_id, client_id, bill_category, nature_code, payment_code)
    select firm_a_id, client_a_id, 'Owner Cat', 'CONTRACTOR_OTHER', '94C'
    from _test_fixtures$$,
  '42501',
  null,
  'Client A owner CANNOT INSERT tds_nature_map'
);

select results_eq(
  $$with upd as (
      update public.tds_nature_map set nature_code = 'OWNER_EDIT'
      where id = (select nature_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Client A owner CANNOT UPDATE tds_nature_map'
);

select results_eq(
  $$with del as (
      delete from public.tds_nature_map
      where id = (select nature_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Client A owner CANNOT DELETE tds_nature_map'
);

-- 6f. tds_audit_log (strictly NO access for client owner)
select results_eq(
  'select count(*)::int from public.tds_audit_log where id = (select audit_a_id from _test_fixtures)',
  ARRAY[0],
  'Client A owner CANNOT SELECT tds_audit_log'
);

select throws_ok(
  $$insert into public.tds_audit_log (firm_id, client_id, entity_type, entity_id, action)
    select firm_a_id, client_a_id, 'tds_entry', entry_a_id, 'OWNER_TRY'
    from _test_fixtures$$,
  '42501',
  null,
  'Client A owner CANNOT INSERT tds_audit_log'
);

select results_eq(
  $$with upd as (
      update public.tds_audit_log set action = 'OWNER_UPD'
      where id = (select audit_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Client A owner CANNOT UPDATE tds_audit_log'
);

select results_eq(
  $$with del as (
      delete from public.tds_audit_log
      where id = (select audit_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Client A owner CANNOT DELETE tds_audit_log'
);

-- 6g. Other Client B isolation across all 6 tables
select results_eq(
  'select count(*)::int from public.tds_deductor_profiles where id = (select profile_b_id from _test_fixtures)',
  ARRAY[0],
  'Client A owner CANNOT SELECT another client''s tds_deductor_profiles'
);

select results_eq(
  'select count(*)::int from public.vendors where id = (select vendor_b_id from _test_fixtures)',
  ARRAY[0],
  'Client A owner CANNOT SELECT another client''s vendors'
);

select results_eq(
  'select count(*)::int from public.tds_nature_map where id = (select nature_b_id from _test_fixtures)',
  ARRAY[0],
  'Client A owner CANNOT SELECT another client''s tds_nature_map'
);

select results_eq(
  'select count(*)::int from public.tds_entries where id = (select entry_b_id from _test_fixtures)',
  ARRAY[0],
  'Client A owner CANNOT SELECT another client''s tds_entries'
);

select results_eq(
  'select count(*)::int from public.tds_deposits where id = (select deposit_b_id from _test_fixtures)',
  ARRAY[0],
  'Client A owner CANNOT SELECT another client''s tds_deposits'
);

select results_eq(
  'select count(*)::int from public.tds_audit_log where id = (select audit_b_id from _test_fixtures)',
  ARRAY[0],
  'Client A owner CANNOT SELECT another client''s tds_audit_log'
);

-- ============================================================================
-- 7. Firm A Admin Permissions including DELETE (Tests 124-141)
-- ============================================================================
select set_config('request.jwt.claims', json_build_object(
  'sub', (select admin_a_id::text from _test_fixtures),
  'email', 'admin.a@firm.local'
)::text, true);

-- 7a. tds_deductor_profiles (admin)
select lives_ok(
  $$insert into public.tds_deductor_profiles (firm_id, client_id, tan, entity_type, prev_fy_turnover_paise, tax_audit_applicable)
    select firm_a_id, client_a3_id, 'MUME33333C', 'company'::public.tds_entity_type, 8000000000, true
    from _test_fixtures$$,
  'Firm A admin CAN INSERT Firm A tds_deductor_profiles'
);

select results_eq(
  $$with upd as (
      update public.tds_deductor_profiles set tan = 'MUMC12345Z'
      where id = (select profile_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[1],
  'Firm A admin CAN UPDATE Firm A tds_deductor_profiles'
);

select results_eq(
  $$with del as (
      delete from public.tds_deductor_profiles
      where client_id = (select client_a2_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[1],
  'Firm A admin CAN DELETE Firm A tds_deductor_profiles'
);

-- 7b. vendors (admin)
select lives_ok(
  $$insert into public.vendors (firm_id, client_id, name, pan, pan_status, entity_type)
    select firm_a_id, client_a_id, 'Admin Added Vendor', 'AAACA9876C', 'valid'::public.tds_pan_status, 'company'::public.tds_entity_type
    from _test_fixtures$$,
  'Firm A admin CAN INSERT Firm A vendors'
);

select results_eq(
  $$with upd as (
      update public.vendors set pan_status = 'valid'::public.tds_pan_status
      where id = (select vendor_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[1],
  'Firm A admin CAN UPDATE Firm A vendors'
);

select results_eq(
  $$with del as (
      delete from public.vendors
      where id = (select vendor_a_deletable_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[1],
  'Firm A admin CAN DELETE Firm A vendors'
);

-- 7c. tds_nature_map (admin)
select lives_ok(
  $$insert into public.tds_nature_map (firm_id, client_id, bill_category, match_keyword, nature_code, payment_code)
    select firm_a_id, client_a_id, 'Brokerage', 'commission', 'COMMISSION_BROKERAGE', '94H'
    from _test_fixtures$$,
  'Firm A admin CAN INSERT Firm A tds_nature_map'
);

select results_eq(
  $$with upd as (
      update public.tds_nature_map set confirmed_by = (select admin_a_id from _test_fixtures)
      where id = (select nature_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[1],
  'Firm A admin CAN UPDATE Firm A tds_nature_map'
);

select results_eq(
  $$with del as (
      delete from public.tds_nature_map
      where id = (select nature_a_deletable_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[1],
  'Firm A admin CAN DELETE Firm A tds_nature_map'
);

-- 7d. tds_entries (admin)
select lives_ok(
  $$insert into public.tds_entries (
      firm_id, client_id, vendor_id, fy, period, nature_code, payment_code, nature_confirmed,
      gross_paise, gst_paise, base_paise, rate_bps, tds_paise, net_payable_paise,
      credit_date, deduct_date, due_date, status
    )
    select firm_a_id, client_a_id, vendor_a_id, '2026-27', '112026', 'CONTRACTOR_OTHER', '94C', true,
           1180000, 180000, 1000000, 200, 20000, 1160000,
           '2026-11-26'::date, '2026-11-26'::date, '2026-12-07'::date, 'to_deduct'::public.tds_entry_status
    from _test_fixtures$$,
  'Firm A admin CAN INSERT Firm A tds_entries'
);

select results_eq(
  $$with upd as (
      update public.tds_entries set status = 'deposited'::public.tds_entry_status
      where id = (select entry_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[1],
  'Firm A admin CAN UPDATE Firm A tds_entries'
);

select results_eq(
  $$with del as (
      delete from public.tds_entries
      where id = (select entry_a_deletable_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[1],
  'Firm A admin CAN DELETE Firm A tds_entries'
);

-- 7e. tds_deposits (admin)
select lives_ok(
  $$insert into public.tds_deposits (firm_id, client_id, fy, period, payment_code, bsr_code, challan_ref, amount_paise, deposited_on)
    select firm_a_id, client_a_id, '2026-27', '112026', '94C', '0510002', 'CHLN-281-ADMIN-01', 20000, '2026-11-29'::date
    from _test_fixtures$$,
  'Firm A admin CAN INSERT Firm A tds_deposits'
);

select results_eq(
  $$with upd as (
      update public.tds_deposits set challan_ref = 'CHLN-281-A001-VERIFIED'
      where id = (select deposit_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[1],
  'Firm A admin CAN UPDATE Firm A tds_deposits'
);

select results_eq(
  $$with del as (
      delete from public.tds_deposits
      where id = (select deposit_a_deletable_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[1],
  'Firm A admin CAN DELETE Firm A tds_deposits'
);

-- 7f. tds_audit_log (admin: INSERT allowed; UPDATE + DELETE strictly blocked because immutable)
select lives_ok(
  $$insert into public.tds_audit_log (firm_id, client_id, entity_type, entity_id, actor_id, action, payload)
    select firm_a_id, client_a_id, 'tds_deposit', deposit_a_id, admin_a_id, 'CHALLAN_VERIFIED', '{"challan":"CHLN-281-A001-VERIFIED"}'::jsonb
    from _test_fixtures$$,
  'Firm A admin CAN INSERT Firm A tds_audit_log'
);

select results_eq(
  $$with upd as (
      update public.tds_audit_log set action = 'ADMIN_TAMPER'
      where id = (select audit_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from upd$$,
  ARRAY[0],
  'Firm A admin CANNOT UPDATE Firm A tds_audit_log (immutable)'
);

select results_eq(
  $$with del as (
      delete from public.tds_audit_log
      where id = (select audit_a_id from _test_fixtures)
      returning 1
    ) select count(*)::int from del$$,
  ARRAY[0],
  'Firm A admin CANNOT DELETE Firm A tds_audit_log (immutable)'
);

select * from finish();

rollback;
