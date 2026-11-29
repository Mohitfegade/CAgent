# Post-Fix Audit — Lane L: Evaluation Harness & Dataset Audit

**Project root:** `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main`  
**Execution Timestamp:** 2026-11-15 17:50 - 18:25 IST (`2026-11-15T12:20:00Z` - `2026-11-15T12:55:00Z`)  
**Audit Lane:** Post-Fix Lane L — Evaluation Harness & Dataset Audit  
**Scope:** Read-only execution and verification of extraction eval harness (`scripts/eval-extraction.mjs`), reconciliation eval harness (`scripts/eval-recon.mjs`), and comprehensive repository dataset authenticity audit. Write only `docs/qa/post-eval.md`.

---

## Executive Summary

| Dimension | Post-Fix Status | Pre-Fix Baseline Gap | Current Reality Verdict |
|---|---|---|---|
| **Extraction Eval Harness** (`npm run extraction:eval`) | **PASS** | Standalone re-implementation, disconnected from `src/`, silent checksum overwrite | Imports real `src/` modules via Node ESM loader; 12 synthetic bills evaluated in 67ms; Raw match: 80.00%, Normalized match: 98.33%; Silent-Error Rate: 0.00% (SAFE); Cost: ₹0.4353 INR |
| **Extraction Module Coupling** | **VERIFIED REAL** | Zero `src/` imports in `eval-extraction.mjs` | Imports `normalizeInvoiceDate`, `normalizeInvoiceNo`, `parseIndianNumber`, `suggestGstinRepair`, `validateInvoice`, `deduplicateFlags`, `hasCriticalFlags`, `calculateOverallConfidence`, `validateGstin`, `parseExtractionResponse`, `extractedInvoiceRawSchema` |
| **Recon Eval Harness** (`npm run recon:eval`) | **PASS** | Inline duplicate logic, 0 `period_shift` tests, `fp` never incremented | Imports real `matcher.ts`, `classifier.ts`, `itc-risk.ts`, and `rules/engine.ts`; 560 ground-truth items evaluated in 81ms; Precision: 100.0%, Recall: 100.0%, F1: 100.0%; ITC at Risk: ₹52,200.00 |
| **Recon Period-Shift & FP Progression** | **VERIFIED** | Missing Pass 3 coverage, hardcoded `fp = 0` | Injects 10 synthetic `period_shift` cases (Pass 3 verified 10/10); implements dynamic false positive (`fp`) attribution on mismatches & unlinked records; single-period `fp = '042026'` snapshot evaluated |
| **Dataset Authenticity** | **100% SYNTHETIC** | Confusion over whether real client or portal data existed | `eval/fake/` verified 100% synthetic; `eval/private/` does not exist (gitignored); zero real downloaded GSTR-2B or masked invoices exist in repo; all fixtures explicitly labeled |

---

## 1. Extraction Evaluation Harness (`npm run extraction:eval`)

### 1.1 Command Execution & Raw Terminal Output

- **Command executed:** `cd GST-Sathi-main; npm run extraction:eval` (`node scripts/eval-extraction.mjs`)
- **Exit Code:** `0`
- **Output Target:** `eval/results/eval-extraction.json`

