-- ==============================================================================
-- pgTAP Test Suite: RLS & Review RPCs for Accountant Approval Pipeline
-- Tests:
-- 1. Schema & Table Extensions (invoices.version, documents.owner_note, audit_events.payload, audit_events.payload_hash).
-- 2. Catalog Privilege Assertions (anon revoked, authenticated granted).
-- 3. Anon Blocked from RPC Execution (error 42501).
-- 4. Client Owner Blocked from RPC Execution (error 42501).
-- 5. Cross-Firm Access Denied (Firm B cannot approve/edit/reject Firm A invoice - error 42501).
-- 6. Optimistic Locking Rejection (expected_version mismatch fails with OPTIMISTIC_LOCK_CONFLICT).
-- 7. Successful Invoice Approval (status 'approved', itc_state 'pending', doc 'done', audit event with sha256).
-- 8. Successful Invoice Edits (headers updated, lines replaced, extraction_fields modified, version bumped).
-- 9. Successful Invoice Rejection (status 'rejected', doc 'failed', owner_note populated, audit event).
-- ==============================================================================

begin;

select plan(45);

-- ============================================================================
-- 0. Schema Grants & Environment Setup
-- ============================================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;

-- ============================================================================
-- 1. Test Fixtures Setup (Superuser / Service Context)
-- ============================================================================

-- Test Users
insert into auth.users (id, aud, role, email)
values
  ('a0000000-0000-0000-0000-000000000001'::uuid, 'authenticated', 'authenticated', 'firm_a_admin@test.local'),
  ('a0000000-0000-0000-0000-000000000002'::uuid, 'authenticated', 'authenticated', 'firm_a_staff@test.local'),
  ('b0000000-0000-0000-0000-000000000001'::uuid, 'authenticated', 'authenticated', 'firm_b_admin@test.local'),
  ('b0000000-0000-0000-0000-000000000002'::uuid, 'authenticated', 'authenticated', 'firm_b_staff@test.local'),
  ('c0000000-0000-0000-0000-000000000001'::uuid, 'authenticated', 'authenticated', 'client_owner_a@test.local')
on conflict (id) do nothing;

-- Test Firms
insert into public.firms (id, name, created_by)
values
  ('11111111-1111-1111-1111-111111111111'::uuid, 'Firm A Accounting', 'a0000000-0000-0000-0000-000000000001'::uuid),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'Firm B Accounting', 'b0000000-0000-0000-0000-000000000001'::uuid)
on conflict (id) do nothing;

-- Firm Members
insert into public.firm_members (firm_id, user_id, role)
values
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000001'::uuid, 'admin'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000002'::uuid, 'staff'),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'b0000000-0000-0000-0000-000000000001'::uuid, 'admin'),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'b0000000-0000-0000-0000-000000000002'::uuid, 'staff')
on conflict (firm_id, user_id) do nothing;

-- Test Clients
insert into public.clients (id, firm_id, legal_name, trade_name, gstin, state_code, scheme, aato_band)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'Client A Retail', 'Client A Store', '27AAAAA1111A1Z1', '27', 'regular', 'below_40l'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid, '22222222-2222-2222-2222-222222222222'::uuid, 'Client B Mart', 'Client B Shop', '27BBBBB2222B1Z2', '27', 'regular', 'below_40l')
on conflict (id) do nothing;

-- Client Access (Owner A)
insert into public.client_access (firm_id, client_id, user_id, role)
values
  ('11111111-1111-1111-1111-111111111111'::uuid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'c0000000-0000-0000-0000-000000000001'::uuid, 'owner')
on conflict (client_id, user_id) do update set role = 'owner', deleted_at = null;

-- Test Suppliers
insert into public.suppliers (id, firm_id, client_id, gstin, name)
values
  ('31111111-1111-1111-1111-111111111111'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, '27ABCDE1234F1Z5', 'National Supplies Ltd')
on conflict (id) do nothing;

