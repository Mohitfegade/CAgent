-- pgTAP Test Suite: Migration 200 Cockpit Overview & Time Trials Multi-Tenant RLS
-- Verifies:
-- 1. Schema & Object Verification:
--    - Table public.time_trials exists
--    - RLS is enabled on public.time_trials
--    - Function public.firm_overview(uuid) exists with expected signature
--    - Anon role has NO execute privileges on public.firm_overview
-- 2. Tenancy & Access Control on public.time_trials:
--    - Firm Staff CAN select time trials belonging to their firm
--    - Firm Staff CAN insert time trials for their firm
--    - Firm Staff CAN view newly inserted time trials
--    - Client Owner is DENIED selecting time trials (returns 0 rows)
--    - Client Owner is DENIED inserting time trials (violates RLS / throws 42501)
--    - Unrelated Firm Staff (Firm B) is DENIED selecting Firm A time trials (returns 0 rows)
--    - Unrelated Firm Staff (Firm B) is DENIED inserting time trials for Firm A (throws 42501)
--    - Anon is DENIED selecting time trials (returns 0 rows)
--    - Anon is DENIED inserting time trials (violates RLS / throws 42501)
-- 3. Stored Procedure public.firm_overview(uuid) Execution & Access Control:
--    - Anon cannot execute firm_overview (permission denied 42501)
--    - Firm member can execute firm_overview for their firm
--    - Firm member sees overview data for their clients
--    - Firm member receives accurate client details in overview
--    - Member of Firm B cannot query overview for Firm A (throws FORBIDDEN_NOT_FIRM_MEMBER)
--    - Member of Firm B CAN execute overview for their own firm (Firm B)
--    - Client Owner cannot query firm_overview for Firm A (throws FORBIDDEN_NOT_FIRM_MEMBER)

begin;

select plan(20);

-- ============================================================================
-- 0. Environment Setup & Grants
-- ============================================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;

-- ============================================================================
-- 1. Schema & Function Verification (Tests 1-4)
-- ============================================================================

-- Test 1: public.time_trials table exists
select has_table('public', 'time_trials', 'time_trials table exists');

-- Test 2: RLS is enabled on public.time_trials
select results_eq(
  'select rowsecurity from pg_tables where schemaname = ''public'' and tablename = ''time_trials''',
  array[true],
  'RLS is enabled on public.time_trials'
);

-- Test 3: Stored procedure firm_overview exists with (uuid) signature
select has_function(
  'public',
  'firm_overview',
  ARRAY['uuid'],
  'firm_overview RPC exists with (uuid) signature'
);

