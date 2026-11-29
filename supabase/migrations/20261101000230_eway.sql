-- Migration 230: E-Way Bill Preparation & Expiry Tracking
-- Tables: public.eway_bills, public.eway_events
-- Enum: public.eway_status
-- RLS: Multi-tenant isolation by firm_id + auth.uid(), intake role strictly blocked.
-- Client owners can view their own client's eway_bills and update Part B / draft fields via portal.

-- =============================================================================
-- 1. Enum: public.eway_status
-- =============================================================================

do $$
begin
  if not exists (select 1 from pg_type where typname = 'eway_status') then
    create type public.eway_status as enum (
      'needs_eway',
      'draft',
      'ready',
      'generated',
      'expired',
      'cancelled'
    );
  end if;
end;
$$;

-- =============================================================================
-- 2. Table: public.eway_bills
-- =============================================================================

create table if not exists public.eway_bills (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  sales_invoice_id uuid references public.sales_invoices(id) on delete set null,
  status public.eway_status not null default 'needs_eway',
  part_a jsonb not null default '{}'::jsonb,
  part_b jsonb not null default '{}'::jsonb,
  distance_km int check (distance_km is null or (distance_km >= 0 and distance_km <= 4000)),
  ewb_number text check (ewb_number is null or length(trim(ewb_number)) = 12),
  generated_at timestamptz,
  valid_until timestamptz,
  extension_count int not null default 0 check (extension_count >= 0),
  version int not null default 1 check (version >= 1),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz,
  constraint fk_eway_bills_client_firm foreign key (client_id, firm_id)
    references public.clients(id, firm_id) on delete cascade
);

comment on table public.eway_bills is 'E-Way Bill preparation records (Part A, Part B, portal bulk JSON export state, human-recorded EWB number and expiry).';
comment on column public.eway_bills.firm_id is 'Denormalised firm_id for multi-tenant RLS isolation.';
comment on column public.eway_bills.sales_invoice_id is 'Optional link to outward sales_invoices record.';
comment on column public.eway_bills.part_a is 'Part A consignment & invoice details (amounts stored in integer paise).';
comment on column public.eway_bills.part_b is 'Part B transport details (mode, vehicleNo, transporterId, transDocNo, transDocDate, vehicleType).';
comment on column public.eway_bills.ewb_number is '12-digit E-Way Bill number recorded manually by human after portal generation.';
comment on column public.eway_bills.version is 'Optimistic concurrency version counter.';

-- Indexes
create index if not exists idx_eway_bills_firm_id on public.eway_bills (firm_id);
create index if not exists idx_eway_bills_client_id on public.eway_bills (client_id);
create index if not exists idx_eway_bills_sales_invoice_id on public.eway_bills (sales_invoice_id);
create index if not exists idx_eway_bills_status on public.eway_bills (status);
create index if not exists idx_eway_bills_valid_until on public.eway_bills (valid_until) where valid_until is not null;
create unique index if not exists uq_eway_bills_active_sales_invoice
  on public.eway_bills (sales_invoice_id)
  where sales_invoice_id is not null and deleted_at is null and status <> 'cancelled';

-- Updated_at trigger
drop trigger if exists set_eway_bills_updated_at on public.eway_bills;
create trigger set_eway_bills_updated_at
  before update on public.eway_bills
  for each row
  execute function public.set_updated_at();

-- =============================================================================
-- 3. Table: public.eway_events (Audit Log)
-- =============================================================================

create table if not exists public.eway_events (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  eway_bill_id uuid not null references public.eway_bills(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  from_status public.eway_status,
  to_status public.eway_status,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default clock_timestamp(),
  constraint fk_eway_events_client_firm foreign key (client_id, firm_id)
    references public.clients(id, firm_id) on delete cascade
);

comment on table public.eway_events is 'Immutable audit log for E-Way Bill preparation, Part A/B updates, exports, EWB number recording, extensions, and cancellations.';

create index if not exists idx_eway_events_eway_bill_id on public.eway_events (eway_bill_id, created_at desc);
create index if not exists idx_eway_events_firm_id on public.eway_events (firm_id);
create index if not exists idx_eway_events_client_id on public.eway_events (client_id);

-- =============================================================================
-- 4. Row Level Security (intake role blocked via is_firm_staff_or_admin)
-- =============================================================================

alter table public.eway_bills enable row level security;

create policy "eway_bills_select"
  on public.eway_bills
  for select
  using (
    public.is_firm_staff_or_admin(firm_id)
    or public.is_client_owner(client_id)
    or public.is_platform_admin()
  );

create policy "eway_bills_insert"
  on public.eway_bills
  for insert
  with check (
    public.is_firm_staff_or_admin(firm_id)
    or public.is_platform_admin()
  );

create policy "eway_bills_update"
  on public.eway_bills
  for update
  using (
    public.is_firm_staff_or_admin(firm_id)
    or public.is_client_owner(client_id)
    or public.is_platform_admin()
  )
  with check (
    public.is_firm_staff_or_admin(firm_id)
    or public.is_client_owner(client_id)
    or public.is_platform_admin()
  );

create policy "eway_bills_delete"
  on public.eway_bills
  for delete
  using (
    public.is_firm_admin(firm_id)
    or public.is_platform_admin()
  );

-- Audit log RLS: staff/admin + client_owner can read; staff/admin + client_owner can insert; no updates/deletes
alter table public.eway_events enable row level security;

create policy "eway_events_select"
  on public.eway_events
  for select
  using (
    public.is_firm_staff_or_admin(firm_id)
    or public.is_client_owner(client_id)
    or public.is_platform_admin()
  );

create policy "eway_events_insert"
  on public.eway_events
  for insert
  with check (
    public.is_firm_staff_or_admin(firm_id)
    or public.is_client_owner(client_id)
    or public.is_platform_admin()
  );
