# Statutory Exports & Sales Intake Format Review

**Audit Date:** 2026-11-17  
**Auditor:** Quality Assurance & Statutory Compliance (Read-Only Audit)  
**Target Files Inspected:**
- `src/lib/exports/gstr1-json.ts`
- `src/lib/exports/ims-sheet.ts`
- `src/lib/exports/recon-summary.ts`
- `src/lib/sales/import-csv.ts`
- `docs/EXPORTS.md`
- `docs/OFFLINE_TOOL_TEST.md`
- `docs/RULES_TO_VERIFY.md`

**Test Suite Verification:**
- `vitest run src/lib/exports`: **4 test files passed (62 tests)**
- `vitest run src/lib/sales`: **2 test files passed (26 tests)**

---

## Executive Summary & Overall Audit Verdict

**Overall Verdict: COMPLIANT WITH STATUTORY INVARIANTS & SCHEMAS; MINOR PARSER NUANCES IDENTIFIED.**

The statutory exports suite (`gstr1-json.ts`, `ims-sheet.ts`, `recon-summary.ts`) and sales register ingestion engine (`import-csv.ts`) implement an accountant-first, deterministic architecture. The implementation exhibits rigorous fidelity to statutory rules:
1. **GSTR-1 JSON Schema**: Strictly conforms to official GSTN GSTR-1 Offline Tool (v1.4/v1.5) hierarchical grouping for Table 4 (B2B) and Table 9B (CDNR), enforces `DD-MM-YYYY` date formatting, dynamically verifies tax rates against statutory rules without hardcoding, and embeds the mandatory preview label and outward liability note.
2. **IMS Action Sheet CSV**: Employs RFC 4180 layout with CRLF line terminators, double-quote escaping, a 15-column statutory layout, integer paise precision, strict human decision gating, and consistent negative sign representation for credit notes across taxable values, taxes, and gross totals.
3. **Reconciliation Summary HTML**: Completely self-contained (zero remote web fonts or CDNs), responsive `@media print` layout tailored to A4 portrait, executive KPI cards with Indian rupee formatting (`₹XX,XXX.XX`), explicit ITC at Risk quantification, canonical SHA-256 payload sealing, and the statutory footer: *"Prepared by software. Verified and filed by a person."*
4. **Statutory Language Invariants**: 100% adherence. Zero occurrences of fixed interest percentages (18% or 24%) in outward descriptions; strictly *"Interest under Section 50"*. Zero occurrences of *"IMS is mandatory since April 2026"*; strictly *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."* Active sanitizers scrub potential legacy strings.
5. **Sales CSV Intake**: RFC 4180-compliant state machine, tolerant column auto-detection and alias mapping, Luhn Modulo-36 GSTIN checksum verification, dynamic Place of Supply (POS) state normalization, integer paise tax split computation, and non-fatal row quarantine.

---

## 1. GSTR-1 JSON Offline Tool Schema Audit

### 1.1 Table 4 (B2B) & Table 9B (CDNR) Structure

The GSTN GSTR-1 Offline Tool (v3.1.x / Schema v1.4 & v1.5) expects a hierarchical JSON object where records are pre-grouped by the counterparty's 15-character GSTIN (`ctin`). `src/lib/exports/gstr1-json.ts` models this via Zod schemas and executes deterministic grouping:

```mermaid
graph TD
    Root["GSTR-1 Root Payload<br/>gstin, fp, cur_gt, gt, version, hash, label, disclaimer, liability_note"]
    Root --> B2B["b2b: Table 4 (B2B Invoices)"]
    Root --> CDNR["cdnr: Table 9B (Credit / Debit Notes)"]

    B2B --> B2BGroup["ctin: Recipient GSTIN<br/>cflag: 'N'"]
    B2BGroup --> INV["inv: Array of Invoices"]
    INV --> INVMeta["inum, idt (DD-MM-YYYY), val, pos, rchrg, inv_typ"]
    INV --> ITMS1["itms: Array of Items"]
    ITMS1 --> ITMDet1["num, itm_det: { rt, txval, iamt, camt, samt, csamt }"]

    CDNR --> CDNRGroup["ctin: Recipient GSTIN<br/>cflag: 'N'"]
    CDNRGroup --> NT["nt: Array of Notes"]
    NT --> NTMeta["ntty ('C'/'D'), nt_num, nt_dt (DD-MM-YYYY), val, pos, rchrg, inv_typ, p_gst ('N'), ont_num, ont_dt"]
    NT --> ITMS2["itms: Array of Items"]
    ITMS2 --> ITMDet2["num, itm_det: { rt, txval, iamt, camt, samt, csamt }"]
```

#### Detailed Field Verification Matrix: Table 4 (B2B)

