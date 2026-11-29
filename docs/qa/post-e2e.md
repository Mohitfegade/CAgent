# Post-Fix Audit Lane G: End-to-End Real-DB Flow & Pipeline Readiness

**Audit Date:** 2026-11-15  
**Audit Lane:** Lane G — End-to-End Real-DB Flow & Pipeline Readiness  
**Target File:** `docs/qa/post-e2e.md`  
**Host Environment:** Windows (PowerShell 5.1 / Node.js v24.19.2)  
**Project Root:** `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main`  
**Scope:** Verification of runtime environment (Docker/Supabase), code-level pipeline audit from Upload to Supplier Case Closure (Steps 1–6), unit/mock test coverage, and documentation of all remaining mocks, stubs, and gaps.

---

## 1. Runtime Environment & Docker Status Check

### Execution Results

| Check | Exact Command | Exit Code | Raw Command Output / Error Message | Status |
| :--- | :--- | :---: | :--- | :--- |
| Docker Process List | `docker ps` | `1` | `docker : The term 'docker' is not recognized as the name of a cmdlet, function, script file, or operable program. Check the spelling of the name, or if a path was included, verify that the path is correct and try again.` (`CommandNotFoundException`) | **NOT RUN / UNAVAILABLE** |
| Docker Version | `docker --version` | `1` | `docker : The term 'docker' is not recognized as the name of a cmdlet, function, script file, or operable program. Check the spelling of the name, or if a path was included, verify that the path is correct and try again.` (`CommandNotFoundException`) | **NOT RUN / UNAVAILABLE** |
| Podman Fallback | `podman --version` | `1` | `podman : The term 'podman' is not recognized as the name of a cmdlet, function, script file, or operable program.` (`CommandNotFoundException`) | **NOT RUN / UNAVAILABLE** |
| Local Supabase Probe | `probeLocalSupabase()` (`http://127.0.0.1:54321/rest/v1/`) | N/A | Probed with strict 300ms timeout: connection refused / endpoint unreachable. Returns `null`. | **OFFLINE / SKIPPED** |

### Root Cause Analysis

Live end-to-end execution against a local PostgreSQL database cannot be performed on this host because:
1. **Docker Daemon is Not Installed / Not on PATH:** Neither Docker Desktop nor Podman is installed on this Windows environment.
2. **Local Supabase Containers Cannot Start:** The local Supabase stack (`supabase start`, which invokes PostgreSQL 15, PostgREST, GoTrue/Auth, and Storage containers) requires Docker or Podman engine socket connectivity.
3. **Integration Test Protection:** All 5 Real-DB integration test suites in `src/tests/integration/` (`cases.realdb.test.ts`, `extraction.realdb.test.ts`, `gstr2b.realdb.test.ts`, `reconciliation.realdb.test.ts`, `review.realdb.test.ts`) are guarded by `describe.runIf(Boolean(dbEnv))` via `probeLocalSupabase()`. When Docker/PostgreSQL is offline, these suites cleanly skip rather than failing or emitting spurious mock results.

---

## 2. Pipeline Readiness Audit (Steps 1 – 6)

Every step of the GST-Saathi compliance data pipeline was audited directly in source code and unit/mock test suites.

```
┌─────────────────┐     ┌─────────────────────┐     ┌──────────────────────┐
│  Step 1: Upload │ ──> │  Step 2: Extraction │ ──> │ Step 3: Review Page  │
│  Downscale/Hash │     │  Vision LLM / Flags │     │ Locking/Approve/Audit│
└─────────────────┘     └─────────────────────┘     └──────────────────────┘
                                                               │
┌─────────────────┐     ┌─────────────────────┐                │
│  Step 6: Cases  │ <── │  Step 5: Recon Run  │ <──────────────┘
│ Multi-lang Draft│     │ Match P1-4/ITC Risk │ <── Step 4: GSTR-2B Import
└─────────────────┘     └─────────────────────┘     JSON/CSV / Batch RPC
```

---

### Step 1: Upload

