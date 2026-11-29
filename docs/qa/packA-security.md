# Fix Pack A — Security Attack Review (Reviewer R2)

**Date:** 2026-11-12  
**Target Repository:** `c:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main`  
**Audit Mode:** Read-only code, RLS, storage policy, route, and migration (`000`–`179`, specifically Fix Pack A `175`–`179`) security attack review.  
**Live DB / Docker Checks (`supabase db reset`, pgTAP, realdb integration tests):** **NOT RUN (Docker unavailable)** — see [packA-baseline.md](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/qa/packA-baseline.md).

---

## Executive Summary

| Audit Surface | Verdict | Findings |
| --- | --- | --- |
| 1. Unauthenticated (`anon`) Access & Table Grants | **PASS (with 1 LOW note)** | 0 Critical/High/Medium; 1 Low (`extraction_runs` lacks explicit table-level `REVOKE ALL FROM public, anon`). |
| 2. Client Owner (`owner`) Privilege Escalation | **FAIL (CRITICAL + HIGH)** | **1 Critical** (direct `documents` `INSERT`/`UPDATE` RLS allows cross-tenant `storage_path`/`sha256` hijacking into `service_role` worker & `extraction_cache` leak), **2 High** (`complete_owner_photo_resend` lacks status/kind guards; `deleteDocument` / `documents_update` / `documents_storage_delete` allow post-approval deletion/mutation). |
| 3. Cross-Tenant (Firm B vs Firm A) Isolation | **FAIL (CRITICAL + MEDIUM)** | Covered by **Critical-1** (firm staff can also set cross-tenant `documents.storage_path`/`sha256` into worker), **1 Medium** (`run_reconciliation` & `import_gstr2b_batch` lack ownership checks on `p_import_id`, `invoice_id`, `gstr2b_record_id`, `p_document_id`), **1 Low** (`documents` storage `SELECT`/`INSERT` regex/client check). |
| 4. CRON / Worker Route (`/api/extraction/run`) | **PASS** | 0 findings. `POST`-only, fail-closed on empty `CRON_SECRET` in all envs, SHA-256 + `timingSafeEqual`. |
| 5. Invite Flow (`110`, `140`, `178`, `/invite/[token]`) | **PASS (with 1 LOW note)** | 0 Critical/High/Medium; 1 Low (minor `trim()` mismatch in `peek_client_invite` vs `accept_client_invite`, reflected JSX banner params, unbound `invited_email`). |
| 6. `SET search_path = ''` & Function Resolution (`110`–`179`) | **PASS** | 0 findings. All functions in `110`–`179` set `search_path = ''` and resolve schemas cleanly (`extensions.digest`, `pg_catalog.sha256`, `public.*`, `storage.*`). |
| 7. Un-audited Fallbacks / Direct Table Writes | **PASS on Fallbacks (1 MEDIUM state guard, 1 LOW audit gap)** | Zero fallback `.update()`/`.insert()` in `review/actions.ts` and `recon/run.ts`; **1 Medium** (missing terminal-status guards in review RPCs); **1 Low** (direct `documents`/`client_invites` writes lack `audit_events` trail). |

---

## Detailed Findings (Ordered by Severity)

### [CRITICAL-1] Cross-Tenant Document & `extraction_cache` Exfiltration + Upload Verification Bypass via `documents` RLS and Unvalidated Worker `storage_path`

- **Surfaces:** Surface 2 (Client Owner Privilege Escalation) & Surface 3 (Cross-Tenant Isolation)
- **Locations:**
  - `supabase/migrations/20261101000020_documents.sql:67-74` (`documents_insert` policy)
  - `supabase/migrations/20261101000140_security_fixes.sql:352-365` (`documents_update` policy)
  - `supabase/migrations/20261101000130_extraction.sql:95-147` (`claim_next_document`)
  - `src/server/extraction/pipeline.ts:214-274` (`processDocument`)