| GSTN Schema Path | TypeScript Type | Validation Rule in `gstr1-json.ts` | Statutory Basis | Verification Result |
|---|---|---|---|---|
| `b2b[].ctin` | `string` | `z.string().length(15)` | Section 25 CGST Act (Recipient GSTIN) | **PASS**: Formatted uppercase 15 chars. |
| `b2b[].cflag` | `string` | `z.string().default('N')` | GSTN Offline Utility counterparty flag | **PASS**: Defaults to `'N'`. |
| `b2b[].inv[].inum` | `string` | `z.string().min(1)` (trimmed) | Rule 46(b) CGST Rules (Max 16 chars) | **PASS**: Required alphanumeric string. |
| `b2b[].inv[].idt` | `string` | `z.string().regex(/^\d{2}-\d{2}-\d{4}$/)` | Rule 46(c) CGST Rules (`DD-MM-YYYY`) | **PASS**: Normalized by `formatGstnDate`. |
| `b2b[].inv[].val` | `number` | `z.number().nonnegative()` | Total invoice value (paise arithmetic) | **PASS**: Rounded to 2 decimals. |
| `b2b[].inv[].pos` | `string` | `z.string().length(2)` | Section 10 & 12 IGST Act (2 digits) | **PASS**: Padded with leading zero (`01`–`38`). |
| `b2b[].inv[].rchrg` | `enum` | `z.enum(['Y', 'N']).default('N')` | Section 9(3) / 9(4) CGST Act | **PASS**: Strictly `'Y'` or `'N'`. |
| `b2b[].inv[].inv_typ` | `string` | `z.string().default('R')` | GSTN code (`R` = Regular) | **PASS**: Defaults to `'R'`. |
| `b2b[].inv[].itms[].num` | `integer` | `z.number().int().positive()` | Incremental item sequence | **PASS**: 1-based sequential integer. |
| `b2b[].inv[].itms[].itm_det.rt` | `number` | Validated via `isValidGstRate()` | Section 9 CGST Act tariff rate | **PASS**: Dynamic rate check. |
| `b2b[].inv[].itms[].itm_det.txval` | `number` | `z.number().nonnegative()` | Section 15 CGST Act (Assessable value) | **PASS**: Integer paise conversion. |
| `b2b[].inv[].itms[].itm_det.iamt` | `number` | `z.number().nonnegative().default(0)` | Section 7 IGST Act (Inter-state tax) | **PASS**: Populated if inter-state, else 0. |
| `b2b[].inv[].itms[].itm_det.camt` | `number` | `z.number().nonnegative().default(0)` | Section 8 IGST Act (Central tax) | **PASS**: Equal to `samt` if intra-state. |
| `b2b[].inv[].itms[].itm_det.samt` | `number` | `z.number().nonnegative().default(0)` | Section 8 IGST Act (State/UT tax) | **PASS**: Equal to `camt` if intra-state. |
| `b2b[].inv[].itms[].itm_det.csamt` | `number` | `z.number().nonnegative().default(0)` | GST (Compensation to States) Act | **PASS**: Defaults to `0.00`. |

#### Detailed Field Verification Matrix: Table 9B (CDNR)

| GSTN Schema Path | TypeScript Type | Validation Rule in `gstr1-json.ts` | Statutory Basis | Verification Result |
|---|---|---|---|---|
| `cdnr[].ctin` | `string` | `z.string().length(15)` | Recipient GSTIN | **PASS**: Uppercase 15 chars. |
| `cdnr[].nt[].ntty` | `enum` | `z.enum(['C', 'D']).default('C')` | Section 34 CGST Act (`C`=Credit, `D`=Debit) | **PASS**: Defaults to `'C'`. |
| `cdnr[].nt[].nt_num` | `string` | `z.string().min(1)` (trimmed) | Document number (Rule 53 CGST Rules) | **PASS**: Preserved verbatim. |
| `cdnr[].nt[].nt_dt` | `string` | `z.string().regex(/^\d{2}-\d{2}-\d{4}$/)` | Document issue date (`DD-MM-YYYY`) | **PASS**: Strictly normalized. |
| `cdnr[].nt[].p_gst` | `enum` | `z.enum(['Y', 'N']).default('N')` | Pre-GST regime indicator | **PASS**: Defaults to `'N'`. |
| `cdnr[].nt[].ont_num` | `string` | `z.string().optional()` | Original invoice number (if linked) | **PASS**: Optional; omitted if empty. |
| `cdnr[].nt[].ont_dt` | `string` | `z.string().regex(/^\d{2}-\d{2}-\d{4}$/).optional()` | Original invoice date (if linked) | **PASS**: Optional; validated if present. |
| `cdnr[].nt[].val` | `number` | `z.number().nonnegative()` | Total note value in rupees | **PASS**: Computed from items if omitted. |
| `cdnr[].nt[].itms` | `array` | Identical to B2B item structure | Tax breakdown per slab | **PASS**: Item details schema shared. |

### 1.2 Date Formatting Strictness (`DD-MM-YYYY`)
The official GSTN offline utility strictly mandates `DD-MM-YYYY` (e.g. `15-04-2026`). If ISO 8601 strings (`2026-04-15`) or US formats (`04/15/2026`) are passed, the offline utility throws fatal error `RET13511` (*"Invalid Date Format"*).

