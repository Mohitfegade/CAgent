# Reviewer R1 — Reconciliation End-to-End Verification (Pack A)

**Repository:** `GST-Sathi-main`  
**Scope:** Multi-pass reconciliation engine, IMS classification, ITC-at-risk calculation, canonical invoice normalization, synthetic eval harness (`npm run recon:eval`), and DB schema / RPC alignment (`20261101000170_reconciliation.sql`, `20261101000175_recon_fixes.sql`, `20261101000176_extraction_fixes.sql`, `20261101000177_review_fixes.sql`).  
**Verification Mode:** Read-only code/schema audit + local Node/Vitest execution. No source files, migrations, scripts, or fixtures were modified (running `npm run recon:eval` regenerated `eval/results/eval-recon.json`).

---

## 1. Executive Summary & Environment Status

| Check | Status | Notes |
| --- | --- | --- |
| `npm run recon:eval` (`scripts/eval-recon.mjs`) | **PASSED** | Exit `0` in `157ms`; 560/560 TP, 0 FP, 0 FN (`100.0%` micro/macro F1); ITC at risk `₹52,200.00` (40 invoices). Confirmed running real `src/` modules + `rules/*.json`. |
| `npx vitest run src/lib/recon src/lib/gstr2b src/lib/rules` | **PASSED** | 8 test files, 64 tests passed (`1.48s`). |
| `npx vitest run src/tests/recon` | **PASSED** | 5 test files, 43 tests passed (`945ms`). |
| Live Postgres RPC (`run_reconciliation`, `set_user_decision`) | **NOT RUN** | `docker info` failed (`docker` CLI unavailable / no local Supabase daemon). |
| `supabase/tests/rls_reconciliation.test.sql` & `src/tests/integration/reconciliation.realdb.test.ts` | **NOT RUN** | Requires running local Supabase/Postgres instance. |

**Bottom line:** Fix Pack A (`20261101000175_recon_fixes.sql`) resolved the critical schema/RPC blockers (`invoices.is_credit_note`, nullable `reconciliation_results.match_pass`, `audit_events.entity_id` UUID type, and `extensions.digest` qualification under `search_path = ''`), and `eval-recon.mjs` genuinely executes the real TypeScript engine against `rules/*.json`. However, **7 functional/parity discrepancies remain** in production queries, fallback normalization, duplicate ITC-at-risk inclusion, and Pass 3 / credit-note edge cases (Section 5).

---

## 2. Exact Command Runs & Metrics

### 2.1 `npm run recon:eval`

Exact captured console output:

```text
========================================================================
GST Saathi — Multi-Pass Reconciliation Evaluation Harness
========================================================================
Fixtures Directory  : C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main\supabase\fixtures\synthetic
Purchase Register   : 535 invoices
GSTR-2B Records     : 520 (470 B2B + 50 CDNR)
Ground Truth Items  : 560 (includes 10 synthetic period_shift cases)

--- Per-Category Evaluation Metrics ---
Category               Total     TP     FP     FN   Precision    Recall        F1
--------------------------------------------------------------------------------
exact_match              350    350      0      0      100.0%    100.0%    100.0%
format_variant            40     40      0      0      100.0%    100.0%    100.0%
char_swap_o0              25     25      0      0      100.0%    100.0%    100.0%
rounding_diff             20     20      0      0      100.0%    100.0%    100.0%
period_shift              10     10      0      0      100.0%    100.0%    100.0%
missing_in_2b             25     25      0      0      100.0%    100.0%    100.0%
missing_in_books          25     25      0      0      100.0%    100.0%    100.0%
duplicate_in_books        15     15      0      0      100.0%    100.0%    100.0%
credit_notes              50     50      0      0      100.0%    100.0%    100.0%
--------------------------------------------------------------------------------
OVERALL (Micro)          560    560      0      0      100.0%    100.0%    100.0%
OVERALL (Macro)            -      -      -      -      100.0%    100.0%    100.0%

--- ITC-at-Risk Calculation ---
Total Invoices at Risk : 40
Missing in 2B Risk     : ₹52,200.00
Amount Mismatch Risk   : ₹0.00
Total ITC at Risk      : ₹52,200.00

Execution Time         : 157ms
Results written to     : C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main\eval\results\eval-recon.json
```