- **Attack Vector:**
  1. `documents_insert` (`20261101000020_documents.sql:67-74`) allows any authenticated `is_client_owner(client_id)` (for `kind in ('purchase_bill', 'sales_file')`) or `is_firm_member(firm_id)` to insert directly into `public.documents` via PostgREST without constraining `status = 'uploaded'`, `uploaded_by = auth.uid()`, or `storage_path` format.
  2. `documents_update` (`20261101000140_security_fixes.sql:352-365`) grants `is_client_owner(client_id)` and `is_firm_member(firm_id)` unrestricted `UPDATE` over all columns of `public.documents` (only `fk_documents_client_firm` binds `(client_id, firm_id)` to `clients`).
  3. Neither `claim_next_document()` (`20261101000130_extraction.sql:112-146`) nor `processDocument()` (`src/server/extraction/pipeline.ts:214-274`) verifies that `doc.kind = 'purchase_bill'` or that `doc.storage_path` matches `${doc.firm_id}/${doc.client_id}/${doc.id}`. Furthermore, `processDocument()` uses `createAdminClient()` (`service_role`, bypassing all DB and Storage RLS).
  4. **Exploitation:** An authenticated client `owner` (or a malicious staff member of Firm B) can directly `INSERT` or `UPDATE` a `public.documents` row for their own `client_id` with `status = 'queued'`, `extract_attempts = 0`, `storage_path = '<VictimFirmId>/<VictimClientId>/<VictimDocId>'`, and/or a target `sha256`. When the worker claims and processes the row:
     - **Storage exfiltration:** `supabase.storage.from('documents').download(doc.storage_path)` (`pipeline.ts:265-267`) runs as `service_role`, downloads the victim firm's private document, runs LLM extraction, and `complete_extraction()` writes all extracted supplier GSTIN/name, invoice numbers, dates, totals, and line items into `public.invoices`, `public.suppliers`, and `public.invoice_lines` under the attacker's `(firm_id, client_id)` — which the attacker can read via `invoices_select` / `suppliers_select` / `invoice_lines_select`.
     - **Cache exfiltration:** If the attacker supplies a known/guessed `sha256`, `pipeline.ts:248-261` reads `public.extraction_cache` as `service_role` and writes the cached victim invoice JSON into the attacker's `invoices` tables, bypassing `176_extraction_fixes.sql` cache restrictions.
     - **Verification & quota bypass:** Owners can set `status = 'queued'` or `'done'` directly, bypassing `confirmUpload()` byte-size, magic-byte MIME, SHA-256 verification, and `check_upload_quota`.
- **Minimal Fix Recommendation:**
  1. Add a table constraint on `public.documents` requiring `storage_path LIKE (firm_id::text || '/' || client_id::text || '/%')` (and for `kind = 'purchase_bill'`, `storage_path = firm_id::text || '/' || client_id::text || '/' || id::text`).
  2. Tighten `documents_insert` so client owners can only insert rows with `status = 'uploaded'`, `uploaded_by = auth.uid()`, `kind = 'purchase_bill'`, and `storage_path = firm_id::text || '/' || client_id::text || '/' || id::text`.
  3. Narrow `documents_update` (or revoke direct owner `UPDATE` in favor of a dedicated `soft_delete_owner_document(uuid)` RPC + `BEFORE UPDATE` trigger) so client owners cannot mutate `firm_id`, `client_id`, `kind`, `storage_path`, `sha256`, `size_bytes`, `mime_type`, `status`, or `extract_error`.
  4. In `claim_next_document()` and `processDocument()`, enforce `kind = 'purchase_bill'` and reject any row where `storage_path !== ${firm_id}/${client_id}/${id}` (and scope `extraction_cache` or verify real uploaded bytes match `sha256` on first firm ingestion).

---

### [HIGH-1] `complete_owner_photo_resend` Lacks Status & Kind Guards (Soft-Deletion of Approved Bills / Non-Bill Files)

