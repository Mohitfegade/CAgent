-- ==============================================================================
-- Migration: 20261101000150_review.sql
-- Description: Accountant Review, Optimistic Locking, and Approval RPCs
-- ==============================================================================

-- 1. Table Alterations & Enum Extensions
ALTER TYPE public.inv_status ADD VALUE IF NOT EXISTS 'approved';
ALTER TYPE public.inv_status ADD VALUE IF NOT EXISTS 'rejected';

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;

COMMENT ON COLUMN public.invoices.version IS 'Optimistic concurrency version token incremented on each state change or edit.';

ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS owner_note text;

COMMENT ON COLUMN public.documents.owner_note IS 'Communication note between accountant and client owner for rescan or review guidance.';

-- Relax action check constraint on audit_events to support domain actions
ALTER TABLE public.audit_events
  DROP CONSTRAINT IF EXISTS audit_events_action_check;

ALTER TABLE public.audit_events
  ADD COLUMN IF NOT EXISTS payload jsonb,
  ADD COLUMN IF NOT EXISTS payload_hash text;

COMMENT ON COLUMN public.audit_events.payload IS 'Structured payload snapshot associated with the audit event.';
COMMENT ON COLUMN public.audit_events.payload_hash IS 'Cryptographic SHA-256 digest of canonical event payload for evidentiary verification.';