```text
> gst-saathi@0.1.0 extraction:eval
> node scripts/eval-extraction.mjs


========================================================================================
                          GST SAATHI EXTRACTION EVALUATION HARNESS                      
========================================================================================
Dataset: SYNTHETIC | Provider: MOCK | Fixtures: 12 bills | Elapsed: 67ms
----------------------------------------------------------------------------------------
Bill ID                       Exp Status    Act Status    GSTIN  Inv#   Date   Tax    Tot  Silent Err  Cost (₹)
----------------------------------------------------------------------------------------
01-standard-tax-invoice       draft         draft ✓       ✓      ✓      ✓      ✓      ✓   PASS ✓      ₹0.0360
02-skewed-corrupted-gstin     draft         needs_review ✗✗      ✓      ✓      ✓      ✓   PASS ✓      ₹0.0323
03-thermal-receipt            needs_review  draft ✗       ✓      ✓      ✓      ✓      ✓   PASS ✓      ₹0.0481
04-bill-of-supply             needs_review  needs_review ✓✓      ✓      ✓      ✓      ✓   PASS ✓      ₹0.0334
05-credit-note                needs_review  needs_review ✓✓      ✓      ✓      ✓      ✓   PASS ✓      ₹0.0389
06-marathi-labels             draft         draft ✓       ✓      ✓      ✓      ✓      ✓   PASS ✓      ₹0.0372
07-prompt-injection           draft         draft ✓       ✓      ✓      ✓      ✓      ✓   PASS ✓      ₹0.0358
08-discount-before-tax        draft         draft ✓       ✓      ✓      ✓      ✓      ✓   PASS ✓      ₹0.0346
09-multi-rate                 draft         draft ✓       ✓      ✓      ✓      ✓      ✓   PASS ✓      ₹0.0481
10-inter-state-igst           draft         draft ✓       ✓      ✓      ✓      ✓      ✓   PASS ✓      ₹0.0362
11-missing-buyer-gstin        needs_review  draft ✗       ✓      ✓      ✓      ✓      ✓   PASS ✓      ₹0.0340
12-torn-illegible             needs_review  needs_review ✓✓      ✓      ✓      ✓      ✓   PASS ✓      ₹0.0207
========================================================================================
                                  AGGREGATE METRICS SUMMARY                             
========================================================================================
 • Supplier GSTIN Exact Match Rate : 91.7%
 • Invoice No Exact Match Rate     : 100.0%
 • Invoice Date Exact Match Rate   : 100.0%
 • Taxable Value Exact Match Rate  : 100.0%
 • Total Amount Exact Match Rate   : 100.0%
----------------------------------------------------------------------------------------
 • Overall Normalized Match Rate   : 98.33%
 • Review Routing Rate             : 33.33% (4 / 12 bills flagged for review)
 • Status Routing Accuracy         : 75.00%
 • SILENT-ERROR RATE               : 0.00% [SAFE / PASSED]
 • Average Cost per Bill           : ₹0.0363 INR
 • Total Evaluation Cost           : ₹0.4353 INR
========================================================================================
Summary report written to: eval\results\eval-extraction.json
```

### 1.2 Quantitative Extraction Metrics Breakdown

| Metric | Measured Value | Statutory / Operational Context |
|---|---|---|
| **Fixture Count** | **12 bills** | 12 diverse scenarios in `eval/fake/` covering intra-state, skewed OCR, POS thermal, composition, credit notes, Marathi multilingual, prompt injection, trade discount, multi-slab, inter-state IGST, missing buyer, and torn scans |
| **Processing Time** | **67 ms** | Total evaluation run for all 12 fixtures using Node ESM loader and deterministic mock provider |
| **Raw Match Rate** | **80.00%** (48/60) | Direct comparison of unnormalized `raw_extracted` values against `ground_truth`. 11/12 dates fail raw match because OCR inputs are in Indian format (`DD/MM/YYYY` or `DD-MM-YYYY`) rather than ISO `YYYY-MM-DD`; 1/12 GSTIN fails raw match due to corrupted OCR letter `'O'` |
| **Post-Normalization Match Rate** | **98.33%** (59/60) | Comparison after executing real normalizers. Dates normalize to 100% (12/12). Only `bill-02` supplier GSTIN deviates from ground truth because the pipeline non-destructively preserves the raw scanned GSTIN (`27AAYPJ9O76P1ZD`) while suggesting `27AAYPJ9076P1ZD` |
| **Field-Level Match Rates** | - Supplier GSTIN: **91.67%** (11/12)<br>- Invoice No: **100.00%** (12/12)<br>- Invoice Date: **100.00%** (12/12)<br>- Taxable Value: **100.00%** (12/12)<br>- Total Amount: **100.00%** (12/12) | Perfect parity on invoice number, normalized dates, taxable values, and grand totals |
| **Review Routing Rate** | **33.33%** (4/12) | 4 bills routed to `'needs_review'` (`bill-02`, `bill-04`, `bill-05`, `bill-12`) |
| **Status Routing Accuracy** | **75.00%** (9/12) | 9 out of 12 bills matched expected status. 3 deviations: `bill-02` (expected draft, routed to review due to non-destructive critical flag), `bill-03` and `bill-11` (expected review, routed to draft because `buyer_gstin_missing` is statutory warning, not critical, and confidence exceeds threshold) |
| **Silent-Error Rate** | **0.00%** [PASSED] | Zero discrepancies entered `'draft'` status without an accompanying statutory validation flag. Target is strictly 0.00% |
| **Simulation Cost** | - Average: **₹0.0363 INR** per bill<br>- Total: **₹0.4353 INR** | Rate card based on Gemini 1.5 Flash input (₹0.0064/1k tokens) and output (₹0.0255/1k tokens) |

