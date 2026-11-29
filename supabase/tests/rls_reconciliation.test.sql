-- pgTAP Test Suite: Migration 170 & 175 Reconciliation & IMS Suggestion Hardening
-- Verifies:
-- 1. Table additions on reconciliation_results, reconciliation_runs, and invoices
-- 2. Composite unique index on invoices(client_id, supplier_id, invoice_no_norm) and dedup indexes
-- 3. Stored procedure signatures and execution privilege revocation from anon/public
-- 4. 6-arg run_reconciliation execution for matched + unmatched (match_pass: null) rows
-- 5. Tenant isolation and client owner read-only restrictions
-- 6. set_user_decision authorization and immutable audit_events row generation

begin;

select plan(36);

-- ============================================================================
-- 0. Environment Setup & Grants
-- ============================================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;

-- ============================================================================
-- 1. Schema, Index, Function & RLS Policy Assertions (Tests 1-21)
-- ============================================================================

-- Tests 1-6: Columns on reconciliation_results
select has_column('public', 'reconciliation_results', 'ims_suggestion', 'reconciliation_results has ims_suggestion column');
select has_column('public', 'reconciliation_results', 'suggestion_reason', 'reconciliation_results has suggestion_reason column');
select has_column('public', 'reconciliation_results', 'rule_id', 'reconciliation_results has rule_id column');
select has_column('public', 'reconciliation_results', 'pending_deadline', 'reconciliation_results has pending_deadline column');
select has_column('public', 'reconciliation_results', 'diffs', 'reconciliation_results has diffs column');
select has_column('public', 'reconciliation_results', 'user_notes', 'reconciliation_results has user_notes column');

-- Tests 7-8: Columns on reconciliation_runs
select has_column('public', 'reconciliation_runs', 'counts', 'reconciliation_runs has counts column');
select has_column('public', 'reconciliation_runs', 'total_itc_at_risk', 'reconciliation_runs has total_itc_at_risk column');

-- Test 9: Column is_credit_note on invoices (Migration 175)
select has_column('public', 'invoices', 'is_credit_note', 'invoices has is_credit_note column');

-- Test 10: Composite unique index on invoices
select has_index(
  'public',
  'invoices',
  'uq_invoices_client_supplier_inv_norm',
  'invoices has composite unique index on (client_id, supplier_id, invoice_no_norm)'
);

-- Tests 11-12: Functions exist with expected 6-arg / 3-arg signatures
select has_function(
  'public',
  'run_reconciliation',
  ARRAY['uuid', 'text', 'uuid', 'jsonb', 'jsonb', 'numeric'],
  'run_reconciliation RPC exists with 6-arg signature (no p_firm_id)'
);

select has_function(
  'public',
  'set_user_decision',
  ARRAY['uuid', 'public.user_decision', 'text'],
  'set_user_decision RPC exists with expected arguments'
);

-- Tests 13-14: Anon privileges revoked on both RPCs
select function_privs_are(
  'public',
  'run_reconciliation',
  ARRAY['uuid', 'text', 'uuid', 'jsonb', 'jsonb', 'numeric'],
  'anon',
  ARRAY[]::text[],
  'anon role has NO execute privileges on run_reconciliation'
);

select function_privs_are(
  'public',
  'set_user_decision',
  ARRAY['uuid', 'public.user_decision', 'text'],
  'anon',
  ARRAY[]::text[],
  'anon role has NO execute privileges on set_user_decision'
);

-- Tests 15-16: RLS is enabled on reconciliation_runs and reconciliation_results
select results_eq(
  'select rowsecurity from pg_tables where schemaname = ''public'' and tablename = ''reconciliation_runs''',
  array[true],
  'RLS is active on public.reconciliation_runs'
);

select results_eq(
  'select rowsecurity from pg_tables where schemaname = ''public'' and tablename = ''reconciliation_results''',
  array[true],
  'RLS is active on public.reconciliation_results'
);

