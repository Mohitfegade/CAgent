-- Migration 175: Reconciliation Schema & RPC Fixes (Fix Pack A)
-- Idempotent fixes for:
-- 1. invoices.is_credit_note column alignment with credit note handling
-- 2. reconciliation_results.match_pass nullability for unmatched items (missing_in_2b / missing_in_books)
-- 3. public.run_reconciliation: preserve NULL match_pass, uuid audit entity_id, extensions.digest
-- 4. public.set_user_decision: uuid audit entity_id, extensions.digest

-- =============================================================================
-- 1. Schema Fixes: public.invoices & public.reconciliation_results
-- =============================================================================
alter table public.invoices
  add column if not exists is_credit_note boolean not null default false;

alter table public.reconciliation_results
  alter column match_pass drop not null,
  alter column match_pass drop default;

-- =============================================================================
-- 2. Stored Procedure: public.run_reconciliation (6-arg signature)
-- =============================================================================
create or replace function public.run_reconciliation(
  p_client_id uuid,
  p_period_fp text,
  p_import_id uuid default null,
  p_results jsonb default '[]'::jsonb,
  p_counts jsonb default '{}'::jsonb,
  p_total_itc_at_risk numeric default 0
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client_firm_id uuid;
  v_run_id uuid;
  v_rec jsonb;
  v_inserted_count integer := 0;
  v_user_id uuid;
  v_caller_role text;
begin
  -- 1. Identify authenticated user
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'AUTH_REQUIRED: Authenticated user required to run reconciliation.';
  end if;

  -- 2. Verify client tenancy and resolve firm
  select c.firm_id
  into v_client_firm_id
  from public.clients c
  where c.id = p_client_id
    and c.deleted_at is null;

  if v_client_firm_id is null then
    raise exception 'CLIENT_NOT_FOUND: Client % does not exist or has been deleted.', p_client_id;
  end if;

  -- 3. Verify firm staff authorization
  select fm.role
  into v_caller_role
  from public.firm_members fm
  where fm.firm_id = v_client_firm_id
    and fm.user_id = v_user_id
    and fm.deleted_at is null;

  if v_caller_role is null or v_caller_role not in ('admin', 'staff') then
    raise exception 'ACCESS_DENIED: Only firm staff or admins may run reconciliation.';
  end if;

  -- 4. Archive / mark previous active runs for this period as superseded
  update public.reconciliation_runs
  set status = 'superseded',
      updated_at = clock_timestamp()
  where client_id = p_client_id
    and period_fp = p_period_fp
    and status in ('completed', 'started')
    and deleted_at is null;

  -- 5. Create new reconciliation_runs record
  insert into public.reconciliation_runs (
    firm_id,
    client_id,
    period_fp,
    import_id,
    status,
    started_at,
    finished_at,
    counts,
    total_itc_at_risk,
    summary
  ) values (
    v_client_firm_id,
    p_client_id,
    p_period_fp,
    p_import_id,
    'completed',
    clock_timestamp(),
    clock_timestamp(),
    coalesce(p_counts, '{}'::jsonb),
    coalesce(p_total_itc_at_risk, 0),
    jsonb_build_object(
      'total_records', jsonb_array_length(coalesce(p_results, '[]'::jsonb)),
      'counts', p_counts,
      'total_itc_at_risk', p_total_itc_at_risk
    )
  )
  returning id into v_run_id;

  -- 6. Insert itemized results atomically (preserving NULL match_pass for unmatched rows)
  if p_results is not null and jsonb_typeof(p_results) = 'array' then
    for v_rec in select * from jsonb_array_elements(p_results)
    loop
      insert into public.reconciliation_results (
        run_id,
        invoice_id,
        gstr2b_record_id,
        status,
        match_pass,
        diff_taxable,
        diff_tax,
        itc_at_risk,
        ims_suggestion,
        suggestion_reason,
        rule_id,
        pending_deadline,
        diffs,
        user_decision
      ) values (
        v_run_id,
        nullif(v_rec->>'invoice_id', '')::uuid,
        nullif(v_rec->>'gstr2b_record_id', '')::uuid,
        (v_rec->>'status')::public.recon_status,
        nullif(v_rec->>'match_pass', '')::smallint,
        coalesce((v_rec->>'diff_taxable')::numeric, 0),
        coalesce((v_rec->>'diff_tax')::numeric, 0),
        coalesce((v_rec->>'itc_at_risk')::numeric, 0),
        coalesce((v_rec->>'ims_suggestion')::public.ims_suggestion, 'none'::public.ims_suggestion),
        v_rec->>'suggestion_reason',
        nullif(v_rec->>'rule_id', '')::uuid,
        nullif(v_rec->>'pending_deadline', '')::date,
        coalesce(v_rec->'diffs', '{}'::jsonb),
        coalesce((v_rec->>'user_decision')::public.user_decision, 'none'::public.user_decision)
      );
      v_inserted_count := v_inserted_count + 1;
    end loop;
  end if;

  -- 7. Record immutable audit event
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
    v_client_firm_id,
    p_client_id,
    v_user_id,
    'reconciliation_run_executed',
    'reconciliation_runs',
    v_run_id,
    jsonb_build_object(
      'run_id', v_run_id,
      'client_id', p_client_id,
      'period_fp', p_period_fp,
      'import_id', p_import_id,
      'inserted_count', v_inserted_count,
      'total_itc_at_risk', p_total_itc_at_risk,
      'counts', p_counts
    ),
    encode(
      extensions.digest(
        jsonb_build_object('run_id', v_run_id, 'client_id', p_client_id, 'period_fp', p_period_fp)::text,
        'sha256'
      ),
      'hex'
    )
  );

  return jsonb_build_object(
    'success', true,
    'run_id', v_run_id,
    'inserted_count', v_inserted_count,
    'total_itc_at_risk', p_total_itc_at_risk,
    'period_fp', p_period_fp
  );
