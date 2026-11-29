-- pgTAP Test Suite: Migration 220 Benchmark Runs Multi-Tenant RLS & Schema
-- Verifies:
-- 1. Schema & Object Verification:
--    - Table public.benchmark_runs exists
--    - Row Level Security (RLS) is enabled on public.benchmark_runs
--    - Enum public.benchmark_kind exists with required values ('extraction', 'recon', 'rules')
--    - Enum public.benchmark_dataset_kind exists with required values ('synthetic', 'real_masked')
-- 2. Column Structure, Types, Nullability & Defaults:
--    - Columns exist: id, firm_id, kind, label, dataset_kind, dataset_description, metrics, created_by, created_at, deleted_at
--    - Column types match domain model (uuid, benchmark_kind, text, benchmark_dataset_kind, jsonb, timestamptz)
--    - Column nullability enforced (id, firm_id, kind, label, dataset_kind, metrics, created_at are NOT NULL)
--    - Optional columns allow NULL (dataset_description, created_by, deleted_at)
--    - Column defaults verified (id, created_at)
-- 3. Foreign Key Constraints & Enforcement:
--    - firm_id references public.firms(id) on delete cascade
--    - created_by references auth.users(id) on delete set null
--    - Inserting invalid firm_id or created_by violates foreign key constraint (23503)
-- 4. Tenancy & Access Control (RLS Policies):
--    - Firm Staff CAN SELECT benchmark_runs belonging to their own firm
--    - Firm Staff CAN INSERT benchmark_runs for their own firm
--    - Firm Staff CAN view newly inserted benchmark_runs
--    - Firm Staff CANNOT UPDATE or soft-delete benchmark_runs (admin only, affects 0 rows)
--    - Firm Staff CANNOT hard DELETE benchmark_runs (admin only, affects 0 rows)
--    - Firm Admin CAN SELECT benchmark_runs for their own firm
--    - Firm Admin CAN INSERT benchmark_runs for their own firm
--    - Firm Admin CAN UPDATE benchmark_runs for their own firm
--    - Firm Admin CAN soft-delete benchmark_runs by setting deleted_at timestamp
--    - Firm Admin CAN hard DELETE benchmark_runs for their own firm
--    - Firm Staff CANNOT SELECT benchmark runs of other firms (returns 0 rows)
--    - Firm Staff CANNOT INSERT benchmark runs for other firms (throws 42501)
--    - Firm Admin CANNOT SELECT, UPDATE or DELETE benchmark runs of other firms
--    - Client portal users (owner) CANNOT SELECT benchmark runs (returns 0 rows)
--    - Client portal users (owner) CANNOT INSERT benchmark runs (throws 42501)
--    - Client portal users (owner) CANNOT UPDATE or DELETE benchmark runs (affects 0 rows)
--    - Anonymous users CANNOT SELECT benchmark runs (returns 0 rows)
--    - Anonymous users CANNOT INSERT benchmark runs (throws 42501)
--    - Anonymous users CANNOT UPDATE or DELETE benchmark runs (affects 0 rows)

begin;

select plan(72);

-- ============================================================================
-- 0. Environment Setup & Grants
-- ============================================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;

-- ============================================================================
-- 1. Schema, Object & Enum Verification (Tests 1-6)
-- ============================================================================

-- Test 1: Table public.benchmark_runs exists
select has_table('public', 'benchmark_runs', 'public.benchmark_runs table exists');

-- Test 2: RLS is enabled on public.benchmark_runs
select results_eq(
  'select rowsecurity from pg_tables where schemaname = ''public'' and tablename = ''benchmark_runs''',
  array[true],
  'RLS is enabled on public.benchmark_runs'
);

-- Test 3: Enum public.benchmark_kind exists
select has_type('public', 'benchmark_kind', 'Enum public.benchmark_kind exists');

-- Test 4: Enum public.benchmark_kind contains extraction, recon, rules
select bag_eq(
  $$select enumlabel::text from pg_enum where enumtypid = 'public.benchmark_kind'::regtype$$,
  ARRAY['extraction', 'recon', 'rules'],
  'benchmark_kind enum contains required values: extraction, recon, rules'
);