In `gstr1-json.ts`, `formatGstnDate(dateVal: string | Date)` guarantees compliance:
- Handles pre-formatted `DD-MM-YYYY` (passes through regex `^\d{2}-\d{2}-\d{4}$`).
- Converts `DD/MM/YYYY` to `DD-MM-YYYY`.
- Converts ISO strings (`YYYY-MM-DD`) via regex capture groups: `${dd}-${mm}-${yyyy}`.
- Handles native JavaScript `Date` instances using UTC methods (`getUTCDate()`, `getUTCMonth() + 1`, `getUTCFullYear()`) with two-digit padding.
- Throws descriptive runtime errors if parsing fails, preventing corrupt dates from entering the export.
- Zod schema regex enforces `^\d{2}-\d{2}-\d{4}$` on `idt`, `nt_dt`, and `ont_dt`.

### 1.3 Rate Handling & Rule Fixture Parity
Section 9 of the CGST Act prescribes statutory tariff rate slabs. In `gstr1-json.ts`, tax rates are never hardcoded in application logic:
- Rates are extracted at module evaluation from `rules/plausible_rates.json` (`key: 'plausible_rate_list'`):
  ```typescript
  const plausibleRatesConfig = plausibleRatesFixture.find((e) => e.key === 'plausible_rate_list');
  export const STATUTORY_GST_RATES: readonly number[] = Object.freeze(
    Array.isArray(plausibleRatesConfig?.value) ? plausibleRatesConfig.value : []
  );
  ```
- Evaluated rates: `[0, 0.25, 3, 5, 12, 18, 28, 40]`.
- Floating-point rate comparison in `isValidGstRate()` uses an epsilon tolerance (`Math.abs(r - rate) < 0.0001`) to handle fractional rates (e.g. `0.25%` for rough diamonds/gemstones).
- `lookupRateFromRules()` enables description and HSN prefix lookup against `rules/gst_rates.json`.

### 1.4 Mandatory Preview Label & Disclaimers
The generator enforces non-negotiable compliance warnings at the root of the JSON payload:
- **`label`**: Exact literal `"Preview: test in the official offline tool before use"`. Validated via `z.literal(GSTR1_MANDATORY_LABEL)`.
- **`disclaimer`**: `"Preview: test in the official offline tool before use. Never claim direct portal acceptance without offline tool validation."`.
- **`hash`**: SHA-256 hex digest of the canonical data payload, ensuring non-repudiation and tamper detection.

### 1.5 Outward Liability Invariant
In accordance with Notification No. 12/2024-Central Tax and CGST Section 37/39 rules:
- **`liability_note`**: Exact literal `"No editable outward liability. Corrections go through a GSTR-1A note."`. Validated via `z.literal(GSTR1_LIABILITY_NOTE)`.
- Enforces the statutory invariant that outward supplies, once finalized, cannot be arbitrarily edited; any pre-filing corrections must be made via Form GSTR-1A.

---

## 2. IMS Action Sheet CSV Audit

### 2.1 RFC 4180 Layout & CSV Conformance
`src/lib/exports/ims-sheet.ts` implements a compliant CSV serialization engine without external dependencies:
- **Line Terminators**: Explicit CRLF (`\r\n`) per RFC 4180 Section 2.1.
- **Header Row**: Exact first line joined by commas.
- **Cell Quoting**: Implemented via `escapeCsvCell(value)`:
  - If a cell contains double quotes (`"`), commas (`,`), carriage returns (`\r`), or newlines (`\n`), the entire cell is wrapped in double quotes.
  - Internal double quotes are escaped by doubling them (`""`), strictly satisfying RFC 4180 Section 2.7.
- **Trailing Newline**: Avoids extraneous blank rows that trigger parser errors in spreadsheet tools.

### 2.2 The 15 Statutory Columns
The generated CSV output contains exactly 15 statutory columns defined by `IMS_ACTION_SHEET_HEADERS`:

```csv
Supplier GSTIN,Supplier Legal / Trade Name,Invoice Number,Invoice Date,Document Type,Taxable Value,IGST,CGST,SGST,Cess,Total Tax,Total Amount,IMS Decision,Statutory Rationale / Remark,Statutory Citation
```

| Col # | Statutory Header Name | Data Type & Formatting | Statutory Purpose / Role |
|:---:|---|---|---|
| 1 | `Supplier GSTIN` | 15-character uppercase string | Validated supplier identifier |
| 2 | `Supplier Legal / Trade Name` | Escaped text string | Registered vendor trade name |
| 3 | `Invoice Number` | Alphanumeric string | Supplier document number |
| 4 | `Invoice Date` | `YYYY-MM-DD` | Document date |
| 5 | `Document Type` | `INVOICE` \| `CREDIT_NOTE` \| `DEBIT_NOTE` | Document classification |
| 6 | `Taxable Value` | `numeric(14,2)` (signed) | Assessable value in rupees |
| 7 | `IGST` | `numeric(14,2)` (signed) | Integrated Tax |
| 8 | `CGST` | `numeric(14,2)` (signed) | Central Tax |
| 9 | `SGST` | `numeric(14,2)` (signed) | State / UT Tax |
| 10 | `Cess` | `numeric(14,2)` (signed) | GST Compensation Cess |
| 11 | `Total Tax` | `numeric(14,2)` (signed) | Sum of IGST + CGST + SGST + Cess |
| 12 | `Total Amount` | `numeric(14,2)` (signed) | Gross invoice value (Taxable + Total Tax) |
| 13 | `IMS Decision` | `ACCEPT` \| `REJECT` \| `PENDING` | Normalized accountant decision |
| 14 | `Statutory Rationale / Remark` | Sanitized text string | Legal reason for decision |
| 15 | `Statutory Citation` | Sanitized text string | Specific CGST/IGST Act section |