JSON artifact confirmed at `eval/results/eval-recon.json:1-125` (`execution_time_ms: 157`, `unlinked_false_positives: 0`).

### 2.2 Unit & Workflow Test Suites

- `npx vitest run src/lib/recon src/lib/gstr2b src/lib/rules` -> **8 files, 64 tests passed** in `1.48s` (`src/lib/recon/__tests__/matcher.test.ts`, `itc-risk.test.ts`, `src/lib/rules/__tests__/classifier-real-rules.test.ts`, `engine.test.ts`, `src/lib/gstr2b/__tests__/normalize.test.ts`, `parse-json.test.ts`, `parse-csv.test.ts`, `import.test.ts`).
- `npx vitest run src/tests/recon` -> **5 files, 43 tests passed** in `945ms` (`matching-passes.test.ts`, `ims-classification.test.ts`, `itc-risk.test.ts`, `reconciliation-workflow.test.ts`, `cross-tenant-isolation.test.ts`).

### 2.3 Live Database / RLS Verification (`NOT RUN`)

- `docker info` failed (`docker` command not found).
- Consequently, live Postgres execution of `public.run_reconciliation`, `public.set_user_decision`, `supabase/tests/rls_reconciliation.test.sql`, and `src/tests/integration/reconciliation.realdb.test.ts` is **NOT RUN**. All SQL/RPC findings below are verified by static inspection of the migrations and TypeScript callers.

---

## 3. Verification of `eval-recon.mjs` & Synthetic Fixtures

1. **Real `src/` Modules Executed:** `scripts/eval-recon.mjs:36-162` registers a custom Node ESM hook (`module.register`) using TypeScript's `transpileModule` to compile `.ts` files on the fly and resolve `@/` aliases to `src/`. It directly imports and executes:
   - `src/lib/gstr2b/normalize.ts` (`normalizeInvoiceNo`)
   - `src/lib/recon/matcher.ts` (`matchInvoices`)
   - `src/lib/recon/classifier.ts` (`classifyReconciliationResults`)
   - `src/lib/recon/itc-risk.ts` (`calculateItcAtRiskReport`)
   - `src/lib/rules/engine.ts` (`getRule`) backed by `src/lib/rules/lookup.ts` and `src/lib/rules/test-loader.ts` (`createRulesTestSupabaseClient({ rulesDir })`), which reads `rules/*.json` directly from disk (`rules/tolerances.json`, `rules/ims_rules.json`, `rules/statutory_deadlines.json`).
2. **Fixture & Slice Composition Explains Exact Counts:**
   - Disk fixture `supabase/fixtures/synthetic/gstr2b_portal_042026.json` contains **460 B2B** (`350 exact + 40 format_variant + 25 char_swap_o0 + 20 rounding_diff + 25 missing_in_books`) and **50 CDNR** (`510` total GSTR-2B records).
   - Disk fixture `supabase/fixtures/synthetic/purchase_register_042026.json` contains **525** purchase records (`350 + 40 + 25 + 20 + 25 missing_in_2b + 15 duplicate_in_books + 50 credit_note`), with `defects_manifest.json` holding `550` items (and zero `period_shift` cases).
   - Because `defects_manifest.json` lacks `period_shift`, `scripts/eval-recon.mjs:200-271,438-455` (`buildSyntheticPeriodShiftSlice`) appends **10** March-dated (`2026-03-20..29`) / April-2B (`042026`) items to both `booksInvoices` (`525 + 10 = 535`), `records` (`460 + 10 = 470 B2B`, `510 + 10 = 520` total), and `groundTruthItems` (`550 + 10 = 560`).