-- Test 5: Enum public.benchmark_dataset_kind exists
select has_type('public', 'benchmark_dataset_kind', 'Enum public.benchmark_dataset_kind exists');

-- Test 6: Enum public.benchmark_dataset_kind contains synthetic, real_masked
select bag_eq(
  $$select enumlabel::text from pg_enum where enumtypid = 'public.benchmark_dataset_kind'::regtype$$,
  ARRAY['synthetic', 'real_masked'],
  'benchmark_dataset_kind enum contains required values: synthetic, real_masked'
);

-- ============================================================================
-- 2. Column Structure Verification (Tests 7-16)
-- ============================================================================

-- Tests 7-16: Columns exist on public.benchmark_runs
select has_column('public', 'benchmark_runs', 'id', 'benchmark_runs has id column');
select has_column('public', 'benchmark_runs', 'firm_id', 'benchmark_runs has firm_id column');
select has_column('public', 'benchmark_runs', 'kind', 'benchmark_runs has kind column');
select has_column('public', 'benchmark_runs', 'label', 'benchmark_runs has label column');
select has_column('public', 'benchmark_runs', 'dataset_kind', 'benchmark_runs has dataset_kind column');
select has_column('public', 'benchmark_runs', 'dataset_description', 'benchmark_runs has dataset_description column');
select has_column('public', 'benchmark_runs', 'metrics', 'benchmark_runs has metrics column');
select has_column('public', 'benchmark_runs', 'created_by', 'benchmark_runs has created_by column');
select has_column('public', 'benchmark_runs', 'created_at', 'benchmark_runs has created_at column');
select has_column('public', 'benchmark_runs', 'deleted_at', 'benchmark_runs has deleted_at column');

-- ============================================================================
-- 3. Column Data Types Verification (Tests 17-26)
-- ============================================================================

-- Tests 17-26: Column types on public.benchmark_runs
select col_type_is('public', 'benchmark_runs', 'id', 'uuid', 'benchmark_runs.id is type uuid');
select col_type_is('public', 'benchmark_runs', 'firm_id', 'uuid', 'benchmark_runs.firm_id is type uuid');
select col_type_is('public', 'benchmark_runs', 'kind', 'benchmark_kind', 'benchmark_runs.kind is type benchmark_kind');
select col_type_is('public', 'benchmark_runs', 'label', 'text', 'benchmark_runs.label is type text');
select col_type_is('public', 'benchmark_runs', 'dataset_kind', 'benchmark_dataset_kind', 'benchmark_runs.dataset_kind is type benchmark_dataset_kind');
select col_type_is('public', 'benchmark_runs', 'dataset_description', 'text', 'benchmark_runs.dataset_description is type text');
select col_type_is('public', 'benchmark_runs', 'metrics', 'jsonb', 'benchmark_runs.metrics is type jsonb');
select col_type_is('public', 'benchmark_runs', 'created_by', 'uuid', 'benchmark_runs.created_by is type uuid');
select col_type_is('public', 'benchmark_runs', 'created_at', 'timestamp with time zone', 'benchmark_runs.created_at is type timestamptz');
select col_type_is('public', 'benchmark_runs', 'deleted_at', 'timestamp with time zone', 'benchmark_runs.deleted_at is type timestamptz');

-- ============================================================================
-- 4. Column Nullability & Defaults Verification (Tests 27-41)
-- ============================================================================

-- Tests 27-33: Mandatory NOT NULL columns
select col_not_null('public', 'benchmark_runs', 'id', 'benchmark_runs.id is NOT NULL');
select col_not_null('public', 'benchmark_runs', 'firm_id', 'benchmark_runs.firm_id is NOT NULL');
select col_not_null('public', 'benchmark_runs', 'kind', 'benchmark_runs.kind is NOT NULL');
select col_not_null('public', 'benchmark_runs', 'label', 'benchmark_runs.label is NOT NULL');
select col_not_null('public', 'benchmark_runs', 'dataset_kind', 'benchmark_runs.dataset_kind is NOT NULL');
select col_not_null('public', 'benchmark_runs', 'metrics', 'benchmark_runs.metrics is NOT NULL');
select col_not_null('public', 'benchmark_runs', 'created_at', 'benchmark_runs.created_at is NOT NULL');