**Code Locations:**
- Client-side downscaling: `src/lib/uploads/client/downscale.ts`
- Hash calculation: `src/lib/uploads/hash.ts`
- Background enqueueing: `src/lib/uploads/enqueue.ts`
- Upload actions & storage verification: `src/lib/uploads/actions.ts`
- Client upload queue: `src/lib/uploads/client/queue.ts`
- Storage bucket configuration: `supabase/migrations/20261101000020_documents.sql`, `20261101000120_uploads.sql`

#### Verification Breakdown

1. **Client-Side Downscale (`downscale.ts`):**
   - Validates MIME types (`image/jpeg`, `image/png`, `image/webp`). Non-image files (e.g. `application/pdf`) and files already within limits pass through untouched (`downscaled: false`).
   - Uses browser HTML5 Canvas (`drawImage`, `toBlob`). If either image dimension exceeds `IMAGE_DOWNSCALE_MAX_EDGE` (2,000 px), scales while strictly preserving aspect ratio. Compresses to JPEG at `IMAGE_DOWNSCALE_QUALITY` (0.85).
   - SSR-safe: handles environments where `window`, `document`, or `canvas` are absent or mockable.

2. **Hash Calculation (`hash.ts`):**
   - Implements dual-engine SHA-256 calculation: `crypto.createHash('sha256')` in Node.js runtime and `globalThis.crypto.subtle.digest('SHA-256')` in the browser.
   - Accepts `ArrayBuffer`, `Uint8Array`, or Node `Buffer`. Produces a 64-character lowercase hexadecimal checksum string.

3. **Storage Bucket & Upload Preparation (`actions.ts`):**
   - Validates client tenancy, batch size (max 20 bills per batch via `MAX_FILES_PER_BATCH`), and rate limits via `check_upload_quota` RPC.
   - Detects intra-batch and database duplicates against `public.documents` active partial unique index (`uq_documents_client_sha_active` on `client_id, sha256 WHERE deleted_at IS NULL`).
   - Issues signed upload URLs directly to the private `documents` bucket (`storage.createSignedUploadUrl`).

4. **Upload Confirmation & Magic Byte Sniffing (`confirmUpload` in `actions.ts`):**
   - Verifies storage path format: strictly enforces `{firm_id}/{client_id}/{document_id}` without path traversal.
   - Downloads uploaded binary from `documents` bucket and verifies exact byte size against declared size.
   - Performs magic byte sniffing (`isValidDocumentBytes` in `sniff.ts`) against declared MIME type to block disguised executables or corrupt files.
   - Recomputes server-side SHA-256 checksum over raw bytes and verifies exact match with client-submitted hash.
   - On success, executes `confirm_document_upload` RPC; on any discrepancy, deletes uploaded object from storage and calls `fail_document_upload` RPC.

5. **Background Enqueueing (`enqueue.ts`):**
   - Leverages Next.js 15+ `after()` to defer heavy LLM extraction work until after HTTP upload response is returned to client.
   - Calls `claim_next_document` RPC to atomically lock and claim the document, preventing race conditions with external cron workers.
   - Executes `processDocument(claimed.id)`. On failure, invokes `fail_extraction` RPC with retryable flag (`extract_attempts < 3`). Falls back gracefully to unawaited promise in CLI or non-request contexts.

#### Test Coverage
- `src/lib/uploads/client/__tests__/downscale.test.ts` (11 tests pass)
- `src/lib/uploads/client/__tests__/queue.test.ts` (15 tests pass)
- `src/lib/uploads/__tests__/hash.test.ts` (14 tests pass)
- `src/lib/uploads/__tests__/sniff.test.ts` (37 tests pass)
- `src/lib/uploads/__tests__/paths.test.ts` (18 tests pass)
- `src/lib/uploads/__tests__/enqueue.test.ts` (7 tests pass)
- `src/lib/uploads/__tests__/actions.test.ts` (29 tests pass)
- `src/tests/uploads/upload-flow.test.ts` (10 tests pass)

#### Readiness Status: **FULLY WIRED & TESTED**
- **Mocks/Gaps:** Live direct-to-storage upload and download against real Supabase Storage require local Docker/Supabase container; tested in unit/mock tests using mocked Supabase storage and fetch client.

