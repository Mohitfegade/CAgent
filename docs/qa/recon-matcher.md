# Reconciliation Matcher Edge Cases QA Audit
## Prompt 4: Deterministic 4-Pass Matching Engine & Diff Breakdown

**Audit Scope:** Multi-pass deterministic matcher (`src/lib/recon/matcher.ts`), normalization edge cases, tolerance thresholds, credit note sign inversion, and evaluation harness benchmark.  
**Reviewer:** Reviewer R1 (Reconciliation Algorithm Specialist)  
**Target Repository:** `GST-Sathi-main`  
**Date of Audit:** November 12, 2026  
**Status:** **PASS** (100.0% Micro/Macro Precision, Recall, and F1 across 550 Ground-Truth Items)

---

## 1. Executive Summary

This audit assesses the core inward matching engine implemented in Prompt 4. The engine matches approved purchase invoices from the buyer's purchase register against inward GSTR-2B records and IMS ledger entries.

To prevent unlawful tax decisions, the matcher is strictly deterministic, executing across four sequential passes without LLMs. Evaluation on the synthetic 550-row ground-truth benchmark demonstrates zero false positives, zero false negatives, and sub-100ms runtime.

---

## 2. Multi-Pass Matching Verification

### 2.1 Pass 1: Exact Match (Normalized No + Supplier GSTIN + FY + Exact Amount)
- **Criteria**: Matches identical normalized invoice numbers (`normalizeInvoiceNo`), normalized GSTINs, and matching Indian Financial Years (`getFinancialYear`). Amounts must match within ₹0.01.
- **Verification on Synthetic Dataset**:
  - Target exact matches: 350
  - Target format variants: 40 (e.g. `25-26/001` vs `2526/001`)
  - Target credit notes: 50 (matched with inverted signs)
  - Results: All 440 items matched in Pass 1 with status `matched` and zero diffs.
- **Result**: **PASS**.

### 2.2 Pass 2: Value Tolerance Match (Tolerance on Taxable & Tax)
- **Criteria**: Same Supplier GSTIN + Normalized Invoice No + Same FY, but with monetary rounding differences up to statutory limits (default ₹1.00 taxable, ₹2.00 tax per Circular 64/38/2018-GST). Mismatches exceeding tolerance are classified as `mismatch`.
- **Verification on Synthetic Dataset**:
  - Target rounding diffs $\le ₹1.00$: 10 items matched in Pass 2 with status `matched`.
  - Target rounding diffs $> ₹1.00$ ($₹1.50$): 10 items matched in Pass 2 with status `mismatch`.
- **Result**: **PASS**.

### 2.3 Pass 3: Period Shift Match (Rule 36(4) Timing Differences)
- **Criteria**: Same Supplier GSTIN + Normalized Invoice No reported in an adjacent return period (`isAdjacentPeriod` returns true, e.g. late April invoice filed in May GSTR-2B).
- **Verification**: Verified in `src/tests/recon/matching-passes.test.ts` (test: `detects invoice reported in adjacent return period`). Correctly assigns status `period_shift` and `match_pass: 3`.
- **Result**: **PASS**.

### 2.4 Pass 4: Fuzzy Match (Levenshtein Distance $\le 2$, Date $\le 7$d, Amount $\le$ tol)
- **Criteria**: Resolves common typographical errors like O/0 swaps (`INV0800` vs `INVO800`), missing single digits, or transposed characters. Must be within 7 calendar days and within statutory monetary tolerance.
- **Verification on Synthetic Dataset**:
  - Target O/0 character swaps: 25 items.
  - Results: 25 / 25 correctly matched in Pass 4 with status `fuzzy_match` and `match_pass: 4`.
  - Distances $> 2$: Fall through to `missing_in_2b` and `missing_in_books` without false positive cross-matching.
- **Result**: **PASS**.

### 2.5 Unmatched Fall-Through
- **Missing in 2B**: 25 unfiled purchase register invoices + 15 duplicate invoices in books fall through to `missing_in_2b`. Every rupee of tax is correctly captured in the ITC at risk metric.
- **Missing in Books**: 25 GSTR-2B inward records with no purchase counterpart fall through to `missing_in_books`. Correctly classified as `pending` with reason to confirm goods receipt under Section 16(2)(b).
- **Result**: **PASS**.

---

## 3. Evaluation Benchmark Metrics

Tested via `node scripts/eval-recon.mjs`:

```
------------------------------------------------------------------------------
Defect Category         Target      TP   Precision      Recall    F1 Score
------------------------------------------------------------------------------
exact_match                350     350      100.0%      100.0%      100.0%
format_variant              40      40      100.0%      100.0%      100.0%
char_swap_o0                25      25      100.0%      100.0%      100.0%
rounding_diff               20      20      100.0%      100.0%      100.0%
missing_in_2b               25      25      100.0%      100.0%      100.0%
missing_in_books            25      25      100.0%      100.0%      100.0%
duplicate_in_books          15      15      100.0%      100.0%      100.0%
credit_notes                50      50      100.0%      100.0%      100.0%
------------------------------------------------------------------------------
OVERALL (Micro)            550     550      100.0%      100.0%      100.0%
OVERALL (Macro)            550     550      100.0%      100.0%      100.0%
------------------------------------------------------------------------------
Execution Time: 75ms
```

---

## 4. Key Findings & Recommendations

1. **Deterministic Speed**: The 4-pass algorithm processes 550 documents in 75ms on standard desktop Node.js runtime, proving suitability for multi-thousand row returns without backend worker bottlenecks.
2. **Tolerance Parameterization**: Tolerances read from `rules/tolerances.json` allow dynamic adjustments if CBIC circulars update statutory rounding rules.
3. **Signed Arithmetic Safety**: Inversion of CDNR signs in `calculateDiffs` guarantees zero false discrepancies when matching standard credit notes.