-- ==============================================================================
-- 2. RPC: approve_invoice
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.approve_invoice(
  p_invoice_id uuid,
  p_expected_version integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_inv record;
  v_payload jsonb;
  v_payload_hash text;
BEGIN
  -- 1. Lock invoice row FOR UPDATE
  SELECT id, firm_id, client_id, document_id, invoice_no, total, version, status
  INTO v_inv
  FROM public.invoices
  WHERE id = p_invoice_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice % not found or deleted', p_invoice_id;
  END IF;

  -- 2. Authorization: caller must be a verified active firm member
  IF NOT public.is_firm_member(v_inv.firm_id) THEN
    RAISE EXCEPTION 'Access denied: caller is not a verified firm member'
      USING errcode = '42501';
  END IF;

  -- 3. Optimistic locking verification
  IF v_inv.version <> p_expected_version THEN
    RAISE EXCEPTION 'OPTIMISTIC_LOCK_CONFLICT';
  END IF;

  -- 4. Update invoice record
  UPDATE public.invoices
  SET
    status     = 'approved',
    itc_state  = 'pending',
    version    = v_inv.version + 1,
    updated_at = clock_timestamp()
  WHERE id = p_invoice_id;

  -- 5. Update source document if linked
  IF v_inv.document_id IS NOT NULL THEN
    UPDATE public.documents
    SET
      status        = 'done',
      extract_error = NULL,
      updated_at    = clock_timestamp()
    WHERE id = v_inv.document_id;
  END IF;

  -- 6. Insert audit event with sha256 payload hash
  v_payload := jsonb_build_object(
    'invoice_id', p_invoice_id,
    'version', v_inv.version + 1,
    'invoice_no', v_inv.invoice_no,
    'total', v_inv.total
  );
  v_payload_hash := encode(sha256(v_payload::text::bytea), 'hex');

  INSERT INTO public.audit_events (
    firm_id,
    client_id,
    actor_id,
    action,
    entity,
    entity_id,
    after,
    payload,
    payload_hash
  ) VALUES (
    v_inv.firm_id,
    v_inv.client_id,
    auth.uid(),
    'invoice_approved',
    'invoices',
    p_invoice_id,
    v_payload,
    v_payload,
    v_payload_hash
  );

  -- 7. Return success result
  RETURN jsonb_build_object(
    'success', true,
    'invoice_id', p_invoice_id,
    'version', v_inv.version + 1,
    'status', 'approved'
  );
END;
$$;

COMMENT ON FUNCTION public.approve_invoice(uuid, integer) IS
  'Atomically approves an extracted purchase invoice under optimistic concurrency control, transitions document to done, and logs a tamper-evident audit trail.';

-- ==============================================================================
-- 3. RPC: reject_invoice
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.reject_invoice(
  p_invoice_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_inv record;
  v_payload jsonb;
  v_payload_hash text;
BEGIN
  -- 1. Lock invoice row FOR UPDATE
  SELECT id, firm_id, client_id, document_id, invoice_no, total, version, status
  INTO v_inv
  FROM public.invoices
  WHERE id = p_invoice_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice % not found or deleted', p_invoice_id;
  END IF;

  -- 2. Authorization: caller must be a verified active firm member
  IF NOT public.is_firm_member(v_inv.firm_id) THEN
    RAISE EXCEPTION 'Access denied: caller is not a verified firm member'
      USING errcode = '42501';
  END IF;

  -- 3. Update invoice record
  UPDATE public.invoices
  SET
    status     = 'rejected',
    version    = v_inv.version + 1,
    updated_at = clock_timestamp()
  WHERE id = p_invoice_id;

  -- 4. Update source document if linked
  IF v_inv.document_id IS NOT NULL THEN
    UPDATE public.documents
    SET
      status        = 'failed',
      extract_error = p_reason,
      owner_note    = p_reason,
      updated_at    = clock_timestamp()
    WHERE id = v_inv.document_id;
  END IF;

  -- 5. Insert audit event
  v_payload := jsonb_build_object(
    'invoice_id', p_invoice_id,
    'version', v_inv.version + 1,
    'reason', p_reason
  );
  v_payload_hash := encode(sha256(v_payload::text::bytea), 'hex');

  INSERT INTO public.audit_events (
    firm_id,
    client_id,
    actor_id,
    action,
    entity,
    entity_id,
    after,
    payload,
    payload_hash
  ) VALUES (
    v_inv.firm_id,
    v_inv.client_id,
    auth.uid(),
    'invoice_rejected',
    'invoices',
    p_invoice_id,
    v_payload,
    v_payload,
    v_payload_hash
  );

  -- 6. Return success result
  RETURN jsonb_build_object(
    'success', true,
    'invoice_id', p_invoice_id,
    'status', 'rejected'
  );
END;
$$;

COMMENT ON FUNCTION public.reject_invoice(uuid, text) IS
  'Rejects an extracted purchase invoice with an explanation note, propagates failure to source document, and writes audit event.';

-- ==============================================================================
-- 4. RPC: save_invoice_edits
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.save_invoice_edits(
  p_invoice_id uuid,
  p_patch jsonb,
  p_expected_version integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_inv record;
  v_payload jsonb;
  v_payload_hash text;
  v_lines_key text;
  v_line_elem jsonb;
  v_line_idx integer;
  v_field_elem jsonb;
BEGIN
  -- 1. Lock invoice row FOR UPDATE
  SELECT id, firm_id, client_id, document_id, invoice_no, invoice_no_norm, invoice_date,
         place_of_supply, taxable_value, cgst, sgst, igst, cess, round_off, total,
         supplier_id, flags, version, status
  INTO v_inv
  FROM public.invoices
  WHERE id = p_invoice_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice % not found or deleted', p_invoice_id;
  END IF;

  -- 2. Authorization: caller must be a verified active firm member
  IF NOT public.is_firm_member(v_inv.firm_id) THEN
    RAISE EXCEPTION 'Access denied: caller is not a verified firm member'
      USING errcode = '42501';
  END IF;

  -- 3. Optimistic locking verification
  IF v_inv.version <> p_expected_version THEN
    RAISE EXCEPTION 'OPTIMISTIC_LOCK_CONFLICT';
  END IF;

  -- 4. Apply header updates to public.invoices
  UPDATE public.invoices
  SET
    invoice_no       = CASE WHEN p_patch ? 'invoice_no' THEN p_patch->>'invoice_no' ELSE invoice_no END,
    invoice_no_norm  = CASE
                         WHEN p_patch ? 'invoice_no_norm' THEN p_patch->>'invoice_no_norm'
                         WHEN p_patch ? 'invoice_no' THEN upper(regexp_replace(p_patch->>'invoice_no', '[^a-zA-Z0-9]', '', 'g'))
                         ELSE invoice_no_norm
                       END,
    invoice_date     = CASE WHEN p_patch ? 'invoice_date' THEN (p_patch->>'invoice_date')::date ELSE invoice_date END,
    place_of_supply  = CASE WHEN p_patch ? 'place_of_supply' THEN p_patch->>'place_of_supply' ELSE place_of_supply END,
    taxable_value    = CASE WHEN p_patch ? 'taxable_value' THEN (p_patch->>'taxable_value')::numeric(14,2) ELSE taxable_value END,
    cgst             = CASE WHEN p_patch ? 'cgst' THEN (p_patch->>'cgst')::numeric(14,2) ELSE cgst END,
    sgst             = CASE WHEN p_patch ? 'sgst' THEN (p_patch->>'sgst')::numeric(14,2) ELSE sgst END,
    igst             = CASE WHEN p_patch ? 'igst' THEN (p_patch->>'igst')::numeric(14,2) ELSE igst END,
    cess             = CASE WHEN p_patch ? 'cess' THEN (p_patch->>'cess')::numeric(14,2) ELSE cess END,
    round_off        = CASE WHEN p_patch ? 'round_off' THEN (p_patch->>'round_off')::numeric(14,2) ELSE round_off END,
    total            = CASE WHEN p_patch ? 'total' THEN (p_patch->>'total')::numeric(14,2) ELSE total END,
    supplier_id      = CASE
                         WHEN p_patch ? 'supplier_id' THEN
                           NULLIF(p_patch->>'supplier_id', '')::uuid
                         ELSE supplier_id
                       END,
    flags            = CASE
                         WHEN p_patch ? 'flags' AND jsonb_typeof(p_patch->'flags') = 'array' THEN p_patch->'flags'
                         ELSE flags
                       END,
    version          = v_inv.version + 1,
    updated_at       = clock_timestamp()
  WHERE id = p_invoice_id;

  -- 5. Upsert / replace invoice_lines if provided
  IF (p_patch ? 'lines' AND jsonb_typeof(p_patch->'lines') = 'array') OR
     (p_patch ? 'line_items' AND jsonb_typeof(p_patch->'line_items') = 'array') THEN
    DELETE FROM public.invoice_lines WHERE invoice_id = p_invoice_id;

    v_lines_key := CASE WHEN p_patch ? 'lines' THEN 'lines' ELSE 'line_items' END;
    v_line_idx := 0;

    FOR v_line_elem IN SELECT * FROM jsonb_array_elements(p_patch->v_lines_key)
    LOOP
      v_line_idx := v_line_idx + 1;
      INSERT INTO public.invoice_lines (
        invoice_id,
        line_no,
        description,
        hsn,
        qty,
        unit,
        unit_price,
        taxable_value,
        tax_rate,
        cgst,
        sgst,
        igst,
        cess
      ) VALUES (
        p_invoice_id,
        COALESCE((v_line_elem->>'line_no')::smallint, (v_line_elem->>'line_number')::smallint, v_line_idx::smallint),
        COALESCE(NULLIF(TRIM(v_line_elem->>'description'), ''), 'Item ' || v_line_idx),
        NULLIF(TRIM(COALESCE(v_line_elem->>'hsn', v_line_elem->>'hsn_code')), ''),
        COALESCE((COALESCE(v_line_elem->>'qty', v_line_elem->>'quantity'))::numeric(12,3), 1),
        COALESCE(NULLIF(TRIM(v_line_elem->>'unit'), ''), 'NOS'),
        COALESCE((v_line_elem->>'unit_price')::numeric(14,2), 0),
        COALESCE((v_line_elem->>'taxable_value')::numeric(14,2), 0),
        COALESCE((COALESCE(v_line_elem->>'tax_rate', v_line_elem->>'gst_rate'))::numeric(5,2), 0),
        COALESCE((COALESCE(v_line_elem->>'cgst', v_line_elem->>'cgst_amount'))::numeric(14,2), 0),
        COALESCE((COALESCE(v_line_elem->>'sgst', v_line_elem->>'sgst_amount'))::numeric(14,2), 0),
        COALESCE((COALESCE(v_line_elem->>'igst', v_line_elem->>'igst_amount'))::numeric(14,2), 0),
        COALESCE((COALESCE(v_line_elem->>'cess', v_line_elem->>'cess_amount'))::numeric(14,2), 0)
      );
    END LOOP;
  END IF;

  -- 6. Update extraction_fields with verified values and modifier attribution
  IF v_inv.document_id IS NOT NULL OR p_invoice_id IS NOT NULL THEN
    -- A. Process explicit 'fields' array if provided
    IF p_patch ? 'fields' AND jsonb_typeof(p_patch->'fields') = 'array' THEN
      FOR v_field_elem IN SELECT * FROM jsonb_array_elements(p_patch->'fields')
      LOOP
        IF v_field_elem ? 'field_path' AND v_field_elem ? 'final_value' THEN
          UPDATE public.extraction_fields
          SET
            final_value = v_field_elem->>'final_value',
            modified_by = auth.uid(),
            modified_at = clock_timestamp()
          WHERE (document_id = v_inv.document_id OR invoice_id = p_invoice_id)
            AND field_path = v_field_elem->>'field_path';
        END IF;
      END LOOP;
    END IF;

    -- B. Update standard header field paths if edited in patch
    IF p_patch ? 'invoice_no' THEN
      UPDATE public.extraction_fields
      SET final_value = p_patch->>'invoice_no', modified_by = auth.uid(), modified_at = clock_timestamp()
      WHERE (document_id = v_inv.document_id OR invoice_id = p_invoice_id) AND field_path = 'invoice_no';
    END IF;

    IF p_patch ? 'invoice_date' THEN
      UPDATE public.extraction_fields
      SET final_value = p_patch->>'invoice_date', modified_by = auth.uid(), modified_at = clock_timestamp()
      WHERE (document_id = v_inv.document_id OR invoice_id = p_invoice_id) AND field_path = 'invoice_date';
    END IF;

    IF p_patch ? 'place_of_supply' THEN
      UPDATE public.extraction_fields
      SET final_value = p_patch->>'place_of_supply', modified_by = auth.uid(), modified_at = clock_timestamp()
      WHERE (document_id = v_inv.document_id OR invoice_id = p_invoice_id) AND field_path = 'place_of_supply';
    END IF;

    IF p_patch ? 'taxable_value' THEN
      UPDATE public.extraction_fields
      SET final_value = p_patch->>'taxable_value', modified_by = auth.uid(), modified_at = clock_timestamp()
      WHERE (document_id = v_inv.document_id OR invoice_id = p_invoice_id) AND field_path = 'taxable_value';
    END IF;

    IF p_patch ? 'cgst' THEN
      UPDATE public.extraction_fields
      SET final_value = p_patch->>'cgst', modified_by = auth.uid(), modified_at = clock_timestamp()
      WHERE (document_id = v_inv.document_id OR invoice_id = p_invoice_id) AND field_path = 'cgst';
    END IF;

    IF p_patch ? 'sgst' THEN
      UPDATE public.extraction_fields
      SET final_value = p_patch->>'sgst', modified_by = auth.uid(), modified_at = clock_timestamp()
      WHERE (document_id = v_inv.document_id OR invoice_id = p_invoice_id) AND field_path = 'sgst';
    END IF;

    IF p_patch ? 'igst' THEN
      UPDATE public.extraction_fields
      SET final_value = p_patch->>'igst', modified_by = auth.uid(), modified_at = clock_timestamp()
      WHERE (document_id = v_inv.document_id OR invoice_id = p_invoice_id) AND field_path = 'igst';
    END IF;

    IF p_patch ? 'cess' THEN
      UPDATE public.extraction_fields
      SET final_value = p_patch->>'cess', modified_by = auth.uid(), modified_at = clock_timestamp()
      WHERE (document_id = v_inv.document_id OR invoice_id = p_invoice_id) AND field_path = 'cess';
    END IF;

    IF p_patch ? 'round_off' THEN
      UPDATE public.extraction_fields
      SET final_value = p_patch->>'round_off', modified_by = auth.uid(), modified_at = clock_timestamp()
      WHERE (document_id = v_inv.document_id OR invoice_id = p_invoice_id) AND field_path = 'round_off';
    END IF;

    IF p_patch ? 'total' THEN
      UPDATE public.extraction_fields
      SET final_value = p_patch->>'total', modified_by = auth.uid(), modified_at = clock_timestamp()
      WHERE (document_id = v_inv.document_id OR invoice_id = p_invoice_id) AND field_path = 'total';
    END IF;
  END IF;

  -- 7. Insert audit event
  v_payload := jsonb_build_object(
    'invoice_id', p_invoice_id,
    'version', v_inv.version + 1,
    'patch', p_patch
  );
  v_payload_hash := encode(sha256(v_payload::text::bytea), 'hex');

  INSERT INTO public.audit_events (
    firm_id,
    client_id,
    actor_id,
    action,
    entity,
    entity_id,
    after,
    payload,
    payload_hash
  ) VALUES (
    v_inv.firm_id,
    v_inv.client_id,
    auth.uid(),
    'invoice_edited',
    'invoices',
    p_invoice_id,
    v_payload,
    v_payload,
    v_payload_hash
  );

  -- 8. Return success with new version
  RETURN jsonb_build_object(
    'success', true,
    'invoice_id', p_invoice_id,
    'version', v_inv.version + 1
  );
END;
$$;

COMMENT ON FUNCTION public.save_invoice_edits(uuid, jsonb, integer) IS
  'Saves accountant edits to invoice headers, lines, and extraction fields under optimistic concurrency control with audit logging.';

-- ==============================================================================
-- 5. Privilege Hardening
-- ==============================================================================
REVOKE EXECUTE ON FUNCTION public.approve_invoice(uuid, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.approve_invoice(uuid, integer) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.reject_invoice(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.reject_invoice(uuid, text) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.save_invoice_edits(uuid, jsonb, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.save_invoice_edits(uuid, jsonb, integer) TO authenticated, service_role;
