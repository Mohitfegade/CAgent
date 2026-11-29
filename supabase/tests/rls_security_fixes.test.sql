-- pgTAP Test Suite: Security Fixes Verification (20261101000140_security_fixes.sql)
-- Verifies:
-- 1. Removed staff (firm_members.deleted_at IS NOT NULL) lose access across helpers and RLS.
-- 2. Revoked client owners (client_access.deleted_at IS NOT NULL) lose access across helpers and RLS.
-- 3. Soft-deleted clients (clients.deleted_at) and soft-deleted firms (firms.deleted_at)
--    are blocked in helpers, RLS, and peek_client_invite.
-- 4. Anon role is blocked (no EXECUTE privilege + SQLSTATE 42501) on all 8 security-definer RPCs.
-- 5. cleanup_stale_uploads and check_upload_quota reject cross-tenant / unauthorized callers
--    and null client sweeps (42501), and reject non-positive quota n <= 0.
-- 6. Client owners can soft-delete own client documents (documents_update), and firm staff
--    plus the uploading client owner can delete their canonical storage objects (documents_storage_delete).
-- 7. audit_events insert rejects spoofed or null actor_id (42501) and allows actor_id = auth.uid().
-- 8. storage.buckets row 'documents' enforces 10 MB file_size_limit and strict MIME allowlist.

begin;

-- Initialize pgTAP plan (82 tests)
select plan(82);

-- ============================================================================
-- 0. Environment Setup & Grants
-- ============================================================================

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant usage on schema storage to anon, authenticated;
grant select, insert, update, delete on storage.objects to anon, authenticated;
grant select on storage.buckets to anon, authenticated;

-- Allow raw SQL DELETE on storage.objects within this rollback-only pgTAP transaction
-- so storage.protect_delete() permits RLS USING evaluation for storage delete assertions.
select set_config('storage.allow_delete_query', 'true', true);

-- ============================================================================
-- 1. Test Fixtures Setup (Run as Superuser / postgres)
-- ============================================================================

-- Test Users:
-- Firm A Admin (active):      a0000000-0000-0000-0000-000000000001
-- Firm A Staff (active):      a0000000-0000-0000-0000-000000000002
-- Firm A Staff (removed):     a0000000-0000-0000-0000-000000000003
-- Firm A Admin (removed):     a0000000-0000-0000-0000-000000000004
-- Firm B Admin (active):      b0000000-0000-0000-0000-000000000001
-- Client A Owner (active):    c0000000-0000-0000-0000-000000000001
-- Client A Owner (revoked):   c0000000-0000-0000-0000-000000000002
-- Client B Owner (active):    c0000000-0000-0000-0000-000000000003
-- Client A2 Owner (archived): c0000000-0000-0000-0000-000000000004
-- Firm C Admin (deleted firm):d0000000-0000-0000-0000-000000000001
-- Client C Owner (del firm):  c0000000-0000-0000-0000-000000000005
-- Outsider (authenticated):   e0000000-0000-0000-0000-000000000001

insert into auth.users (id, aud, role, email)
values
  ('a0000000-0000-0000-0000-000000000001'::uuid, 'authenticated', 'authenticated', 'secfix_firm_a_admin@test.local'),
  ('a0000000-0000-0000-0000-000000000002'::uuid, 'authenticated', 'authenticated', 'secfix_firm_a_staff@test.local'),
  ('a0000000-0000-0000-0000-000000000003'::uuid, 'authenticated', 'authenticated', 'secfix_firm_a_removed_staff@test.local'),
  ('a0000000-0000-0000-0000-000000000004'::uuid, 'authenticated', 'authenticated', 'secfix_firm_a_removed_admin@test.local'),
  ('b0000000-0000-0000-0000-000000000001'::uuid, 'authenticated', 'authenticated', 'secfix_firm_b_admin@test.local'),
  ('c0000000-0000-0000-0000-000000000001'::uuid, 'authenticated', 'authenticated', 'secfix_client_a_owner@test.local'),
  ('c0000000-0000-0000-0000-000000000002'::uuid, 'authenticated', 'authenticated', 'secfix_client_a_revoked_owner@test.local'),
  ('c0000000-0000-0000-0000-000000000003'::uuid, 'authenticated', 'authenticated', 'secfix_client_b_owner@test.local'),
  ('c0000000-0000-0000-0000-000000000004'::uuid, 'authenticated', 'authenticated', 'secfix_client_a2_owner@test.local'),
  ('d0000000-0000-0000-0000-000000000001'::uuid, 'authenticated', 'authenticated', 'secfix_firm_c_admin@test.local'),
  ('c0000000-0000-0000-0000-000000000005'::uuid, 'authenticated', 'authenticated', 'secfix_client_c_owner@test.local'),
  ('e0000000-0000-0000-0000-000000000001'::uuid, 'authenticated', 'authenticated', 'secfix_outsider@test.local')
on conflict (id) do nothing;

-- Firms: Firm A (active), Firm B (active), Firm C (soft-deleted)
insert into public.firms (id, name, created_by, deleted_at)
values
  ('11111111-1111-1111-1111-111111111111'::uuid, 'Test CA Firm A', 'a0000000-0000-0000-0000-000000000001'::uuid, null),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'Test CA Firm B', 'b0000000-0000-0000-0000-000000000001'::uuid, null),
  ('33333333-3333-3333-3333-333333333333'::uuid, 'Deleted CA Firm C', 'd0000000-0000-0000-0000-000000000001'::uuid, clock_timestamp())
