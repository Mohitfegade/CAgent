-- ==============================================================================
-- Migration: 20261101000130_extraction.sql
-- Description: Automated Purchase Bill Extraction, Worker Queue Claims & Cache
-- ==============================================================================

-- ============================================================================
-- 1. Enum Adjustments
-- ============================================================================
-- Ensure public.doc_status supports 'draft' alongside 'needs_review' and 'done'
ALTER TYPE public.doc_status ADD VALUE IF NOT EXISTS 'draft';

-- ============================================================================
-- 2. Modify public.documents with Worker Tracking & Lock Columns
-- ============================================================================
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS extract_attempts integer NOT NULL DEFAULT 0;
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS extract_locked_at timestamp with time zone;
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS extract_started_at timestamp with time zone;
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS extract_finished_at timestamp with time zone;
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS extract_error text;

COMMENT ON COLUMN public.documents.extract_attempts IS 'Number of times extraction has been attempted for this document (max 3).';
COMMENT ON COLUMN public.documents.extract_locked_at IS 'Timestamp when an extraction worker claimed this document; expired after 10m.';
COMMENT ON COLUMN public.documents.extract_started_at IS 'Timestamp when the first extraction attempt began.';
COMMENT ON COLUMN public.documents.extract_finished_at IS 'Timestamp when extraction reached terminal state (draft, needs_review, or failed).';
COMMENT ON COLUMN public.documents.extract_error IS 'Last recorded error message from extraction worker failure.';

-- Partial index for fast worker claim polling
CREATE INDEX IF NOT EXISTS idx_documents_claimable
  ON public.documents (status, extract_attempts, extract_locked_at)
  WHERE deleted_at IS NULL;

-- ============================================================================
-- 3. Modify public.invoices: Flags Column
-- ============================================================================
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS flags jsonb NOT NULL DEFAULT '[]'::jsonb;
COMMENT ON COLUMN public.invoices.flags IS 'Statutory and data-integrity validation flags identified during automated extraction.';

-- ============================================================================
-- 4. Create public.extraction_runs
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.extraction_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES public.firms(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  provider text NOT NULL,
  model text NOT NULL,
  tokens integer NOT NULL DEFAULT 0,
  latency_ms integer NOT NULL DEFAULT 0,
  cost_estimate_inr numeric(10,4) NOT NULL DEFAULT 0,
  outcome text NOT NULL CHECK (outcome IN ('success', 'failed', 'cached')),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT fk_extraction_runs_client_firm FOREIGN KEY (client_id, firm_id) REFERENCES public.clients(id, firm_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_extraction_runs_firm_id ON public.extraction_runs (firm_id);
CREATE INDEX IF NOT EXISTS idx_extraction_runs_client_id ON public.extraction_runs (client_id);
CREATE INDEX IF NOT EXISTS idx_extraction_runs_document_id ON public.extraction_runs (document_id);
CREATE INDEX IF NOT EXISTS idx_extraction_runs_created_at ON public.extraction_runs (created_at);

COMMENT ON TABLE public.extraction_runs IS 'Telemetry and audit trail for automated LLM extraction operations.';

ALTER TABLE public.extraction_runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "extraction_runs_select"
  ON public.extraction_runs
  FOR SELECT
  USING (
    public.is_firm_member(firm_id)
  );

GRANT SELECT ON public.extraction_runs TO authenticated;

-- ============================================================================
-- 5. Create public.extraction_cache
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.extraction_cache (
  sha256 text PRIMARY KEY,
  provider text NOT NULL,
  model text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.extraction_cache IS 'SHA-256 keyed cache of raw vision extraction payloads for deterministic idempotency.';

ALTER TABLE public.extraction_cache ENABLE ROW LEVEL SECURITY;
-- Zero policies defined: inaccessible to anon/authenticated, restricted to service-role

GRANT SELECT ON public.extraction_cache TO anon, authenticated;

-- ============================================================================
-- 6. RPC: claim_next_document()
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

COMMENT ON FUNCTION public.claim_next_document() IS
  'Claims the next queued or expired locked document using FOR UPDATE SKIP LOCKED for extraction worker processing.';

-- ============================================================================
-- 7. RPC: complete_extraction(p_document_id uuid, p_payload jsonb)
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
  v_invoice_no_norm := coalesce(
    nullif(trim(p_payload->'invoice'->>'invoice_no_norm'), ''),
    nullif(regexp_replace(lower(v_invoice_no), '[^a-z0-9]', '', 'g'), ''),
    'unknown'
  );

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

  v_taxable_value := coalesce((p_payload->'invoice'->>'taxable_value')::numeric(14,2), 0);
  v_cgst          := coalesce((p_payload->'invoice'->>'cgst')::numeric(14,2), 0);
  v_sgst          := coalesce((p_payload->'invoice'->>'sgst')::numeric(14,2), 0);
  v_igst          := coalesce((p_payload->'invoice'->>'igst')::numeric(14,2), 0);
  v_cess          := coalesce((p_payload->'invoice'->>'cess')::numeric(14,2), 0);
  v_round_off     := coalesce((p_payload->'invoice'->>'round_off')::numeric(14,2), 0);
  v_total         := coalesce((p_payload->'invoice'->>'total')::numeric(14,2), 0);
  v_flags         := coalesce(p_payload->'invoice'->'flags', p_payload->'flags', '[]'::jsonb);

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
      v_inv_status,
      'extracted'::public.inv_source,
      'eligible'::public.itc_state,
      v_period_fp,
      v_flags
    )
    RETURNING id INTO v_invoice_id;
  END IF;

  -- 4. Inserts lines into public.invoice_lines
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

  -- 5. Inserts fields into public.extraction_fields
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
        COALESCE(v_field_elem->>'final_value', v_field_elem->>'evidence_text'),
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

  -- 6. Updates public.documents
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

COMMENT ON FUNCTION public.complete_extraction(uuid, jsonb) IS
  'Atomically persists extracted supplier, invoice headers, line items, and audit fields, releasing document lock and updating status.';

-- ============================================================================
-- 8. RPC: fail_extraction(p_document_id uuid, p_reason text, p_retryable boolean)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.fail_extraction(
  p_document_id uuid,
  p_reason text,
  p_retryable boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_attempts integer;
BEGIN
  SELECT extract_attempts
  INTO v_attempts
  FROM public.documents
  WHERE id = p_document_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Document % not found or deleted', p_document_id;
  END IF;

  IF p_retryable IS TRUE AND COALESCE(v_attempts, 0) < 3 THEN
    UPDATE public.documents
    SET
      status = 'queued'::public.doc_status,
      extract_locked_at = NULL,
      extract_error = p_reason,
      updated_at = clock_timestamp()
    WHERE id = p_document_id;
  ELSE
    UPDATE public.documents
    SET
      status = 'failed'::public.doc_status,
      extract_locked_at = NULL,
      extract_finished_at = clock_timestamp(),
      extract_error = p_reason,
      updated_at = clock_timestamp()
    WHERE id = p_document_id;
  END IF;
END;
$$;

COMMENT ON FUNCTION public.fail_extraction(uuid, text, boolean) IS
  'Records an extraction failure, either requeuing if retryable and under attempt limit, or marking failed.';

-- ============================================================================
-- 9. Security Definer RPC Execution Privileges
-- ============================================================================
REVOKE EXECUTE ON FUNCTION public.claim_next_document() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.complete_extraction(uuid, jsonb) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fail_extraction(uuid, text, boolean) FROM public, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.claim_next_document() TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_extraction(uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.fail_extraction(uuid, text, boolean) TO service_role;
