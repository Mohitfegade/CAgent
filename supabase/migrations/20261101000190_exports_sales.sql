-- Migration 190: Exports and Sales Invoice Lines
-- Tables: exports, sales_invoice_lines
-- Enum: export_kind
-- RPC: create_export
-- Audit trigger on exports

-- =============================================================================
-- 1. Enums
-- =============================================================================

do $$
begin
  if not exists (select 1 from pg_type where typname = 'export_kind') then
    create type public.export_kind as enum ('ims_action_sheet', 'recon_summary', 'gstr1_json');
  end if;
end;
$$;

-- =============================================================================
-- 2. Table: public.exports
-- =============================================================================

create table if not exists public.exports (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  period_fp text not null check (length(period_fp) = 6 and period_fp ~ '^(0[1-9]|1[0-2])[0-9]{4}$'),
  kind public.export_kind not null,
  payload_hash text not null check (length(payload_hash) = 64),
  created_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  storage_path text,
  deleted_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint fk_exports_client_firm foreign key (client_id, firm_id) references public.clients(id, firm_id) on delete cascade
);

comment on table public.exports is 'Cryptographically sealed and approved export artifacts for return filing, reconciliation summaries, and IMS actions.';
comment on column public.exports.firm_id is 'Firm managing the export.';
comment on column public.exports.client_id is 'Client for whom the export is generated.';
comment on column public.exports.period_fp is 'GST return period in MMYYYY format.';
comment on column public.exports.kind is 'Type of export artifact: ims_action_sheet, recon_summary, or gstr1_json.';
comment on column public.exports.payload_hash is 'Cryptographic SHA-256 hash of the canonical export payload.';
comment on column public.exports.storage_path is 'Storage bucket path for the rendered export file if stored.';

-- Indexes on exports
create index if not exists idx_exports_firm_id on public.exports (firm_id);
create index if not exists idx_exports_client_id on public.exports (client_id);
create index if not exists idx_exports_period_fp on public.exports (period_fp);
create index if not exists idx_exports_kind on public.exports (kind);
create index if not exists idx_exports_firm_client_period_kind on public.exports (firm_id, client_id, period_fp, kind);

-- Updated_at trigger on exports
drop trigger if exists set_exports_updated_at on public.exports;
create trigger set_exports_updated_at
  before update on public.exports
  for each row
  execute function public.set_updated_at();

-- =============================================================================
-- 3. Table: public.sales_invoice_lines
-- =============================================================================