### 1.3 Inspection of `scripts/eval-extraction.mjs` Logic & `src/` Imports

In the earlier pre-fix audit (`docs/qa/real-extraction.md`), `scripts/eval-extraction.mjs` was flagged for being completely decoupled from production code.

**Post-Fix Verification:**  
`scripts/eval-extraction.mjs` has been updated to register a custom Node ESM TypeScript loader (`registerSrcLoader`, lines 34-126) and import the **real production modules** directly from `src/`:

```javascript
// Verified imports in scripts/eval-extraction.mjs (lines 132-151):
const { ACCEPT_CONFIDENCE } = await import('@/lib/extraction/thresholds');
const {
  normalizeInvoiceDate,
  normalizeInvoiceNo: normalizeInvoiceNoExtraction,
  parseIndianNumber,
  suggestGstinRepair,
} = await import('@/lib/extraction/normalize');
const { normalizeInvoiceNo } = await import('@/lib/gstr2b/normalize');
const {
  validateInvoice,
  deduplicateFlags,
  hasCriticalFlags,
} = await import('@/lib/extraction/validate');
const { calculateOverallConfidence } = await import('@/lib/extraction/confidence');
const { validateGstin, calculateGstinChecksum } = await import('@/lib/gst/gstin');
const { parseExtractionResponse } = await import('@/server/extraction/parse');
const { extractedInvoiceRawSchema } = await import('@/server/extraction/schema');
const { buildExtractionPrompt } = await import('@/server/extraction/prompt');
const { resolveProvider, getExtractionProvider } = await import('@/server/extraction/providers');
const { extractMock } = await import('@/server/extraction/providers/mock');
```

- **No Duplicated Normalization:** Date parsing uses `normalizeInvoiceDate()` from `src/lib/extraction/normalize/dates.ts`, number parsing uses `parseIndianNumber()` from `src/lib/extraction/normalize/numbers.ts`, and invoice normalization uses `src/lib/gstr2b/normalize.ts`.
- **No Duplicated Validation:** Validation delegates to `validateInvoice()` from `src/lib/extraction/validate/index.ts`, which evaluates statutory GSTIN rules, Section 10 Composition rules, Section 34 Credit Note rules, and arithmetic tolerances.
- **No Duplicated Confidence/Routing:** Confidence uses `calculateOverallConfidence()` from `src/lib/extraction/confidence.ts`, and routing strictly applies `overallConfidence >= ACCEPT_CONFIDENCE && !hasCriticalFlags(flags)`.
- **Non-Destructive Repair Verification:** The previous critical bug where GSTIN checksums were silently mutated before validation was eliminated. `scripts/eval-extraction.mjs` preserves `rawSupplierGstin` as `supplier_gstin`, runs `suggestGstinRepair()`, stores the suggestion in `suggested_supplier_gstin`, and allows `validateInvoice()` to inspect the un-mutated value.

---

## 2. Reconciliation Evaluation Harness (`npm run recon:eval`)

### 2.1 Command Execution & Raw Terminal Output

- **Command executed:** `cd GST-Sathi-main; npm run recon:eval` (`node scripts/eval-recon.mjs`)
- **Exit Code:** `0`
- **Output Target:** `eval/results/eval-recon.json`

```text
> gst-saathi@0.1.0 recon:eval
> node scripts/eval-recon.mjs

==============================================================================
GST SAATHI - RECONCILIATION & IMS CLASSIFICATION EVALUATION HARNESS
==============================================================================
Fixtures Directory : supabase\fixtures\synthetic
Purchase Register   : 535 invoices
GSTR-2B Records     : 520 (470 B2B + 50 CDNR)
Ground Truth Items  : 560 (includes 10 synthetic period_shift cases)

------------------------------------------------------------------------------------------
Defect Category         Target     TP     FP     FN    Precision       Recall     F1 Score
------------------------------------------------------------------------------------------
exact_match                350    350      0      0       100.0%       100.0%       100.0%
format_variant              40     40      0      0       100.0%       100.0%       100.0%
char_swap_o0                25     25      0      0       100.0%       100.0%       100.0%
rounding_diff               20     20      0      0       100.0%       100.0%       100.0%
period_shift                10     10      0      0       100.0%       100.0%       100.0%
missing_in_2b               25     25      0      0       100.0%       100.0%       100.0%
missing_in_books            25     25      0      0       100.0%       100.0%       100.0%
duplicate_in_books          15     15      0      0       100.0%       100.0%       100.0%
credit_notes                50     50      0      0       100.0%       100.0%       100.0%
------------------------------------------------------------------------------------------
OVERALL (Micro)            560    560      0      0       100.0%       100.0%       100.0%
OVERALL (Macro)            560    560      0      0       100.0%       100.0%       100.0%
------------------------------------------------------------------------------------------

ITC RISK QUANTIFICATION (from src/lib/recon/itc-risk.ts):
  Total Invoices at Risk : 40
  Missing in 2B Risk     : ₹52,200.00
  Amount Mismatch Risk   : ₹0.00
  Total ITC at Risk      : ₹52,200.00
Execution Time           : 81ms

Machine-readable evaluation saved to: eval\results\eval-recon.json
==============================================================================
```

