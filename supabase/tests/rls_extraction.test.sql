-- ==============================================================================
-- pgTAP Test Suite: RLS & Worker RPCs for Purchase Bill Extraction Pipeline
-- Verifies:
-- 1. Schema & table extensions (documents, invoices, extraction_runs, extraction_cache).
-- 2. Anon and authenticated cannot execute claim_next_document, complete_extraction,
--    fail_extraction (throws 42501).
-- 3. extraction_runs is readable by firm members of that firm.
-- 4. extraction_runs is NOT readable by members of a different firm.
-- 5. extraction_cache is NOT readable by authenticated or anon.
-- 6. claim_next_document acquires one row, locks it, and second call does not claim same row.
-- 7. Stale lock (>10 min) is recovered by claim_next_document.
-- 8. fail_extraction correctly requeues retryable jobs and terminates exhausted jobs.
-- 9. complete_extraction atomically stages suppliers, invoices, lines, and audit fields.
-- ==============================================================================

begin;

select plan(53);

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
  ('b0000000-0000-0000-0000-000000000002'::uuid, 'authenticated', 'authenticated', 'firm_b_staff@test.local')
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

-- ============================================================================
-- Section 1: Schema & Object Assertions (Tests 1-11)
-- ============================================================================
select has_table('public', 'extraction_runs', 'Table public.extraction_runs exists');
select has_table('public', 'extraction_cache', 'Table public.extraction_cache exists');

select has_column('public', 'documents', 'extract_attempts', 'Column documents.extract_attempts exists');
select has_column('public', 'documents', 'extract_locked_at', 'Column documents.extract_locked_at exists');
select has_column('public', 'documents', 'extract_started_at', 'Column documents.extract_started_at exists');
select has_column('public', 'documents', 'extract_finished_at', 'Column documents.extract_finished_at exists');
select has_column('public', 'documents', 'extract_error', 'Column documents.extract_error exists');

select has_column('public', 'invoices', 'flags', 'Column invoices.flags exists');

select has_function('public', 'claim_next_document', 'Function claim_next_document() exists');
select has_function('public', 'complete_extraction', array['uuid', 'jsonb'], 'Function complete_extraction(uuid, jsonb) exists');
select has_function('public', 'fail_extraction', array['uuid', 'text', 'boolean'], 'Function fail_extraction(uuid, text, boolean) exists');

-- ============================================================================
-- Section 2: Catalog Privilege Assertions (Tests 12-18)
-- ============================================================================
select results_eq(
  'select has_function_privilege(''anon'', ''public.claim_next_document()'', ''execute'')',
  array[false],
  'anon lacks EXECUTE privilege on claim_next_document()'
);

select results_eq(
  'select has_function_privilege(''anon'', ''public.complete_extraction(uuid, jsonb)'', ''execute'')',
  array[false],
  'anon lacks EXECUTE privilege on complete_extraction(uuid, jsonb)'
);

select results_eq(
  'select has_function_privilege(''anon'', ''public.fail_extraction(uuid, text, boolean)'', ''execute'')',
  array[false],
  'anon lacks EXECUTE privilege on fail_extraction(uuid, text, boolean)'
);

select results_eq(
  'select has_function_privilege(''authenticated'', ''public.claim_next_document()'', ''execute'')',
  array[false],
  'authenticated lacks EXECUTE privilege on claim_next_document()'
);

select results_eq(
  'select has_function_privilege(''authenticated'', ''public.complete_extraction(uuid, jsonb)'', ''execute'')',
  array[false],
  'authenticated lacks EXECUTE privilege on complete_extraction(uuid, jsonb)'
);

select results_eq(
  'select has_function_privilege(''authenticated'', ''public.fail_extraction(uuid, text, boolean)'', ''execute'')',
  array[false],
  'authenticated lacks EXECUTE privilege on fail_extraction(uuid, text, boolean)'
);

select results_eq(
  'select has_function_privilege(''service_role'', ''public.claim_next_document()'', ''execute'')',
  array[true],
  'service_role has EXECUTE privilege on claim_next_document()'
);

-- ============================================================================
-- Section 3: Anon and Authenticated Blocked from RPC Execution (Tests 19-24)
-- ============================================================================

-- Impersonate Anon
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claim.role', 'anon', true);

select throws_ok(
  'select * from public.claim_next_document()',
  '42501'::character(5),
  null::text,
  'claim_next_document throws 42501 for anon caller'
);

select throws_ok(
  'select public.complete_extraction(''00000000-0000-0000-0000-000000000001''::uuid, ''{}''::jsonb)',
  '42501'::character(5),
  null::text,
  'complete_extraction throws 42501 for anon caller'
);

