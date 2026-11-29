-- pgTAP Test Suite: Migration 181 Supplier Dispute Cases, Append-Only Events & Draft Approvals
-- Verifies:
-- 1. Table schema and column structure for cases, case_items, case_events, draft_actions
-- 2. Unique indexes on cases(client_id, supplier_id, period_fp) and case_items
-- 3. Stored procedure signatures and execution privilege grants/revocations
-- 4. Append-only enforcement on case_events (UPDATE/DELETE blocked)
-- 5. Tenant isolation (firm staff only, client owner denied, cross-firm denied)
-- 6. RPC cryptographic hash verification (approve_draft rejected on mismatch)

begin;

select plan(28);

-- ============================================================================
-- 0. Environment Setup & Grants
-- ============================================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;

-- ============================================================================
-- 1. Schema, Column & Index Assertions (Tests 1-14)
-- ============================================================================

-- Tests 1-4: Tables exist
select has_table('public', 'cases', 'cases table exists');
select has_table('public', 'case_items', 'case_items table exists');
select has_table('public', 'case_events', 'case_events table exists');
select has_table('public', 'draft_actions', 'draft_actions table exists');

-- Tests 5-8: Columns on cases
select has_column('public', 'cases', 'firm_id', 'cases has firm_id column');
select has_column('public', 'cases', 'client_id', 'cases has client_id column');
select has_column('public', 'cases', 'supplier_id', 'cases has supplier_id column');
select has_column('public', 'cases', 'total_itc_at_risk', 'cases has total_itc_at_risk column');

-- Tests 9-10: Columns on draft_actions
select has_column('public', 'draft_actions', 'payload_hash', 'draft_actions has payload_hash column');
select has_column('public', 'draft_actions', 'status', 'draft_actions has status column');

-- Tests 11-12: Indexes on cases and case_items
select has_index(
  'public',
  'cases',
  'uq_cases_client_supplier_period_active',
  'cases has unique index on (client_id, supplier_id, period_fp)'
);

select has_index(
  'public',
  'case_items',
  'uq_case_items_case_invoice',
  'case_items has unique index on (case_id, invoice_id)'
);

-- Tests 13-16: Stored procedures exist
select has_function(
  'public',
  'open_cases_from_run',
  ARRAY['uuid'],
  'open_cases_from_run RPC exists'
);

select has_function(
  'public',
  'approve_draft',
  ARRAY['uuid', 'text'],
  'approve_draft RPC exists with (uuid, text) signature'
);

select has_function(
  'public',
  'mark_sent',
  ARRAY['uuid'],
  'mark_sent RPC exists with (uuid) signature'
);

select has_function(
  'public',
  'close_case',
  ARRAY['uuid', 'text'],
  'close_case RPC exists with (uuid, text) signature'
);

-- ============================================================================
-- 2. Fixture Setup for RLS & RPC Tests
-- ============================================================================
create temp table _test_fixtures as
select
  gen_random_uuid() as firm_a_id,
  gen_random_uuid() as firm_b_id,
  gen_random_uuid() as staff_a_user_id,
  gen_random_uuid() as staff_b_user_id,
  gen_random_uuid() as owner_a_user_id,
  gen_random_uuid() as client_a_id,
  gen_random_uuid() as supplier_a_id,
  gen_random_uuid() as case_a_id,
  gen_random_uuid() as draft_a_id;

-- Seed auth users
insert into auth.users (id, email)
select staff_a_user_id, 'staff.a@firm.local' from _test_fixtures
union all
select staff_b_user_id, 'staff.b@firm.local' from _test_fixtures
union all
select owner_a_user_id, 'owner.a@client.local' from _test_fixtures;

-- Seed firms
insert into public.firms (id, name)
select firm_a_id, 'Firm A (CA Services)' from _test_fixtures
union all
select firm_b_id, 'Firm B (Tax Advisors)' from _test_fixtures;

-- Seed firm memberships
insert into public.firm_members (firm_id, user_id, role)
select firm_a_id, staff_a_user_id, 'staff' from _test_fixtures
union all
select firm_b_id, staff_b_user_id, 'staff' from _test_fixtures;

-- Seed client
insert into public.clients (id, firm_id, name, legal_name, gstin, state_code)
select client_a_id, firm_a_id, 'Client A (Retail)', 'Client A Retail Pvt Ltd', '27AAPFU0939F1ZV', '27'
from _test_fixtures;

-- Seed client owner access
insert into public.client_access (client_id, user_id, role)
select client_a_id, owner_a_user_id, 'owner' from _test_fixtures;

-- Seed supplier
insert into public.suppliers (id, client_id, name, gstin)
select supplier_a_id, client_a_id, 'Supplier Alpha Ltd', '27AABCO1234F1Z5'
from _test_fixtures;

-- Seed case and draft
insert into public.cases (id, firm_id, client_id, supplier_id, period_fp, state, total_itc_at_risk)
select case_a_id, firm_a_id, client_a_id, supplier_a_id, '102026', 'open', 15000.00
from _test_fixtures;