---

### Step 2: Extraction

**Code Locations:**
- Trigger endpoint: `src/app/api/extraction/run/route.ts`
- Extraction worker: `src/server/extraction/worker.ts`
- Pipeline engine: `src/server/extraction/pipeline.ts`
- Providers: `src/server/extraction/providers/` (`gemini.ts`, `anthropic.ts`, `mock.ts`, `index.ts`)
- Validation engine: `src/lib/extraction/validate.ts`
- Atomic database RPC: `supabase/migrations/20261101000130_extraction.sql`, `20261101000176_extraction_fixes.sql`, `20261101000180_packa_step4_fixes.sql`

#### Verification Breakdown

1. **Trigger Route (`POST /api/extraction/run`):**
   - Authenticated using timing-safe SHA-256 comparison (`timingSafeEqual`) against `CRON_SECRET` via `x-cron-secret` header or `Authorization: Bearer <CRON_SECRET>`.
   - Rejects unauthenticated requests with HTTP 401 across all environments (dev, test, prod).
   - Calls `runExtractionBatch()` to process enqueued documents in batches of up to 10.

2. **Pipeline Execution (`pipeline.ts`):**
   - Retrieves document from storage; checks `extraction_cache` table by SHA-256 for instant cache hits.
   - Enforces daily firm budget limits (`checkDailyFirmCap` via `daily_firm_spend` view).
   - Resolves provider order: Gemini Flash -> Claude Sonnet fallback -> Mock provider.
   - Validates LLM response using strict Zod schema `extractedInvoiceRawSchema` (`schema.ts`).
   - Normalizes invoice number using canonical `normalizeInvoiceNo` (strips leading zeros, punctuation).
   - Performs non-destructive GSTIN checksum verification (`suggestGstinRepair`): preserves OCR'd string, flags `supplier_gstin_invalid`, and emits repair suggestion rather than silently overwriting.

3. **Deterministic Validation Engine (`validate.ts`):**
   - Flags arithmetic imbalances: `taxable_value + cgst + sgst + igst + cess + round_off = total`.
   - Checks line item math: `quantity * unit_price = line_taxable`.
   - Verifies tax consistency: intra-state transactions require CGST+SGST; inter-state transactions require IGST based on client state and Place of Supply.
   - Emits typed flags with severity `warning` or `critical`. If critical flags are present or overall confidence < 0.85, status is set to `needs_review`; clean bills transition to `draft`.

4. **Atomic Run & Data Persistence (`complete_extraction` RPC):**
   - Executes in a single database transaction under `FOR UPDATE` document lock.
   - Upserts supplier in `public.suppliers`.
   - Inserts or updates invoice in `public.invoices` with `status`, `flags`, `itc_state = 'eligible'`, and normalized invoice number.
   - Inserts individual line items into `public.invoice_lines`.
   - Stores granular bounding box and confidence data into `public.extraction_fields`.
   - Persists extraction telemetry into `public.extraction_runs` (`provider`, `model`, `tokens`, `latency_ms`, `cost_estimate_inr`, `outcome`).
   - Updates `public.documents.status` to `done` or `needs_review`.

#### Test Coverage
- `src/app/api/extraction/run/__tests__/route.test.ts` (11 tests pass)
- `src/server/extraction/__tests__/pipeline.test.ts` (10 tests pass)
- `src/server/extraction/__tests__/pipeline-fixes.test.ts` (8 tests pass)
- `src/server/extraction/providers/__tests__/providers.test.ts` (33 tests pass)
- `src/server/extraction/__tests__/parse.test.ts` (12 tests pass)
- `src/server/extraction/__tests__/worker.test.ts` (6 tests pass)
- `src/tests/integration/extraction.realdb.test.ts` (Real-DB test suite; skipped when Docker offline)

#### Readiness Status: **FULLY WIRED & TESTED**
- **Mocks/Gaps:** In development/test without `GEMINI_API_KEY` or `ANTHROPIC_API_KEY`, extraction routes cleanly to deterministic `mock.ts` provider. Real-DB integration test requires running local PostgreSQL.