3. **Why ITC Risk = `₹52,200.00` (40 Invoices) and Mismatch Risk = `₹0.00`:**
   - Direct sum of tax in `purchase_register_042026.json`: the `25` genuine `missing_in_2b` rows total **`₹43,200.00`**, and the `15` `duplicate_in_books` rows total **`₹9,000.00`** (`₹43,200 + ₹9,000 = ₹52,200.00`; `25 + 15 = 40` invoices — see Discrepancy D3).
   - In `scripts/gen-synthetic.mjs:283-331`, all `20 rounding_diff` fixtures perturb only `taxable_value` (`+0.75` or `+1.50`) while writing identical `cgst`/`sgst`/`igst` to both books and GSTR-2B, so `diff_tax === 0` and `mismatch_risk === 0` (`₹0.00`).

---

## 4. Verified Invariants

### 4.1 `run_reconciliation` 6-Arg Signature & `audit_events.entity_id` UUID Fix
- **6-arg RPC signature aligned:** `supabase/migrations/20261101000175_recon_fixes.sql:21-28` defines `public.run_reconciliation(p_client_id uuid, p_period_fp text, p_import_id uuid, p_results jsonb, p_counts jsonb, p_total_itc_at_risk numeric)`, matching `supabase/migrations/20261101000170_reconciliation.sql:68-75`, `src/lib/database.types.ts:798-800`, and `src/lib/recon/run.ts:247-254`. (Note: no `p_return_period` / `p_rule_snapshot_id` / `p_itc_risk_paise` params exist anywhere in the schema; the actual canonical param names are `p_period_fp`, `p_import_id`, `p_total_itc_at_risk`.)
- **`audit_events.entity_id` fixed (`uuid`, not `text`):** `supabase/migrations/20261101000090_audit_alerts.sql:15` defines `audit_events.entity_id` as `uuid not null`, and `20261101000150_review.sql:20-29` added `payload`/`payload_hash` and dropped the rigid `audit_events_action_check`. Migration `170` (`lines 212, 339`) previously inserted `v_run_id::text` and `p_result_id::text`; Migration `175` fixed both `run_reconciliation` (`line 165`: `v_run_id`) and `set_user_decision` (`line 297`: `p_result_id`) to pass raw `uuid`, and qualified `extensions.digest(...)` (`lines 176, 279`) so `set search_path = ''` succeeds.
- **`invoices.is_credit_note` added:** `20261101000175_recon_fixes.sql:11-12` adds `is_credit_note boolean not null default false`, matching `src/lib/database.types.ts:424` and `src/lib/recon/run.ts:123,171`.

### 4.2 `match_pass IS NULL` Preservation & JSON Payload Keys
- Migration `20261101000060_reconciliation.sql:52` declared `match_pass smallint not null default 1`, and Migration `170` (`line 181`) used `coalesce((v_rec->>'match_pass')::smallint, 1)`, silently turning `null` into `1`.
- Migration `175` (`lines 14-16, 134`) drops `NOT NULL` and `DEFAULT` on `reconciliation_results.match_pass` and inserts `nullif(v_rec->>'match_pass', '')::smallint`, matching `src/lib/database.types.ts:482` (`number | null`), `src/lib/domain/reconciliation.ts:75`, and `src/lib/recon/matcher.ts:392,431` (`match_pass: null` for `missing_in_2b` and `missing_in_books`).
- All 13 JSON keys emitted in `src/lib/recon/run.ts:222-236` (`invoice_id`, `gstr2b_record_id`, `status`, `match_pass`, `diff_taxable`, `diff_tax`, `itc_at_risk` in rupees via `toRupees(riskPaise)`, `ims_suggestion`, `suggestion_reason`, `rule_id`, `pending_deadline`, `diffs`, `user_decision`) align 1-to-1 with `run_reconciliation` in `20261101000175_recon_fixes.sql:114-144`.

