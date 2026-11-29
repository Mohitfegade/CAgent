-- Migration 240: GSTR-3B Pre-Filing Check & Payment Plan
-- Tables: public.gstr3b_runs, public.gstr3b_portal_imports, public.gstr3b_diffs
-- Enums: public.gstr3b_run_status, public.gstr3b_diff_category
-- RLS: Multi-tenant isolation by firm_id + auth.uid(); intake role strictly blocked.
-- Client owners can view their own client's tax summary runs and diffs (read-only).

-- =============================================================================
-- 1. Enums
-- =============================================================================

do $$
begin
  if not exists (select 1 from pg_type where typname = 'gstr3b_run_status') then
    create type public.gstr3b_run_status as enum (
      'draft',
      'imported',
      'diff_review',
      'ready_to_file',
      'filed_manually'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'gstr3b_diff_category') then
    create type public.gstr3b_diff_category as enum (
      'missing_in_gstr1',
      'ims_action_differs',
      'period_shift',
      'rounding',
      'rcm_mismatch',
      'unknown'
    );
  end if;
end;
$$;

-- =============================================================================
-- 2. Table: public.gstr3b_runs
-- =============================================================================

create table if not exists public.gstr3b_runs (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  period text not null check (period ~ '^(0[1-9]|1[0-2])20[0-9]{2}$'),
  status public.gstr3b_run_status not null default 'draft',
  computed jsonb not null default '{}'::jsonb,
  input_hashes jsonb not null default '{}'::jsonb,
  version int not null default 1 check (version >= 1),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz,
  constraint fk_gstr3b_runs_client_firm foreign key (client_id, firm_id)
    references public.clients(id, firm_id) on delete cascade
);

comment on table public.gstr3b_runs is 'GSTR-3B pre-filing verification runs: computed liabilities, ITC, set-off plan, PMT-06 amounts, and input hashes.';
comment on column public.gstr3b_runs.period is 'Tax period in MMYYYY format (e.g. 112026).';
comment on column public.gstr3b_runs.computed is 'Deterministic GSTR-3B pre-filing computation payload (all monetary values in integer paise).';
comment on column public.gstr3b_runs.input_hashes is 'SHA-256 hashes of outward sales, inward/IMS inputs, and portal import used for drift detection.';

create index if not exists idx_gstr3b_runs_firm_id on public.gstr3b_runs (firm_id);
create index if not exists idx_gstr3b_runs_client_period on public.gstr3b_runs (client_id, period);
create index if not exists idx_gstr3b_runs_status on public.gstr3b_runs (status);

drop trigger if exists set_gstr3b_runs_updated_at on public.gstr3b_runs;
create trigger set_gstr3b_runs_updated_at
  before update on public.gstr3b_runs
  for each row
  execute function public.set_updated_at();

-- =============================================================================
-- 3. Table: public.gstr3b_portal_imports
-- =============================================================================

create table if not exists public.gstr3b_portal_imports (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  run_id uuid not null references public.gstr3b_runs(id) on delete cascade,
  raw jsonb not null,
  parsed jsonb not null,
  imported_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  constraint fk_gstr3b_portal_imports_client_firm foreign key (client_id, firm_id)
    references public.clients(id, firm_id) on delete cascade
);

comment on table public.gstr3b_portal_imports is 'Auto-populated GSTR-3B portal JSON/summary snapshots downloaded manually by the CA and imported for comparison.';

create index if not exists idx_gstr3b_portal_imports_run_id on public.gstr3b_portal_imports (run_id, created_at desc);
create index if not exists idx_gstr3b_portal_imports_firm_id on public.gstr3b_portal_imports (firm_id);

-- =============================================================================
-- 4. Table: public.gstr3b_diffs
-- =============================================================================

create table if not exists public.gstr3b_diffs (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  run_id uuid not null references public.gstr3b_runs(id) on delete cascade,
  table_ref text not null,
  our_paise bigint not null,
  portal_paise bigint not null,
  category public.gstr3b_diff_category not null default 'unknown',
  explanation_code text not null,
  explanation_detail text,
  resolved boolean not null default false,
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  resolution_note text,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint fk_gstr3b_diffs_client_firm foreign key (client_id, firm_id)
    references public.clients(id, firm_id) on delete cascade
);

comment on table public.gstr3b_diffs is 'Cell-by-cell paise differences between GST Saathi computed values and auto-populated GSTR-3B portal values.';

create index if not exists idx_gstr3b_diffs_run_id on public.gstr3b_diffs (run_id);
create index if not exists idx_gstr3b_diffs_firm_id on public.gstr3b_diffs (firm_id);
create index if not exists idx_gstr3b_diffs_unresolved on public.gstr3b_diffs (run_id, resolved) where resolved = false;

drop trigger if exists set_gstr3b_diffs_updated_at on public.gstr3b_diffs;
create trigger set_gstr3b_diffs_updated_at
  before update on public.gstr3b_diffs
  for each row
  execute function public.set_updated_at();

-- =============================================================================
-- 5. Row Level Security (intake role blocked via is_firm_staff_or_admin)
-- =============================================================================

alter table public.gstr3b_runs enable row level security;

create policy "gstr3b_runs_select"
  on public.gstr3b_runs
  for select
  using (
    public.is_firm_staff_or_admin(firm_id)
    or public.is_client_owner(client_id)
    or public.is_platform_admin()
  );

create policy "gstr3b_runs_insert"
  on public.gstr3b_runs
  for insert
  with check (
    public.is_firm_staff_or_admin(firm_id)
    or public.is_platform_admin()
  );

create policy "gstr3b_runs_update"
  on public.gstr3b_runs
  for update
  using (
    public.is_firm_staff_or_admin(firm_id)
    or public.is_platform_admin()
  )
  with check (
    public.is_firm_staff_or_admin(firm_id)
    or public.is_platform_admin()
  );

create policy "gstr3b_runs_delete"
  on public.gstr3b_runs
  for delete
  using (
    public.is_firm_admin(firm_id)
    or public.is_platform_admin()
  );

alter table public.gstr3b_portal_imports enable row level security;

create policy "gstr3b_portal_imports_select"
  on public.gstr3b_portal_imports
  for select
  using (
    public.is_firm_staff_or_admin(firm_id)
    or public.is_platform_admin()
  );

create policy "gstr3b_portal_imports_insert"
  on public.gstr3b_portal_imports
  for insert
  with check (
    public.is_firm_staff_or_admin(firm_id)
    or public.is_platform_admin()
  );

create policy "gstr3b_portal_imports_delete"
  on public.gstr3b_portal_imports
  for delete
  using (
    public.is_firm_admin(firm_id)
    or public.is_platform_admin()
  );

alter table public.gstr3b_diffs enable row level security;

create policy "gstr3b_diffs_select"
  on public.gstr3b_diffs
  for select
  using (
    public.is_firm_staff_or_admin(firm_id)
    or public.is_client_owner(client_id)
    or public.is_platform_admin()
  );

create policy "gstr3b_diffs_insert"
  on public.gstr3b_diffs
  for insert
  with check (
    public.is_firm_staff_or_admin(firm_id)
    or public.is_platform_admin()
  );

create policy "gstr3b_diffs_update"
  on public.gstr3b_diffs
  for update
  using (
    public.is_firm_staff_or_admin(firm_id)
    or public.is_platform_admin()
  )
  with check (
    public.is_firm_staff_or_admin(firm_id)
    or public.is_platform_admin()
  );

create policy "gstr3b_diffs_delete"
  on public.gstr3b_diffs
  for delete
  using (
    public.is_firm_admin(firm_id)
    or public.is_platform_admin()
  );