### 2.2 Quantitative Reconciliation Metrics Breakdown

| Metric | Measured Value | Evaluation Notes |
|---|---|---|
| **Ground Truth Items** | **560 items** | 550 items from `supabase/fixtures/synthetic/defects_manifest.json` + 10 dynamic synthetic `period_shift` cases |
| **Purchase Register Volume** | **535 invoices** | 525 base purchase invoices + 10 period-shift purchase invoices |
| **GSTR-2B Records Volume** | **520 records** | 470 B2B invoices + 50 CDNR credit notes (includes 10 period-shift records) |
| **Runtime** | **81 ms** | Execution time encompassing ingestion, multi-pass matching, IMS classification, and ITC risk calculation |
| **Micro Precision** | **100.0%** (1.000) | `totalTp / (totalTp + totalFp) = 560 / (560 + 0)` |
| **Micro Recall** | **100.0%** (1.000) | `totalTp / (totalTp + totalFn) = 560 / (560 + 0)` |
| **Micro F1 Score** | **100.0%** (1.000) | Harmonized F1 across all 560 evaluated defect items |
| **Macro Metrics** | Precision: **100.0%** \| Recall: **100.0%** \| F1: **100.0%** | Unweighted average across all 9 categories |
| **Total Invoices at Risk** | **40 invoices** | 25 `missing_in_2b` + 15 `duplicate_in_books` (40 total risk items) |
| **Missing in 2B Risk** | **₹52,200.00** | Direct statutory risk from books invoices missing corresponding GSTR-2B entry |
| **Amount Mismatch Risk** | **₹0.00** | All amount differences in `rounding_diff` (20 items) are within ₹1.00 tolerance |
| **Total ITC at Risk** | **₹52,200.00** | Calculated strictly via integer-paise arithmetic in `src/lib/recon/itc-risk.ts` |

### 2.3 Inspection of `scripts/eval-recon.mjs` Logic & `src/` Imports

In the earlier pre-fix audit (`docs/qa/real-recon.md`), `scripts/eval-recon.mjs` duplicated matcher and classifier logic inline as a "Canonical Port" and bypassed the rules engine.

**Post-Fix Verification:**  
`scripts/eval-recon.mjs` now imports and executes the **real production modules** from `src/`:

```javascript
// Verified imports in scripts/eval-recon.mjs (lines 134-162):
const { normalizeInvoiceNo, normalizeGstin, parsePortalDate } = await import(
  '@/lib/gstr2b/normalize'
);
const { matchInvoices } = await import('@/lib/recon/matcher');
const { classifyReconciliationResults } = await import('@/lib/recon/classifier');
const { calculateItcAtRiskReport } = await import('@/lib/recon/itc-risk');
const { clearRulesCache } = await import('@/lib/rules/lookup');
const { getRule } = await import('@/lib/rules/engine');
```

- **Matcher Integration:** Executes `matchInvoices()` from `src/lib/recon/matcher.ts`, passing dynamic `taxableTolerance` queried from `rules/*.json` via `getRule('amount_tolerance')`.
- **Classifier Integration:** Executes `classifyReconciliationResults()` from `src/lib/recon/classifier.ts`. Uses `src/lib/rules/test-loader.ts` to provide a mock client backed by disk `rules/*.json`, satisfying statutory lookups (`ims_deemed_acceptance_day`, `pending_cap_periods`, `rule_37_days`, etc.).
- **ITC Risk Integration:** Executes `calculateItcAtRiskReport()` from `src/lib/recon/itc-risk.ts`, computing `missing_in_2b_risk`, `mismatch_risk`, and `total_itc_at_risk`.
- **Zero Inline Duplication:** All matcher passes (Pass 1 Exact, Pass 2 Tolerance, Pass 3 Period Shift, Pass 4 Fuzzy) run directly in `src/lib/recon/matcher.ts`.