---

### Step 3: Accountant Review

**Code Locations:**
- Review workspace route: `src/app/(app)/app/clients/[id]/bills/[docId]/page.tsx`, `ReviewWorkspace.tsx`
- Review actions: `src/lib/review/actions.ts`
- Stored Procedures: `save_invoice_edits` and `approve_invoice` in `supabase/migrations/20261101000150_review.sql`, `20261101000177_review_fixes.sql`, `20261101000180_packa_step4_fixes.sql`

#### Verification Breakdown

1. **Review Workspace (`[docId]/page.tsx` & `ReviewWorkspace.tsx`):**
   - Authenticated accountant review screen. Renders split-pane UI: original document viewer (with signed storage preview URL) and live editable form.
   - Live arithmetic validation: automatically recalculates CGST, SGST, IGST, and total. Displays validation flags, GSTIN checksum verification badges, and repair suggestions.
   - Keyboard-accessible action bar: `Save Edits` (re-validates and keeps draft), `Approve Bill` (transitions to approved), `Reject Bill` (requires mandatory reason).

2. **Optimistic Locking (`save_invoice_edits` & `approve_invoice`):**
   - Both RPCs accept `p_expected_version integer`.
   - Acquires `FOR UPDATE` lock on `public.invoices`.
   - Strictly enforces version match: `IF v_inv.version <> p_expected_version THEN RAISE EXCEPTION 'OPTIMISTIC_LOCK_CONFLICT';`.
   - Prevents re-opening finalized records: `IF v_inv.status IN ('approved', 'rejected') THEN RAISE EXCEPTION 'INVOICE_ALREADY_FINALIZED...';`.
   - Increments `version = version + 1` upon every write.

3. **Strict Fail-Closed Architecture (`actions.ts`):**
   - If `save_invoice_edits` or `approve_invoice` RPC fails or returns an error, the server action fails closed immediately.
   - Does **NOT** fall back to direct Supabase `.update()` on the `invoices` table, preventing bypass of database triggers, version checks, or tenancy rules.

4. **Immutable Audit Events:**
   - Both RPCs insert records into `public.audit_events` with `firm_id`, `client_id`, `actor_id = auth.uid()`, `action = 'approved'` / `'updated'`, `entity = 'invoices'`, `entity_id = p_invoice_id`.
   - Computes SHA-256 payload digest: `encode(sha256(v_payload::text::bytea), 'hex')`.
   - Table is protected by trigger `prevent_audit_modification()`: updates and deletes are permanently forbidden.

#### Test Coverage
- `src/tests/review/review-workflow.test.ts` (5 tests pass)
- `src/tests/review/optimistic-lock.test.ts` (4 tests pass)
- `src/tests/review/batch-approve.test.ts` (4 tests pass)
- `src/tests/integration/review.realdb.test.ts` (Real-DB test suite; skipped when Docker offline)

#### Readiness Status: **FULLY WIRED & TESTED**
- **Mocks/Gaps:** OCR bounding-box overlay coordinates in the document viewer fall back to visual approximations if bounding boxes are omitted by the vision provider.

---

### Step 4: GSTR-2B Import

**Code Locations:**
- JSON parser: `src/lib/gstr2b/parse-json.ts`
- CSV parser: `src/lib/gstr2b/parse-csv.ts`
- Import actions: `src/lib/gstr2b/import.ts`
- Import UI card: `src/components/gstr2b/Gstr2bUploadCard.tsx`
- Database RPC: `import_gstr2b_batch` in `supabase/migrations/20261101000160_rules_import.sql`, `20261101000180_packa_step4_fixes.sql`

#### Verification Breakdown