on conflict (id) do nothing;

-- Firm Members: Active + Removed under Firm A, Active under Firm B, Active membership under Deleted Firm C
insert into public.firm_members (firm_id, user_id, role, deleted_at)
values
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000001'::uuid, 'admin', null),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000002'::uuid, 'staff', null),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000003'::uuid, 'staff', clock_timestamp()),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000004'::uuid, 'admin', clock_timestamp()),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'b0000000-0000-0000-0000-000000000001'::uuid, 'admin', null),
  ('33333333-3333-3333-3333-333333333333'::uuid, 'd0000000-0000-0000-0000-000000000001'::uuid, 'admin', null)
on conflict (firm_id, user_id) do nothing;

-- Clients: Active Client A, Archived Client A2 (Firm A), Active Client B (Firm B), Client C (Deleted Firm C)
insert into public.clients (id, firm_id, legal_name, trade_name, gstin, state_code, scheme, aato_band, deleted_at)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'Client A Retail', 'Client A Store', '27AAAAA1111A1Z1', '27', 'regular', 'below_40l', null),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'Client A2 Archived', 'Client A2 Old', '27AAAAA1112A1Z2', '27', 'regular', 'below_40l', clock_timestamp()),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid, '22222222-2222-2222-2222-222222222222'::uuid, 'Client B Mart', 'Client B Shop', '27BBBBB2222B1Z2', '27', 'regular', 'below_40l', null),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc'::uuid, '33333333-3333-3333-3333-333333333333'::uuid, 'Client C Traders', 'Client C Depot', '27CCCCC3333C1Z3', '27', 'regular', 'below_40l', null)
on conflict (id) do nothing;

-- Client Access: Active Owner A, Revoked Owner A, Owner A2 on archived client, Owner B, Owner C under deleted firm
insert into public.client_access (firm_id, client_id, user_id, role, deleted_at)
values
  ('11111111-1111-1111-1111-111111111111'::uuid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'c0000000-0000-0000-0000-000000000001'::uuid, 'owner', null),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'c0000000-0000-0000-0000-000000000002'::uuid, 'owner', clock_timestamp()),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2'::uuid, 'c0000000-0000-0000-0000-000000000004'::uuid, 'owner', null),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid, 'c0000000-0000-0000-0000-000000000003'::uuid, 'owner', null),
  ('33333333-3333-3333-3333-333333333333'::uuid, 'cccccccc-cccc-cccc-cccc-cccccccccccc'::uuid, 'c0000000-0000-0000-0000-000000000005'::uuid, 'owner', null)
on conflict (client_id, user_id) do nothing;

-- Client Invites: Active Client A, Archived Client A2, Deleted Firm C
insert into public.client_invites (id, firm_id, client_id, token_hash, expires_at, created_by)
values
  (
    '99999999-9999-9999-9999-999999999991'::uuid,
    '11111111-1111-1111-1111-111111111111'::uuid,
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
    encode(digest('secfix_invite_active_client_a', 'sha256'), 'hex'),
    clock_timestamp() + interval '7 days',
    'a0000000-0000-0000-0000-000000000001'::uuid
  ),
  (
    '99999999-9999-9999-9999-999999999992'::uuid,
    '11111111-1111-1111-1111-111111111111'::uuid,
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2'::uuid,
    encode(digest('secfix_invite_archived_client_a2', 'sha256'), 'hex'),
    clock_timestamp() + interval '7 days',
    'a0000000-0000-0000-0000-000000000001'::uuid
  ),
  (
    '99999999-9999-9999-9999-999999999993'::uuid,
    '33333333-3333-3333-3333-333333333333'::uuid,
    'cccccccc-cccc-cccc-cccc-cccccccccccc'::uuid,
    encode(digest('secfix_invite_deleted_firm_c', 'sha256'), 'hex'),
    clock_timestamp() + interval '7 days',
    'd0000000-0000-0000-0000-000000000001'::uuid
  )
on conflict (id) do nothing;

-- Ensure private documents bucket row exists without altering migration limits
insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do nothing;

