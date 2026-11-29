-- Migration 179: Private 'imports' Storage Bucket & RLS Policies
-- Creates private bucket for raw GSTR-2B / IMS JSON & CSV import artifacts
-- and enforces firm/client tenancy boundaries on storage.objects.

-- ============================================================================
-- 1. Private 'imports' Bucket (5 MB limit, JSON/CSV/TXT MIME types)
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'imports',
  'imports',
  false,
  5242880,
  array['application/json', 'text/csv', 'application/vnd.ms-excel', 'text/plain']::text[]
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ============================================================================
-- 2. Storage Object RLS Policies for 'imports' (firmId/clientId/...)
-- ============================================================================

drop policy if exists "imports_storage_select" on storage.objects;
create policy "imports_storage_select"
  on storage.objects
  for select
  using (
    bucket_id = 'imports'
    and (
      public.is_platform_admin()
      or (
        name ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/'
        and public.is_firm_member((storage.foldername(name))[1]::uuid)
        and exists (
          select 1
          from public.clients c
          where c.id = (storage.foldername(name))[2]::uuid
            and c.firm_id = (storage.foldername(name))[1]::uuid
            and c.deleted_at is null
        )
      )
    )
  );

drop policy if exists "imports_storage_insert" on storage.objects;
create policy "imports_storage_insert"
  on storage.objects
  for insert
  with check (
    bucket_id = 'imports'
    and (
      public.is_platform_admin()
      or (
        name ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/'
        and public.is_firm_member((storage.foldername(name))[1]::uuid)
        and exists (
          select 1
          from public.clients c
          where c.id = (storage.foldername(name))[2]::uuid
            and c.firm_id = (storage.foldername(name))[1]::uuid
            and c.deleted_at is null
        )
      )
    )
  );

drop policy if exists "imports_storage_update" on storage.objects;
create policy "imports_storage_update"
  on storage.objects
  for update
  using (
    bucket_id = 'imports'
    and (
      public.is_platform_admin()
      or (
        name ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/'
        and public.is_firm_member((storage.foldername(name))[1]::uuid)
        and exists (
          select 1
          from public.clients c
          where c.id = (storage.foldername(name))[2]::uuid
            and c.firm_id = (storage.foldername(name))[1]::uuid
            and c.deleted_at is null
        )
      )
    )
  )
  with check (
    bucket_id = 'imports'
    and (
      public.is_platform_admin()
      or (
        name ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/'
        and public.is_firm_member((storage.foldername(name))[1]::uuid)
        and exists (
          select 1
          from public.clients c
          where c.id = (storage.foldername(name))[2]::uuid
            and c.firm_id = (storage.foldername(name))[1]::uuid
            and c.deleted_at is null
        )
      )
    )
  );

drop policy if exists "imports_storage_delete" on storage.objects;
create policy "imports_storage_delete"
  on storage.objects
  for delete
  using (
    bucket_id = 'imports'
    and (
      public.is_platform_admin()
      or (
        name ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/'
        and public.is_firm_admin((storage.foldername(name))[1]::uuid)
        and exists (
          select 1
          from public.clients c
          where c.id = (storage.foldername(name))[2]::uuid
            and c.firm_id = (storage.foldername(name))[1]::uuid
            and c.deleted_at is null
        )
      )
    )
  );