-- Test 17: Policies exist for reconciliation_runs
select policies_are(
  'public',
  'reconciliation_runs',
  ARRAY[
    'reconciliation_runs_select',
    'reconciliation_runs_insert',
    'reconciliation_runs_update',
    'reconciliation_runs_delete'
  ],
  'reconciliation_runs has expected CRUD policies'
);

-- Test 18: Policies exist for reconciliation_results
select policies_are(
  'public',
  'reconciliation_results',
  ARRAY[
    'reconciliation_results_select',
    'reconciliation_results_insert',
    'reconciliation_results_update',
    'reconciliation_results_delete'
  ],
  'reconciliation_results has expected CRUD policies'
);

-- Tests 19-21: Deduplication indexes on reconciliation_results exist
select has_index('public', 'reconciliation_results', 'uq_recon_results_both', 'unique index for matched results exists');
select has_index('public', 'reconciliation_results', 'uq_recon_results_inv_only', 'unique index for missing_in_2b exists');
select has_index('public', 'reconciliation_results', 'uq_recon_results_2b_only', 'unique index for missing_in_books exists');

-- ============================================================================
-- 2. Test Fixtures Setup (Superuser / postgres)
-- ============================================================================

insert into auth.users (id, aud, role, email)
values
  ('a0000000-0000-0000-0000-000000000001'::uuid, 'authenticated', 'authenticated', 'recon_firm_a_admin@test.local'),
  ('a0000000-0000-0000-0000-000000000002'::uuid, 'authenticated', 'authenticated', 'recon_firm_a_staff@test.local'),
  ('b0000000-0000-0000-0000-000000000002'::uuid, 'authenticated', 'authenticated', 'recon_firm_b_staff@test.local'),
  ('c0000000-0000-0000-0000-000000000001'::uuid, 'authenticated', 'authenticated', 'recon_client_a_owner@test.local')
on conflict (id) do nothing;

insert into public.firms (id, name, created_by)
values
  ('11111111-1111-1111-1111-111111111111'::uuid, 'Primary CA Firm (Test)', 'a0000000-0000-0000-0000-000000000001'::uuid),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'Rival CA Firm (Test)', 'b0000000-0000-0000-0000-000000000002'::uuid)
on conflict (id) do nothing;

insert into public.firm_members (firm_id, user_id, role)
values
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000001'::uuid, 'admin'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000002'::uuid, 'staff'),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'b0000000-0000-0000-0000-000000000002'::uuid, 'staff')
on conflict (firm_id, user_id) do nothing;

insert into public.clients (id, firm_id, legal_name, trade_name, gstin, state_code, scheme, aato_band)
values
  ('33333333-3333-3333-3333-333333333333'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'Alpha Stores Pvt Ltd (Mock)', 'Alpha Stores', '27AAAAA1111A1Z1', '27', 'regular', 'below_40l'),
  ('44444444-4444-4444-4444-444444444444'::uuid, '22222222-2222-2222-2222-222222222222'::uuid, 'Beta Traders LLP (Mock)', 'Beta Traders', '27BBBBB2222B1Z2', '27', 'regular', 'below_40l')
on conflict (id) do nothing;

insert into public.client_access (firm_id, client_id, user_id, role)
values
  ('11111111-1111-1111-1111-111111111111'::uuid, '33333333-3333-3333-3333-333333333333'::uuid, 'c0000000-0000-0000-0000-000000000001'::uuid, 'owner')
on conflict (client_id, user_id) do update set role = 'owner', deleted_at = null;

insert into public.suppliers (id, firm_id, client_id, gstin, name)
values
  ('51111111-1111-1111-1111-111111111111'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, '33333333-3333-3333-3333-333333333333'::uuid, '27SUPPA1111A1Z5', 'Alpha Supplier Co (Mock)')
on conflict (id) do nothing;