-- Test 4: Anon role has no execute privileges on firm_overview
select function_privs_are(
  'public',
  'firm_overview',
  ARRAY['uuid'],
  'anon',
  ARRAY[]::text[],
  'anon role has NO execute privileges on firm_overview'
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
  gen_random_uuid() as trial_a_id,
  gen_random_uuid() as trial_b_id,
  gen_random_uuid() as staff_trial_id;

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
select firm_a_id, 'Firm A (Alpha Advisors)', staff_a_user_id from _test_fixtures
union all
select firm_b_id, 'Firm B (Beta Partners)', staff_b_user_id from _test_fixtures;

-- Seed firm memberships
insert into public.firm_members (firm_id, user_id, role)
select firm_a_id, staff_a_user_id, 'staff'::public.firm_role from _test_fixtures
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

-- Seed initial time trials for Firm A and Firm B
insert into public.time_trials (id, firm_id, client_id, batch_label, bills_count, manual_minutes, platform_minutes, measured_by)
select trial_a_id, firm_a_id, client_a_id, 'October Batch A', 20, 90.00, 12.00, staff_a_user_id from _test_fixtures
union all
select trial_b_id, firm_b_id, client_b_id, 'October Batch B', 15, 60.00, 8.00, staff_b_user_id from _test_fixtures;

-- ============================================================================
-- 3. Tenancy & Access Control on public.time_trials (Tests 5-13)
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

-- Test 5: Firm Staff CAN select time trials belonging to their firm
select results_eq(
  'select count(*)::int from public.time_trials where id = (select trial_a_id from _test_fixtures)',
  ARRAY[1],
  'Firm Staff CAN select time trials belonging to their firm'
);

-- Test 6: Firm Staff CAN insert time trials for their firm
select lives_ok(
  format(
    $$insert into public.time_trials (id, firm_id, client_id, batch_label, bills_count, manual_minutes, platform_minutes)
      values ('%s'::uuid, '%s'::uuid, '%s'::uuid, 'Batch Staff Insert', 10, 60.00, 10.00)$$,
    (select staff_trial_id from _test_fixtures),
    (select firm_a_id from _test_fixtures),
    (select client_a_id from _test_fixtures)
  ),
  'Firm Staff CAN insert time trials for their firm'
);

-- Test 7: Firm Staff CAN view newly inserted time trial
select results_eq(
  format(
    $$select count(*)::int from public.time_trials where id = '%s'$$,
    (select staff_trial_id from _test_fixtures)
  ),
  ARRAY[1],
  'Firm Staff CAN view their newly inserted time trial'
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

-- Test 8: Client Owner is DENIED selecting time trials (returns 0 rows)
select results_eq(
  format(
    $$select count(*)::int from public.time_trials where firm_id = '%s'$$,
    (select firm_a_id from _test_fixtures)
  ),
  ARRAY[0],
  'Client Owner is DENIED selecting time trials (returns 0 rows)'
);

-- Test 9: Client Owner is DENIED inserting time trials (violates RLS policy / throws 42501)
select throws_ok(
  format(
    $$insert into public.time_trials (firm_id, client_id, batch_label, bills_count, manual_minutes, platform_minutes)
      values ('%s'::uuid, '%s'::uuid, 'Owner Insert Batch', 10, 50.00, 10.00)$$,
    (select firm_a_id from _test_fixtures),
    (select client_a_id from _test_fixtures)
  ),
  '42501'::character(5),
  null::text,
  'Client Owner is DENIED inserting time trials (violates RLS policy)'
);

-- Impersonate Unrelated Firm Staff (Firm B Staff)
set local role authenticated;
select set_config('request.jwt.claims', json_build_object(
  'sub', (select staff_b_user_id::text from _test_fixtures),
  'email', 'staff.b@firm.local',
  'role', 'authenticated'
)::text, true);
select set_config('request.jwt.claim.sub', (select staff_b_user_id::text from _test_fixtures), true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 10: Unrelated Firm Staff (Firm B) is DENIED selecting Firm A time trials (returns 0 rows)
select results_eq(
  format(
    $$select count(*)::int from public.time_trials where firm_id = '%s'$$,
    (select firm_a_id from _test_fixtures)
  ),
  ARRAY[0],
  'Unrelated Firm Staff (Firm B) is DENIED selecting Firm A time trials (returns 0 rows)'
);

-- Test 11: Unrelated Firm Staff (Firm B) is DENIED inserting time trials for Firm A (throws 42501)
select throws_ok(
  format(
    $$insert into public.time_trials (firm_id, client_id, batch_label, bills_count, manual_minutes, platform_minutes)
      values ('%s'::uuid, '%s'::uuid, 'Cross Firm Batch', 10, 50.00, 10.00)$$,
    (select firm_a_id from _test_fixtures),
    (select client_a_id from _test_fixtures)
  ),
  '42501'::character(5),
  null::text,
  'Unrelated Firm Staff (Firm B) is DENIED inserting time trials for Firm A'
);

-- Impersonate Anonymous Role
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claim.role', 'anon', true);

-- Test 12: Anon is DENIED selecting time trials (returns 0 rows)
select results_eq(
  'select count(*)::int from public.time_trials',
  ARRAY[0],
  'Anon is DENIED selecting time trials (returns 0 rows)'
);

-- Test 13: Anon is DENIED inserting time trials (fails RLS check)
select throws_ok(
  format(
    $$insert into public.time_trials (firm_id, client_id, batch_label, bills_count, manual_minutes, platform_minutes)
      values ('%s'::uuid, '%s'::uuid, 'Anon Insert Batch', 10, 50.00, 10.00)$$,
    (select firm_a_id from _test_fixtures),
    (select client_a_id from _test_fixtures)
  ),
  '42501'::character(5),
  null::text,
  'Anon is DENIED inserting time trials (fails RLS check)'
);

-- ============================================================================
-- 4. Function public.firm_overview Execution & Access Control (Tests 14-20)
-- ============================================================================

-- Test 14: Anon cannot execute firm_overview RPC (permission denied 42501)
select throws_ok(
  format(
    $$select * from public.firm_overview('%s'::uuid)$$,
    (select firm_a_id from _test_fixtures)
  ),
  '42501'::character(5),
  null::text,
  'Anon cannot execute firm_overview RPC (permission denied)'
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

-- Test 15: Firm member can execute firm_overview for their firm
select lives_ok(
  format(
    $$select * from public.firm_overview('%s'::uuid)$$,
    (select firm_a_id from _test_fixtures)
  ),
  'Firm member can execute firm_overview for their firm'
);

-- Test 16: Firm member sees overview data for their clients
select results_eq(
  format(
    $$select client_id from public.firm_overview('%s'::uuid)$$,
    (select firm_a_id from _test_fixtures)
  ),
  ARRAY[(select client_a_id from _test_fixtures)],
  'Firm member sees overview for their clients'
);

-- Test 17: Firm member receives correct client details in overview
select results_eq(
  format(
    $$select client_name from public.firm_overview('%s'::uuid) where client_id = '%s'$$,
    (select firm_a_id from _test_fixtures),
    (select client_a_id from _test_fixtures)
  ),
  ARRAY['Client A Retail Pvt Ltd'],
  'Firm overview returns correct client details for firm member'
);

-- Impersonate Unrelated Firm Staff (Firm B Staff)
set local role authenticated;
select set_config('request.jwt.claims', json_build_object(
  'sub', (select staff_b_user_id::text from _test_fixtures),
  'email', 'staff.b@firm.local',
  'role', 'authenticated'
)::text, true);
select set_config('request.jwt.claim.sub', (select staff_b_user_id::text from _test_fixtures), true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 18: Member of Firm B cannot query overview for Firm A (throws FORBIDDEN_NOT_FIRM_MEMBER)
select throws_ok(
  format(
    $$select * from public.firm_overview('%s'::uuid)$$,
    (select firm_a_id from _test_fixtures)
  ),
  'FORBIDDEN_NOT_FIRM_MEMBER',
  'Member of Firm B cannot query overview for Firm A (throws FORBIDDEN_NOT_FIRM_MEMBER)'
);

-- Test 19: Member of Firm B CAN execute overview for their own firm (Firm B)
select lives_ok(
  format(
    $$select * from public.firm_overview('%s'::uuid)$$,
    (select firm_b_id from _test_fixtures)
  ),
  'Member of Firm B CAN execute overview for their own firm'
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

-- Test 20: Client Owner cannot query firm_overview for Firm A (throws FORBIDDEN_NOT_FIRM_MEMBER)
select throws_ok(
  format(
    $$select * from public.firm_overview('%s'::uuid)$$,
    (select firm_a_id from _test_fixtures)
  ),
  'FORBIDDEN_NOT_FIRM_MEMBER',
  'Client Owner cannot query firm_overview for Firm A (throws FORBIDDEN_NOT_FIRM_MEMBER)'
);

select * from finish();

rollback;
