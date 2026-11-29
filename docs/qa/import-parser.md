# GSTR-2B & IMS Inward Parser QA Audit
## Prompt 3: Portal JSON, Generic CSV Ingestion & Invoice Normalization

**Audit Scope:** GSTR-2B JSON parser, IMS CSV parser, column auto-detection, credit note inversion, segmented invoice normalization, and synthetic test dataset.  
**Reviewer:** Reviewer R1 (Parser & Data Ingestion Specialist)  
**Target Repository:** `GST-Sathi-main`  
**Date of Audit:** November 12, 2026  
**Status:** **PASS** (100% of Parsing, Inversion, and Normalization Invariants Verified)

---

## 1. Executive Summary

This audit evaluates the inward supply ingestion engine implemented in Prompt 3. Under Section 16(2)(aa) of the CGST Act, Form GSTR-2B establishes the statutory baseline for Input Tax Credit. The system parses official portal JSON exports and generic CSV/TSV dumps from the Invoice Management System (IMS), normalizing records for reconciliation.

### Test Coverage & Benchmark Results
- **Synthetic Dataset**: 510 portal records (460 B2B invoices + 50 Credit Notes) generated via `scripts/gen-synthetic.mjs`.
- **Unit Tests**:
  - `src/lib/gstr2b/__tests__/parse-json.test.ts`: 10/10 PASS.
  - `src/lib/gstr2b/__tests__/parse-csv.test.ts`: 5/5 PASS.
- **Integration Tests**:
  - `src/tests/gstr2b/import-workflow.test.ts`: 3/3 PASS.
  - `src/tests/gstr2b/duplicate-and-recompute.test.ts`: 3/3 PASS.
  - `src/tests/gstr2b/recipient-mismatch.test.ts`: 3/3 PASS.
  - `src/tests/gstr2b/cross-tenant-isolation.test.ts`: 5/5 PASS.

---

## 2. Inward Parser Architecture & Verification

### 2.1 Portal JSON Parser (`parse-json.ts`)
- **Documented GSTN Schema Compliance**:
  - Handles wrapped `{ data: { gstin, fp, gen_dt, docdata } }`, hybrid `{ gstin, fp, data: { docdata } }`, and root structures.
  - Strictly validates recipient GSTIN, return period (`MMYYYY`), supplier GSTIN (`ctin`), document numbers, and dates.
- **Section Parsing**:
  - `b2b` and `b2ba`: Ingested with `doc_type = 'INV'`, `is_credit_note = false`.
  - `cdnr` and `cdnra`: Ingested with `doc_type = 'CRN'`, `is_credit_note = true`.
- **Credit Note Inversion**:
  - Credit notes reduce the recipient's eligible credit.
  - `taxable_value`, `cgst`, `sgst`, `igst`, and `cess` are automatically stored as negative numeric values (`-Math.abs(val)`).
  - Debit notes (`ntty = 'D'`) retain positive signs.

### 2.2 IMS Generic CSV Parser (`parse-csv.ts`)
- **Column Header Auto-Detection (`detectColumnMapping`)**:
  - Recognizes standard GST portal and ERP headers:
    - Supplier GSTIN: `GSTIN of Supplier`, `Supplier GSTIN`, `CTIN`, `Party GSTIN`
    - Invoice Number: `Invoice number`, `Invoice No`, `Doc No`, `Bill No`
    - Date: `Invoice date`, `Doc Date`, `Bill Date`
    - Taxable Value: `Taxable Value`, `Taxable Amount`, `TxVal`
    - CGST / SGST / IGST: `Central Tax`, `State/UT Tax`, `Integrated Tax`, `CGST`, `SGST`
    - IMS Action: `Action`, `IMS Action`, `Status`
- **Dialect Handling**: Handles RFC 4180 CSV, tab-delimited TSV, quoted fields containing commas, and UTF-8 Byte Order Marks (BOM).

### 2.3 Segmented Invoice Normalization (`normalizeInvoiceNo`)
- Resolves typography and numbering differences across ERP bills and portal data:
  ```typescript
  // Splits on non-alphanumerics, strips leading zeros per segment, re-joins
  normalizeInvoiceNo('25-26/089') === '252689';
  normalizeInvoiceNo('2526/89') === '252689';
  normalizeInvoiceNo('INV - 00089') === 'INV89';
  ```
- Retains internal zeros in alphanumeric codes (`INV001A` $\rightarrow$ `INV001A`).

---

## 3. Statutory & Production Safeguards

1. **Synthetic Only Disclaimer**:
   - Loud `TODO(CA-VERIFY)` added in `docs/RULES_TO_VERIFY.md` to run tests with a live portal download from `services.gst.gov.in`.
2. **Deduplication Constraint**:
   - Unique constraint `uq_gstr2b_records_dedup (import_id, section, supplier_gstin, doc_no_norm)` prevents double-counting inside an import batch.