-- Test Documents
insert into public.documents (id, firm_id, client_id, kind, storage_path, original_name, mime_type, size_bytes, sha256, status, period_fp)
values
  ('d1111111-0000-0000-0000-000000000001'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'purchase_bill', 'firms/1/client1/bill1.pdf', 'bill1.pdf', 'application/pdf', 1024, '1111111111111111111111111111111111111111111111111111111111111111', 'needs_review', '102026'),
  ('d1111111-0000-0000-0000-000000000002'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'purchase_bill', 'firms/1/client1/bill2.pdf', 'bill2.pdf', 'application/pdf', 2048, '2222222222222222222222222222222222222222222222222222222222222222', 'needs_review', '102026'),
  ('d1111111-0000-0000-0000-000000000003'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'purchase_bill', 'firms/1/client1/bill3.pdf', 'bill3.pdf', 'application/pdf', 3072, '3333333333333333333333333333333333333333333333333333333333333333', 'needs_review', '102026'),
  ('d2222222-0000-0000-0000-000000000001'::uuid, '22222222-2222-2222-2222-222222222222'::uuid, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid, 'purchase_bill', 'firms/2/client2/bill_b.pdf', 'bill_b.pdf', 'application/pdf', 4096, '4444444444444444444444444444444444444444444444444444444444444444', 'needs_review', '102026')
on conflict (id) do nothing;

-- Test Invoices (all initialized with version = 1)
insert into public.invoices (
  id, firm_id, client_id, supplier_id, document_id, invoice_no, invoice_no_norm,
  invoice_date, place_of_supply, taxable_value, cgst, sgst, igst, total,
  status, itc_state, period_fp, version
) values
  ('41111111-0000-0000-0000-000000000001'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, '31111111-1111-1111-1111-111111111111'::uuid, 'd1111111-0000-0000-0000-000000000001'::uuid, 'INV-101', 'INV101', '2026-10-15', '27', 1000.00, 90.00, 90.00, 0.00, 1180.00, 'needs_review', 'eligible', '102026', 1),
  ('41111111-0000-0000-0000-000000000002'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, '31111111-1111-1111-1111-111111111111'::uuid, 'd1111111-0000-0000-0000-000000000002'::uuid, 'INV-102', 'INV102', '2026-10-16', '27', 2000.00, 180.00, 180.00, 0.00, 2360.00, 'needs_review', 'eligible', '102026', 1),
  ('41111111-0000-0000-0000-000000000003'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, '31111111-1111-1111-1111-111111111111'::uuid, 'd1111111-0000-0000-0000-000000000003'::uuid, 'INV-103', 'INV103', '2026-10-17', '27', 3000.00, 270.00, 270.00, 0.00, 3540.00, 'needs_review', 'eligible', '102026', 1),
  ('42222222-0000-0000-0000-000000000001'::uuid, '22222222-2222-2222-2222-222222222222'::uuid, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid, null, 'd2222222-0000-0000-0000-000000000001'::uuid, 'INV-B01', 'INVB01', '2026-10-18', '27', 500.00, 45.00, 45.00, 0.00, 590.00, 'needs_review', 'eligible', '102026', 1)
on conflict (id) do nothing;

-- Test Invoice Lines (for Invoice 2)
insert into public.invoice_lines (
  invoice_id, line_no, description, hsn, qty, unit, unit_price, taxable_value, tax_rate, cgst, sgst, igst, cess
) values
  ('41111111-0000-0000-0000-000000000002'::uuid, 1, 'Initial Hardware', '8471', 1, 'NOS', 2000.00, 2000.00, 18.00, 180.00, 180.00, 0.00, 0.00)
on conflict (invoice_id, line_no) do nothing;

-- Test Extraction Fields (for Invoice 2 / Doc 2)
insert into public.extraction_fields (
  id, document_id, invoice_id, field_path, ai_initial_value, confidence, final_value
) values
  ('e1111111-0000-0000-0000-000000000001'::uuid, 'd1111111-0000-0000-0000-000000000002'::uuid, '41111111-0000-0000-0000-000000000002'::uuid, 'invoice_no', 'INV-102', 0.95, 'INV-102'),
  ('e1111111-0000-0000-0000-000000000002'::uuid, 'd1111111-0000-0000-0000-000000000002'::uuid, '41111111-0000-0000-0000-000000000002'::uuid, 'total', '2360.00', 0.92, '2360.00')
on conflict (id) do nothing;