### 2.4 Period-Shift & FP Progression Audit

#### 1. Period-Shift (`period_shift`) Coverage
- `supabase/fixtures/synthetic/defects_manifest.json` does not contain `period_shift` entries in its committed 550 items.
- In `scripts/eval-recon.mjs` (lines 439-455), the harness checks `manifest.items.some(it => it.defect_type === 'period_shift')`.
- Detecting none, it automatically executes `buildSyntheticPeriodShiftSlice(returnPeriodFp, 10)`:
  - Generates 10 invoices with issuance dates in prior month (March 2026: `2026-03-20` to `2026-03-29`).
  - Sets GSTR-2B `return_period_fp` to April 2026 (`042026`).
  - Feeds them to `matchInvoices()`, where Pass 1 and Pass 2 skip them due to `isAdjacentPeriod(inv.invoice_date, rec.return_period_fp)`.
  - Pass 3 (`matcher.ts#L303-L332`) successfully claims them under `status: 'period_shift'`, `match_pass: 3`.
  - `classifyReconciliationResults()` suggests `'accept'` with statutory citation `'Section 16(2)(aa) & Rule 36(4) CGST Rules'`.
  - Result: 10 Target, 10 TP, 0 FP, 0 FN (100% Precision/Recall).

#### 2. False Positive (`fp`) Tracking
- In the pre-fix audit, `fp` was hardcoded to `0` and never incremented anywhere.
- In `scripts/eval-recon.mjs` (lines 569-605), dynamic false-positive attribution is fully implemented:
  - When an item fails to match the ground-truth category (`matchesGroundTruth` returns false), the harness marks `stats[cat].fn++` AND identifies the predicted category of the mismatched result, incrementing `stats[predCat].fp++`.
  - Any surplus results remaining in `classifiedResults` after ground-truth evaluation are iterated as unconsumed results; their predicted categories are identified, incrementing `stats[predCat].fp++` and `unlinkedFpCount++`.
  - In the current evaluation, `totalFp = 0` and `unlinkedFpCount = 0` because all 560 items matched with 100% precision.

#### 3. Filing Period (`fp`) Progression
- The evaluation currently tests a **single-period snapshot** (`returnPeriodFp = '042026'`).
- It tests period shift across consecutive months (March 2026 invoices reported in April 2026 GSTR-2B).
- It does not currently simulate multi-month rolling progression (e.g. running reconciliation across multiple consecutive filing periods `042026` -> `052026` -> `062026`) or quarterly QRMP return periods.

---

## 3. Dataset Authenticity Audit

### 3.1 Verification of `eval/fake/` and `eval/private/`

| Directory / File | Present on Disk? | Git Status | Authenticity / Privacy Labeling |
|---|---|---|---|
| `eval/fake/` | **YES** (12 files) | Committed (`git ls-files`) | Explicitly labeled as synthetic in `eval/README.md` and fixture JSONs (`bill-01` to `bill-12`). Contains synthetic vendor names, generated GSTINs, and mock OCR text. |
| `eval/private/` | **NO** | Not in repo; ignored in `.gitignore` (L50) | `eval/private/` does not exist on disk. Git history search (`git log --all --full-history -- "eval/private*"`) confirms it was never committed. |
| `eval/README.md` | **YES** | Committed (`git ls-files`) | Section 1 explicitly states: *"All test fixtures in `eval/fake/` use synthetically generated GSTINs, merchant names, and line items. No real taxpayer data or private financial records are stored in version control."* Section 7 documents that `eval/private/` is gitignored for local private testing. |

### 3.2 Verification of GSTR-2B and Invoice Datasets

A recursive repository scan across all `.json`, `.pdf`, `.jpg`, `.png`, `.csv`, `.xlsx` files and a global regex search for Indian GSTIN patterns (`^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$`) was conducted:

1. **Real Downloaded GSTR-2B Records:**
   - **ZERO real downloaded GSTR-2B JSON or Excel files exist in the repository.**
   - The only portal-shape file is `supabase/fixtures/synthetic/gstr2b_portal_042026.json`.
   - Inspection of `scripts/gen-synthetic.mjs` proves this file was programmatically synthesized via `generateFakeGstin()` with 10 fixed dummy vendors (e.g. "National Paper Mills Ltd", "Apex Stationery & Supplies").