-- Documents across firms, clients, and uploaders
-- Storage paths use the canonical 3-UUID format `{firmId}/{clientId}/{documentId}`
-- enforced by 20261101000140_security_fixes.sql `documents_storage_delete`.
insert into public.documents (
  id, firm_id, client_id, kind, storage_path, original_name, mime_type, size_bytes, sha256, status, uploaded_by, created_at
)
values
  -- d1000000-...0001: Stale unconfirmed upload for Client A (older than 1 hour)
  (
    'd1000000-0000-0000-0000-000000000001'::uuid,
    '11111111-1111-1111-1111-111111111111'::uuid,
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
    'purchase_bill'::public.doc_kind,
    '11111111-1111-1111-1111-111111111111/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/d1000000-0000-0000-0000-000000000001',
    'stale_staff.pdf',
    'application/pdf',
    1024,
    lpad('secfix_stale_a', 64, '0'),
    'uploaded'::public.doc_status,
    'a0000000-0000-0000-0000-000000000002'::uuid,
    clock_timestamp() - interval '2 hours'
  ),
  -- d1000000-...0002: Client A doc uploaded by Active Client Owner A (for owner soft-delete + storage delete)
  (
    'd1000000-0000-0000-0000-000000000002'::uuid,
    '11111111-1111-1111-1111-111111111111'::uuid,
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
    'purchase_bill'::public.doc_kind,
    '11111111-1111-1111-1111-111111111111/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/d1000000-0000-0000-0000-000000000002',
    'owner_bill.pdf',
    'application/pdf',
    2048,
    lpad('secfix_owner_a', 64, '0'),
    'uploaded'::public.doc_status,
    'c0000000-0000-0000-0000-000000000001'::uuid,
    clock_timestamp()
  ),
  -- d1000000-...0003: Client A doc uploaded by Active Firm A Staff
  (
    'd1000000-0000-0000-0000-000000000003'::uuid,
    '11111111-1111-1111-1111-111111111111'::uuid,
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
    'purchase_bill'::public.doc_kind,
    '11111111-1111-1111-1111-111111111111/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/d1000000-0000-0000-0000-000000000003',
    'staff_bill.pdf',
    'application/pdf',
    2048,
    lpad('secfix_staff_a', 64, '0'),
    'uploaded'::public.doc_status,
    'a0000000-0000-0000-0000-000000000002'::uuid,
    clock_timestamp()
  ),
  -- d1000000-...0005: Client A doc uploaded earlier by now-revoked Client Owner A
  (
    'd1000000-0000-0000-0000-000000000005'::uuid,
    '11111111-1111-1111-1111-111111111111'::uuid,
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
    'purchase_bill'::public.doc_kind,
    '11111111-1111-1111-1111-111111111111/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/d1000000-0000-0000-0000-000000000005',
    'revoked_owner_bill.pdf',
    'application/pdf',
    2048,
    lpad('secfix_revoked_owner_a', 64, '0'),
    'uploaded'::public.doc_status,
    'c0000000-0000-0000-0000-000000000002'::uuid,
    clock_timestamp()
  ),
  -- d2000000-...0001: Stale unconfirmed upload for Firm B / Client B
  (
    'd2000000-0000-0000-0000-000000000001'::uuid,
    '22222222-2222-2222-2222-222222222222'::uuid,
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid,
    'purchase_bill'::public.doc_kind,
    '22222222-2222-2222-2222-222222222222/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/d2000000-0000-0000-0000-000000000001',
    'firm_b_bill.pdf',
    'application/pdf',
    2048,
    lpad('secfix_stale_b', 64, '0'),
    'uploaded'::public.doc_status,
    'b0000000-0000-0000-0000-000000000001'::uuid,
    clock_timestamp() - interval '2 hours'
  ),
  -- d1000000-...0099: Doc belonging to Archived Client A2
  (
    'd1000000-0000-0000-0000-000000000099'::uuid,
    '11111111-1111-1111-1111-111111111111'::uuid,
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2'::uuid,
    'purchase_bill'::public.doc_kind,
    '11111111-1111-1111-1111-111111111111/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2/d1000000-0000-0000-0000-000000000099',
    'archived_client_bill.pdf',
    'application/pdf',
    1024,
    lpad('secfix_archived_a2', 64, '0'),
    'uploaded'::public.doc_status,
    'c0000000-0000-0000-0000-000000000004'::uuid,
    clock_timestamp()
  ),
  -- d3000000-...0001: Doc belonging to Client C under Soft-Deleted Firm C
  (
    'd3000000-0000-0000-0000-000000000001'::uuid,
    '33333333-3333-3333-3333-333333333333'::uuid,
    'cccccccc-cccc-cccc-cccc-cccccccccccc'::uuid,
    'purchase_bill'::public.doc_kind,
    '33333333-3333-3333-3333-333333333333/cccccccc-cccc-cccc-cccc-cccccccccccc/d3000000-0000-0000-0000-000000000001',
    'deleted_firm_bill.pdf',
    'application/pdf',
    1024,
    lpad('secfix_deleted_c', 64, '0'),
    'uploaded'::public.doc_status,
    'd0000000-0000-0000-0000-000000000001'::uuid,
    clock_timestamp()
  )
on conflict (id) do nothing;

-- Matching storage.objects rows with canonical 3-UUID paths and owner UUIDs
insert into storage.objects (id, bucket_id, name, owner)
values
  (
    '50100000-0000-0000-0000-000000000002'::uuid,
    'documents',
    '11111111-1111-1111-1111-111111111111/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/d1000000-0000-0000-0000-000000000002',
    'c0000000-0000-0000-0000-000000000001'::uuid
  ),
  (
    '50100000-0000-0000-0000-000000000003'::uuid,
    'documents',
    '11111111-1111-1111-1111-111111111111/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/d1000000-0000-0000-0000-000000000003',
    'a0000000-0000-0000-0000-000000000002'::uuid
  ),
  (
    '50100000-0000-0000-0000-000000000005'::uuid,
    'documents',
    '11111111-1111-1111-1111-111111111111/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/d1000000-0000-0000-0000-000000000005',
    'c0000000-0000-0000-0000-000000000002'::uuid
  ),
  (
    '50200000-0000-0000-0000-000000000001'::uuid,
    'documents',
    '22222222-2222-2222-2222-222222222222/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/d2000000-0000-0000-0000-000000000001',
    'b0000000-0000-0000-0000-000000000001'::uuid
  )
on conflict (id) do nothing;