- **Surface:** Surface 2 (Client Owner Privilege Escalation)
- **Location:** `supabase/migrations/20261101000177_review_fixes.sql:531-648` (specifically lines `559-610`)
- **Attack Vector:**
  - `complete_owner_photo_resend(p_client_id, p_original_document_id, p_replacement_document_id, p_owner_note)` fetches `status` into `v_orig` (line `559`) and `v_repl` (line `572`), **but never validates either `status` or `kind`**.
  - An authenticated client `owner` calling the RPC directly can pass an already-approved bill (`status = 'done'`), an in-review bill (`'needs_review'`/`'draft'`), or a `kind = 'gstr2b_file'` / `'sales_file'` document as `p_original_document_id` and soft-delete it (`deleted_at = clock_timestamp()`, lines `605-609`).
  - Similarly, `p_replacement_document_id` can reference an unconfirmed `'uploaded'` or `'failed'` document, and `p_owner_note` has no SQL-level length cap (Zod caps at 1000 chars only in the Server Action `src/lib/review/schema.ts:103`). Also, when called by a firm member (`is_firm_member(v_orig.firm_id)`), active `clients.deleted_at IS NULL` is not explicitly checked.
- **Minimal Fix Recommendation:**
  - Select `kind` alongside `status` for `v_orig` and `v_repl`.
  - Enforce `v_orig.kind = 'purchase_bill'` and `v_orig.status IN ('failed', 'needs_review')`.
  - Enforce `v_repl.kind = 'purchase_bill'` and `v_repl.status IN ('queued', 'processing', 'draft', 'needs_review', 'done')`.
  - Verify active client (`exists (select 1 from public.clients c where c.id = p_client_id and c.deleted_at is null)`) and `length(v_note) <= 1000` when `v_note IS NOT NULL`.

---

### [HIGH-2] Client Owners Can Soft-Delete or Delete Storage Objects of Approved/Confirmed Documents

- **Surfaces:** Surface 2 (Client Owner Privilege Escalation) & Surface 7 (Direct Table Writes)
- **Locations:**
  - `src/lib/uploads/actions.ts:715-777` (`deleteDocument`)
  - `supabase/migrations/20261101000140_security_fixes.sql:352-365` (`documents_update`) & `371-408` (`documents_storage_delete`)
- **Attack Vector:**
  - Unlike `discardUpload` (`src/lib/uploads/actions.ts:649`, which enforces `status === 'uploaded' || status === 'failed'`), `deleteDocument` (`src/lib/uploads/actions.ts:715-777`) performs a direct `.from('documents').update({ deleted_at })` for any document accessible to the owner, with **no `status` or `kind` check**.
  - Additionally, `documents_storage_delete` (`20261101000140_security_fixes.sql:371-408`) allows `is_client_owner` to delete objects in `'documents'` storage matching their `owner` / `uploaded_by` **even when the corresponding `public.documents` row is `'queued'`, `'needs_review'`, or `'done'` (approved for GST filing)**, permanently destroying evidentiary bill images/PDFs linked to active `public.invoices`.
- **Minimal Fix Recommendation:**
  - In `deleteDocument()` (`src/lib/uploads/actions.ts`), reject client owners (or all users) if `doc.status !== 'uploaded' && doc.status !== 'failed'` or `doc.kind !== 'purchase_bill'`.
  - In `documents_storage_delete` (`140_security_fixes.sql`), require for `is_client_owner` that the linked `public.documents` row has `d.status in ('uploaded', 'failed')` (or `not exists` when cleaning orphaned unconfirmed uploads).

---

### [MEDIUM-1] Cross-Tenant Foreign-Key Linkage & UUID Existence Oracle in `run_reconciliation` and `import_gstr2b_batch`

- **Surface:** Surface 3 (Cross-Tenant Isolation)
- **Locations:**
  - `supabase/migrations/20261101000175_recon_fixes.sql:81-145` (`run_reconciliation`)
  - `supabase/migrations/20261101000160_rules_import.sql:141-164` (`import_gstr2b_batch`)
  - `src/lib/recon/run.ts:54-99` (`startReconciliationRun`)
