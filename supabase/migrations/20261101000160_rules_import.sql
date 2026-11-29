-- Migration 160: Data-Driven Rules Extensions and GSTR-2B Import Hardening
-- Adds citation and descriptions to rule tables, extends GSTR-2B records and imports,
-- adds deduplication constraints, and introduces atomic import RPC.

-- =============================================================================
-- 1. Extend rule_params and gst_rate_rules
-- =============================================================================

alter table public.rule_params
  add column if not exists citation text,
  add column if not exists description text;

alter table public.gst_rate_rules
  add column if not exists rule_key text,
  add column if not exists citation text,
  add column if not exists description text;

create index if not exists idx_gst_rate_rules_rule_key
  on public.gst_rate_rules (rule_key);

comment on column public.rule_params.citation is 'Statutory citation reference (e.g. Section 16(2), Rule 37).';
comment on column public.rule_params.description is 'Human-readable explanation of the parameter for CAs and staff.';
comment on column public.gst_rate_rules.rule_key is 'Logical classification key linking rate rule to statutory rules (e.g. stationery_books).';
comment on column public.gst_rate_rules.citation is 'Statutory notification or tariff schedule citation.';

-- =============================================================================
-- 2. Extend gstr2b_imports
-- =============================================================================

alter table public.gstr2b_imports
  add column if not exists file_hash text,
  add column if not exists status text not null default 'completed' check (status in ('pending', 'processing', 'completed', 'failed')),
  add column if not exists error text;

create index if not exists idx_gstr2b_imports_client_file_hash
  on public.gstr2b_imports (client_id, file_hash);

comment on column public.gstr2b_imports.file_hash is 'SHA-256 hash of raw imported file bytes to prevent duplicate ingestion.';
comment on column public.gstr2b_imports.status is 'Lifecycle status of import batch: pending, processing, completed, failed.';

-- =============================================================================
-- 3. Extend gstr2b_records
-- =============================================================================

alter table public.gstr2b_records
  add column if not exists recipient_gstin text check (recipient_gstin is null or (length(recipient_gstin) = 15 and recipient_gstin = upper(recipient_gstin))),
  add column if not exists supplier_filing_date date,
  add column if not exists is_credit_note boolean not null default false,
  add column if not exists source_format text not null default 'json' check (source_format in ('json', 'csv', 'excel'));

-- Add composite unique constraint for deduplication per import batch
alter table public.gstr2b_records
  drop constraint if exists uq_gstr2b_records_dedup;

alter table public.gstr2b_records
  add constraint uq_gstr2b_records_dedup
  unique (import_id, section, supplier_gstin, doc_no_norm);

create index if not exists idx_gstr2b_records_recipient_gstin
  on public.gstr2b_records (recipient_gstin);

comment on column public.gstr2b_records.recipient_gstin is 'Customer/Buyer GSTIN reported on portal return (cetin).';
comment on column public.gstr2b_records.supplier_filing_date is 'Date supplier submitted their GSTR-1/IFF return (supfildt).';
comment on column public.gstr2b_records.is_credit_note is 'True if record is a credit note reversing or reducing outward tax.';
comment on column public.gstr2b_records.source_format is 'Ingestion file origin: json, csv, or excel.';

-- =============================================================================
-- 4. Atomic GSTR-2B Import RPC
-- =============================================================================

