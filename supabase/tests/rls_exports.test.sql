-- pgTAP Test Suite: Migration 190 Exports, Sales Invoice Lines, RLS & create_export RPC
-- Verifies:
-- 1. Schema verification:
--    - Tables public.exports and public.sales_invoice_lines exist
--    - RLS is enabled on public.exports and public.sales_invoice_lines
--    - Enum public.export_kind exists with required values ('ims_action_sheet', 'recon_summary', 'gstr1_json')
--    - Stored procedure create_export signature and privilege hardening (revoked from anon/public)
-- 2. Tenancy & Access Control on public.exports:
--    - Firm Staff CAN insert and select exports for their clients
--    - Client Owner is DENIED (select returns 0 rows, insert fails RLS check)
--    - Unrelated Firm User is DENIED (select returns 0 rows, insert fails RLS check)
--    - Anon is DENIED (select returns 0 rows, insert fails RLS check)
-- 3. Stored Procedure public.create_export verification:
--    - Calling create_export without an approved reconciliation run throws 'NO_APPROVED_RECONCILIATION_RUN'
--    - Calling create_export after a reconciliation run has approved user decisions succeeds
--    - create_export returns valid JSON confirming approved status
--    - create_export generates a row in public.exports
--    - create_export sets approved_by to the caller
--    - create_export sets approved_at timestamp
--    - Client Owner cannot call create_export (throws FORBIDDEN_NOT_FIRM_MEMBER)
--    - Anon cannot call create_export (permission denied)
-- 4. Tenancy & Access Control on public.sales_invoice_lines:
--    - Firm Staff CAN insert and select lines on sales invoices belonging to their firm
--    - Client Owner is DENIED (select returns 0 rows, insert fails RLS check)
--    - Unrelated Firm User is DENIED (select returns 0 rows)

begin;

select plan(30);

-- ============================================================================
-- 0. Environment Setup & Grants
-- ============================================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;

-- ============================================================================
-- 1. Schema, Enum & Function Verification (Tests 1-8)
-- ============================================================================

-- Test 1: public.exports table exists
select has_table('public', 'exports', 'exports table exists');

-- Test 2: public.sales_invoice_lines table exists
select has_table('public', 'sales_invoice_lines', 'sales_invoice_lines table exists');

-- Test 3: RLS is enabled on public.exports
select results_eq(
  'select rowsecurity from pg_tables where schemaname = ''public'' and tablename = ''exports''',
  array[true],
  'RLS is enabled on public.exports'
);

-- Test 4: RLS is enabled on public.sales_invoice_lines
select results_eq(
  'select rowsecurity from pg_tables where schemaname = ''public'' and tablename = ''sales_invoice_lines''',
  array[true],
  'RLS is enabled on public.sales_invoice_lines'
);

-- Test 5: public.export_kind enum exists
select has_type('public', 'export_kind', 'export_kind enum type exists');

-- Test 6: public.export_kind enum has required values
select bag_eq(
  $$select enumlabel::text from pg_enum where enumtypid = 'public.export_kind'::regtype$$,
  ARRAY['ims_action_sheet', 'recon_summary', 'gstr1_json'],
  'export_kind enum contains required values: ims_action_sheet, recon_summary, gstr1_json'
);

-- Test 7: Stored procedure create_export exists with expected signature
select has_function(
  'public',
  'create_export',
  ARRAY['uuid', 'text', 'public.export_kind', 'text'],
  'create_export RPC exists with (uuid, text, export_kind, text) signature'
);

-- Test 8: Anon role has no execute privileges on create_export
select function_privs_are(
  'public',
  'create_export',
  ARRAY['uuid', 'text', 'public.export_kind', 'text'],
  'anon',
  ARRAY[]::text[],
  'anon role has NO execute privileges on create_export'
);

-- ============================================================================
-- 2. Test Fixtures Setup (Superuser / postgres)
-- ============================================================================
create temp table _test_fixtures as
select
  gen_random_uuid() as firm_a_id,
  gen_random_uuid() as firm_b_id,
  gen_random_uuid() as staff_a_user_id,
  gen_random_uuid() as staff_b_user_id,
  gen_random_uuid() as owner_a_user_id,
  gen_random_uuid() as client_a_id,
  gen_random_uuid() as client_b_id,
  gen_random_uuid() as invoice_a_id,
  gen_random_uuid() as export_a_id,
  gen_random_uuid() as staff_export_id,
  gen_random_uuid() as run_unapproved_id,
  gen_random_uuid() as run_approved_id,
  gen_random_uuid() as result_approved_id,
  'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'::text as hash_sample_1,
  'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'::text as hash_sample_2,
  'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc'::text as hash_sample_3;