### 4.3 Canonical `normalizeInvoiceNo` Consistency (JS & Review SQL)
- `src/lib/gstr2b/normalize.ts:21-48` (transliterates Devanagari `०-९`, uppercases, splits on `[\s/\-_\\.:#,]+`, strips punctuation and per-segment leading zeros while preserving `'0'`, then strips overall leading zeros) is the single JS implementation used/re-exported by:
  - `src/lib/extraction/normalize/text.ts:16`
  - `src/lib/domain/purchases.ts:94`
  - `src/lib/gstr2b/parse-json.ts:207,285` and `parse-csv.ts:205`
  - `src/server/extraction/pipeline.ts:388,567`
  - `src/lib/review/actions.ts:355`
  - `src/lib/recon/matcher.ts:204,251,316`
  - `scripts/eval-recon.mjs:227,245,391,421`
- `save_invoice_edits` (`20261101000177_review_fixes.sql:78-116`) mirrors the exact Devanagari + segment-split + per-segment-zero-strip algorithm in SQL when `invoice_no_norm` is omitted. *(See Discrepancy D2 for `complete_extraction`.)*

### 4.4 `itc-risk.ts` Credit Note & Amount Mismatch Math
- `getSignedTaxPaise` (`src/lib/recon/itc-risk.ts:73-89`) converts amounts to integer paise and normalizes `is_credit_note === true` to `-Math.abs(cgst + sgst + igst + cess)` regardless of whether books stored negative values or GSTR-2B portal stored positive magnitudes.
- In `calculateItemItcAtRisk` (`lines 111-123`), `missing_in_2b` credit notes have negative `taxPaise`, which `Math.max(0, taxPaise)` clamps to `0` so un-reported credit notes never inflate ITC at risk.
- For `status === 'mismatch'` (`lines 126-149`), risk is booked strictly as `booksTaxPaise - recTaxPaise` when `recTaxPaise < booksTaxPaise` (e.g., regular invoice where books > 2B, or credit note where 2B reduces ITC more than books).

---

## 5. Remaining Defects, Divergences & Edge Cases

### D1 (High): `startReconciliationRun` Loads ALL Approved Invoices Regardless of `period_fp`
- **Locations:** `src/lib/recon/run.ts:88-95` vs `src/lib/recon/run.ts:120-127`
- **Issue:** Step 3 fetches `gstr2b_records` scoped to a single `periodFp` import (`targetImportId`), whereas Step 4 queries `invoices` filtered only by `.eq('client_id', clientId).eq('status', 'approved').is('deleted_at', null)` with **no `period_fp` filter** (despite `invoices.period_fp` existing in `20261101000030_purchases.sql:56` and `database.types.ts:424`).
- **Impact:** Once a client has approved invoices across >= 2 return periods, reconciling any single `periodFp` pulls every historical period's approved invoices into `matchInvoices`, flagging prior-period invoices as `missing_in_2b` and inflating `total_itc_at_risk` / `counts.missing_in_2b`. *(Note: Pass 3 `period_shift` legitimately allows adjacent-period books invoices, so any period scoping must handle `periodFp` + prior adjacent month or already-reconciled exclusions carefully.)*

### D2 (High): `complete_extraction` SQL Fallback Diverges from `normalizeInvoiceNo` & Drops `is_credit_note`
- **Locations:** `supabase/migrations/20261101000176_extraction_fixes.sql:107-111`, `src/lib/recon/matcher.ts:204`, `src/server/extraction/pipeline.ts:555-580`
- **Issue:**
  1. When `p_payload->'invoice'->>'invoice_no_norm'` is omitted, `complete_extraction` (`176:107-111`) falls back to `nullif(upper(regexp_replace(v_invoice_no, '[^a-zA-Z0-9]', '', 'g')), '')`, which does **not** strip per-segment/overall leading zeros (`INV-001` -> `'INV001'` instead of `'INV1'`) and does **not** transliterate Devanagari digits (`०-९`). While `pipeline.ts:388,567` passes JS-computed `invoice_no_norm`, direct RPC callers omitting it persist incompatible norms.
  2. `matcher.ts:204` uses `inv.invoice_no_norm || normalizeInvoiceNo(inv.invoice_no)` — trusting a stale/divergent DB `invoice_no_norm` verbatim instead of normalizing via `normalizeInvoiceNo`, which would cause Pass 1/2/3 misses (`'INV001'` vs `'INV1'`).
  3. `complete_extraction` (`176:135-210`) and `pipeline.ts:555-580` never set `invoices.is_credit_note`, leaving all OCR-extracted credit notes with `is_credit_note = false` unless manually updated later.

