-- Migration 260: Privacy-safe Feature Usage Events (Discoverability Telemetry)
-- Tracks aggregate feature opens/actions per firm without storing PII or document payloads.

create table if not exists public.usage_events (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  feature_id text not null,
  event text not null check (event in ('view', 'action', 'help_open', 'search_select')),
  created_at timestamptz not null default clock_timestamp()
);

comment on table public.usage_events is 'Privacy-safe feature discoverability telemetry (firm_id, user_id, feature_id, event) used by firm admins to spot unused screens.';

create index if not exists idx_usage_events_firm_feature on public.usage_events (firm_id, feature_id, created_at desc);
create index if not exists idx_usage_events_user on public.usage_events (user_id, created_at desc);

alter table public.usage_events enable row level security;

create policy "usage_events_select"
  on public.usage_events
  for select
  using (
    public.is_firm_admin(firm_id)
    or public.is_platform_admin()
  );

create policy "usage_events_insert"
  on public.usage_events
  for insert
  with check (
    (
      public.is_firm_member(firm_id)
      or public.is_platform_admin()
    )
    and (user_id is null or user_id = auth.uid())
  );
