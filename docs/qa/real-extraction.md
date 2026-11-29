# Reality Audit — Lane E: Prompt 1 Extraction (`docs/qa/real-extraction.md`)

**Audit Date:** 2026-11-12  
**Target Repository:** `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main`  
**Audit Scope:** Strict read-only inspection + local execution of the extraction eval harness and unit/integration test suites. No application code, migrations, configs, or fixtures were modified.

---

## Executive Verdict

| Dimension | Reality Verdict | Summary Evidence |
|---|---|---|
| **Prompt 1 Implementation Status** | **Implemented structurally, running exclusively in `mock` mode** | Migration, pipeline, providers, worker, cron route, validators, eval script, and UI exist; all live execution paths currently resolve to `'mock'`. |
| **Was ANY Real LLM (Gemini / Anthropic) Ever Called?** | **NO — NEVER CALLED** | `.env.local` and shell env have `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `EXTRACTION_PROVIDER`, and `EXTRACTION_MODEL` **UNSET**. Committed `eval/results/eval-summary.json` ran `"provider": "mock"` (`processing_time_ms: 2`). No local Supabase DB is running (`docker`/`podman` absent, ports `54321`/`54322` closed). |
| **Will Live Gemini Work Out-of-the-Box Today?** | **NO — BREAKS AT RUNTIME (HTTP 400)** | [`src/server/extraction/pipeline.ts`](../../src/server/extraction/pipeline.ts#L227) passes a raw **Zod v4 schema object** (`extractedInvoiceRawSchema`) as `options.schema`, and [`src/server/extraction/providers/gemini.ts`](../../src/server/extraction/providers/gemini.ts#L47) serializes it straight into `generationConfig.responseSchema` (`{"def":{"type":"pipe",...}}`) rather than OpenAPI/JSON Schema. Masked in tests because [`providers.test.ts`](../../src/server/extraction/providers/__tests__/providers.test.ts#L282) passes a hand-written JSON schema instead. |
| **Eval Harness vs Production Fidelity** | **DISCONNECTED (Standalone Re-implementation)** | [`scripts/eval-extraction.mjs`](../../scripts/eval-extraction.mjs) imports **zero** modules from `src/server/extraction/` or `src/lib/extraction/`. It reads `fixture.raw_extracted` straight from JSON, uses a different confidence formula, different severity ratings, and different routing rules than `pipeline.ts`. |
| **Silent Accuracy / Integrity Bug** | **CRITICAL — GSTIN Checksum Auto-Overwrite** | [`src/server/extraction/pipeline.ts`](../../src/server/extraction/pipeline.ts#L275-L288) recomputes and **silently overwrites** the 15th GSTIN checksum character *before* `validateInvoice()` runs—suppressing `supplier_gstin_invalid` even when an LLM misreads an earlier PAN/GSTIN character. |

---

## 1. Migration `20261101000130_extraction.sql` Audit

Inspected [`supabase/migrations/20261101000130_extraction.sql`](../../supabase/migrations/20261101000130_extraction.sql) (530 lines) alongside base schema [`20261101000040_extraction.sql`](../../supabase/migrations/20261101000040_extraction.sql) (131 lines).

### Schema, Constraints & Indexes
- **`doc_status` enum (L12-19):** Safely adds `'draft'` before `'needs_review'` via `ALTER TYPE public.doc_status ADD VALUE IF NOT EXISTS 'draft' BEFORE 'needs_review'`.
  - *UI/Query drift:* [`getDocumentStatusCounts`](../../src/lib/uploads/queries.ts#L420-L439) has no `case 'draft':` branch (so `'draft'` docs are counted in `total` only), and [`DocumentList.tsx`](../../src/components/uploads/DocumentList.tsx#L44-L53) has no `'draft'` filter pill.
- **`public.documents` columns (L24-40):** Adds `extract_attempts integer NOT NULL DEFAULT 0`, `extract_error text`, `extract_locked_at timestamptz`, `extract_completed_at timestamptz`, `file_hash text`.
  - Adds partial claim queue index `idx_documents_claimable` on `(status, extract_locked_at, created_at)` `WHERE status = 'queued' AND deleted_at IS NULL` (L39-40), and `idx_documents_firm_file_hash` on `(firm_id, file_hash) WHERE file_hash IS NOT NULL` (L35-36).
- **`public.invoices.flags` (L45-49):** Adds `flags jsonb NOT NULL DEFAULT '[]'::jsonb`.
- **`public.extraction_runs` (L54-71):** Audit/telemetry table with `provider text NOT NULL`, `model text NOT NULL`, `tokens_in`, `tokens_out`, `cost_inr numeric(10,4)`, `latency_ms`, `outcome text CHECK (outcome IN ('success', 'failed', 'cached'))`, `error_message text`.
- **`public.extraction_cache` (L76-92):** Content-addressed cache keyed on `file_hash text NOT NULL UNIQUE` storing `raw_response jsonb` and `raw_text_summary text`.

### RLS & Grants Verification
- `extraction_runs`: RLS enabled (L97); single `SELECT` policy `"extraction_runs_select_firm"` using `public.is_firm_member(firm_id)` (L100-104); `GRANT SELECT ON public.extraction_runs TO authenticated` (L111). No `INSERT`/`UPDATE`/`DELETE` policies for `authenticated` or `anon` (writes restricted to `service_role` / `SECURITY DEFINER` RPC).
- `extraction_cache`: RLS enabled (L107) with **zero** RLS policies defined (default-deny for `authenticated`/`anon`).
  - *Grant anomaly (L90):* Contains `GRANT SELECT ON public.extraction_cache TO anon, authenticated;` even though RLS default-deny blocks access at runtime and Prompt 1 intends cache access to be server/service-role only.
- `REVOKED` public/anon/authenticated execute permissions on all 3 RPCs (L509-520), granted exclusively to `service_role` (L522-524).

### RPCs (`SECURITY DEFINER SET search_path = ''`)
1. **`public.claim_next_document(p_lock_minutes integer DEFAULT 5)` (L118-169):**
   - Atomically claims 1 row where `status = 'queued' AND deleted_at IS NULL AND extract_attempts < 3 AND (extract_locked_at IS NULL OR extract_locked_at < now() - make_interval(mins => p_lock_minutes))` using `FOR UPDATE SKIP LOCKED`, increments `extract_attempts`, and sets `extract_locked_at = now()`.
2. **`public.complete_extraction(p_document_id uuid, p_payload jsonb)` (L175-470):**
   - Single-transaction write: upserts `suppliers` (only when `length(v_supplier_gstin) = 15`), inserts `invoices`, replaces `extraction_fields` and `invoice_line_items`, inserts `extraction_runs` (`outcome` forced to `'cached'` if cached, else `'success'`), optionally upserts `extraction_cache`, and transitions `documents.status` (`'draft'` or `'needs_review'`), clearing `extract_locked_at` and setting `extract_completed_at`.
   - **Data bug (L421):** Inserts `extraction_fields.final_value` as `COALESCE(v_field_elem->>'final_value', v_field_elem->>'evidence_text')`. When Prompt 1 pipeline passes `{ ai_initial_value, evidence_text, confidence, status }` without `final_value`, Postgres stores **evidence snippet text** (e.g., `"GSTIN: 27AAACH..."` or `NULL`) in `final_value` rather than leaving `final_value` `NULL` prior to review or defaulting to `ai_initial_value`.
   - **Gap:** `complete_extraction` never inserts `raw_text_summary` into `extraction_cache` even though the column exists on `extraction_cache` (L81).
3. **`public.fail_extraction(p_document_id uuid, p_error text, p_retryable boolean DEFAULT false)` (L476-507):**
   - Inserts a `'failed'` row into `extraction_runs` (`provider='pipeline'`, `model='none'`), releases `extract_locked_at = NULL`, keeps `status = 'queued'` if `p_retryable AND extract_attempts < 3`, otherwise sets `status = 'failed'`.

---

## 2. Providers Audit (`src/server/extraction/providers/**`)

Inspected [`types.ts`](../../src/server/extraction/providers/types.ts), [`index.ts`](../../src/server/extraction/providers/index.ts), [`mock.ts`](../../src/server/extraction/providers/mock.ts), [`gemini.ts`](../../src/server/extraction/providers/gemini.ts), and [`anthropic.ts`](../../src/server/extraction/providers/anthropic.ts).

### Transport, SDKs & Validation
- **Zero third-party LLM SDKs:** `package.json` contains no `@google/*` or `@anthropic-ai/*` dependencies. Both live providers use native Node `fetch()` with `AbortController` (`DEFAULT_TIMEOUT_MS = 30000`).
- **Validation location:** Providers return raw text (`ExtractionProviderResult.rawText`) without validating output; Zod schema validation (`extractedInvoiceRawSchema`) runs downstream in [`parse.ts`](../../src/server/extraction/parse.ts#L54-L98).
- **Duplicate retry helper:** `parse.ts:111` exports `formatExtractionRetryPrompt`, whereas `pipeline.ts:36,240` imports `buildExtractionRetryPrompt` from `prompt.ts`.

### Provider Configuration & Bugs
| Provider | File | Endpoint / Transport | Model Resolution | Bugs & Gaps Found |
|---|---|---|---|---|
| **Router** | [`index.ts`](../../src/server/extraction/providers/index.ts#L28-L51) | `resolveProvider()` | Reads `explicitProvider \|\| process.env.EXTRACTION_PROVIDER \|\| 'mock'` | Silently degrades `'gemini'` / `'anthropic'` to `'mock'` if API key is absent. **No runtime Gemini -> Anthropic fallback** on HTTP 429/5xx/timeout (differs from `PROMPT_PLAN.md` step 5 / AC-01). |
| **Mock** | [`mock.ts`](../../src/server/extraction/providers/mock.ts#L1-L878) | Deterministic JSON in-memory fixtures | `'mock-v1'` (`provider: 'mock'`) | Matches filename/prompt keywords (`credit_note`, `bill_of_supply`, `thermal`, `illegible`, `injection`, etc.). `MOCK_NORMAL_INVOICE`, `MOCK_PROMPT_INJECTION_INVOICE`, and `MOCK_THERMAL_INVOICE` actually contain **checksum-invalid GSTINs** (`27AAACH7409R1ZZ` -> real check char `1`; `27AAAAA0000A1Z5` -> `2`; `27AABCS1429B1ZB` -> `U`). |
| **Gemini** | [`gemini.ts`](../../src/server/extraction/providers/gemini.ts#L13-L107) | `POST generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key=...` | `options.model \|\| process.env.EXTRACTION_MODEL \|\| 'gemini-1.5-flash'` | **Breaking bug (L47):** Assigns `options.schema` (`extractedInvoiceRawSchema`, a Zod v4 pipe/transform object) straight to `generationConfig.responseSchema`. `JSON.stringify(requestBody)` emits Zod's AST (`{"def":{"type":"pipe",...}}`), which Gemini API rejects with HTTP 400. Also uses deprecated `gemini-1.5-flash` default and shares `EXTRACTION_MODEL` env var with Anthropic. |
| **Anthropic** | [`anthropic.ts`](../../src/server/extraction/providers/anthropic.ts#L15-L122) | `POST https://api.anthropic.com/v1/messages` (`anthropic-version: 2023-06-01`, `max_tokens: 4096`) | `options.model \|\| process.env.EXTRACTION_MODEL \|\| 'claude-3-5-sonnet-20241022'` | Adds `anthropic-beta: pdfs-2024-09-25` when `mimeType === 'application/pdf'`. Ignores `options.schema` (no JSON mode / tool schema enforcement). Uses retired `claude-3-5-sonnet-20241022` default and shares `EXTRACTION_MODEL` env var. |

---

## 3. Pipeline, Enqueue, Worker & Cron Audit

Inspected [`pipeline.ts`](../../src/server/extraction/pipeline.ts), [`worker.ts`](../../src/server/extraction/worker.ts), [`claim.ts`](../../src/server/extraction/claim.ts), [`limits.ts`](../../src/server/extraction/limits.ts), [`enqueue.ts`](../../src/lib/uploads/enqueue.ts), [`actions.ts`](../../src/lib/uploads/actions.ts#L540-L600), [`route.ts`](../../src/app/api/extraction/run/route.ts), [`scripts/extraction-worker.mjs`](../../scripts/extraction-worker.mjs), [`vercel.json`](../../vercel.json), and [`src/lib/supabase/admin.ts`](../../src/lib/supabase/admin.ts).

### `enqueue` Replacement Verification
- **Was `enqueueExtraction` replaced?** **Yes.** [`src/lib/uploads/enqueue.ts`](../../src/lib/uploads/enqueue.ts#L15-L54) is no longer a no-op stub (note [`actions.ts:573`](../../src/lib/uploads/actions.ts#L573) still carries a stale `(stub)` comment). It schedules `processDocument(documentId)` via Next.js `after()` (with dynamic `import('@/server/extraction/pipeline')` promise fallback outside request contexts).
- **Concurrency & Error Handling Gap in `enqueueExtraction`:**
  1. `enqueueExtraction` runs `processDocument(documentId)` directly **without** calling `claimNextDocument()`. Thus `extract_attempts` remains `0` and `extract_locked_at` remains `NULL`, allowing `/api/extraction/run` to claim and process the exact same document concurrently.
  2. Exceptions thrown inside `after()` are only `console.error`-logged (`enqueue.ts:25-28`); `failExtraction()` is never called, leaving the document stuck in `'queued'` until/unless a worker picks it up later.

### Worker, Cron Route & Security Guards
- **Cron scheduling (`vercel.json`):** [`vercel.json`](../../vercel.json) (4 lines) contains only `$schema` and `"framework": "nextjs"` — **no cron schedule is configured** for `/api/extraction/run`.
- **Cron auth (`src/app/api/extraction/run/route.ts`):**
  - Checks `env.CRON_SECRET || process.env.CRON_SECRET` via `x-cron-secret` or `Authorization: Bearer <secret>`.
  - In `NODE_ENV === 'production'`, missing `CRON_SECRET` returns `500`. In non-production when `CRON_SECRET` is unset (its current state in `.env.local`), `POST /api/extraction/run` runs **unauthenticated** (`route.ts:22-37`).
- **`server-only` & service-role usage:**
  - Verified all **12** non-test `.ts` files under `src/server/extraction/**` start with `import 'server-only';` (first line).
  - [`src/lib/supabase/admin.ts`](../../src/lib/supabase/admin.ts#L1-L34) (`import 'server-only';`) creates the `SUPABASE_SERVICE_ROLE_KEY` client used strictly by `pipeline.ts`, `claim.ts`, and `limits.ts`.
  - Daily cap guard in [`limits.ts`](../../src/server/extraction/limits.ts#L18-L49) checks `EXTRACTION_DAILY_CAP` (default `500` bills/firm/UTC-day) against `extraction_runs` before processing (counts `outcomes IN ('success', 'cached')`).

### Pipeline Functional Bugs Found (`pipeline.ts`)
1. **Silent GSTIN Checksum Overwrite (`pipeline.ts:275-288`):**
   - After `suggestGstinRepair()`, if `!validateGstin(supplierGstin).valid && supplierGstin.length === 15`, `pipeline.ts` computes `calculateGstinChecksum(first14)` and **overwrites `raw.supplier_gstin.value`** *before* `validateInvoice()` runs.
   - Impact: Proven by `pipeline.test.ts` Test 1 — `MOCK_NORMAL_INVOICE` supplies invalid GSTIN `27AAACH7409R1ZZ` (expected checksum `'1'`), and `pipeline.ts` silently mutates it to `27AAACH7409R1Z1`, suppresses `supplier_gstin_invalid`, and routes the invoice to `'draft'`. If an LLM misreads any character in positions 1–14, checksum validation is defeated and a fabricated GSTIN is saved as clean.
2. **PDF Multipage Flag Without Truncation (`pipeline.ts:199-204`):**
   - Counts `/\/Type\s*\/Page\b/g`; if `> 5`, sets `isMultipageTruncated = true` (emitting `multipage_truncated`), **but passes the full, untruncated PDF buffer** to the extraction provider.
3. **Duplicate Invoice Check Scope (`pipeline.ts:378-398`):**
   - Queries `invoices` only by `client_id` + `invoice_no_norm` (does **not** filter by `supplier_gstin` or Indian financial year), despite `FLAG_MESSAGES.possible_duplicate` stating *"same invoice number and supplier exists for this client in this financial year"*.

---

## 4. Bill Detail Page & UI Audit

Inspected [`src/app/(app)/app/clients/[id]/bills/[docId]/page.tsx`](../../src/app/(app)/app/clients/%5Bid%5D/bills/%5BdocId%5D/page.tsx) (429 lines), [`ReviewWorkspace.tsx`](../../src/components/review/ReviewWorkspace.tsx), [`src/lib/uploads/queries.ts`](../../src/lib/uploads/queries.ts#L500-L732), and [`src/components/extraction/**`](../../src/components/extraction/index.ts).

- **Auth & Tenant Isolation:** Awaits `requireFirmRole('staff')` before reading dynamic `params`, calls `getBillDetail(docId)` via cookie-based SSR Supabase client (RLS-enforced), and returns `notFound()` unless `detail.client.id === id && detail.client.firm_id === membership.firmId`.
- **Prompt 1 vs Prompt 2 Replacement:** `bills/[docId]/page.tsx` renders Prompt 2's interactive [`ReviewWorkspace`](../../src/components/review/ReviewWorkspace.tsx) (`BillImage`, `ConfidenceMark`, `SupplierHistoryPanel`, `GstinRepairHint`, `EditableField`, `LineItemsEditor`, `FlagPanel`, `ApproveBar`).
- **Dead Prompt 1 Components:** [`ExtractedFields.tsx`](../../src/components/extraction/ExtractedFields.tsx), [`FlagList.tsx`](../../src/components/extraction/FlagList.tsx), and [`LineItemsTable.tsx`](../../src/components/extraction/LineItemsTable.tsx) are exported in `src/components/extraction/index.ts` but have **zero runtime imports** anywhere in `src/`. Only `BillImage` and `ConfidenceMark` are still used.
- **Confidence Formula Drift (`queries.ts:638-670`):** `getBillDetail()` recomputes `overallConfidence` by taking a flat arithmetic mean of **all** `extraction_fields` rows and does not use [`calculateOverallConfidence`](../../src/lib/extraction/confidence.ts#L16-L70) (6 weighted/component scores minus `-0.25` critical / `-0.05` warning flag penalties).

---

## 5. `scripts/eval-extraction.mjs`, `eval/fake/` & Flag Catalogue Audit

### `eval/fake/` Ground Truth Corpus
- Contains **exactly 12 `.json` fixture files** (`bill-01-standard-tax-invoice.json` through `bill-12-torn-illegible.json`), all with synthetic `"ocr_text"` + embedded `"raw_extracted"` + `"ground_truth"` + `"expected_status"` + `"expected_flags"`. There are **zero real scanned image or PDF files** in `eval/fake/` (no `.jpg`, `.png`, `.webp`, or `.pdf`).

### `scripts/eval-extraction.mjs` Disconnection from Production
- [`scripts/eval-extraction.mjs`](../../scripts/eval-extraction.mjs) (927 lines) is **completely disconnected** from `src/`:
  - Imports **zero** files from `src/server/extraction/` or `src/lib/extraction/`.
  - `runMockExtraction()` reads `fixture.raw_extracted` directly from the JSON file instead of invoking `providers/mock.ts` or `pipeline.ts`.
  - `runLiveExtraction()` only calls Gemini `gemini-2.5-flash` using **text-only** `fixture.ocr_text` (no image/PDF multimodal call, no `extractedInvoiceRawSchema`), ignores `--provider anthropic` (silently runs mock), and catches Gemini HTTP errors by silently falling back to mock.
  - Uses divergent confidence (`avg(5 header confidences)` with zero flag penalties) and divergent routing (`draft` only if **both** critical AND warning flag counts are zero). Under production `pipeline.ts` (`confidence >= 0.92 && !hasCritical`), warning-only fixtures **`bill-03` (`confidence: 0.976`)** and **`bill-11` (`confidence: 0.984`)** route to **`draft`**, contradicting their `expected_status: "needs_review"` in the eval fixtures.
  - Also has a CLI display bug: `printAsciiSummary()` (L881) always prints `Summary report written to: eval\results\eval-summary.json` even when `--out <other-path>` is used.

### Flag Catalogue Comparison (Spec vs Code vs Production Emitter)
- [`VALIDATION_FLAG_CODES`](../../src/lib/extraction/types.ts#L7-L30), [`FLAG_MESSAGES`](../../src/lib/extraction/flag-messages.ts), and [`docs/EXTRACTION.md`](../../docs/EXTRACTION.md) define **22** canonical flag codes (`PROMPT_PLAN.md` Prompt 1 originally sketched fewer categories and referenced file paths like `src/lib/extraction/schemas.ts` and `sanitizer.ts` that were reorganized into `src/server/extraction/`).
- Across all production files in `src/`:
  - **21 / 22** flags have emission logic across [`gst-fields.ts`](../../src/lib/extraction/validate/gst-fields.ts), [`arithmetic.ts`](../../src/lib/extraction/validate/arithmetic.ts), [`consistency.ts`](../../src/lib/extraction/validate/consistency.ts), and [`pipeline.ts`](../../src/server/extraction/pipeline.ts).
  - **`illegible` (1 / 22) has ZERO production emitters:** A repo-wide search across `src/` found `illegible` only in `types.ts`, `flag-messages.ts`, unit test fixtures, and `mock.ts` descriptions/filenames (`MOCK_ILLEGIBLE_INVOICE`). Neither `pipeline.ts` nor `src/lib/extraction/validate/*` ever raises `'illegible'`.
  - **Severity & Condition Drift (`eval-extraction.mjs` vs `src/`):**
    - `line_math_mismatch` and `totals_mismatch` are **critical** in `eval-extraction.mjs` (L394, 417), but **warning** in [`arithmetic.ts`](../../src/lib/extraction/validate/arithmetic.ts#L53,L83).
    - `not_a_tax_invoice` checks `is_credit_note` too in `eval-extraction.mjs` (L467), whereas [`consistency.ts`](../../src/lib/extraction/validate/consistency.ts#L45-L60) only checks `is_tax_invoice === false` or `is_bill_of_supply === true`.

---

## 6. Real Measured Numbers (Direct Execution)

### A. Eval Harness Run (`--provider mock`)
Executed:
```powershell
node scripts/eval-extraction.mjs --provider mock --verbose --out "<scratch>\eval-summary.json"
```
Result (Exit 0, `processing_time_ms: 4`, 12 fixtures):

| Metric | Raw `raw_extracted` vs GT *(computed directly on `eval/fake/*.json`)* | After Harness Normalizers & Validators *(reported by `eval-extraction.mjs`)* | Notes |
|---|---|---|---|
| `supplier_gstin` Exact Match | **11 / 12 (91.67%)** | **12 / 12 (100.00%)** | `bill-02` raw `'27AAYPJ9O76P1ZD'` repaired `'O'->'0'` to `'27AAYPJ9076P1ZD'` |
| `invoice_no` Exact Match | **12 / 12 (100.00%)** | **12 / 12 (100.00%)** | — |
| `invoice_date` Exact Match | **1 / 12 (8.33%)** | **12 / 12 (100.00%)** | Raw fixtures use `DD/MM/YYYY` / `DD-MM-YYYY` vs `YYYY-MM-DD` GT (`bill-12` matches `null === null`) |
| `taxable_value` Exact Match | **12 / 12 (100.00%)** | **12 / 12 (100.00%)** | — |
| `total` Exact Match | **12 / 12 (100.00%)** | **12 / 12 (100.00%)** | — |
| **Overall Field Match Rate** | **48 / 60 (80.00%)** | **60 / 60 (100.00%)** | Mock fixture data only (not real OCR/LLM output) |
| **Review Routing Rate** | — | **5 / 12 (41.67%)** | Routed to `needs_review`: `bill-03`, `bill-04`, `bill-05`, `bill-11`, `bill-12` |
| **Routing Status Accuracy** | — | **12 / 12 (100.00%)** | Measured against standalone harness rules (`confidence: 0.11–0.988`); **would drop on `bill-03` & `bill-11` under `pipeline.ts` warning rules** |
| **Silent Error Rate** | — | **0 / 12 (0.00%)** | 0 bills auto-drafted with GT mismatch (against `eval-extraction.mjs` rules) |
| **Simulated Cost (INR)** | — | **Avg ₹0.0299 / bill · Total ₹0.3593** | Derived purely from Gemini token price estimates on `ocr_text.length / 3` + 300 output tokens |

### B. Vitest Extraction Suites
Executed:
```powershell
npx vitest run src/lib/extraction src/server/extraction src/tests/extraction
```
- **Result:** **8 test files passed, 131 tests passed** (0 skipped/failed).
- **Important Caveat:** All tests mock Supabase (`createAdminClient`) and `global.fetch`. No real DB writes or real HTTP calls occurred.

---

## 7. Live LLM Call Verification (Gemini / Anthropic Evidence)

Checked all local environment indicators, DB reachability, commit history, and committed eval artifacts (zero secret values inspected or printed):

1. **`.env.local` & Process Environment Inspection (Presence & Length Only):**
   - **SET in `.env.local`:** `NEXT_PUBLIC_SUPABASE_URL` (`http://127.0.0.1`, len 22), `NEXT_PUBLIC_SUPABASE_ANON_KEY` (len 39), `SUPABASE_SERVICE_ROLE_KEY` (len 39), `NEXT_PUBLIC_DEMO_MODE` (len 4), `NODE_ENV` (len 11), `VERCEL_OIDC_TOKEN` (len 1364).
   - **UNSET / ABSENT in `.env.local` and shell process env:** `EXTRACTION_PROVIDER`, `EXTRACTION_MODEL`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `CRON_SECRET`, `EXTRACTION_DAILY_CAP`, `EXTRACTION_CONCURRENCY`.
   - With `EXTRACTION_PROVIDER` unset, `resolveProvider()` always returns `'mock'`.
2. **Database & `extraction_runs` Check:**
   - `npx supabase status` fails with `docker: command not found (podman also not found)`.
   - TCP port checks to `127.0.0.1:54321` and `127.0.0.1:54322` both returned `TcpTestSucceeded: False`. No local Supabase instance or populated `public.extraction_runs` table exists.
3. **Committed `eval/results/eval-summary.json`:**
   - Timestamp `2026-11-11T22:14:14.823Z` records `"provider": "mock"`, `"total_bills": 12`, `"processing_time_ms": 2`.
4. **Git Commit History:**
   - Reviewed extraction commits (`3c406e7`, `d26cc3b`, `834e09b`, `531f0dc`, `6eed6be`, `e629697`, `130e1c0`, `ca45ff6`). Only mock-mode tests and mock eval outputs were ever committed.
5. **Runtime Blocker Proof:**
   - Verified via Node execution that `JSON.stringify({ responseSchema: extractedInvoiceRawSchema })` produces Zod's internal AST (`{"responseSchema":{"def":{"type":"pipe",...}}}`). Had [`pipeline.ts`](../../src/server/extraction/pipeline.ts#L227) ever invoked [`extractGemini`](../../src/server/extraction/providers/gemini.ts#L47) against the real Gemini REST API, the request would have failed before any successful extraction could occur.
