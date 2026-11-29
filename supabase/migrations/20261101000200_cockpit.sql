-- Migration 200: Cockpit Overview and Time Trials
-- Table: time_trials
-- Function: firm_overview

-- =============================================================================
-- 1. Table: public.time_trials
-- =============================================================================

create table if not exists public.time_trials (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  client_id uuid references public.clients(id) on delete set null,
  batch_label text not null,
  bills_count integer not null check (bills_count > 0),
  manual_minutes numeric(10, 2) not null check (manual_minutes >= 0),
  platform_minutes numeric(10, 2) not null check (platform_minutes >= 0),
  notes text,
  measured_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz
);

comment on table public.time_trials is 'Empirical time-trial benchmark measurements comparing manual vs platform processing minutes.';
comment on column public.time_trials.firm_id is 'Firm conducting or owning the time trial.';
comment on column public.time_trials.client_id is 'Optional client whose bills were measured.';
comment on column public.time_trials.batch_label is 'Descriptive label for the bill batch measured.';
comment on column public.time_trials.bills_count is 'Count of bills in the measured batch (must be > 0).';
comment on column public.time_trials.manual_minutes is 'Measured accountant minutes spent manually processing the batch.';
comment on column public.time_trials.platform_minutes is 'Measured minutes spent processing the batch on GST Saathi platform.';
comment on column public.time_trials.notes is 'Optional qualitative notes or context for the trial.';
comment on column public.time_trials.measured_by is 'User who conducted or recorded the empirical measurement.';

-- Indexes on time_trials
create index if not exists idx_time_trials_firm_id on public.time_trials (firm_id);
create index if not exists idx_time_trials_client_id on public.time_trials (client_id);

-- Updated_at trigger for time_trials
drop trigger if exists set_time_trials_updated_at on public.time_trials;
create trigger set_time_trials_updated_at
  before update on public.time_trials
  for each row
  execute function public.set_updated_at();

-- =============================================================================
-- 2. Row Level Security on public.time_trials
-- =============================================================================

alter table public.time_trials enable row level security;

-- Firm staff can SELECT, INSERT, UPDATE on their own firm's time trials
create policy "time_trials_select"
  on public.time_trials
  for select
  using (
    public.is_firm_member(firm_id)
    or public.is_platform_admin()
  );

create policy "time_trials_insert"
  on public.time_trials
  for insert
  with check (
    public.is_firm_member(firm_id)
    or public.is_platform_admin()
  );

create policy "time_trials_update"
  on public.time_trials
  for update
  using (
    public.is_firm_member(firm_id)
    or public.is_platform_admin()
  )
  with check (
    public.is_firm_member(firm_id)
    or public.is_platform_admin()
  );

-- Firm admin can DELETE (soft or hard)
create policy "time_trials_delete"
  on public.time_trials
  for delete
  using (
    public.is_firm_admin(firm_id)
    or public.is_platform_admin()
  );

-- Note: Client owners DENIED (no policy grants access to client owners)

-- =============================================================================
-- 3. Function / RPC: public.firm_overview
-- =============================================================================

