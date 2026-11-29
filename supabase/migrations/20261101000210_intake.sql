-- Migration 210: Intake Associate Role, Document Source & Voice Notes Intake
-- Enums: document_source, transcript_status
-- Alter: public.firm_role (add 'intake'), public.documents (add source, owner_note)
-- Table: public.voice_notes
-- Storage bucket: voice (private, 5MB limit, audio MIME types)
-- RLS: Intake role permissions & strict isolation from invoices, recon, cases, exports

-- 1. ALTER TYPE firm_role ADD VALUE
-- In PostgreSQL, ALTER TYPE ... ADD VALUE must run outside a transaction block.
ALTER TYPE public.firm_role ADD VALUE IF NOT EXISTS 'intake';

-- 2. Enums
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'document_source') THEN
    CREATE TYPE public.document_source AS ENUM ('upload', 'camera', 'voice_note', 'cafe');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'transcript_status') THEN
    CREATE TYPE public.transcript_status AS ENUM ('pending', 'processing', 'completed', 'failed');
  END IF;
END;
$$;

-- 3. Alter public.documents
ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS source public.document_source NOT NULL DEFAULT 'upload';

ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS owner_note text;

COMMENT ON COLUMN public.documents.source IS 'Channel through which document entered system: direct upload, mobile camera snapshot, voice note attachment, or cyber cafe scanning terminal.';
COMMENT ON COLUMN public.documents.owner_note IS 'Communication note or clarification from client owner or accountant regarding bill processing.';

-- 4. Table: public.voice_notes
CREATE TABLE IF NOT EXISTS public.voice_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  firm_id uuid NOT NULL REFERENCES public.firms(id) ON DELETE CASCADE,
  language public.lang NOT NULL DEFAULT 'en',
  storage_path text NOT NULL,
  duration_seconds numeric(6, 2),
  transcript text,
  transcript_status public.transcript_status NOT NULL DEFAULT 'pending',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  deleted_at timestamptz
);

COMMENT ON TABLE public.voice_notes IS 'Voice notes recorded by clients or intake associates explaining receipts or bills. Notes for humans, never used for tax math.';
COMMENT ON COLUMN public.voice_notes.document_id IS 'Associated source document.';
COMMENT ON COLUMN public.voice_notes.client_id IS 'Client entity owning the document.';
COMMENT ON COLUMN public.voice_notes.firm_id IS 'Accounting firm servicing the client.';
COMMENT ON COLUMN public.voice_notes.language IS 'Language spoken in recording (en, hi, mr).';
COMMENT ON COLUMN public.voice_notes.storage_path IS 'Path in private voice bucket.';
COMMENT ON COLUMN public.voice_notes.duration_seconds IS 'Audio recording duration in seconds.';
COMMENT ON COLUMN public.voice_notes.transcript IS 'Untrusted transcription text for human reference only.';
COMMENT ON COLUMN public.voice_notes.transcript_status IS 'Transcription lifecycle status.';

-- Indexes
CREATE INDEX IF NOT EXISTS idx_voice_notes_document_id ON public.voice_notes (document_id);
CREATE INDEX IF NOT EXISTS idx_voice_notes_client_id ON public.voice_notes (client_id);
CREATE INDEX IF NOT EXISTS idx_voice_notes_firm_id ON public.voice_notes (firm_id);
CREATE INDEX IF NOT EXISTS idx_voice_notes_created_at ON public.voice_notes (created_at DESC);

-- Trigger for updated_at
DROP TRIGGER IF EXISTS trg_voice_notes_updated_at ON public.voice_notes;
CREATE TRIGGER trg_voice_notes_updated_at
  BEFORE UPDATE ON public.voice_notes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 5. Private Storage Bucket: voice
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'voice',
  'voice',
  false,
  5242880,
  ARRAY['audio/webm', 'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/wav', 'audio/x-wav']::text[]
)
ON CONFLICT (id) DO UPDATE
SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['audio/webm', 'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/wav', 'audio/x-wav']::text[];

-- Storage Policies for voice bucket
CREATE POLICY "voice_storage_select"
  ON storage.objects
  FOR SELECT
  USING (
    bucket_id = 'voice'
    AND (
      public.is_firm_member((storage.foldername(name))[2]::uuid)
      OR (storage.foldername(name))[4]::uuid IN (
        SELECT client_id FROM public.client_access WHERE user_id = auth.uid()
      )
      OR public.is_platform_admin()
    )
  );

CREATE POLICY "voice_storage_insert"
  ON storage.objects
  FOR INSERT
  WITH CHECK (
    bucket_id = 'voice'
    AND (
      public.is_firm_member((storage.foldername(name))[2]::uuid)
      OR (storage.foldername(name))[4]::uuid IN (
        SELECT client_id FROM public.client_access WHERE user_id = auth.uid()
      )
      OR public.is_platform_admin()
    )
  );

CREATE POLICY "voice_storage_delete"
  ON storage.objects
  FOR DELETE
  USING (
    bucket_id = 'voice'
    AND (
      public.is_firm_admin((storage.foldername(name))[2]::uuid)
      OR public.is_platform_admin()
    )
  );