insert into public.documents (id, firm_id, client_id, kind, storage_path, original_name, mime_type, size_bytes, sha256, status, period_fp)
values
  ('d1111111-1111-1111-1111-111111111111'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, '33333333-3333-3333-3333-333333333333'::uuid, 'purchase_bill', '11111111-1111-1111-1111-111111111111/33333333-3333-3333-3333-333333333333/d1111111-1111-1111-1111-111111111111', 'inv1.pdf', 'application/pdf', 1024, repeat('a', 64), 'done', '102026'),
  ('d2222222-2222-2222-2222-222222222222'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, '33333333-3333-3333-3333-333333333333'::uuid, 'gstr2b_file', '11111111-1111-1111-1111-111111111111/33333333-3333-3333-3333-333333333333/d2222222-2222-2222-2222-222222222222', 'gstr2b.json', 'application/json', 2048, repeat('b', 64), 'done', '102026')
on conflict (id) do nothing;

insert into public.invoices (
  id, firm_id, client_id, supplier_id, document_id, invoice_no, invoice_no_norm,
  invoice_date, place_of_supply, taxable_value, cgst, sgst, igst, cess, round_off, total,
  status, source, itc_state, period_fp, is_credit_note
) values
  ('61111111-1111-1111-1111-111111111111'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, '33333333-3333-3333-3333-333333333333'::uuid, '51111111-1111-1111-1111-111111111111'::uuid, 'd1111111-1111-1111-1111-111111111111'::uuid, 'INV-001', 'INV001', '2026-10-10', '27', 1000.00, 90.00, 90.00, 0.00, 0.00, 0.00, 1180.00, 'approved', 'extracted', 'pending', '102026', false),
  ('62222222-2222-2222-2222-222222222222'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, '33333333-3333-3333-3333-333333333333'::uuid, '51111111-1111-1111-1111-111111111111'::uuid, null, 'INV-002', 'INV002', '2026-10-12', '27', 2000.00, 180.00, 180.00, 0.00, 0.00, 0.00, 2360.00, 'approved', 'manual', 'pending', '102026', false)
on conflict (id) do nothing;

insert into public.gstr2b_imports (
  id, firm_id, client_id, document_id, return_period_fp, generated_on, is_recompute, imported_by, record_count, file_hash, status
) values
  ('71111111-1111-1111-1111-111111111111'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, '33333333-3333-3333-3333-333333333333'::uuid, 'd2222222-2222-2222-2222-222222222222'::uuid, '102026', clock_timestamp(), false, 'a0000000-0000-0000-0000-000000000002'::uuid, 1, repeat('c', 64), 'completed')
on conflict (id) do nothing;

insert into public.gstr2b_records (
  id, import_id, section, supplier_gstin, supplier_name, doc_no, doc_no_norm, doc_date, doc_type,
  taxable_value, cgst, sgst, igst, cess, itc_available, ims_action
) values
  ('81111111-1111-1111-1111-111111111111'::uuid, '71111111-1111-1111-1111-111111111111'::uuid, 'b2b', '27SUPPA1111A1Z5', 'Alpha Supplier Co (Mock)', 'INV-001', 'INV001', '2026-10-10', 'INV', 1000.00, 90.00, 90.00, 0.00, 0.00, true, 'none')
on conflict (id) do nothing;

-- ============================================================================
-- 3. Authorization Rejections on RPCs (Tests 22-25)
-- ============================================================================

-- Anon blocked from executing both RPCs (42501)
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claim.role', 'anon', true);

-- Test 22
select throws_ok(
  $$select public.run_reconciliation(
    '33333333-3333-3333-3333-333333333333'::uuid,
    '102026'::text,
    null::uuid,
    '[]'::jsonb,
    '{}'::jsonb,
    0::numeric
  )$$,
  '42501'::character(5),
  null::text,
  'anon role cannot execute run_reconciliation (throws 42501)'
);

-- Test 23
select throws_ok(
  $$select public.set_user_decision(
    '00000000-0000-0000-0000-000000000001'::uuid,
    'accepted'::public.user_decision,
    'Anon attempt'::text
  )$$,
  '42501'::character(5),
  null::text,
  'anon role cannot execute set_user_decision (throws 42501)'
);