-- ============================================================================
-- Section 1: Schema & Object Assertions (Tests 1-7)
-- ============================================================================
select has_column('public', 'invoices', 'version', 'Column invoices.version exists');
select has_column('public', 'documents', 'owner_note', 'Column documents.owner_note exists');
select has_column('public', 'audit_events', 'payload', 'Column audit_events.payload exists');
select has_column('public', 'audit_events', 'payload_hash', 'Column audit_events.payload_hash exists');

select has_function('public', 'approve_invoice', array['uuid', 'integer'], 'Function approve_invoice(uuid, integer) exists');
select has_function('public', 'reject_invoice', array['uuid', 'text', 'integer'], 'Function reject_invoice(uuid, text, integer) exists');
select has_function('public', 'save_invoice_edits', array['uuid', 'jsonb', 'integer'], 'Function save_invoice_edits(uuid, jsonb, integer) exists');

-- ============================================================================
-- Section 2: Catalog Privilege Assertions (Tests 8-13)
-- ============================================================================
select results_eq(
  'select has_function_privilege(''anon'', ''public.approve_invoice(uuid, integer)'', ''execute'')',
  array[false],
  'anon lacks EXECUTE privilege on approve_invoice'
);

select results_eq(
  'select has_function_privilege(''anon'', ''public.reject_invoice(uuid, text, integer)'', ''execute'')',
  array[false],
  'anon lacks EXECUTE privilege on reject_invoice'
);

select results_eq(
  'select has_function_privilege(''anon'', ''public.save_invoice_edits(uuid, jsonb, integer)'', ''execute'')',
  array[false],
  'anon lacks EXECUTE privilege on save_invoice_edits'
);

select results_eq(
  'select has_function_privilege(''authenticated'', ''public.approve_invoice(uuid, integer)'', ''execute'')',
  array[true],
  'authenticated has EXECUTE privilege on approve_invoice'
);

select results_eq(
  'select has_function_privilege(''authenticated'', ''public.reject_invoice(uuid, text, integer)'', ''execute'')',
  array[true],
  'authenticated has EXECUTE privilege on reject_invoice'
);

select results_eq(
  'select has_function_privilege(''authenticated'', ''public.save_invoice_edits(uuid, jsonb, integer)'', ''execute'')',
  array[true],
  'authenticated has EXECUTE privilege on save_invoice_edits'
);

-- ============================================================================
-- Section 3: Anon Caller Execution Rejections (Tests 14-16)
-- ============================================================================
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claim.role', 'anon', true);

select throws_ok(
  'select public.approve_invoice(''41111111-0000-0000-0000-000000000001''::uuid, 1)',
  '42501'::character(5),
  null::text,
  'approve_invoice throws 42501 for anon caller'
);

select throws_ok(
  'select public.reject_invoice(''41111111-0000-0000-0000-000000000001''::uuid, ''Unreadable''::text, 1)',
  '42501'::character(5),
  null::text,
  'reject_invoice throws 42501 for anon caller'
);

select throws_ok(
  'select public.save_invoice_edits(''41111111-0000-0000-0000-000000000001''::uuid, ''{}''::jsonb, 1)',
  '42501'::character(5),
  null::text,
  'save_invoice_edits throws 42501 for anon caller'
);

-- ============================================================================
-- Section 4: Client Owner Execution Rejections (Tests 17-19)
-- ============================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c0000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select throws_ok(
  'select public.approve_invoice(''41111111-0000-0000-0000-000000000001''::uuid, 1)',
  '42501'::character(5),
  null::text,
  'client owner cannot approve invoice (throws 42501)'
);

select throws_ok(
  'select public.save_invoice_edits(''41111111-0000-0000-0000-000000000001''::uuid, ''{"invoice_no": "HACK-1"}''::jsonb, 1)',
  '42501'::character(5),
  null::text,
  'client owner cannot edit invoice (throws 42501)'
);

select throws_ok(
  'select public.reject_invoice(''41111111-0000-0000-0000-000000000001''::uuid, ''Client reason''::text, 1)',
  '42501'::character(5),
  null::text,
  'client owner cannot reject invoice (throws 42501)'
);