-- Tests 34-36: Nullable optional columns
select col_is_null('public', 'benchmark_runs', 'dataset_description', 'benchmark_runs.dataset_description is nullable');
select col_is_null('public', 'benchmark_runs', 'created_by', 'benchmark_runs.created_by is nullable');
select col_is_null('public', 'benchmark_runs', 'deleted_at', 'benchmark_runs.deleted_at is nullable');

-- Tests 37-38: Default values
select col_has_default('public', 'benchmark_runs', 'id', 'benchmark_runs.id has a default (gen_random_uuid())');
select col_has_default('public', 'benchmark_runs', 'created_at', 'benchmark_runs.created_at has a default (clock_timestamp())');

-- Tests 39-41: Columns without defaults
select col_hasnt_default('public', 'benchmark_runs', 'firm_id', 'benchmark_runs.firm_id has no default');
select col_hasnt_default('public', 'benchmark_runs', 'kind', 'benchmark_runs.kind has no default');
select col_hasnt_default('public', 'benchmark_runs', 'label', 'benchmark_runs.label has no default');

-- ============================================================================
-- 5. Foreign Key Constraints & Enforcement (Tests 42-45)
-- ============================================================================

-- Test 42: firm_id references public.firms(id)
select fk_ok(
  'public', 'benchmark_runs', 'firm_id',
  'public', 'firms', 'id',
  'benchmark_runs.firm_id references public.firms(id)'
);

-- Test 43: created_by references auth.users(id)
select fk_ok(
  'public', 'benchmark_runs', 'created_by',
  'auth', 'users', 'id',
  'benchmark_runs.created_by references auth.users(id)'
);

-- Test 44: Foreign key enforcement: non-existent firm_id throws 23503
select throws_ok(
  $$insert into public.benchmark_runs (firm_id, kind, label, dataset_kind, metrics)
    values ('a0000000-dead-beef-0000-000000000000'::uuid, 'extraction', 'Invalid Firm Run', 'synthetic', '{"test": 1}'::jsonb)$$,
  '23503'::character(5),
  null::text,
  'Inserting benchmark_runs with non-existent firm_id violates foreign key constraint (23503)'
);

-- Test 45: Foreign key enforcement: non-existent created_by throws 23503
select throws_ok(
  format(
    $$insert into public.benchmark_runs (firm_id, kind, label, dataset_kind, metrics, created_by)
      values ('11111111-1111-1111-1111-111111111111'::uuid, 'extraction', 'Invalid User Run', 'synthetic', '{"test": 1}'::jsonb, 'a0000000-dead-beef-0000-000000000000'::uuid)$$
  ),
  '23503'::character(5),
  null::text,
  'Inserting benchmark_runs with non-existent created_by violates foreign key constraint (23503)'
);

-- ============================================================================
-- 6. Test Fixtures Setup (Superuser / postgres)
-- ============================================================================
create temp table _test_fixtures as
select
  gen_random_uuid() as firm_a_id,
  gen_random_uuid() as firm_b_id,
  gen_random_uuid() as admin_a_user_id,
  gen_random_uuid() as staff_a_user_id,
  gen_random_uuid() as admin_b_user_id,
  gen_random_uuid() as staff_b_user_id,
  gen_random_uuid() as owner_a_user_id,
  gen_random_uuid() as client_a_id,
  gen_random_uuid() as client_b_id,
  gen_random_uuid() as run_a1_id,
  gen_random_uuid() as run_a2_id,
  gen_random_uuid() as run_b1_id,
  gen_random_uuid() as staff_insert_run_id,
  gen_random_uuid() as admin_insert_run_id;

grant select on table _test_fixtures to authenticated, anon;

-- Seed auth users
insert into auth.users (id, aud, role, email)
select admin_a_user_id, 'authenticated', 'authenticated', 'admin.a@firm.local' from _test_fixtures
union all
select staff_a_user_id, 'authenticated', 'authenticated', 'staff.a@firm.local' from _test_fixtures
union all
select admin_b_user_id, 'authenticated', 'authenticated', 'admin.b@firm.local' from _test_fixtures
union all
select staff_b_user_id, 'authenticated', 'authenticated', 'staff.b@firm.local' from _test_fixtures
union all
select owner_a_user_id, 'authenticated', 'authenticated', 'owner.a@client.local' from _test_fixtures;