### D3 (High): `duplicate_in_books` Double-Counts ₹9,000 ITC Risk & Mis-Flags Pass 3/4 Originals
- **Locations:** `src/lib/recon/classifier.ts:217-235`, `src/lib/recon/itc-risk.ts:111-123`, `src/lib/recon/run.ts:200,221`, `scripts/eval-recon.mjs:486`
- **Issues:**
  1. **Duplicate ITC-at-risk inflation (`₹52,200` vs `₹43,200`):** After 1:1 matching in `matcher.ts`, the 15 `duplicate_in_books` copies become `status: 'missing_in_2b'`. `classifier.ts:231-238` marks them `suggestion: 'reject'` (`duplicate_in_books`), **without altering `status`** or excluding them in `itc-risk.ts:111-123`. In `eval-recon.mjs:486`, `calculateItcAtRiskReport(matchResults)` isn't even passed `classifiedResults`. Result: `total_itc_at_risk` reports `₹52,200.00` across `40` invoices (`25` missing `₹43,200` + `15` duplicate copies `₹9,000` already claimed via the matched originals), both in `eval-recon.mjs` and in `run.ts:200,221`.
  2. **Pass 3 / Pass 4 / double-missing duplicate collision (`classifier.ts:231`):** `if ((booksInvoiceCounts.get(key) || 0) > 1 && match.status !== 'matched') { isDupe = true; }` — if a duplicated invoice originally matched via Pass 3 (`period_shift`), Pass 4 (`fuzzy_match`), or Pass 2 (`mismatch`), **both** the matched original and the duplicate copy have `status !== 'matched'`, so **both** are classified as `reject` (`duplicate_in_books`). Same if both copies are `missing_in_2b`.
  3. **Un-normalized duplicate key (`classifier.ts:220,230`):** Uses raw `m.invoice.supplier_gstin` and `m.invoice.invoice_no_norm || m.invoice.invoice_no` without calling `normalizeInvoiceNo(...)` or trimming/uppercasing GSTIN.

### D4 (Medium): `eval-recon.mjs` Parameter & Coverage Divergences from Production `run.ts`
- **Locations:** `scripts/eval-recon.mjs:474-486` vs `src/lib/recon/run.ts:177-200`, `supabase/fixtures/synthetic/defects_manifest.json:5-7`
- **Issues:**
  1. `eval-recon.mjs:474-477` hardcodes `taxTolerance: 2.0` (only reading `amount_tolerance = 1.0` for `taxableTolerance`), whereas `run.ts:187-190` uses `amountTol` (`1.0`) for **both** `taxableTolerance` and `taxTolerance`.
  2. `eval-recon.mjs:486` calls `calculateItcAtRiskReport(matchResults)` before classification; `run.ts:200` passes `classifiedResults`.
  3. `gen-synthetic.mjs:283-331` creates `rounding_diff` fixtures with identical tax on both sides (`diff_tax = 0`), leaving `mismatch_risk` (`₹0.00`) unexercised by `npm run recon:eval`.
  4. `defects_manifest.json:5-7` (`gen-synthetic.mjs:86-88`) states `total_gstr2b_invoices: 450, total_gstr2b_records: 500`, whereas the actual generated `gstr2b_portal_042026.json` has `460` B2B + `50` CDNR = `510` records (`+ 10` synthetic = `520` in eval).

### D5 (Medium): `period_shift` Pass 3 Boundary Edge Cases
- **Locations:** `src/lib/recon/matcher.ts:309-314`
- **Issues:**
  1. `inv.fy === rec.fy` requires Indian FY equality between `invoice_date` and `rec.doc_date`: an invoice dated `2026-03-31` (FY `2025-2026`) whose supplier recorded `doc_date = '2026-04-01'` (FY `2026-2027`) in April `042026` 2B fails Pass 3 even though `inv` and `rec` are adjacent months. (It only passes in `eval-recon.mjs` because the synthetic slice sets both `invoice_date` and `doc_date` to `2026-03-XX`.)
  2. `isAdjacentPeriod` checks `Math.abs(...) === 1` symmetrically, so an `invoice_date` in `2026-05-XX` (one month *after* `042026` return period) also matches a `2026-04-XX` 2B record as `period_shift` instead of flagging a future-dated timing anomaly.