> [!NOTE]
> **Documentation Alignment Nuance**: Initial draft documentation in `docs/EXPORTS.md` Section 3.1 listed 14 columns combining tax amounts into `Total Invoice Value`. The production implementation in `ims-sheet.ts` separates `Total Tax` (Col 11) from `Total Amount` (Col 12), expanding the layout to **15 statutory columns**. This separation aligns with GSTN IMS portal review requirements where tax liability adjustments must be inspected independently from gross transaction values.

### 2.3 Credit Note Sign Handling (Negative Amounts)
Under GSTN Invoice Management System (IMS) rules and CGST Section 34, registered credit notes reduce inward ITC and output tax liability.
In `ims-sheet.ts` (lines 371–384), credit note records enforce **negative values across all numeric columns**:

```typescript
const signedTaxable = isCreditNote ? -Math.abs(taxableVal) : Math.abs(taxableVal);
const signedIgst = isCreditNote ? (igstVal !== 0 ? -Math.abs(igstVal) : 0) : Math.abs(igstVal);
const signedCgst = isCreditNote ? (cgstVal !== 0 ? -Math.abs(cgstVal) : 0) : Math.abs(cgstVal);
const signedSgst = isCreditNote ? (sgstVal !== 0 ? -Math.abs(sgstVal) : 0) : Math.abs(sgstVal);
const signedCess = isCreditNote ? (cessVal !== 0 ? -Math.abs(cessVal) : 0) : Math.abs(cessVal);
const signedTotalTax = isCreditNote ? (totalTaxVal !== 0 ? -Math.abs(totalTaxVal) : 0) : Math.abs(totalTaxVal);
const signedTotalAmount = isCreditNote ? (totalAmountVal !== 0 ? -Math.abs(totalAmountVal) : 0) : Math.abs(totalAmountVal);
```

- **Zero-Preservation**: `formatAmount()` explicitly catches `-0`, `0`, or values `< 0.0001` and returns `'0.00'` rather than `'-0.00'`.
- **Total Tax Paise Accumulation**: `totalTaxPaise += toPaise(signedTotalTax)` correctly subtracts credit note taxes from the aggregate summary total tax.

### 2.4 Human Decision Gate
The generator enforces an accountant gate:
- Records with unacted decisions (`'none'` or null) are excluded from export.
- Only explicit accountant decisions (`'accepted'`, `'rejected'`, `'pending'`) are included.
- If zero approved decisions exist in the input dataset, `generateImsActionSheet()` throws:
  `Error('No approved decisions found for export')`.

---

## 3. Recon Summary HTML Audit

### 3.1 Self-Contained Architecture & `@media print` Layout
`src/lib/exports/recon-summary.ts` generates a self-contained, printable HTML report designed for Chartered Accountants' audit documentation:
- **Zero External Assets**: Contains zero `<link>` to CDNs, zero remote web fonts, and zero external scripts. It functions reliably in air-gapped, offline compliance setups.
- **XSS Sanitization**: All variable inputs (`firmName`, `clientName`, `clientGstin`, notes, invoice numbers) pass through `escapeHtml()` replacing `&`, `<`, `>`, `"`, and `'`.
- **Print Optimization (`@media print`)**:
  - `@page { size: A4 portrait; margin: 12mm 15mm 15mm 15mm; }`
  - `.no-print`: Hides the browser print toolbar (`Print / Save as PDF` button).
  - `.page-break-avoid`: Applies `page-break-inside: avoid; break-inside: avoid;` to KPI cards, summary grids, statutory note blocks, and the sign-off seal.
  - Table pagination: `thead { display: table-header-group; }` and `tfoot { display: table-footer-group; }` ensure column headers repeat across multi-page printed reports.
  - Color fidelity: `-webkit-print-color-adjust: exact; print-color-adjust: exact;` preserves background fills on badges and risk cards.

### 3.2 Executive Summary Totals & Rupee Formatting
Financial amounts are rendered with paise precision and Indian numbering via `formatINR`:
- **Inward Invoices Reconciled**: Total count and aggregate assessable value.
- **Matched in Books & 2B**: Total count and matched rupee amount (`text-success`).
- **Total ITC at Risk**: Highlighted in high-visibility card (`highlight-risk`, `text-risk`) showing the exact exposure requiring resolution prior to GSTR-3B filing.
- **Missing in Books (In GSTR-2B)**: Count and pending value under Section 16(2)(b).
- **Missing in 2B (Supplier Unfiled)**: Count and value unfiled under Section 16(2)(aa).
- **Component Tax Breakdown Grid**: Independent 5-column breakdown displaying IGST, CGST, SGST, Cess, and Total Tax.