-- Sync owner_id text column when present on storage.objects
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'storage'
      and table_name = 'objects'
      and column_name = 'owner_id'
  ) then
    update storage.objects
    set owner_id = owner::text
    where id in (
      '50100000-0000-0000-0000-000000000002'::uuid,
      '50100000-0000-0000-0000-000000000003'::uuid,
      '50100000-0000-0000-0000-000000000005'::uuid,
      '50200000-0000-0000-0000-000000000001'::uuid
    )
      and owner is not null;
  end if;
end $$;

-- ============================================================================
-- 2. Section 1: Removed Staff (firm_members.deleted_at IS NOT NULL) (Tests 1-12)
-- ============================================================================

-- Test 1: Positive control - Active Firm A Staff has is_firm_member = true
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select results_eq(
  'select public.is_firm_member(''11111111-1111-1111-1111-111111111111''::uuid)',
  array[true],
  'Active Firm A staff passes is_firm_member(firm_A)'
);

-- Test 2: Positive control - Active Firm A Admin has is_firm_admin = true
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select results_eq(
  'select public.is_firm_admin(''11111111-1111-1111-1111-111111111111''::uuid)',
  array[true],
  'Active Firm A admin passes is_firm_admin(firm_A)'
);

-- Impersonate Removed Firm A Staff (firm_members.deleted_at IS NOT NULL)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000003", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000003', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 3
select results_eq(
  'select public.is_firm_member(''11111111-1111-1111-1111-111111111111''::uuid)',
  array[false],
  'Removed Firm A staff fails is_firm_member(firm_A)'
);

-- Test 4
select results_eq(
  'select public.has_client_access(''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa''::uuid)',
  array[false],
  'Removed Firm A staff fails has_client_access(client_A)'
);

-- Test 5
select is_empty(
  'select * from public.clients where firm_id = ''11111111-1111-1111-1111-111111111111''::uuid',
  'Removed Firm A staff selects 0 rows from public.clients'
);

-- Test 6
select is_empty(
  'select * from public.documents where firm_id = ''11111111-1111-1111-1111-111111111111''::uuid',
  'Removed Firm A staff selects 0 rows from public.documents'
);

-- Test 7
select is_empty(
  'select * from public.firm_members where firm_id = ''11111111-1111-1111-1111-111111111111''::uuid',
  'Removed Firm A staff selects 0 rows from public.firm_members'
);

-- Test 8
select is_empty(
  'select * from storage.objects where id = ''50100000-0000-0000-0000-000000000003''::uuid',
  'Removed Firm A staff selects 0 rows from Firm A storage.objects'
);

-- Test 9
select throws_ok(
  $$insert into public.documents (
      id, firm_id, client_id, kind, storage_path, original_name, mime_type, size_bytes, sha256, status, uploaded_by
    )
    values (
      'd1000000-0000-0000-0000-000000000901'::uuid,
      '11111111-1111-1111-1111-111111111111'::uuid,
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
      'purchase_bill'::public.doc_kind,
      '11111111-1111-1111-1111-111111111111/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/d1000000-0000-0000-0000-000000000901',
      'denied.pdf',
      'application/pdf',
      1024,
      lpad('secfix_denied_staff', 64, '0'),
      'uploaded'::public.doc_status,
      'a0000000-0000-0000-0000-000000000003'::uuid
    )$$,
  '42501'::character(5),
  null::text,
  'Removed Firm A staff CANNOT insert into public.documents (throws 42501)'
);

-- Test 10
select results_eq(
  'with del as (
     delete from storage.objects where id = ''50100000-0000-0000-0000-000000000003''::uuid returning 1
   ) select count(*)::integer from del',
  array[0],
  'Removed Firm A staff deletes 0 rows from storage.objects'
);

-- Impersonate Removed Firm A Admin (firm_members.deleted_at IS NOT NULL)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000004", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000004', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 11
select results_eq(
  'select public.is_firm_admin(''11111111-1111-1111-1111-111111111111''::uuid)',
  array[false],
  'Removed Firm A admin fails is_firm_admin(firm_A)'
);

-- Test 12
select results_eq(
  'select public.is_firm_member(''11111111-1111-1111-1111-111111111111''::uuid)',
  array[false],
  'Removed Firm A admin fails is_firm_member(firm_A)'
);

-- ============================================================================
-- 3. Section 2: Revoked Client Owner (client_access.deleted_at IS NOT NULL) (Tests 13-22)
-- ============================================================================

-- Positive control: Active Client A Owner
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c0000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 13
select results_eq(
  'select public.has_client_access(''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa''::uuid)',
  array[true],
  'Active Client A owner passes has_client_access(client_A)'
);

-- Test 14
select results_eq(
  'select public.is_client_owner(''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa''::uuid)',
  array[true],
  'Active Client A owner passes is_client_owner(client_A)'
);

-- Impersonate Revoked Client A Owner (client_access.deleted_at IS NOT NULL)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c0000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 15
select results_eq(
  'select public.has_client_access(''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa''::uuid)',
  array[false],
  'Revoked Client A owner fails has_client_access(client_A)'
);

-- Test 16
select results_eq(
  'select public.is_client_owner(''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa''::uuid)',
  array[false],
  'Revoked Client A owner fails is_client_owner(client_A)'
);

-- Test 17
select is_empty(
  'select * from public.clients where id = ''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa''::uuid',
  'Revoked Client A owner selects 0 rows from public.clients'
);

-- Test 18
select is_empty(
  'select * from public.documents where client_id = ''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa''::uuid',
  'Revoked Client A owner selects 0 rows from public.documents'
);