create or replace function public.import_gstr2b_batch(
  p_client_id uuid,
  p_return_period_fp text,
  p_file_hash text,
  p_generated_on timestamptz,
  p_records jsonb,
  p_document_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_firm_id uuid;
  v_import_id uuid;
  v_is_recompute boolean := false;
  v_existing_id uuid;
  v_record_count integer := 0;
  v_rec jsonb;
begin
  -- 1. Assert client exists and obtain firm_id
  select c.firm_id into v_firm_id
  from public.clients c
  where c.id = p_client_id and c.deleted_at is null;

  if v_firm_id is null then
    raise exception 'CLIENT_NOT_FOUND' using errcode = 'P0002';
  end if;

  -- 2. Enforce Firm Staff RBAC
  if not public.is_firm_member(v_firm_id) and not public.is_platform_admin() then
    raise exception 'ACCESS_DENIED_NOT_FIRM_MEMBER' using errcode = '42501';
  end if;

  -- 3. Check for exact duplicate file hash in client's history
  if p_file_hash is not null then
    select i.id into v_existing_id
    from public.gstr2b_imports i
    where i.client_id = p_client_id
      and i.file_hash = p_file_hash
      and i.deleted_at is null
      and i.status = 'completed'
    limit 1;

    if v_existing_id is not null then
      raise exception 'DUPLICATE_FILE_HASH' using errcode = '23505';
    end if;
  end if;

  -- 4. Check if an import already exists for this return period (recompute detection)
  select i.id into v_existing_id
  from public.gstr2b_imports i
  where i.client_id = p_client_id
    and i.return_period_fp = p_return_period_fp
    and i.deleted_at is null
  limit 1;

  if v_existing_id is not null then
    v_is_recompute := true;
  end if;

  -- 5. Calculate record count from JSON array
  if jsonb_typeof(p_records) = 'array' then
    v_record_count := jsonb_array_length(p_records);
  else
    v_record_count := 0;
  end if;

  -- 6. Insert import record
  insert into public.gstr2b_imports (
    firm_id,
    client_id,
    document_id,
    return_period_fp,
    generated_on,
    is_recompute,
    imported_by,
    record_count,
    file_hash,
    status
  ) values (
    v_firm_id,
    p_client_id,
    p_document_id,
    p_return_period_fp,
    p_generated_on,
    v_is_recompute,
    auth.uid(),
    v_record_count,
    p_file_hash,
    'completed'
  )
  returning id into v_import_id;

  -- 7. Insert individual records
  if v_record_count > 0 then
    for v_rec in select * from jsonb_array_elements(p_records)
    loop
      insert into public.gstr2b_records (
        import_id,
        section,
        supplier_gstin,
        supplier_name,
        doc_no,
        doc_no_norm,
        doc_date,
        doc_type,
        taxable_value,
        cgst,
        sgst,
        igst,
        cess,
        itc_available,
        itc_reason,
        ims_action,
        recipient_gstin,
        supplier_filing_date,
        is_credit_note,
        source_format
      ) values (
        v_import_id,
        coalesce((v_rec->>'section')::public.gstr2b_section, 'b2b'::public.gstr2b_section),
        upper(v_rec->>'supplier_gstin'),
        v_rec->>'supplier_name',
        v_rec->>'doc_no',
        upper(v_rec->>'doc_no_norm'),
        (v_rec->>'doc_date')::date,
        coalesce(v_rec->>'doc_type', 'INV'),
        coalesce((v_rec->>'taxable_value')::numeric, 0),
        coalesce((v_rec->>'cgst')::numeric, 0),
        coalesce((v_rec->>'sgst')::numeric, 0),
        coalesce((v_rec->>'igst')::numeric, 0),
        coalesce((v_rec->>'cess')::numeric, 0),
        coalesce((v_rec->>'itc_available')::boolean, true),
        v_rec->>'itc_reason',
        coalesce((v_rec->>'ims_action')::public.ims_action, 'none'::public.ims_action),
        nullif(upper(v_rec->>'recipient_gstin'), ''),
        (v_rec->>'supplier_filing_date')::date,
        coalesce((v_rec->>'is_credit_note')::boolean, false),
        coalesce(v_rec->>'source_format', 'json')
      )
      on conflict (import_id, section, supplier_gstin, doc_no_norm)
      do update set
        taxable_value = excluded.taxable_value,
        cgst = excluded.cgst,
        sgst = excluded.sgst,
        igst = excluded.igst,
        cess = excluded.cess,
        updated_at = clock_timestamp();
    end loop;
  end if;

  -- 8. Return structured outcome
  return jsonb_build_object(
    'import_id', v_import_id,
    'record_count', v_record_count,
    'is_recompute', v_is_recompute,
    'return_period_fp', p_return_period_fp,
    'file_hash', p_file_hash
  );
end;
$$;

revoke all on function public.import_gstr2b_batch(uuid, text, text, timestamptz, jsonb, uuid) from public, anon;
grant execute on function public.import_gstr2b_batch(uuid, text, text, timestamptz, jsonb, uuid) to authenticated, service_role;

comment on function public.import_gstr2b_batch is 'Atomically imports GSTR-2B batch and records with deduplication and recompute tracking.';