### 3.3 Statutory IMS Breakdown Table
The report renders a three-tier decision breakdown:
1. **Accepted**: Inward supplies matching GSTR-2B; satisfies Section 16(2) conditions; marked as claimed.
2. **Pending**: Credit deferred pending physical receipt of goods (Section 16(2)(b)) or vendor clarification; explicitly flags reasons.
3. **Rejected**: Ineligible or duplicate invoices; tax credit impact displayed as `₹0.00 (Ineligible / Reversed)` to prevent wrongful claims.

### 3.4 Mandatory Statutory Sign-Off & Footer
- **Sign-off Block**: Displays Approver Name, Approver ID, Designation, ISO 8601 Approval Timestamp, and physical signature space.
- **Cryptographic Seal**: Displays 64-character SHA-256 payload hash computed recursively over sorted keys (`canonicalizePayload`).
- **Mandatory Footer**: Centered at bottom of document:
  ```html
  <footer class="recon-footer">Prepared by software. Verified and filed by a person.</footer>
  ```

---

## 4. Statutory Invariants Audit

### 4.1 Section 50 Interest Invariant
**Statutory Requirement**: Because Section 50(3) has a complex legislative history (Finance Act 2022 retrospective amendment w.e.f. 01-Jul-2017 substituting 24% with 18% for ITC wrongfully availed AND utilized, coupled with conflicting automated portal demand notices), software must never declare fixed interest rates (such as "18% interest" or "24% interest") in compliance reports.

**Audit Findings**:
- **Source Code Verification**: Scanned all files in `src/lib/exports/` and `src/lib/sales/`. Zero instances of fixed interest percentages exist in generated export strings.
- **Active Sanitizer**: In `src/lib/exports/ims-sheet.ts`, `sanitizeStatutoryText()` applies regex filters:
  ```typescript
  // Prohibit fixed interest rates (18%, 24%)
  sanitized = sanitized.replace(/Section\s+50\s*\(\s*(?:18%|24%)(?:\s+interest)?\s*\)/gi, 'Section 50; Interest under Section 50');
  sanitized = sanitized.replace(/interest\s+(?:at|of|rate\s+of)?\s*(?:18%|24%)(?:\s*(?:per\s+annum|p\.a\.|under\s+GST|pa))?/gi, 'Interest under Section 50');
  sanitized = sanitized.replace(/(?:18%|24%)(?:\s*(?:per\s+annum|p\.a\.|pa))?\s+interest(?:\s+under\s+GST|\s+per\s+annum|\s+under\s+Section\s+50)?/gi, 'Interest under Section 50');
  sanitized = sanitized.replace(/(?:18%|24%)\s+interest/gi, 'Interest under Section 50');
  ```
- **Recon Summary Text**: In `recon-summary.ts`, statutory note item 6 states:
  > *"Section 50 CGST Act, 2017 (Statutory Interest): Interest under Section 50 is applicable on delayed discharge of tax liabilities or wrongful availment and utilization of Input Tax Credit."*
  Line 1060 describes rejected invoices: *"Ineligible credit or duplicate record rejected to prevent wrongful claim under Section 16(2) and Interest under Section 50."*
- **Verdict**: **100% COMPLIANT**.

### 4.2 IMS Cutoff Invariant
**Statutory Requirement**: Taxpayers must never be told that IMS is mandatory or will become mandatory on a future calendar date (e.g. *"IMS is mandatory since April 2026"*). The legal invariant governing unacted invoices is strictly:
> *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."*

**Audit Findings**:
- **Source Code Verification**: Scanned all files in `src/lib/exports/` and `src/lib/sales/`. Zero occurrences of `"IMS is mandatory since April 2026"` exist in runtime strings.
- **Active Sanitizer**: `sanitizeStatutoryText()` in `ims-sheet.ts` enforces:
  ```typescript
  sanitized = sanitized.replace(
    /IMS is mandatory since April 2026/gi,
    'Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.'
  );
  ```
- **Default Rationale**: Line 252 of `ims-sheet.ts`:
  > *"Confirm receipt of goods or services under Section 16(2)(b) before accepting (invoices with no action are treated as accepted when GSTR-2B is generated on the 14th)."*
- **Recon Summary Text**: Line 1076 of `recon-summary.ts`:
  > *"Invoice Management System (IMS) Cutoff: Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."*
- **Verdict**: **100% COMPLIANT**.

---

## 5. Sales Intake Engine Audit (`src/lib/sales/import-csv.ts`)

### 5.1 RFC 4180 Parser State Machine
`src/lib/sales/import-csv.ts` implements a full RFC 4180 parser (`parseCsvText`):
- Tracks quote state (`insideQuotes`) across character iterations.
- Handles escaped double quotes (`""` -> `"`).
- Supports multiline fields containing embedded CRLF or LF characters without premature row termination.
- Normalizes carriage returns (`\r\n`, `\r`, `\n`).

### 5.2 Header Normalization & ERP Column Auto-Detection
Small businesses export sales registers from disparate billing applications (Tally, Busy, Marg, Vyapar, QuickBooks, Excel). The engine implements an alias lookup dictionary (`FIELD_ALIASES`):
- Strips non-alphanumeric characters and normalizes to lowercase (`invoice_number` -> `invoicenumber`).
- Maps 11 canonical fields: `invoice_no`, `invoice_date`, `buyer_gstin`, `buyer_name`, `place_of_supply`, `taxable_value`, `tax_rate`, `hsn`, `qty`, `unit`, `doc_type`.
- Supports bidirectional user mapping reconciliation (`resolveColumnMapping`), enabling manual overrides while preserving auto-detected columns.

