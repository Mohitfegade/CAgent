-- Migration 250: Income-Tax TDS Preparation (Section 393, Income-tax Act, 2025)
-- Tables: tds_deductor_profiles, vendors, tds_nature_map, tds_entries, tds_deposits, tds_audit_log
-- Enums: tds_pan_status, tds_entity_type, tds_entry_status
-- RLS: Multi-tenant isolation by firm_id + auth.uid(); intake role strictly blocked.
-- Client owners can view their own client's vendors, deductor profile, entries, and deposits (read-only).

-- =============================================================================
-- 1. Enums
-- =============================================================================

do $$
begin
  if not exists (select 1 from pg_type where typname = 'tds_pan_status') then
    create type public.tds_pan_status as enum (
      'valid',
      'missing',
      'invalid',
      'inoperative'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'tds_entity_type') then
    create type public.tds_entity_type as enum (
      'individual',
      'huf',
      'company',
      'firm',
      'aop',
      'boi',
      'trust',
      'local_authority',
      'govt',
      'unknown'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'tds_entry_status') then
    create type public.tds_entry_status as enum (
      'not_applicable',
      'below_threshold',
      'to_deduct',
      'deducted',
      'deposited'
    );
  end if;
end;
$$;

-- =============================================================================
-- 2. Table: public.tds_deductor_profiles
-- =============================================================================

create table if not exists public.tds_deductor_profiles (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  tan text check (tan is null or (length(tan) = 10 and tan = upper(tan))),
  entity_type public.tds_entity_type not null default 'unknown',
  prev_fy_turnover_paise bigint check (prev_fy_turnover_paise is null or prev_fy_turnover_paise >= 0),
  tax_audit_applicable boolean,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint uq_tds_deductor_client unique (client_id),
  constraint fk_tds_deductor_client_firm foreign key (client_id, firm_id)
    references public.clients(id, firm_id) on delete cascade
);

comment on table public.tds_deductor_profiles is 'Client deductor profile (entity type, previous FY turnover, tax audit applicability, TAN) for Section 393 TDS applicability.';

drop trigger if exists set_tds_deductor_profiles_updated_at on public.tds_deductor_profiles;
create trigger set_tds_deductor_profiles_updated_at
  before update on public.tds_deductor_profiles
  for each row
  execute function public.set_updated_at();

-- =============================================================================
-- 3. Table: public.vendors
-- =============================================================================

create table if not exists public.vendors (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  name text not null,
  pan text check (pan is null or (length(pan) = 10 and pan = upper(pan))),
  pan_status public.tds_pan_status not null default 'missing',
  entity_type public.tds_entity_type not null default 'unknown',
  lower_deduction_cert jsonb,
  phone text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz,
  constraint fk_vendors_client_firm foreign key (client_id, firm_id)
    references public.clients(id, firm_id) on delete cascade
);

comment on table public.vendors is 'Payee/vendor master for Income-tax TDS tracking, PAN validation, 4th-char entity verification, and Form 121 lower-deduction certificates.';

create index if not exists idx_vendors_firm_id on public.vendors (firm_id);
create index if not exists idx_vendors_client_id on public.vendors (client_id);
create index if not exists idx_vendors_pan on public.vendors (pan) where pan is not null;

drop trigger if exists set_vendors_updated_at on public.vendors;
create trigger set_vendors_updated_at
  before update on public.vendors
  for each row
  execute function public.set_updated_at();

-- =============================================================================
-- 4. Table: public.tds_nature_map
-- =============================================================================

create table if not exists public.tds_nature_map (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  bill_category text not null,
  match_keyword text,
  nature_code text not null,
  payment_code text not null,
  confirmed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint fk_tds_nature_map_client_firm foreign key (client_id, firm_id)
    references public.clients(id, firm_id) on delete cascade
);

comment on table public.tds_nature_map is 'Deterministic mapping from bill/expense categories or keywords to Section 393 nature of payment codes.';

create index if not exists idx_tds_nature_map_client on public.tds_nature_map (client_id, bill_category);

drop trigger if exists set_tds_nature_map_updated_at on public.tds_nature_map;
create trigger set_tds_nature_map_updated_at
  before update on public.tds_nature_map
  for each row
  execute function public.set_updated_at();

