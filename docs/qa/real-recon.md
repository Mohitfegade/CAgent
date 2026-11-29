# Lane H Audit: Prompt 4 — Deterministic Reconciliation & IMS Suggestions

**Audit Scope:** Read-only reality check of the purchase-vs-GSTR-2B reconciliation engine, IMS statutory classifier, ITC-at-risk math, server actions, database RPCs/migrations, UI components, and evaluation script (`scripts/eval-recon.mjs`).  
**Audit Date:** 2026-11-12  
**Verdict:** **BROKEN END-TO-END AGAINST REAL SCHEMA & RULES REGISTRY.** While pure unit math works in isolation and `npx vitest run src/tests/recon/reconciliation-workflow.test.ts` passes (3/3) by heavily mocking Supabase and `@/lib/rules/engine`, executing the real path against PostgreSQL migrations and the actual `rules/*.json` / `rule_params` registry fails at multiple layers.

---

## Executive Summary

| Layer | Status | Root Cause Summary |
|---|---|---|
| Matcher (`src/lib/recon/matcher.ts`) | **Partial / Edge-Case Bugs** | Pure P1–P4 matcher runs, but ignores rules DB tolerances (uses hardcoded `1.0`/`2.0`), has a `period_shift` bypass (no amount/FY check), and drops `is_credit_note` sign handling on unmatched fallthroughs. |
| Classifier (`src/lib/recon/classifier.ts`) | **Broken at Runtime** | Calls `getRule('ims_rules')`, `getRule('tolerances')`, `getRule('statutory_deadlines')` without passing `{ supabase }` and using **keys that do not exist** in `rules/*.json` or `rule_params`, throwing an Error on the first classified record. |
| ITC Risk (`src/lib/recon/itc-risk.ts`) | **Mostly Sound** | Integer-paise math and `invoice_id` linkage are solid for `missing_in_2b` and positive `mismatch`; ignores `is_credit_note` sign normalization and treats all `period_shift` items as zero risk even when amounts differ. |
| Server Actions (`src/lib/recon/run.ts`) | **Broken vs Real DB** | Joins `suppliers(id, gstin, trade_name, legal_name)` (real column is `name`), omits `is_credit_note` on books invoices, does not load tolerances from rules DB, and calls `run_reconciliation` with a nonexistent `p_firm_id` parameter. |
| DB Migration (`170_reconciliation.sql`) | **Broken at Runtime** | `run_reconciliation` & `set_user_decision` insert `uuid::text` into `audit_events.entity_id` (`uuid not null`), call unqualified `digest(..., 'sha256')` under `SET search_path = ''`, and `run_reconciliation` coerces `null` `match_pass` to `1`. |
| Recon UI (`src/components/recon/**`, `page.tsx`) | **Partially Wired / Empty Grid** | Reads real Supabase tables (no fake recon fixtures), but `getReconciliationRunItems` silently returns `[]` on PostgREST error (`suppliers.trade_name` missing), `DecisionButtons` swallows errors and does not refresh, and `ImsCountdownBanner` hardcodes `14th`. |
| Eval Script (`scripts/eval-recon.mjs`) | **Decoupled Harness** | Reports 100.0% P/R/F1 on synthetic fixtures in `50ms`, but duplicates logic inline instead of importing `src/lib/recon/*`, tests 0 `period_shift` items, never increments `fp`, and hardcodes the credit-note deadline. |

---

## 1. Matcher Inspection (`src/lib/recon/matcher.ts`) & Discrepancies vs `scripts/eval-recon.mjs`