1. **Format Parsers (`parse-json.ts` & `parse-csv.ts`):**
   - **JSON Parser:** Parses official GSTN GSTR-2B format. Handles B2B (`b2b`), B2B Amendments (`b2ba`), Credit/Debit Notes (`cdnr`), Credit/Debit Note Amendments (`cdnra`), and ECO documents. Extracts `recipientGstin`, `returnPeriodFp`, generation timestamp, and line-level tax amounts. Captures unhandled sections in `ignoredSections`.
   - **CSV Parser:** Parses portal-downloaded CSVs. Auto-detects standard columns (`Trade Name`, `GSTIN of supplier`, `Invoice number`, `Invoice Date`, `Invoice Value`, `Taxable Value`, `Integrated Tax`, `Central Tax`, `State/UT Tax`, `Cess`, `GSTR-2B Filing Date`). Supports manual column mapping overrides.

2. **Recipient GSTIN Verification (`import.ts`):**
   - Cross-checks recipient GSTIN declared in file against target `client.gstin` (`findMismatchedRecipientGstin`).
   - If mismatched, returns `requiresGstinConfirm: true` and halts import before database insertion. Requires explicit accountant confirmation (`confirmRecipientMismatch = true`) to proceed.

3. **Deduplication & Recompute Detection:**
   - Computes SHA-256 hash of import file (`fileHash`).
   - Queries `gstr2b_imports` for existing completed import with identical `file_hash` for this client; rejects duplicate with user-friendly message.
   - Detects period recomputes: if an import for the same `return_period_fp` already exists, sets `is_recompute = true`.

4. **Atomic Batch Insertion (`import_gstr2b_batch` RPC):**
   - Validates firm membership (`is_firm_member(v_firm_id)`).
   - Verifies document tenancy if `p_document_id` is supplied.
   - Enforces unique file hash under concurrency (`DUPLICATE_FILE_HASH` error).
   - Inserts header row into `public.gstr2b_imports`.
   - Batch-inserts all items into `public.gstr2b_records` with:
     - `source_format`: `'json'` or `'csv'`
     - `doc_no_norm`: normalized invoice number (canonical format)
     - `recipient_gstin`: upper-cased recipient GSTIN
     - `is_credit_note`: boolean flag
     - `taxable_value`, `cgst`, `sgst`, `igst`, `cess`
     - Conflict resolution: `ON CONFLICT (import_id, section, supplier_gstin, doc_no_norm) DO UPDATE`.

#### Test Coverage
- `src/lib/gstr2b/__tests__/parse-json.test.ts` (11 tests pass)
- `src/lib/gstr2b/__tests__/parse-csv.test.ts` (7 tests pass)
- `src/lib/gstr2b/__tests__/normalize.test.ts` (4 tests pass)
- `src/lib/gstr2b/__tests__/import.test.ts` (5 tests pass)
- `src/tests/gstr2b/import-workflow.test.ts` (3 tests pass)
- `src/tests/gstr2b/duplicate-and-recompute.test.ts` (3 tests pass)
- `src/tests/gstr2b/recipient-mismatch.test.ts` (3 tests pass)
- `src/tests/gstr2b/cross-tenant-isolation.test.ts` (4 tests pass)
- `src/tests/integration/gstr2b.realdb.test.ts` (Real-DB test suite; skipped when Docker offline)

#### Readiness Status: **FULLY WIRED & TESTED**
- **Mocks/Gaps:** None in application code.

---

### Step 5: Reconciliation Run

**Code Locations:**
- Server action: `src/lib/recon/run.ts` (`startReconciliationRun`, `setUserDecisionAction`)
- Multi-pass matcher: `src/lib/recon/matcher.ts`
- Real-rules classifier: `src/lib/recon/classifier.ts`
- Integer paise ITC risk engine: `src/lib/recon/itc-risk.ts`
- Database RPC: `run_reconciliation` in `supabase/migrations/20261101000170_reconciliation.sql`, `20261101000180_packa_step4_fixes.sql`

#### Verification Breakdown

1. **Reconciliation Orchestration (`startReconciliationRun`):**
   - Verifies caller has firm role `staff`.
   - Loads approved purchase invoices (`status = 'approved'`) and GSTR-2B inward records for client and target period.
   - Queries `amount_tolerance` rule from rules engine (`getRule<number>('amount_tolerance')`).

