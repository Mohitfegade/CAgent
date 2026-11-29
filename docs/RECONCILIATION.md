# Reconciliation & Statutory IMS Classification Architecture

This document provides a comprehensive technical reference for the deterministic inward invoice reconciliation engine, statutory Invoice Management System (IMS) classifier, and Input Tax Credit (ITC) risk quantification system in GST Saathi.

---

## 1. Architectural Philosophy

1. **Deterministic Tax & Matching Logic**: Zero LLM involvement in invoice matching, difference calculation, or statutory classification. All calculations execute via pure, deterministic TypeScript functions and PostgreSQL stored procedures.
2. **Statutory Integrity & Exact Citations**: Every classification traces directly to sections of the Central Goods and Services Tax (CGST) Act, 2017, the CGST Rules, or CBIC Circulars. Parameters are stored in the data-driven rules table (`public.rule_params`), never hardcoded in application logic.
3. **Wording & Legal Guardrails**:
   - **IMS Cutoff Invariant**: We never claim "IMS is mandatory since April 2026". The statutory reality is: *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."*
   - **Interest Invariant**: We never state a fixed interest percentage (e.g. "18%"). The statutory reality is: *"Interest under Section 50."*
   - **Human Decision Invariant**: The system generates suggestions only. Humans (verified CA firm staff) make all decisions.
4. **Integer Paise Financial Precision**: All money math executes in integer paise (`toPaise`, `toRupees`) to prevent floating-point rounding drift.
5. **Auditable Rupee Accountability**: Every single rupee of ITC at risk links directly to underlying purchase invoice IDs.

---

## 2. Multi-Pass Deterministic Matching Algorithm

The matching engine [`src/lib/recon/matcher.ts`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/matcher.ts) executes sequentially across four deterministic passes:

```mermaid
flowchart TD
    Start([Input: Approved Invoices + GSTR-2B Records]) --> P1[Pass 1: Exact Match]
    P1 -->|Matched exact| ResP1[Status: matched, Pass: 1]
    P1 -->|Unmatched| P2[Pass 2: Value Tolerance Match]

    P2 -->|Within tolerance| ResP2A[Status: matched, Pass: 2]
    P2 -->|Exceeds tolerance| ResP2B[Status: mismatch, Pass: 2]
    P2 -->|Unmatched| P3[Pass 3: Period Shift Match]

    P3 -->|Adjacent return period| ResP3[Status: period_shift, Pass: 3]
    P3 -->|Unmatched| P4[Pass 4: Fuzzy Typo Match]

    P4 -->|Levenshtein <= 2, Date <= 7d, Amt <= tol| ResP4[Status: fuzzy_match, Pass: 4]
    P4 -->|Remaining Invoices| M2B[Status: missing_in_2b]
    P4 -->|Remaining 2B Records| MIB[Status: missing_in_books]
```

### Pass Details

| Pass | Criteria | Statutory Basis | Outcome Status |
| :--- | :--- | :--- | :--- |
| **Pass 1: Exact Match** | Normalized Supplier GSTIN + Canonical Normalized Invoice No + Same Financial Year + Exact Amounts ($\Delta < ₹0.01$) | Section 16(2)(aa) | `matched` (Pass 1) |
| **Pass 2: Value Tolerance Match** | Normalized GSTIN + Normalized Invoice No + Same Financial Year, with amount diffs evaluated against active tolerance parameters | Section 170 & Circular 64/38/2018-GST | `matched` if $\le$ tol, else `mismatch` (Pass 2) |
| **Pass 3: Period Shift Match** | Normalized GSTIN + Normalized Invoice No reported in an adjacent return period (MMYYYY difference = 1) | Rule 36(4) CGST Rules | `period_shift` (Pass 3) |
| **Pass 4: Fuzzy Typo Match** | Same Supplier GSTIN + Date within $\pm 7$ days + Amount within tolerance + Levenshtein distance $\le 2$ on invoice numbers | Circular 64/38/2018-GST Para 5 | `fuzzy_match` (Pass 4) |
| **Missing in 2B** | Approved purchase invoice present in books but absent from GSTR-2B (Supplier unfiled) | Section 16(2)(aa) | `missing_in_2b` |
| **Missing in Books** | Inward record present in GSTR-2B but absent from purchase register (Goods in transit / unrecorded) | Section 16(2)(b) | `missing_in_books` |