grant select on table _test_fixtures to authenticated, anon;

-- Seed auth users
insert into auth.users (id, aud, role, email)
select staff_a_user_id, 'authenticated', 'authenticated', 'staff.a@firm.local' from _test_fixtures
union all
select staff_b_user_id, 'authenticated', 'authenticated', 'staff.b@firm.local' from _test_fixtures
union all
select owner_a_user_id, 'authenticated', 'authenticated', 'owner.a@client.local' from _test_fixtures;

-- Seed firms
insert into public.firms (id, name, created_by)
select firm_a_id, 'Firm A (CA Firm)', staff_a_user_id from _test_fixtures
union all
select firm_b_id, 'Firm B (Unrelated Firm)', staff_b_user_id from _test_fixtures;

-- Seed firm memberships
insert into public.firm_members (firm_id, user_id, role)
select firm_a_id, staff_a_user_id, 'staff' from _test_fixtures
union all
select firm_b_id, staff_b_user_id, 'staff' from _test_fixtures;

-- Seed clients
insert into public.clients (id, firm_id, name, legal_name, gstin, state_code)
select client_a_id, firm_a_id, 'Client A', 'Client A Pvt Ltd', '27AAPFU0939F1ZV', '27' from _test_fixtures
union all
select client_b_id, firm_b_id, 'Client B', 'Client B Pvt Ltd', '27AAPFU0939F2ZW', '27' from _test_fixtures;

-- Seed client owner access
insert into public.client_access (firm_id, client_id, user_id, role)
select firm_a_id, client_a_id, owner_a_user_id, 'owner' from _test_fixtures;

-- Seed initial export for Client A (seeded by system/postgres)
insert into public.exports (id, firm_id, client_id, period_fp, kind, payload_hash)
select export_a_id, firm_a_id, client_a_id, '042026', 'ims_action_sheet'::public.export_kind, hash_sample_1
from _test_fixtures;

-- Seed sales invoice for Client A
insert into public.sales_invoices (id, firm_id, client_id, invoice_no, invoice_date, place_of_supply, taxable_value, total)
select invoice_a_id, firm_a_id, client_a_id, 'INV-2026-001', '2026-04-10'::date, '27', 5000.00, 5900.00
from _test_fixtures;

-- Seed reconciliation runs
-- Run 1: Unapproved (for period 042026 - no reconciliation results with decisions)
insert into public.reconciliation_runs (id, firm_id, client_id, period_fp, status)
select run_unapproved_id, firm_a_id, client_a_id, '042026', 'completed'
from _test_fixtures;

-- Run 2: Approved (for period 052026 - contains approved reconciliation decision)
insert into public.reconciliation_runs (id, firm_id, client_id, period_fp, status)
select run_approved_id, firm_a_id, client_a_id, '052026', 'completed'
from _test_fixtures;

insert into public.reconciliation_results (id, run_id, status, user_decision)
select result_approved_id, run_approved_id, 'matched'::public.recon_status, 'accepted'::public.user_decision
from _test_fixtures;

-- ============================================================================
-- 3. Tenancy & Access Control on public.exports (Tests 9-17)
-- ============================================================================

