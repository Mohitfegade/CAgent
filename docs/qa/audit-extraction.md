# GST Saathi — Extraction & OCR Audit Report (Lane E)

**Audit Scope:** Read-Only Extraction Audit (Migrations, Providers, Extraction Pipeline, Worker / Cron, Bill Detail / Review UI, `extraction:eval` & `eval/fake`, Flag & Domain Messages, and `.env.local` / `.env.example` Key Inventory)  
**Target Repository:** `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main` (commit `de7acda`)  
**Deliverable:** [`docs/qa/audit-extraction.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/qa/audit-extraction.md)  
**Overall Status:** **SCHEMA STAGED · ENGINE, WORKER, REVIEW WORKBENCH & EVAL HARNESS NOT IMPLEMENTED**

---

## 1. Executive Summary & Component Scorecard

The repository implements **Phase 3 (Document Ingestion & Direct-to-Storage Uploads)** and relational schemas for extraction persistence (`public.extraction_fields` and `public.documents` / `public.invoices`), while **Phase 4 (Prompts 09–11: Bill Header & Tax Extraction Engine, Line-Item Parser & HSN Classifier, Split-Screen Correction Workbench)** and background extraction execution remain unimplemented. Confirmed uploads stop at `status = 'queued'` via a no-op stub [`enqueueExtraction`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/enqueue.ts#L8-L15).

| Component | Audit Result | Summary Finding | Key Evidence |
|---|---|---|---|
| **Migration 130 & DB Schema** | **Partial (No Migration 130)** | 13 migrations (`000`–`120`); **Migration 130 does not exist**. `040_extraction.sql` creates `extraction_fields`, `020`/`030`/`120` handle documents/invoices/upload queue states. Missing worker job table & `SKIP LOCKED` claim RPC. | [`20261101000040_extraction.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000040_extraction.sql#L8-L131), [`20261101000120_uploads.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000120_uploads.sql#L82-L162) |
| **Providers (`mock`, `gemini`, `anthropic`)** | **NOT IMPLEMENTED** | Zero OCR/LLM providers or extraction adapters exist in `src/` or `src/lib/adapters/`. `package.json` has no AI/OCR packages (`@google/*`, `@anthropic-ai/*`, `openai`, `tesseract.js`, `pdf-parse`). | [`package.json`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/package.json#L25-L44), [`src/lib/adapters/index.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/adapters/index.ts#L1-L5) |
| **Extraction Pipeline & OCR** | **STUBBED / MISSING** | `src/lib/ocr/` and `src/lib/extraction/` do not exist. [`confirmUpload`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/actions.ts#L355-L471) validates magic bytes and calls the no-op stub [`enqueueExtraction`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/enqueue.ts#L8-L15). | [`src/lib/uploads/enqueue.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/enqueue.ts#L1-L15), [`src/lib/uploads/actions.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/actions.ts#L440-L461) |
| **Worker / Cron Route** | **NOT IMPLEMENTED** | No `src/app/api/` directory or any Next.js `route.*` handler; [`vercel.json`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/vercel.json#L1-L4) defines no crons; no extraction worker script in `scripts/`. | [`vercel.json`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/vercel.json#L1-L4), [`src/lib/uploads/client/useDocumentStatus.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/client/useDocumentStatus.ts#L18-L216) |
| **Bill Detail / Review Page** | **NOT IMPLEMENTED** | Only list/upload pages exist (`/app/clients/[id]/bills` and `/portal/bills`), offering filters, 5-min signed preview in a new tab, and soft-delete. No detail route, split-screen workbench, or bbox editor. | [`src/app/(app)/app/clients/[id]/bills/page.tsx`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(app)/app/clients/[id]/bills/page.tsx#L32-L171), [`DocumentList.tsx`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/components/uploads/DocumentList.tsx#L109-L646) |
| **Eval Harness (`extraction:eval` & `eval/fake`)** | **NOT RUN (`MISSING script / fixture`)** | No `extraction:eval` script in `package.json` and no `eval/` or `eval/fake/` directory in repo root. `supabase/fixtures/bills/` holds 3 upload-test files without extraction ground truth. | [`package.json`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/package.json#L7-L24), [`scripts/generate-fake-bills.mjs`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/generate-fake-bills.mjs#L1-L29) |
| **Flag Messages & Domain Types** | **Partial (Upload Ready · Drift Found)** | Dual-persona upload/status labels and WCAG border styles are implemented. Field extraction Zod schemas exist in `extraction.ts`, with minor contract drift (`model_version` nullability, `deleted_at`, RLS doc mismatch). | [`src/lib/domain/extraction.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/domain/extraction.ts#L15-L80), [`status-labels.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/status-labels.ts#L12-L142), [`messages.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/messages.ts#L7-L117) |
| **`.env.local` & `.env.example`** | **CLEAN (No Extraction Keys)** | `.env.local` and `.env.example` contain only app URL and Supabase variables (plus Vercel OIDC in `.env.local`). Zero `GEMINI_*`, `ANTHROPIC_*`, `OPENAI_*`, or `EXTRACTION_*` keys exist. Zero secrets printed. | [`src/lib/env.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/env.ts#L8-L33) |

---

## 2. Detailed Component Findings

### 2.1 Migrations (`supabase/migrations/` & Migration `130` Check)

1. **Migration Inventory (`000`–`120`) & Missing Migration `130`:**
   - Exactly **13** migrations exist in `supabase/migrations/`: `20261101000000_base.sql` through `20261101000120_uploads.sql`.
   - **Migration `130` (`20261101000130_*`) does not exist.**

2. **Extraction Schema — [`20261101000040_extraction.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000040_extraction.sql#L8-L131):**
   - Defines `public.extraction_fields` (`id`, `document_id` FK -> `public.documents(id)` cascade, nullable `invoice_id` FK -> `public.invoices(id)` cascade, `field_path`, `ai_initial_value`, `confidence numeric(4,3) check (confidence >= 0 and confidence <= 1.000)`, `bbox jsonb`, `final_value`, `modified_by` FK -> `auth.users(id)`, `modified_at`, `model_version`, `rule_snapshot_id`, `created_at`, `updated_at`, `deleted_at`).
   - Indexes: `idx_extraction_fields_document_id`, `idx_extraction_fields_invoice_id`, `idx_extraction_fields_field_path`, `idx_extraction_fields_modified_by`.
   - Trigger: `set_extraction_fields_updated_at` (`before update`).
   - RLS enabled (`alter table public.extraction_fields enable row level security`):
     - `extraction_fields_select`, `extraction_fields_insert`, `extraction_fields_update`: `is_firm_member(d.firm_id) or is_platform_admin()` via `documents`.
     - `extraction_fields_delete`: `is_firm_admin(d.firm_id) or is_platform_admin()`.
   - **Coverage & Constraint Gaps:**
     - None of the 6 pgTAP suites in `supabase/tests/` (`rls_*.test.sql`) reference or test `extraction_fields`.
     - [`rule_snapshot_id`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000040_extraction.sql#L20) is declared `uuid` without a foreign key constraint to `public.rule_snapshots(id)` (which is created later in Migration `080`), even though [`docs/DATA_MODEL.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/DATA_MODEL.md#L805) documents `references rule_snapshots(id)`.
     - [`docs/RLS.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/RLS.md#L220) documents `has_client_access(d.client_id) OR is_firm_member(d.firm_id)` on `extraction_fields_select`, whereas Migration 040 restricts `SELECT` strictly to firm members and platform admins (client owners cannot query `extraction_fields`).

3. **Supporting Ingestion & Purchase Tables (`000`, `020`, `030`, `120`):**
   - [`20261101000000_base.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000000_base.sql#L13-L15) defines enums `doc_status` (`uploaded`, `queued`, `processing`, `needs_review`, `done`, `failed`), `inv_status` (`draft`, `needs_review`, `approved`, `rejected`), and `inv_source` (`extracted`, `manual`, `imported`).
   - [`20261101000020_documents.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000020_documents.sql#L8-L188) creates `public.documents` (with `uq_documents_client_sha256_active`) and the private `'documents'` Storage bucket + RLS.
   - [`20261101000030_purchases.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000030_purchases.sql#L79-L190) creates `public.invoices` (linking `document_id` and `source inv_source default 'extracted'`) and `public.invoice_lines` (supporting HSN, qty, tax_rate, CGST/SGST/IGST/Cess, `rate_rule_id`, `rate_status`).
   - [`20261101000120_uploads.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000120_uploads.sql#L16-L238) defines security-definer RPCs `check_upload_quota`, `cleanup_stale_uploads`, `confirm_document_upload` (advances `'uploaded' -> 'queued'`), and `fail_document_upload`.
   - **Missing Worker DB Infrastructure:** No job queue table (e.g., `extraction_jobs` or pgmq queue), no `attempt_count`/`last_error` columns on `documents`, and no `FOR UPDATE SKIP LOCKED` job-claim/completion RPC for moving `'queued' -> 'processing' -> 'needs_review' | 'done' | 'failed'`.

---

### 2.2 Providers (`mock`, `gemini`, `anthropic`, etc.) & Dependencies

- **Runtime Packages ([`package.json`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/package.json#L25-L44)):** Production dependencies are `@supabase/ssr`, `@supabase/supabase-js`, `next` (`16.4.3`), `react` (`19.3.0`), `react-dom`, `server-only`, and `zod`. No AI/OCR SDKs (`@google/generative-ai`, `@google/genai`, `@anthropic-ai/sdk`, `openai`, `tesseract.js`, `pdf-parse`, `sharp`, etc.) are installed.
- **Adapters ([`src/lib/adapters/`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/adapters/index.ts#L1-L5)):** Contains `bill-source.ts` (in-memory bill upload/fetch only), `gstr2b-source.ts`, `gstin-verifier.ts`, `notifier.ts`, and `storage.ts`. **There is no extraction adapter** (no `ExtractionProvider`, `MockExtractor`, `GeminiExtractor`, or `AnthropicExtractor`).
- **Repository Search:** Searching `src/`, `scripts/`, and `supabase/` for `gemini`, `anthropic`, `tesseract`, `pdf-parse`, and `InvoiceReviewScreen` returned **0 matches**. (The only AI reference in `supabase/` is the default local Studio config `openai_api_key = "env(OPENAI_API_KEY)"` in [`supabase/config.toml`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/config.toml#L102), unrelated to app extraction.) Vitest tests in [`src/tests/uploads/`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/tests/uploads/upload-flow.test.ts#L33-L42) only mock the `enqueueExtraction` stub.

---

### 2.3 Extraction Pipeline & OCR Modules

- **Missing Modules:** Neither `src/lib/ocr/` nor `src/lib/extraction/` exists (`Test-Path src\lib\ocr` = `False`, `Test-Path src\lib\extraction` = `False`). None of the Phase 4 artifacts planned in [`docs/PROMPT_PLAN.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/PROMPT_PLAN.md#L251-L297) (`src/lib/ocr/extractor.ts`, `field-cleaner.ts`, `date-normalizer.ts`, `line-item-parser.ts`, `src/lib/hsn-lookup.ts`) exist.
- **Current Ingestion Terminus ([`confirmUpload`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/actions.ts#L355-L471) -> [`enqueueExtraction`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/enqueue.ts#L8-L15)):**
  1. Browser compresses images and uploads directly to Supabase Storage via signed URLs from [`prepareUploads`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/actions.ts#L73-L345).
  2. `confirmUpload` downloads the object, verifies magic bytes via `sniffMimeType`, and calls RPC `confirm_document_upload` (setting `documents.status = 'queued'`).
  3. `confirmUpload` awaits [`enqueueExtraction`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/enqueue.ts#L8-L15), which explicitly documents itself as a stub (`// Stub: in this task, the document status is already set to 'queued'...`) and immediately returns `{ queued: true, documentId }` without dispatching a job or writing `extraction_fields` / `invoices`.

---

### 2.4 Worker / Cron Route & Status Polling

- **No API / Cron Route Handlers:** `src/app/api/` does not exist, and recursive search across `src/app/` finds **zero** `route.ts` / `route.js` handlers.
- **No Vercel Cron Configuration:** [`vercel.json`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/vercel.json#L1-L4) contains only `$schema` and `"framework": "nextjs"` — no `crons` array.
- **No Worker Script:** `scripts/` contains dev/seed/cleanup utilities (`cleanup-uploads.mjs`, `dev-upload.mjs`, `generate-fake-bills.mjs`, `check-schema-sync.mjs`, etc.), with **no** extraction consumer script. Confirmed bills remain `'queued'` indefinitely.
- **Polling Fallback Note ([`useDocumentStatus.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/client/useDocumentStatus.ts#L18-L216)):**
  - Polls documents in non-final statuses (`uploaded`, `queued`, `processing`) at `DEFAULT_POLL_INTERVAL_MS = 5000` (5 seconds, backing off exponentially up to `MAX_POLL_INTERVAL_MS = 60000`), pausing on hidden tab visibility.
  - When neither `fetchStatus` nor `refreshAction` is supplied, [`executePoll`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/client/useDocumentStatus.ts#L202-L215) falls back to `fetch('/api/clients/${clientId}/documents')`, which would 404 because `src/app/api/` does not exist. ([`DocumentList`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/components/uploads/DocumentList.tsx#L156-L171) avoids this by supplying `refreshAction: async () => { router.refresh(); }`, though it never returns `updatedDocs` to `onUpdate`.)

---

### 2.5 Bill Detail / Review Page

- **Existing Routes:**
  - Accountant view: [`src/app/(app)/app/clients/[id]/bills/page.tsx`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(app)/app/clients/[id]/bills/page.tsx#L32-L171) renders `UploadPanel` + [`DocumentList`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/components/uploads/DocumentList.tsx#L109-L646) (status/period filters, status badges, 5-minute signed preview URL opened in a new browser tab, soft-delete confirmation modal).
  - Shop owner portal: [`src/app/(portal)/portal/bills/page.tsx`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(portal)/portal/bills/page.tsx#L38-L535) renders month/client selectors, `UploadPanel`, and recent bills list with `"View bill"` signed URL links.
  - Client detail tabs ([`DetailTabs.tsx`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/components/clients/DetailTabs.tsx#L229-L245)) show `ComingNext` placeholders for GSTR-2B and Returns.
- **Missing Review Workbench:** Neither `/app/clients/[id]/bills/[billId]` nor `/dashboard/review/[documentId]` (from [`PROMPT_PLAN.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/PROMPT_PLAN.md#L293-L296)) exists. There is no `InvoiceReviewScreen`, `DocumentViewer` with zoom/rotate/bbox overlays, `ExtractedFieldsForm` with `< 80%` confidence highlights, or save handler writing human-verified `final_value`/`modified_by`/`modified_at` into `extraction_fields` and `invoices`/`invoice_lines`.

---

### 2.6 Eval Harness, `eval/fake` Directory & `extraction:eval` Execution Check

- **`package.json` Check:** `scripts` contains only `dev`, `build`, `start`, `lint`, `typecheck`, `check-tokens`, `dev:invite`, `dev:upload`, `uploads:cleanup`, `db:start`, `db:reset`, `db:seed:clients`, `db:types`, `db:test`, `test`, and `check:schema`. **`extraction:eval` does not exist.**
- **`eval/fake` Directory Check:** Neither `eval/` nor `eval/fake/` exists at the repository root (`Test-Path eval` = `False`, `Test-Path eval\fake` = `False`).
- **Existing Fixtures Distinction:** `supabase/fixtures/bills/` holds 3 synthetic upload-test files (`fake_invoice_1.png`, `fake_invoice_2.jpg`, `fake_invoice_3.pdf`) generated by [`scripts/generate-fake-bills.mjs`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/generate-fake-bills.mjs#L1-L29) for [`scripts/dev-upload.mjs`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/dev-upload.mjs); they contain no JSON ground-truth labels and no evaluation runner targets them.
- **`extraction:eval` on `eval/fake` (Mock Provider) Result:** **`NOT RUN`** — Reason: **`MISSING script / fixture`** (missing `extraction:eval` npm script, missing `eval/fake` directory/ground truth, and missing mock/LLM extraction provider).

---

### 2.7 Flag Messages & Extraction Fields Domain Types

1. **Domain Model ([`src/lib/domain/extraction.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/domain/extraction.ts#L15-L80)):**
   - Defines `boundingBoxSchema` (`x`, `y`, `w`, `h`, optional positive int `page`), `confidenceSchema` (numeric `0..1` or string matching `/^(0(\.\d{1,3})?|1(\.0{1,3})?)$/`), `extractionFieldSchema`, `extractionFieldInsertSchema`, and `extractionFieldUpdateSchema`, re-exported via [`src/lib/domain/index.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/domain/index.ts#L18).
   - Running `npm run check:schema` (`scripts/check-schema-sync.mjs`) **PASSED (25/25 tables matched)**, including `extraction_fields -> src/lib/domain/extraction.ts`. However, [`check-schema-sync.mjs`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/check-schema-sync.mjs#L152-L192) checks only table-to-file presence, **not** column-level parity.
   - **Schema Drift Found in `extraction.ts`:**
     - `model_version` is **required** (`z.string().min(1)`) in [`extractionFieldSchema`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/domain/extraction.ts#L55) and [`extractionFieldInsertSchema`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/domain/extraction.ts#L72) (matching `docs/DATA_MODEL.md`), whereas [`20261101000040_extraction.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000040_extraction.sql#L19) and [`src/lib/database.types.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/database.types.ts#L202-L206) define `model_version` as nullable (`text` / `string | null`). Parsing DB rows where `model_version` is `null` with `extractionFieldSchema` would fail.
     - `deleted_at` is present in SQL (`20261101000040_extraction.sql#L23`) and `database.types.ts` (`line 202`), but omitted from `extractionFieldSchema` and `extractionFieldUpdateSchema` (unlike `documents.ts` and `purchases.ts`, which include `deleted_at`).
     - Minor doc inconsistency: Zod prompt mentions `"header.invoice_no"`, while SQL comment lists `'invoice_no'`.

2. **Flag & Status Messaging ([`status-labels.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/status-labels.ts#L12-L142), [`messages.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/messages.ts#L7-L117), [`FileRow.tsx`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/components/uploads/FileRow.tsx#L40-L110)):**
   - Upload and document lifecycle labels are complete, plain-English, role-aware, and WCAG 1.4.1 accessible via distinct border styles (`uploaded`=`dotted`, `queued`=`dashed`, `processing`=`double`, `needs_review`=`groove`, `done`=`solid`, `failed`=`ridge`):
     - Accountant: `Uploaded` -> `Queued` -> `Reading` -> `Needs review` -> `Done` / `Failed`.
     - Shop owner (`owner` / `client`): `Received` -> `Received` -> `Being read` -> `Needs a look` -> `Checked` / `Could not read, please take the photo again`.
   - [`messages.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/messages.ts#L7-L117) maps upload failures (duplicates, invalid format, >10 MB, >20 files, 100/hr quota, offline, verify failure) cleanly to empathetic user copy.
   - **Gap:** Field-level extraction warning/flag messages (e.g., low OCR confidence, tax math discrepancy `Taxable + Tax != Total`, supplier GSTIN checksum failure, HSN classification ambiguity, intra/inter-state CGST+SGST vs IGST mismatch) are not yet implemented anywhere.

---

### 2.8 Environment Variable Names Inspection (`.env.local` & `.env.example`)

*(Strict secret-hygiene rule observed: variable **names** and presence status only — **zero secret values read or logged**.)*

| Variable Name | `.env.local` | `.env.example` | `.env` | [`src/lib/env.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/env.ts#L8-L33) | Notes |
|---|:---:|:---:|:---:|:---:|---|
| `NEXT_PUBLIC_APP_URL` | SET | SET | — | — | App URL |
| `NEXT_PUBLIC_SITE_URL` | SET | SET | — | Validated (URL) | Canonical site URL |
| `NODE_ENV` | SET | SET | — | Validated (`development`/`production`/`test`) | Runtime mode |
| `NEXT_PUBLIC_DEMO_MODE` | Absent | SET | — | Validated (`boolean` check) | Demo mode flag |
| `NEXT_PUBLIC_CONTACT_EMAIL` | SET | SET | — | — | Support contact email |
| `NEXT_PUBLIC_SUPABASE_URL` | SET | SET | — | Validated (URL) | Supabase endpoint |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | SET | SET | — | Validated (`min(1)`) | Supabase public/anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | SET | SET | — | Validated (optional server key) | Supabase service role key |
| `VERCEL_OIDC_TOKEN` | SET | Absent | — | — | Vercel OIDC token |
| `DEV_FIRM_ID` | Absent | SET | — | — | Dev seeding firm ID |
| `GST_API_URL` | Commented (`#`) | Commented (`#`) | — | — | Commented placeholder |
| `GST_API_KEY` | Commented (`#`) | Commented (`#`) | — | — | Commented placeholder |

- **Extraction Provider Keys Confirmation:** Confirmed **0 extraction / OCR / LLM provider variables** exist in `.env.local`, `.env.example`, or `src/lib/env.ts` (`.env` does not exist). Specifically absent: `GEMINI_API_KEY`, `GOOGLE_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `EXTRACTION_PROVIDER`, `EXTRACTION_MODEL`, `OCR_PROVIDER`, and cron auth secrets (`CRON_SECRET`).

---

## 3. Recommended Pre-Phase-4 Remediation Checklist

1. **Fix Domain/SQL Contract Drift Before Implementing Extraction:** Align `model_version` nullability and `deleted_at` between [`20261101000040_extraction.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000040_extraction.sql#L19-L23), [`src/lib/domain/extraction.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/domain/extraction.ts#L44-L80), and [`docs/DATA_MODEL.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/DATA_MODEL.md#L804-L805), and add pgTAP coverage for `extraction_fields` RLS (and reconcile [`docs/RLS.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/RLS.md#L220) if client owners should not query raw `extraction_fields`).
2. **Add Migration 130 & Job Worker Mechanics:** Create queue/claim RPCs (`FOR UPDATE SKIP LOCKED`), failure-reason/retry tracking on `documents`, a `POST /api/cron/...` or worker endpoint (with `vercel.json` schedule / secret auth), and replace the [`enqueueExtraction`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/enqueue.ts#L8-L15) stub.
3. **Implement Provider Abstraction & Eval Harness First:** Introduce an extraction adapter (`mock` + Gemini/Anthropic), create `eval/fake/` ground-truth fixtures and `npm run extraction:eval`, and keep tax math / GSTIN checksum / arithmetic flags strictly deterministic per [`.cursor/rules/project.mdc`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/.cursor/rules/project.mdc#L29).
4. **Build Split-Screen Review Route & Fix Poller Fallback:** Implement `/app/clients/[id]/bills/[billId]` (or `/dashboard/review/[documentId]`) reading `extraction_fields` with bbox overlays and human overrides, and either add `/api/clients/[id]/documents` or require `fetchStatus` in `DocumentStatusPoller`.