end;
$$;

revoke execute on function public.run_reconciliation(uuid, text, uuid, jsonb, jsonb, numeric) from public, anon;
grant execute on function public.run_reconciliation(uuid, text, uuid, jsonb, jsonb, numeric) to authenticated;

-- =============================================================================
-- 3. Stored Procedure: public.set_user_decision
-- =============================================================================
create or replace function public.set_user_decision(
  p_result_id uuid,
  p_decision public.user_decision,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_firm_id uuid;
  v_client_id uuid;
  v_run_id uuid;
  v_caller_role text;
  v_old_decision public.user_decision;
  v_payload jsonb;
  v_payload_hash text;
begin
  -- 1. Identify authenticated user
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'AUTH_REQUIRED: Authenticated user required to set decision.';
  end if;

  -- 2. Locate reconciliation result and join run for tenancy validation
  select
    rr.id,
    rr.firm_id,
    rr.client_id,
    res.user_decision
  into
    v_run_id,
    v_firm_id,
    v_client_id,
    v_old_decision
  from public.reconciliation_results res
  join public.reconciliation_runs rr on rr.id = res.run_id
  where res.id = p_result_id
    and res.deleted_at is null
    and rr.deleted_at is null;

  if v_run_id is null then
    raise exception 'NOT_FOUND: Reconciliation result % not found.', p_result_id;
  end if;

  -- 3. Verify firm staff authorization (owners are read-only)
  select fm.role
  into v_caller_role
  from public.firm_members fm
  where fm.firm_id = v_firm_id
    and fm.user_id = v_user_id
    and fm.deleted_at is null;

  if v_caller_role is null or v_caller_role not in ('admin', 'staff') then
    raise exception 'ACCESS_DENIED: Only firm staff or admins may set reconciliation decisions.';
  end if;

  -- 4. Update result row
  update public.reconciliation_results
  set user_decision = p_decision,
      user_notes = coalesce(p_notes, user_notes),
      decided_by = v_user_id,
      decided_at = clock_timestamp(),
      updated_at = clock_timestamp()
  where id = p_result_id;

  -- 5. Construct canonical audit payload and hash
  v_payload := jsonb_build_object(
    'result_id', p_result_id,
    'run_id', v_run_id,
    'previous_decision', v_old_decision,
    'new_decision', p_decision,
    'notes', p_notes,
    'decided_by', v_user_id,
    'decided_at', clock_timestamp()
  );

  v_payload_hash := encode(extensions.digest(v_payload::text, 'sha256'), 'hex');

  -- 6. Insert audit event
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
    v_firm_id,
    v_client_id,
    v_user_id,
    'recon_decision_set',
    'reconciliation_results',
    p_result_id,
    v_payload,
    v_payload_hash
  );

  return jsonb_build_object(
    'success', true,
    'result_id', p_result_id,
    'user_decision', p_decision,
    'decided_at', clock_timestamp()
  );
end;
$$;

revoke execute on function public.set_user_decision(uuid, public.user_decision, text) from public, anon;
grant execute on function public.set_user_decision(uuid, public.user_decision, text) to authenticated;