### 5.3 Luhn Modulo-36 GSTIN Checksum Verification
Every buyer GSTIN undergoes a 3-tier validation in `src/lib/gst/gstin.ts`:
1. Length and format regex: `^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$`.
2. State code verification: Positions 1–2 must match a recognized code in `STATE_CODES` (`01`–`38`, `97`, `99`).
3. **Luhn Modulo-36 Checksum**: The 15th character is computed against the first 14 characters:
   $$\text{sum} = \sum_{i=0}^{13} \left( \left\lfloor \frac{v_i \times w_i}{36} \right\rfloor + (v_i \times w_i \pmod{36}) \right), \quad w_i = \begin{cases} 1 & \text{if } i \text{ is even} \\ 2 & \text{if } i \text{ is odd} \end{cases}$$
   $$\text{Check Digit} = (36 - (\text{sum} \pmod{36})) \pmod{36}$$
- If a buyer GSTIN fails the checksum, the row is quarantined with an explicit error:
  `Row X: Invalid GSTIN '...': checksum mismatch`.

### 5.4 Place of Supply Normalization & Tax Split Engine
- **Place of Supply Normalization**: `normalizePlaceOfSupply()` handles numeric state codes (`"27"`), single digits (`"7"` -> `"07"`), prefixed strings (`"27 - Maharashtra"`), and state names (`"Maharashtra"`, `"Delhi"`, `"New Delhi"`, `"Jammu & Kashmir"`).
- **Statutory Tax Allocation**:
  - Intra-State (`pos === clientHomeState`): CGST = taxable $\times$ (rate / 200), SGST = taxable $\times$ (rate / 200), IGST = 0.
  - Inter-State (`pos !== clientHomeState`): IGST = taxable $\times$ (rate / 100), CGST = 0, SGST = 0.
  - Calculations execute in integer paise via `multiplyRate()` and `addPaise()` to eliminate floating-point drift.
- **Credit Note Detection**: Detects credit notes via negative taxable values or `doc_type` aliases (`credit_note`, `cn`, `cr`, `c`). Tallies them in separate summary counters.

---

## 6. Comprehensive Format Assumptions List

The following matrix documents EVERY explicit and implicit assumption across the JSON, CSV, and HTML engines:

| Category | File | Specific Assumption | Operational / Statutory Justification | Potential Failure Mode / Boundary Condition |
|---|---|---|---|---|
| **JSON** | `gstr1-json.ts` | **Table Scope**: Export covers only Table 4 (`b2b`) and Table 9B (`cdnr`). | Core MVP scope for registered B2B supplies. Table 7 (B2C) and Table 12 (HSN) are out of scope. | User must enter B2C, HSN, and Document summaries manually in the offline utility before upload. |
| **JSON** | `gstr1-json.ts` | **Date Format**: Strictly `DD-MM-YYYY` across `idt`, `nt_dt`, `ont_dt`. | GSTN GSTR-1 Offline Utility requires `DD-MM-YYYY`. Rejects ISO 8601 strings. | ISO strings passed directly without `formatGstnDate` trigger offline utility schema error `RET13511`. |
| **JSON** | `gstr1-json.ts` | **Place of Supply**: Padded to 2 digits (`01`–`38`, `97`, `99`). | GSTN offline utility requires 2-character state code. | Single-digit numeric inputs (e.g. `7`) fail schema validation if not zero-padded (`"07"`). |
| **JSON** | `gstr1-json.ts` | **Counterparty Grouping**: All invoices for the same buyer GSTIN aggregated under one `ctin`. | Official GSTN schema nests `inv` arrays inside `b2b[].ctin` objects. | Multiple root entries with duplicate `ctin` cause offline utility to overwrite or reject entries. |
| **JSON** | `gstr1-json.ts` | **Delinked Notes**: `ont_num` and `ont_dt` are optional in `cdnr`. | Circular No. 137/07/2020 delinked credit notes from original tax invoices. | Empty string `ont_num: ""` can fail older offline tools; implementation safely omits the key. |
| **JSON** | `gstr1-json.ts` | **Turnover Null Safety**: `cur_gt` and `gt` default to `0.00` if omitted. | GSTN schema expects non-negative numeric turnover figures; rejects null. | Omitting `cur_gt` or passing `null` causes schema rejection. |
| **JSON** | `gstr1-json.ts` | **Root Metadata**: Emits `label`, `disclaimer`, `liability_note`, `hash` at root. | Ensures non-repudiation and enforces legal guardrails in JSON file. | Lenient offline tools ignore extra root keys; strict JSON schema validators without `additionalProperties: true` flag warnings. |
| **CSV** | `ims-sheet.ts` | **Human Gate**: Requires $\ge 1$ explicit accountant decision (`ACCEPT`, `REJECT`, `PENDING`). | Protects against accidental export of unacted records; enforces CA review. | Throws `Error('No approved decisions found for export')` if all rows are `'none'`. |
| **CSV** | `ims-sheet.ts` | **Credit Note Negative Amounts**: All numeric columns for credit notes format as `-XX.XX`. | Credit notes reduce ITC and tax liability under CGST Section 34. | Some downstream tools expect absolute values with a document type flag; IMS sheet provides signed values. |
| **CSV** | `ims-sheet.ts` | **Date Format**: Formats as `YYYY-MM-DD` (ISO-8601). | Standard SQL date representation for database and ERP bulk ingest. | Indian Excel default locale (`en-IN`) may treat `YYYY-MM-DD` as text rather than native dates. |
| **CSV** | `ims-sheet.ts` | **Zero Suppression**: Near-zero or negative zero amounts formatted strictly as `'0.00'`. | Eliminates confusing `'-0.00'` strings in financial output. | Ensures exact string parity across unit tests and CSV parsers. |
| **CSV** | `ims-sheet.ts` | **Line Endings**: Strictly CRLF (`\r\n`). | RFC 4180 Section 2.1 compliance and Windows Excel compatibility. | Unix-centric tools expecting LF (`\n`) must handle CRLF transparently. |
| **HTML** | `recon-summary.ts` | **Air-Gapped Standalone**: Zero external stylesheets, fonts, or scripts. | Must render identically offline in restricted CA firm environments. | Font rendering relies on system font stacks (`-apple-system`, `Segoe UI`, `Roboto`). |
| **HTML** | `recon-summary.ts` | **Indian Numbering**: Amounts formatted as `₹XX,XXX.XX` via `formatINR`. | Standard accounting presentation for Indian tax practitioners. | Automated text scrapers must strip the `₹` symbol and commas before numeric parsing. |
| **HTML** | `recon-summary.ts` | **Canonical Hash**: Computed over recursively sorted keys using SHA-256. | Bit-for-bit deterministic hash for audit logging and non-repudiation. | Modifying whitespace or key ordering during transit alters the digest. |
| **Intake** | `import-csv.ts` | **Line Numbering**: Row index is 1-based data row offset by header (`rowIndex + 2`). | Aligns error messages with physical spreadsheet row numbers. | User looking at raw 0-based array index will observe an offset of 2. |
| **Intake** | `import-csv.ts` | **B2C Supply Handling**: Missing buyer GSTIN classified as B2C supply. | Small retail cash sales do not have buyer GSTIN. | Unregistered buyer cannot claim ITC; invoice excluded from B2B return. |
| **Intake** | `import-csv.ts` | **Tolerance Buffer**: Gross amount matches sum within $\pm ₹1.00$. | Section 170 CGST Act permits rounding to nearest rupee. | Differences $> ₹1.00$ are flagged as mathematical discrepancies. |

