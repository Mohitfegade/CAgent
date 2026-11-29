-- Migration 181: Supplier Cases, Case Items, Append-Only Events & Draft Actions
-- Minimal Case Agent implementation for supplier discrepancy grouping,
-- deterministic multilingual reminder drafts, and human-in-the-loop approvals.

-- =============================================================================
-- 1. Enums
-- =============================================================================

do $$
begin
  if not exists (select 1 from pg_type where typname = 'case_state') then
    create type public.case_state as enum ('open', 'awaiting_supplier', 'resolved', 'abandoned');
  end if;
  if not exists (select 1 from pg_type where typname = 'case_actor_kind') then
    create type public.case_actor_kind as enum ('code', 'human');
  end if;
  if not exists (select 1 from pg_type where typname = 'draft_action_status') then
    create type public.draft_action_status as enum ('draft_requires_approval', 'approved', 'rejected', 'sent_marked');
  end if;
end;
$$;

-- =============================================================================
-- 2. Tables
-- =============================================================================

-- Table 1: public.cases
create table if not exists public.cases (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  period_fp text not null check (length(period_fp) = 6 and period_fp ~ '^(0[1-9]|1[0-2])[0-9]{4}$'),
  state public.case_state not null default 'open',
  total_itc_at_risk numeric(14,2) not null default 0,
  next_action_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  closed_at timestamptz,
  close_note text,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz,
  constraint fk_cases_client_firm foreign key (client_id, firm_id) references public.clients(id, firm_id) on delete cascade
);

comment on table public.cases is 'Supplier dispute/follow-up cases grouping unresolved missing or mismatched invoices per client and period.';

create index if not exists idx_cases_firm_id on public.cases (firm_id);
create index if not exists idx_cases_client_id on public.cases (client_id);
create index if not exists idx_cases_supplier_id on public.cases (supplier_id);
create index if not exists idx_cases_period_fp on public.cases (period_fp);
create index if not exists idx_cases_state on public.cases (state);
create index if not exists idx_cases_next_action_at on public.cases (next_action_at);
create index if not exists idx_cases_firm_state on public.cases (firm_id, state) where deleted_at is null;
create index if not exists idx_cases_client_state on public.cases (client_id, state) where deleted_at is null;

create unique index if not exists uq_cases_client_supplier_period_active
  on public.cases (client_id, supplier_id, period_fp)
  where deleted_at is null;

create trigger trg_cases_set_updated_at
  before update on public.cases
  for each row
  execute function public.set_updated_at();

-- Table 2: public.case_items
create table if not exists public.case_items (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases(id) on delete cascade,
  invoice_id uuid references public.invoices(id) on delete cascade,
  result_id uuid references public.reconciliation_results(id) on delete cascade,
  created_at timestamptz not null default clock_timestamp()
);

comment on table public.case_items is 'Invoices and reconciliation records linked into a supplier case.';

create index if not exists idx_case_items_case_id on public.case_items (case_id);
create index if not exists idx_case_items_invoice_id on public.case_items (invoice_id);
create index if not exists idx_case_items_result_id on public.case_items (result_id);

create unique index if not exists uq_case_items_case_invoice
  on public.case_items (case_id, invoice_id)
  where invoice_id is not null;

create unique index if not exists uq_case_items_case_result
  on public.case_items (case_id, result_id)
  where result_id is not null;

-- Table 3: public.case_events (Append-only)
create table if not exists public.case_events (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases(id) on delete cascade,
  actor_kind public.case_actor_kind not null,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default clock_timestamp()
);

comment on table public.case_events is 'Append-only audit ledger of automated code steps and human decisions for a case.';

create index if not exists idx_case_events_case_id on public.case_events (case_id, created_at asc);
create index if not exists idx_case_events_actor_id on public.case_events (actor_id);
create index if not exists idx_case_events_action on public.case_events (action);