- **Attack Vector:**
  - `run_reconciliation` verifies `p_client_id` and that the caller is `'admin'`/`'staff'` of `v_client_firm_id`, but inserts `p_import_id`, `(v_rec->>'invoice_id')::uuid`, and `(v_rec->>'gstr2b_record_id')::uuid` without checking that those foreign keys belong to `(v_client_firm_id, p_client_id)` and `deleted_at IS NULL`.
  - `import_gstr2b_batch` inserts `p_document_id` into `gstr2b_imports.document_id` without checking that `p_document_id` belongs to `(v_firm_id, p_client_id)` and `deleted_at IS NULL`.
  - While PostgREST `SELECT` RLS on `invoices` / `gstr2b_records` / `documents` prevents Firm B from directly reading Firm A's joined row columns, Firm B staff can: (1) use FK violation `23503` vs success as a **UUID existence oracle** across firms, and (2) corrupt tenant linkage (`reconciliation_results` / `gstr2b_imports` pointing at another firm's records, affecting `ON DELETE CASCADE` and future `service_role` filing exports).
  - Additionally, in `src/lib/recon/run.ts:54-99`, if an explicit `options.importId` from another client *within the same firm* is passed, `gstr2b_records` RLS allows reading it without verifying `gstr2b_imports.client_id === clientId`.
- **Minimal Fix Recommendation:**
  - In `run_reconciliation`, assert: (a) if `p_import_id IS NOT NULL`, `EXISTS (SELECT 1 FROM public.gstr2b_imports i WHERE i.id = p_import_id AND i.firm_id = v_client_firm_id AND i.client_id = p_client_id AND i.deleted_at IS NULL)`; (b) every non-null `invoice_id` belongs to `(v_client_firm_id, p_client_id)` (`deleted_at IS NULL`); and (c) every non-null `gstr2b_record_id` joins to `gstr2b_imports` for `(v_client_firm_id, p_client_id)` (`deleted_at IS NULL`).
  - In `import_gstr2b_batch`, assert `p_document_id IS NULL` or `EXISTS (SELECT 1 FROM public.documents d WHERE d.id = p_document_id AND d.firm_id = v_firm_id AND d.client_id = p_client_id AND d.deleted_at IS NULL)`.
  - In `startReconciliationRun` (`src/lib/recon/run.ts:54-88`), validate `options.importId` against `gstr2b_imports` with `.eq('client_id', clientId)`.

---

### [MEDIUM-2] Missing Terminal-State Guards in Review RPCs (`save_invoice_edits`, `approve_invoice`, `reject_invoice`)

- **Surfaces:** Surface 2 / Surface 7 (Business-Logic & State Integrity)
- **Locations:**
  - `supabase/migrations/20261101000150_review.sql:34-129` (`approve_invoice`)
  - `supabase/migrations/20261101000177_review_fixes.sql:18-409` (`save_invoice_edits`), `419-520` (`reject_invoice`)
- **Attack Vector:**
  - None of the three review RPCs validate `v_inv.status` before transitioning. Any firm staff member calling the RPC directly (or with a matching `version`) can edit an already `'approved'` or `'rejected'` invoice and revert its status to `'draft'`/`'needs_review'` via `save_invoice_edits` (`177:71-75`), approve an already `'rejected'` invoice (`150:72-78`), or reject an already `'approved'` invoice (`177:464-480`), potentially desynchronizing completed reconciliation runs (`run_reconciliation` reconciles `'approved'` invoices).
- **Minimal Fix Recommendation:**
  - Enforce `v_inv.status IN ('draft', 'needs_review')` in `save_invoice_edits`, `approve_invoice`, and `reject_invoice` (unless an explicit audited reopen transition is intended).

---

### [LOW-1] `extraction_runs` Lacks Explicit Table-Level `REVOKE ALL FROM public, anon` & Write Revocation

- **Surface:** Surface 1 (Unauthenticated `anon` Access & Table Grants)
- **Locations:**
  - `supabase/migrations/20261101000130_extraction.sql:63-72`
  - `supabase/migrations/20261101000176_extraction_fixes.sql:9-13`
