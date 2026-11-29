-- ==============================================================================
-- Migration: 20261101000180_packa_step4_fixes.sql
-- Description: Fix Pack A Step 4 Security & Correctness Hardening
-- Fixes:
--   1. [CRITICAL-1] Document storage_path & kind constraints (RLS, trigger, claim_next_document)
--   2. [HIGH-1] complete_owner_photo_resend status, doc_kind, and owner_note bounds
--   3. [HIGH-2] Block owner deletion of approved ('done') documents & storage objects
--   4. [MEDIUM-1] Cross-tenant FK ownership checks in run_reconciliation & import_gstr2b_batch
--   5. [MEDIUM-2] Terminal-state guards on save_invoice_edits, approve_invoice, reject_invoice
--   6. [LOW-1] Revoke write/anon privileges on public.extraction_runs
--   7. [LOW-2] Normalize whitespace in peek_client_invite token lookup
--   8. [D2] Persist is_credit_note & canonical invoice_no_norm fallback in complete_extraction
-- ==============================================================================

-- ============================================================================
-- 1. [LOW-1] Harden public.extraction_runs Table Privileges
-- ============================================================================
REVOKE ALL ON public.extraction_runs FROM public, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.extraction_runs FROM authenticated;
GRANT SELECT ON public.extraction_runs TO authenticated;
GRANT ALL ON public.extraction_runs TO service_role;

-- ============================================================================
-- 2. [CRITICAL-1 / HIGH-2] Harden Documents RLS, Trigger & Storage Delete
-- ============================================================================
DROP POLICY IF EXISTS "documents_insert" ON public.documents;
CREATE POLICY "documents_insert"
  ON public.documents
  FOR INSERT
  WITH CHECK (
    public.is_platform_admin()
    OR public.is_firm_member(firm_id)
    OR (
      public.is_client_owner(client_id)
      AND kind IN ('purchase_bill'::public.doc_kind, 'sales_file'::public.doc_kind)
      AND status = 'uploaded'::public.doc_status
      AND deleted_at IS NULL
      AND uploaded_by = auth.uid()
      AND (
        storage_path = firm_id::text || '/' || client_id::text || '/' || id::text
        OR storage_path LIKE firm_id::text || '/' || client_id::text || '/' || id::text || '/%'
      )
      AND EXISTS (
        SELECT 1
        FROM public.clients c
        WHERE c.id = documents.client_id
          AND c.firm_id = documents.firm_id
          AND c.deleted_at IS NULL
      )
    )
  );

-- Guard direct REST updates by client owners (does not block service_role or SECURITY DEFINER RPCs)
CREATE OR REPLACE FUNCTION public.guard_document_owner_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF session_user = 'authenticator' AND current_user = 'authenticated' THEN
    IF NOT public.is_firm_member(OLD.firm_id) AND NOT public.is_platform_admin() THEN
      IF NEW.firm_id IS DISTINCT FROM OLD.firm_id
         OR NEW.client_id IS DISTINCT FROM OLD.client_id
         OR NEW.kind IS DISTINCT FROM OLD.kind
         OR NEW.storage_path IS DISTINCT FROM OLD.storage_path
         OR NEW.sha256 IS DISTINCT FROM OLD.sha256
         OR NEW.uploaded_by IS DISTINCT FROM OLD.uploaded_by THEN
        RAISE EXCEPTION 'Access denied: immutable document properties cannot be modified by client owner'
          USING errcode = '42501';
      END IF;

      IF NEW.status IS DISTINCT FROM OLD.status THEN
        RAISE EXCEPTION 'Access denied: document status transitions must use upload RPCs'
          USING errcode = '42501';
      END IF;

      IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL AND OLD.status = 'done'::public.doc_status THEN
        RAISE EXCEPTION 'Access denied: approved documents cannot be deleted by client owner'
          USING errcode = '42501';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_document_owner_update ON public.documents;
CREATE TRIGGER trg_guard_document_owner_update
  BEFORE UPDATE ON public.documents
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_document_owner_update();

DROP POLICY IF EXISTS "documents_storage_delete" ON storage.objects;
CREATE POLICY "documents_storage_delete"
  ON storage.objects
  FOR DELETE
  USING (
    bucket_id = 'documents'
    AND (
      public.is_platform_admin()
      OR (
        name ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        AND (
          public.is_firm_member((storage.foldername(name))[1]::uuid)
          OR (
            public.is_client_owner((storage.foldername(name))[2]::uuid)
            AND EXISTS (
              SELECT 1
              FROM public.clients c
              WHERE c.id = (storage.foldername(name))[2]::uuid
                AND c.firm_id = (storage.foldername(name))[1]::uuid
                AND c.deleted_at IS NULL
            )
            AND NOT EXISTS (
              SELECT 1
              FROM public.documents d
              WHERE d.storage_path = storage.objects.name
                AND d.status = 'done'::public.doc_status
                AND d.deleted_at IS NULL
            )
            AND (
              owner = auth.uid()
              OR owner_id = auth.uid()::text
              OR EXISTS (
                SELECT 1
                FROM public.documents d
                WHERE d.storage_path = storage.objects.name
                  AND d.firm_id = (storage.foldername(name))[1]::uuid
                  AND d.client_id = (storage.foldername(name))[2]::uuid
                  AND d.uploaded_by = auth.uid()
              )
            )
          )
        )
      )
    )
  );

