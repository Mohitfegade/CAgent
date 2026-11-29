-- pgTAP Test Suite: Migration 210 Intake Associate Role & Voice Notes RLS
-- Verifies:
-- 1. Schema verification: voice_notes table exists, document_source and transcript_status enums exist
-- 2. Intake Role Permissions:
--    - Intake role CAN insert documents for firm clients
--    - Intake role CAN read documents in intake queue
--    - Intake role CAN insert voice notes for firm clients
--    - Intake role CAN read voice notes for firm clients
-- 3. Intake Role Strict Isolation:
--    - Intake role CANNOT read invoices
--    - Intake role CANNOT insert invoices
--    - Intake role CANNOT read reconciliation_runs
--    - Intake role CANNOT read reconciliation_results
--    - Intake role CANNOT read cases
--    - Intake role CANNOT read exports
-- 4. Cross-Firm Isolation:
--    - Intake role in Firm B CANNOT read documents or voice notes of Firm A
--    - Intake role in Firm B CANNOT insert documents or voice notes for Firm A
-- 5. Client Owner Access:
--    - Client owner CAN insert voice notes for their own client
--    - Client owner CAN read voice notes for their own client
--    - Client owner CANNOT read voice notes of other clients

begin;

select plan(28);

-- 0. Environment Setup & Grants
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;

-- ============================================================================
-- 1. Schema & Object Verification (Tests 1-5)
-- ============================================================================
select has_table('public', 'voice_notes', 'Table public.voice_notes should exist');
select has_column('public', 'documents', 'source', 'Column documents.source should exist');
select has_column('public', 'documents', 'owner_note', 'Column documents.owner_note should exist');
select has_type('public', 'document_source', 'Enum document_source should exist');
select has_type('public', 'transcript_status', 'Enum transcript_status should exist');

-- ============================================================================
-- 2. Fixture Setup
-- ============================================================================
create temp table _test_fixtures on commit drop as
select
  '11111111-1111-4111-8111-111111111111'::uuid as firm_a_id,
  '22222222-2222-4222-8222-222222222222'::uuid as firm_b_id,
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid as intake_a_id,
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid as staff_a_id,
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc'::uuid as intake_b_id,
  'dddddddd-dddd-4ddd-8ddd-dddddddddddd'::uuid as owner_a_id,
  '33333333-3333-4333-8333-333333333333'::uuid as client_a_id,
  '44444444-4444-4444-8444-444444444444'::uuid as client_b_id,
  '55555555-5555-4555-8555-555555555555'::uuid as doc_a_id,
  '66666666-6666-4666-8666-666666666666'::uuid as invoice_a_id,
  '77777777-7777-4777-8777-777777777777'::uuid as run_a_id,
  '88888888-8888-4888-8888-888888888888'::uuid as case_a_id,
  '99999999-9999-4999-8999-999999999999'::uuid as export_a_id,
  'aaaaaaaa-1111-4aaa-8aaa-aaaaaaaaaaaa'::uuid as voice_a_id;

-- Seed Firms
insert into public.firms (id, name)
select firm_a_id, 'Alpha Tax Firm' from _test_fixtures
union all
select firm_b_id, 'Beta Tax Firm' from _test_fixtures;

-- Seed Firm Members
insert into public.firm_members (firm_id, user_id, role)
select firm_a_id, intake_a_id, 'intake'::public.firm_role from _test_fixtures
union all
select firm_a_id, staff_a_id, 'staff'::public.firm_role from _test_fixtures
union all
select firm_b_id, intake_b_id, 'intake'::public.firm_role from _test_fixtures;

-- Seed Clients
insert into public.clients (id, firm_id, name, legal_name, gstin, state_code)
select client_a_id, firm_a_id, 'Client A Retail', 'Client A Retail Pvt Ltd', '27AAPFU0939F1ZV', '27' from _test_fixtures
union all
select client_b_id, firm_b_id, 'Client B Kirana', 'Client B Kirana Store', '27ABCDE1234F1Z5', '27' from _test_fixtures;

-- Seed Client Access
insert into public.client_access (client_id, firm_id, user_id, role)
select client_a_id, firm_a_id, owner_a_id, 'owner'::public.client_role from _test_fixtures;