---

## 7. Nuances: Official GST Offline Utilities vs Standard Parsers

Tax software developers frequently encounter discrepancies between official GSTN utilities and generic JSON/CSV parsers. The following nuances must be understood by empanelled Chartered Accountants:

### 7.1 Byte Order Mark (BOM) & Encoding
- **Official GST Offline Tool**: Built on an Electron/Java desktop wrapper. When importing JSON files, it expects **UTF-8 without BOM**. If a file contains a UTF-8 BOM (`\uFEFF` as the first 3 bytes), the offline tool may crash with an *Invalid JSON* error dialog.
- **Microsoft Excel CSV Import**: In contrast, when opening CSV files directly in Windows Excel, Excel defaults to the local ANSI codepage (e.g. Windows-1252) unless a UTF-8 BOM is present. Without a BOM, special characters (such as the Rupee symbol `₹`) display as garbled characters (mojibake: `â‚¹`).
- **GST Saathi Handling**:
  - `gstr1-json.ts` exports raw UTF-8 without BOM, ensuring seamless loading in the official offline tool.
  - `ims-sheet.ts` adheres to RFC 4180 ASCII/UTF-8 and leaves numeric cells unadorned (avoiding currency symbols in CSV cells).

### 7.2 Strict vs Lenient JSON Schema Validation
- **Official Offline Tool**: The offline utility's internal JSON parser is section-focused. When the user imports Section 4A (B2B), the tool inspects `b2b` and extracts `ctin` and `inv`. It ignores unrecognized root properties like `label`, `disclaimer`, `liability_note`, and `hash`.
- **Third-Party / Direct API Gateways**: If the JSON payload is submitted directly to certain strict GSP/ASP validation endpoints that enforce `"additionalProperties": false`, the root metadata keys will trigger validation warnings. The preview keys are intentionally included in GST Saathi to enforce legal non-delegable preview disclaimers.

### 7.3 Quoted vs Unquoted Numeric Fields in CSV
- **Standard RFC 4180**: Treats quoting as optional for numeric fields; quotes are only mandatory if delimiters or line breaks are present.
- **GST Portal CSV Uploads**: Some GST portal upload utilities (e.g. GSTR-2B or IMS portal offline utilities) use rigid regex column splitters. If numeric amounts are enclosed in quotes (e.g. `"50000.00"`), the portal parser may interpret the field as a string and reject it with a type mismatch error.
- **GST Saathi Handling**: `ims-sheet.ts` leaves numeric amounts unquoted (`formatAmount()`), quoting text fields only when required.