-- Client owner blocked from running reconciliation
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c0000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 24
select throws_ok(
  $$select public.run_reconciliation(
    '33333333-3333-3333-3333-333333333333'::uuid,
    '102026'::text,
    '71111111-1111-1111-1111-111111111111'::uuid,
    '[]'::jsonb,
    '{}'::jsonb,
    0::numeric
  )$$,
  null,
  'ACCESS_DENIED: Only firm staff or admins may run reconciliation.',
  'client owner cannot execute run_reconciliation (ACCESS_DENIED)'
);

-- Rival Firm B staff blocked from running reconciliation on Firm A client
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "b0000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 25
select throws_ok(
  $$select public.run_reconciliation(
    '33333333-3333-3333-3333-333333333333'::uuid,
    '102026'::text,
    '71111111-1111-1111-1111-111111111111'::uuid,
    '[]'::jsonb,
    '{}'::jsonb,
    0::numeric
  )$$,
  null,
  'ACCESS_DENIED: Only firm staff or admins may run reconciliation.',
  'Firm B staff cannot execute run_reconciliation for Firm A client (ACCESS_DENIED)'
);

-- ============================================================================
-- 4. 6-Arg run_reconciliation (Matched + Unmatched match_pass: null) & Audit (Tests 26-29)
-- ============================================================================

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

create temp table test_recon_run_res on commit drop as
  select public.run_reconciliation(
    '33333333-3333-3333-3333-333333333333'::uuid,
    '102026'::text,
    '71111111-1111-1111-1111-111111111111'::uuid,
    jsonb_build_array(
      jsonb_build_object(
        'invoice_id', '61111111-1111-1111-1111-111111111111',
        'gstr2b_record_id', '81111111-1111-1111-1111-111111111111',
        'status', 'matched',
        'match_pass', 1,
        'diff_taxable', 0,
        'diff_tax', 0,
        'itc_at_risk', 0,
        'ims_suggestion', 'accept',
        'suggestion_reason', 'Exact match with GSTR-2B (Section 16(2) eligible).',
        'diffs', jsonb_build_object('taxable', 0, 'cgst', 0, 'sgst', 0, 'igst', 0, 'cess', 0),
        'user_decision', 'none'
      ),
      jsonb_build_object(
        'invoice_id', '62222222-2222-2222-2222-222222222222',
        'gstr2b_record_id', null,
        'status', 'missing_in_2b',
        'match_pass', null,
        'diff_taxable', 2000,
        'diff_tax', 360,
        'itc_at_risk', 360,
        'ims_suggestion', 'pending',
        'suggestion_reason', 'Not found in GSTR-2B; hold ITC under Rule 36(4).',
        'pending_deadline', '2026-11-20',
        'diffs', jsonb_build_object('taxable', 2000, 'cgst', 180, 'sgst', 180, 'igst', 0, 'cess', 0),
        'user_decision', 'none'
      )
    ),
    '{"matched": 1, "missing_in_2b": 1}'::jsonb,
    360.00::numeric
  ) as res;

-- Test 26
select ok(
  (select (res->>'success')::boolean from test_recon_run_res) = true
  and (select (res->>'inserted_count')::integer from test_recon_run_res) = 2
  and (select (res->>'total_itc_at_risk')::numeric from test_recon_run_res) = 360.00
  and (select (res->>'run_id')::uuid from test_recon_run_res) is not null,
  '6-arg run_reconciliation succeeds for matched and unmatched rows'
);

-- Snapshot generated IDs into a temp table accessible across role switches
reset role;
create temp table test_recon_ids on commit drop as
  select
    (select (res->>'run_id')::uuid from test_recon_run_res) as run_id,
    (
      select id from public.reconciliation_results
      where run_id = (select (res->>'run_id')::uuid from test_recon_run_res)
        and status = 'matched'
    ) as matched_result_id,
    (
      select id from public.reconciliation_results
      where run_id = (select (res->>'run_id')::uuid from test_recon_run_res)
        and status = 'missing_in_2b'
    ) as unmatched_result_id;
grant select on test_recon_ids to anon, authenticated;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 27
select results_eq(
  'select status = ''matched''::public.recon_status and match_pass = 1::smallint from public.reconciliation_results where id = (select matched_result_id from test_recon_ids)',
  array[true],
  'Matched reconciliation_results row persisted with match_pass = 1'
);