select throws_ok(
  'select public.fail_extraction(''00000000-0000-0000-0000-000000000001''::uuid, ''error''::text, false)',
  '42501'::character(5),
  null::text,
  'fail_extraction throws 42501 for anon caller'
);

-- Impersonate Authenticated (Firm A Staff)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select throws_ok(
  'select * from public.claim_next_document()',
  '42501'::character(5),
  null::text,
  'claim_next_document throws 42501 for authenticated caller'
);

select throws_ok(
  'select public.complete_extraction(''00000000-0000-0000-0000-000000000001''::uuid, ''{}''::jsonb)',
  '42501'::character(5),
  null::text,
  'complete_extraction throws 42501 for authenticated caller'
);

select throws_ok(
  'select public.fail_extraction(''00000000-0000-0000-0000-000000000001''::uuid, ''error''::text, false)',
  '42501'::character(5),
  null::text,
  'fail_extraction throws 42501 for authenticated caller'
);

-- Reset to Superuser for Fixtures & RLS Verification
reset role;
select set_config('request.jwt.claims', null, true);
select set_config('request.jwt.claim.sub', null, true);
select set_config('request.jwt.claim.role', null, true);

-- ============================================================================
-- Section 4: extraction_runs RLS Isolation (Tests 25-29)
-- ============================================================================

-- Seed Documents for Runs
insert into public.documents (id, firm_id, client_id, kind, storage_path, original_name, mime_type, size_bytes, sha256, status)
values
  ('da000000-0000-0000-0000-000000000001'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'purchase_bill', 'firms/11111111-1111-1111-1111-111111111111/client1/bill_a.pdf', 'bill_a.pdf', 'application/pdf', 1024, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'uploaded'),
  ('db000000-0000-0000-0000-000000000001'::uuid, '22222222-2222-2222-2222-222222222222'::uuid, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid, 'purchase_bill', 'firms/22222222-2222-2222-2222-222222222222/client2/bill_b.pdf', 'bill_b.pdf', 'application/pdf', 2048, 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', 'uploaded')
on conflict (id) do nothing;

-- Seed Runs
insert into public.extraction_runs (id, firm_id, client_id, document_id, provider, model, tokens, latency_ms, cost_estimate_inr, outcome)
values
  ('ea000000-0000-0000-0000-000000000001'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'da000000-0000-0000-0000-000000000001'::uuid, 'gemini', 'gemini-2.5-flash', 500, 1200, 0.05, 'success'),
  ('eb000000-0000-0000-0000-000000000001'::uuid, '22222222-2222-2222-2222-222222222222'::uuid, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid, 'db000000-0000-0000-0000-000000000001'::uuid, 'anthropic', 'claude-3-5-sonnet', 800, 1500, 0.25, 'success')
on conflict (id) do nothing;

-- Impersonate Firm A Staff
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select results_eq(
  'select id from public.extraction_runs where firm_id = ''11111111-1111-1111-1111-111111111111''',
  array['ea000000-0000-0000-0000-000000000001'::uuid],
  'Firm A member can select extraction_runs belonging to Firm A'
);

select is_empty(
  'select 1 from public.extraction_runs where firm_id = ''22222222-2222-2222-2222-222222222222''',
  'Firm A member CANNOT select extraction_runs belonging to Firm B'
);

-- Impersonate Firm B Staff
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "b0000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select results_eq(
  'select id from public.extraction_runs where firm_id = ''22222222-2222-2222-2222-222222222222''',
  array['eb000000-0000-0000-0000-000000000001'::uuid],
  'Firm B member can select extraction_runs belonging to Firm B'
);

select is_empty(
  'select 1 from public.extraction_runs where firm_id = ''11111111-1111-1111-1111-111111111111''',
  'Firm B member CANNOT select extraction_runs belonging to Firm A'
);

-- Impersonate Anon
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claim.role', 'anon', true);

select is_empty(
  'select 1 from public.extraction_runs',
  'Anon CANNOT select any extraction_runs'
);

-- Reset to Superuser
reset role;
select set_config('request.jwt.claims', null, true);
select set_config('request.jwt.claim.sub', null, true);
select set_config('request.jwt.claim.role', null, true);

-- ============================================================================
-- Section 5: extraction_cache RLS Isolation (Tests 30-31)
-- ============================================================================

-- Seed Cache Entry
insert into public.extraction_cache (sha256, provider, model, payload)
values (
  '1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
  'gemini',
  'gemini-2.5-flash',
  '{"test_cached": true}'::jsonb
)
on conflict (sha256) do nothing;