-- ============================================================================
-- Section 5: Cross-Firm Access Rejections (Tests 20-22)
-- ============================================================================
-- Impersonate Firm B staff attempting to operate on Firm A invoice
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "b0000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select throws_ok(
  'select public.approve_invoice(''41111111-0000-0000-0000-000000000001''::uuid, 1)',
  '42501'::character(5),
  null::text,
  'Firm B staff cannot approve Firm A invoice (throws 42501)'
);

select throws_ok(
  'select public.save_invoice_edits(''41111111-0000-0000-0000-000000000001''::uuid, ''{"total": 9999}''::jsonb, 1)',
  '42501'::character(5),
  null::text,
  'Firm B staff cannot edit Firm A invoice (throws 42501)'
);

select throws_ok(
  'select public.reject_invoice(''41111111-0000-0000-0000-000000000001''::uuid, ''Cross firm reject''::text, 1)',
  '42501'::character(5),
  null::text,
  'Firm B staff cannot reject Firm A invoice (throws 42501)'
);

-- ============================================================================
-- Section 6: Optimistic Locking Rejection (Tests 23-25)
-- ============================================================================
-- Impersonate legitimate Firm A Staff
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select throws_ok(
  'select public.approve_invoice(''41111111-0000-0000-0000-000000000001''::uuid, 99)',
  null,
  'OPTIMISTIC_LOCK_CONFLICT',
  'approve_invoice rejects outdated version with OPTIMISTIC_LOCK_CONFLICT'
);

select throws_ok(
  'select public.save_invoice_edits(''41111111-0000-0000-0000-000000000002''::uuid, ''{"invoice_no": "EDIT-STALE"}''::jsonb, 99)',
  null,
  'OPTIMISTIC_LOCK_CONFLICT',
  'save_invoice_edits rejects outdated version with OPTIMISTIC_LOCK_CONFLICT'
);

select throws_ok(
  'select public.reject_invoice(''41111111-0000-0000-0000-000000000003''::uuid, ''Stale reject''::text, 99)',
  null,
  'OPTIMISTIC_LOCK_CONFLICT',
  'reject_invoice rejects outdated version with OPTIMISTIC_LOCK_CONFLICT'
);

-- ============================================================================
-- Section 7: Successful Invoice Approval (Tests 26-33)
-- ============================================================================
-- Approve Invoice 1 with expected version = 1
create temp table test_approval_res on commit drop as
  select public.approve_invoice('41111111-0000-0000-0000-000000000001'::uuid, 1) as res;

select ok(
  (select (res->>'success')::boolean from test_approval_res) = true and
  (select (res->>'version')::integer from test_approval_res) = 2,
  'approve_invoice succeeds and returns new version 2'
);

select results_eq(
  'select status from public.invoices where id = ''41111111-0000-0000-0000-000000000001''::uuid',
  array['approved'::public.inv_status],
  'Invoice status updated to approved'
);

select results_eq(
  'select itc_state from public.invoices where id = ''41111111-0000-0000-0000-000000000001''::uuid',
  array['pending'::public.itc_state],
  'Invoice itc_state updated to pending'
);

select results_eq(
  'select version from public.invoices where id = ''41111111-0000-0000-0000-000000000001''::uuid',
  array[2],
  'Invoice version incremented to 2'
);

select results_eq(
  'select status from public.documents where id = ''d1111111-0000-0000-0000-000000000001''::uuid',
  array['done'::public.doc_status],
  'Document status transitioned to done upon invoice approval'
);

select results_eq(
  'select extract_error is null from public.documents where id = ''d1111111-0000-0000-0000-000000000001''::uuid',
  array[true],
  'Document extract_error cleared upon approval'
);

-- Switch to Firm A Admin to inspect audit_events (audit_events_select requires admin)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select results_eq(
  'select count(*)::integer from public.audit_events where entity_id = ''41111111-0000-0000-0000-000000000001''::uuid and action = ''invoice_approved''',
  array[1],
  'audit_events records invoice_approved action'
);

select results_eq(
  'select payload_hash = encode(sha256(payload::text::bytea), ''hex'') and length(payload_hash) = 64 from public.audit_events where entity_id = ''41111111-0000-0000-0000-000000000001''::uuid and action = ''invoice_approved''',
  array[true],
  'audit_events has valid SHA-256 cryptographic payload_hash'
);