- **Details:** `176_extraction_fixes.sql:11-13` hardened `public.extraction_cache` with `REVOKE ALL ON public.extraction_cache FROM public, anon, authenticated; GRANT ALL ... TO service_role;`, but did not apply explicit table-level `REVOKE` statements to `public.extraction_runs`. Although RLS is enabled with 0 write policies and `"extraction_runs_select"` uses `public.is_firm_member(firm_id)` (which returns `false` for `anon`), table-level default privileges in Supabase `public` schema are not explicitly revoked from `public`/`anon`, and the policy omits `TO authenticated`. (Note: `"extraction_runs_select"` intentionally allows active firm members — both `admin` and `staff` — to read telemetry per `extraction.realdb.test.ts:30`.)
- **Minimal Fix Recommendation:** Add `REVOKE ALL ON public.extraction_runs FROM public, anon; REVOKE INSERT, UPDATE, DELETE ON public.extraction_runs FROM authenticated; GRANT SELECT ON public.extraction_runs TO authenticated;` and scope `"extraction_runs_select"` `TO authenticated`.

---

### [LOW-2] Invite Flow Minor Hardening Observations (`peek_client_invite` `trim()`, Reflected URL Copy, Unbound Email)

- **Surface:** Surface 5 (Invite Flow)
- **Locations:**
  - `supabase/migrations/20261101000140_security_fixes.sql:254` (`peek_client_invite`)
  - `supabase/migrations/20261101000178_invite_fixes.sql:6, 26` (`accept_client_invite`)
  - `src/app/(auth)/invite/[token]/page.tsx:117-125, 223, 257`
  - `src/app/(auth)/invite/[token]/actions.ts:101`
- **Details:**
  1. `accept_client_invite` hashes `lower(trim(p_token))` (`178:26`), while `peek_client_invite` hashes `lower(p_token)` without `trim()` (`140:254`). (Mitigated in Next.js by `TOKEN_REGEX = /^[0-9a-f]{64}$/i`.)
  2. `invite/[token]/page.tsx:117-125, 223, 257` renders `searchParams.error` and `searchParams.message` (when `step=2&email=...`) directly in JSX. React escapes text safely (no XSS), but a crafted link on a valid invite token can spoof banner copy.
  3. `public.client_invites` has no `invited_email` column (`178:6`) and `sendInviteOtp` sets `shouldCreateUser: true` (`actions.ts:101`): any holder of the 256-bit invite URL can onboard with any email address.
- **Minimal Fix Recommendation:** Add `trim(p_token)` in `peek_client_invite`, map `error`/`message` query params via an allowlisted enum/message map instead of arbitrary reflected strings, and optionally store/verify `invited_email` (case-insensitive) if invites should be email-bound.

---

### [LOW-3] Un-audited Direct Table Mutations on `documents` & `client_invites` (Missing `audit_events` Coverage)

- **Surface:** Surface 7 (Un-audited Fallbacks / Direct Table Writes)
- **Locations:**
  - `src/lib/gstr2b/import.ts:391-411` (`importGstr2bFileDirect`)
  - `src/lib/uploads/actions.ts:275-288, 314, 681-686, 753-758` (`prepareUploads`, `discardUpload`, `deleteDocument`)
  - `src/lib/clients/invite-actions.ts:234-237` (`revokeClientInviteAction`)
  - `supabase/migrations/20261101000090_audit_alerts.sql:344-373` (audit triggers only on `clients`, `invoices`, `return_drafts`, `reconciliation_results`)
  - `supabase/migrations/20261101000160_rules_import.sql:71-233` (`import_gstr2b_batch`)
- **Details:** Review and reconciliation actions (`src/lib/review/actions.ts`, `src/lib/recon/run.ts`) strictly call RPCs with **zero** direct `.update()`/`.insert()` fallbacks. However, `public.documents`, `public.gstr2b_imports`, and `public.client_invites` have no `audit_entity_change` triggers, and `import_gstr2b_batch`, `deleteDocument`, `discardUpload`, and `revokeClientInviteAction` do not write `audit_events` rows. Also, `importGstr2bFileDirect` (`src/lib/gstr2b/import.ts:409-411`) ignores `docInsertErr`, potentially leaving an unreferenced raw file in `'imports'` storage.
- **Minimal Fix Recommendation:** Add `audit_events` inserts to `import_gstr2b_batch` and a soft-delete document RPC (replacing direct `.update({ deleted_at })` in `deleteDocument`/`discardUpload`), or attach `trg_audit_documents` / `trg_audit_client_invites` triggers.