-- Test 19
select is_empty(
  'select * from storage.objects where id = ''50100000-0000-0000-0000-000000000005''::uuid',
  'Revoked Client A owner selects 0 rows from storage.objects (even own prior upload)'
);

-- Test 20
select throws_ok(
  $$insert into public.documents (
      id, firm_id, client_id, kind, storage_path, original_name, mime_type, size_bytes, sha256, status, uploaded_by
    )
    values (
      'd1000000-0000-0000-0000-000000000902'::uuid,
      '11111111-1111-1111-1111-111111111111'::uuid,
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
      'purchase_bill'::public.doc_kind,
      '11111111-1111-1111-1111-111111111111/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/d1000000-0000-0000-0000-000000000902',
      'revoked.pdf',
      'application/pdf',
      1024,
      lpad('secfix_revoked_ins', 64, '0'),
      'uploaded'::public.doc_status,
      'c0000000-0000-0000-0000-000000000002'::uuid
    )$$,
  '42501'::character(5),
  null::text,
  'Revoked Client A owner CANNOT insert into public.documents (throws 42501)'
);

-- Test 21
select results_eq(
  'with upd as (
     update public.documents set deleted_at = clock_timestamp()
     where id = ''d1000000-0000-0000-0000-000000000003''::uuid returning 1
   ) select count(*)::integer from upd',
  array[0],
  'Revoked Client A owner soft-delete updates 0 rows in public.documents'
);

-- Test 22
select results_eq(
  'with del as (
     delete from storage.objects where id = ''50100000-0000-0000-0000-000000000005''::uuid returning 1
   ) select count(*)::integer from del',
  array[0],
  'Revoked Client A owner deletes 0 rows from storage.objects (even own prior upload)'
);

-- ============================================================================
-- 4. Section 3: Soft-Deleted Client & Firm + peek_client_invite (Tests 23-34)
-- ============================================================================

-- Active Firm A Admin querying Archived Client A2
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 23
select results_eq(
  'select public.has_client_access(''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2''::uuid)',
  array[false],
  'has_client_access returns false for soft-deleted client (Firm A Admin)'
);

-- Owner A2 (non-deleted client_access row) on Archived Client A2 (clients.deleted_at IS NOT NULL)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c0000000-0000-0000-0000-000000000004", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000004', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 24
select results_eq(
  'select public.has_client_access(''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2''::uuid)',
  array[false],
  'has_client_access returns false for active owner grant when client is soft-deleted'
);

-- Test 25
select results_eq(
  'select public.is_client_owner(''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2''::uuid)',
  array[false],
  'is_client_owner returns false for active owner grant when client is soft-deleted'
);

-- Test 26
select is_empty(
  'select * from public.documents where client_id = ''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2''::uuid',
  'Active owner grant selects 0 documents when client is soft-deleted'
);

-- Firm C Admin (non-deleted firm_members row) on Soft-Deleted Firm C (firms.deleted_at IS NOT NULL)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "d0000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'd0000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 27
select results_eq(
  'select public.is_firm_member(''33333333-3333-3333-3333-333333333333''::uuid)',
  array[false],
  'is_firm_member returns false when firm is soft-deleted'
);

-- Test 28
select results_eq(
  'select public.is_firm_admin(''33333333-3333-3333-3333-333333333333''::uuid)',
  array[false],
  'is_firm_admin returns false when firm is soft-deleted'
);

-- Test 29
select is_empty(
  'select * from public.documents where firm_id = ''33333333-3333-3333-3333-333333333333''::uuid',
  'Active firm admin selects 0 documents when firm is soft-deleted'
);

-- Client C Owner (non-deleted client & grant, parent firm is soft-deleted)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c0000000-0000-0000-0000-000000000005", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000005', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 30
select results_eq(
  'select public.has_client_access(''cccccccc-cccc-cccc-cccc-cccccccccccc''::uuid)',
  array[false],
  'has_client_access returns false when managing firm is soft-deleted'
);

-- Test 31
select results_eq(
  'select public.is_client_owner(''cccccccc-cccc-cccc-cccc-cccccccccccc''::uuid)',
  array[false],
  'is_client_owner returns false when managing firm is soft-deleted'
);

-- peek_client_invite called by authenticated outsider
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "e0000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'e0000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 32: Positive control - active firm and active client invite returns non-null jsonb
select results_eq(
  'select (public.peek_client_invite(''secfix_invite_active_client_a'') is not null)',
  array[true],
  'peek_client_invite returns non-null jsonb for active client and active firm'
);

-- Test 33: Soft-deleted client invite returns null::jsonb
select is(
  public.peek_client_invite('secfix_invite_archived_client_a2'),
  null::jsonb,
  'peek_client_invite returns null::jsonb for soft-deleted client'
);

-- Test 34: Soft-deleted firm invite returns null::jsonb
select is(
  public.peek_client_invite('secfix_invite_deleted_firm_c'),
  null::jsonb,
  'peek_client_invite returns null::jsonb for soft-deleted firm'
);

-- ============================================================================
-- 5. Section 4: Anon Role Blocked on All 8 Security-Definer RPCs (Tests 35-52)
-- ============================================================================

reset role;
select set_config('request.jwt.claims', null, true);
select set_config('request.jwt.claim.sub', null, true);
select set_config('request.jwt.claim.role', null, true);