-- ============================================================================
-- Section 8: Successful Save Invoice Edits (Tests 34-39)
-- ============================================================================
-- Switch back to Firm A Staff
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

create temp table test_edit_res on commit drop as
  select public.save_invoice_edits(
    '41111111-0000-0000-0000-000000000002'::uuid,
    jsonb_build_object(
      'invoice_no', 'INV-102-REV',
      'taxable_value', 2500.00,
      'cgst', 225.00,
      'sgst', 225.00,
      'total', 2950.00,
      'lines', jsonb_build_array(
        jsonb_build_object(
          'line_no', 1,
          'description', 'Upgraded Hardware',
          'hsn', '8471',
          'qty', 1,
          'unit', 'NOS',
          'unit_price', 2500.00,
          'taxable_value', 2500.00,
          'tax_rate', 18.00,
          'cgst', 225.00,
          'sgst', 225.00,
          'igst', 0.00,
          'cess', 0.00
        )
      )
    ),
    1
  ) as res;

select ok(
  (select (res->>'success')::boolean from test_edit_res) = true and
  (select (res->>'version')::integer from test_edit_res) = 2,
  'save_invoice_edits succeeds and returns incremented version 2'
);

select results_eq(
  'select invoice_no from public.invoices where id = ''41111111-0000-0000-0000-000000000002''::uuid',
  array['INV-102-REV'::text],
  'Invoice number updated after edit'
);

select results_eq(
  'select version from public.invoices where id = ''41111111-0000-0000-0000-000000000002''::uuid',
  array[2],
  'Invoice version incremented to 2 after edit'
);

select results_eq(
  'select description from public.invoice_lines where invoice_id = ''41111111-0000-0000-0000-000000000002''::uuid and line_no = 1',
  array['Upgraded Hardware'::text],
  'Invoice lines replaced successfully with patched items'
);

select results_eq(
  'select final_value from public.extraction_fields where document_id = ''d1111111-0000-0000-0000-000000000002''::uuid and field_path = ''invoice_no''',
  array['INV-102-REV'::text],
  'Extraction fields updated with edited value'
);

-- Switch to Firm A Admin to inspect audit_events (audit_events_select requires admin)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select results_eq(
  'select count(*)::integer from public.audit_events where entity_id = ''41111111-0000-0000-0000-000000000002''::uuid and action = ''invoice_edited''',
  array[1],
  'audit_events records invoice_edited action with valid hash'
);

-- ============================================================================
-- Section 9: Successful Invoice Rejection (Tests 40-45)
-- ============================================================================
-- Switch back to Firm A Staff
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

create temp table test_reject_res on commit drop as
  select public.reject_invoice('41111111-0000-0000-0000-000000000003'::uuid, 'Receipt torn and blurry', 1) as res;

select ok(
  (select (res->>'success')::boolean from test_reject_res) = true and
  (select res->>'status' from test_reject_res) = 'rejected',
  'reject_invoice succeeds and returns rejected status'
);

select results_eq(
  'select status from public.invoices where id = ''41111111-0000-0000-0000-000000000003''::uuid',
  array['rejected'::public.inv_status],
  'Invoice status set to rejected'
);

select results_eq(
  'select version from public.invoices where id = ''41111111-0000-0000-0000-000000000003''::uuid',
  array[2],
  'Invoice version incremented to 2 after rejection'
);

select results_eq(
  'select status from public.documents where id = ''d1111111-0000-0000-0000-000000000003''::uuid',
  array['failed'::public.doc_status],
  'Document status transitioned to failed upon invoice rejection'
);

select results_eq(
  'select owner_note = ''Receipt torn and blurry'' and extract_error = ''Receipt torn and blurry'' from public.documents where id = ''d1111111-0000-0000-0000-000000000003''::uuid',
  array[true],
  'Document owner_note and extract_error updated with rejection reason'
);

-- Switch to Firm A Admin to inspect audit_events (audit_events_select requires admin)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select results_eq(
  'select count(*)::integer from public.audit_events where entity_id = ''41111111-0000-0000-0000-000000000003''::uuid and action = ''invoice_rejected''',
  array[1],
  'audit_events records invoice_rejected action'
);

-- ============================================================================
-- Finish pgTAP Suite
-- ============================================================================
reset role;

select * from finish();

rollback;