---

### [LOW-4] Loose `{36}` Regex & Missing Client Check for Firm Members in `'documents'` Storage `SELECT`/`INSERT`

- **Surface:** Surface 3 (Cross-Tenant Isolation / Storage Policies)
- **Locations:** `supabase/migrations/20261101000020_documents.sql:104-150`, documented in `supabase/migrations/20261101000140_security_fixes.sql:367-370`.
- **Details:** `documents_storage_select` and `documents_storage_insert` use `name ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/'` (kept intentionally in `140` for pgTAP fixture path compatibility). A malformed 36-char segment containing non-UUID hyphen placement causes `(storage.foldername(name))[1]::uuid` to raise `22P02` instead of cleanly evaluating `false`, and firm members are checked only against `folder[1]` (`firm_id`) without verifying `folder[2]` belongs to an active client of that firm (`179_imports_bucket.sql` enforces both). Cross-firm isolation itself remains intact.
- **Minimal Fix Recommendation:** Once pgTAP fixtures use canonical RFC-4122 UUID segments, align `documents_storage_select`/`insert` with the strict UUID regex and active-client check used in `20261101000179_imports_bucket.sql`.

---

## PASS Verification Matrix

### 1. Unauthenticated (`anon`) Access & Grants

| Target | Result | Evidence |
| --- | --- | --- |
| `public.approve_invoice(uuid, integer)` | **PASS** | `20261101000150_review.sql:476-477` (`REVOKE EXECUTE ... FROM public, anon; GRANT ... TO authenticated, service_role;`) |
| `public.reject_invoice(uuid, text, integer)` | **PASS** | `20261101000177_review_fixes.sql:417, 659-660` (old 2-arg signature dropped; 3-arg revoked from `public, anon`) |
| `public.save_invoice_edits(uuid, jsonb, integer)` | **PASS** | `20261101000177_review_fixes.sql:656-657` (`REVOKE EXECUTE ... FROM public, anon`) |
| `approveCleanBatch` Server Action | **PASS** | `src/lib/review/actions.ts:646-652` (protected by `requireFirmRole('staff')` + calls `approve_invoice`) |
| `public.complete_owner_photo_resend(uuid, uuid, uuid, text)` | **PASS** | `20261101000177_review_fixes.sql:662-663` (`REVOKE EXECUTE ... FROM public, anon`, `auth.uid() IS NULL` guard at line `549`) |
| `public.claim_next_document()`, `complete_extraction(...)`, `fail_extraction(...)` | **PASS** | `20261101000130_extraction.sql:524-530` & `20261101000176_extraction_fixes.sql:336-342` (`REVOKE ... FROM public, anon, authenticated; GRANT ... TO service_role;`) |
| `public.run_reconciliation(6 args)` & `public.set_user_decision(3 args)` | **PASS** | `20261101000175_recon_fixes.sql:194-195, 311-312` (`REVOKE ... FROM public, anon; GRANT ... TO authenticated;`) |
| `public.import_gstr2b_batch(6 args)` | **PASS** | `20261101000160_rules_import.sql:235-236` (`REVOKE ALL ... FROM public, anon; GRANT ... TO authenticated, service_role;`) |
| `public.peek_client_invite(text)` & `public.accept_client_invite(text)` | **PASS** | `20261101000140_security_fixes.sql:302-306`, `20261101000178_invite_fixes.sql:64-65` (`REVOKE ALL ... FROM public, anon, authenticated, service_role; GRANT ... TO authenticated[, service_role];`) |
| `create_firm_with_admin`, `create_client_invite`, `check_upload_quota`, `cleanup_stale_uploads`, `confirm_document_upload`, `fail_document_upload` | **PASS** | `20261101000140_security_fixes.sql:296-318` (all revoked from `public, anon`) |
| 5 RLS Helpers (`is_firm_member`, `is_firm_admin`, `has_client_access`, `is_client_owner`, `is_platform_admin`) | **PASS** | `20261101000000_base.sql:148-163`, `20261101000140_security_fixes.sql:14-129, 280-291` (kept `public`-callable for RLS `anon` queries; all short-circuit `false` when `auth.uid() IS NULL`) |
| `public.extraction_cache` RLS & Grants | **PASS** | `20261101000130_extraction.sql:87` (RLS enabled, 0 policies) & `20261101000176_extraction_fixes.sql:11-13` (`REVOKE ALL ... FROM public, anon, authenticated; GRANT ALL ... TO service_role;`) |