-- Seed firms
insert into public.firms (id, name, created_by)
select firm_a_id, 'Firm A (Alpha Advisors)', admin_a_user_id from _test_fixtures
union all
select firm_b_id, 'Firm B (Beta Partners)', admin_b_user_id from _test_fixtures;

-- Seed firm memberships
insert into public.firm_members (firm_id, user_id, role)
select firm_a_id, admin_a_user_id, 'admin'::public.firm_role from _test_fixtures
union all
select firm_a_id, staff_a_user_id, 'staff'::public.firm_role from _test_fixtures
union all
select firm_b_id, admin_b_user_id, 'admin'::public.firm_role from _test_fixtures
union all
select firm_b_id, staff_b_user_id, 'staff'::public.firm_role from _test_fixtures;

-- Seed clients
insert into public.clients (id, firm_id, name, legal_name, gstin, state_code)
select client_a_id, firm_a_id, 'Client A Retail', 'Client A Retail Pvt Ltd', '27AAPFU0939F1ZV', '27' from _test_fixtures
union all
select client_b_id, firm_b_id, 'Client B Retail', 'Client B Retail Pvt Ltd', '27AAPFU0939F2ZW', '27' from _test_fixtures;

-- Seed client owner access
insert into public.client_access (firm_id, client_id, user_id, role)
select firm_a_id, client_a_id, owner_a_user_id, 'owner'::public.client_role from _test_fixtures;

-- Seed initial benchmark runs for Firm A and Firm B
insert into public.benchmark_runs (id, firm_id, kind, label, dataset_kind, dataset_description, metrics, created_by)
select
  run_a1_id,
  firm_a_id,
  'extraction'::public.benchmark_kind,
  'Extraction Baseline v1',
  'synthetic'::public.benchmark_dataset_kind,
  '12 synthetic invoices',
  '{"accuracy": 0.98, "precision": 0.97}'::jsonb,
  admin_a_user_id
from _test_fixtures
union all
select
  run_a2_id,
  firm_a_id,
  'recon'::public.benchmark_kind,
  'Recon Synthetic 550',
  'synthetic'::public.benchmark_dataset_kind,
  '550 simulated line items',
  '{"match_rate": 0.995, "f1_score": 0.99}'::jsonb,
  staff_a_user_id
from _test_fixtures
union all
select
  run_b1_id,
  firm_b_id,
  'rules'::public.benchmark_kind,
  'Rules Validation Suite',
  'real_masked'::public.benchmark_dataset_kind,
  'Anonymized statutory rules test set',
  '{"rules_passed": 42, "violations": 0}'::jsonb,
  admin_b_user_id
from _test_fixtures;

-- ============================================================================
-- 7. Firm Staff Access & Boundaries (Tests 46-53)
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

-- Test 46: Firm Staff CAN select benchmark_runs belonging to their firm
select results_eq(
  format(
    $$select count(*)::int from public.benchmark_runs where id = '%s'$$,
    (select run_a1_id from _test_fixtures)
  ),
  ARRAY[1],
  'Firm Staff CAN select benchmark_runs belonging to their own firm'
);

-- Test 47: Firm Staff CAN insert benchmark_runs for their firm
select lives_ok(
  format(
    $$insert into public.benchmark_runs (id, firm_id, kind, label, dataset_kind, metrics, created_by)
      values ('%s'::uuid, '%s'::uuid, 'extraction', 'Staff Insert Run', 'synthetic', '{"score": 95}'::jsonb, '%s'::uuid)$$,
    (select staff_insert_run_id from _test_fixtures),
    (select firm_a_id from _test_fixtures),
    (select staff_a_user_id from _test_fixtures)
  ),
  'Firm Staff CAN insert benchmark_runs for their own firm'
);

-- Test 48: Firm Staff CAN view newly inserted benchmark run
select results_eq(
  format(
    $$select count(*)::int from public.benchmark_runs where id = '%s'$$,
    (select staff_insert_run_id from _test_fixtures)
  ),
  ARRAY[1],
  'Firm Staff CAN view their newly inserted benchmark run'
);

