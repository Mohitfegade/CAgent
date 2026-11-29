# Reality Audit — Lane G: Rules Engine & GSTR-2B / IMS Import

**Audit Scope:** `rules/*.json`, `scripts/seed-rules.mjs`, `supabase/migrations/*`, `src/lib/rules/**`, `src/app/(app)/app/admin/rules/**`, `src/lib/gstr2b/**`, `src/components/gstr2b/**`, `scripts/gen-synthetic.mjs`, `supabase/fixtures/synthetic/*`, real-file verification, and an exhaustive scan of `src/` for hardcoded tax values.

**Methodology:** Direct source inspection only (no changes to code, config, migrations, tests, or other docs).

---

## Executive Summary

| Area | Status | Key Reality Finding |
|---|---|---|
| **1. `rules/*.json` & DB Seeding** | **PASS w/ Gaps** | Fixtures carry `effective_from`, `effective_to`, `source_ref`, `citation`, `description`, `verified_by_ca: false`, and JSON-only `status: "UNVERIFIED"`. **Rules are NOT seeded in any SQL migration or `supabase/seed.sql`**—only via manual execution of `node scripts/seed-rules.mjs` (which also duplicates `gst_rate_rules` if re-run). |
| **2. Rules Engine & Admin UI** | **BROKEN WIRING** | `getRule()` works in isolation, **but its ONLY caller in `src/` (`src/lib/recon/classifier.ts`) passes JSON filenames (`'ims_rules'`, `'tolerances'`, `'statutory_deadlines'`) instead of actual rule keys (`'pending_cap_periods'`, `'amount_tolerance'`, `'rule_37_days'`), causing runtime throws** (masked in tests by mocks). `getRateForItem()` has **zero** callers in `src/`. Admin `/app/admin/rules` has no nav link and no CA verification toggle (`verified_by_ca` can never be set `true` via UI). |
| **3. GSTR-2B JSON / CSV Import** | **SYNTHETIC-ONLY / GAPS** | JSON parser only handles `b2b`, `b2ba`, `cdnr`, `cdnra` (`isd`/`impg`/`ecom`/`*_unavl` absent). CSV parser hardcodes `source_format: 'json'`, falls back to `'042026'`, has no UI column-remapping controls in `Gstr2bUploadCard`, and cannot detect recipient GSTIN mismatch via `import.ts`. Storage uploads of JSON/CSV silently fail because migration 140 limits the `'documents'` bucket to images/PDFs. |
| **4. Synthetic Dataset** | **PRESENT** | `scripts/gen-synthetic.mjs` generates 500 GSTR-2B records, 525 purchase register entries, and 550 manifest items in `supabase/fixtures/synthetic/*` (all 12 vendors at 18% GST, period `042026`). |
| **5. Real GSTR-2B / IMS Files** | **NONE** | **Zero real downloaded GSTR-2B or IMS files exist anywhere in the repository** (no `eval/private/`, no `fixtures/real/`). No real portal GSTR-2B file has ever been parsed (`validatedAgainst: 'synthetic_only'`). |
| **6. Hardcoded Tax Values in `src/`** | **WIDESPREAD** | Dozens of GST rates, rupee tolerances, statutory due dates/days, AATO turnover bands, interest/late-fee figures, and fallback rules remain hardcoded across `src/lib/**`, `src/server/**`, `src/components/**`, and `src/app/**`. |

---

## Task 1: `rules/*.json` Fixtures, `scripts/seed-rules.mjs`, and DB Seeding

### 1.1 Fixture Inventory & Structure
Five JSON fixture files exist under `rules/`:

1. `rules/gst_rates.json` (6 entries):
   - HSN `4901` (`stationery_books`, printed books): `0.0%`, `2017-07-01` → `null`
   - HSN `4820` (`stationery_notebooks_pre_2025`, exercise books/notebooks): `12.0%`, `2017-07-01` → `2025-09-21`
   - HSN `4820` (`stationery_notebooks_post_2025`, exercise books/notebooks): `0.0%`, `2025-09-22` → `null`
   - HSN `4820` (`stationery_commercial_registers`, registers/diaries): `18.0%`, `2017-07-01` → `null`
   - HSN `9608` (`stationery_pens`): `18.0%`, `2017-07-01` → `null`
   - HSN `9609` (`stationery_pencils`): `12.0%`, `2017-07-01` → `null`