2. **Deterministic 4-Pass Matcher (`matcher.ts`):**
   - **Pass 1 (P1) Exact Match:** Strict match on normalized supplier GSTIN + canonical normalized invoice number (`doc_no_norm`) + Indian Financial Year (`getFinancialYear`).
   - **Pass 2 (P2) Tolerance Match:** Match on GSTIN + invoice number where difference in taxable value and tax amounts are within statutory tolerance (e.g. ₹1.00).
   - **Pass 3 (P3) Period Shift Match:** Match on GSTIN + invoice number where invoice was booked in current period but reported in adjacent period.
   - **Pass 4 (P4) Fuzzy Match:** Match on supplier GSTIN + tax amounts within tolerance + invoice date within 7 calendar days + Levenshtein distance on invoice number <= 2.
   - **Residuals:**
     - Unmatched approved invoices -> `missing_in_2b`
     - Unmatched GSTR-2B inward records -> `missing_in_books`

3. **Statutory IMS Classifier (`classifier.ts` with Real Rules Registry):**
   - Connects to `rule_params` via `getRule`: reads `pending_cap_periods` (1 month) and `pending_cap_periods_qrmp` (1 quarter) without hardcoded mocks.
   - Throws error if statutory citations or required keys are missing from registry (fail-closed).
   - Produces statutory suggestions with exact legal section references:
     - `matched` -> `accept` (Section 16(2)(aa))
     - `missing_in_books` -> `pending` ("Not in your books, confirm goods received")
     - `mismatch` -> `pending` (Difference breakdown with statutory note)
     - `duplicate_in_books` -> `reject` ("Probable duplicate invoice in books")
     - `missing_in_2b` -> `none` ("Supplier has not reported, ITC at risk")
   - Computes statutory pending deadline for credit notes (`calculatePendingDeadline`).

4. **Integer Paise ITC Risk Engine (`itc-risk.ts`):**
   - Performs all financial calculations in integer paise (`toPaise`, `toRupees`, `getSignedTaxPaise`), completely eliminating IEEE 754 floating-point rounding errors.
   - Statutory formula:
     $$\text{ITC at Risk} = \sum \text{Tax on Invoices Missing in 2B} + \sum \max(0, \text{Books Tax} - \text{2B Tax})_{\text{mismatches}}$$
   - Credit-note sign correction: `missing_in_2b` credit notes have negative tax impact; clamped to ₹0.00 so they never artificially inflate positive ITC at risk.
   - Every single rupee of risk is strictly linked to underlying invoice IDs (`invoice_ids`).

5. **Atomic Persistence (`run_reconciliation` RPC):**
   - Called with 6-argument signature (`p_client_id`, `p_period_fp`, `p_import_id`, `p_results`, `p_counts`, `p_total_itc_at_risk`).
   - Inserts record into `public.reconciliation_runs`.
   - Batch-inserts all match items into `public.reconciliation_results` with `ims_suggestion`, `itc_at_risk`, and statutory citations.

#### Test Coverage
- `src/lib/recon/__tests__/matcher.test.ts` (6 tests pass)
- `src/lib/recon/__tests__/itc-risk.test.ts` (4 tests pass)
- `src/lib/rules/__tests__/classifier-real-rules.test.ts` (5 tests pass)
- `src/lib/rules/__tests__/engine.test.ts` (8 tests pass)
- `src/tests/recon/reconciliation-workflow.test.ts` (5 tests pass)
- `src/tests/recon/cross-tenant-isolation.test.ts` (4 tests pass)
- `src/tests/integration/reconciliation.realdb.test.ts` (Real-DB test suite; skipped when Docker offline)

#### Readiness Status: **FULLY WIRED & TESTED**
- **Mocks/Gaps:** Rules engine uses test loader fallback (`src/lib/rules/test-loader.ts`) when database connection is unavailable in unit test environments.

---

### Step 6: Decisions & Cases