-- Test 49: Firm Staff CANNOT update benchmark_runs (admin only - affects 0 rows)
select results_eq(
  format(
    $$with upd as (
        update public.benchmark_runs
        set label = 'Staff Attempted Update'
        where id = '%s'
        returning 1
      ) select count(*)::int from upd$$,
    (select run_a1_id from _test_fixtures)
  ),
  ARRAY[0],
  'Firm Staff CANNOT update benchmark_runs for their firm (affects 0 rows - admin only)'
);

-- Test 50: Firm Staff CANNOT soft-delete benchmark_runs (admin only - affects 0 rows)
select results_eq(
  format(
    $$with upd as (
        update public.benchmark_runs
        set deleted_at = clock_timestamp()
        where id = '%s'
        returning 1
      ) select count(*)::int from upd$$,
    (select run_a1_id from _test_fixtures)
  ),
  ARRAY[0],
  'Firm Staff CANNOT soft-delete benchmark_runs for their firm (affects 0 rows - admin only)'
);

-- Test 51: Firm Staff CANNOT delete benchmark_runs (admin only - affects 0 rows)
select results_eq(
  format(
    $$with del as (
        delete from public.benchmark_runs
        where id = '%s'
        returning 1
      ) select count(*)::int from del$$,
    (select run_a1_id from _test_fixtures)
  ),
  ARRAY[0],
  'Firm Staff CANNOT delete benchmark_runs for their firm (affects 0 rows - admin only)'
);

-- Test 52: Firm Staff CANNOT select benchmark runs of other firms (returns 0 rows)
select results_eq(
  format(
    $$select count(*)::int from public.benchmark_runs where firm_id = '%s'$$,
    (select firm_b_id from _test_fixtures)
  ),
  ARRAY[0],
  'Firm Staff CANNOT select benchmark runs of other firms (returns 0 rows)'
);

-- Test 53: Firm Staff CANNOT insert benchmark_runs for another firm (throws 42501)
select throws_ok(
  format(
    $$insert into public.benchmark_runs (firm_id, kind, label, dataset_kind, metrics)
      values ('%s'::uuid, 'recon', 'Cross Firm Attempt', 'synthetic', '{"score": 80}'::jsonb)$$,
    (select firm_b_id from _test_fixtures)
  ),
  '42501'::character(5),
  null::text,
  'Firm Staff CANNOT insert benchmark_runs for another firm (throws 42501)'
);

-- ============================================================================
-- 8. Firm Admin Access & Operations (Tests 54-60)
-- ============================================================================