### 2. Client Owner (`owner`) Role Boundaries Verified Safe

| Capability Tested Against `owner` | Result | Evidence |
| --- | --- | --- |
| Edit/approve/reject invoices (`save_invoice_edits`, `approve_invoice`, `reject_invoice`, `approveCleanBatch`) | **PASS** | All RPCs check `public.is_firm_member(v_inv.firm_id)` (`150:61`, `177:60, 453`), which queries `firm_members` (never `client_access`); `approveCleanBatch` checks `requireFirmRole('staff')` (`src/lib/review/actions.ts:652`). |
| Direct mutations on `invoices`, `invoice_lines`, `suppliers`, `extraction_fields` | **PASS** | RLS `INSERT`/`UPDATE`/`DELETE` policies require `is_firm_member` / `is_firm_admin` / `is_platform_admin` (`030_purchases.sql:47-360`, `040_extraction.sql:74-131`). |
| Run reconciliation / set IMS decisions (`run_reconciliation`, `set_user_decision`, `reconciliation_*` RLS) | **PASS** | RPCs explicitly check `firm_members.role IN ('admin', 'staff')` (`175_recon_fixes.sql:60-69, 248-257`); RLS write policies require `is_firm_member` (`060_reconciliation.sql:107-215`). |
| Import GSTR-2B or write/read `'imports'` storage bucket | **PASS** | `import_gstr2b_batch` checks `is_firm_member(v_firm_id)` (`160:102`); `'imports'` bucket policies require `is_firm_member` / `is_firm_admin` (`179_imports_bucket.sql:27-130`); `gstr2b_*` RLS denies `owner` even `SELECT` (`050:95-188`). |

### 3. CRON / Worker Route (`/api/extraction/run/route.ts`)

| Check | Result | Evidence |
| --- | --- | --- |
| HTTP methods allowed | **PASS** | Only `export async function POST` (`src/app/api/extraction/run/route.ts:19`); `GET` and other methods return Next.js `405`. |
| Missing/empty `CRON_SECRET` fail-closed (prod & non-prod) | **PASS** | Lines `20-27`: if `!cronSecret`, returns `401` in all environments (`development`, `test`, `production`). |
| Timing-safe secret comparison | **PASS** | Lines `5-9, 36`: SHA-256 digests of `provided` and `expected` compared with `crypto.timingSafeEqual` (fixed 32-byte buffers, no length leak). |
| Error response hygiene | **PASS** | Lines `55-65`: logs error message server-side and returns generic `500` JSON without stack traces or env values. |

### 4. Invite Flow & Open Redirects

| Check | Result | Evidence |
| --- | --- | --- |
| Soft-deleted client / firm blocked in `peek_client_invite` & `accept_client_invite` | **PASS** | `140_security_fixes.sql:270-271` & `178_invite_fixes.sql:37-38` (`c.deleted_at is null and f.deleted_at is null`, `c.firm_id = ci.firm_id`). |
| Single-use atomic locking & expiry | **PASS** | `178_invite_fixes.sql:34-39, 52-55` (`ci.expires_at > clock_timestamp()`, `ci.accepted_at is null`, `for update of ci`). |
| Cryptographic token entropy & hashing | **PASS** | `100_invites.sql:139-140` (`extensions.gen_random_bytes(32)` -> 256 bits / 64 hex chars, stored as SHA-256 `token_hash`); `src/lib/auth/invite-token.ts:4` (`TOKEN_REGEX`). |
| Open redirects (`next`, `redirect`, `/invite/[token]`, `/login`, proxy) | **PASS** | `src/lib/auth/redirect.ts:115-164` (`getValidRedirect` blocks protocol-relative, backslash, `javascript:`, control chars, dot-segment bypasses); `/invite/[token]/actions.ts:202, 214-275` hardcodes `/portal`, `/login`, or `/invite/${cleanToken}?...` after `isValidInviteToken`. |