**Code Locations:**
- Decision action: `setUserDecisionAction` in `src/lib/recon/run.ts`
- Case actions: `src/lib/cases/actions.ts`
- State machine: `src/lib/cases/state-machine.ts`
- Multilingual templates: `src/lib/cases/templates/` (`en.ts`, `hi.ts`, `mr.ts`, `index.ts`)
- Text grounding & anti-hallucination verifier: `src/lib/cases/verify-text.ts`
- Database RPCs: `open_cases_from_run`, `approve_draft`, `mark_sent` in `supabase/migrations/20261101000181_cases.sql`

#### Verification Breakdown

1. **User Decision Action (`setUserDecisionAction`):**
   - Calls RPC `set_user_decision(p_result_id, p_decision, p_notes)`.
   - Updates `user_decision` on `public.reconciliation_results`.
   - Automatically writes audit log to `public.audit_events` with SHA-256 payload hash.

2. **Automated Case Opening (`open_cases_from_run` RPC):**
   - Reads reconciliation results for the target run.
   - Groups all `missing_in_2b` and `mismatch` discrepancies by supplier.
   - For each supplier with at-risk ITC, creates or updates a case in `public.cases`.
   - Attaches itemized rows in `public.case_items` linked to reconciliation results and invoices.
   - Logs `case_opened_from_run` event in `public.case_events`.
   - Inserts immutable audit record into `public.audit_events`.

3. **Deterministic Multilingual Drafts (`templates/`):**
   - Generates supplier reminder messages in English (`en.ts`), Hindi (`hi.ts`), and Marathi (`mr.ts`).
   - Uses deterministic interpolation — **no non-deterministic LLM text generation** in draft communication.
   - Cites exact buyer GSTIN, supplier GSTIN, invoice numbers, dates, tax amounts, and statutory references.

4. **Anti-Hallucination & Grounding Verification (`verify-text.ts`):**
   - Normalizes Devanagari numerals (०-९) to ASCII digits.
   - Verifies that every number, invoice identifier, date, and currency amount in the draft body exists in `CaseTemplateContext`.
   - Strictly prohibits illegal statutory wording:
     - Rejects specific interest percentage claims (e.g. `18%` or `24%`); enforces citation of "Interest under Section 50".
     - Rejects misleading IMS claims (e.g. "IMS is mandatory since April 2026"); enforces "Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."

5. **Draft Approval with SHA-256 Verification (`approve_draft` RPC):**
   - Requires authenticated firm staff (`admin` or `staff`).
   - Computes canonical SHA-256 digest server-side:
     `encode(extensions.digest(convert_to(case_id || ':' || language || ':' || body, 'UTF8'), 'sha256'), 'hex')`.
   - Validates that `p_expected_hash == payload_hash == v_recomputed_hash`. If tampered with, rejects with `HASH_MISMATCH` (HTTP 400).
   - Transitions draft status to `approved`.
   - Logs immutable audit record in `public.audit_events`.

6. **Mark as Sent (`mark_sent` RPC):**
   - Verifies that draft status is `approved`.
   - Transitions draft to `sent_marked`.
   - Transitions case state from `open` to `awaiting_supplier`.
   - Sets statutory follow-up timer: `next_action_at = clock_timestamp() + interval '3 days'`.
   - Appends audit trail to `public.case_events` and `public.audit_events`.

#### Test Coverage
- `src/lib/cases/__tests__/state-machine.test.ts` (13 tests pass)
- `src/lib/cases/__tests__/templates.test.ts` (7 tests pass)
- `src/lib/cases/__tests__/verify-text.test.ts` (17 tests pass)
- `src/lib/cases/__tests__/actions.test.ts` (9 tests pass)
- `src/tests/integration/cases.realdb.test.ts` (Real-DB test suite; skipped when Docker offline)

#### Readiness Status: **FULLY WIRED & TESTED**
- **Mocks/Gaps:** External WhatsApp delivery is intentionally handled out-of-band via human action (accountant copies the cryptographically verified message or shares via WhatsApp link and clicks "Mark as Sent"). No external third-party WhatsApp BSP dependency exists in core state machine.

---

## 3. Summary of Code Paths, Wiring & Test Results