-- Impersonate Firm A Admin
set local role authenticated;
select set_config('request.jwt.claims', json_build_object(
  'sub', (select admin_a_user_id::text from _test_fixtures),
  'email', 'admin.a@firm.local',
  'role', 'authenticated'
)::text, true);
select set_config('request.jwt.claim.sub', (select admin_a_user_id::text from _test_fixtures), true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 54: Firm Admin CAN select benchmark_runs belonging to their firm
select results_eq(
  format(
    $$select count(*)::int from public.benchmark_runs where firm_id = '%s'$$,
    (select firm_a_id from _test_fixtures)
  ),
  ARRAY[3],
  'Firm Admin CAN select benchmark_runs belonging to their own firm'
);

-- Test 55: Firm Admin CAN insert benchmark_runs for their firm
select lives_ok(
  format(
    $$insert into public.benchmark_runs (id, firm_id, kind, label, dataset_kind, metrics, created_by)
      values ('%s'::uuid, '%s'::uuid, 'rules', 'Admin Insert Run', 'real_masked', '{"rules_count": 50}'::jsonb, '%s'::uuid)$$,
    (select admin_insert_run_id from _test_fixtures),
    (select firm_a_id from _test_fixtures),
    (select admin_a_user_id from _test_fixtures)
  ),
  'Firm Admin CAN insert benchmark_runs for their own firm'
);

-- Test 56: Firm Admin CAN update benchmark_runs for their firm (affects 1 row)
select results_eq(
  format(
    $$with upd as (
        update public.benchmark_runs
        set label = 'Admin Updated Label',
            dataset_description = 'Updated by firm admin'
        where id = '%s'
        returning 1
      ) select count(*)::int from upd$$,
    (select run_a1_id from _test_fixtures)
  ),
  ARRAY[1],
  'Firm Admin CAN update benchmark_runs for their own firm (affects 1 row)'
);

-- Test 57: Firm Admin CAN soft-delete benchmark_runs by setting deleted_at (affects 1 row)
select results_eq(
  format(
    $$with upd as (
        update public.benchmark_runs
        set deleted_at = clock_timestamp()
        where id = '%s'
        returning 1
      ) select count(*)::int from upd$$,
    (select run_a1_id from _test_fixtures)
  ),
  ARRAY[1],
  'Firm Admin CAN soft-delete benchmark_runs for their own firm (affects 1 row)'
);

-- Test 58: Soft-deleted benchmark run has non-null deleted_at timestamp
select results_eq(
  format(
    $$select count(*)::int from public.benchmark_runs where id = '%s' and deleted_at is not null$$,
    (select run_a1_id from _test_fixtures)
  ),
  ARRAY[1],
  'Soft-deleted benchmark run has non-null deleted_at timestamp'
);

-- Test 59: Firm Admin CAN hard delete benchmark_runs for their own firm (affects 1 row)
select results_eq(
  format(
    $$with del as (
        delete from public.benchmark_runs
        where id = '%s'
        returning 1
      ) select count(*)::int from del$$,
    (select admin_insert_run_id from _test_fixtures)
  ),
  ARRAY[1],
  'Firm Admin CAN hard delete benchmark_runs for their own firm (affects 1 row)'
);

-- Test 60: Firm Admin CANNOT select benchmark runs of other firms (returns 0 rows)
select results_eq(
  format(
    $$select count(*)::int from public.benchmark_runs where firm_id = '%s'$$,
    (select firm_b_id from _test_fixtures)
  ),
  ARRAY[0],
  'Firm Admin CANNOT select benchmark runs of other firms (returns 0 rows)'
);

-- ============================================================================
-- 9. Cross-Firm Isolation - Firm B (Tests 61-64)
-- ============================================================================

-- Impersonate Firm B Staff
set local role authenticated;
select set_config('request.jwt.claims', json_build_object(
  'sub', (select staff_b_user_id::text from _test_fixtures),
  'email', 'staff.b@firm.local',
  'role', 'authenticated'
)::text, true);
select set_config('request.jwt.claim.sub', (select staff_b_user_id::text from _test_fixtures), true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 61: Firm B Staff CAN select their own firm benchmark runs
select results_eq(
  format(
    $$select count(*)::int from public.benchmark_runs where firm_id = '%s'$$,
    (select firm_b_id from _test_fixtures)
  ),
  ARRAY[1],
  'Firm B Staff CAN select their own firm benchmark runs'
);

-- Test 62: Firm B Staff CANNOT select Firm A benchmark runs (returns 0 rows)
select results_eq(
  format(
    $$select count(*)::int from public.benchmark_runs where firm_id = '%s'$$,
    (select firm_a_id from _test_fixtures)
  ),
  ARRAY[0],
  'Firm B Staff CANNOT select Firm A benchmark runs (returns 0 rows)'
);

-- Impersonate Firm B Admin
set local role authenticated;
select set_config('request.jwt.claims', json_build_object(
  'sub', (select admin_b_user_id::text from _test_fixtures),
  'email', 'admin.b@firm.local',
  'role', 'authenticated'
)::text, true);
select set_config('request.jwt.claim.sub', (select admin_b_user_id::text from _test_fixtures), true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 63: Firm B Admin CANNOT update Firm A benchmark runs (affects 0 rows)
select results_eq(
  format(
    $$with upd as (
        update public.benchmark_runs
        set label = 'Cross Firm Admin Tamper'
        where firm_id = '%s'
        returning 1
      ) select count(*)::int from upd$$,
    (select firm_a_id from _test_fixtures)
  ),
  ARRAY[0],
  'Firm B Admin CANNOT update Firm A benchmark runs (affects 0 rows)'
);

-- Test 64: Firm B Admin CANNOT delete Firm A benchmark runs (affects 0 rows)
select results_eq(
  format(
    $$with del as (
        delete from public.benchmark_runs
        where firm_id = '%s'
        returning 1
      ) select count(*)::int from del$$,
    (select firm_a_id from _test_fixtures)
  ),
  ARRAY[0],
  'Firm B Admin CANNOT delete Firm A benchmark runs (affects 0 rows)'
);

-- ============================================================================
-- 10. Client Portal Users Access Denials (Tests 65-68)
-- ============================================================================

-- Impersonate Client A Owner
set local role authenticated;
select set_config('request.jwt.claims', json_build_object(
  'sub', (select owner_a_user_id::text from _test_fixtures),
  'email', 'owner.a@client.local',
  'role', 'authenticated'
)::text, true);
select set_config('request.jwt.claim.sub', (select owner_a_user_id::text from _test_fixtures), true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 65: Client Owner is DENIED selecting benchmark runs (returns 0 rows)
select results_eq(
  format(
    $$select count(*)::int from public.benchmark_runs where firm_id = '%s'$$,
    (select firm_a_id from _test_fixtures)
  ),
  ARRAY[0],
  'Client portal users cannot SELECT firm benchmark runs (returns 0 rows)'
);

-- Test 66: Client Owner is DENIED inserting benchmark runs (throws 42501)
select throws_ok(
  format(
    $$insert into public.benchmark_runs (firm_id, kind, label, dataset_kind, metrics)
      values ('%s'::uuid, 'extraction', 'Portal User Bench', 'synthetic', '{"score": 100}'::jsonb)$$,
    (select firm_a_id from _test_fixtures)
  ),
  '42501'::character(5),
  null::text,
  'Client portal users cannot INSERT firm benchmark runs (violates RLS / throws 42501)'
);

-- Test 67: Client Owner is DENIED updating benchmark runs (affects 0 rows)
select results_eq(
  format(
    $$with upd as (
        update public.benchmark_runs
        set label = 'Portal Tamper'
        where firm_id = '%s'
        returning 1
      ) select count(*)::int from upd$$,
    (select firm_a_id from _test_fixtures)
  ),
  ARRAY[0],
  'Client portal users cannot UPDATE firm benchmark runs (affects 0 rows)'
);

-- Test 68: Client Owner is DENIED deleting benchmark runs (affects 0 rows)
select results_eq(
  format(
    $$with del as (
        delete from public.benchmark_runs
        where firm_id = '%s'
        returning 1
      ) select count(*)::int from del$$,
    (select firm_a_id from _test_fixtures)
  ),
  ARRAY[0],
  'Client portal users cannot DELETE firm benchmark runs (affects 0 rows)'
);

-- ============================================================================
-- 11. Anonymous Role Access Denials (Tests 69-72)
-- ============================================================================

-- Impersonate Anonymous Role
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claim.role', 'anon', true);

-- Test 69: Anon is DENIED selecting benchmark runs (returns 0 rows)
select results_eq(
  'select count(*)::int from public.benchmark_runs',
  ARRAY[0],
  'Anonymous users cannot SELECT benchmark runs (returns 0 rows)'
);

-- Test 70: Anon is DENIED inserting benchmark runs (throws 42501)
select throws_ok(
  format(
    $$insert into public.benchmark_runs (firm_id, kind, label, dataset_kind, metrics)
      values ('%s'::uuid, 'extraction', 'Anon Bench', 'synthetic', '{"score": 0}'::jsonb)$$,
    (select firm_a_id from _test_fixtures)
  ),
  '42501'::character(5),
  null::text,
  'Anonymous users cannot INSERT benchmark runs (violates RLS / throws 42501)'
);

-- Test 71: Anon is DENIED updating benchmark runs (affects 0 rows)
select results_eq(
  'with upd as (update public.benchmark_runs set label = ''Anon Update'' returning 1) select count(*)::int from upd',
  ARRAY[0],
  'Anonymous users cannot UPDATE benchmark runs (affects 0 rows)'
);

-- Test 72: Anon is DENIED deleting benchmark runs (affects 0 rows)
select results_eq(
  'with del as (delete from public.benchmark_runs returning 1) select count(*)::int from del',
  ARRAY[0],
  'Anonymous users cannot DELETE benchmark runs (affects 0 rows)'
);

select * from finish();

rollback;