-- Impersonate Firm A Staff
set local role authenticated;
select set_config('request.jwt.claims', json_build_object(
  'sub', (select staff_a_user_id::text from _test_fixtures),
  'email', 'staff.a@firm.local',
  'role', 'authenticated'
)::text, true);
select set_config('request.jwt.claim.sub', (select staff_a_user_id::text from _test_fixtures), true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 9: Firm Staff CAN select exports for their clients
select results_eq(
  'select count(*)::int from public.exports where id = (select export_a_id from _test_fixtures)',
  ARRAY[1],
  'Firm Staff CAN select exports for their clients'
);

-- Test 10: Firm Staff CAN insert exports for their clients
select lives_ok(
  format(
    $$insert into public.exports (id, firm_id, client_id, period_fp, kind, payload_hash)
      values ('%s'::uuid, '%s'::uuid, '%s'::uuid, '042026', 'recon_summary'::public.export_kind, '%s')$$,
    (select staff_export_id from _test_fixtures),
    (select firm_a_id from _test_fixtures),
    (select client_a_id from _test_fixtures),
    (select hash_sample_2 from _test_fixtures)
  ),
  'Firm Staff CAN insert exports for their clients'
);

-- Test 11: Firm Staff can see newly inserted export
select results_eq(
  format(
    $$select count(*)::int from public.exports where id = '%s'$$,
    (select staff_export_id from _test_fixtures)
  ),
  ARRAY[1],
  'Firm Staff CAN view their newly inserted export'
);

-- Impersonate Client A Owner
set local role authenticated;
select set_config('request.jwt.claims', json_build_object(
  'sub', (select owner_a_user_id::text from _test_fixtures),
  'email', 'owner.a@client.local',
  'role', 'authenticated'
)::text, true);
select set_config('request.jwt.claim.sub', (select owner_a_user_id::text from _test_fixtures), true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 12: Client Owner is DENIED selecting exports (returns 0 rows)
select results_eq(
  format(
    $$select count(*)::int from public.exports where client_id = '%s'$$,
    (select client_a_id from _test_fixtures)
  ),
  ARRAY[0],
  'Client Owner is DENIED selecting exports (returns 0 rows)'
);

-- Test 13: Client Owner is DENIED inserting exports (fails RLS check)
select throws_ok(
  format(
    $$insert into public.exports (firm_id, client_id, period_fp, kind, payload_hash)
      values ('%s'::uuid, '%s'::uuid, '042026', 'ims_action_sheet'::public.export_kind, '%s')$$,
    (select firm_a_id from _test_fixtures),
    (select client_a_id from _test_fixtures),
    (select hash_sample_1 from _test_fixtures)
  ),
  '42501'::character(5),
  null::text,
  'Client Owner is DENIED inserting exports (fails RLS check)'
);

-- Impersonate Unrelated Firm User (Firm B Staff)
set local role authenticated;
select set_config('request.jwt.claims', json_build_object(
  'sub', (select staff_b_user_id::text from _test_fixtures),
  'email', 'staff.b@firm.local',
  'role', 'authenticated'
)::text, true);
select set_config('request.jwt.claim.sub', (select staff_b_user_id::text from _test_fixtures), true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 14: Unrelated Firm User is DENIED selecting exports for Client A (returns 0 rows)
select results_eq(
  format(
    $$select count(*)::int from public.exports where client_id = '%s'$$,
    (select client_a_id from _test_fixtures)
  ),
  ARRAY[0],
  'Unrelated Firm User is DENIED selecting exports for Client A (returns 0 rows)'
);

-- Test 15: Unrelated Firm User is DENIED inserting exports for Client A (fails RLS check)
select throws_ok(
  format(
    $$insert into public.exports (firm_id, client_id, period_fp, kind, payload_hash)
      values ('%s'::uuid, '%s'::uuid, '042026', 'ims_action_sheet'::public.export_kind, '%s')$$,
    (select firm_a_id from _test_fixtures),
    (select client_a_id from _test_fixtures),
    (select hash_sample_1 from _test_fixtures)
  ),
  '42501'::character(5),
  null::text,
  'Unrelated Firm User is DENIED inserting exports for Client A (fails RLS check)'
);

-- Impersonate Anonymous Role
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claim.role', 'anon', true);

-- Test 16: Anon is DENIED selecting exports (returns 0 rows)
select results_eq(
  'select count(*)::int from public.exports',
  ARRAY[0],
  'Anon is DENIED selecting exports (returns 0 rows)'
);

-- Test 17: Anon is DENIED inserting exports (fails RLS check)
select throws_ok(
  format(
    $$insert into public.exports (firm_id, client_id, period_fp, kind, payload_hash)
      values ('%s'::uuid, '%s'::uuid, '042026', 'ims_action_sheet'::public.export_kind, '%s')$$,
    (select firm_a_id from _test_fixtures),
    (select client_a_id from _test_fixtures),
    (select hash_sample_3 from _test_fixtures)
  ),
  '42501'::character(5),
  null::text,
  'Anon is DENIED inserting exports (fails RLS check)'
);

-- ============================================================================
-- 4. RPC create_export Execution, Validation & Audit Assertions (Tests 18-25)
-- ============================================================================

-- Test 18: Anon cannot call create_export RPC (permission denied 42501)
select throws_ok(
  format(
    $$select public.create_export('%s'::uuid, '052026', 'ims_action_sheet'::public.export_kind, '%s')$$,
    (select client_a_id from _test_fixtures),
    (select hash_sample_1 from _test_fixtures)
  ),
  '42501'::character(5),
  null::text,
  'Anon cannot call create_export RPC (permission denied)'
);

-- Impersonate Firm A Staff
set local role authenticated;
select set_config('request.jwt.claims', json_build_object(
  'sub', (select staff_a_user_id::text from _test_fixtures),
  'email', 'staff.a@firm.local',
  'role', 'authenticated'
)::text, true);
select set_config('request.jwt.claim.sub', (select staff_a_user_id::text from _test_fixtures), true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 19: Calling create_export without an approved reconciliation run throws 'NO_APPROVED_RECONCILIATION_RUN'
select throws_ok(
  format(
    $$select public.create_export('%s'::uuid, '042026', 'ims_action_sheet'::public.export_kind, '%s')$$,
    (select client_a_id from _test_fixtures),
    (select hash_sample_1 from _test_fixtures)
  ),
  'NO_APPROVED_RECONCILIATION_RUN',
  'Calling create_export without an approved reconciliation run throws NO_APPROVED_RECONCILIATION_RUN'
);

-- Impersonate Client A Owner
set local role authenticated;
select set_config('request.jwt.claims', json_build_object(
  'sub', (select owner_a_user_id::text from _test_fixtures),
  'email', 'owner.a@client.local',
  'role', 'authenticated'
)::text, true);
select set_config('request.jwt.claim.sub', (select owner_a_user_id::text from _test_fixtures), true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 20: Client Owner cannot call create_export (throws authorization error FORBIDDEN_NOT_FIRM_MEMBER)
select throws_ok(
  format(
    $$select public.create_export('%s'::uuid, '052026', 'ims_action_sheet'::public.export_kind, '%s')$$,
    (select client_a_id from _test_fixtures),
    (select hash_sample_1 from _test_fixtures)
  ),
  'FORBIDDEN_NOT_FIRM_MEMBER',
  'Client Owner cannot call create_export (throws authorization error)'
);

-- Impersonate Firm A Staff
set local role authenticated;
select set_config('request.jwt.claims', json_build_object(
  'sub', (select staff_a_user_id::text from _test_fixtures),
  'email', 'staff.a@firm.local',
  'role', 'authenticated'
)::text, true);
select set_config('request.jwt.claim.sub', (select staff_a_user_id::text from _test_fixtures), true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 21: Calling create_export after a reconciliation run has approved user decisions succeeds
select lives_ok(
  format(
    $$select public.create_export('%s'::uuid, '052026', 'ims_action_sheet'::public.export_kind, '%s')$$,
    (select client_a_id from _test_fixtures),
    (select hash_sample_1 from _test_fixtures)
  ),
  'Calling create_export after reconciliation run has approved user decisions succeeds'
);

-- Test 22: create_export returns valid JSON with status approved
select results_eq(
  format(
    $$select (public.create_export('%s'::uuid, '052026', 'gstr1_json'::public.export_kind, '%s') ->> 'status')$$,
    (select client_a_id from _test_fixtures),
    (select hash_sample_3 from _test_fixtures)
  ),
  ARRAY['approved'],
  'create_export returns valid JSON with status approved'
);

-- Test 23: create_export generates a row in public.exports
select results_eq(
  format(
    $$select count(*)::int from public.exports where client_id = '%s' and period_fp = '052026' and kind = 'gstr1_json'$$,
    (select client_a_id from _test_fixtures)
  ),
  ARRAY[1],
  'create_export generates a row in public.exports'
);

-- Test 24: create_export sets approved_by to the caller
select results_eq(
  format(
    $$select approved_by from public.exports where client_id = '%s' and period_fp = '052026' and kind = 'gstr1_json'$$,
    (select client_a_id from _test_fixtures)
  ),
  ARRAY[(select staff_a_user_id from _test_fixtures)],
  'create_export sets approved_by to the caller'
);

-- Test 25: create_export sets approved_at timestamp
select isnt_empty(
  format(
    $$select approved_at from public.exports where client_id = '%s' and period_fp = '052026' and kind = 'gstr1_json' and approved_at is not null$$,
    (select client_a_id from _test_fixtures)
  ),
  'create_export sets approved_at timestamp'
);

-- ============================================================================
-- 5. Tenancy & Access Control on public.sales_invoice_lines (Tests 26-30)
-- ============================================================================

-- Impersonate Firm A Staff
set local role authenticated;
select set_config('request.jwt.claims', json_build_object(
  'sub', (select staff_a_user_id::text from _test_fixtures),
  'email', 'staff.a@firm.local',
  'role', 'authenticated'
)::text, true);
select set_config('request.jwt.claim.sub', (select staff_a_user_id::text from _test_fixtures), true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 26: Firm Staff CAN insert lines on sales invoices belonging to their firm
select lives_ok(
  format(
    $$insert into public.sales_invoice_lines (sales_invoice_id, line_no, description, hsn, qty, unit, taxable_value, tax_rate, cgst, sgst)
      values ('%s'::uuid, 1, 'Taxable Goods', '123456', 2, 'NOS', 5000.00, 18.00, 450.00, 450.00)$$,
    (select invoice_a_id from _test_fixtures)
  ),
  'Firm Staff CAN insert lines on sales invoices belonging to their firm'
);

-- Test 27: Firm Staff CAN select lines on sales invoices belonging to their firm
select results_eq(
  format(
    $$select count(*)::int from public.sales_invoice_lines where sales_invoice_id = '%s'$$,
    (select invoice_a_id from _test_fixtures)
  ),
  ARRAY[1],
  'Firm Staff CAN select lines on sales invoices belonging to their firm'
);

-- Impersonate Client A Owner
set local role authenticated;
select set_config('request.jwt.claims', json_build_object(
  'sub', (select owner_a_user_id::text from _test_fixtures),
  'email', 'owner.a@client.local',
  'role', 'authenticated'
)::text, true);
select set_config('request.jwt.claim.sub', (select owner_a_user_id::text from _test_fixtures), true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 28: Client Owner is DENIED selecting sales_invoice_lines (returns 0 rows)
select results_eq(
  format(
    $$select count(*)::int from public.sales_invoice_lines where sales_invoice_id = '%s'$$,
    (select invoice_a_id from _test_fixtures)
  ),
  ARRAY[0],
  'Client Owner is DENIED selecting sales_invoice_lines (returns 0 rows)'
);

-- Test 29: Client Owner is DENIED inserting sales_invoice_lines (fails RLS check)
select throws_ok(
  format(
    $$insert into public.sales_invoice_lines (sales_invoice_id, line_no, description, hsn, qty, unit, taxable_value, tax_rate, cgst, sgst)
      values ('%s'::uuid, 2, 'Unauthorized Line Item', '123456', 1, 'NOS', 1000.00, 18.00, 90.00, 90.00)$$,
    (select invoice_a_id from _test_fixtures)
  ),
  '42501'::character(5),
  null::text,
  'Client Owner is DENIED inserting sales_invoice_lines (violates RLS policy)'
);

-- Impersonate Unrelated Firm User (Firm B Staff)
set local role authenticated;
select set_config('request.jwt.claims', json_build_object(
  'sub', (select staff_b_user_id::text from _test_fixtures),
  'email', 'staff.b@firm.local',
  'role', 'authenticated'
)::text, true);
select set_config('request.jwt.claim.sub', (select staff_b_user_id::text from _test_fixtures), true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 30: Unrelated Firm User is DENIED selecting sales_invoice_lines from another firm (returns 0 rows)
select results_eq(
  format(
    $$select count(*)::int from public.sales_invoice_lines where sales_invoice_id = '%s'$$,
    (select invoice_a_id from _test_fixtures)
  ),
  ARRAY[0],
  'Unrelated Firm User is DENIED selecting sales_invoice_lines from another firm (returns 0 rows)'
);

select * from finish();

rollback;