-- =============================================================================
-- 5. Table: public.tds_entries
-- =============================================================================

create table if not exists public.tds_entries (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  bill_id uuid references public.invoices(id) on delete set null,
  vendor_id uuid references public.vendors(id) on delete set null,
  fy text not null check (fy ~ '^20[0-9]{2}-[0-9]{2}$'),
  period text not null check (period ~ '^(0[1-9]|1[0-2])20[0-9]{2}$'),
  nature_code text not null,
  payment_code text not null,
  nature_confirmed boolean not null default false,
  gross_paise bigint not null check (gross_paise >= 0),
  gst_paise bigint not null default 0 check (gst_paise >= 0),
  base_paise bigint not null check (base_paise >= 0),
  rate_bps int not null default 0 check (rate_bps >= 0 and rate_bps <= 10000),
  tds_paise bigint not null default 0 check (tds_paise >= 0),
  net_payable_paise bigint not null default 0 check (net_payable_paise >= 0),
  credit_date date not null,
  payment_date date,
  deduct_date date not null,
  due_date date not null,
  status public.tds_entry_status not null default 'to_deduct',
  blocker_codes text[] not null default '{}',
  version int not null default 1 check (version >= 1),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz,
  constraint fk_tds_entries_client_firm foreign key (client_id, firm_id)
    references public.clients(id, firm_id) on delete cascade
);

comment on table public.tds_entries is 'Income-tax TDS deduction workings per vendor bill/payment (amounts in bigint paise, rate in basis points).';

create index if not exists idx_tds_entries_firm_id on public.tds_entries (firm_id);
create index if not exists idx_tds_entries_client_fy on public.tds_entries (client_id, fy, period);
create index if not exists idx_tds_entries_vendor_fy on public.tds_entries (vendor_id, fy);
create index if not exists idx_tds_entries_bill_id on public.tds_entries (bill_id) where bill_id is not null;
create index if not exists idx_tds_entries_status on public.tds_entries (status);

drop trigger if exists set_tds_entries_updated_at on public.tds_entries;
create trigger set_tds_entries_updated_at
  before update on public.tds_entries
  for each row
  execute function public.set_updated_at();

-- =============================================================================
-- 6. Table: public.tds_deposits
-- =============================================================================

create table if not exists public.tds_deposits (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  fy text not null check (fy ~ '^20[0-9]{2}-[0-9]{2}$'),
  period text not null check (period ~ '^(0[1-9]|1[0-2])20[0-9]{2}$'),
  payment_code text not null,
  bsr_code text,
  challan_ref text not null,
  amount_paise bigint not null check (amount_paise >= 0),
  interest_paise bigint not null default 0 check (interest_paise >= 0),
  late_fee_paise bigint not null default 0 check (late_fee_paise >= 0),
  deposited_on date not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz,
  constraint fk_tds_deposits_client_firm foreign key (client_id, firm_id)
    references public.clients(id, firm_id) on delete cascade
);

comment on table public.tds_deposits is 'Human-recorded monthly TDS challan deposits (Challan 281 / BSR / CIN) made manually on the portal.';

create index if not exists idx_tds_deposits_client_period on public.tds_deposits (client_id, period);
create index if not exists idx_tds_deposits_firm_id on public.tds_deposits (firm_id);

drop trigger if exists set_tds_deposits_updated_at on public.tds_deposits;
create trigger set_tds_deposits_updated_at
  before update on public.tds_deposits
  for each row
  execute function public.set_updated_at();

-- =============================================================================
-- 7. Table: public.tds_audit_log
-- =============================================================================

create table if not exists public.tds_audit_log (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  entity_type text not null,
  entity_id uuid not null,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default clock_timestamp(),
  constraint fk_tds_audit_client_firm foreign key (client_id, firm_id)
    references public.clients(id, firm_id) on delete cascade
);

comment on table public.tds_audit_log is 'Immutable audit log for vendor updates, nature confirmations, TDS deductions, and challan deposits.';

create index if not exists idx_tds_audit_client on public.tds_audit_log (client_id, created_at desc);
create index if not exists idx_tds_audit_entity on public.tds_audit_log (entity_id, created_at desc);

-- =============================================================================
-- 8. Row Level Security (intake role strictly blocked)
-- =============================================================================