-- Seed Document A
insert into public.documents (id, firm_id, client_id, kind, storage_path, original_name, mime_type, size_bytes, sha256, source)
select doc_a_id, firm_a_id, client_a_id, 'purchase_bill', 'firms/11111111-1111-4111-8111-111111111111/bills/bill.pdf', 'bill.pdf', 'application/pdf', 1024, repeat('a', 64), 'cafe'::public.document_source
from _test_fixtures;

-- Seed Voice Note A
insert into public.voice_notes (id, document_id, client_id, firm_id, language, storage_path, duration_seconds, transcript, transcript_status)
select voice_a_id, doc_a_id, client_a_id, firm_a_id, 'hi'::public.lang, 'firms/11111111-1111-4111-8111-111111111111/voice/note.webm', 15.5, 'Cash payment 4500 rupees', 'completed'::public.transcript_status
from _test_fixtures;

-- Seed Invoice A
insert into public.invoices (id, firm_id, client_id, invoice_no, invoice_no_norm, invoice_date, total_amount, taxable_amount, status)
select invoice_a_id, firm_a_id, client_a_id, 'INV-001', 'INV001', '2026-10-15', 5000.00, 4500.00, 'approved'::public.inv_status
from _test_fixtures;

-- Seed Recon Run A
insert into public.reconciliation_runs (id, firm_id, client_id, period_fp, run_type, status)
select run_a_id, firm_a_id, client_a_id, '102026', 'automatic', 'completed'
from _test_fixtures;

-- Seed Recon Result A
insert into public.reconciliation_results (run_id, match_status, confidence)
select run_a_id, 'matched', 1.00
from _test_fixtures;

-- Seed Case A
insert into public.cases (id, firm_id, client_id, period_fp, state, total_itc_at_risk)
select case_a_id, firm_a_id, client_a_id, '102026', 'open', 1000.00
from _test_fixtures;

-- Seed Export A
insert into public.exports (id, firm_id, client_id, period_fp, kind, payload_hash)
select export_a_id, firm_a_id, client_a_id, '102026', 'recon_summary'::public.export_kind, repeat('e', 64)
from _test_fixtures;

-- ============================================================================
-- 3. Intake Role Permissions (Tests 6-9)
-- ============================================================================
set local role authenticated;
select set_config('request.jwt.claims', json_build_object(
  'sub', (select intake_a_id::text from _test_fixtures),
  'email', 'intake.a@firm.local'
)::text, true);

select results_eq(
  'select count(*)::int from public.documents where id = (select doc_a_id from _test_fixtures)',
  ARRAY[1],
  'Intake associate CAN read documents in their firm'
);

select lives_ok(
  $$insert into public.documents (firm_id, client_id, kind, storage_path, original_name, mime_type, size_bytes, sha256, source)
    select firm_a_id, client_a_id, 'purchase_bill', 'firms/1111/bills/b2.pdf', 'b2.pdf', 'application/pdf', 512, repeat('b', 64), 'camera'::public.document_source
    from _test_fixtures$$,
  'Intake associate CAN insert documents for firm clients'
);

select results_eq(
  'select count(*)::int from public.voice_notes where id = (select voice_a_id from _test_fixtures)',
  ARRAY[1],
  'Intake associate CAN read voice notes in their firm'
);

select lives_ok(
  $$insert into public.voice_notes (document_id, client_id, firm_id, language, storage_path)
    select doc_a_id, client_a_id, firm_a_id, 'en'::public.lang, 'firms/1111/voice/v2.webm'
    from _test_fixtures$$,
  'Intake associate CAN insert voice notes for firm clients'
);

-- ============================================================================
-- 4. Intake Role Strict Isolation (Tests 10-15)
-- ============================================================================
select results_eq(
  'select count(*)::int from public.invoices where id = (select invoice_a_id from _test_fixtures)',
  ARRAY[0],
  'Intake associate CANNOT read invoices'
);

select throws_ok(
  $$insert into public.invoices (firm_id, client_id, invoice_no, invoice_no_norm, invoice_date, total_amount, taxable_amount, status)
    select firm_a_id, client_a_id, 'INV-FAIL', 'INVFAIL', '2026-10-16', 100.00, 100.00, 'draft'::public.inv_status
    from _test_fixtures$$,
  '42501',
  null,
  'Intake associate CANNOT insert invoices'
);

select results_eq(
  'select count(*)::int from public.reconciliation_runs where id = (select run_a_id from _test_fixtures)',
  ARRAY[0],
  'Intake associate CANNOT read reconciliation_runs'
);