2. `rules/ims_rules.json` (3 entries):
   - `ims_deemed_acceptance_day`: `14` (`2024-10-14` → `null`)
   - `pending_cap_periods`: `1` (`2024-10-14` → `null`)
   - `pending_cap_periods_qrmp`: `1` (`2024-10-14` → `null`)
3. `rules/plausible_rates.json` (1 entry):
   - `plausible_rate_list`: `[0, 5, 12, 18, 28]` (`2017-07-01` → `null`). *Discrepancy:* omits `0.25`, `3`, and `40` present in `PLAUSIBLE_GST_RATES` (`src/lib/extraction/thresholds.ts:29`).
4. `rules/statutory_deadlines.json` (2 entries):
   - `rule_37_days`: `180` (`2017-07-01` → `null`)
   - `section_43bh_days`: `{ "without_agreement": 15, "with_agreement": 45 }` (`2024-04-01` → `null`)
5. `rules/tolerances.json` (2 entries):
   - `amount_tolerance`: `1.0` (`2017-07-01` → `null`)
   - `invoice_number_tolerances`: `{ "ignore_special_chars": true, "ignore_leading_zeros": true, "max_edit_distance": 2 }` (`2017-07-01` → `null`)

Every fixture object includes `effective_from`, `effective_to`, `source_ref`, `citation`, `description`, `verified_by_ca: false`, and an extra `"status": "UNVERIFIED"` property (which has no database column and is stripped by `scripts/seed-rules.mjs:81-110`).

### 1.2 Database Schema vs. Actual Seeding
- **Schema:**
  - `supabase/migrations/20261101000080_rules.sql` creates `public.rule_snapshots` (`6-11`), `public.gst_rate_rules` (`14-28`), and `public.rule_params` (`31-44`) with `effective_from`, `effective_to`, `source_ref`, `verified_by_ca`, soft-delete `deleted_at`, and RLS allowing `SELECT` to `authenticated` and `INSERT`/`UPDATE`/`DELETE` only to `is_platform_admin()` (`76-134`).
  - `supabase/migrations/20261101000160_rules_import.sql` adds `citation` and `description` to `rule_params` (`9-11`), plus `rule_key`, `citation`, and `description` to `gst_rate_rules` (`13-19`).