### 1.1 Normalization (`src/lib/gstr2b/normalize.ts`)
- [`normalizeInvoiceNo`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/gstr2b/normalize.ts#L19-L35) trims, uppercases, splits on `/[\s/\-_\\.:#,]+/`, strips `[^A-Z0-9]` per segment, strips leading `0+` per segment (preserving `'0'` if a segment consisted solely of zeros), and joins the segments (fallback `'0'`).
- [`normalizeGstin`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/gstr2b/normalize.ts#L40-L43) trims and uppercases.
- `matchInvoices` ([`matcher.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/matcher.ts#L202-L214)) prefers precomputed `inv.invoice_no_norm` / `rec.doc_no_norm` when truthy, falling back to `normalizeInvoiceNo(...)`. Note: [`save_invoice_edits`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000150_review.sql#L283) in Postgres computes `invoice_no_norm` with `upper(regexp_replace(..., '[^a-zA-Z0-9]', '', 'g'))` without stripping segment-level leading zeros, whereas [`parse-json.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/gstr2b/parse-json.ts) / TS code strips leading zeros—if `invoice_no_norm` was written by `save_invoice_edits` with leading zeros intact (e.g. `INV001`), P1/P2/P3 equality against `doc_no_norm` (`INV1`) would fail unless handled in P4.

### 1.2 Tolerance Usage
- `matchInvoices` accepts optional `MatchOptions` (`taxableTolerance`, `taxTolerance`), defaulting to hardcoded [`DEFAULT_TAXABLE_TOLERANCE = 1.0`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/matcher.ts#L79) and [`DEFAULT_TAX_TOLERANCE = 2.0`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/matcher.ts#L80).
- **It does NOT query the rules engine.** Compare [`rules/tolerances.json`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/rules/tolerances.json), which defines `amount_tolerance` (`value: 1` rupee) and `invoice_number_tolerances` (`levenshtein_max_distance: 2`, `date_window_days: 7`).

### 1.3 Passes P1–P4 & Fallthroughs
1. **Pass 1 (`matched`, `match_pass: 1`)** ([`matcher.ts#L223-L259`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/matcher.ts#L223-L259)): Same `supplier_gstin_norm`, `invoice_no_norm === doc_no_norm`, same Indian FY (`Apr–Mar` via [`getFinancialYear`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/matcher.ts#L85-L93)), `!isAdjacentPeriod(inv.invoice_date, rec.return_period_fp)`, and `Math.abs(taxable_diff) < 0.01 && Math.abs(total_tax_diff) < 0.01`.
2. **Pass 2 (`matched` or `mismatch`, `match_pass: 2`)** ([`matcher.ts#L264-L298`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/matcher.ts#L264-L298)): Same GSTIN, normalized invoice no, FY, and `!isAdjacentPeriod(...)`. If `Math.abs(taxable_diff) <= taxableTol && Math.abs(total_tax_diff) <= taxTol`, emits `matched`; **otherwise immediately emits `mismatch`** (`match_pass: 2`), preventing that pair from reaching P3/P4.
3. **Pass 3 (`period_shift`, `match_pass: 3`)** ([`matcher.ts#L303-L332`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/matcher.ts#L303-L332)): Same GSTIN, `invoice_no_norm === doc_no_norm`, and `isAdjacentPeriod(inv.invoice_date, rec.return_period_fp)`.
4. **Pass 4 (`fuzzy_match`, `match_pass: 4`)** ([`matcher.ts#L337-L375`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/matcher.ts#L337-L375)): Same GSTIN, amounts within `taxableTol`/`taxTol`, `isWithinDays(inv.invoice_date, rec.doc_date, 7)`, and `Math.min(levenshtein(norm), levenshtein(rawUpper)) <= 2`. Greedy first-match (`break`), not best-distance selection.
5. **Unmatched Fallthroughs** ([`matcher.ts#L380-L430`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/matcher.ts#L380-L430)): Unmatched books -> `missing_in_2b` (`match_pass: null`); unmatched 2B -> `missing_in_books` (`match_pass: null`).

### 1.4 Credit-Note Sign Handling & Matcher Edge Cases
- **Books credit-note flag omitted in DB/runtime:** [`calculateDiffs`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/matcher.ts#L158-L188) multiplies `Math.abs(...)` by `-1` when `is_credit_note` is true on either side. However, [`public.invoices`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000030_purchases.sql#L79-L104) has **no `is_credit_note` or `doc_type` column**, and [`startReconciliationRun`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/run.ts#L131-L148) never populates `BooksInvoice.is_credit_note`. Consequently, any credit note stored as positive in `invoices` and negative/CDNR in `gstr2b_records` produces `+X - (-X) = 2X` in `calculateDiffs` and is misclassified as `mismatch`.
- **Unmatched fallthrough ignores `is_credit_note`:** [`missing_in_2b`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/matcher.ts#L382-L400) and [`missing_in_books`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/matcher.ts#L409-L428) emit raw `inv.*` and `-rec.*` without applying `signMultiplier` (`record.is_credit_note ? -1 : 1`).
- **Pass 3 (`period_shift`) ignores FY and amount tolerances:** [`matcher.ts#L309-L325`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/matcher.ts#L309-L325) never checks `inv.fy === rec.fy` (e.g., March 2026 vs April 2026 crosses FYs `2025-2026` and `2026-2027`) and **never checks amount differences** — an adjacent-period invoice with a ₹50,000 shortfall is still marked `period_shift` and later suggested `'accept'` with `0` ITC risk.
- **`isAdjacentPeriod` traps end-of-month vs next-month GSTR-2B or vice versa:** A March invoice (`2026-03-28`) legitimately reported in March (`032026`) is fine, whereas an April invoice (`2026-04-02`) vs `032026` or a March invoice vs `042026` triggers `isAdjacentPeriod`, forcing P1/P2 to skip it and P3 to mark it `period_shift`.
- **`O`/`0` swaps vs Levenshtein:** `char_swap_o0` succeeds in P4 only when edit distance is `<= 2` and amount is within tolerance; 3+ `O`/`0` swaps fail.

### 1.5 Discrepancies Between `src/lib/recon/matcher.ts` (and `src/lib/recon/*`) vs `scripts/eval-recon.mjs`
1. **Complete Code Duplication (No Imports):** [`scripts/eval-recon.mjs`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/eval-recon.mjs#L1-L520) does **not** import from `src/lib/recon/*` or `src/lib/gstr2b/normalize.ts`. It duplicates `normalizeInvoiceNo`, `calculateDiffs`, `matchInvoices`, `classifyReconciliation`, and ITC risk calculation inline as a "Canonical Port". Any fix or bug in `src/lib/recon/*` is never exercised by `eval-recon.mjs`.
2. **Credit-Note Heuristic Present Only in Eval:** [`eval-recon.mjs#L560`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/eval-recon.mjs#L560) derives `is_credit_note: p.is_credit_note !== undefined ? p.is_credit_note : p.invoice_no.startsWith('CN-')` for purchase invoices; [`run.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/run.ts#L131-L148) lacks this fallback.
3. **Synchronous Hardcoded Classifier in Eval:** [`eval-recon.mjs#L411-L515`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/eval-recon.mjs#L411-L515) is synchronous, never invokes `getRule`, and hardcodes the credit-note pending deadline to `'2026-05-31'` ([line 447](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/eval-recon.mjs#L447)), ignoring `isQrmp` and `return_period_fp`.
4. **ITC-at-Risk Math Divergence:** For `missing_in_2b`, [`eval-recon.mjs#L648`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/eval-recon.mjs#L648) uses `Math.round(Math.abs(r.diff_tax) * 100)` (`Math.abs` turns a negative missing credit note into positive ITC risk!), whereas [`itc-risk.ts#L74-L76`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/itc-risk.ts#L74-L76) uses `Math.max(0, taxPaise)` (clamping negatives to `0`).
5. **Uppercase Section Strings:** [`eval-recon.mjs#L592,L622`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/eval-recon.mjs#L592) uses `'B2B'`/`'CDNR'`, while Postgres enum `public.gstr2b_section` ([`000_base.sql:20`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000000_base.sql#L20)) and [`parse-json.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/gstr2b/parse-json.ts) use lowercase `'b2b'`/`'cdnr'`.
6. **Zero `fp` Increments & Missing Pass 3 Coverage in Eval:** [`eval-recon.mjs#L685`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/eval-recon.mjs#L685) initializes `fp: 0` per category and **never increments `fp` anywhere**, guaranteeing Precision = `1.0` whenever `tp > 0`. Furthermore, the synthetic manifest contains **zero `period_shift` cases**.

---

## 2. Classifier Inspection (`src/lib/recon/classifier.ts`)

### 2.1 Critical Runtime Failure: Broken Rule Keys & Unpassed `supabase` Client
- [`classifier.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/classifier.ts#L43-L155) calls `getRule(...)` with three parameter keys:
  - `'ims_rules'` (lines 43, 99, 129, 154)
  - `'statutory_deadlines'` (line 87)
  - `'tolerances'` (lines 117, 141)
- It also omits the `options` argument (`{ supabase }`), causing [`loadRuleParamRows`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/rules/lookup.ts) to read local `rules/*.json` fallback files instead of `public.rule_params`.
- **None of those three keys exist** in `rules/*.json` or [`scripts/seed-rules.mjs`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/seed-rules.mjs):
  - `rules/ims_rules.json` defines keys: `ims_deemed_acceptance_day`, `pending_cap_periods`, `pending_cap_periods_qrmp`.
  - `rules/tolerances.json` defines keys: `amount_tolerance`, `invoice_number_tolerances`.
  - `rules/statutory_deadlines.json` defines keys: `rule_37_days`, `section_43bh_days`.
- Consequently, [`getRule`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/rules/engine.ts#L41-L43) throws `Error: Statutory rule parameter '...' not found in rules registry` on the very first item classified (anything other than `missing_in_2b`). The Vitest workflow test only passed because [`reconciliation-workflow.test.ts#L24-L51`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/tests/recon/reconciliation-workflow.test.ts#L24-L51) mocked `@/lib/rules/engine` to accept those bogus keys.

### 2.2 IMS Suggestion Rules, Statutory Citations, QRMP vs Regular Deadlines, Duplicate Detection

| Priority / Condition | `ims_suggestion` | Citation Returned | Deadline Logic |
|---|---|---|---|
| 1. `isDuplicateInBooks` ([`L86-L95`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/classifier.ts#L86-L95)) | `'reject'` | `'Section 16(2) CGST Act & Section 50'` | `null` |
| 2. Credit Note (`is_credit_note` on record or invoice) ([`L98-L113`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/classifier.ts#L98-L113)) | `'pending'` | `rule.citation \|\| 'GSTN IMS Advisory & CGST Rule 60(7)'` | [`calculatePendingDeadline`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/classifier.ts#L37-L74) |
| 3. `matched` or `fuzzy_match` ([`L116-L125`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/classifier.ts#L116-L125)) | `'accept'` | `'Section 16(2)(aa) CGST Act, 2017'` | `null` |
| 4. `period_shift` ([`L128-L137`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/classifier.ts#L128-L137)) | `'accept'` | `'Section 16(2)(aa) & Rule 36(4) CGST Rules'` | `null` |
| 5. `mismatch` ([`L140-L150`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/classifier.ts#L140-L150)) | `'pending'` | `'Section 16(2) CGST Act, 2017 & Circular 64/38/2018-GST'` | `null` |
| 6. `missing_in_books` ([`L153-L162`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/classifier.ts#L153-L162)) | `'pending'` | `'Section 16(2)(b) CGST Act, 2017 & IMS Guidelines'` | `null` |
| 7. `missing_in_2b` ([`L165-L173`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/classifier.ts#L165-L173)) | `'none'` | `'Section 16(2)(aa) CGST Act, 2017'` | `null` |

- **QRMP vs Regular Deadline (`calculatePendingDeadline`, [`L37-L74`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/classifier.ts#L37-L74)):**
  - Regular adds `periods` (fallback `1`) months to `periodFp`; QRMP adds `quarters * 3` (fallback `3`) months, then returns the last calendar day of that month (`YYYY-MM-DD`).
  - Shape mismatch bug: `calculatePendingDeadline` expects `imsRules.value` to be an object `{ pending_cap_periods, pending_cap_periods_qrmp }`, whereas in `rules/ims_rules.json` those are two separate scalar numeric rules (`value: 1`). Even if `getRule` didn't throw, accessing `.pending_cap_periods` on a number would evaluate to `undefined` and fall back to `1`. Also, QRMP adds `3` months directly from `periodFp` rather than snapping to quarter-end (`06`/`09`/`12`/`03`).
- **Duplicate Detection (`classifyReconciliationResults`, [`L192-L214`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/classifier.ts#L192-L214)):**
  - Counts occurrences of `${supplier_gstin}_${invoice_no_norm || invoice_no}` across `matches` with `m.invoice`, flagging `isDuplicateInBooks = true` when `count > 1 && match.status !== 'matched'`.
  - **DB constraint interaction:** [`170_reconciliation.sql#L61-L63`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql#L61-L63) adds unique index `uq_invoices_client_supplier_inv_norm` on `public.invoices (client_id, supplier_id, invoice_no_norm) WHERE deleted_at IS NULL`, which blocks saving active duplicate invoices for the same supplier in Postgres (unless `supplier_id IS NULL`).
  - Also, credit note priority (#2) precedes `missing_in_2b` (#7), so an unmatched credit note in books would be tagged `pending` with a deadline rather than `none`.

---

## 3. ITC-at-Risk Inspection (`src/lib/recon/itc-risk.ts`)

- **Paise Helpers ([`itc-risk.ts#L38-L60`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/itc-risk.ts#L38-L60)):** `toPaise(r) = Math.round((r || 0) * 100)`, `toRupees(p) = Math.round(p) / 100`, `formatRupees(r)` formats `INR` via `Intl.NumberFormat('en-IN')`.
- **Item Risk Math ([`calculateItemItcAtRisk`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/itc-risk.ts#L66-L113)):**
  - `missing_in_2b` (`result.invoice` present): sums `toPaise(cgst + sgst + igst + cess)` and clamps `Math.max(0, taxPaise)` -> returns `invoiceId: inv.id`.
  - `mismatch` (`result.invoice` present): computes `booksTaxPaise` and `recTaxPaise` via `toPaise(...)`; if `recTaxPaise < booksTaxPaise`, `mismatchPaise = booksTaxPaise - recTaxPaise` -> returns `invoiceId: inv.id`.
  - **Edge cases:** (1) Uses raw field values rather than `calculateDiffs`, so `is_credit_note` sign flips are ignored; (2) `period_shift` and `fuzzy_match` always return `0` risk (problematic for `period_shift` since Pass 3 does not verify amount tolerances).
- **Aggregation & Invoice Linkage ([`calculateItcAtRiskReport`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/itc-risk.ts#L118-L174)):** Only adds risk when `riskPaise > 0 && invoiceId`, deduplicating `allInvoiceIds` via a `Set<string>` and grouping `by_supplier` with paise accumulation. Every rupee of risk is strictly linked to an `invoiceId`.

---

## 4. Runner, Migration 170, Page & UI Inspection

### 4.1 `src/lib/recon/run.ts`
- **Does NOT fetch tolerances from rules DB:** Line 151 calls `matchInvoices(invoices, records)` with no `MatchOptions` argument.
- **Wrong `suppliers` columns:** Lines 121 and 320 select `suppliers(id, gstin, trade_name, legal_name)`. In [`20261101000030_purchases.sql#L8-L21`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000030_purchases.sql#L8-L21) (and [`database.types.ts#L650-L660`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/database.types.ts#L650-L660)), `public.suppliers` has column **`name`**, not `trade_name` or `legal_name`.
- **Unfiltered `period_fp` on invoices:** [`run.ts#L118-L125`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/run.ts#L118-L125) fetches *all* `approved` invoices for the `client_id` across every financial period, meaning older months' approved invoices will keep appearing as `missing_in_2b` in later single-month runs.
- **RPC signature mismatch on `run_reconciliation`:** [`run.ts#L198-L206`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/run.ts#L198-L206) passes 7 args including `p_firm_id: client.firm_id`, whereas [`170_reconciliation.sql#L68-L75`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql#L68-L75) defines a 6-argument `run_reconciliation` without `p_firm_id`. (Note: `src/lib/database.types.ts` line 727 also drifted to include `p_firm_id`.)
- **`setUserDecisionAction` ([`run.ts#L239-L258`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/run.ts#L239-L258)):** Requires `'staff'` firm role (`requireFirmRole('staff')`) and invokes `supabase.rpc('set_user_decision', { p_result_id, p_decision, p_notes: notes || null })`. Parameter names and types match SQL, though it does not call `revalidatePath`.

### 4.2 `supabase/migrations/20261101000170_reconciliation.sql`
- **Column/Enum Consistency:** `ims_suggestion` (`'accept', 'reject', 'pending', 'none'`), `recon_status` (`'matched', 'fuzzy_match', 'period_shift', 'missing_in_2b', 'missing_in_books', 'mismatch'`), and `user_decision` (`'none', 'accepted', 'disputed', 'ignored'`) match [`000_base.sql#L22-L23`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000000_base.sql#L22-L23) and [`170_reconciliation.sql#L13`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql#L13). `150_review.sql#L21-L26` dropped `audit_events_action_check` and added `payload` & `payload_hash`.
- **SQL Runtime Bug 1 (`audit_events.entity_id` type mismatch):** Both `run_reconciliation` ([L212](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql#L212)) and `set_user_decision` ([L339](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql#L339)) insert `v_run_id::text` / `p_result_id::text` into `public.audit_events.entity_id`, which is **`uuid not null`** ([`090_audit_alerts.sql#L15`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000090_audit_alerts.sql#L15)), raising SQLSTATE `42804`.
- **SQL Runtime Bug 2 (`digest` under `set search_path = ''`):** Both RPCs ([L222](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql#L222) and [L321](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql#L321)) call `digest(..., 'sha256')` with `set search_path = ''`. In this project's migrations, `pgcrypto` is in `extensions` (or built-in `sha256(bytea)` is used as in [`150_review.sql#L97`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000150_review.sql#L97)), so unqualified `digest` raises `function digest(text, unknown) does not exist`.
- **SQL Bug 3 (`match_pass` null coercion):** [`L181`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql#L181) runs `coalesce((v_rec->>'match_pass')::smallint, 1)`, silently turning `null` (`missing_in_2b` / `missing_in_books`) into `1` because `match_pass` is `not null default 1`.
- **Duplicate Audit Trigger:** `reconciliation_results` already has `trg_audit_reconciliation_results` ([`090_audit_alerts.sql#L369-L373`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000090_audit_alerts.sql#L369-L373)), so `set_user_decision` would write an automatic `UPDATE` row in addition to its manual `'recon_decision_set'` row.

### 4.3 UI (`src/app/(app)/app/clients/[id]/reconciliation/page.tsx` & `src/components/recon/**`)
- **Real Data Queries vs Demo Caveat:** [`page.tsx`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(app)/app/clients/[id]/reconciliation/page.tsx#L34-L57) queries `getGstr2bImports`, `getLatestReconciliationRun`, and `getReconciliationRunItems` (no hardcoded fake recon items; note `getClientById` has an unauthenticated `isDemoMode()` fallback in `src/lib/clients/queries.ts`, though `requireFirmRole('staff')` gates this page).
- **Silent Empty Grid:** Because `getReconciliationRunItems` ([`run.ts#L320,L341`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/run.ts#L320)) selects non-existent `suppliers(id, gstin, trade_name, legal_name)` and returns `[]` on error, `items` is always `[]` against a real DB even when a run exists. [`ReconciliationManager.tsx#L48,L60`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/components/recon/ReconciliationManager.tsx#L48) and [`ReconResultsTable.tsx#L191-L192,L283-L284`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/components/recon/ReconResultsTable.tsx#L191) also expect `trade_name` / `legal_name` on `suppliers`.
- **UI State & Error Handling Gaps:**
  - [`DecisionButtons.tsx#L29-L47`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/components/recon/DecisionButtons.tsx#L29-L47) silently ignores `{ success: false, error }` returned by `setUserDecisionAction` and does not call `router.refresh()`.
  - [`ImsCountdownBanner.tsx#L17,L34,L64`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/components/recon/ImsCountdownBanner.tsx#L17) uses `getGstr2bGenerationDate` (hardcoded `14th`) rather than reading `ims_deemed_acceptance_day` from rules.
  - [`PendingDeadlineStrip.tsx#L36-L64`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/components/recon/PendingDeadlineStrip.tsx#L36-L64) computes `item.amount` in `ReconciliationManager` but never renders it.

---

## 5. Verification Command Results

### 5.1 `node scripts/eval-recon.mjs` (Executed `2026-11-12T07:59:23.047Z`)
Output written to [`eval/results/recon.json`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/eval/results/recon.json):

- **Inputs:** `525` purchase invoices, `510` GSTR-2B records, `550` ground-truth manifest records.
- **Execution Time:** `50ms` (`execution_time_ms: 50`)
- **Overall Metrics:**
  - **OVERALL (Micro):** Precision `100.0%` (`1`), Recall `100.0%` (`1`), F1 `100.0%` (`1`) — `550 / 550`
  - **OVERALL (Macro):** Precision `100.0%` (`1`), Recall `100.0%` (`1`), F1 `100.0%` (`1`)
- **By Category:**

| Category | Target | TP | FP | FN | Precision | Recall | F1 |
|---|---:|---:|---:|---:|---:|---:|---:|
| `exact_match` | 350 | 350 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| `format_variant` | 40 | 40 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| `char_swap_o0` | 25 | 25 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| `rounding_diff` | 20 | 20 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| `missing_in_2b` | 25 | 25 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| `missing_in_books` | 25 | 25 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| `duplicate_in_books` | 15 | 15 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| `credit_notes` | 50 | 50 | 0 | 0 | 100.0% | 100.0% | 100.0% |

- **ITC Risk Quantification:**
  - **Total Invoices at Risk:** `40` (`25` `missing_in_2b` + `15` unmatched second copies of `duplicate_in_books`)
  - **Missing in 2B Risk:** `₹52,200.00` (`52200`)
  - **Amount Mismatch Risk:** `₹0.00` (`0`) — `rounding_diff` fixtures only perturbed taxable value (`+0.75`/`+1.50`), leaving tax unchanged
  - **Total ITC at Risk:** `₹52,200.00` (`52200`)

### 5.2 Other Checks
- `npx vitest run src/tests/recon/reconciliation-workflow.test.ts`: **3/3 passed**, but relies on full mocks of `@/lib/rules/engine`, `createServerClient`, `requireFirmRole`, and in-memory RPCs that hide every DB/rules mismatch listed below.
- `npm run typecheck` (`tsc --noEmit`): **Exited 0** (only because `src/lib/database.types.ts` was manually edited out-of-sync with migrations to include `p_firm_id` on `run_reconciliation`).

---

## 6. End-to-End Trace Against Real DB Schema

Trace of: **Approved Invoice + Imported GSTR-2B -> `startReconciliationRun` -> `run_reconciliation` RPC -> Page Render -> `setUserDecisionAction` -> `set_user_decision` RPC**

| Step | Code Location | Schema / Runtime Expectation vs Reality | Outcome on Real DB |
|---|---|---|---|
| 1. Prerequisites (`invoices`, `gstr2b_imports`, `gstr2b_records`) | [`030_purchases.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000030_purchases.sql), [`050_gstr2b.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000050_gstr2b.sql), [`150_review.sql#L7`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000150_review.sql#L7) | `invoices.status = 'approved'` exists (`150_review.sql`); `gstr2b_imports` & `gstr2b_records` columns match `run.ts#L54-L93`. Note: `uq_invoices_client_supplier_inv_norm` (`170_reconciliation.sql#L61-L63`) prevents duplicate active invoices per supplier; `invoices` has no `is_credit_note` column. | **Partial** (books credit notes & duplicates blocked/unflagged) |
| 2. Client & Invoice Query in `startReconciliationRun` | [`run.ts#L40-L46,L118-L129`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/run.ts#L118-L129) | Client columns (`id, firm_id, gstin, trade_name, legal_name, scheme`) exist on `clients`. Invoice join `suppliers(id, gstin, trade_name, legal_name)` fails because `public.suppliers` only has **`name`** (`030_purchases.sql#L13`). | **FAILS** (PostgREST column error) |
| 3. Matching & Classification | [`run.ts#L151-L155`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/run.ts#L151-L155), [`classifier.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/classifier.ts) | `matchInvoices` runs with hardcoded `1.0`/`2.0` tolerances. `classifyReconciliationResults` calls `getRule('ims_rules' \| 'tolerances' \| 'statutory_deadlines')` without `supabase`; all 3 keys are missing from `rules/*.json`. | **CRASHES** (`Statutory rule parameter '...' not found`) |
| 4. `run_reconciliation` RPC Call | [`run.ts#L198-L206`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/run.ts#L198-L206) vs [`170_reconciliation.sql#L68-L75`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql#L68-L75) | `run.ts` passes `p_firm_id`; SQL function signature takes only 6 parameters (no `p_firm_id`). | **FAILS** (`PGRST202` RPC signature not found) |
| 5. `run_reconciliation` SQL Body | [`170_reconciliation.sql#L181,L212,L222`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql#L181) | Even with 6 params: (a) `v_run_id::text` inserted into `audit_events.entity_id` (`uuid`); (b) `digest(..., 'sha256')` fails under `search_path = ''`; (c) `coalesce(match_pass, 1)` corrupts null `match_pass`. | **FAILS** (`42804` / `42883` SQL errors) |
| 6. Page Render (`page.tsx` & `getReconciliationRunItems`) | [`page.tsx#L52-L57`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(app)/app/clients/[id]/reconciliation/page.tsx#L52-L57), [`run.ts#L287-L342`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/run.ts#L287-L342) | `getLatestReconciliationRun` queries valid columns. `getReconciliationRunItems` selects `suppliers(id, gstin, trade_name, legal_name)`, gets PostgREST error, and returns `[]`. | **FAILS SILENTLY** (renders empty table `0` items) |
| 7. `setUserDecisionAction` -> `set_user_decision` RPC | [`run.ts#L239-L258`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/run.ts#L239-L258), [`170_reconciliation.sql#L242-L351`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql#L242-L351) | RPC params (`p_result_id`, `p_decision`, `p_notes`) and `reconciliation_results` update columns match. However, SQL lines 321 & 339 execute unqualified `digest(...)` under `search_path = ''` and insert `p_result_id::text` into `audit_events.entity_id` (`uuid`). UI `DecisionButtons` silently ignores `{ success: false }`. | **FAILS** (`42883` / `42804` SQL errors; silent no-op in UI) |

### Summary Conclusion
The pure algorithmic cores (`matcher.ts` and `itc-risk.ts`) work on in-memory synthetic structures, which is why `node scripts/eval-recon.mjs` outputs `100.0%` P/R/F1 (`50ms`) on its inline port and why the mocked Vitest suite passes. Against the real PostgreSQL schema (`030_purchases.sql`, `090_audit_alerts.sql`, `170_reconciliation.sql`) and real statutory rules registry (`rules/*.json`), **the end-to-end reconciliation and decision workflow does not work** until:
1. `run.ts` and recon UI components query `suppliers(id, gstin, name)` instead of `trade_name, legal_name`.
2. `classifier.ts` (and `run.ts`) pass `{ supabase }` to `getRule` using actual rule keys (`pending_cap_periods`, `pending_cap_periods_qrmp`, `amount_tolerance`, `invoice_number_tolerances`, `rule_37_days`) and pass tolerance values from rules into `matchInvoices`.
3. `run.ts` stops passing `p_firm_id` to `run_reconciliation` (or `database.types.ts` & SQL are aligned).
4. `run_reconciliation` and `set_user_decision` in `170_reconciliation.sql` pass `uuid` (`v_run_id` / `p_result_id`) instead of `::text` into `audit_events.entity_id`, and use `sha256(...::bytea)` or `extensions.digest(...)` instead of unqualified `digest(...)` under `set search_path = ''`.