-- Impersonate Authenticated
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select is_empty(
  'select 1 from public.extraction_cache',
  'extraction_cache is NOT readable by authenticated users'
);

-- Impersonate Anon
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claim.role', 'anon', true);

select is_empty(
  'select 1 from public.extraction_cache',
  'extraction_cache is NOT readable by anon users'
);

-- Reset to Superuser / Service Role
reset role;
select set_config('request.jwt.claims', null, true);
select set_config('request.jwt.claim.sub', null, true);
select set_config('request.jwt.claim.role', null, true);

-- ============================================================================
-- Section 6: claim_next_document Concurrency & Locking (Tests 32-36)
-- ============================================================================

-- Seed Queued Document
insert into public.documents (
  id,
  firm_id,
  client_id,
  kind,
  storage_path,
  original_name,
  mime_type,
  size_bytes,
  sha256,
  status,
  uploaded_by,
  extract_attempts
) values (
  'd1000000-0000-0000-0000-000000000001'::uuid,
  '11111111-1111-1111-1111-111111111111'::uuid,
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
  'purchase_bill',
  'firms/11111111-1111-1111-1111-111111111111/client1/bill_claim.pdf',
  'bill_claim.pdf',
  'application/pdf',
  4096,
  'c111111111111111111111111111111111111111111111111111111111111111',
  'queued',
  'a0000000-0000-0000-0000-000000000002'::uuid,
  0
);

-- First call acquires the document
select results_eq(
  'select id from public.claim_next_document()',
  array['d1000000-0000-0000-0000-000000000001'::uuid],
  'claim_next_document acquires the queued document'
);

select results_eq(
  'select status from public.documents where id = ''d1000000-0000-0000-0000-000000000001''',
  array['processing'::public.doc_status],
  'Claimed document status transitions to processing'
);

select results_eq(
  'select extract_attempts from public.documents where id = ''d1000000-0000-0000-0000-000000000001''',
  array[1],
  'Claimed document extract_attempts incremented to 1'
);

select results_eq(
  'select extract_locked_at is not null from public.documents where id = ''d1000000-0000-0000-0000-000000000001''',
  array[true],
  'Claimed document extract_locked_at timestamp is populated'
);

-- Second call immediately afterwards cannot claim the same active locked row
select is_empty(
  'select 1 from public.claim_next_document()',
  'Second call to claim_next_document returns no rows (row is actively locked)'
);

-- ============================================================================
-- Section 7: Stale Lock Recovery (Tests 37-38)
-- ============================================================================

-- Simulate worker crash: lock is 15 minutes old (> 10m threshold)
update public.documents
set extract_locked_at = clock_timestamp() - interval '15 minutes'
where id = 'd1000000-0000-0000-0000-000000000001';

select results_eq(
  'select id from public.claim_next_document()',
  array['d1000000-0000-0000-0000-000000000001'::uuid],
  'claim_next_document recovers document with stale lock (>10 min)'
);

select results_eq(
  'select extract_attempts from public.documents where id = ''d1000000-0000-0000-0000-000000000001''',
  array[2],
  'Recovered document extract_attempts incremented to 2'
);

-- ============================================================================
-- Section 8: fail_extraction Behavior (Tests 39-44)
-- ============================================================================

-- Test retryable failure when attempts < 3 (requeues)
select lives_ok(
  $$select public.fail_extraction('d1000000-0000-0000-0000-000000000001'::uuid, 'Transient connection reset'::text, true)$$,
  'fail_extraction call succeeds'
);

select results_eq(
  'select status from public.documents where id = ''d1000000-0000-0000-0000-000000000001''',
  array['queued'::public.doc_status],
  'fail_extraction with retryable=true requeues document when attempts < 3'
);

select results_eq(
  'select extract_locked_at is null from public.documents where id = ''d1000000-0000-0000-0000-000000000001''',
  array[true],
  'fail_extraction clears extract_locked_at on retryable requeue'
);

-- Force attempts to 3 (exhausted limit)
update public.documents
set extract_attempts = 3
where id = 'd1000000-0000-0000-0000-000000000001';

select lives_ok(
  $$select public.fail_extraction('d1000000-0000-0000-0000-000000000001'::uuid, 'Unparseable corrupted image'::text, true)$$,
  'fail_extraction call for exhausted retry succeeds'
);

select results_eq(
  'select status from public.documents where id = ''d1000000-0000-0000-0000-000000000001''',
  array['failed'::public.doc_status],
  'fail_extraction transitions document to failed when extract_attempts reaches 3'
);

select results_eq(
  'select extract_finished_at is not null from public.documents where id = ''d1000000-0000-0000-0000-000000000001''',
  array[true],
  'fail_extraction records extract_finished_at on terminal failure'
);