- **Are rules seeded into DB / migrations?**
  - **NO.** Searching all SQL files under `supabase/**/*.sql` shows **zero** `INSERT` statements into `rule_params` or `gst_rate_rules`.
  - `supabase/seed.sql` seeds only auth users, firms, clients, suppliers, documents, invoices, and sales entries.
  - `supabase/config.toml` only references `./seed.sql` (`sql_paths = ["./seed.sql"]`).
  - `supabase/seed-rules.sql` (the fallback output path in `scripts/seed-rules.mjs:210`) does **not** exist on disk.
  - `package.json` contains no `seed:rules` or DB seeding script referencing `scripts/seed-rules.mjs`.
  - **Conclusion:** In a freshly migrated/seeded Supabase database, `rule_params` and `gst_rate_rules` are **empty** unless an operator manually runs `node scripts/seed-rules.mjs` with `SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
- **Non-idempotent rate seeding bug:** `rule_params` has `unique (key, effective_from)` (`080_rules.sql:42`), so `scripts/seed-rules.mjs:221-233` safely upserts `rule_params`. However, `gst_rate_rules` has **no** uniqueness constraint (`080_rules.sql:14-28`), and `scripts/seed-rules.mjs:241-253` performs a raw `.insert(...)` (and `generateSql()` at `160-174` emits plain `INSERT` without `ON CONFLICT`), so running `seed-rules.mjs` more than once duplicates `gst_rate_rules` rows.

---

## Task 2: Rules Engine (`src/lib/rules/**`) & Admin Rules Screen (`/app/admin/rules`)

### 2.1 Rules Engine (`src/lib/rules/lookup.ts`, `src/lib/rules/engine.ts`, `src/lib/rules/types.ts`)
- **Database vs. Fallback Lookup (`src/lib/rules/lookup.ts:103-170`):**
  - `loadRuleParamRows()` (`103-135`) and `loadRateRuleRows()` (`140-170`) check a module-level `Map` cache (`paramCache` / `rateCache`), then query Supabase **only if `options?.supabase` is passed**, and fall back silently to the statically imported `rules/*.json` fixtures whenever `options?.supabase` is omitted, a DB error occurs, or the DB table is empty (`data.length === 0`).
  - *Cache-key flaw:* `cacheKey` is `'param:' + key` (`107`) or `'rates:all'` (`143`) regardless of whether `options?.supabase` was supplied. An early unauthenticated/fixture call poisons the process cache for subsequent DB-backed calls until `clearRulesCache()` is invoked.
- **Effective Date Evaluation (`src/lib/rules/engine.ts`):**
  - `getRule(key, onDate, options)` (`33-77`): Filters rows with `isDateEffective(targetDate, effective_from, effective_to)`. *Edge-case bug (`50-64`):* if `rows.length > 0` but **no** effective interval matches `onDate` (e.g., querying a date before `effective_from`), it silently returns `rows[0]` instead of throwing or returning `null`.
  - `getRateForItem(description, hsn, onDate, options)` (`93-200`):
    1. Filters date-valid rules via `isDateEffective()`.
    2. Matches `cleanHsn` (>= 2 digits) against `hsn_prefix` (`cleanHsn.startsWith(prefix) || prefix.startsWith(cleanHsn)`) (`111-115`), then tests `description_pattern` (`119-138`), falling back to the first HSN match without a `description_pattern` or `hsnMatches[0]` (`141-142`). *Ordering caveat:* does not sort by HSN prefix length specificity, relying purely on DB/JSON array order.
    3. If HSN doesn't match, checks `description_pattern` across all date-valid rules (`162-183`).
    4. Otherwise returns a **hardcoded 18% residual fallback** (`rate: 18.0`, `rule_key: 'standard_goods_fallback'`, `effective_from: '2017-07-01'`) (`185-199`).

### 2.2 Critical Runtime Caller Bug
Searching all of `src/` shows:
- **`getRateForItem()` has ZERO callers in `src/`** (tested only in `src/lib/rules/__tests__/engine.test.ts`).
- **`getRule()` has ONLY ONE runtime caller in `src/`: `src/lib/recon/classifier.ts`** (called via `startReconciliationRun` in `src/lib/recon/run.ts:155`, without passing `{ supabase }`).
- **Broken key names in `src/lib/recon/classifier.ts`:**
  - `getRule('ims_rules', ...)` at lines `46`, `99`, `129`, `154`
  - `getRule('statutory_deadlines', ...)` at line `87`
  - `getRule('tolerances', ...)` at lines `117`, `141`
  - None of `'ims_rules'`, `'statutory_deadlines'`, or `'tolerances'` exist as keys in `rule_params` or `rules/*.json` (those are the **JSON filenames**; the actual keys are `pending_cap_periods`, `pending_cap_periods_qrmp`, `ims_deemed_acceptance_day`, `rule_37_days`, `section_43bh_days`, `amount_tolerance`, `invoice_number_tolerances`).
  - Running `classifyMatchResult` / `classifyReconciliationResults` unmocked throws `Error: Statutory rule parameter 'ims_rules' not found in rules registry` (`src/lib/rules/engine.ts:42`). Tests in `src/tests/recon/ims-classification.test.ts:10-37` and `reconciliation-workflow.test.ts:24-25` mock `@/lib/rules/engine` to return objects keyed by filename, hiding this failure.

### 2.3 Admin Rules Screen (`/app/admin/rules`)
- **Access & Navigation:** `src/app/(app)/app/admin/rules/page.tsx:18` and `src/lib/rules/admin-actions.ts:34,69` enforce `requirePlatformAdmin()` (`public.platform_admins`). There is no navigation link to `/app/admin/rules` in `src/app/(app)/app/layout.tsx`.
- **Data Loading (`page.tsx:25-54`):** Queries `rule_params` and `gst_rate_rules`, silently falling back to `getFallbackRuleParams()` / `getFallbackRateRules()` if tables are empty or error, without indicating in the UI whether rows are live DB rows or fallback JSON fixtures.
- **UI Capabilities & Gaps (`src/app/(app)/app/admin/rules/RulesManager.tsx`, `src/lib/rules/admin-actions.ts`):**
  - Supports adding new versions (`addRuleParamVersion`, `addRateRuleVersion`), both forcing `verified_by_ca: false` (`admin-actions.ts:53,84`).
  - **No CA verification control:** There is no server action or UI button to flip `verified_by_ca` to `true`.
  - **No version-closing UI:** Cannot set `effective_to` on existing open-ended (`null`) rules when superseding a rate/parameter.
  - Default rate state in the add-rate form is hardcoded to `'18'` (`RulesManager.tsx:31`).

---

## Task 3: GSTR-2B JSON/CSV Parsers & Import Actions

### 3.1 GSTR-2B JSON Parser (`src/lib/gstr2b/parse-json.ts`)
- **Explicit Synthetic Status:** Line `5` carries `TODO(CA-VERIFY): Test and verify parser against actual downloaded production GSTR-2B JSON files from gst.gov.in portal.`, and lines `151` & `384` return `validatedAgainst: 'synthetic_only'`.
- **Accepted Shapes (`parse-json.ts:12-135, 182-197`):** Supports standard portal `{ data: { gstin, fp, gen_dt?, docdata } }`, hybrid `{ gstin, fp, gen_dt?, data: { docdata } }`, and unwrapped `{ gstin, fp, gen_dt?, docdata }`.
- **Sections Parsed vs. Omitted:** Parses only `b2b`, `b2ba`, `cdnr`, and `cdnra` (`206-209, 272-275`). Other official GSTR-2B sections (`isd`, `isda`, `impg`, `impga`, `impgsez`, `ecom`, `ecoma`, `b2b_unavl`, `cdnr_unavl`, `cpsumm`, `itcsumm`) are absent from `portalDocDataSchema` and silently ignored.
- **Credit Notes & Amendments:** Credit notes (`ntty === 'C'`) invert all monetary values via `-1 * Math.abs(...)` (`306-312`). Deduplicates within a single file by `${section}:${supplierGstin}:${docNoNorm}` (`238-242, 314-318`).
- **Date/Field Quirks:**
  - `portalHybridSchema` accepts `gendt` as optional, but line `192` and `200` only read `gen_dt`, ignoring `gendt` and falling back to `new Date().toISOString()`.
  - `parsePortalDate()` (`src/lib/gstr2b/normalize.ts:52-77`) passes through unparseable strings verbatim (causing DB `::date` cast failure on bad dates in RPC).

### 3.2 Generic CSV/TSV Parser (`src/lib/gstr2b/parse-csv.ts`) & Upload UI (`src/components/gstr2b/Gstr2bUploadCard.tsx`)
- **Parsing & Auto-Mapping (`parse-csv.ts:68-167, 179-389`):** Custom RFC-4180-style delimited parser (comma/tab/semicolon/pipe) + header alias matcher (`detectColumnMapping`) for `supplier_gstin`, `supplier_name`, `doc_no`, `doc_date`, `doc_type`, `taxable_value`, `cgst`, `sgst`, `igst`, `cess`, `total`, `ims_action`, `recipient_gstin`.
- **Verified Bugs & Gaps:**
  1. **`source_format` hardcoded to `'json'` (`parse-csv.ts:347`):** Even though `20261101000160_rules_import.sql:49` permits `'csv'`, every CSV record is stamped `source_format: 'json'`.
  2. **Hardcoded `'042026'` period fallback (`parse-csv.ts:375`):** `returnPeriodFp: detectedPeriod || '042026'`.
  3. **Credit-note false positive (`parse-csv.ts:278`):** `docNo.toLowerCase().startsWith('cn')` forces `isCreditNote = true` even when `doc_type` is `'INV'`.
  4. **Unused `total` mapping (`parse-csv.ts:139, 179-349`):** `ColumnMapping` defines `total?: string` and `detectColumnMapping` detects it, but `parseGstr2bCsv` ignores `mapping.total`.
  5. **No UI column-mapping override (`Gstr2bUploadCard.tsx:58-66, 82-85, 172-198`):** `Gstr2bUploadCard` calls `inspectGstr2bCsv(text)` and displays 4 detected column names, **but provides zero UI dropdowns/inputs to remap columns** and never passes `columnMapping` to `importGstr2bFileDirect()`.
  6. **Forced period override in UI (`Gstr2bUploadCard.tsx:19-26, 82-85`):** Defaults `returnPeriod` to previous month and unconditionally passes `overrideReturnPeriod: returnPeriod`, overriding the `fp` inside uploaded JSON files.

### 3.3 Import Server Actions (`src/lib/gstr2b/import.ts`) & DB RPC (`20261101000160_rules_import.sql`)
Both `uploadAndImport` (from an existing `documents` row) and `importGstr2bFileDirect` (FormData upload) require `requireFirmRole('staff')` and verify `client.firm_id === session.firm.id` (`import.ts:71-88, 239-264`).
- **File-Hash Deduplication:**
  - Computes SHA-256 of the file buffer and checks `gstr2b_imports` (`client_id`, `file_hash`, `status = 'completed'`), reinforced by `import_gstr2b_batch` RPC raising `DUPLICATE_FILE_HASH` (`23505`) (`160_rules_import.sql:107-119`).
  - *Inconsistency in `importGstr2bFileDirect`:* Pre-check omits `.is('deleted_at', null)` (`import.ts:267-273`), and RPC error handler omits `DUPLICATE_FILE_HASH` → `{ duplicate: true }` mapping (`367-369`, unlike `uploadAndImport` at `197-199`).
- **Recipient GSTIN Check (`import.ts:168-181, 307-320`):**
  - If `parsed.recipientGstin` and `client.gstin` both exist and differ, returns `requiresGstinConfirm: true` with both GSTINs unless `options.confirmGstinMismatch === true`.
  - **CSV GSTIN Mismatch Bug:** Both `uploadAndImport` (`155-158`) and `importGstr2bFileDirect` (`294-297`) pass `{ recipientGstin: client.gstin }` into `parseGstr2bCsv()`. Inside `parseGstr2bCsv` (`249, 316`), `detectedRecipient` is initialized to `meta.recipientGstin` and row-level `recipientIdx` is only read `if (!detectedRecipient)`. Thus, **a mismatched recipient GSTIN inside a CSV file can NEVER trigger the mismatch warning through `import.ts`**.
- **Storage Bucket MIME Failure (`import.ts:325-354` vs `20261101000140_security_fixes.sql:414-420`):**
  - Migration 140 restricts `'documents'` bucket `allowed_mime_types` to `['image/jpeg', 'image/png', 'image/webp', 'application/pdf']`. Uploading `application/json` or `text/csv` fails on Supabase Storage and is silently swallowed by `try { ... } catch {}` (`352-354`), leaving `p_document_id = null`.
- **Recompute Handling (`160_rules_import.sql:121-164`):**
  - If any non-deleted `gstr2b_imports` row already exists for `(p_client_id, p_return_period_fp)` with a different `file_hash`, RPC sets `is_recompute = true` and inserts a new batch alongside prior imports (`src/lib/recon/run.ts:54-63` picks the latest completed import by `created_at desc`).

---

## Task 4: Synthetic Fixtures (`scripts/gen-synthetic.mjs` & `supabase/fixtures/synthetic/*`)

- `scripts/gen-synthetic.mjs` deterministically generates three JSON fixtures under `supabase/fixtures/synthetic/`:
  1. `gstr2b_portal_042026.json`: 500 records (450 B2B invoices across 12 synthetic vendors + 50 CDNR credit notes) for `RECIPIENT_GSTIN = '27AAPFU0939F1ZV'`, `fp = '042026'`, `gen_dt = '14-05-2026'`. Every single vendor/invoice uses a **hardcoded 18% GST rate** (`9%` CGST + `9%` SGST intra-state, `18%` IGST inter-state).
  2. `purchase_register_042026.json`: 525 purchase book entries broken down as 350 exact matches, 40 invoice-number formatting/leading-zero variants, 25 `O`↔`0` fuzzy variants, 20 rounding differences (`±₹0.75` or `±₹1.50`), 25 `missing_in_2b`, 15 `duplicate_in_books`, and 50 negative credit notes (`cn` negative amounts).
  3. `defects_manifest.json`: 550 ground-truth labeled expectations covering all matched, mismatched, missing, duplicate, and credit-note cases.

---

## Task 5: Real GSTR-2B / IMS Files Verification (Explicit Confirmation)

- **Are there ANY real downloaded GSTR-2B or IMS files in the repository?**
  **NO.** Inspection of the full repository file tree confirms **zero** real downloaded GSTR-2B JSON/CSV/Excel or IMS portal files exist anywhere in the repo. Neither `eval/private/` nor `fixtures/real/` exists. Under `eval/`, only `eval/fake/bill-01..12` (synthetic bill extraction JSONs), `eval/results/`, and `eval/README.md` exist.
- **Was any real GSTR-2B file ever parsed?**
  **NO.** Confirmed by both the absence of any real portal files and explicit code markers: `validatedAgainst: 'synthetic_only'` returned by both `parseGstr2bJson` (`src/lib/gstr2b/parse-json.ts:151,384`) and `parseGstr2bCsv` (`src/lib/gstr2b/parse-csv.ts:388`), plus `TODO(CA-VERIFY): Test and verify parser against actual downloaded production GSTR-2B JSON files from gst.gov.in portal.` (`src/lib/gstr2b/parse-json.ts:5`).

---

## Task 6: Exhaustive Inventory of Hardcoded Tax Values in `src/`

Scope: All non-test `.ts`/`.tsx` files under `src/` (excluding `rules/*.json`, `__tests__`, and `src/tests`).

### 6.1 GST Rates, Slabs & Fallbacks
| File & Line(s) | Hardcoded Value | Context |
|---|---|---|
| `src/lib/rules/engine.ts:187-196` | `rate: 18.0`, `'standard_goods_fallback'`, `'2017-07-01'` | Hardcoded residual 18% standard GST rate fallback when no rule matches |
| `src/lib/extraction/thresholds.ts:29` | `[0, 0.25, 3, 5, 12, 18, 28, 40]` | `PLAUSIBLE_GST_RATES` array (diverges from `rules/plausible_rates.json` `[0, 5, 12, 18, 28]`) |
| `src/lib/extraction/validate/gst-fields.ts:271,276` | `PLAUSIBLE_GST_RATES` | Validates line `tax_rate` against hardcoded array instead of `getRule('plausible_rate_list')` |
| `src/lib/extraction/flag-messages.ts:74` | `0, 0.25, 3, 5, 12, 18, 28, 40%` | Hardcoded statutory rate schedule message for `unusual_tax_rate` |
| `src/server/extraction/prompt.ts:79` | `0, 0.25, 3, 5, 12, 18, 28, 40` | Hardcoded plausible GST rates inside LLM extraction prompt |
| `src/components/review/LineItemsEditor.tsx:212` | `defaultRate = 18` | Default GST rate applied when adding a new invoice line item |
| `src/components/review/LineItemsEditor.tsx:473-480,626-633` | `PLAUSIBLE_GST_RATES` | Hardcoded rate dropdown options in desktop & mobile line-item editor |
| `src/app/(app)/app/admin/rules/RulesManager.tsx:31` | `useState('18')` | Default rate percentage in Admin "Add GST Rate Rule" form |
| `src/app/(app)/app/clients/[id]/bills/[docId]/page.tsx:139,155` | `taxRate: 18` | Hardcoded tax rate in fallback `getDemoMockBillDetail()` fixture |
| `src/lib/clients/messages.ts:80` | `5%, 12%, 18%, or 28%` | Hardcoded standard GST rates in `sellsTaxableHelper` UI copy |
| `src/server/extraction/providers/mock.ts:146,248,253,441,497,501,544,548,552,627,632,681` | `18%`, `5%`, `0%`, `2.5%` | Hardcoded GST/CGST/SGST rates inside runtime mock extraction provider fixtures |

### 6.2 Monetary Tolerances, Matching Windows & Validation Thresholds
| File & Line(s) | Hardcoded Value | Context |
|---|---|---|
| `src/lib/recon/matcher.ts:79` | `DEFAULT_TAXABLE_TOLERANCE = 1.0` | ₹1.00 taxable diff tolerance fallback; `src/lib/recon/run.ts:151` calls `matchInvoices()` with no options so this is always active instead of `rules/tolerances.json` |
| `src/lib/recon/matcher.ts:80` | `DEFAULT_TAX_TOLERANCE = 2.0` | ₹2.00 tax diff tolerance fallback (differs from `rules/tolerances.json` `amount_tolerance: 1.0`) |
| `src/lib/recon/matcher.ts:237-238` | `0.01` | Pass 1 exact-match sub-paisa threshold (`< 0.01`) |
| `src/lib/recon/matcher.ts:349` | `7` | Pass 4 fuzzy-match date proximity window (`±7` days) |
| `src/lib/recon/matcher.ts:356` | `2` | Pass 4 fuzzy-match Levenshtein edit distance `<= 2` (hardcoded instead of `invoice_number_tolerances.max_edit_distance`) |
| `src/lib/extraction/thresholds.ts:11,14,17,20,23,26` | `ACCEPT_CONFIDENCE = 0.92`, `MONEY_TOLERANCE_LINE = 1.00`, `MONEY_TOLERANCE_TOTALS = 2.00`, `MAX_PDF_PAGES = 5`, `MAX_EXTRACTION_ATTEMPTS = 3`, `STALE_LOCK_MINUTES = 10` | Hardcoded extraction validation tolerances & operational limits |
| `src/lib/extraction/validate/arithmetic.ts:36-38,51-52,93` | `MONEY_TOLERANCE_LINE` (`1.00`), `MONEY_TOLERANCE_TOTALS` (`2.00`), `0.01` | Default arithmetic tolerances when `thresholds` param is omitted |
| `src/lib/extraction/flag-messages.ts:62,66,90,98-99` | `₹1.00`, `₹2.00`, `0.92`, `5 pages` | Hardcoded tolerance/threshold numbers in flag message strings |
| `src/lib/extraction/confidence.ts:10-11` | `CRITICAL_FLAG_PENALTY = 0.25`, `WARNING_FLAG_PENALTY = 0.05` | Hardcoded validation flag penalties |
| `src/lib/uploads/queries.ts:655-656,664-666` | `0.25`, `0.05`, `0.96`, `0.93`, `0.78` | Duplicated hardcoded confidence penalties and fallback confidence scores |
| `src/lib/extraction/validate/consistency.ts:25-33,110` | `month >= 4 ? year - 1 : year - 2`, `-04-01` | Hardcoded FY / Section 16(4) staleness cutoff (`April 1` of previous FY) |

### 6.3 Statutory Deadlines, Day Counts, State Schedules & Period Fallbacks
| File & Line(s) | Hardcoded Value | Context |
|---|---|---|
| `src/lib/period.ts:35-38` | `['22','23','24','25','26','27','29','30','31','32','33','34','35','36','37']` | Hardcoded `QRMP_CAT1_STATE_CODES` set |
| `src/lib/period.ts:154` | `11` | Hardcoded GSTR-1 regular due day (11th) |
| `src/lib/period.ts:159` | `13` | Hardcoded GSTR-1 QRMP due day (13th) |
| `src/lib/period.ts:176,229` | `14` | Hardcoded GSTR-2B generation/arrival day (14th) instead of `ims_deemed_acceptance_day` |
| `src/lib/period.ts:201` | `20` | Hardcoded GSTR-3B regular due day (20th) |
| `src/lib/period.ts:207,210` | `22`, `24` | Hardcoded GSTR-3B QRMP staggered due days (22nd / 24th) |
| `src/lib/recon/classifier.ts:55-68` | `?? 1`, `* 3` | Hardcoded `1` period/quarter fallback (`pending_cap_periods`) and `3`-month quarter length |
| `src/lib/recon/classifier.ts:101` | `'042026'` | Hardcoded fallback `return_period_fp` for credit notes missing period |
| `src/lib/recon/classifier.ts:92,110,122,134,147,159,170,179` | Section/Rule citations | Hardcoded statutory citation strings inside classifier outcomes |
| `src/lib/gstr2b/parse-csv.ts:375` | `'042026'` | Hardcoded fallback `returnPeriodFp` when period cannot be detected from CSV |
| `src/components/recon/ImsCountdownBanner.tsx:34,49,64,67` | `"14th"` | Hardcoded 14th IMS deemed-acceptance day in banner copy |
| `src/components/recon/PendingDeadlineStrip.tsx:31,39` | `"capped at 1 tax period"`, `diffDays <= 7` | Hardcoded pending cap copy and 7-day urgent warning threshold |
| `src/components/gstr2b/Gstr2bUploadCard.tsx:119,134` | `"14th"`, `"042026"` | Hardcoded deemed-acceptance day in helper text and placeholder |
| `src/components/sections/Problem.tsx:16,18` | `"14th"`, `"11th"` | Hardcoded GSTR-2B arrival (14th) and supplier GSTR-1 deadline (11th) |
| `src/components/sections/Audience.tsx:8` | `"20th"` | Hardcoded GSTR-3B deadline ("before the 20th") |

### 6.4 Turnover Thresholds, Interest Rates, Late Fees & Composition Scheme Labels
| File & Line(s) | Hardcoded Value | Context |
|---|---|---|
| `src/components/clients/ClientFormFields.tsx:27,32,40-54` | `₹5 Crore`, `₹1.5 Crore`, `₹40 Lakhs` | Hardcoded QRMP (`<= ₹5 Cr`), Composition (`<= ₹1.5 Cr`), and AATO band labels |
| `src/lib/clients/messages.ts:92,96,111-124` | `₹5 Crore`, `₹40 Lakhs`, `₹1.5 Crore` | Hardcoded scheme eligibility limits and AATO band labels |
| `src/components/clients/DetailTabs.tsx:207-210` | `₹40 Lakhs`, `₹1.5 Crore`, `₹5 Crore` | Hardcoded AATO turnover band display strings |
| `src/lib/domain/tenancy.ts:21-26` | `'below_40l' \| '40l_to_1_5cr' \| '1_5cr_to_5cr' \| 'above_5cr'` | Turnover threshold values baked into enum identifier names |
| `src/components/sections/Problem.tsx:8` | `"₹50 a day"` | Hardcoded statutory GST late fee figure |
| `src/components/sections/Problem.tsx:12` | `"18% a year"` | Hardcoded Section 50 GST interest rate figure |
| `src/components/recon/SupplierReliabilityPanel.tsx:39,42` | `rate < 60`, `rate < 90` | Hardcoded supplier filing reliability percentage thresholds (60% / 90%) |
| `src/lib/auth/invite-token.ts` / `src/lib/clients/messages.ts:193` | `7 days` | Client invite expiry (`7 days` hardcoded in UI copy) |

*(Note: Composition tax percentages such as `1%`/`2%`/`5%`/`6%` do not appear as numerical calculations in `src/`; composition scheme only appears as a `scheme` enum value `'composition'` and plain-text copy `"lower tax rate"` / `"flat-rate payment"`.)*