| Step | Core Code Paths | Database / RPC Artifacts | Unit / Mock Test Suites | Test Status | Remaining Mocks, Stubs or Gaps |
| :--- | :--- | :--- | :--- | :---: | :--- |
| **Step 1: Upload** | `downscale.ts`, `hash.ts`, `actions.ts`, `enqueue.ts`, `queue.ts` | `public.documents`, `storage.objects` (`documents` bucket), `check_upload_quota`, `confirm_document_upload`, `fail_document_upload` | 8 test files (`upload-flow`, `actions`, `enqueue`, `queue`, `paths`, `sniff`, `hash`, `downscale`) | **PASS (140+ tests)** | Real Storage bucket requires running Supabase Docker container. |
| **Step 2: Extraction** | `route.ts`, `pipeline.ts`, `validate.ts`, `worker.ts`, `mock.ts` | `complete_extraction`, `claim_next_document`, `fail_extraction`, `extraction_runs`, `extraction_fields` | 6 test files (`route`, `pipeline`, `pipeline-fixes`, `providers`, `parse`, `worker`) | **PASS (80+ tests)** | Real AI calls require external API keys; falls back cleanly to deterministic mock provider. Real-DB suite skips offline. |
| **Step 3: Accountant Review** | `[docId]/page.tsx`, `ReviewWorkspace.tsx`, `review/actions.ts` | `save_invoice_edits`, `approve_invoice`, `audit_events` | 3 test files (`review-workflow`, `optimistic-lock`, `batch-approve`) | **PASS (13 tests)** | Real-DB suite skips offline. Real PDF/image overlay coordinates use mock fallbacks when OCR boxes absent. |
| **Step 4: GSTR-2B Import** | `parse-json.ts`, `parse-csv.ts`, `import.ts`, `Gstr2bUploadCard.tsx` | `import_gstr2b_batch`, `gstr2b_imports`, `gstr2b_records` | 8 test files (`parse-json`, `parse-csv`, `normalize`, `import`, `import-workflow`, `duplicate-and-recompute`, `recipient-mismatch`, `cross-tenant-isolation`) | **PASS (38+ tests)** | None in code path; fully implemented parsers and batch import RPC. Real-DB suite skips offline. |
| **Step 5: Reconciliation Run** | `run.ts`, `matcher.ts`, `classifier.ts`, `itc-risk.ts` | `run_reconciliation`, `reconciliation_runs`, `reconciliation_results` | 5 test files (`matcher`, `itc-risk`, `classifier-real-rules`, `engine`, `reconciliation-workflow`) | **PASS (28+ tests)** | Rules engine uses test loader fallback in unit test environments without database. Real-DB suite skips offline. |
| **Step 6: Decisions & Cases** | `actions.ts`, `state-machine.ts`, `templates/`, `verify-text.ts` | `set_user_decision`, `open_cases_from_run`, `approve_draft`, `mark_sent`, `cases`, `draft_actions` | 4 test files (`state-machine`, `templates`, `verify-text`, `actions`) | **PASS (46 tests)** | WhatsApp message delivery is out-of-band by human accountant action (no third-party webhook required). Real-DB suite skips offline. |

---

## 4. Conclusion & Audit Sign-Off

1. **Host Environment:** Docker and Podman are not installed on this host (`CommandNotFoundException`, exit code `1`). Live PostgreSQL execution against local Supabase cannot run until Docker Desktop or Podman is provisioned.
2. **Codebase Readiness:** All 6 steps of the end-to-end data pipeline (Upload -> Extraction -> Accountant Review -> GSTR-2B Import -> Reconciliation -> Cases & Multilingual Drafts) are **completely implemented, structurally wired, fail-closed, and covered by passing unit and mock test suites** across the GST-Saathi codebase.
3. **Database Migration Integrity:** All required database tables, RLS policies, indexes, and stored procedures (`complete_extraction`, `save_invoice_edits`, `approve_invoice`, `import_gstr2b_batch`, `run_reconciliation`, `set_user_decision`, `open_cases_from_run`, `approve_draft`, `mark_sent`) are fully declared in `supabase/migrations/` (migrations 000 through 181).