### 7.4 Omitted Keys vs Null vs Empty Strings
- In official GSTN JSON schemas:
  - Numeric fields must never be `null`. They must be valid numbers (e.g. `0.00` or `0`).
  - Optional string fields (such as `ont_num` and `ont_dt` for credit notes): The official schema prefers **omitting the key entirely** rather than transmitting `"ont_num": null` or `"ont_num": ""`.
  - In `gstr1-json.ts`, `ont_num` and `ont_dt` are appended only when non-empty (`if (note.ont_num) { noteObj.ont_num = note.ont_num.trim(); }`).

### 7.5 Mandatory Portal Sections Beyond Table 4 & 9B
- While GST Saathi deterministically generates Table 4 (B2B) and Table 9B (CDNR), the live GST portal requires two additional mandatory sections before allowing final return submission:
  1. **Table 12 (HSN Summary of Outward Supplies)**: Mandatory for all taxpayers with AATO > ₹5 Cr (6-digit HSN) and AATO $\le$ ₹5 Cr (4-digit HSN for B2B).
  2. **Table 13 (Documents Issued during the Tax Period)**: Mandatory summary of serial number ranges for invoices, credit notes, and debit notes issued.
- **Operational Instruction**: Tax practitioners must enter or import Table 12 and Table 13 directly in the offline tool or portal prior to final generation of the summary.

---

## 8. Summary Audit Checklist for Empanelled CAs

| # | Compliance Checkpoint | Statutory / Architectural Mandate | Code Location | Status |
|:---:|---|---|---|:---:|
| 1 | **GSTR-1 B2B Grouping** | Counterparty grouping by `ctin` with nested `inv` array | `gstr1-json.ts:625–733` | **PASS** |
| 2 | **GSTR-1 CDNR Grouping** | Counterparty grouping by `ctin` with nested `nt` array | `gstr1-json.ts:735–866` | **PASS** |
| 3 | **GSTR-1 Date Strictness** | All dates strictly formatted as `DD-MM-YYYY` | `gstr1-json.ts:98–146` | **PASS** |
| 4 | **Dynamic Rate Lookups** | Zero hardcoded tax rates; dynamic verification via rules | `gstr1-json.ts:32–58` | **PASS** |
| 5 | **GSTR-1 Preview Label** | `"label": "Preview: test in the official offline tool before use"` | `gstr1-json.ts:300, 887` | **PASS** |
| 6 | **Outward Liability Note** | `"No editable outward liability. Corrections go through a GSTR-1A note."` | `gstr1-json.ts:303, 889` | **PASS** |
| 7 | **IMS CSV RFC 4180** | CRLF line endings, double-quote escaping, RFC 4180 layout | `ims-sheet.ts:98–111, 412` | **PASS** |
| 8 | **IMS 15 Columns** | Exactly 15 statutory headers with separate Tax and Amount | `ims-sheet.ts:23–39` | **PASS** |
| 9 | **Credit Note Negative Sign** | Signed negative amounts across taxable value, taxes, and totals | `ims-sheet.ts:371–384` | **PASS** |
| 10 | **IMS Decision Gate** | Zero unacted rows; throws if 0 approved decisions exist | `ims-sheet.ts:311–323` | **PASS** |
| 11 | **Recon Print Layout** | Clean `@media print` CSS, A4 portrait, no-print toolbar | `recon-summary.ts:785–897` | **PASS** |
| 12 | **Rupees at Risk Metric** | Explicit headline ITC at Risk with Indian numbering | `recon-summary.ts:283, 974` | **PASS** |
| 13 | **Recon Statutory Footer** | `"Prepared by software. Verified and filed by a person."` | `recon-summary.ts:1158` | **PASS** |
| 14 | **Section 50 Invariant** | Strictly "Interest under Section 50" (zero fixed % claims) | `ims-sheet.ts:129–153`, `recon-summary.ts:1100` | **PASS** |
| 15 | **IMS Cutoff Invariant** | Strictly "Invoices with no action are treated as accepted..." | `ims-sheet.ts:123–128`, `recon-summary.ts:1076` | **PASS** |
| 16 | **Sales CSV Intake** | RFC 4180 parsing, column auto-detection, Luhn Mod-36 GSTIN | `import-csv.ts:323–554, 716` | **PASS** |
| 17 | **Intra/Inter Tax Split** | Integer paise arithmetic; comparison of client state vs POS | `import-csv.ts:801–832` | **PASS** |
| 18 | **Row Quarantining** | Non-destructive parsing with line-number error tracking | `import-csv.ts:667–886` | **PASS** |

---

## 9. Conclusion & Sign-Off Readiness

The statutory export generators and sales intake pipeline in `src/lib/exports/` and `src/lib/sales/` satisfy the statutory, mathematical, and schema constraints of the Goods and Services Tax Network (GSTN). The codebase enforces the fundamental premise that **filing returns remains 100% human on `gst.gov.in`**, providing practicing Chartered Accountants and tax advocates with portal-ready, cryptographically verifiable drafts.

**Review Completed By:** Antigravity Audit Agent  
**Documentation Updated:** `docs/qa/exports-format.md`