alter table public.tds_deductor_profiles enable row level security;
create policy "tds_deductor_profiles_select" on public.tds_deductor_profiles for select
  using (public.is_firm_staff_or_admin(firm_id) or public.is_client_owner(client_id) or public.is_platform_admin());
create policy "tds_deductor_profiles_insert" on public.tds_deductor_profiles for insert
  with check (public.is_firm_staff_or_admin(firm_id) or public.is_platform_admin());
create policy "tds_deductor_profiles_update" on public.tds_deductor_profiles for update
  using (public.is_firm_staff_or_admin(firm_id) or public.is_platform_admin())
  with check (public.is_firm_staff_or_admin(firm_id) or public.is_platform_admin());
create policy "tds_deductor_profiles_delete" on public.tds_deductor_profiles for delete
  using (public.is_firm_admin(firm_id) or public.is_platform_admin());

alter table public.vendors enable row level security;
create policy "vendors_select" on public.vendors for select
  using (public.is_firm_staff_or_admin(firm_id) or public.is_client_owner(client_id) or public.is_platform_admin());
create policy "vendors_insert" on public.vendors for insert
  with check (public.is_firm_staff_or_admin(firm_id) or public.is_platform_admin());
create policy "vendors_update" on public.vendors for update
  using (public.is_firm_staff_or_admin(firm_id) or public.is_platform_admin())
  with check (public.is_firm_staff_or_admin(firm_id) or public.is_platform_admin());
create policy "vendors_delete" on public.vendors for delete
  using (public.is_firm_admin(firm_id) or public.is_platform_admin());

alter table public.tds_nature_map enable row level security;
create policy "tds_nature_map_select" on public.tds_nature_map for select
  using (public.is_firm_staff_or_admin(firm_id) or public.is_platform_admin());
create policy "tds_nature_map_insert" on public.tds_nature_map for insert
  with check (public.is_firm_staff_or_admin(firm_id) or public.is_platform_admin());
create policy "tds_nature_map_update" on public.tds_nature_map for update
  using (public.is_firm_staff_or_admin(firm_id) or public.is_platform_admin())
  with check (public.is_firm_staff_or_admin(firm_id) or public.is_platform_admin());
create policy "tds_nature_map_delete" on public.tds_nature_map for delete
  using (public.is_firm_admin(firm_id) or public.is_platform_admin());

alter table public.tds_entries enable row level security;
create policy "tds_entries_select" on public.tds_entries for select
  using (public.is_firm_staff_or_admin(firm_id) or public.is_client_owner(client_id) or public.is_platform_admin());
create policy "tds_entries_insert" on public.tds_entries for insert
  with check (public.is_firm_staff_or_admin(firm_id) or public.is_platform_admin());
create policy "tds_entries_update" on public.tds_entries for update
  using (public.is_firm_staff_or_admin(firm_id) or public.is_platform_admin())
  with check (public.is_firm_staff_or_admin(firm_id) or public.is_platform_admin());
create policy "tds_entries_delete" on public.tds_entries for delete
  using (public.is_firm_admin(firm_id) or public.is_platform_admin());

alter table public.tds_deposits enable row level security;
create policy "tds_deposits_select" on public.tds_deposits for select
  using (public.is_firm_staff_or_admin(firm_id) or public.is_client_owner(client_id) or public.is_platform_admin());
create policy "tds_deposits_insert" on public.tds_deposits for insert
  with check (public.is_firm_staff_or_admin(firm_id) or public.is_platform_admin());
create policy "tds_deposits_update" on public.tds_deposits for update
  using (public.is_firm_staff_or_admin(firm_id) or public.is_platform_admin())
  with check (public.is_firm_staff_or_admin(firm_id) or public.is_platform_admin());
create policy "tds_deposits_delete" on public.tds_deposits for delete
  using (public.is_firm_admin(firm_id) or public.is_platform_admin());

alter table public.tds_audit_log enable row level security;
create policy "tds_audit_log_select" on public.tds_audit_log for select
  using (public.is_firm_staff_or_admin(firm_id) or public.is_platform_admin());
create policy "tds_audit_log_insert" on public.tds_audit_log for insert
  with check (public.is_firm_staff_or_admin(firm_id) or public.is_platform_admin());