-- ============================================================================
-- Section 9: complete_extraction Atomic Persistence (Tests 45-53)
-- ============================================================================

-- Seed Processing Document for Complete Extraction
insert into public.documents (
  id,
  firm_id,
  client_id,
  kind,
  storage_path,
  original_name,
  mime_type,
  size_bytes,
  sha256,
  status,
  uploaded_by,
  extract_attempts
) values (
  'd2000000-0000-0000-0000-000000000002'::uuid,
  '11111111-1111-1111-1111-111111111111'::uuid,
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
  'purchase_bill',
  'firms/11111111-1111-1111-1111-111111111111/client1/bill_complete.pdf',
  'bill_complete.pdf',
  'application/pdf',
  8192,
  'c222222222222222222222222222222222222222222222222222222222222222',
  'processing',
  'a0000000-0000-0000-0000-000000000002'::uuid,
  1
);

create temporary table test_completed_invoice as
select public.complete_extraction(
  'd2000000-0000-0000-0000-000000000002'::uuid,
  '{
    "supplier": {
      "name": "Bharat Hardware Supplies",
      "gstin": "27AABCS1429B1Z2"
    },
    "invoice": {
      "invoice_no": "INV-2026-001",
      "invoice_no_norm": "inv2026001",
      "invoice_date": "2026-10-20",
      "place_of_supply": "27",
      "taxable_value": 5000.00,
      "cgst": 450.00,
      "sgst": 450.00,
      "igst": 0.00,
      "cess": 0.00,
      "round_off": 0.00,
      "total": 5900.00,
      "period_fp": "102026",
      "status": "draft",
      "flags": [{"code": "sole_proprietor_data", "severity": "info", "message": "Supplier is sole proprietor"}]
    },
    "lines": [
      {
        "line_number": 1,
        "description": "Steel Fasteners",
        "hsn_code": "7318",
        "quantity": 100,
        "unit": "NOS",
        "unit_price": 50.00,
        "taxable_value": 5000.00,
        "tax_rate": 18.00,
        "cgst": 450.00,
        "sgst": 450.00,
        "igst": 0.00,
        "cess": 0.00,
        "total": 5900.00
      }
    ],
    "fields": [
      {
        "field_path": "invoice_no",
        "ai_initial_value": "INV-2026-001",
        "confidence": 0.995,
        "evidence_text": "Bill No: INV-2026-001",
        "bbox": {"x": 50, "y": 60, "w": 120, "h": 25},
        "model_version": "gemini-2.5-flash"
      }
    ],
    "run": {
      "provider": "gemini",
      "model": "gemini-2.5-flash",
      "tokens": 800,
      "latency_ms": 620,
      "cost_estimate_inr": 0.04,
      "outcome": "success"
    }
  }'::jsonb
) as invoice_id;

select ok(
  (select invoice_id from test_completed_invoice) is not null,
  'complete_extraction returns valid generated invoice_id'
);

select results_eq(
  'select invoice_no from public.invoices where id = (select invoice_id from test_completed_invoice)',
  array['INV-2026-001'::text],
  'Invoice number persisted accurately'
);

select results_eq(
  'select total from public.invoices where id = (select invoice_id from test_completed_invoice)',
  array[5900.00::numeric(14,2)],
  'Invoice total persisted accurately'
);

select results_eq(
  'select status from public.invoices where id = (select invoice_id from test_completed_invoice)',
  array['draft'::public.inv_status],
  'Invoice status set to draft'
);

select results_eq(
  'select name from public.suppliers where gstin = ''27AABCS1429B1Z2''',
  array['Bharat Hardware Supplies'::text],
  'Supplier upserted successfully'
);

select results_eq(
  'select count(*)::integer from public.invoice_lines where invoice_id = (select invoice_id from test_completed_invoice)',
  array[1],
  'Invoice lines inserted successfully'
);

select results_eq(
  'select count(*)::integer from public.extraction_fields where document_id = ''d2000000-0000-0000-0000-000000000002''',
  array[1],
  'Extraction fields inserted successfully'
);

select results_eq(
  'select status from public.documents where id = ''d2000000-0000-0000-0000-000000000002''',
  array['draft'::public.doc_status],
  'Document status updated to draft'
);

select results_eq(
  'select extract_locked_at is null and extract_finished_at is not null and extract_error is null from public.documents where id = ''d2000000-0000-0000-0000-000000000002''',
  array[true],
  'Document lock released and finished_at set on completion'
);

-- ============================================================================
-- Finish pgTAP suite
-- ============================================================================
select * from finish();

rollback;