### 5. `SET search_path = ''` & Schema Resolution (`110`–`179`)

| Migration | Functions Verified | Resolution Notes | Result |
| --- | --- | --- | --- |
| `110_client_support.sql` | `check_client_archive_permission()` | `public.is_firm_admin`, `public.is_platform_admin` | **PASS** |
| `120_uploads.sql` | `confirm_document_upload`, `fail_document_upload` | `auth.uid`, `public.*`, `storage.objects`, `pg_catalog` built-ins | **PASS** |
| `130_extraction.sql` | `claim_next_document`, `fail_extraction` | `public.*`, `public.doc_status`, `pg_catalog` built-ins | **PASS** |
| `140_security_fixes.sql` | `is_firm_member`, `is_firm_admin`, `has_client_access`, `is_client_owner`, `check_upload_quota`, `cleanup_stale_uploads`, `peek_client_invite` | `auth.*`, `public.*`, `extensions.digest`, `pg_catalog` built-ins | **PASS** |
| `150_review.sql` | `approve_invoice` | `public.*`, `auth.uid`, `pg_catalog.sha256(bytea)`, `clock_timestamp` | **PASS** |
| `160_rules_import.sql` | `import_gstr2b_batch` | `public.*`, `public.gstr2b_section`, `public.ims_action`, `auth.uid` | **PASS** |
| `175_recon_fixes.sql` | `run_reconciliation`, `set_user_decision` | Fixed `170`'s unqualified `digest` -> `extensions.digest` & `uuid` `entity_id` (`lines 165, 176, 279, 297`) | **PASS** |
| `176_extraction_fixes.sql` | `complete_extraction` | `public.*`, `public.inv_status`/`doc_status`/`inv_source`/`itc_state`, `pg_catalog` built-ins | **PASS** |
| `177_review_fixes.sql` | `save_invoice_edits`, `reject_invoice`, `complete_owner_photo_resend` | `public.*`, `public.inv_status`, `auth.uid`, `pg_catalog.sha256(bytea)`, `pg_catalog` string/agg functions | **PASS** |
| `178_invite_fixes.sql` | `accept_client_invite` | `public.*`, `auth.uid`, `extensions.digest` | **PASS** |
| `179_imports_bucket.sql` | `'imports'` storage policies | `public.is_*`, `storage.foldername`, `public.clients` | **PASS** |

### 6. Un-audited Fallback Check in Application Actions

| File | Result | Notes |
| --- | --- | --- |
| `src/lib/review/actions.ts` (`saveEdits`, `approve`, `reject`, `approveCleanBatch`, `completeOwnerPhotoResend`) | **PASS** | All 5 mutations invoke their respective RPCs and strictly fail closed; zero `.update()` / `.insert()` fallbacks. |
| `src/lib/recon/run.ts` (`startReconciliationRun`, `setUserDecisionAction`) | **PASS** | Both mutations invoke `run_reconciliation` and `set_user_decision` RPCs only; zero direct write fallbacks. |
| `src/lib/gstr2b/import.ts` (`uploadAndImport`, `importGstr2bFileDirect`) | **PASS** (note: `gstr2b/actions.ts` does not exist) | Both invoke `import_gstr2b_batch` RPC for `gstr2b_imports`/`gstr2b_records`; `importGstr2bFileDirect` inserts `kind = 'gstr2b_file'` metadata into `public.documents` (`lines 391-411`, see **LOW-3**). |
| `src/lib/uploads/actions.ts` (`prepareUploads`, `confirmUpload`, `discardUpload`, `deleteDocument`) | **PARTIAL** | `confirmUpload` uses `confirm_document_upload` / `fail_document_upload` RPCs; `prepareUploads` inserts initial `'uploaded'` row; `deleteDocument` directly updates `deleted_at` without status check or audit trail (see **HIGH-2** & **LOW-3**). |