create or replace function public.firm_overview(p_firm_id uuid)
returns table (
  client_id uuid,
  client_name text,
  client_gstin text,
  filing_scheme text,
  documents_waiting bigint,
  bills_needing_review bigint,
  unreconciled_periods bigint,
  open_cases bigint,
  rupees_at_risk numeric,
  next_deadline text,
  last_activity timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- 1. Check authentication
  if auth.uid() is null then
    raise exception 'UNAUTHENTICATED';
  end if;

  -- 2. Validate membership in firm or platform admin
  if not (public.is_firm_member(p_firm_id) or public.is_platform_admin()) then
    raise exception 'FORBIDDEN_NOT_FIRM_MEMBER';
  end if;

  -- 3. Return overview rows for all active clients of the firm
  return query
  select
    c.id as client_id,
    coalesce(nullif(c.trade_name, ''), c.legal_name) as client_name,
    c.gstin as client_gstin,
    c.scheme::text as filing_scheme,
    (
      select count(*)::bigint
      from public.documents d
      where d.client_id = c.id
        and d.deleted_at is null
        and d.status::text in ('uploaded', 'queued', 'extracting')
    ) as documents_waiting,
    (
      select count(*)::bigint
      from public.invoices i
      where i.client_id = c.id
        and i.deleted_at is null
        and i.status::text in ('needs_review', 'flagged')
    ) as bills_needing_review,
    (
      select count(distinct b.period_fp)::bigint
      from public.invoices b
      where b.client_id = c.id
        and b.deleted_at is null
        and not exists (
          select 1
          from public.reconciliation_runs rr
          where rr.client_id = c.id
            and rr.period_fp = b.period_fp
            and rr.deleted_at is null
            and (
              rr.status = 'approved'
              or exists (
                select 1
                from public.reconciliation_results rres
                where rres.run_id = rr.id
                  and rres.user_decision is not null
                  and rres.user_decision <> 'none'
              )
            )
        )
    ) as unreconciled_periods,
    (
      select count(*)::bigint
      from public.cases cs
      where cs.client_id = c.id
        and cs.deleted_at is null
        and cs.state::text in ('open', 'awaiting_supplier')
    ) as open_cases,
    coalesce(
      (
        select sum(cs.total_itc_at_risk)::numeric
        from public.cases cs
        where cs.client_id = c.id
          and cs.deleted_at is null
          and cs.state::text in ('open', 'awaiting_supplier')
      ),
      0::numeric
    ) as rupees_at_risk,
    coalesce(
      (
        select to_char(min(rp.due_date), 'YYYY-MM-DD')
        from public.return_periods rp
        where rp.client_id = c.id
          and rp.deleted_at is null
          and rp.status <> 'filed'
          and rp.due_date >= current_date
      ),
      (
        select to_char(min(rp.due_date), 'YYYY-MM-DD')
        from public.return_periods rp
        where rp.client_id = c.id
          and rp.deleted_at is null
          and rp.status <> 'filed'
      ),
      (
        select to_char(min(a.due_date), 'YYYY-MM-DD')
        from public.alerts a
        where a.client_id = c.id
          and a.deleted_at is null
          and a.status = 'open'
          and a.due_date is not null
      ),
      case
        when c.scheme::text = 'composition' then
          to_char(date_trunc('quarter', current_date) + interval '3 months' + interval '17 days', 'YYYY-MM-DD')
        when c.scheme::text = 'qrmp' then
          case
            when extract(day from current_date) <= 13 then
              to_char(make_date(extract(year from current_date)::int, extract(month from current_date)::int, 13), 'YYYY-MM-DD')
            when extract(day from current_date) <= 22 then
              to_char(make_date(extract(year from current_date)::int, extract(month from current_date)::int, 22), 'YYYY-MM-DD')
            else
              to_char((date_trunc('month', current_date) + interval '1 month' + interval '12 days')::date, 'YYYY-MM-DD')
          end
        else
          case
            when extract(day from current_date) <= 11 then
              to_char(make_date(extract(year from current_date)::int, extract(month from current_date)::int, 11), 'YYYY-MM-DD')
            when extract(day from current_date) <= 20 then
              to_char(make_date(extract(year from current_date)::int, extract(month from current_date)::int, 20), 'YYYY-MM-DD')
            else
              to_char((date_trunc('month', current_date) + interval '1 month' + interval '10 days')::date, 'YYYY-MM-DD')
          end
      end
    ) as next_deadline,
    coalesce(
      (
        select max(act)
        from (
          select d.created_at as act from public.documents d where d.client_id = c.id and d.deleted_at is null
          union all
          select i.created_at from public.invoices i where i.client_id = c.id and i.deleted_at is null
          union all
          select cs.created_at from public.cases cs where cs.client_id = c.id and cs.deleted_at is null
          union all
          select rr.created_at from public.reconciliation_runs rr where rr.client_id = c.id and rr.deleted_at is null
        ) acts
      ),
      c.updated_at
    ) as last_activity
  from public.clients c
  where c.firm_id = p_firm_id
    and c.deleted_at is null
  order by c.legal_name asc;
end;
$$;

revoke all on function public.firm_overview(uuid) from public, anon;
grant execute on function public.firm_overview(uuid) to authenticated;

comment on function public.firm_overview(uuid) is
  'Aggregates multi-tenant cockpit overview metrics across all active clients of a firm.';