-- Privilege catalog assertions (Tests 35-42)
-- Test 35
select results_eq(
  'select has_function_privilege(''anon'', ''public.create_firm_with_admin(text)'', ''execute'')',
  array[false],
  'anon lacks EXECUTE privilege on create_firm_with_admin(text)'
);

-- Test 36
select results_eq(
  'select has_function_privilege(''anon'', ''public.create_client_invite(uuid)'', ''execute'')',
  array[false],
  'anon lacks EXECUTE privilege on create_client_invite(uuid)'
);

-- Test 37
select results_eq(
  'select has_function_privilege(''anon'', ''public.peek_client_invite(text)'', ''execute'')',
  array[false],
  'anon lacks EXECUTE privilege on peek_client_invite(text)'
);

-- Test 38
select results_eq(
  'select has_function_privilege(''anon'', ''public.accept_client_invite(text)'', ''execute'')',
  array[false],
  'anon lacks EXECUTE privilege on accept_client_invite(text)'
);

-- Test 39
select results_eq(
  'select has_function_privilege(''anon'', ''public.check_upload_quota(uuid, integer)'', ''execute'')',
  array[false],
  'anon lacks EXECUTE privilege on check_upload_quota(uuid, integer)'
);

-- Test 40
select results_eq(
  'select has_function_privilege(''anon'', ''public.cleanup_stale_uploads(uuid)'', ''execute'')',
  array[false],
  'anon lacks EXECUTE privilege on cleanup_stale_uploads(uuid)'
);

-- Test 41
select results_eq(
  'select has_function_privilege(''anon'', ''public.confirm_document_upload(uuid)'', ''execute'')',
  array[false],
  'anon lacks EXECUTE privilege on confirm_document_upload(uuid)'
);

-- Test 42
select results_eq(
  'select has_function_privilege(''anon'', ''public.fail_document_upload(uuid, text)'', ''execute'')',
  array[false],
  'anon lacks EXECUTE privilege on fail_document_upload(uuid, text)'
);

-- Direct invocation as anon throws 42501 on all 8 RPCs (Tests 43-50)
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claim.role', 'anon', true);

-- Test 43
select throws_ok(
  $$select public.create_firm_with_admin('Anon Blocked Firm'::text)$$,
  '42501'::character(5),
  null::text,
  'anon call to create_firm_with_admin fails with 42501'
);