-- 6. RLS for public.voice_notes
ALTER TABLE public.voice_notes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "voice_notes_select"
  ON public.voice_notes
  FOR SELECT
  USING (
    public.is_firm_member(firm_id)
    OR public.is_client_owner(client_id)
    OR public.is_platform_admin()
  );

CREATE POLICY "voice_notes_insert"
  ON public.voice_notes
  FOR INSERT
  WITH CHECK (
    public.is_firm_member(firm_id)
    OR public.is_client_owner(client_id)
    OR public.is_platform_admin()
  );

CREATE POLICY "voice_notes_update"
  ON public.voice_notes
  FOR UPDATE
  USING (
    public.is_firm_member(firm_id)
    OR public.is_platform_admin()
  )
  WITH CHECK (
    public.is_firm_member(firm_id)
    OR public.is_platform_admin()
  );

CREATE POLICY "voice_notes_delete"
  ON public.voice_notes
  FOR DELETE
  USING (
    public.is_firm_admin(firm_id)
    OR public.is_platform_admin()
  );

-- 7. Helper & Strict Role Isolation for Intake Role
CREATE OR REPLACE FUNCTION public.is_firm_staff_or_admin(firm uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1
    FROM public.firm_members
    WHERE firm_id = firm
      AND user_id = auth.uid()
      AND role IN ('admin', 'staff')
  );
END;
$$;

-- Invoices: restrict firm access to admin/staff only (intake excluded)
DROP POLICY IF EXISTS "invoices_select" ON public.invoices;
CREATE POLICY "invoices_select"
  ON public.invoices
  FOR SELECT
  USING (
    public.is_firm_staff_or_admin(firm_id)
    OR public.is_client_owner(client_id)
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS "invoices_insert" ON public.invoices;
CREATE POLICY "invoices_insert"
  ON public.invoices
  FOR INSERT
  WITH CHECK (
    public.is_firm_staff_or_admin(firm_id)
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS "invoices_update" ON public.invoices;
CREATE POLICY "invoices_update"
  ON public.invoices
  FOR UPDATE
  USING (
    public.is_firm_staff_or_admin(firm_id)
    OR public.is_platform_admin()
  )
  WITH CHECK (
    public.is_firm_staff_or_admin(firm_id)
    OR public.is_platform_admin()
  );

-- Reconciliation Runs: restrict to admin/staff only
DROP POLICY IF EXISTS "reconciliation_runs_select" ON public.reconciliation_runs;
CREATE POLICY "reconciliation_runs_select"
  ON public.reconciliation_runs
  FOR SELECT
  USING (
    public.is_firm_staff_or_admin(firm_id)
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS "reconciliation_runs_insert" ON public.reconciliation_runs;
CREATE POLICY "reconciliation_runs_insert"
  ON public.reconciliation_runs
  FOR INSERT
  WITH CHECK (
    public.is_firm_staff_or_admin(firm_id)
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS "reconciliation_runs_update" ON public.reconciliation_runs;
CREATE POLICY "reconciliation_runs_update"
  ON public.reconciliation_runs
  FOR UPDATE
  USING (
    public.is_firm_staff_or_admin(firm_id)
    OR public.is_platform_admin()
  )
  WITH CHECK (
    public.is_firm_staff_or_admin(firm_id)
    OR public.is_platform_admin()
  );

-- Reconciliation Results: restrict to admin/staff only
DROP POLICY IF EXISTS "reconciliation_results_select" ON public.reconciliation_results;
CREATE POLICY "reconciliation_results_select"
  ON public.reconciliation_results
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.reconciliation_runs r
      WHERE r.id = run_id
        AND (public.is_firm_staff_or_admin(r.firm_id) OR public.is_platform_admin())
    )
  );

-- Cases: restrict to admin/staff only
DROP POLICY IF EXISTS "cases_select" ON public.cases;
CREATE POLICY "cases_select"
  ON public.cases
  FOR SELECT
  USING (
    public.is_firm_staff_or_admin(firm_id)
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS "cases_insert" ON public.cases;
CREATE POLICY "cases_insert"
  ON public.cases
  FOR INSERT
  WITH CHECK (
    public.is_firm_staff_or_admin(firm_id)
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS "cases_update" ON public.cases;
CREATE POLICY "cases_update"
  ON public.cases
  FOR UPDATE
  USING (
    public.is_firm_staff_or_admin(firm_id)
    OR public.is_platform_admin()
  )
  WITH CHECK (
    public.is_firm_staff_or_admin(firm_id)
    OR public.is_platform_admin()
  );

-- Exports: restrict to admin/staff only
DROP POLICY IF EXISTS "exports_select" ON public.exports;
CREATE POLICY "exports_select"
  ON public.exports
  FOR SELECT
  USING (
    public.is_firm_staff_or_admin(firm_id)
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS "exports_insert" ON public.exports;
CREATE POLICY "exports_insert"
  ON public.exports
  FOR INSERT
  WITH CHECK (
    public.is_firm_staff_or_admin(firm_id)
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS "exports_update" ON public.exports;
CREATE POLICY "exports_update"
  ON public.exports
  FOR UPDATE
  USING (
    public.is_firm_staff_or_admin(firm_id)
    OR public.is_platform_admin()
  )
  WITH CHECK (
    public.is_firm_staff_or_admin(firm_id)
    OR public.is_platform_admin()
  );