### Normalization Rules

- **Invoice Numbers** (`normalizeInvoiceNo`):
  1. Uppercase conversion.
  2. Strip punctuation separators (`/`, `-`, `_`, `\`, `.`, `:`, `#`, `,`, spaces).
  3. Strip leading zeros in alphanumeric segments (`00123` $\rightarrow$ `123`, `INV/0045/26` $\rightarrow$ `INV4526`).
  4. Retains only alphanumerics (`A-Z`, `0-9`).
- **GSTIN** (`normalizeGstin`): Trimmed uppercase 15-character statutory format.
- **Credit Notes** (`is_credit_note`): Credit notes are signed negatively in purchase register and positive in GSTR-2B CDNR portal format. `calculateDiffs` handles sign inversion so valid credit notes match with zero difference.

---

## 3. Statutory IMS Suggestion Classifier

The classifier [`src/lib/recon/classifier.ts`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/classifier.ts) assigns a statutory action suggestion, rationale, and exact citation to every item:

| Condition | IMS Suggestion | Statutory Citation | Rationale |
| :--- | :--- | :--- | :--- |
| **Matched / Fuzzy Matched** | `accept` | Section 16(2)(aa) CGST Act, 2017 | Invoice details match GSTR-2B inward record within statutory tolerances. All Section 16(2) conditions satisfied. |
| **Period Shift** | `accept` | Section 16(2)(aa) & Rule 36(4) CGST Rules | Invoice matched in adjacent tax period. Timing shift verified; ITC claimable in this return period. |
| **Missing in Books** | `pending` | Section 16(2)(b) CGST Act, 2017 & IMS Guidelines | Invoice reported by supplier on IMS/2B but not found in your books. Confirm receipt of goods or services under Section 16(2)(b) before accepting. |
| **Amount Mismatch** | `pending` | Section 16(2) CGST Act & Circular 64/38/2018-GST | Amount mismatch beyond statutory tolerance. Verify with supplier invoice or request correction in Form GSTR-1A. |
| **Credit Note / CDNR** | `pending` | GSTN IMS Advisory & CGST Rule 60(7) | Credit note requires verification of return or price reduction. Decision is capped at one tax period under IMS rules before mandatory action is required. |
| **Probable Duplicate in Books** | `reject` | Section 16(2) CGST Act & Section 50 | Probable duplicate invoice detected in purchase books for same supplier and invoice number. Reject duplicate to prevent double credit availment. |
| **Missing in 2B** | `none` | Section 16(2)(aa) CGST Act, 2017 | Supplier has not reported this invoice in GSTR-1 or IFF. ITC cannot be claimed under Section 16(2)(aa) until supplier files return. |

### Pending Action Deadlines

Under IMS regulations, pending actions on credit notes and downward amendments are capped to prevent indefinite credit deferral:
- **Monthly Regular Taxpayers**: Capped at the end of the following tax period (e.g. April 2026 period $\rightarrow$ 31 May 2026 deadline).
- **QRMP Scheme Taxpayers**: Capped at the end of the following quarter (e.g. Q1 April-June 2026 $\rightarrow$ 31 July 2026 deadline).

---

## 4. ITC at Risk Quantification

Implemented in [`src/lib/recon/itc-risk.ts`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/recon/itc-risk.ts):

$$\text{ITC at Risk} = \text{Tax on Approved Invoices Missing in 2B} + \max(0, \text{Books Tax} - \text{2B Tax})_{\text{Mismatches}}$$

### Implementation Highlights
- **Integer Paise**: Every currency amount is converted to integer paise (`toPaise`) before addition and converted back (`toRupees`) for display.
- **Invoice Linkage**: Every rupee of risk links to underlying `invoice_id`s in `invoice_ids: string[]`.
- **Supplier Aggregation**: Rollup dictionary `by_supplier` tracks risk per vendor, showing vendor GSTIN, legal name, invoice count at risk, and rupee exposure.

---

## 5. Database Schema & Migration 170

Migration file: [`supabase/migrations/20261101000170_reconciliation.sql`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql)

### Tables Extended
- `public.ims_suggestion`: Enum `('accept', 'reject', 'pending', 'none')`.
- `public.reconciliation_runs`:
  - `counts jsonb not null default '{}'::jsonb`: Stores complete count breakdown.
  - `total_itc_at_risk numeric(14,2) not null default 0`: Headline financial exposure.
- `public.reconciliation_results`:
  - `ims_suggestion ims_suggestion not null default 'none'`
  - `suggestion_reason text`
  - `rule_id uuid references public.rule_params(id)`
  - `pending_deadline date`
  - `diffs jsonb not null default '{}'::jsonb`
  - `user_notes text`
- Partial Unique Triplet Indexes on `reconciliation_results`:
  - `uq_recon_results_both`: `(run_id, invoice_id, gstr2b_record_id)` WHERE both not null.
  - `uq_recon_results_inv_only`: `(run_id, invoice_id)` WHERE `gstr2b_record_id IS NULL`.
  - `uq_recon_results_2b_only`: `(run_id, gstr2b_record_id)` WHERE `invoice_id IS NULL`.

### Stored Procedures (RPCs)
1. `run_reconciliation`:
   - `SECURITY DEFINER SET search_path = ''`
   - Verifies caller firm membership.
   - Replaces existing run for the period atomically or creates a new run.
   - Inserts match items and writes audit log.
2. `set_user_decision`:
   - Enforces firm staff role.
   - Calculates SHA-256 hash of decision payload `(result_id:decision:user_id:notes)`.
   - Updates `user_decision`, `decided_at`, `decided_by`, `user_notes`.
   - Inserts immutable audit row in `public.audit_events`.

---

## 6. User Interface Architecture

Route: `/app/clients/[id]/reconciliation`

### Components
1. **`ImsCountdownBanner`**:
   - Computes live countdown to the 14th cutoff date.
   - Statutory compliance notice: *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."*
2. **`PendingDeadlineStrip`**:
   - Highlights credit notes and amendments with statutory deadlines.
   - Urgency badges (`urgent` $\le 7$ days, `warning` $\le 15$ days).
3. **`SupplierReliabilityPanel`**:
   - Computed dynamically from active reconciliation rows.
   - Sorts vendors by highest ITC at risk and mismatch rate.
4. **`DecisionButtons`**:
   - Action controls: Accept Mismatch, Dispute, Ignore.
   - Minimum 48px tap targets for mobile usability.
5. **`ReconResultsTable`**:
   - Responsive design: tabular data grid on desktop ($\ge 768\text{px}$), accessible card list on mobile ($< 768\text{px}$).
   - Status indicators in plain English text (never color alone).
   - Zero hex color literals; 100% semantic CSS custom properties.

---

## 7. Evaluation & Benchmark Performance

Harness script: [`scripts/eval-recon.mjs`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/eval-recon.mjs)
Benchmark results: [`eval/results/eval-recon.json`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/eval/results/eval-recon.json)

Tested against 560 synthetic ground-truth items (`535` purchase invoices vs `520` GSTR-2B records, synthetic dataset only):

| Defect Category | Target Count | True Positives | Precision | Recall | F1 Score |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **exact_match** | 350 | 350 | 100.0% | 100.0% | 100.0% |
| **format_variant** | 40 | 40 | 100.0% | 100.0% | 100.0% |
| **char_swap_o0** | 25 | 25 | 100.0% | 100.0% | 100.0% |
| **rounding_diff** | 20 | 20 | 100.0% | 100.0% | 100.0% |
| **period_shift** | 10 | 10 | 100.0% | 100.0% | 100.0% |
| **missing_in_2b** | 25 | 25 | 100.0% | 100.0% | 100.0% |
| **missing_in_books** | 25 | 25 | 100.0% | 100.0% | 100.0% |
| **duplicate_in_books** | 15 | 15 | 100.0% | 100.0% | 100.0% |
| **credit_notes** | 50 | 50 | 100.0% | 100.0% | 100.0% |
| **OVERALL (Micro)** | **560** | **560** | **100.0%** | **100.0%** | **100.0%** |
| **OVERALL (Macro)** | **560** | **560** | **100.0%** | **100.0%** | **100.0%** |

- **Execution Latency**: 123ms local synthetic run for 560 ground-truth items (`eval/results/eval-recon.json`).
- **ITC at Risk Quantified**: ₹52,200.00 across 40 invoices at risk (synthetic only).