create table if not exists public.sales_invoice_lines (
  id uuid primary key default gen_random_uuid(),
  sales_invoice_id uuid not null references public.sales_invoices(id) on delete cascade,
  line_no integer not null check (line_no > 0),
  description text,
  hsn text,
  qty numeric(14,3) check (qty is null or qty >= 0),
  unit text default 'NOS',
  taxable_value numeric(14,2) not null default 0,
  tax_rate numeric(5,2) not null default 0 check (tax_rate >= 0),
  cgst numeric(14,2) not null default 0,
  sgst numeric(14,2) not null default 0,
  igst numeric(14,2) not null default 0,
  cess numeric(14,2) not null default 0,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

comment on table public.sales_invoice_lines is 'Line items for outward sales invoices (description, HSN, quantity, unit, taxable value, tax breakdown).';

-- Indexes on sales_invoice_lines
create index if not exists idx_sales_invoice_lines_sales_invoice_id on public.sales_invoice_lines (sales_invoice_id);
create index if not exists idx_sales_invoice_lines_line_no on public.sales_invoice_lines (sales_invoice_id, line_no);
create unique index if not exists uq_sales_invoice_lines_invoice_line on public.sales_invoice_lines (sales_invoice_id, line_no);

-- Updated_at trigger on sales_invoice_lines
drop trigger if exists set_sales_invoice_lines_updated_at on public.sales_invoice_lines;
create trigger set_sales_invoice_lines_updated_at
  before update on public.sales_invoice_lines
  for each row
  execute function public.set_updated_at();

-- =============================================================================
-- 4. Row Level Security on public.exports
-- =============================================================================

alter table public.exports enable row level security;

-- Firm staff only: select, insert, update
create policy "exports_select"
  on public.exports
  for select
  using (
    public.is_firm_member(firm_id)
    or public.is_platform_admin()
  );

create policy "exports_insert"
  on public.exports
  for insert
  with check (
    public.is_firm_member(firm_id)
    or public.is_platform_admin()
  );

create policy "exports_update"
  on public.exports
  for update
  using (
    public.is_firm_member(firm_id)
    or public.is_platform_admin()
  )
  with check (
    public.is_firm_member(firm_id)
    or public.is_platform_admin()
  );

-- Delete restricted to firm admin or platform admin
create policy "exports_delete"
  on public.exports
  for delete
  using (
    public.is_firm_admin(firm_id)
    or public.is_platform_admin()
  );

-- =============================================================================
-- 5. Row Level Security on public.sales_invoice_lines
-- =============================================================================

alter table public.sales_invoice_lines enable row level security;

-- Firm staff only (via join on sales_invoices firm_id)
create policy "sales_invoice_lines_select"
  on public.sales_invoice_lines
  for select
  using (
    exists (
      select 1 from public.sales_invoices si
      where si.id = sales_invoice_lines.sales_invoice_id
        and (public.is_firm_member(si.firm_id) or public.is_platform_admin())
    )
  );

create policy "sales_invoice_lines_insert"
  on public.sales_invoice_lines
  for insert
  with check (
    exists (
      select 1 from public.sales_invoices si
      where si.id = sales_invoice_lines.sales_invoice_id
        and (public.is_firm_member(si.firm_id) or public.is_platform_admin())
    )
  );

create policy "sales_invoice_lines_update"
  on public.sales_invoice_lines
  for update
  using (
    exists (
      select 1 from public.sales_invoices si
      where si.id = sales_invoice_lines.sales_invoice_id
        and (public.is_firm_member(si.firm_id) or public.is_platform_admin())
    )
  )
  with check (
    exists (
      select 1 from public.sales_invoices si
      where si.id = sales_invoice_lines.sales_invoice_id
        and (public.is_firm_member(si.firm_id) or public.is_platform_admin())
    )
  );

create policy "sales_invoice_lines_delete"
  on public.sales_invoice_lines
  for delete
  using (
    exists (
      select 1 from public.sales_invoices si
      where si.id = sales_invoice_lines.sales_invoice_id
        and (public.is_firm_admin(si.firm_id) or public.is_platform_admin())
    )
  );

-- =============================================================================
-- 6. Audit Trigger on public.exports
-- =============================================================================

create or replace function public.audit_exports_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid;
  v_payload jsonb;
  v_payload_hash text;
begin
  v_actor_id := auth.uid();
  v_payload := to_jsonb(NEW);
  v_payload_hash := coalesce(NEW.payload_hash, encode(extensions.digest(v_payload::text, 'sha256'), 'hex'));

  insert into public.audit_events (
    firm_id,
    client_id,
    actor_id,
    action,
    entity,
    entity_id,
    before,
    after,
    payload,
    payload_hash,
    created_at
  ) values (
    NEW.firm_id,
    NEW.client_id,
    v_actor_id,
    TG_OP,
    'export',
    NEW.id,
    case when TG_OP = 'UPDATE' then to_jsonb(OLD) else null end,
    to_jsonb(NEW),
    v_payload,
    v_payload_hash,
    clock_timestamp()
  );

  return NEW;
end;
$$;

drop trigger if exists trg_audit_exports on public.exports;
create trigger trg_audit_exports
  after insert or update on public.exports
  for each row
  execute function public.audit_exports_change();

-- =============================================================================
-- 7. RPC: create_export
-- =============================================================================

create or replace function public.create_export(
  p_client_id uuid,
  p_period_fp text,
  p_kind public.export_kind,
  p_payload_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_firm_id uuid;
  v_export_id uuid;
  v_approved_at timestamptz;
begin
  -- 1. Check authentication
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'UNAUTHENTICATED';
  end if;

  -- 2. Validate parameters
  if p_period_fp is null or length(p_period_fp) != 6 or p_period_fp !~ '^(0[1-9]|1[0-2])[0-9]{4}$' then
    raise exception 'INVALID_PERIOD_FP';
  end if;

  if p_payload_hash is null or length(p_payload_hash) != 64 then
    raise exception 'INVALID_PAYLOAD_HASH';
  end if;

  -- 3. Tenancy check: caller must be an active member of the client's firm or platform admin
  select firm_id into v_firm_id
  from public.clients
  where id = p_client_id
    and deleted_at is null;

  if v_firm_id is null then
    raise exception 'CLIENT_NOT_FOUND';
  end if;

  if not (public.is_firm_member(v_firm_id) or public.is_platform_admin()) then
    raise exception 'FORBIDDEN_NOT_FIRM_MEMBER';
  end if;

  -- 4. Enforce approval gate: requires an approved reconciliation run with at least one human decision
  if not exists (
    select 1
    from public.reconciliation_runs rr
    where rr.client_id = p_client_id
      and rr.period_fp = p_period_fp
      and rr.deleted_at is null
      and exists (
        select 1
        from public.reconciliation_results rres
        where rres.run_id = rr.id
          and rres.user_decision is not null
          and rres.user_decision <> 'none'
      )
  ) then
    raise exception 'NO_APPROVED_RECONCILIATION_RUN';
  end if;

  -- 5. Insert export record
  v_export_id := gen_random_uuid();
  v_approved_at := clock_timestamp();

  insert into public.exports (
    id,
    firm_id,
    client_id,
    period_fp,
    kind,
    payload_hash,
    created_by,
    approved_by,
    approved_at,
    created_at,
    updated_at
  ) values (
    v_export_id,
    v_firm_id,
    p_client_id,
    p_period_fp,
    p_kind,
    p_payload_hash,
    v_user_id,
    v_user_id,
    v_approved_at,
    v_approved_at,
    v_approved_at
  );

  -- 6. Return jsonb confirmation
  return jsonb_build_object(
    'id', v_export_id,
    'export_id', v_export_id,
    'payload_hash', p_payload_hash,
    'approved_by', v_user_id,
    'approved_at', v_approved_at,
    'status', 'approved'
  );
end;
$$;

revoke all on function public.create_export(uuid, text, public.export_kind, text) from public, anon;
grant execute on function public.create_export(uuid, text, public.export_kind, text) to authenticated;

comment on function public.create_export(uuid, text, public.export_kind, text) is
  'Creates and seals an approved export artifact after validating the client reconciliation approval gate.';
