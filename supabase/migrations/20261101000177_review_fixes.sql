-- ==============================================================================
-- Migration: 20261101000177_review_fixes.sql
-- Description: Fix Pack A (Lane I) — Review RPCs, Optimistic Reject Lock,
--              Supplier Upsert, Invoice No Normalization, Owner Resend RPC
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. RPC: save_invoice_edits
--    Fixes vs 20261101000150_review.sql:
--    - Applies status updates safely restricted to 'draft' and 'needs_review'
--    - Uses canonical p_patch->>'invoice_no_norm' with uppercase alphanumeric
--      segment-zero-stripping SQL fallback matching normalizeInvoiceNo()
--    - Upserts/updates public.suppliers on supplier_gstin / supplier_name edits
--      scoped to (firm_id, client_id), links invoices.supplier_id, and updates
--      extraction_fields for 'supplier_gstin' and 'supplier_name'
--    - Preserves line unit cleanly (defaults blank/null to 'NOS')
-- ------------------------------------------------------------------------------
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
  v_next_status public.inv_status;
  v_invoice_no_norm text;
  v_has_explicit_supplier_id boolean;
  v_patch_supplier_id uuid;
  v_supplier_gstin text;
  v_supplier_name text;
  v_resolved_supplier_id uuid;
  v_supplier_valid boolean;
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

  -- 4. Resolve safe status transition ('draft' or 'needs_review' only)
  IF p_patch ? 'status' AND (p_patch->>'status') IN ('draft', 'needs_review') THEN
    v_next_status := (p_patch->>'status')::public.inv_status;
  ELSE
    v_next_status := v_inv.status;
  END IF;

  -- 5. Resolve canonical invoice_no_norm (prefer JS-normalized value; canonical SQL fallback)
  v_invoice_no_norm := NULLIF(UPPER(TRIM(COALESCE(p_patch->>'invoice_no_norm', ''))), '');
  IF v_invoice_no_norm IS NULL AND (p_patch ? 'invoice_no') THEN
    SELECT COALESCE(
      NULLIF(
        regexp_replace(
          string_agg(
            CASE
              WHEN seg_clean = '' THEN ''
              ELSE COALESCE(NULLIF(regexp_replace(seg_clean, '^0+', ''), ''), '0')
            END,
            ''
          ),
          '^0+',
          ''
        ),
        ''
      ),
      CASE
        WHEN regexp_replace(
          upper(translate(coalesce(p_patch->>'invoice_no', ''), '०१२३४५६७८९', '0123456789')),
          '[^A-Z0-9]',
          '',
          'g'
        ) <> '' THEN '0'
        ELSE ''
      END
    )
    INTO v_invoice_no_norm
    FROM (
      SELECT regexp_replace(part, '[^A-Z0-9]', '', 'g') AS seg_clean
      FROM regexp_split_to_table(
        upper(trim(translate(coalesce(p_patch->>'invoice_no', ''), '०१२३४५६७८९', '0123456789'))),
        '[\s/\-_\\.:#,]+'
      ) AS part
    ) s
    WHERE seg_clean <> '';

    v_invoice_no_norm := COALESCE(v_invoice_no_norm, '');
  END IF;

  -- 6. Resolve supplier_id and upsert/update public.suppliers when GSTIN/name edited
  v_has_explicit_supplier_id :=
    (p_patch ? 'supplier_id')
    AND NULLIF(TRIM(COALESCE(p_patch->>'supplier_id', '')), '') IS NOT NULL;
  v_supplier_gstin := NULLIF(UPPER(TRIM(COALESCE(p_patch->>'supplier_gstin', ''))), '');
  v_supplier_name := NULLIF(TRIM(COALESCE(p_patch->>'supplier_name', '')), '');
  v_resolved_supplier_id := v_inv.supplier_id;

  IF v_has_explicit_supplier_id THEN
    v_patch_supplier_id := (p_patch->>'supplier_id')::uuid;

    SELECT EXISTS (
      SELECT 1
      FROM public.suppliers s
      WHERE s.id = v_patch_supplier_id
        AND s.firm_id = v_inv.firm_id
        AND s.client_id = v_inv.client_id
        AND s.deleted_at IS NULL
    )
    INTO v_supplier_valid;

    IF NOT v_supplier_valid THEN
      RAISE EXCEPTION 'Invalid supplier_id for invoice firm/client'
        USING errcode = '42501';
    END IF;

    v_resolved_supplier_id := v_patch_supplier_id;
  ELSIF v_supplier_gstin IS NOT NULL AND length(v_supplier_gstin) = 15 THEN
    SELECT s.id
    INTO v_resolved_supplier_id
    FROM public.suppliers s
    WHERE s.firm_id = v_inv.firm_id
      AND s.client_id = v_inv.client_id
      AND s.gstin = v_supplier_gstin
      AND s.deleted_at IS NULL
    LIMIT 1;

    IF v_resolved_supplier_id IS NOT NULL THEN
      IF v_supplier_name IS NOT NULL THEN
        UPDATE public.suppliers
        SET
          name = v_supplier_name,
          updated_at = clock_timestamp()
        WHERE id = v_resolved_supplier_id;
      END IF;
    ELSE
      INSERT INTO public.suppliers (
        firm_id,
        client_id,
        gstin,
        name
      ) VALUES (
        v_inv.firm_id,
        v_inv.client_id,
        v_supplier_gstin,
        COALESCE(v_supplier_name, 'Unknown Supplier')
      )
      ON CONFLICT (client_id, gstin) WHERE deleted_at IS NULL
      DO UPDATE SET
        name = COALESCE(NULLIF(TRIM(EXCLUDED.name), ''), public.suppliers.name),
        updated_at = clock_timestamp()
      RETURNING id INTO v_resolved_supplier_id;
    END IF;
  ELSIF v_supplier_name IS NOT NULL THEN
    IF v_inv.supplier_id IS NOT NULL THEN
      UPDATE public.suppliers
      SET
        name = v_supplier_name,
        updated_at = clock_timestamp()
      WHERE id = v_inv.supplier_id
        AND firm_id = v_inv.firm_id
        AND client_id = v_inv.client_id
        AND deleted_at IS NULL;
      v_resolved_supplier_id := v_inv.supplier_id;
    END IF;
  ELSIF (p_patch ? 'supplier_id')
    AND NULLIF(TRIM(COALESCE(p_patch->>'supplier_id', '')), '') IS NULL
    AND NOT (p_patch ? 'supplier_gstin')
    AND NOT (p_patch ? 'supplier_name') THEN
    v_resolved_supplier_id := NULL;
  END IF;

  -- 7. Apply header updates to public.invoices
  UPDATE public.invoices
  SET
    invoice_no      = CASE WHEN p_patch ? 'invoice_no' THEN p_patch->>'invoice_no' ELSE invoice_no END,
    invoice_no_norm = COALESCE(v_invoice_no_norm, invoice_no_norm),
    invoice_date    = CASE WHEN p_patch ? 'invoice_date' THEN (p_patch->>'invoice_date')::date ELSE invoice_date END,
    place_of_supply = CASE WHEN p_patch ? 'place_of_supply' THEN p_patch->>'place_of_supply' ELSE place_of_supply END,
    taxable_value   = CASE WHEN p_patch ? 'taxable_value' THEN (p_patch->>'taxable_value')::numeric(14,2) ELSE taxable_value END,
    cgst            = CASE WHEN p_patch ? 'cgst' THEN (p_patch->>'cgst')::numeric(14,2) ELSE cgst END,
    sgst            = CASE WHEN p_patch ? 'sgst' THEN (p_patch->>'sgst')::numeric(14,2) ELSE sgst END,
    igst            = CASE WHEN p_patch ? 'igst' THEN (p_patch->>'igst')::numeric(14,2) ELSE igst END,
    cess            = CASE WHEN p_patch ? 'cess' THEN (p_patch->>'cess')::numeric(14,2) ELSE cess END,
    round_off       = CASE WHEN p_patch ? 'round_off' THEN (p_patch->>'round_off')::numeric(14,2) ELSE round_off END,
    total           = CASE WHEN p_patch ? 'total' THEN (p_patch->>'total')::numeric(14,2) ELSE total END,
    supplier_id     = v_resolved_supplier_id,
    status          = v_next_status,
    flags           = CASE
                        WHEN p_patch ? 'flags' AND jsonb_typeof(p_patch->'flags') = 'array' THEN p_patch->'flags'
                        ELSE flags
                      END,
    version         = v_inv.version + 1,
    updated_at      = clock_timestamp()
  WHERE id = p_invoice_id;

  -- 8. Replace invoice_lines if provided (preserving line unit)
  IF (p_patch ? 'lines' AND jsonb_typeof(p_patch->'lines') = 'array') OR
     (p_patch ? 'line_items' AND jsonb_typeof(p_patch->'line_items') = 'array') THEN
    DELETE FROM public.invoice_lines WHERE invoice_id = p_invoice_id;

    v_lines_key := CASE
      WHEN p_patch ? 'lines' AND jsonb_typeof(p_patch->'lines') = 'array' THEN 'lines'
      ELSE 'line_items'
    END;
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

  -- 9. Update extraction_fields with verified values and modifier attribution
  IF v_inv.document_id IS NOT NULL OR p_invoice_id IS NOT NULL THEN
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

    IF p_patch ? 'supplier_gstin' THEN
      UPDATE public.extraction_fields
      SET
        final_value = COALESCE(v_supplier_gstin, p_patch->>'supplier_gstin'),
        modified_by = auth.uid(),
        modified_at = clock_timestamp()
      WHERE (document_id = v_inv.document_id OR invoice_id = p_invoice_id)
        AND field_path = 'supplier_gstin';
    END IF;

    IF p_patch ? 'supplier_name' THEN
      UPDATE public.extraction_fields
      SET
        final_value = COALESCE(v_supplier_name, p_patch->>'supplier_name'),
        modified_by = auth.uid(),
        modified_at = clock_timestamp()
      WHERE (document_id = v_inv.document_id OR invoice_id = p_invoice_id)
        AND field_path = 'supplier_name';
    END IF;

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

  -- 10. Insert audit event
  v_payload := jsonb_build_object(
    'invoice_id', p_invoice_id,
    'version', v_inv.version + 1,
    'status', v_next_status,
    'supplier_id', v_resolved_supplier_id,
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

  -- 11. Return success with new version
  RETURN jsonb_build_object(
    'success', true,
    'invoice_id', p_invoice_id,
    'version', v_inv.version + 1,
    'status', v_next_status,
    'supplier_id', v_resolved_supplier_id
  );
END;
$$;

COMMENT ON FUNCTION public.save_invoice_edits(uuid, jsonb, integer) IS
  'Saves accountant edits to invoice headers (including status and supplier upsert), lines (preserving unit), and extraction fields under optimistic concurrency control.';

-- ------------------------------------------------------------------------------
-- 2. RPC: reject_invoice (with p_expected_version optimistic locking)
-- ------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.reject_invoice(uuid, text);

CREATE OR REPLACE FUNCTION public.reject_invoice(
  p_invoice_id uuid,
  p_reason text,
  p_expected_version integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_inv record;
  v_reason text;
  v_payload jsonb;
  v_payload_hash text;
BEGIN
  v_reason := NULLIF(TRIM(COALESCE(p_reason, '')), '');
  IF v_reason IS NULL THEN
    RAISE EXCEPTION 'Rejection reason is required';
  END IF;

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
    status     = 'rejected',
    version    = v_inv.version + 1,
    updated_at = clock_timestamp()
  WHERE id = p_invoice_id;

  -- 5. Update source document if linked
  IF v_inv.document_id IS NOT NULL THEN
    UPDATE public.documents
    SET
      status        = 'failed',
      extract_error = v_reason,
      owner_note    = v_reason,
      updated_at    = clock_timestamp()
    WHERE id = v_inv.document_id;
  END IF;

  -- 6. Insert audit event with SHA-256 payload hash
  v_payload := jsonb_build_object(
    'invoice_id', p_invoice_id,
    'version', v_inv.version + 1,
    'reason', v_reason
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

  -- 7. Return success result including incremented version
  RETURN jsonb_build_object(
    'success', true,
    'invoice_id', p_invoice_id,
    'version', v_inv.version + 1,
    'status', 'rejected'
  );
END;
$$;

COMMENT ON FUNCTION public.reject_invoice(uuid, text, integer) IS
  'Rejects an extracted purchase invoice under optimistic concurrency control, propagates failure to source document, and writes tamper-evident audit event.';

-- ------------------------------------------------------------------------------
-- 3. RPC: complete_owner_photo_resend
--    Links a confirmed replacement document to the original rejected/failed
--    document by persisting owner_note on the replacement and soft-deleting the
--    replaced original document with an audit record.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.complete_owner_photo_resend(
  p_client_id uuid,
  p_original_document_id uuid,
  p_replacement_document_id uuid,
  p_owner_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_orig record;
  v_repl record;
  v_note text;
  v_payload jsonb;
  v_payload_hash text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Access denied: authentication required'
      USING errcode = '42501';
  END IF;

  IF p_original_document_id = p_replacement_document_id THEN
    RAISE EXCEPTION 'Replacement document must be distinct from original document';
  END IF;

  -- Lock original document
  SELECT id, firm_id, client_id, status
  INTO v_orig
  FROM public.documents
  WHERE id = p_original_document_id
    AND client_id = p_client_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original document % not found for client', p_original_document_id;
  END IF;

  -- Lock replacement document
  SELECT id, firm_id, client_id, status
  INTO v_repl
  FROM public.documents
  WHERE id = p_replacement_document_id
    AND client_id = p_client_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Replacement document % not found for client', p_replacement_document_id;
  END IF;

  IF NOT (
    public.is_client_owner(p_client_id)
    OR public.is_firm_member(v_orig.firm_id)
    OR public.is_platform_admin()
  ) THEN
    RAISE EXCEPTION 'Access denied: caller does not have access to this client'
      USING errcode = '42501';
  END IF;

  v_note := NULLIF(TRIM(COALESCE(p_owner_note, '')), '');

  -- Persist owner note on the replacement document (if supplied)
  IF v_note IS NOT NULL THEN
    UPDATE public.documents
    SET
      owner_note = v_note,
      updated_at = clock_timestamp()
    WHERE id = p_replacement_document_id;
  END IF;

  -- Soft-delete the superseded failed/rejected document so active list shows replacement
  UPDATE public.documents
  SET
    deleted_at = clock_timestamp(),
    updated_at = clock_timestamp()
  WHERE id = p_original_document_id;

  -- Record audit event
  v_payload := jsonb_build_object(
    'original_document_id', p_original_document_id,
    'replacement_document_id', p_replacement_document_id,
    'owner_note', v_note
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
    v_orig.firm_id,
    p_client_id,
    auth.uid(),
    'document_replaced',
    'documents',
    p_replacement_document_id,
    v_payload,
    v_payload,
    v_payload_hash
  );

  RETURN jsonb_build_object(
    'success', true,
    'original_document_id', p_original_document_id,
    'replacement_document_id', p_replacement_document_id,
    'owner_note', v_note
  );
END;
$$;

COMMENT ON FUNCTION public.complete_owner_photo_resend(uuid, uuid, uuid, text) IS
  'Persists owner note onto a replacement upload, soft-deletes the replaced failed document, and logs a tamper-evident audit event.';

-- ------------------------------------------------------------------------------
-- 4. Privilege Hardening
-- ------------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.save_invoice_edits(uuid, jsonb, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.save_invoice_edits(uuid, jsonb, integer) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.reject_invoice(uuid, text, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.reject_invoice(uuid, text, integer) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.complete_owner_photo_resend(uuid, uuid, uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.complete_owner_photo_resend(uuid, uuid, uuid, text) TO authenticated, service_role;
