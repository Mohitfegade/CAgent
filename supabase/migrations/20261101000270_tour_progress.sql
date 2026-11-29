-- Migration 270 (follows 260_usage_events): Interactive App Tour Progress
-- Table: public.tour_progress
-- Enum: public.tour_status
-- RLS: User can read and write ONLY their own row (user_id = auth.uid()), scoped to their firm/client membership.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'tour_status') then
    create type public.tour_status as enum (
      'not_started',
      'in_progress',
      'completed',
      'skipped'
    );
  end if;
end;
$$;

create table if not exists public.tour_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  firm_id uuid references public.firms(id) on delete cascade,
  tour_id text not null,
  role text not null check (role in ('admin', 'staff', 'intake', 'owner')),
  status public.tour_status not null default 'not_started',
  last_step_id text,
  registry_version_seen text,
  remind_after timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint uq_tour_progress_user_tour unique (user_id, tour_id)
);

comment on table public.tour_progress is 'Per-user interactive product tour progress, skip/resume state, and last seen registry version for What''s New mini-tours.';

create index if not exists idx_tour_progress_user_id on public.tour_progress (user_id);
create index if not exists idx_tour_progress_firm_id on public.tour_progress (firm_id);

drop trigger if exists set_tour_progress_updated_at on public.tour_progress;
create trigger set_tour_progress_updated_at
  before update on public.tour_progress
  for each row
  execute function public.set_updated_at();

alter table public.tour_progress enable row level security;

create policy "tour_progress_select_own"
  on public.tour_progress
  for select
  using (
    user_id = auth.uid()
    and (
      firm_id is null
      or public.is_firm_member(firm_id)
      or exists (
        select 1 from public.client_access ca
        where ca.user_id = auth.uid()
          and ca.firm_id = tour_progress.firm_id
          and ca.deleted_at is null
      )
    )
  );

create policy "tour_progress_insert_own"
  on public.tour_progress
  for insert
  with check (
    user_id = auth.uid()
    and (
      firm_id is null
      or public.is_firm_member(firm_id)
      or exists (
        select 1 from public.client_access ca
        where ca.user_id = auth.uid()
          and ca.firm_id = tour_progress.firm_id
          and ca.deleted_at is null
      )
    )
  );

create policy "tour_progress_update_own"
  on public.tour_progress
  for update
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and (
      firm_id is null
      or public.is_firm_member(firm_id)
      or exists (
        select 1 from public.client_access ca
        where ca.user_id = auth.uid()
          and ca.firm_id = tour_progress.firm_id
          and ca.deleted_at is null
      )
    )
  );

create policy "tour_progress_delete_own"
  on public.tour_progress
  for delete
  using (user_id = auth.uid());