-- Test 28
select results_eq(
  'select status = ''missing_in_2b''::public.recon_status and gstr2b_record_id is null and match_pass is null from public.reconciliation_results where id = (select unmatched_result_id from test_recon_ids)',
  array[true],
  'Unmatched reconciliation_results row persisted with NULL match_pass and NULL gstr2b_record_id'
);

-- Verify audit_events creation as Firm A Admin (audit_events_select requires admin)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 29
select results_eq(
  'select count(*)::integer from public.audit_events where entity = ''reconciliation_runs'' and entity_id = (select run_id from test_recon_ids) and action = ''reconciliation_run_executed'' and length(payload_hash) = 64',
  array[1],
  'run_reconciliation records immutable audit_events row with SHA-256 payload_hash'
);

-- ============================================================================
-- 5. Tenant Isolation, Owner Read-Only & set_user_decision (Tests 30-36)
-- ============================================================================

-- Client Owner can read reconciliation_results, but cannot call set_user_decision
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c0000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 30
select ok(
  exists (select 1 from public.reconciliation_results where id = (select matched_result_id from test_recon_ids)),
  'Client owner can read own client reconciliation_results'
);

-- Test 31
select throws_ok(
  $$select public.set_user_decision(
    (select unmatched_result_id from test_recon_ids),
    'disputed'::public.user_decision,
    'Owner attempt'::text
  )$$,
  null,
  'ACCESS_DENIED: Only firm staff or admins may set reconciliation decisions.',
  'Client owner cannot execute set_user_decision (ACCESS_DENIED)'
);

-- Rival Firm B staff cannot view Firm A runs or set decisions on Firm A results
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "b0000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 32
select is_empty(
  'select 1 from public.reconciliation_runs where client_id = ''33333333-3333-3333-3333-333333333333''::uuid',
  'Firm B staff cannot select Firm A reconciliation_runs'
);

-- Test 33
select throws_ok(
  $$select public.set_user_decision(
    (select unmatched_result_id from test_recon_ids),
    'ignored'::public.user_decision,
    'Cross firm attempt'::text
  )$$,
  null,
  'ACCESS_DENIED: Only firm staff or admins may set reconciliation decisions.',
  'Firm B staff cannot execute set_user_decision on Firm A result (ACCESS_DENIED)'
);

-- Firm A Staff successfully sets user_decision and generates audit_events row
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

create temp table test_recon_decision_res on commit drop as
  select public.set_user_decision(
    (select unmatched_result_id from test_recon_ids),
    'disputed'::public.user_decision,
    'Vendor notified for GSTR-1 amendment'::text
  ) as res;

-- Test 34
select ok(
  (select (res->>'success')::boolean from test_recon_decision_res) = true
  and (select res->>'user_decision' from test_recon_decision_res) = 'disputed',
  'set_user_decision succeeds for Firm A staff and returns disputed decision'
);

-- Test 35
select results_eq(
  'select user_decision = ''disputed''::public.user_decision and user_notes = ''Vendor notified for GSTR-1 amendment'' and decided_by = ''a0000000-0000-0000-0000-000000000002''::uuid from public.reconciliation_results where id = (select unmatched_result_id from test_recon_ids)',
  array[true],
  'reconciliation_results updated with user_decision, user_notes, and decided_by'
);

-- Verify audit_events row for recon_decision_set as Firm A Admin
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 36
select results_eq(
  'select count(*)::integer from public.audit_events where entity = ''reconciliation_results'' and entity_id = (select unmatched_result_id from test_recon_ids) and action = ''recon_decision_set'' and length(payload_hash) = 64 and payload_hash = encode(sha256(payload::text::bytea), ''hex'')',
  array[1],
  'set_user_decision records immutable audit_events row with valid SHA-256 payload_hash'
);

-- ============================================================================
-- Finish pgTAP Suite
-- ============================================================================
reset role;

select * from finish();

rollback;