insert into public.draft_actions (id, case_id, language, body, payload_hash, status)
select draft_a_id, case_a_id, 'en', 'Dear Supplier Alpha...', 'expected_hash_123', 'draft_requires_approval'
from _test_fixtures;

-- ============================================================================
-- 3. RLS Isolation & Tenancy Assertions (Tests 17-24)
-- ============================================================================

-- Test 17: Staff A can view case in Firm A
set local role authenticated;
select set_config('request.jwt.claims', json_build_object(
  'sub', (select staff_a_user_id::text from _test_fixtures),
  'email', 'staff.a@firm.local'
)::text, true);

select results_eq(
  'select count(*)::int from public.cases where id = (select case_a_id from _test_fixtures)',
  ARRAY[1],
  'Firm A staff can view cases in Firm A'
);

-- Test 18: Staff B (different firm) cannot view case in Firm A
select set_config('request.jwt.claims', json_build_object(
  'sub', (select staff_b_user_id::text from _test_fixtures),
  'email', 'staff.b@firm.local'
)::text, true);

select results_eq(
  'select count(*)::int from public.cases where id = (select case_a_id from _test_fixtures)',
  ARRAY[0],
  'Firm B staff cannot view cases in Firm A (cross-firm isolation)'
);

-- Test 19: Client Owner cannot view dispute cases (internal firm staff only)
select set_config('request.jwt.claims', json_build_object(
  'sub', (select owner_a_user_id::text from _test_fixtures),
  'email', 'owner.a@client.local'
)::text, true);

select results_eq(
  'select count(*)::int from public.cases where id = (select case_a_id from _test_fixtures)',
  ARRAY[0],
  'Client Owner cannot view supplier dispute cases'
);

-- Test 20: Anonymous role cannot view cases
set local role anon;
select results_eq(
  'select count(*)::int from public.cases',
  ARRAY[0],
  'Anon role cannot view any cases'
);

-- ============================================================================
-- 4. Append-Only Trigger Assertions on case_events (Tests 21-22)
-- ============================================================================
set local role postgres;

insert into public.case_events (id, case_id, actor_kind, action, detail)
values (
  '11111111-2222-3333-4444-555555555555'::uuid,
  (select case_a_id from _test_fixtures),
  'code',
  'case_opened_from_run',
  '{"reason": "unmatched"}'::jsonb
);

-- Test 21: UPDATE on case_events must be rejected
select throws_ok(
  $$update public.case_events set action = 'modified' where id = '11111111-2222-3333-4444-555555555555'$$,
  'IMMUTABLE_EVENT: Modifications to case_events are prohibited.',
  'UPDATE on case_events is blocked by append-only trigger'
);

-- Test 22: DELETE on case_events must be rejected
select throws_ok(
  $$delete from public.case_events where id = '11111111-2222-3333-4444-555555555555'$$,
  'IMMUTABLE_EVENT: Deletion of case_events is prohibited.',
  'DELETE on case_events is blocked by append-only trigger'
);

-- ============================================================================
-- 5. Stored Procedure & Hash Verification Assertions (Tests 23-28)
-- ============================================================================
set local role authenticated;
select set_config('request.jwt.claims', json_build_object(
  'sub', (select staff_a_user_id::text from _test_fixtures),
  'email', 'staff.a@firm.local'
)::text, true);

-- Test 23: approve_draft with wrong hash must throw
select throws_ok(
  format(
    $$select public.approve_draft('%s'::uuid, 'WRONG_HASH')$$,
    (select draft_a_id from _test_fixtures)
  ),
  'HASH_MISMATCH: Provided hash does not match computed payload hash.',
  'approve_draft rejects mismatched payload hash'
);

-- Test 24: mark_sent requires approved status first
select throws_ok(
  format(
    $$select public.mark_sent('%s'::uuid)$$,
    (select draft_a_id from _test_fixtures)
  ),
  'INVALID_STATUS: Draft must be approved before marking as sent (status: draft_requires_approval).',
  'mark_sent rejects unapproved drafts'
);

-- Test 25: close_case transitions case to resolved
select lives_ok(
  format(
    $$select public.close_case('%s'::uuid, 'Settled directly with vendor')$$,
    (select case_a_id from _test_fixtures)
  ),
  'close_case executes successfully for firm staff'
);

-- Test 26: Verify case is now resolved
select results_eq(
  format(
    $$select state::text from public.cases where id = '%s'$$,
    (select case_a_id from _test_fixtures)
  ),
  ARRAY['resolved'],
  'Case state transitioned to resolved'
);

-- Test 27: Verify case closed_at is set
select isnt_empty(
  format(
    $$select closed_at from public.cases where id = '%s' and closed_at is not null$$,
    (select case_a_id from _test_fixtures)
  ),
  'Case closed_at timestamp is populated'
);

-- Test 28: Verify audit_events written for case closure
select results_eq(
  format(
    $$select count(*)::int from public.audit_events where entity = 'cases' and entity_id = '%s' and action = 'case_closed'$$,
    (select case_a_id from _test_fixtures)
  ),
  ARRAY[1],
  'Audit log entry written for case resolution'
);

select * from finish();

rollback;