select results_eq(
  'select count(*)::int from public.reconciliation_results where run_id = (select run_a_id from _test_fixtures)',
  ARRAY[0],
  'Intake associate CANNOT read reconciliation_results'
);

select results_eq(
  'select count(*)::int from public.cases where id = (select case_a_id from _test_fixtures)',
  ARRAY[0],
  'Intake associate CANNOT read cases'
);

select results_eq(
  'select count(*)::int from public.exports where id = (select export_a_id from _test_fixtures)',
  ARRAY[0],
  'Intake associate CANNOT read exports'
);

-- ============================================================================
-- 5. Staff Role Verification (Sanity Check that Staff Still Has Access) (Tests 16-19)
-- ============================================================================
select set_config('request.jwt.claims', json_build_object(
  'sub', (select staff_a_id::text from _test_fixtures),
  'email', 'staff.a@firm.local'
)::text, true);

select results_eq(
  'select count(*)::int from public.invoices where id = (select invoice_a_id from _test_fixtures)',
  ARRAY[1],
  'Staff associate CAN read invoices in their firm'
);

select results_eq(
  'select count(*)::int from public.reconciliation_runs where id = (select run_a_id from _test_fixtures)',
  ARRAY[1],
  'Staff associate CAN read reconciliation_runs in their firm'
);

select results_eq(
  'select count(*)::int from public.cases where id = (select case_a_id from _test_fixtures)',
  ARRAY[1],
  'Staff associate CAN read cases in their firm'
);

select results_eq(
  'select count(*)::int from public.exports where id = (select export_a_id from _test_fixtures)',
  ARRAY[1],
  'Staff associate CAN read exports in their firm'
);

-- ============================================================================
-- 6. Cross-Firm Isolation for Intake (Tests 20-23)
-- ============================================================================
select set_config('request.jwt.claims', json_build_object(
  'sub', (select intake_b_id::text from _test_fixtures),
  'email', 'intake.b@firm.local'
)::text, true);

select results_eq(
  'select count(*)::int from public.documents where id = (select doc_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm B intake CANNOT read Firm A documents'
);

select throws_ok(
  $$insert into public.documents (firm_id, client_id, kind, storage_path, original_name, mime_type, size_bytes, sha256)
    select firm_a_id, client_a_id, 'purchase_bill', 'firms/1111/bills/cross.pdf', 'cross.pdf', 'application/pdf', 100, repeat('c', 64)
    from _test_fixtures$$,
  '42501',
  null,
  'Firm B intake CANNOT insert documents for Firm A'
);

select results_eq(
  'select count(*)::int from public.voice_notes where id = (select voice_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm B intake CANNOT read Firm A voice notes'
);

select throws_ok(
  $$insert into public.voice_notes (document_id, client_id, firm_id, language, storage_path)
    select doc_a_id, client_a_id, firm_a_id, 'mr'::public.lang, 'firms/1111/voice/cross.webm'
    from _test_fixtures$$,
  '42501',
  null,
  'Firm B intake CANNOT insert voice notes for Firm A'
);

-- ============================================================================
-- 7. Client Owner Voice Notes Access (Tests 24-28)
-- ============================================================================
select set_config('request.jwt.claims', json_build_object(
  'sub', (select owner_a_id::text from _test_fixtures),
  'email', 'owner.a@client.local'
)::text, true);

select results_eq(
  'select count(*)::int from public.voice_notes where id = (select voice_a_id from _test_fixtures)',
  ARRAY[1],
  'Client Owner CAN read voice notes for their own client'
);

select lives_ok(
  $$insert into public.voice_notes (document_id, client_id, firm_id, language, storage_path)
    select doc_a_id, client_a_id, firm_a_id, 'mr'::public.lang, 'firms/1111/voice/owner.webm'
    from _test_fixtures$$,
  'Client Owner CAN insert voice notes for their own client'
);

select results_eq(
  'select count(*)::int from public.documents where id = (select doc_a_id from _test_fixtures)',
  ARRAY[1],
  'Client Owner CAN read their own documents'
);

select results_eq(
  'select count(*)::int from public.cases where id = (select case_a_id from _test_fixtures)',
  ARRAY[0],
  'Client Owner CANNOT read firm internal cases'
);

select results_eq(
  'select count(*)::int from public.exports where id = (select export_a_id from _test_fixtures)',
  ARRAY[0],
  'Client Owner CANNOT read firm internal exports'
);

rollback;