-- Table 4: public.draft_actions
create table if not exists public.draft_actions (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases(id) on delete cascade,
  language public.lang not null default 'en',
  body text not null,
  payload_hash text not null,
  status public.draft_action_status not null default 'draft_requires_approval',
  created_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

comment on table public.draft_actions is 'Multilingual reminder messages requiring human approval before dispatch.';

create index if not exists idx_draft_actions_case_id on public.draft_actions (case_id, created_at desc);
create index if not exists idx_draft_actions_status on public.draft_actions (status);

create trigger trg_draft_actions_set_updated_at
  before update on public.draft_actions
  for each row
  execute function public.set_updated_at();

-- =============================================================================
-- 3. Append-Only Trigger for case_events
-- =============================================================================

create or replace function public.prevent_case_events_modification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'case_events is append-only: updates and deletes are prohibited';
end;
$$;

drop trigger if exists trg_case_events_no_update_delete on public.case_events;
create trigger trg_case_events_no_update_delete
  before update or delete on public.case_events
  for each row
  execute function public.prevent_case_events_modification();

-- =============================================================================
-- 4. Row Level Security (RLS) - Firm Staff Only; Zero Owner / Anon Access
-- =============================================================================

alter table public.cases enable row level security;
alter table public.case_items enable row level security;
alter table public.case_events enable row level security;
alter table public.draft_actions enable row level security;

-- Revoke all table-level write/anon grants
revoke all on public.cases from public, anon;
revoke all on public.case_items from public, anon;
revoke all on public.case_events from public, anon;
revoke all on public.draft_actions from public, anon;

revoke update, delete, truncate on public.case_events from authenticated;

grant select, insert, update, delete on public.cases to authenticated;
grant select, insert, update, delete on public.case_items to authenticated;
grant select, insert on public.case_events to authenticated;
grant select, insert, update, delete on public.draft_actions to authenticated;

-- RLS: cases
create policy "cases_select"
  on public.cases
  for select
  using (
    public.is_firm_member(firm_id)
    or public.is_platform_admin()
  );

create policy "cases_insert"
  on public.cases
  for insert
  with check (
    public.is_firm_member(firm_id)
    or public.is_platform_admin()
  );

create policy "cases_update"
  on public.cases
  for update
  using (
    public.is_firm_member(firm_id)
    or public.is_platform_admin()
  )
  with check (
    public.is_firm_member(firm_id)
    or public.is_platform_admin()
  );

create policy "cases_delete"
  on public.cases
  for delete
  using (
    public.is_firm_admin(firm_id)
    or public.is_platform_admin()
  );

-- RLS: case_items
create policy "case_items_select"
  on public.case_items
  for select
  using (
    exists (
      select 1 from public.cases c
      where c.id = case_items.case_id
        and (public.is_firm_member(c.firm_id) or public.is_platform_admin())
    )
  );

create policy "case_items_insert"
  on public.case_items
  for insert
  with check (
    exists (
      select 1 from public.cases c
      where c.id = case_items.case_id
        and (public.is_firm_member(c.firm_id) or public.is_platform_admin())
    )
  );

create policy "case_items_delete"
  on public.case_items
  for delete
  using (
    exists (
      select 1 from public.cases c
      where c.id = case_items.case_id
        and (public.is_firm_admin(c.firm_id) or public.is_platform_admin())
    )
  );

-- RLS: case_events
create policy "case_events_select"
  on public.case_events
  for select
  using (
    exists (
      select 1 from public.cases c
      where c.id = case_events.case_id
        and (public.is_firm_member(c.firm_id) or public.is_platform_admin())
    )
  );

create policy "case_events_insert"
  on public.case_events
  for insert
  with check (
    exists (
      select 1 from public.cases c
      where c.id = case_events.case_id
        and (public.is_firm_member(c.firm_id) or public.is_platform_admin())
    )
  );

-- RLS: draft_actions
create policy "draft_actions_select"
  on public.draft_actions
  for select
  using (
    exists (
      select 1 from public.cases c
      where c.id = draft_actions.case_id
        and (public.is_firm_member(c.firm_id) or public.is_platform_admin())
    )
  );

create policy "draft_actions_insert"
  on public.draft_actions
  for insert
  with check (
    status = 'draft_requires_approval'::public.draft_action_status
    and approved_by is null
    and approved_at is null
    and exists (
      select 1 from public.cases c
      where c.id = draft_actions.case_id
        and (public.is_firm_member(c.firm_id) or public.is_platform_admin())
    )
  );

create policy "draft_actions_update"
  on public.draft_actions
  for update
  using (
    exists (
      select 1 from public.cases c
      where c.id = draft_actions.case_id
        and (public.is_firm_member(c.firm_id) or public.is_platform_admin())
    )
  )
  with check (
    exists (
      select 1 from public.cases c
      where c.id = draft_actions.case_id
        and (public.is_firm_member(c.firm_id) or public.is_platform_admin())
    )
  );

-- =============================================================================
-- 5. Stored Procedures (RPCs)
-- =============================================================================

-- RPC 1: public.open_cases_from_run(p_run_id uuid)
create or replace function public.open_cases_from_run(p_run_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_run record;
  v_caller_role text;
  v_supplier record;
  v_item record;
  v_case_id uuid;
  v_is_new boolean;
  v_cases_opened integer := 0;
  v_cases_updated integer := 0;
  v_total_items integer := 0;
  v_case_total numeric(14,2);
  v_payload jsonb;
  v_payload_hash text;
begin
  -- 1. Identify authenticated user
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'AUTH_REQUIRED: Authenticated user required to open cases.'
      using errcode = '42501';
  end if;

  -- 2. Fetch and verify reconciliation run
  select id, firm_id, client_id, period_fp, status
  into v_run
  from public.reconciliation_runs
  where id = p_run_id
    and deleted_at is null;

  if not found then
    raise exception 'NOT_FOUND: Reconciliation run % not found.', p_run_id;
  end if;

  -- 3. Verify firm staff authorization
  select fm.role
  into v_caller_role
  from public.firm_members fm
  where fm.firm_id = v_run.firm_id
    and fm.user_id = v_user_id
    and fm.deleted_at is null;

  if v_caller_role is null or v_caller_role not in ('admin', 'staff') then
    if not public.is_platform_admin() then
      raise exception 'ACCESS_DENIED: Only firm staff may open cases.'
        using errcode = '42501';
    end if;
  end if;

  -- 4. Group missing_in_2b and mismatch results by supplier
  -- Distinct suppliers with unresolved invoices
  for v_supplier in
    select distinct inv.supplier_id
    from public.reconciliation_results res
    join public.invoices inv on inv.id = res.invoice_id
    where res.run_id = p_run_id
      and res.deleted_at is null
      and inv.deleted_at is null
      and inv.supplier_id is not null
      and res.status in ('missing_in_2b'::public.recon_status, 'mismatch'::public.recon_status)
  loop
    v_is_new := false;

    -- Compute total ITC at risk for this supplier in this run
    select coalesce(sum(res.itc_at_risk), 0)
    into v_case_total
    from public.reconciliation_results res
    join public.invoices inv on inv.id = res.invoice_id
    where res.run_id = p_run_id
      and res.deleted_at is null
      and inv.deleted_at is null
      and inv.supplier_id = v_supplier.supplier_id
      and res.status in ('missing_in_2b'::public.recon_status, 'mismatch'::public.recon_status);

    -- Find existing active case or create new one
    select id into v_case_id
    from public.cases
    where client_id = v_run.client_id
      and supplier_id = v_supplier.supplier_id
      and period_fp = v_run.period_fp
      and deleted_at is null;

    if v_case_id is null then
      insert into public.cases (
        firm_id,
        client_id,
        supplier_id,
        period_fp,
        state,
        total_itc_at_risk,
        next_action_at,
        created_by
      ) values (
        v_run.firm_id,
        v_run.client_id,
        v_supplier.supplier_id,
        v_run.period_fp,
        'open'::public.case_state,
        v_case_total,
        clock_timestamp(),
        v_user_id
      )
      returning id into v_case_id;

      v_is_new := true;
      v_cases_opened := v_cases_opened + 1;

      -- Log append-only case_event (Code step)
      insert into public.case_events (
        case_id,
        actor_kind,
        actor_id,
        action,
        detail
      ) values (
        v_case_id,
        'code'::public.case_actor_kind,
        v_user_id,
        'case_opened_from_run',
        jsonb_build_object(
          'run_id', p_run_id,
          'period_fp', v_run.period_fp,
          'total_itc_at_risk', v_case_total
        )
      );

      -- Write immutable audit event
      v_payload := jsonb_build_object(
        'case_id', v_case_id,
        'run_id', p_run_id,
        'client_id', v_run.client_id,
        'supplier_id', v_supplier.supplier_id,
        'period_fp', v_run.period_fp,
        'total_itc_at_risk', v_case_total
      );
      v_payload_hash := encode(extensions.digest(v_payload::text, 'sha256'), 'hex');

      insert into public.audit_events (
        firm_id,
        client_id,
        actor_id,
        action,
        entity,
        entity_id,
        payload,
        payload_hash
      ) values (
        v_run.firm_id,
        v_run.client_id,
        v_user_id,
        'case_opened',
        'cases',
        v_case_id,
        v_payload,
        v_payload_hash
      );
    else
      -- Update total ITC at risk if existing active case
      update public.cases
      set total_itc_at_risk = v_case_total,
          updated_at = clock_timestamp()
      where id = v_case_id;

      v_cases_updated := v_cases_updated + 1;
    end if;

    -- Link items idempotently
    for v_item in
      select res.id as result_id, res.invoice_id
      from public.reconciliation_results res
      join public.invoices inv on inv.id = res.invoice_id
      where res.run_id = p_run_id
        and res.deleted_at is null
        and inv.deleted_at is null
        and inv.supplier_id = v_supplier.supplier_id
        and res.status in ('missing_in_2b'::public.recon_status, 'mismatch'::public.recon_status)
    loop
      insert into public.case_items (case_id, invoice_id, result_id)
      values (v_case_id, v_item.invoice_id, v_item.result_id)
      on conflict (case_id, invoice_id) where invoice_id is not null do nothing;

      v_total_items := v_total_items + 1;
    end loop;
  end loop;

  return jsonb_build_object(
    'success', true,
    'run_id', p_run_id,
    'cases_opened', v_cases_opened,
    'cases_updated', v_cases_updated,
    'total_items_linked', v_total_items
  );
end;
$$;

-- RPC 2: public.approve_draft(p_draft_id uuid, p_expected_hash text)
create or replace function public.approve_draft(
  p_draft_id uuid,
  p_expected_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_draft record;
  v_case record;
  v_caller_role text;
  v_recomputed_hash text;
  v_payload jsonb;
  v_payload_hash text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'AUTH_REQUIRED: Authenticated user required to approve draft.'
      using errcode = '42501';
  end if;

  -- 1. Lock draft row
  select id, case_id, language, body, payload_hash, status
  into v_draft
  from public.draft_actions
  where id = p_draft_id
  for update;

  if not found then
    raise exception 'NOT_FOUND: Draft action % not found.', p_draft_id;
  end if;

  if v_draft.status <> 'draft_requires_approval'::public.draft_action_status then
    raise exception 'INVALID_STATUS: Draft is not in draft_requires_approval state (status: %).', v_draft.status;
  end if;

  -- 2. Lock parent case and verify firm membership
  select id, firm_id, client_id, state
  into v_case
  from public.cases
  where id = v_draft.case_id
    and deleted_at is null
  for update;

  if not found then
    raise exception 'NOT_FOUND: Case % not found.', v_draft.case_id;
  end if;

  select fm.role
  into v_caller_role
  from public.firm_members fm
  where fm.firm_id = v_case.firm_id
    and fm.user_id = v_user_id
    and fm.deleted_at is null;

  if v_caller_role is null or v_caller_role not in ('admin', 'staff') then
    if not public.is_platform_admin() then
      raise exception 'ACCESS_DENIED: Only firm staff may approve drafts.'
        using errcode = '42501';
    end if;
  end if;

  -- 3. Verify cryptographic SHA-256 hash server-side
  v_recomputed_hash := encode(
    extensions.digest(
      convert_to(v_draft.case_id::text || ':' || v_draft.language::text || ':' || v_draft.body, 'UTF8'),
      'sha256'
    ),
    'hex'
  );

  if p_expected_hash <> v_draft.payload_hash or v_draft.payload_hash <> v_recomputed_hash then
    raise exception 'HASH_MISMATCH: Provided hash does not match canonical draft payload.'
      using errcode = '40001';
  end if;

  -- 4. Update draft to approved
  update public.draft_actions
  set status = 'approved'::public.draft_action_status,
      approved_by = v_user_id,
      approved_at = clock_timestamp(),
      updated_at = clock_timestamp()
  where id = p_draft_id;

  -- 5. Log append-only case_event (Human action)
  insert into public.case_events (
    case_id,
    actor_kind,
    actor_id,
    action,
    detail
  ) values (
    v_draft.case_id,
    'human'::public.case_actor_kind,
    v_user_id,
    'draft_approved',
    jsonb_build_object(
      'draft_id', p_draft_id,
      'language', v_draft.language,
      'payload_hash', v_draft.payload_hash
    )
  );

  -- 6. Write immutable audit log
  v_payload := jsonb_build_object(
    'draft_id', p_draft_id,
    'case_id', v_draft.case_id,
    'approved_by', v_user_id,
    'payload_hash', v_draft.payload_hash
  );
  v_payload_hash := encode(extensions.digest(v_payload::text, 'sha256'), 'hex');

  insert into public.audit_events (
    firm_id,
    client_id,
    actor_id,
    action,
    entity,
    entity_id,
    payload,
    payload_hash
  ) values (
    v_case.firm_id,
    v_case.client_id,
    v_user_id,
    'draft_approved',
    'draft_actions',
    p_draft_id,
    v_payload,
    v_payload_hash
  );

  return jsonb_build_object(
    'success', true,
    'draft_id', p_draft_id,
    'status', 'approved',
    'approved_at', clock_timestamp()
  );
end;
$$;

-- RPC 3: public.mark_sent(p_draft_id uuid)
create or replace function public.mark_sent(p_draft_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_draft record;
  v_case record;
  v_caller_role text;
  v_next_action timestamptz;
  v_payload jsonb;
  v_payload_hash text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'AUTH_REQUIRED: Authenticated user required to mark draft sent.'
      using errcode = '42501';
  end if;

  -- 1. Lock draft row
  select id, case_id, language, status, payload_hash
  into v_draft
  from public.draft_actions
  where id = p_draft_id
  for update;

  if not found then
    raise exception 'NOT_FOUND: Draft action % not found.', p_draft_id;
  end if;

  if v_draft.status <> 'approved'::public.draft_action_status then
    raise exception 'INVALID_STATUS: Draft must be approved before marking as sent (status: %).', v_draft.status;
  end if;

  -- 2. Lock parent case
  select id, firm_id, client_id, state
  into v_case
  from public.cases
  where id = v_draft.case_id
    and deleted_at is null
  for update;

  if not found then
    raise exception 'NOT_FOUND: Case % not found.', v_draft.case_id;
  end if;

  select fm.role
  into v_caller_role
  from public.firm_members fm
  where fm.firm_id = v_case.firm_id
    and fm.user_id = v_user_id
    and fm.deleted_at is null;

  if v_caller_role is null or v_caller_role not in ('admin', 'staff') then
    if not public.is_platform_admin() then
      raise exception 'ACCESS_DENIED: Only firm staff may mark drafts sent.'
        using errcode = '42501';
    end if;
  end if;

  -- 3. Calculate next_action_at (+3 days from now)
  v_next_action := clock_timestamp() + interval '3 days';

  -- 4. Transition draft status
  update public.draft_actions
  set status = 'sent_marked'::public.draft_action_status,
      updated_at = clock_timestamp()
  where id = p_draft_id;

  -- 5. Transition case state to awaiting_supplier
  update public.cases
  set state = 'awaiting_supplier'::public.case_state,
      next_action_at = v_next_action,
      updated_at = clock_timestamp()
  where id = v_draft.case_id;

  -- 6. Log append-only case_event (Human action)
  insert into public.case_events (
    case_id,
    actor_kind,
    actor_id,
    action,
    detail
  ) values (
    v_draft.case_id,
    'human'::public.case_actor_kind,
    v_user_id,
    'draft_marked_sent',
    jsonb_build_object(
      'draft_id', p_draft_id,
      'language', v_draft.language,
      'next_action_at', v_next_action
    )
  );

  -- 7. Write immutable audit log
  v_payload := jsonb_build_object(
    'draft_id', p_draft_id,
    'case_id', v_draft.case_id,
    'sent_by', v_user_id,
    'next_action_at', v_next_action
  );
  v_payload_hash := encode(extensions.digest(v_payload::text, 'sha256'), 'hex');

  insert into public.audit_events (
    firm_id,
    client_id,
    actor_id,
    action,
    entity,
    entity_id,
    payload,
    payload_hash
  ) values (
    v_case.firm_id,
    v_case.client_id,
    v_user_id,
    'draft_marked_sent',
    'draft_actions',
    p_draft_id,
    v_payload,
    v_payload_hash
  );

  return jsonb_build_object(
    'success', true,
    'draft_id', p_draft_id,
    'case_id', v_draft.case_id,
    'case_state', 'awaiting_supplier',
    'next_action_at', v_next_action
  );
end;
$$;

-- RPC 4: public.close_case(p_case_id uuid, p_note text default null)
create or replace function public.close_case(
  p_case_id uuid,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_case record;
  v_caller_role text;
  v_closed_at timestamptz;
  v_payload jsonb;
  v_payload_hash text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'AUTH_REQUIRED: Authenticated user required to close case.'
      using errcode = '42501';
  end if;

  select id, firm_id, client_id, state
  into v_case
  from public.cases
  where id = p_case_id
    and deleted_at is null
  for update;

  if not found then
    raise exception 'NOT_FOUND: Case % not found.', p_case_id;
  end if;

  if v_case.state in ('resolved'::public.case_state, 'abandoned'::public.case_state) then
    raise exception 'ALREADY_CLOSED: Case is already %.', v_case.state;
  end if;

  select fm.role
  into v_caller_role
  from public.firm_members fm
  where fm.firm_id = v_case.firm_id
    and fm.user_id = v_user_id
    and fm.deleted_at is null;

  if v_caller_role is null or v_caller_role not in ('admin', 'staff') then
    if not public.is_platform_admin() then
      raise exception 'ACCESS_DENIED: Only firm staff may close cases.'
        using errcode = '42501';
    end if;
  end if;

  v_closed_at := clock_timestamp();

  update public.cases
  set state = 'resolved'::public.case_state,
      closed_at = v_closed_at,
      close_note = p_note,
      next_action_at = null,
      updated_at = v_closed_at
  where id = p_case_id;

  -- Log append-only case_event (Human action)
  insert into public.case_events (
    case_id,
    actor_kind,
    actor_id,
    action,
    detail
  ) values (
    p_case_id,
    'human'::public.case_actor_kind,
    v_user_id,
    'case_closed',
    jsonb_build_object(
      'previous_state', v_case.state,
      'new_state', 'resolved',
      'close_note', p_note,
      'closed_at', v_closed_at
    )
  );

  -- Write immutable audit event
  v_payload := jsonb_build_object(
    'case_id', p_case_id,
    'action', 'case_closed',
    'closed_by', v_user_id,
    'close_note', p_note,
    'closed_at', v_closed_at
  );
  v_payload_hash := encode(extensions.digest(v_payload::text, 'sha256'), 'hex');

  insert into public.audit_events (
    firm_id,
    client_id,
    actor_id,
    action,
    entity,
    entity_id,
    payload,
    payload_hash
  ) values (
    v_case.firm_id,
    v_case.client_id,
    v_user_id,
    'case_closed',
    'cases',
    p_case_id,
    v_payload,
    v_payload_hash
  );

  return jsonb_build_object(
    'success', true,
    'case_id', p_case_id,
    'state', 'resolved',
    'closed_at', v_closed_at
  );
end;
$$;

-- Revoke execute on RPCs from public and anon; grant strictly to authenticated
revoke execute on function public.open_cases_from_run(uuid) from public, anon;
grant execute on function public.open_cases_from_run(uuid) to authenticated;

revoke execute on function public.approve_draft(uuid, text) from public, anon;
grant execute on function public.approve_draft(uuid, text) to authenticated;

revoke execute on function public.mark_sent(uuid) from public, anon;
grant execute on function public.mark_sent(uuid) to authenticated;

revoke execute on function public.close_case(uuid, text) from public, anon;
grant execute on function public.close_case(uuid, text) to authenticated;