-- ============================================================================
-- 3. [CRITICAL-1] Harden claim_next_document() with kind & canonical storage_path
-- ============================================================================
CREATE OR REPLACE FUNCTION public.claim_next_document()
RETURNS TABLE (
  id uuid,
  firm_id uuid,
  client_id uuid,
  storage_path text,
  sha256 text,
  mime_type text,
  file_size bigint,
  extract_attempts integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN QUERY
  WITH next_doc AS (
    SELECT d.id
    FROM public.documents d
    WHERE d.deleted_at IS NULL
      AND d.kind = 'purchase_bill'::public.doc_kind
      AND (
        d.storage_path = d.firm_id::text || '/' || d.client_id::text || '/' || d.id::text
        OR d.storage_path LIKE d.firm_id::text || '/' || d.client_id::text || '/' || d.id::text || '/%'
      )
      AND (
        d.status = 'queued'::public.doc_status
        OR (
          d.status = 'processing'::public.doc_status
          AND (d.extract_locked_at IS NULL OR d.extract_locked_at < (clock_timestamp() - interval '10 minutes'))
        )
      )
      AND d.extract_attempts < 3
    ORDER BY d.created_at ASC
    LIMIT 1
    FOR UPDATE OF d SKIP LOCKED
  )
  UPDATE public.documents doc
  SET
    status = 'processing'::public.doc_status,
    extract_attempts = doc.extract_attempts + 1,
    extract_locked_at = clock_timestamp(),
    extract_started_at = COALESCE(doc.extract_started_at, clock_timestamp()),
    updated_at = clock_timestamp()
  FROM next_doc
  WHERE doc.id = next_doc.id
  RETURNING
    doc.id,
    doc.firm_id,
    doc.client_id,
    doc.storage_path,
    doc.sha256,
    doc.mime_type,
    doc.size_bytes AS file_size,
    doc.extract_attempts;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_next_document() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_next_document() TO service_role;

-- ============================================================================
-- 4. [D2] Update complete_extraction(uuid, jsonb): persist is_credit_note & canonical norm
-- ============================================================================
CREATE OR REPLACE FUNCTION public.complete_extraction(
  p_document_id uuid,
  p_payload jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_doc record;
  v_supplier_id uuid;
  v_supplier_gstin text;
  v_supplier_name text;
  v_invoice_id uuid;
  v_status_raw text;
  v_inv_status public.inv_status;
  v_doc_status public.doc_status;
  v_invoice_no text;
  v_invoice_no_norm text;
  v_date_raw text;
  v_invoice_date date;
  v_client_state_code text;
  v_place_of_supply text;
  v_period_fp text;
  v_taxable_value numeric(14,2);
  v_cgst numeric(14,2);
  v_sgst numeric(14,2);
  v_igst numeric(14,2);
  v_cess numeric(14,2);
  v_round_off numeric(14,2);
  v_total numeric(14,2);
  v_is_credit_note boolean;
  v_flags jsonb;
  v_line_elem jsonb;
  v_line_idx integer;
  v_field_elem jsonb;
BEGIN
  -- 1. Read document row with lock
  SELECT *
  INTO v_doc
  FROM public.documents
  WHERE id = p_document_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Document % not found or deleted', p_document_id;
  END IF;

  -- 2. Upsert supplier from payload->'supplier'
  IF p_payload ? 'supplier' AND jsonb_typeof(p_payload->'supplier') = 'object' THEN
    v_supplier_gstin := upper(nullif(trim(p_payload->'supplier'->>'gstin'), ''));
    v_supplier_name := coalesce(nullif(trim(p_payload->'supplier'->>'name'), ''), 'Unknown Supplier');

    IF v_supplier_gstin IS NOT NULL AND length(v_supplier_gstin) = 15 THEN
      INSERT INTO public.suppliers (
        firm_id,
        client_id,
        gstin,
        name
      ) VALUES (
        v_doc.firm_id,
        v_doc.client_id,
        v_supplier_gstin,
        v_supplier_name
      )
      ON CONFLICT (client_id, gstin) WHERE deleted_at IS NULL
      DO UPDATE SET
        name = EXCLUDED.name,
        updated_at = clock_timestamp()
      RETURNING id INTO v_supplier_id;
    END IF;
  END IF;

  -- 3. Resolve invoice parameters
  v_status_raw := coalesce(p_payload->'invoice'->>'status', 'draft');
  BEGIN
    v_inv_status := v_status_raw::public.inv_status;
  EXCEPTION WHEN invalid_text_representation THEN
    v_inv_status := 'draft'::public.inv_status;
  END;

  BEGIN
    v_doc_status := v_status_raw::public.doc_status;
  EXCEPTION WHEN invalid_text_representation THEN
    v_doc_status := 'done'::public.doc_status;
  END;

  v_invoice_no := coalesce(nullif(trim(p_payload->'invoice'->>'invoice_no'), ''), 'UNKNOWN');
  v_invoice_no_norm := nullif(upper(trim(coalesce(p_payload->'invoice'->>'invoice_no_norm', ''))), '');
  IF v_invoice_no_norm IS NULL THEN
    SELECT coalesce(
      nullif(
        regexp_replace(
          string_agg(
            CASE
              WHEN seg_clean = '' THEN ''
              ELSE coalesce(nullif(regexp_replace(seg_clean, '^0+', ''), ''), '0')
            END,
            ''
          ),
          '^0+',
          ''
        ),
        ''
      ),
      'UNKNOWN'
    )
    INTO v_invoice_no_norm
    FROM (
      SELECT regexp_replace(part, '[^A-Z0-9]', '', 'g') AS seg_clean
      FROM regexp_split_to_table(
        upper(trim(translate(v_invoice_no, '०१२३४५६७८९', '0123456789'))),
        '[\s/\-_\\.:#,]+'
      ) AS part
    ) s
    WHERE seg_clean <> '';
    v_invoice_no_norm := coalesce(v_invoice_no_norm, 'UNKNOWN');
  END IF;

  v_date_raw := p_payload->'invoice'->>'invoice_date';
  BEGIN
    IF v_date_raw IS NOT NULL THEN
      v_invoice_date := v_date_raw::date;
    ELSE
      v_invoice_date := current_date;
    END IF;
  EXCEPTION WHEN others THEN
    v_invoice_date := current_date;
  END;

  SELECT c.state_code INTO v_client_state_code FROM public.clients c WHERE c.id = v_doc.client_id;
  v_place_of_supply := coalesce(nullif(substring(trim(p_payload->'invoice'->>'place_of_supply') from 1 for 2), ''), v_client_state_code, '99');
  IF length(v_place_of_supply) != 2 THEN
    v_place_of_supply := '99';
  END IF;

  v_period_fp := coalesce(nullif(trim(p_payload->'invoice'->>'period_fp'), ''), to_char(v_invoice_date, 'MMYYYY'));
  IF v_period_fp !~ '^(0[1-9]|1[0-2])[0-9]{4}$' THEN
    v_period_fp := to_char(v_invoice_date, 'MMYYYY');
  END IF;

  v_taxable_value  := coalesce((p_payload->'invoice'->>'taxable_value')::numeric(14,2), 0);
  v_cgst           := coalesce((p_payload->'invoice'->>'cgst')::numeric(14,2), 0);
  v_sgst           := coalesce((p_payload->'invoice'->>'sgst')::numeric(14,2), 0);
  v_igst           := coalesce((p_payload->'invoice'->>'igst')::numeric(14,2), 0);
  v_cess           := coalesce((p_payload->'invoice'->>'cess')::numeric(14,2), 0);
  v_round_off      := coalesce((p_payload->'invoice'->>'round_off')::numeric(14,2), 0);
  v_total          := coalesce((p_payload->'invoice'->>'total')::numeric(14,2), 0);
  v_is_credit_note := coalesce((p_payload->'invoice'->>'is_credit_note')::boolean, false);
  v_flags          := coalesce(p_payload->'invoice'->'flags', p_payload->'flags', '[]'::jsonb);

  SELECT id INTO v_invoice_id
  FROM public.invoices
  WHERE document_id = v_doc.id
    AND deleted_at IS NULL
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_invoice_id IS NOT NULL THEN
    UPDATE public.invoices
    SET
      supplier_id     = v_supplier_id,
      invoice_no      = v_invoice_no,
      invoice_no_norm = v_invoice_no_norm,
      invoice_date    = v_invoice_date,
      place_of_supply = v_place_of_supply,
      taxable_value   = v_taxable_value,
      cgst            = v_cgst,
      sgst            = v_sgst,
      igst            = v_igst,
      cess            = v_cess,
      round_off       = v_round_off,
      total           = v_total,
      is_credit_note  = v_is_credit_note,
      status          = v_inv_status,
      period_fp       = v_period_fp,
      flags           = v_flags,
      updated_at      = clock_timestamp()
    WHERE id = v_invoice_id;

    DELETE FROM public.invoice_lines WHERE invoice_id = v_invoice_id;
  ELSE
    INSERT INTO public.invoices (
      firm_id,
      client_id,
      supplier_id,
      document_id,
      invoice_no,
      invoice_no_norm,
      invoice_date,
      place_of_supply,
      taxable_value,
      cgst,
      sgst,
      igst,
      cess,
      round_off,
      total,
      is_credit_note,
      status,
      source,
      itc_state,
      period_fp,
      flags
    ) VALUES (
      v_doc.firm_id,
      v_doc.client_id,
      v_supplier_id,
      v_doc.id,
      v_invoice_no,
      v_invoice_no_norm,
      v_invoice_date,
      v_place_of_supply,
      v_taxable_value,
      v_cgst,
      v_sgst,
      v_igst,
      v_cess,
      v_round_off,
      v_total,
      v_is_credit_note,
      v_inv_status,
      'extracted'::public.inv_source,
      'eligible'::public.itc_state,
      v_period_fp,
      v_flags
    )
    RETURNING id INTO v_invoice_id;
  END IF;

  -- 4. Insert lines into public.invoice_lines
  IF p_payload ? 'lines' AND jsonb_typeof(p_payload->'lines') = 'array' THEN
    v_line_idx := 0;
    FOR v_line_elem IN SELECT * FROM jsonb_array_elements(p_payload->'lines')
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
        v_invoice_id,
        COALESCE((v_line_elem->>'line_no')::smallint, (v_line_elem->>'line_number')::smallint, v_line_idx::smallint),
        COALESCE(NULLIF(TRIM(v_line_elem->>'description'), ''), 'Item ' || v_line_idx),
        NULLIF(TRIM(COALESCE(v_line_elem->>'hsn', v_line_elem->>'hsn_code')), ''),
        COALESCE((COALESCE(v_line_elem->>'qty', v_line_elem->>'quantity'))::numeric(12,3), 1),
        COALESCE(NULLIF(TRIM(v_line_elem->>'unit'), ''), 'NOS'),
        COALESCE((v_line_elem->>'unit_price')::numeric(14,2), 0),
        COALESCE((v_line_elem->>'taxable_value')::numeric(14,2), 0),
        COALESCE((COALESCE(v_line_elem->>'tax_rate', v_line_elem->>'gst_rate'))::numeric(5,2), 0),
        COALESCE((v_line_elem->>'cgst')::numeric(14,2), 0),
        COALESCE((v_line_elem->>'sgst')::numeric(14,2), 0),
        COALESCE((v_line_elem->>'igst')::numeric(14,2), 0),
        COALESCE((v_line_elem->>'cess')::numeric(14,2), 0)
      );
    END LOOP;
  END IF;

  -- 5. Insert fields into public.extraction_fields (leave final_value NULL until human review)
  DELETE FROM public.extraction_fields WHERE document_id = v_doc.id;

  IF p_payload ? 'fields' AND jsonb_typeof(p_payload->'fields') = 'array' THEN
    FOR v_field_elem IN SELECT * FROM jsonb_array_elements(p_payload->'fields')
    LOOP
      INSERT INTO public.extraction_fields (
        document_id,
        invoice_id,
        field_path,
        ai_initial_value,
        confidence,
        bbox,
        final_value,
        model_version
      ) VALUES (
        v_doc.id,
        v_invoice_id,
        COALESCE(NULLIF(TRIM(v_field_elem->>'field_path'), ''), 'field'),
        COALESCE(v_field_elem->>'ai_initial_value', v_field_elem->>'evidence_text'),
        LEAST(1.000, GREATEST(0.000, COALESCE((v_field_elem->>'confidence')::numeric(4,3), 1.000))),
        CASE
          WHEN v_field_elem ? 'bbox' AND v_field_elem->'bbox' IS NOT NULL AND jsonb_typeof(v_field_elem->'bbox') = 'object'
          THEN v_field_elem->'bbox'
          ELSE NULL
        END,
        NULLIF(v_field_elem->>'final_value', ''),
        COALESCE(NULLIF(TRIM(v_field_elem->>'model_version'), ''), 'vision-model')
      );
    END LOOP;
  END IF;

  -- Optional telemetry run persistence
  IF p_payload ? 'run' AND jsonb_typeof(p_payload->'run') = 'object' THEN
    INSERT INTO public.extraction_runs (
      firm_id,
      client_id,
      document_id,
      provider,
      model,
      tokens,
      latency_ms,
      cost_estimate_inr,
      outcome
    ) VALUES (
      v_doc.firm_id,
      v_doc.client_id,
      v_doc.id,
      COALESCE(NULLIF(TRIM(p_payload->'run'->>'provider'), ''), 'unknown'),
      COALESCE(NULLIF(TRIM(p_payload->'run'->>'model'), ''), 'unknown'),
      COALESCE((p_payload->'run'->>'tokens')::integer, 0),
      COALESCE((p_payload->'run'->>'latency_ms')::integer, 0),
      COALESCE((p_payload->'run'->>'cost_estimate_inr')::numeric(10,4), 0),
      COALESCE(NULLIF(TRIM(p_payload->'run'->>'outcome'), ''), 'success')
    );
  END IF;

  -- 6. Update public.documents
  UPDATE public.documents
  SET
    status              = v_doc_status,
    period_fp           = COALESCE(documents.period_fp, v_period_fp),
    extract_finished_at = clock_timestamp(),
    extract_locked_at   = NULL,
    extract_error       = NULL,
    updated_at          = clock_timestamp()
  WHERE id = v_doc.id;

  RETURN v_invoice_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.complete_extraction(uuid, jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_extraction(uuid, jsonb) TO service_role;

-- ============================================================================
-- 5. [HIGH-1] Harden complete_owner_photo_resend(uuid, uuid, uuid, text)
-- ============================================================================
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
  SELECT id, firm_id, client_id, kind, status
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
  SELECT id, firm_id, client_id, kind, status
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

  IF v_orig.kind <> 'purchase_bill'::public.doc_kind
     OR v_orig.status NOT IN ('failed'::public.doc_status, 'needs_review'::public.doc_status) THEN
    RAISE EXCEPTION 'Original document % cannot be superseded in its current state (%)',
      p_original_document_id, v_orig.status
      USING errcode = '42501';
  END IF;

  IF v_repl.kind <> 'purchase_bill'::public.doc_kind
     OR v_repl.status NOT IN (
       'queued'::public.doc_status,
       'processing'::public.doc_status,
       'draft'::public.doc_status,
       'needs_review'::public.doc_status,
       'done'::public.doc_status
     ) THEN
    RAISE EXCEPTION 'Replacement document % must be a confirmed purchase_bill (got %, %)',
      p_replacement_document_id, v_repl.kind, v_repl.status
      USING errcode = '42501';
  END IF;

  v_note := NULLIF(TRIM(COALESCE(p_owner_note, '')), '');
  IF v_note IS NOT NULL AND char_length(v_note) > 1000 THEN
    RAISE EXCEPTION 'Owner note exceeds maximum length of 1000 characters';
  END IF;

  IF v_note IS NOT NULL THEN
    UPDATE public.documents
    SET
      owner_note = v_note,
      updated_at = clock_timestamp()
    WHERE id = p_replacement_document_id;
  END IF;

  UPDATE public.documents
  SET
    deleted_at = clock_timestamp(),
    updated_at = clock_timestamp()
  WHERE id = p_original_document_id;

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

REVOKE ALL ON FUNCTION public.complete_owner_photo_resend(uuid, uuid, uuid, text) FROM public, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.complete_owner_photo_resend(uuid, uuid, uuid, text) TO authenticated;

-- ============================================================================
-- 6. [MEDIUM-2] Terminal-State Guards on Review RPCs
-- ============================================================================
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
  SELECT id, firm_id, client_id, document_id, invoice_no, total, version, status
  INTO v_inv
  FROM public.invoices
  WHERE id = p_invoice_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice % not found or deleted', p_invoice_id;
  END IF;

  IF NOT public.is_firm_member(v_inv.firm_id) THEN
    RAISE EXCEPTION 'Access denied: caller is not a verified firm member'
      USING errcode = '42501';
  END IF;

  IF v_inv.version <> p_expected_version THEN
    RAISE EXCEPTION 'OPTIMISTIC_LOCK_CONFLICT';
  END IF;

  IF v_inv.status IN ('approved'::public.inv_status, 'rejected'::public.inv_status) THEN
    RAISE EXCEPTION 'INVOICE_ALREADY_FINALIZED: Invoice % is already %', p_invoice_id, v_inv.status;
  END IF;

  UPDATE public.invoices
  SET
    status     = 'approved',
    itc_state  = 'pending',
    version    = v_inv.version + 1,
    updated_at = clock_timestamp()
  WHERE id = p_invoice_id;

  IF v_inv.document_id IS NOT NULL THEN
    UPDATE public.documents
    SET
      status        = 'done',
      extract_error = NULL,
      updated_at    = clock_timestamp()
    WHERE id = v_inv.document_id;
  END IF;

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

  RETURN jsonb_build_object(
    'success', true,
    'invoice_id', p_invoice_id,
    'version', v_inv.version + 1,
    'status', 'approved'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.approve_invoice(uuid, integer) FROM public, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.approve_invoice(uuid, integer) TO authenticated;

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

  SELECT id, firm_id, client_id, document_id, invoice_no, total, version, status
  INTO v_inv
  FROM public.invoices
  WHERE id = p_invoice_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice % not found or deleted', p_invoice_id;
  END IF;

  IF NOT public.is_firm_member(v_inv.firm_id) THEN
    RAISE EXCEPTION 'Access denied: caller is not a verified firm member'
      USING errcode = '42501';
  END IF;

  IF v_inv.version <> p_expected_version THEN
    RAISE EXCEPTION 'OPTIMISTIC_LOCK_CONFLICT';
  END IF;

  IF v_inv.status IN ('approved'::public.inv_status, 'rejected'::public.inv_status) THEN
    RAISE EXCEPTION 'INVOICE_ALREADY_FINALIZED: Invoice % is already %', p_invoice_id, v_inv.status;
  END IF;

  UPDATE public.invoices
  SET
    status     = 'rejected',
    version    = v_inv.version + 1,
    updated_at = clock_timestamp()
  WHERE id = p_invoice_id;

  IF v_inv.document_id IS NOT NULL THEN
    UPDATE public.documents
    SET
      status        = 'failed',
      extract_error = v_reason,
      owner_note    = v_reason,
      updated_at    = clock_timestamp()
    WHERE id = v_inv.document_id;
  END IF;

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

  RETURN jsonb_build_object(
    'success', true,
    'invoice_id', p_invoice_id,
    'version', v_inv.version + 1,
    'status', 'rejected'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reject_invoice(uuid, text, integer) FROM public, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reject_invoice(uuid, text, integer) TO authenticated;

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

  IF NOT public.is_firm_member(v_inv.firm_id) THEN
    RAISE EXCEPTION 'Access denied: caller is not a verified firm member'
      USING errcode = '42501';
  END IF;

  IF v_inv.version <> p_expected_version THEN
    RAISE EXCEPTION 'OPTIMISTIC_LOCK_CONFLICT';
  END IF;

  IF v_inv.status IN ('approved'::public.inv_status, 'rejected'::public.inv_status) THEN
    RAISE EXCEPTION 'INVOICE_ALREADY_FINALIZED: Invoice % is already %', p_invoice_id, v_inv.status;
  END IF;

  IF p_patch ? 'status' AND (p_patch->>'status') IN ('draft', 'needs_review') THEN
    v_next_status := (p_patch->>'status')::public.inv_status;
  ELSE
    v_next_status := v_inv.status;
  END IF;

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

  RETURN jsonb_build_object(
    'success', true,
    'invoice_id', p_invoice_id,
    'version', v_inv.version + 1,
    'status', v_next_status,
    'supplier_id', v_resolved_supplier_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_invoice_edits(uuid, jsonb, integer) FROM public, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_invoice_edits(uuid, jsonb, integer) TO authenticated;

-- ============================================================================
-- 7. [MEDIUM-1] Cross-Tenant FK Ownership Validation in Recon & GSTR-2B RPCs
-- ============================================================================
CREATE OR REPLACE FUNCTION public.import_gstr2b_batch(
  p_client_id uuid,
  p_return_period_fp text,
  p_file_hash text,
  p_generated_on timestamptz,
  p_records jsonb,
  p_document_id uuid default null
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_firm_id uuid;
  v_import_id uuid;
  v_is_recompute boolean := false;
  v_existing_id uuid;
  v_record_count integer := 0;
  v_rec jsonb;
BEGIN
  SELECT c.firm_id INTO v_firm_id
  FROM public.clients c
  WHERE c.id = p_client_id AND c.deleted_at IS NULL;

  IF v_firm_id IS NULL THEN
    RAISE EXCEPTION 'CLIENT_NOT_FOUND' USING errcode = 'P0002';
  END IF;

  IF NOT public.is_firm_member(v_firm_id) AND NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'ACCESS_DENIED_NOT_FIRM_MEMBER' USING errcode = '42501';
  END IF;

  IF p_document_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.documents d
      WHERE d.id = p_document_id
        AND d.client_id = p_client_id
        AND d.firm_id = v_firm_id
        AND d.deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'INVALID_DOCUMENT_TENANCY' USING errcode = '42501';
    END IF;
  END IF;

  IF p_file_hash IS NOT NULL THEN
    SELECT i.id INTO v_existing_id
    FROM public.gstr2b_imports i
    WHERE i.client_id = p_client_id
      AND i.file_hash = p_file_hash
      AND i.deleted_at IS NULL
      AND i.status = 'completed'
    LIMIT 1;

    IF v_existing_id IS NOT NULL THEN
      RAISE EXCEPTION 'DUPLICATE_FILE_HASH' USING errcode = '23505';
    END IF;
  END IF;

  SELECT i.id INTO v_existing_id
  FROM public.gstr2b_imports i
  WHERE i.client_id = p_client_id
    AND i.return_period_fp = p_return_period_fp
    AND i.deleted_at IS NULL
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    v_is_recompute := true;
  END IF;

  IF jsonb_typeof(p_records) = 'array' THEN
    v_record_count := jsonb_array_length(p_records);
  ELSE
    v_record_count := 0;
  END IF;

  INSERT INTO public.gstr2b_imports (
    firm_id,
    client_id,
    document_id,
    return_period_fp,
    generated_on,
    is_recompute,
    imported_by,
    record_count,
    file_hash,
    status
  ) VALUES (
    v_firm_id,
    p_client_id,
    p_document_id,
    p_return_period_fp,
    p_generated_on,
    v_is_recompute,
    auth.uid(),
    v_record_count,
    p_file_hash,
    'completed'
  )
  RETURNING id INTO v_import_id;

  IF v_record_count > 0 THEN
    FOR v_rec IN SELECT * FROM jsonb_array_elements(p_records)
    LOOP
      INSERT INTO public.gstr2b_records (
        import_id,
        section,
        supplier_gstin,
        supplier_name,
        doc_no,
        doc_no_norm,
        doc_date,
        doc_type,
        taxable_value,
        cgst,
        sgst,
        igst,
        cess,
        itc_available,
        itc_reason,
        ims_action,
        recipient_gstin,
        supplier_filing_date,
        is_credit_note,
        source_format
      ) VALUES (
        v_import_id,
        coalesce((v_rec->>'section')::public.gstr2b_section, 'b2b'::public.gstr2b_section),
        upper(v_rec->>'supplier_gstin'),
        v_rec->>'supplier_name',
        v_rec->>'doc_no',
        upper(v_rec->>'doc_no_norm'),
        (v_rec->>'doc_date')::date,
        coalesce(v_rec->>'doc_type', 'INV'),
        coalesce((v_rec->>'taxable_value')::numeric, 0),
        coalesce((v_rec->>'cgst')::numeric, 0),
        coalesce((v_rec->>'sgst')::numeric, 0),
        coalesce((v_rec->>'igst')::numeric, 0),
        coalesce((v_rec->>'cess')::numeric, 0),
        coalesce((v_rec->>'itc_available')::boolean, true),
        v_rec->>'itc_reason',
        coalesce((v_rec->>'ims_action')::public.ims_action, 'none'::public.ims_action),
        nullif(upper(v_rec->>'recipient_gstin'), ''),
        (v_rec->>'supplier_filing_date')::date,
        coalesce((v_rec->>'is_credit_note')::boolean, false),
        coalesce(v_rec->>'source_format', 'json')
      )
      ON CONFLICT (import_id, section, supplier_gstin, doc_no_norm)
      DO UPDATE SET
        taxable_value = excluded.taxable_value,
        cgst = excluded.cgst,
        sgst = excluded.sgst,
        igst = excluded.igst,
        cess = excluded.cess,
        updated_at = clock_timestamp();
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'import_id', v_import_id,
    'record_count', v_record_count,
    'is_recompute', v_is_recompute,
    'return_period_fp', p_return_period_fp,
    'file_hash', p_file_hash
  );
END;
$$;

REVOKE ALL ON FUNCTION public.import_gstr2b_batch(uuid, text, text, timestamptz, jsonb, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.import_gstr2b_batch(uuid, text, text, timestamptz, jsonb, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.run_reconciliation(
  p_client_id uuid,
  p_period_fp text,
  p_import_id uuid DEFAULT NULL,
  p_results jsonb DEFAULT '[]'::jsonb,
  p_counts jsonb DEFAULT '{}'::jsonb,
  p_total_itc_at_risk numeric DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_client_firm_id uuid;
  v_run_id uuid;
  v_rec jsonb;
  v_inserted_count integer := 0;
  v_user_id uuid;
  v_caller_role text;
  v_inv_id uuid;
  v_gstr2b_rec_id uuid;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED: Authenticated user required to run reconciliation.';
  END IF;

  SELECT c.firm_id
  INTO v_client_firm_id
  FROM public.clients c
  WHERE c.id = p_client_id
    AND c.deleted_at IS NULL;

  IF v_client_firm_id IS NULL THEN
    RAISE EXCEPTION 'CLIENT_NOT_FOUND: Client % does not exist or has been deleted.', p_client_id;
  END IF;

  SELECT fm.role
  INTO v_caller_role
  FROM public.firm_members fm
  WHERE fm.firm_id = v_client_firm_id
    AND fm.user_id = v_user_id
    AND fm.deleted_at IS NULL;

  IF v_caller_role IS NULL OR v_caller_role NOT IN ('admin', 'staff') THEN
    RAISE EXCEPTION 'ACCESS_DENIED: Only firm staff or admins may run reconciliation.';
  END IF;

  -- Verify GSTR-2B import belongs to target client/firm
  IF p_import_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.gstr2b_imports gi
      WHERE gi.id = p_import_id
        AND gi.client_id = p_client_id
        AND gi.firm_id = v_client_firm_id
        AND gi.deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'INVALID_IMPORT_TENANCY: Import % does not belong to client %', p_import_id, p_client_id
        USING errcode = '42501';
    END IF;
  END IF;

  UPDATE public.reconciliation_runs
  SET status = 'superseded',
      updated_at = clock_timestamp()
  WHERE client_id = p_client_id
    AND period_fp = p_period_fp
    AND status IN ('completed', 'started')
    AND deleted_at IS NULL;

  INSERT INTO public.reconciliation_runs (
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
  ) VALUES (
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
  RETURNING id INTO v_run_id;

  IF p_results IS NOT NULL AND jsonb_typeof(p_results) = 'array' THEN
    FOR v_rec IN SELECT * FROM jsonb_array_elements(p_results)
    LOOP
      v_inv_id := nullif(v_rec->>'invoice_id', '')::uuid;
      v_gstr2b_rec_id := nullif(v_rec->>'gstr2b_record_id', '')::uuid;

      IF v_inv_id IS NOT NULL THEN
        IF NOT EXISTS (
          SELECT 1
          FROM public.invoices inv
          WHERE inv.id = v_inv_id
            AND inv.client_id = p_client_id
            AND inv.firm_id = v_client_firm_id
            AND inv.deleted_at IS NULL
        ) THEN
          RAISE EXCEPTION 'INVALID_INVOICE_TENANCY: Invoice % does not belong to client %', v_inv_id, p_client_id
            USING errcode = '42501';
        END IF;
      END IF;

      IF v_gstr2b_rec_id IS NOT NULL THEN
        IF NOT EXISTS (
          SELECT 1
          FROM public.gstr2b_records gr
          JOIN public.gstr2b_imports gi ON gi.id = gr.import_id
          WHERE gr.id = v_gstr2b_rec_id
            AND gr.deleted_at IS NULL
            AND gi.deleted_at IS NULL
            AND gi.client_id = p_client_id
            AND gi.firm_id = v_client_firm_id
            AND (p_import_id IS NULL OR gr.import_id = p_import_id)
        ) THEN
          RAISE EXCEPTION 'INVALID_GSTR2B_RECORD_TENANCY: Record % does not belong to client %', v_gstr2b_rec_id, p_client_id
            USING errcode = '42501';
        END IF;
      END IF;

      INSERT INTO public.reconciliation_results (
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
      ) VALUES (
        v_run_id,
        v_inv_id,
        v_gstr2b_rec_id,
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
    END LOOP;
  END IF;

  INSERT INTO public.audit_events (
    firm_id,
    client_id,
    actor_id,
    action,
    entity,
    entity_id,
    payload,
    payload_hash
  ) VALUES (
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

  RETURN jsonb_build_object(
    'success', true,
    'run_id', v_run_id,
    'inserted_count', v_inserted_count,
    'total_itc_at_risk', p_total_itc_at_risk,
    'period_fp', p_period_fp
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.run_reconciliation(uuid, text, uuid, jsonb, jsonb, numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.run_reconciliation(uuid, text, uuid, jsonb, jsonb, numeric) TO authenticated;

-- ============================================================================
-- 8. [LOW-2] Normalize Whitespace in peek_client_invite(text)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.peek_client_invite(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_token text;
  v_hash text;
  v_result jsonb;
BEGIN
  v_token := nullif(trim(coalesce(p_token, '')), '');
  IF v_token IS NULL THEN
    RETURN NULL;
  END IF;

  v_hash := encode(extensions.digest(lower(v_token), 'sha256'), 'hex');

  SELECT jsonb_build_object(
    'client_name', coalesce(c.trade_name, c.legal_name),
    'firm_name', f.name,
    'client_id', c.id,
    'firm_id', f.id,
    'expires_at', ci.expires_at
  ) INTO v_result
  FROM public.client_invites ci
  JOIN public.clients c ON c.id = ci.client_id AND c.firm_id = ci.firm_id
  JOIN public.firms f ON f.id = ci.firm_id
  WHERE ci.token_hash = v_hash
    AND ci.expires_at > clock_timestamp()
    AND ci.accepted_at IS NULL
    AND ci.deleted_at IS NULL
    AND c.deleted_at IS NULL
    AND f.deleted_at IS NULL;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.peek_client_invite(text) FROM public, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.peek_client_invite(text) TO authenticated, service_role;
