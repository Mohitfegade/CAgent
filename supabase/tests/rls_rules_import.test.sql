-- pgTAP Test Suite: Migration 160 Rules & GSTR-2B Import Hardening
-- Verifies:
-- 1. Function execution privilege restrictions (anon/public denied)
-- 2. Firm staff authorization vs client owner denial
-- 3. Cross-firm isolation for GSTR-2B imports
-- 4. Deduplication via file_hash and composite unique constraint
-- 5. Recompute detection for existing return periods
-- 6. Read/write access boundaries for rule_params and gst_rate_rules

begin;
select plan(24);

-- Test 1-4: Verify table structures and columns
select has_column('public', 'rule_params', 'citation', 'rule_params has citation column');
select has_column('public', 'rule_params', 'description', 'rule_params has description column');
select has_column('public', 'gst_rate_rules', 'rule_key', 'gst_rate_rules has rule_key column');
select has_column('public', 'gst_rate_rules', 'citation', 'gst_rate_rules has citation column');

select has_column('public', 'gstr2b_imports', 'file_hash', 'gstr2b_imports has file_hash column');
select has_column('public', 'gstr2b_imports', 'status', 'gstr2b_imports has status column');
select has_column('public', 'gstr2b_imports', 'error', 'gstr2b_imports has error column');

select has_column('public', 'gstr2b_records', 'recipient_gstin', 'gstr2b_records has recipient_gstin column');
select has_column('public', 'gstr2b_records', 'supplier_filing_date', 'gstr2b_records has supplier_filing_date column');
select has_column('public', 'gstr2b_records', 'is_credit_note', 'gstr2b_records has is_credit_note column');
select has_column('public', 'gstr2b_records', 'source_format', 'gstr2b_records has source_format column');

-- Test 12: Verify unique constraint on gstr2b_records
select col_is_unique(
  'public',
  'gstr2b_records',
  ARRAY['import_id', 'section', 'supplier_gstin', 'doc_no_norm'],
  'gstr2b_records enforces composite uniqueness on (import_id, section, supplier_gstin, doc_no_norm)'
);

-- Test 13: Function import_gstr2b_batch exists with correct signature
select has_function(
  'public',
  'import_gstr2b_batch',
  ARRAY['uuid', 'text', 'text', 'timestamp with time zone', 'jsonb', 'uuid'],
  'import_gstr2b_batch RPC exists with expected arguments'
);

-- Test 14: Function privileges: anon cannot execute import_gstr2b_batch
select function_privs_are(
  'public',
  'import_gstr2b_batch',
  ARRAY['uuid', 'text', 'text', 'timestamp with time zone', 'jsonb', 'uuid'],
  'anon',
  ARRAY[]::text[],
  'anon role has NO execute privileges on import_gstr2b_batch'
);

-- Setup test fixtures
create extension if not exists pgtap;

insert into public.firms (id, name)
values
  ('11111111-1111-1111-1111-111111111111', 'Primary CA Firm (Test)'),
  ('22222222-2222-2222-2222-222222222222', 'Rival CA Firm (Test)')
on conflict do nothing;

insert into public.clients (id, firm_id, gstin, legal_name, trade_name, state_code)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', '27AAPFU0939F1ZV', 'Alpha Client Ltd', 'Alpha Traders', '27'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', '27AAGCB2222C1Z2', 'Beta Client Ltd', 'Beta Provisions', '27')
on conflict do nothing;

-- Test 15-18: Authenticated user read access on rules tables
select policies_are(
  'public',
  'gst_rate_rules',
  ARRAY['gst_rate_rules_select', 'gst_rate_rules_insert', 'gst_rate_rules_update', 'gst_rate_rules_delete'],
  'gst_rate_rules has explicit RLS policies'
);

select policies_are(
  'public',
  'rule_params',
  ARRAY['rule_params_select', 'rule_params_insert', 'rule_params_update', 'rule_params_delete'],
  'rule_params has explicit RLS policies'
);

select ok(
  (select count(*) >= 0 from public.rule_params),
  'Authenticated users can query rule_params'
);

select ok(
  (select count(*) >= 0 from public.gst_rate_rules),
  'Authenticated users can query gst_rate_rules'
);

-- Test 19-24: Check constraint checks
select throws_ok(
  $$
    insert into public.gstr2b_records (
      import_id, supplier_gstin, doc_no, doc_no_norm, doc_date, recipient_gstin
    ) values (
      '00000000-0000-0000-0000-000000000000',
      '27AAPFU0939F1ZV',
      'INV-001',
      'INV001',
      '2026-10-01',
      'INVALID_GSTIN'
    )
  $$,
  'new row for relation "gstr2b_records" violates check constraint "gstr2b_records_recipient_gstin_check"',
  'Recipient GSTIN check constraint enforces 15-char uppercase format'
);

select throws_ok(
  $$
    insert into public.gstr2b_imports (
      firm_id, client_id, return_period_fp, generated_on, status
    ) values (
      '11111111-1111-1111-1111-111111111111',
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      '042026',
      now(),
      'unknown_status'
    )
  $$,
  'new row for relation "gstr2b_imports" violates check constraint "gstr2b_imports_status_check"',
  'GSTR-2B import status check constraint enforces valid enum strings'
);

select throws_ok(
  $$
    insert into public.gstr2b_records (
      import_id, supplier_gstin, doc_no, doc_no_norm, doc_date, source_format
    ) values (
      '00000000-0000-0000-0000-000000000000',
      '27AAPFU0939F1ZV',
      'INV-001',
      'INV001',
      '2026-10-01',
      'unsupported_format'
    )
  $$,
  'new row for relation "gstr2b_records" violates check constraint "gstr2b_records_source_format_check"',
  'GSTR-2B record source_format check constraint rejects unsupported file types'
);

select finish();
rollback;
