-- Migration 140: Security Fixes & RLS Hardening
-- Idempotently hardens helper predicates, RPC execution privileges, quota/cleanup
-- authorization, invite lookup, audit event inserts, document/storage delete policies,
-- and storage bucket limits across migrations 000-120.

-- ============================================================================
-- 1. Helper Predicates: Enforce Soft-Delete Checks (keeping exact 000_base signatures)
-- ============================================================================
-- Note: Parameter names (`firm`, `client`) are preserved from 20261101000000_base.sql
-- so CREATE OR REPLACE FUNCTION remains valid and idempotent (avoids 42P13) and
-- generated TypeScript RPC types in database.types.ts remain unchanged.

-- Checks if the authenticated user is an active member of an active firm
create or replace function public.is_firm_member(firm uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return false;
  end if;

  return exists (
    select 1
    from public.firm_members fm
    join public.firms f on f.id = fm.firm_id
    where fm.firm_id = firm
      and fm.user_id = auth.uid()
      and fm.deleted_at is null
      and f.deleted_at is null
  );
end;
$$;

-- Checks if the authenticated user is an active admin of an active firm
create or replace function public.is_firm_admin(firm uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return false;
  end if;

  return exists (
    select 1
    from public.firm_members fm
    join public.firms f on f.id = fm.firm_id
    where fm.firm_id = firm
      and fm.user_id = auth.uid()
      and fm.role = 'admin'
      and fm.deleted_at is null
      and f.deleted_at is null
  );
end;
$$;

-- Checks if the authenticated user has active access to an active client in an active firm
create or replace function public.has_client_access(client uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return false;
  end if;

  -- Check client_access direct assignment (requiring active grant, client, and firm)
  if exists (
    select 1
    from public.client_access ca
    join public.clients c on c.id = ca.client_id and c.firm_id = ca.firm_id
    join public.firms f on f.id = c.firm_id
    where ca.client_id = client
      and ca.user_id = auth.uid()
      and ca.deleted_at is null
      and c.deleted_at is null
      and f.deleted_at is null
  ) then
    return true;
  end if;

  -- Check active firm membership through the active client's active managing firm
  return exists (
    select 1
    from public.clients c
    join public.firms f on f.id = c.firm_id
    join public.firm_members fm on fm.firm_id = c.firm_id
    where c.id = client
      and fm.user_id = auth.uid()
      and c.deleted_at is null
      and f.deleted_at is null
      and fm.deleted_at is null
  );
end;
$$;

-- Checks if the authenticated user is an active owner of an active client in an active firm
create or replace function public.is_client_owner(client uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return false;
  end if;

  return exists (
    select 1
    from public.client_access ca
    join public.clients c on c.id = ca.client_id and c.firm_id = ca.firm_id
    join public.firms f on f.id = c.firm_id
    where ca.client_id = client
      and ca.user_id = auth.uid()
      and ca.role = 'owner'
      and ca.deleted_at is null
      and c.deleted_at is null
      and f.deleted_at is null
  );
end;
$$;

-- ============================================================================
-- 2. Upload Quota & Stale Upload Cleanup Authorization Hardening
-- ============================================================================

create or replace function public.check_upload_quota(
  client_id_param uuid,
  n integer default 1
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_count bigint;
begin
  -- Verify caller is authenticated and authorized for this client (or platform admin)
  if not (
    auth.uid() is not null
    and (
      public.has_client_access(client_id_param)
      or public.is_platform_admin()
    )
  ) then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  -- Reject non-positive or null batch sizes
  if coalesce(n, 0) <= 0 then
    return false;
  end if;

  -- Verify target client and owning firm exist and are active
  if client_id_param is null or not exists (
    select 1
    from public.clients c
    join public.firms f on f.id = c.firm_id
    where c.id = client_id_param
      and c.deleted_at is null
      and f.deleted_at is null
  ) then
    return false;
  end if;

  select count(*)
  into current_count
  from public.documents
  where client_id = client_id_param
    and created_at >= clock_timestamp() - interval '1 hour'
    and deleted_at is null;

  if (current_count + n::bigint) > 100 then
    return false;
  end if;

  return true;
end;
$$;

comment on function public.check_upload_quota(uuid, integer) is
  'Verifies caller client access and checks whether adding n (> 0) documents in the past hour stays within quota (max 100/hr).';

create or replace function public.cleanup_stale_uploads(client_id_param uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  cleaned_count integer := 0;
begin
  -- Only service_role, platform admins, or authorized client users (with non-null client_id_param) may clean stale uploads.
  -- Reject client_id_param IS NULL unless caller is service_role or platform admin so tenant users cannot sweep all firms.
  if not (
    auth.role() = 'service_role'
    or (
      auth.uid() is not null
      and (
        (client_id_param is not null and public.has_client_access(client_id_param))
        or public.is_platform_admin()
      )
    )
  ) then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  with stale as (
    update public.documents
    set deleted_at = clock_timestamp(),
        updated_at = clock_timestamp()
    where (client_id_param is null or client_id = client_id_param)
      and status = 'uploaded'
      and created_at < clock_timestamp() - interval '1 hour'
      and deleted_at is null
    returning id
  )
  select count(*) into cleaned_count from stale;

  return cleaned_count;
end;
$$;

comment on function public.cleanup_stale_uploads(uuid) is
  'Soft-deletes unconfirmed uploaded documents past 1 hour for a specific authorized client (or all clients when invoked by service_role / platform admin).';

-- ============================================================================
-- 3. Invite Lookup Hardening: peek_client_invite
-- ============================================================================

create or replace function public.peek_client_invite(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text;
  v_result jsonb;
begin
  if p_token is null or p_token = '' then
    return null;
  end if;

  v_hash := encode(extensions.digest(lower(p_token), 'sha256'), 'hex');

  select jsonb_build_object(
    'client_name', coalesce(c.trade_name, c.legal_name),
    'firm_name', f.name,
    'client_id', c.id,
    'firm_id', f.id,
    'expires_at', ci.expires_at
  ) into v_result
  from public.client_invites ci
  join public.clients c on c.id = ci.client_id and c.firm_id = ci.firm_id
  join public.firms f on f.id = ci.firm_id
  where ci.token_hash = v_hash
    and ci.expires_at > clock_timestamp()
    and ci.accepted_at is null
    and ci.deleted_at is null
    and c.deleted_at is null
    and f.deleted_at is null;

  return v_result;
end;
$$;

-- ============================================================================
-- 4. Security-Definer Function Execution Privileges
-- ============================================================================
-- Helper vs RPC privilege distinction:
-- - RLS policies across migrations 020-090 (documents, purchases, extraction,
--   gstr2b, reconciliation, sales_returns, rules, audit_alerts, storage.objects)
--   are declared without `TO authenticated` (defaulting to `TO public`).
-- - Existing pgTAP tests execute `SELECT` as `role anon` expecting 0 rows rather
--   than SQLSTATE 42501 (`permission denied for function ...`). Because PostgreSQL
--   checks EXECUTE on functions inside RLS policy expressions under the invoking
--   role (`anon`), revoking EXECUTE on the five RLS helper predicates
--   (`is_firm_member`, `is_firm_admin`, `has_client_access`, `is_client_owner`,
--   `is_platform_admin`) would break anon SELECT tests with 42501. All five
--   helpers immediately return `false` when `auth.uid() is null` without reading
--   any tables, so keeping them callable by `public` inside RLS is safe.
-- - By contrast, all eight business RPCs and the three security-definer trigger
--   functions must NEVER be directly callable by `public` or `anon`.

-- Business RPCs: revoke from public/anon/authenticated/service_role, then grant strictly
revoke all on function public.create_firm_with_admin(text) from public, anon, authenticated, service_role;
grant execute on function public.create_firm_with_admin(text) to authenticated;

revoke all on function public.create_client_invite(uuid) from public, anon, authenticated, service_role;
grant execute on function public.create_client_invite(uuid) to authenticated;

revoke all on function public.peek_client_invite(text) from public, anon, authenticated, service_role;
grant execute on function public.peek_client_invite(text) to authenticated, service_role;

revoke all on function public.accept_client_invite(text) from public, anon, authenticated, service_role;
grant execute on function public.accept_client_invite(text) to authenticated;

revoke all on function public.check_upload_quota(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.check_upload_quota(uuid, integer) to authenticated;

revoke all on function public.cleanup_stale_uploads(uuid) from public, anon, authenticated, service_role;
grant execute on function public.cleanup_stale_uploads(uuid) to authenticated, service_role;

revoke all on function public.confirm_document_upload(uuid) from public, anon, authenticated, service_role;
grant execute on function public.confirm_document_upload(uuid) to authenticated;

revoke all on function public.fail_document_upload(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.fail_document_upload(uuid, text) to authenticated;

-- Security-definer trigger functions: triggers run without requiring caller EXECUTE privileges
revoke all on function public.prevent_audit_modification() from public, anon;
revoke all on function public.audit_entity_change() from public, anon;
revoke all on function public.check_client_archive_permission() from public, anon;

-- ============================================================================
-- 5. Audit Events INSERT Policy Hardening
-- ============================================================================
-- Prevent actor_id spoofing or null actor_id from authenticated sessions.
-- Security-definer audit triggers (audit_entity_change) bypass RLS cleanly.

drop policy if exists "audit_events_insert" on public.audit_events;
create policy "audit_events_insert"
  on public.audit_events
  for insert
  with check (
    auth.role() = 'service_role'
    or (
      auth.uid() is not null
      and actor_id = auth.uid()
      and (
        public.is_firm_member(firm_id)
        or public.is_platform_admin()
      )
    )
  );

-- ============================================================================
-- 6. Documents & Storage Delete Policy Updates
-- ============================================================================

-- Allow active client owners alongside firm members & platform admins to update/soft-delete documents
drop policy if exists "documents_update" on public.documents;
create policy "documents_update"
  on public.documents
  for update
  using (
    public.is_firm_member(firm_id)
    or public.is_client_owner(client_id)
    or public.is_platform_admin()
  )
  with check (
    public.is_firm_member(firm_id)
    or public.is_client_owner(client_id)
    or public.is_platform_admin()
  );

-- Note: Keep 020_documents.sql `documents_storage_select` and `documents_storage_insert`
-- untouched (2-UUID prefix regex) so existing pgTAP fixtures (`.../doc1/bill1.pdf`,
-- `.../doc_new/new.pdf`, `.../doc_client/upload.pdf`) remain compatible, while enforcing
-- canonical 3-UUID `{firmId}/{clientId}/{documentId}` paths and ownership checks on delete.
drop policy if exists "documents_storage_delete" on storage.objects;
create policy "documents_storage_delete"
  on storage.objects
  for delete
  using (
    bucket_id = 'documents'
    and (
      public.is_platform_admin()
      or (
        name ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        and (
          public.is_firm_member((storage.foldername(name))[1]::uuid)
          or (
            public.is_client_owner((storage.foldername(name))[2]::uuid)
            and exists (
              select 1
              from public.clients c
              where c.id = (storage.foldername(name))[2]::uuid
                and c.firm_id = (storage.foldername(name))[1]::uuid
                and c.deleted_at is null
            )
            and (
              owner = auth.uid()
              or owner_id = auth.uid()::text
              or exists (
                select 1
                from public.documents d
                where d.storage_path = storage.objects.name
                  and d.firm_id = (storage.foldername(name))[1]::uuid
                  and d.client_id = (storage.foldername(name))[2]::uuid
                  and d.uploaded_by = auth.uid()
              )
            )
          )
        )
      )
    )
  );

-- ============================================================================
-- 7. Storage Bucket Upload Limits & MIME Restrictions
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documents',
  'documents',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']::text[]
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
