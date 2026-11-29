-- Migration 220: Benchmark Runs for Engine Validation & Accuracy
-- Table: benchmark_runs
-- Enums: benchmark_kind, benchmark_dataset_kind

-- =============================================================================
-- 1. Enums
-- =============================================================================

do $$
begin
  if not exists (select 1 from pg_type where typname = 'benchmark_kind') then
    create type public.benchmark_kind as enum ('extraction', 'recon', 'rules');
  end if;

  if not exists (select 1 from pg_type where typname = 'benchmark_dataset_kind') then
    create type public.benchmark_dataset_kind as enum ('synthetic', 'real_masked');
  end if;
end;
$$;

-- =============================================================================
-- 2. Table: public.benchmark_runs
-- =============================================================================

create table if not exists public.benchmark_runs (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  kind public.benchmark_kind not null,
  label text not null,
  dataset_kind public.benchmark_dataset_kind not null,
  dataset_description text,
  metrics jsonb not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz
);

comment on table public.benchmark_runs is 'Empirical benchmark runs evaluating extraction, reconciliation, and statutory rule engines.';
comment on column public.benchmark_runs.firm_id is 'Firm owning or executing the benchmark run.';
comment on column public.benchmark_runs.kind is 'Subsystem evaluated: extraction, recon, or rules.';
comment on column public.benchmark_runs.label is 'Human-readable descriptor or test suite tag for the run.';
comment on column public.benchmark_runs.dataset_kind is 'Category of dataset evaluated: synthetic or real_masked.';
comment on column public.benchmark_runs.dataset_description is 'Optional notes or provenance description for the benchmark dataset.';
comment on column public.benchmark_runs.metrics is 'Deterministic measurement payload (latencies, accuracy, error counts, scores).';
comment on column public.benchmark_runs.created_by is 'User who launched or recorded the benchmark run.';

-- Indexes on benchmark_runs
create index if not exists idx_benchmark_runs_firm_id on public.benchmark_runs (firm_id);
create index if not exists idx_benchmark_runs_kind_created on public.benchmark_runs (kind, created_at desc);

-- Updated_at trigger for benchmark_runs
drop trigger if exists set_benchmark_runs_updated_at on public.benchmark_runs;
create trigger set_benchmark_runs_updated_at
  before update on public.benchmark_runs
  for each row
  execute function public.set_updated_at();

-- =============================================================================
-- 3. Row Level Security on public.benchmark_runs
-- =============================================================================

alter table public.benchmark_runs enable row level security;

-- Firm staff can SELECT and INSERT
create policy "benchmark_runs_select"
  on public.benchmark_runs
  for select
  using (
    public.is_firm_member(firm_id)
    or public.is_platform_admin()
  );

create policy "benchmark_runs_insert"
  on public.benchmark_runs
  for insert
  with check (
    public.is_firm_member(firm_id)
    or public.is_platform_admin()
  );

-- Firm admin can DELETE (soft delete via update)
create policy "benchmark_runs_update"
  on public.benchmark_runs
  for update
  using (
    public.is_firm_admin(firm_id)
    or public.is_platform_admin()
  )
  with check (
    public.is_firm_admin(firm_id)
    or public.is_platform_admin()
  );

-- Firm admin can DELETE (hard delete)
create policy "benchmark_runs_delete"
  on public.benchmark_runs
  for delete
  using (
    public.is_firm_admin(firm_id)
    or public.is_platform_admin()
  );