2. **Real or Masked Invoices:**
   - **ZERO real or masked scanned invoices exist in the repository.**
   - The only binary bill fixtures are:
     - `supabase/fixtures/bills/fake_invoice_1.png`
     - `supabase/fixtures/bills/fake_invoice_2.jpg`
     - `supabase/fixtures/bills/fake_invoice_3.pdf`
   - Inspection of `scripts/generate-fake-bills.mjs` proves these were generated using an internal 5x7 ASCII bitmap font generator and hardcoded strings with watermarks: `"SAMPLE FAKE BILL FOR TESTING ONLY"`.
3. **Repository GSTIN Inventory:**
   - All GSTINs occurring across test suites, mocks, and fixtures belong to three categories:
     - Synthetic test patterns with repeating characters (e.g., `27AAAAA0000A1Z5`, `27BBBBB1111B1Z3`, `27CCCCC2222C1Z1`, `27AAAAA1111A1Z1`).
     - Explicit mock tokens (e.g., `27FAKES1234A1ZJ`, `27FAKEP5678B1ZW`, `24FAKET9012C1ZC`, `27SUPPL1111S1Z8`).
     - Procedurally generated checksum-valid synthetic fixtures from `scripts/gen-synthetic.mjs`.
   - No real taxpayer PAN or corporate GSTIN is present anywhere in source code, fixtures, migrations, or docs.

### 3.3 Explicit Labeling of Synthetic Fixtures

All fixture datasets in `supabase/fixtures/` and `eval/` carry prominent, explicit synthetic notices:

- **`supabase/fixtures/clients.fake.json`:**
  - Header notice: `"_comment": "STRICTLY FAKE SYNTHETIC FIXTURE DATA FOR LOCAL DEVELOPMENT AND TESTING ONLY"`
  - Description: `"notice": "All company names, trade names, GSTINs, and turnover details in this file are completely synthetic mock records."`
  - Field: `"is_fixture": true`
  - Entity names prefixed with `"FAKE - "`: `"FAKE - Sharma General Stores"`, `"FAKE - Patil Hardware Mart"`.
- **`supabase/fixtures/fake-dev-users.json`:**
  - Header notice: `"_comment": "FAKE USERS FOR LOCAL DEVELOPMENT AND TESTING ONLY - NOT REAL USERS OR TAX DATA"`
  - Description: `"All emails, names, passwords, and user identifiers in this file are completely synthetic mock profiles..."`
  - All emails use dummy domain `@fake-test.local`.
- **`supabase/fixtures/fake-tenants.json`:**
  - Header notice: `"_comment": "FAKE DATA FOR LOCAL TESTING ONLY - NOT REAL ENTITIES OR TAX DATA"`
  - Firm names include `[FAKE]` suffix: `"Acme Tax Consultants [FAKE]"`, `"Apex Accounting [FAKE]"`.
- **`supabase/fixtures/synthetic/`:**
  - Directory name is explicitly `synthetic/`.
  - Generated by `scripts/gen-synthetic.mjs`, header comments state: *"Generates: 1. 500-row official portal shape GSTR-2B JSON... 2. Perturbed inward purchase register... with realistic real-world defects"*.
- **`eval/fake/`:**
  - Directory name is explicitly `fake/`.
  - Documented as synthetic benchmark dataset in `eval/README.md`.

---

## 4. Summary & Audit Sign-Off

1. **Extraction Harness (`npm run extraction:eval`):**
   - **Status:** PASS (0 errors, 67ms execution time).
   - **Fidelity:** Verified direct imports of real normalization, validation, and confidence modules from `src/`.
   - **Integrity:** Non-destructive GSTIN repair suggestion verified; silent-error rate is 0.00%.
2. **Reconciliation Harness (`npm run recon:eval`):**
   - **Status:** PASS (0 errors, 81ms execution time).
   - **Fidelity:** Verified direct imports of real `matcher.ts`, `classifier.ts`, `itc-risk.ts`, and rules engine.
   - **Metrics:** 560 items, 100.0% Precision, 100.0% Recall, 100.0% F1, ₹52,200.00 ITC at risk.
   - **Pass 3 & FP:** 10 `period_shift` synthetic cases verified; false-positive (`fp`) error attribution actively implemented.
3. **Dataset Authenticity:**
   - **Status:** 100% Synthetic / Clean.
   - **Confidentiality:** Zero real GSTR-2B or masked invoices in the repository.
   - **Labeling:** All test fixtures are explicitly marked and labeled as synthetic/fake.