### D6 (Medium): Credit Note & `pending_deadline` Edge Cases (`monthly` vs `QRMP`)
- **Locations:** `src/lib/recon/classifier.ts:58-86,116-134`
- **Issues:**
  1. `classifier.ts:121` computes deadline from `match.record?.return_period_fp || '042026'`. When a credit note exists in books (`match.invoice.is_credit_note === true`) but is `missing_in_2b` (`match.record` is `undefined`), it silently falls back to hardcoded `'042026'` rather than the run's `periodFp` (and sets `suggestion: 'pending'` with `pending_deadline` even though the credit note is not on IMS).
  2. `calculatePendingDeadline` (`line 75`) adds `periodCount * 3` months (`3` months when `isQrmp = true`, `periodCount = 1`). This assumes `periodFp` is the **quarter-end** month (`03/06/09/12`); if `periodFp` is `042026` (month 1 of Q1), `4 + 3 = 7` produces `2026-07-31` instead of `2026-09-30` (end of next quarter). Also, invalid `mm` outside `01..12` is not validated (`line 71`).

### D7 (Low): `reconciliation_runs.rule_snapshot_id` Remains Unpopulated (`NULL`)
- **Locations:** `supabase/migrations/20261101000060_reconciliation.sql:17`, `20261101000175_recon_fixes.sql:81-108`, `src/lib/recon/run.ts:247-254`
- **Issue:** `reconciliation_runs` defines `rule_snapshot_id uuid references rule_snapshots(id)`, and `run.ts` reads `rule_params` dynamically during execution, but `run_reconciliation` accepts no snapshot parameter and never sets `rule_snapshot_id`. Individual `reconciliation_results.rule_id` values *are* populated from `getRule()`.

---

## 6. File & Symbol Verification Matrix

- `scripts/eval-recon.mjs` (`buildSyntheticPeriodShiftSlice` `:200-271`, module loader `:36-162`, matcher/classifier/itc-risk calls `:466-486`)
- `scripts/gen-synthetic.mjs` (`generateSyntheticDataset` `:78-486`)
- `supabase/fixtures/synthetic/{gstr2b_portal_042026.json, purchase_register_042026.json, defects_manifest.json}`
- `eval/results/eval-recon.json` (`:1-125`)
- `src/lib/recon/matcher.ts` (`matchInvoices`, Passes 1–4, `:204,251,309-316,392,431`)
- `src/lib/recon/classifier.ts` (`calculatePendingDeadline` `:58-86`, `classifyMatchResult` `:91-207`, `classifyReconciliationResults` `:212-248`)
- `src/lib/recon/itc-risk.ts` (`getSignedTaxPaise` `:73-89`, `calculateItemItcAtRisk` `:105-152`, `calculateItcAtRiskReport` `:157-213`)
- `src/lib/recon/run.ts` (`startReconciliationRun` `:33-260`)
- `src/lib/gstr2b/normalize.ts` (`normalizeInvoiceNo` `:21-48`)
- `src/lib/rules/{engine.ts, lookup.ts, test-loader.ts}`, `rules/{tolerances.json, ims_rules.json, statutory_deadlines.json}`
- `src/lib/database.types.ts` (`:364, 424, 482, 798, 804`) and `src/lib/domain/reconciliation.ts` (`:28-113`)
- `supabase/migrations/{20261101000060_reconciliation.sql, 20261101000090_audit_alerts.sql, 20261101000150_review.sql, 20261101000170_reconciliation.sql, 20261101000175_recon_fixes.sql, 20261101000176_extraction_fixes.sql, 20261101000177_review_fixes.sql}`