-- Test 44
select throws_ok(
  $$select public.create_client_invite('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid)$$,
  '42501'::character(5),
  null::text,
  'anon call to create_client_invite fails with 42501'
);

-- Test 45
select throws_ok(
  $$select public.peek_client_invite('secfix_invite_active_client_a'::text)$$,
  '42501'::character(5),
  null::text,
  'anon call to peek_client_invite fails with 42501'
);

-- Test 46
select throws_ok(
  $$select public.accept_client_invite('secfix_invite_active_client_a'::text)$$,
  '42501'::character(5),
  null::text,
  'anon call to accept_client_invite fails with 42501'
);

-- Test 47
select throws_ok(
  $$select public.check_upload_quota('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 1)$$,
  '42501'::character(5),
  null::text,
  'anon call to check_upload_quota fails with 42501'
);

-- Test 48
select throws_ok(
  $$select public.cleanup_stale_uploads('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid)$$,
  '42501'::character(5),
  null::text,
  'anon call to cleanup_stale_uploads fails with 42501'
);

-- Test 49
select throws_ok(
  $$select public.confirm_document_upload('d1000000-0000-0000-0000-000000000003'::uuid)$$,
  '42501'::character(5),
  null::text,
  'anon call to confirm_document_upload fails with 42501'
);

-- Test 50
select throws_ok(
  $$select public.fail_document_upload('d1000000-0000-0000-0000-000000000003'::uuid, 'anon'::text)$$,
  '42501'::character(5),
  null::text,
  'anon call to fail_document_upload fails with 42501'
);

-- Service-role retains EXECUTE on background / admin-client RPCs (Tests 51-52)
reset role;
select set_config('request.jwt.claims', null, true);
select set_config('request.jwt.claim.sub', null, true);
select set_config('request.jwt.claim.role', null, true);

-- Test 51
select results_eq(
  'select has_function_privilege(''service_role'', ''public.peek_client_invite(text)'', ''execute'')',
  array[true],
  'service_role retains EXECUTE privilege on peek_client_invite(text)'
);

-- Test 52
select results_eq(
  'select has_function_privilege(''service_role'', ''public.cleanup_stale_uploads(uuid)'', ''execute'')',
  array[true],
  'service_role retains EXECUTE privilege on cleanup_stale_uploads(uuid)'
);

-- ============================================================================
-- 6. Section 5: Cross-Tenant Upload Quota & Stale Cleanup Isolation (Tests 53-65)
-- ============================================================================

-- Impersonate Firm B Admin targeting Client A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "b0000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 53
select throws_ok(
  $$select public.check_upload_quota('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 1)$$,
  '42501'::character(5),
  'Access denied',
  'check_upload_quota denies cross-tenant Firm B admin for Client A'
);

-- Test 54
select throws_ok(
  $$select public.cleanup_stale_uploads('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid)$$,
  '42501'::character(5),
  'Access denied',
  'cleanup_stale_uploads denies cross-tenant Firm B admin for Client A'
);

-- Reset to superuser to confirm Client A stale document was NOT touched by Firm B Admin
reset role;
select set_config('request.jwt.claims', null, true);
select set_config('request.jwt.claim.sub', null, true);
select set_config('request.jwt.claim.role', null, true);

-- Test 55
select results_eq(
  'select (deleted_at is null) from public.documents where id = ''d1000000-0000-0000-0000-000000000001''::uuid',
  array[true],
  'Client A stale document remains untouched after denied Firm B cleanup call'
);

-- Impersonate Outsider targeting Client A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "e0000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'e0000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 56
select throws_ok(
  $$select public.check_upload_quota('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 1)$$,
  '42501'::character(5),
  'Access denied',
  'check_upload_quota denies authenticated outsider for Client A'
);

-- Test 57
select throws_ok(
  $$select public.cleanup_stale_uploads('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid)$$,
  '42501'::character(5),
  'Access denied',
  'cleanup_stale_uploads denies authenticated outsider for Client A'
);

-- Impersonate Revoked Client A Owner targeting Client A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c0000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 58
select throws_ok(
  $$select public.check_upload_quota('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 1)$$,
  '42501'::character(5),
  'Access denied',
  'check_upload_quota denies revoked Client A owner'
);

-- Impersonate Removed Firm A Staff targeting Client A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000003", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000003', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 59
select throws_ok(
  $$select public.cleanup_stale_uploads('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid)$$,
  '42501'::character(5),
  'Access denied',
  'cleanup_stale_uploads denies removed Firm A staff'
);

-- Positive control: Active Client A Owner can check quota
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c0000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 60
select results_eq(
  'select public.check_upload_quota(''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa''::uuid, 1)',
  array[true],
  'Active Client A owner can call check_upload_quota(client_A, 1)'
);

-- Positive control & edge guards: Active Firm A Staff
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 61
select results_eq(
  'select public.check_upload_quota(''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa''::uuid, 1)',
  array[true],
  'Active Firm A staff can call check_upload_quota(client_A, 1)'
);

-- Test 62
select results_eq(
  'select public.check_upload_quota(''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa''::uuid, 0)',
  array[false],
  'check_upload_quota rejects non-positive batch size n = 0'
);

-- Test 63
select throws_ok(
  $$select public.cleanup_stale_uploads(null::uuid)$$,
  '42501'::character(5),
  'Access denied',
  'cleanup_stale_uploads denies null client_id sweep by non-admin tenant user'
);

-- Test 64
select results_eq(
  'select public.cleanup_stale_uploads(''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa''::uuid)',
  array[1],
  'Active Firm A staff cleans up 1 stale document for Client A'
);

-- Verify Client A stale doc is soft-deleted while Client B stale doc stays active
reset role;
select set_config('request.jwt.claims', null, true);
select set_config('request.jwt.claim.sub', null, true);
select set_config('request.jwt.claim.role', null, true);

-- Test 65
select results_eq(
  'select (
     (select deleted_at is not null from public.documents where id = ''d1000000-0000-0000-0000-000000000001''::uuid)
     and (select deleted_at is null from public.documents where id = ''d2000000-0000-0000-0000-000000000001''::uuid)
   )',
  array[true],
  'cleanup_stale_uploads cleans Client A stale doc without touching Client B stale doc'
);

-- ============================================================================
-- 7. Section 6: Client Owner Soft-Delete & Storage Object Delete (Tests 66-72)
-- ============================================================================

-- Impersonate Active Client A Owner
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c0000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 66: Client owner CAN soft-delete own client's bill in public.documents
select results_eq(
  'with upd as (
     update public.documents set deleted_at = clock_timestamp()
     where id = ''d1000000-0000-0000-0000-000000000002''::uuid returning 1
   ) select count(*)::integer from upd',
  array[1],
  'Active Client A owner CAN soft-delete own client document in public.documents'
);

-- Test 67: Client owner CANNOT soft-delete another client's bill
select results_eq(
  'with upd as (
     update public.documents set deleted_at = clock_timestamp()
     where id = ''d2000000-0000-0000-0000-000000000001''::uuid returning 1
   ) select count(*)::integer from upd',
  array[0],
  'Active Client A owner CANNOT soft-delete Client B document (0 rows)'
);

-- Test 68: Uploading client owner CAN delete own storage object
select results_eq(
  'with del as (
     delete from storage.objects where id = ''50100000-0000-0000-0000-000000000002''::uuid returning 1
   ) select count(*)::integer from del',
  array[1],
  'Uploading Client A owner CAN delete own storage object in documents bucket'
);

-- Test 69: Client owner CANNOT delete storage object uploaded by Firm A Staff
select results_eq(
  'with del as (
     delete from storage.objects where id = ''50100000-0000-0000-0000-000000000003''::uuid returning 1
   ) select count(*)::integer from del',
  array[0],
  'Client A owner CANNOT delete storage object uploaded by Firm A staff (0 rows)'
);

-- Test 70: Client owner CANNOT delete Firm B storage object
select results_eq(
  'with del as (
     delete from storage.objects where id = ''50200000-0000-0000-0000-000000000001''::uuid returning 1
   ) select count(*)::integer from del',
  array[0],
  'Client A owner CANNOT delete Firm B storage object (0 rows)'
);

-- Impersonate Active Firm A Staff
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 71: Active Firm A Staff CAN delete Firm A storage object
select results_eq(
  'with del as (
     delete from storage.objects where id = ''50100000-0000-0000-0000-000000000003''::uuid returning 1
   ) select count(*)::integer from del',
  array[1],
  'Active Firm A staff CAN delete Firm A storage object in documents bucket'
);

-- Test 72: Active Firm A Staff CANNOT delete Firm B storage object
select results_eq(
  'with del as (
     delete from storage.objects where id = ''50200000-0000-0000-0000-000000000001''::uuid returning 1
   ) select count(*)::integer from del',
  array[0],
  'Active Firm A staff CANNOT delete Firm B storage object (0 rows)'
);

-- ============================================================================
-- 8. Section 7: audit_events Insert Hardening Against Actor Spoofing (Tests 73-79)
-- ============================================================================

-- Impersonate Active Firm A Staff
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 73: Firm A staff spoofing Firm A Admin actor_id fails (42501)
select throws_ok(
  $$insert into public.audit_events (firm_id, client_id, actor_id, action, entity, entity_id)
    values (
      '11111111-1111-1111-1111-111111111111'::uuid,
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
      'a0000000-0000-0000-0000-000000000001'::uuid,
      'INSERT',
      'clients',
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid
    )$$,
  '42501'::character(5),
  null::text,
  'Firm A staff CANNOT insert audit_events with spoofed actor_id (throws 42501)'
);

-- Test 74: Firm A staff inserting null actor_id fails (42501)
select throws_ok(
  $$insert into public.audit_events (firm_id, client_id, actor_id, action, entity, entity_id)
    values (
      '11111111-1111-1111-1111-111111111111'::uuid,
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
      null,
      'INSERT',
      'clients',
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid
    )$$,
  '42501'::character(5),
  null::text,
  'Firm A staff CANNOT insert audit_events with null actor_id (throws 42501)'
);

-- Test 75: Firm A staff inserting with own actor_id = auth.uid() succeeds
select lives_ok(
  $$insert into public.audit_events (firm_id, client_id, actor_id, action, entity, entity_id)
    values (
      '11111111-1111-1111-1111-111111111111'::uuid,
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
      'a0000000-0000-0000-0000-000000000002'::uuid,
      'INSERT',
      'clients',
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid
    )$$,
  'Firm A staff CAN insert audit_events when actor_id = auth.uid()'
);

-- Impersonate Active Firm A Admin
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Test 76: Firm A admin spoofing another user's actor_id fails (42501)
select throws_ok(
  $$insert into public.audit_events (firm_id, client_id, actor_id, action, entity, entity_id)
    values (
      '11111111-1111-1111-1111-111111111111'::uuid,
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
      'a0000000-0000-0000-0000-000000000002'::uuid,
      'INSERT',
      'clients',
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid
    )$$,
  '42501'::character(5),
  null::text,
  'Firm A admin CANNOT insert audit_events with spoofed actor_id (throws 42501)'
);

-- Test 77: Firm A admin inserting null actor_id fails (42501)
select throws_ok(
  $$insert into public.audit_events (firm_id, client_id, actor_id, action, entity, entity_id)
    values (
      '11111111-1111-1111-1111-111111111111'::uuid,
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
      null,
      'INSERT',
      'clients',
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid
    )$$,
  '42501'::character(5),
  null::text,
  'Firm A admin CANNOT insert audit_events with null actor_id (throws 42501)'
);

-- Test 78: Firm A admin inserting with own actor_id = auth.uid() succeeds
select lives_ok(
  $$insert into public.audit_events (firm_id, client_id, actor_id, action, entity, entity_id)
    values (
      '11111111-1111-1111-1111-111111111111'::uuid,
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
      'a0000000-0000-0000-0000-000000000001'::uuid,
      'INSERT',
      'clients',
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid
    )$$,
  'Firm A admin CAN insert audit_events when actor_id = auth.uid()'
);

-- Test 79: Firm A admin inserting into Firm B fails (42501)
select throws_ok(
  $$insert into public.audit_events (firm_id, client_id, actor_id, action, entity, entity_id)
    values (
      '22222222-2222-2222-2222-222222222222'::uuid,
      'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid,
      'a0000000-0000-0000-0000-000000000001'::uuid,
      'INSERT',
      'clients',
      'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid
    )$$,
  '42501'::character(5),
  null::text,
  'Firm A admin CANNOT insert audit_events into Firm B (throws 42501)'
);

-- ============================================================================
-- 9. Section 8: Storage Bucket Limits & MIME Allowlist (Tests 80-82)
-- ============================================================================

reset role;
select set_config('request.jwt.claims', null, true);
select set_config('request.jwt.claim.sub', null, true);
select set_config('request.jwt.claim.role', null, true);

-- Test 80: Bucket remains private
select results_eq(
  'select public from storage.buckets where id = ''documents''',
  array[false],
  'Storage bucket documents remains private (public = false)'
);

-- Test 81: Bucket enforces 10 MB file_size_limit
select results_eq(
  'select file_size_limit::bigint from storage.buckets where id = ''documents''',
  array[10485760::bigint],
  'Storage bucket documents enforces 10485760 byte (10 MB) file_size_limit'
);

-- Test 82: Bucket enforces exact JPEG/PNG/WebP/PDF MIME allowlist
select results_eq(
  'select mime::text from storage.buckets b, unnest(b.allowed_mime_types) as mime where b.id = ''documents'' order by mime::text',
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']::text[],
  'Storage bucket documents restricts allowed_mime_types to PDF, JPEG, PNG, WebP'
);

-- ============================================================================
-- Finish pgTAP Test Suite
-- ============================================================================

select * from finish();

rollback;
