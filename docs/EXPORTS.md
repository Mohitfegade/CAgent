# Statutory Exports & Sales Intake Architecture

This document defines the complete technical, statutory, and operational architecture for the **Statutory Exports & Sales Intake Engine** of **GST Saathi**. It specifies the file formats, validation pipelines, cryptographic sign-off workflows, and regulatory guardrails governing outward sales data ingestion and portal-ready return generation.

---

## 1. Executive Summary & Core Principles

GST Saathi operates on an **accountant-first, air-gapped compliance model**. The software automates complex multi-pass reconciliation, quantifies Input Tax Credit (ITC) at risk, and generates portal-compliant draft files, while keeping the statutory filing action strictly in human hands on the official Goods and Services Tax Network (GSTN) portal (`gst.gov.in`).

```mermaid
flowchart LR
    A["Sales Register (CSV Intake)"] --> B["Intake & Tax Split Engine"]
    B --> C["Approved Sales Invoices"]
    D["Purchase Register & GSTR-2B"] --> E["Reconciliation Engine"]
    E --> F["Human Decision Gate (CA)"]
    C & F --> G["Cryptographic Sign-Off<br/>(SHA-256 Hash + Audit Log)"]
    G --> H["1. IMS Action Sheet (CSV)"]
    G --> I["2. Recon Summary (HTML)"]
    G --> J["3. Draft GSTR-1 (JSON)"]
    H & I & J --> K["Manual Action / Upload on gst.gov.in"]
```

### 1.1 Core Principles

1. **Accountant-First & Portal-Ready**:
   - All export artifacts are structured specifically for manual upload into the official GSTN offline utility or direct reference by practicing Chartered Accountants and Tax Practitioners.
   - Schema structures strictly conform to official GSTN JSON and CSV specifications.

2. **Strict Human Approval Gate**:
   - Return exports and statutory action files are **cryptographically locked** until all inward reconciliation exceptions have explicit human decisions (or confirmed default actions).
   - Every exported artifact captures:
     - Canonical payload hash computed via **SHA-256** (`payload_hash`).
     - Reviewer identity (`approved_by`, referencing `auth.users(id)`).
     - Statutory sign-off timestamp (`approved_at`, ISO 8601 UTC).

3. **No Auto-Filing & No Portal Credentials**:
   - Zero automated filing scripts, zero headless browser scraping, and zero GST Suvidha Provider (GSP) write credentials.
   - Statutory filing constitutes a legal declaration under digital signature (DSC) or Electronic Verification Code (EVC) governed by Sections 122 and 132 of the CGST Act. In GST Saathi:
     > *"Filing stays human on gst.gov.in."*

4. **GSTR-1 Scope Boundaries**:
   - Scope is strictly bounded to **Table 4 (B2B Supplies: `b2b`)** and **Table 9B (Credit/Debit Notes: `cdnr`)**.
   - Dates are formatted strictly as **`DD-MM-YYYY`** per GSTN offline utility requirements.
   - Every generated GSTR-1 JSON artifact carries the mandatory statutory notice:
     > *"Preview: test in the official offline tool before use."*

5. **No Editable Outward Liability**:
   - Once outward sales entries are finalized and signed off for a tax period, application users cannot arbitrarily mutate outward liability figures in the draft return.
   - Any post-finalization amendments, credit notes, or corrections must proceed through the statutory mechanism of **Form GSTR-1A** (under Notification No. 12/2024-Central Tax) or subsequent period amendments.

6. **Data-Driven Tax Rates**:
   - Zero hardcoded tax percentages in business logic.
   - All tax rates applied during sales intake and return compilation are verified against the data-driven rules tables (`public.rule_params`, `public.gst_rate_rules`, and `rules/plausible_rates.json`).

---

## 2. Inward vs Outward Multi-Tenant Flow

The engine separates inward purchase reconciliation from outward sales reporting while unifying them at the client return period level:

| Stream | Ingestion Mechanism | Processing Engine | Human Gate | Primary Export |
|---|---|---|---|---|
| **Inward (Purchases)** | OCR extraction of bills / GSTR-2B JSON & CSV | Multi-pass reconciliation (`matcher.ts`, `classifier.ts`) | Accept / Reject / Pending decisions per invoice | 1. IMS Action Sheet (`.csv`)<br>2. Reconciliation Summary (`.html`) |
| **Outward (Sales)** | Sales Register CSV import / manual daily totals | Sales intake pipeline, Luhn mod-36 GSTIN verifier, POS tax splitter | CA review & outward sign-off | 3. Draft GSTR-1 (`.json`) |

Both streams link to `public.return_periods` (`return_type`, `fp` in `MMYYYY` format) and are protected by PostgreSQL Row-Level Security (RLS) enforcing `firm_id` isolation.

---

## 3. Export Formats Specification

GST Saathi provides three canonical export formats. Each format addresses a distinct statutory and operational requirement.

```
┌────────────────────────────────────────────────────────────────────────┐
│                        GST Saathi Export Suite                         │
├───────────────────┬────────────────────────────┬───────────────────────┤
│ 1. IMS Action     │ 2. Reconciliation Summary  │ 3. Draft GSTR-1       │
│    Sheet (.csv)   │    Report (.html)          │    Payload (.json)    │
├───────────────────┼────────────────────────────┼───────────────────────┤
│ RFC 4180 CSV      │ Self-contained print HTML  │ GSTN Offline Tool     │
│ Inward Decisions  │ Audit report & ITC at risk │ Table 4 (B2B) & 9B    │
│ Accept / Reject / │ Rupee accountability       │ Counterparty grouping │
│ Pending + Section │ "@media print" CSS         │ DD-MM-YYYY dates      │
└───────────────────┴────────────────────────────┴───────────────────────┘
```

---

### 3.1 Export Format 1: IMS Action Sheet (CSV)

#### Statutory Grounding
Under CGST Rule 60(7) and GSTN Invoice Management System (IMS) advisories, recipient taxpayers must review supplier-reported invoices and take one of three actions: **Accept**, **Reject**, or **Pending**. The statutory invariant governing unacted invoices is:
> *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."*

The IMS Action Sheet exports the practitioner's verified decisions with exact statutory citations, enabling CA staff to execute bulk updates on the GST portal or verify against portal action tables.

#### CSV Formatting Standards
- Strict compliance with **RFC 4180**:
  - Fields containing commas, line breaks, or double quotes are enclosed in double quotes.
  - Double quotes within fields are escaped as `""`.
  - CRLF (`\r\n`) line endings.
- **CSV Injection Sanitization**: Any field starting with formula execution characters (`=`, `+`, `-`, `@`) is prefixed with an apostrophe (`'`) to neutralize spreadsheet formula injection vulnerabilities in Microsoft Excel.

#### Column Layout

| # | Column Name | Format / Constraint | Description / Statutory Citation |
|---|---|---|---|
| 1 | `Supplier GSTIN` | 15-character uppercase string | Validated supplier identifier. |
| 2 | `Supplier Trade Name` | Escaped text string | Registered trade or legal name from master. |
| 3 | `Invoice Number` | Alphanumeric string | Supplier invoice or document number. |
| 4 | `Invoice Date` | `DD-MM-YYYY` | Document issue date. |
| 5 | `Invoice Type` | `B2B`, `B2BA`, `CDNR`, `CDNRA` | Document type classification. |
| 6 | `Taxable Value` | `numeric(14,2)` | Assessable value in rupees. |
| 7 | `Integrated Tax (IGST)` | `numeric(14,2)` | IGST amount in rupees. |
| 8 | `Central Tax (CGST)` | `numeric(14,2)` | CGST amount in rupees. |
| 9 | `State/UT Tax (SGST)` | `numeric(14,2)` | SGST or UTGST amount in rupees. |
| 10 | `Cess Amount` | `numeric(14,2)` | Compensation cess amount. |
| 11 | `Total Invoice Value` | `numeric(14,2)` | Gross document value. |
| 12 | `IMS Action` | `Accept` \| `Reject` \| `Pending` | Verified human decision. |
| 13 | `Statutory Citation` | Text citation | Legal basis (e.g., `Section 16(2)(aa) CGST Act`, `Section 16(2)(b)`, `Rule 36(4)`, `Rule 37A`). |
| 14 | `Justification / Notes` | Text string | Deterministic rationale or practitioner audit note. |

#### Sample RFC 4180 CSV Record
```csv
Supplier GSTIN,Supplier Trade Name,Invoice Number,Invoice Date,Invoice Type,Taxable Value,Integrated Tax (IGST),Central Tax (CGST),State/UT Tax (SGST),Cess Amount,Total Invoice Value,IMS Action,Statutory Citation,Justification / Notes
"27AAPFU0939F1ZV","Shree Ganesh Logistics","INV-2026-0891","04-10-2026","B2B",50000.00,0.00,4500.00,4500.00,0.00,59000.00,"Accept","Section 16(2)(aa) CGST Act, 2017","Invoice details match GSTR-2B inward record within statutory tolerances."
"27AABCV1234F1Z8","Apollo Trading Corp","AP-9021","08-10-2026","B2B",12000.00,0.00,1080.00,1080.00,0.00,14160.00,"Pending","Section 16(2)(b) CGST Act, 2017 & IMS Guidelines","Invoice reported on IMS but goods in transit. Confirm receipt under Section 16(2)(b) before accepting."
"24AAACG5678H1Z2","Western Paper Mills","CN-0044","12-10-2026","CDNR",8000.00,1440.00,0.00,0.00,0.00,9440.00,"Pending","GSTN IMS Advisory & CGST Rule 60(7)","Credit note pending verification of goods returned. Capped at 1 tax period under IMS rules."
```

---

### 3.2 Export Format 2: Reconciliation Summary (HTML)

#### Statutory & Operational Purpose
The Reconciliation Summary is a **self-contained, printable HTML document** designed to serve as an immutable compliance artifact for the CA firm's audit files and client sign-off pack. It provides:
1. Executive totals of inward books vs. GSTR-2B.
2. Exact rupee-denominated **ITC at Risk** (`₹XX,XXX.XX`).
3. Supplier-wise discrepancy register.
4. Pending IMS deadlines warning strip.
5. Mandatory practitioner sign-off block.

#### Technical Architecture & Print CSS
- **100% Self-Contained**: Zero external CSS, script, or web font dependencies (`cdn.jsdelivr.net`, `fonts.googleapis.com` are strictly forbidden). Renders identically offline.
- **CSS Tokens & Design System**: Strictly consumes GST Saathi's light theme tokens (`surface`, `ink`, `muted`, `line`, `accent`). Zero dark mode; zero hardcoded RGB/hex color literals.
- **`@media print` Optimization**:
  - `@page { size: A4 portrait; margin: 12mm 15mm; }`
  - Explicit page break controls: `page-break-inside: avoid;` on table rows, cards, and summary containers.
  - High-contrast monochromatic fallbacks for print legibility.

#### Mandatory Content Sections

1. **Header & Metadata**:
   - Firm Name, CA Registration / FRN.
   - Client Trade Name, Client GSTIN, Return Period (`MMYYYY`).
   - Report Generation Date, Unique Audit Run ID.
   - Pinned Rule Snapshot Checksum (`rule_snapshots.checksum`).

2. **Executive Financial Summary Table**:
   | Metric | Purchase Register (Books) | GSTR-2B Portal Record | Difference (Variance) |
   |---|---|---|---|
   | Total Inward Invoices | Count | Count | $\Delta$ Count |
   | Total Taxable Value | ₹ Amount | ₹ Amount | ₹ Delta |
   | Integrated Tax (IGST) | ₹ Amount | ₹ Amount | ₹ Delta |
   | Central Tax (CGST) | ₹ Amount | ₹ Amount | ₹ Delta |
   | State/UT Tax (SGST) | ₹ Amount | ₹ Amount | ₹ Delta |
   | Total Input Tax Credit | ₹ Amount | ₹ Amount | ₹ Delta |

3. **Statutory Classification Counts**:
   - Matched (Exact Pass 1): Count & ₹ Value.
   - Matched within Tolerance (Pass 2): Count & ₹ Value.
   - Period Shift (Pass 3): Count & ₹ Value.
   - Amount Mismatch (Exceeds Tolerance): Count & ₹ Value.
   - Missing in GSTR-2B (Supplier Unfiled): Count & ₹ Value.
   - Missing in Books (Goods in Transit / Unrecorded): Count & ₹ Value.

4. **ITC at Risk Ledger**:
   - Headline figure: `Total ITC at Risk: ₹XX,XXX.XX`.
   - Formula:
     $$\text{ITC at Risk} = \text{Tax on Approved Invoices Missing in 2B} + \max(0, \text{Books Tax} - \text{2B Tax})_{\text{Mismatches}}$$
   - Ranked supplier table showing Top 10 vendors by rupee risk exposure with GSTIN, invoice counts, and action status.

5. **Statutory Wording Invariants**:
   - Section 50 interest notice: *"Interest under Section 50"* (zero hardcoded percentages).
   - IMS cutoff notice: *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."*

6. **Mandatory Sign-off Footer**:
   - High-visibility centered notice:
     > *"Prepared by software. Verified and filed by a person."*
   - Dual signature blocks:
     - Prepared By (Staff Name, Timestamp, User ID).
     - Verified & Approved By (Chartered Accountant Name, ICAI Membership No., Signature Date, SHA-256 Digest).

---

### 3.3 Export Format 3: Draft GSTR-1 (JSON)

#### Official GSTN Schema Hierarchy
The GSTR-1 export conforms strictly to the schema required by the **GSTN GSTR-1 Offline Tool (v1.4 / v1.5)**. It covers outward supplies across two primary tables:

1. **Table 4: B2B Invoices (`b2b`)**:
   - Taxable outward supplies made to registered persons (regular B2B, reverse charge supplies).
   - Grouped hierarchically by Counterparty GSTIN (`ctin`), then by invoice array (`inv`), and item details (`itms`).

2. **Table 9B: Credit / Debit Notes Registered (`cdnr`)**:
   - Credit notes and debit notes issued to registered buyers during the tax period.
   - Grouped hierarchically by Counterparty GSTIN (`ctin`), then by note array (`nt`), and item details (`itms`).

```mermaid
graph TD
    Root["GSTR-1 JSON Root"] --> Meta["Root Metadata<br/>gstin, fp, version, cur_gt, gt"]
    Root --> B2B["b2b: Table 4 (B2B Supplies)"]
    Root --> CDNR["cdnr: Table 9B (Credit/Debit Notes)"]

    B2B --> CTIN1["ctin: Buyer GSTIN"]
    CTIN1 --> INV["inv: Invoices Array"]
    INV --> INVMeta["inum, idt (DD-MM-YYYY), val, pos, rchrg, inv_typ"]
    INV --> ITMS1["itms: Tax Breakdown Array"]
    ITMS1 --> ITMDet1["num, itm_det (txval, rt, iamt, camt, samt, csamt)"]

    CDNR --> CTIN2["ctin: Buyer GSTIN"]
    CDNR --> NT["nt: Notes Array"]
    NT --> NTMeta["nt_num, nt_dt, ntty (C/D), inum, idt, val, pos, rchrg"]
    NT --> ITMS2["itms: Tax Breakdown Array"]
    ITMS2 --> ITMDet2["num, itm_det (txval, rt, iamt, camt, samt, csamt)"]
```

#### GSTN Schema Key Mapping & Formatting Constraints

| JSON Path | Data Type | Constraint / Validation Rule | Statutory Meaning |
|---|---|---|---|
| `gstin` | string | 15 characters, matches client GSTIN | Supplier / Filer GSTIN |
| `fp` | string | 6 digits `MMYYYY` (e.g. `102026`) | Filing period |
| `version` | string | `GST1.4` or `GST1.5` | GSTN offline utility schema version |
| `hash` | string | SHA-256 hex string | Digest of invoice data payload |
| `cur_gt` | number | Non-negative, 2 decimal places | Current financial year gross turnover |
| `gt` | number | Non-negative, 2 decimal places | Preceding financial year gross turnover |
| **`b2b[].ctin`** | string | 15 characters, valid GSTIN format | Recipient / Buyer GSTIN |
| `b2b[].inv[].inum` | string | 1 to 16 characters, alphanumeric + `/` `-` | Invoice Number (Section 31) |
| `b2b[].inv[].idt` | string | **`DD-MM-YYYY`** (e.g. `05-10-2026`) | Invoice Date |
| `b2b[].inv[].val` | number | Sum of taxable + tax amounts, 2 dec | Total Invoice Value |
| `b2b[].inv[].pos` | string | 2 digits (`01` to `38`, `97`, `99`) | Place of Supply state code |
| `b2b[].inv[].rchrg` | string | `'Y'` or `'N'` (default `'N'`) | Reverse Charge applicable |
| `b2b[].inv[].inv_typ` | string | `'R'` (Regular), `'DE'` (Deemed Export), `'SEWP'`, `'SEWOP'` | Invoice Type |
| `b2b[].inv[].itms[].num` | integer | Incremental item counter (1, 2, 3...) | Item sequence number |
| `b2b[].inv[].itms[].itm_det.txval` | number | Taxable value, 2 decimal places | Assessable taxable value |
| `b2b[].inv[].itms[].itm_det.rt` | number | Slabs: `0`, `0.25`, `3`, `5`, `12`, `18`, `28` | Statutory GST rate percentage |
| `b2b[].inv[].itms[].itm_det.iamt` | number | IGST amount (if inter-state, else 0.00) | Integrated Tax |
| `b2b[].inv[].itms[].itm_det.camt` | number | CGST amount (if intra-state, else 0.00) | Central Tax |
| `b2b[].inv[].itms[].itm_det.samt` | number | SGST/UTGST amount (if intra-state, else 0.00) | State / UT Tax |
| `b2b[].inv[].itms[].itm_det.csamt` | number | Cess amount (default 0.00) | Compensation Cess |
| **`cdnr[].ctin`** | string | 15 characters, valid GSTIN format | Recipient / Buyer GSTIN |
| `cdnr[].nt[].nt_num` | string | 1 to 16 characters | Credit/Debit Note Number |
| `cdnr[].nt[].nt_dt` | string | **`DD-MM-YYYY`** | Note Date |
| `cdnr[].nt[].ntty` | string | `'C'` (Credit Note) or `'D'` (Debit Note) | Note Type (Section 34) |
| `cdnr[].nt[].inum` | string | 1 to 16 characters | Original Invoice Number |
| `cdnr[].nt[].idt` | string | **`DD-MM-YYYY`** | Original Invoice Date |
| `cdnr[].nt[].val` | number | Note total value, 2 decimal places | Note Value |
| `cdnr[].nt[].pos` | string | 2 digits | Place of Supply |
| `cdnr[].nt[].rchrg` | string | `'Y'` or `'N'` | Reverse charge flag |
| `cdnr[].nt[].itms` | array | Item breakdown array matching `b2b` format | Taxable value and tax amounts |

#### Sample Portal-Ready GSTR-1 JSON Payload
```json
{
  "gstin": "27AABCU9603R1ZM",
  "fp": "102026",
  "version": "GST1.4",
  "hash": "7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069",
  "cur_gt": 14500000.00,
  "gt": 12000000.00,
  "b2b": [
    {
      "ctin": "27AAPFU0939F1ZV",
      "inv": [
        {
          "inum": "INV/2026/0101",
          "idt": "12-10-2026",
          "val": 118000.00,
          "pos": "27",
          "rchrg": "N",
          "inv_typ": "R",
          "itms": [
            {
              "num": 1,
              "itm_det": {
                "txval": 100000.00,
                "rt": 18.0,
                "iamt": 0.00,
                "camt": 9000.00,
                "samt": 9000.00,
                "csamt": 0.00
              }
            }
          ]
        }
      ]
    },
    {
      "ctin": "24AAACG5678H1Z2",
      "inv": [
        {
          "inum": "EXP/2026/0045",
          "idt": "15-10-2026",
          "val": 56000.00,
          "pos": "24",
          "rchrg": "N",
          "inv_typ": "R",
          "itms": [
            {
              "num": 1,
              "itm_det": {
                "txval": 50000.00,
                "rt": 12.0,
                "iamt": 6000.00,
                "camt": 0.00,
                "samt": 0.00,
                "csamt": 0.00
              }
            }
          ]
        }
      ]
    }
  ],
  "cdnr": [
    {
      "ctin": "27AAPFU0939F1ZV",
      "nt": [
        {
          "nt_num": "CN/2026/001",
          "nt_dt": "22-10-2026",
          "ntty": "C",
          "inum": "INV/2026/0101",
          "idt": "12-10-2026",
          "val": 11800.00,
          "pos": "27",
          "rchrg": "N",
          "itms": [
            {
              "num": 1,
              "itm_det": {
                "txval": 10000.00,
                "rt": 18.0,
                "iamt": 0.00,
                "camt": 9000.00,
                "samt": 9000.00,
                "csamt": 0.00
              }
            }
          ]
        }
      ]
    }
  ]
}
```

#### Form GSTR-1A & Outward Liability Immutability
Once a GSTR-1 return draft is generated and signed off by the CA, the system **freezes outward liability**. In accordance with Notification No. 12/2024-Central Tax:
- Taxpayers cannot arbitrarily alter outward supplies for an active filing period without audit records.
- If an outward invoice was omitted, overstated, or reported with incorrect tax type:
  - Prior to filing GSTR-3B, the practitioner must file **Form GSTR-1A** to amend or add outward supply records.
  - Form GSTR-1A updates outward liability in GSTR-3B Table 3.1 and directly reflects in the recipient's GSTR-2B and IMS.
- GST Saathi marks drafts with version numbers (`return_drafts.version`) and refuses un-versioned overwrites.

---

## 4. Sales CSV Intake Module

Small retail merchants and SME accountants do not manually type hundreds of outward sales invoices. They maintain sales registers in billing software (Tally Prime, Busy, Marg, Vyapar) or spreadsheets. The **Sales CSV Intake Module** ingests these registers deterministically.

```mermaid
flowchart TD
    Upload["Sales Register CSV Upload"] --> Detect["Header Normalizer & Alias Mapper"]
    Detect --> RowLoop["Iterate Rows (with Line Number Tracker)"]

    RowLoop --> V_GSTIN{"Buyer GSTIN Present?"}
    V_GSTIN -->|"Yes (B2B)"| CheckLuhn["Verify Format + State Code + Luhn Mod-36 Checksum"]
    V_GSTIN -->|"No (B2C)"| CheckB2C["Classify as B2C / Retail Cash Memo"]

    CheckLuhn -->|"Invalid Checksum"| RowErr["Record Row Error (Invalid GSTIN)"]
    CheckLuhn -->|"Valid"| TaxSplit

    CheckB2C --> TaxSplit

    TaxSplit["Intra vs Inter-State Tax Split Engine<br/>Compare Client State vs POS State"]
    TaxSplit --> RateVerify["Verify Rate Against Tariff Rules<br/>(0, 0.25, 3, 5, 12, 18, 28)"]

    RateVerify -->|"Invalid Rate"| RowErr
    RateVerify -->|"Valid"| MathVerify["Paise Arithmetic Check:<br/>Taxable + Tax == Total"]

    MathVerify -->|"Mismatch > Rs 1.00"| RowErr
    MathVerify -->|"Valid"| QueueValid["Stage in Valid Invoices Queue"]

    RowErr --> ErrSummary["Compile Quarantined Rows Report"]
    QueueValid & ErrSummary --> PreviewGate["Preview & Approval Screen"]
    PreviewGate -->|"CA Confirms"| DBInsert["Batch Insert to public.sales_invoices"]
```

---

### 4.1 Header Normalization & ERP Column Mapping
Billing packages export sales registers with diverse header naming conventions. The intake engine normalizes column headers case-insensitively, stripping whitespace and punctuation:

| Canonical Field | Recognized Header Aliases | Mandatory? | Default / Fallback |
|---|---|:---:|---|
| `invoice_no` | `Invoice No`, `Invoice Number`, `Bill No`, `Doc No`, `Vch No`, `Inv No` | **Yes** | Rejects row if absent |
| `invoice_date` | `Invoice Date`, `Date`, `Bill Date`, `Vch Date`, `Inv Date` | **Yes** | Parses `DD-MM-YYYY`, `DD/MM/YYYY`, `YYYY-MM-DD` |
| `buyer_gstin` | `Customer GSTIN`, `Buyer GSTIN`, `Party GSTIN`, `GSTIN/UIN`, `GSTIN` | No | `null` (classified as B2C supply) |
| `buyer_name` | `Customer Name`, `Buyer Name`, `Party Name`, `Customer`, `Party` | No | `"Cash / Unregistered Buyer"` |
| `place_of_supply` | `Place of Supply`, `POS`, `State Code`, `Buyer State`, `Supply State` | **Yes** | If absent, defaults to `buyer_gstin.slice(0, 2)` or `client_gstin.slice(0, 2)` |
| `taxable_value` | `Taxable Value`, `Taxable Amount`, `Assessable Value`, `Taxable`, `Basic` | **Yes** | Must be $\ge 0.00$ |
| `gst_rate` | `GST Rate`, `Rate`, `Tax Rate`, `Rate %`, `Item Rate` | **Yes** | Slabs: `0`, `0.25`, `3`, `5`, `12`, `18`, `28` |
| `igst` | `IGST`, `Integrated Tax`, `IGST Amount`, `Integrated Tax Amount` | No | Auto-computed if absent |
| `cgst` | `CGST`, `Central Tax`, `CGST Amount`, `Central Tax Amount` | No | Auto-computed if absent |
| `sgst` | `SGST`, `State Tax`, `SGST Amount`, `UTGST`, `State/UT Tax` | No | Auto-computed if absent |
| `cess` | `Cess`, `Cess Amount`, `Compensation Cess` | No | Default `0.00` |
| `total` | `Total`, `Invoice Value`, `Total Amount`, `Invoice Amount`, `Net Amount` | **Yes** | Validated against component sum |
| `doc_type` | `Doc Type`, `Document Type`, `Type`, `Voucher Type` | No | Defaults to `'tax_invoice'` |

---

### 4.2 GSTIN Checksum Verification (Luhn Modulo-36)
Every buyer GSTIN supplied in outward sales records must pass three validation stages implemented in `src/lib/gst/gstin.ts`:

1. **Format Regular Expression**:
   `^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$`
2. **State Code Validation**:
   First 2 digits must map to a recognized GST state code in `STATE_CODES` (`01` to `38`, `97`, `99`).
3. **Luhn Modulo-36 Checksum Verification**:
   The 15th character must match the calculated checksum digit of the first 14 characters:
   ```typescript
   export function calculateGstinChecksum(first14: string): string {
     const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
     let sum = 0;
     for (let i = 0; i < 14; i++) {
       const val = GSTIN_CHARS.indexOf(first14[i]);
       const factor = i % 2 === 0 ? 1 : 2;
       const product = val * factor;
       const quotient = Math.floor(product / 36);
       const remainder = product % 36;
       sum += quotient + remainder;
     }
     const checkDigit = (36 - (sum % 36)) % 36;
     return GSTIN_CHARS[checkDigit];
   }
   ```
If a buyer GSTIN is present but fails the Luhn checksum, the row is **quarantined** with an explicit error: `"Invalid GSTIN checksum: expected 'X', got 'Y'"`.

---

### 4.3 Intra-State vs Inter-State Tax Split Engine
Tax allocation is strictly derived from statutory Place of Supply rules under Sections 7 and 8 of the IGST Act, 2017:

```typescript
interface TaxSplitResult {
  isInterState: boolean;
  isUnionTerritory: boolean;
  taxablePaise: number;
  rate: number;
  igstPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  cessPaise: number;
  totalPaise: number;
}

const UT_WITHOUT_LEGISLATURE = new Set(['04', '26', '31', '35', '38']);

export function computeSalesTaxSplit(params: {
  clientStateCode: string;
  posStateCode: string;
  taxableAmount: number;
  rate: number;
  cessAmount?: number;
}): TaxSplitResult {
  const taxablePaise = Math.round(params.taxableAmount * 100);
  const cessPaise = Math.round((params.cessAmount ?? 0) * 100);
  const isInterState = params.clientStateCode !== params.posStateCode;
  const isUnionTerritory = UT_WITHOUT_LEGISLATURE.has(params.posStateCode);

  let igstPaise = 0;
  let cgstPaise = 0;
  let sgstPaise = 0;

  if (isInterState) {
    // Inter-State: 100% IGST under Section 7 IGST Act
    igstPaise = Math.round((taxablePaise * params.rate) / 100);
  } else {
    // Intra-State: 50% CGST + 50% SGST/UTGST under Section 8 IGST Act
    const halfRate = params.rate / 2;
    cgstPaise = Math.round((taxablePaise * halfRate) / 100);
    sgstPaise = Math.round((taxablePaise * halfRate) / 100);
  }

  const totalPaise = taxablePaise + igstPaise + cgstPaise + sgstPaise + cessPaise;

  return {
    isInterState,
    isUnionTerritory,
    taxablePaise,
    rate: params.rate,
    igstPaise,
    cgstPaise,
    sgstPaise,
    cessPaise,
    totalPaise,
  };
}
```

#### Tax Allocation Guardrails
1. **Zero Cross-Tax Leaks**: If an intra-state invoice contains an IGST figure, or an inter-state invoice contains CGST/SGST, the intake engine raises an immediate statutory allocation warning.
2. **Integer Paise Math**: All internal computations occur in integer paise to eliminate JavaScript 64-bit float precision drift (`0.1 + 0.2 = 0.30000000000000004`).
3. **Rounding Reconciliation**: Invoice totals are verified against `taxable + igst + cgst + sgst + cess` within the statutory tolerance of $\pm ₹1.00$ (under Section 170 CGST Act).

---

### 4.4 Error Reporting & Quarantining Pipeline

When a CSV contains invalid rows, the intake engine executes an **atomic preview and quarantine workflow**:
- **Non-Destructive Scanning**: The system never aborts the entire file on the first error. It processes all rows and compiles a structured error ledger:
  ```typescript
  interface CsvRowError {
    rowNumber: number;
    invoiceNo: string;
    field: string;
    rejectedValue: string | null;
    errorCode: 'INVALID_GSTIN' | 'INVALID_DATE' | 'UNKNOWN_POS' | 'UNSUPPORTED_RATE' | 'TAX_MISMATCH' | 'DUPLICATE_INVOICE';
    message: string;
    suggestedFix: string;
  }
  ```
- **Quarantine Isolation**: Valid invoices are staged in a preview queue; invalid rows are displayed in an accessible, downloadable exception table.
- **Explicit CA Confirmation**: The accountant can review the valid vs. quarantined row counts, inspect the aggregate liability breakdown, and click **"Import Valid Records"** or **"Cancel and Fix CSV"**.

---

## 5. Cryptographic Sign-Off & Audit Trail

Every statutory export generation is an audited, immutable event governed by `public.return_drafts` and `public.audit_events`.

```mermaid
sequenceDiagram
    autonumber
    actor CA as Chartered Accountant
    participant UI as Export Workspace
    participant Server as Export Action RPC
    participant DB as Supabase PostgreSQL
    participant Audit as Immutable Audit Events

    CA->>UI: Request Export Generation (GSTR-1 / IMS CSV)
    UI->>Server: generateExportDraft(periodId, exportType)
    Server->>DB: Check Inward Decisions & Outward Status
    Note over Server: Reject if pending reconciliation exceptions remain
    Server->>Server: Compile Canonical JSON / CSV String
    Server->>Server: Compute SHA-256 Digest: sha256(canonicalPayload)
    Server->>DB: Insert into return_drafts (payload, payload_hash, approved_by, approved_at)
    Server->>Audit: Insert into audit_events (action: 'return_exported', payload_hash)
    Server-->>UI: Return Export Payload + SHA-256 Hash
    UI-->>CA: Download File with CA Verification Stamped
```

### 5.1 Canonical Hashing Formula
To ensure non-repudiation and cryptographic integrity across both TypeScript application code and PostgreSQL triggers:
- Canonical string: `<firm_id>:<client_id>:<return_type>:<fp>:<canonical_payload>`
- Node.js digest:
  ```typescript
  const payloadHash = crypto
    .createHash('sha256')
    .update(`${firmId}:${clientId}:${returnType}:${fp}:${canonicalPayload}`, 'utf8')
    .digest('hex');
  ```
- PostgreSQL validation:
  `encode(extensions.digest(convert_to(v_canonical, 'UTF8'), 'sha256'), 'hex')`

### 5.2 Database Security Rules
- `return_drafts` is versioned via `(return_period_id, version)` unique constraint.
- The `audit_events` ledger is protected by `BEFORE UPDATE OR DELETE` trigger `trg_audit_no_update_delete`, permanently prohibiting tampering or deletion.

---

## 6. Statutory Wording Invariants & Compliance Checklist

To ensure absolute adherence to legal definitions and avoid misrepresentation, every screen, report, email, and export file generated by GST Saathi must strictly enforce the following language invariants:

### 6.1 The IMS Cutoff Invariant
- **PROHIBITED**: NEVER write `"IMS is mandatory since April 2026"`.
- **MANDATORY**: ALWAYS state:
  > *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."*

### 6.2 The Section 50 Interest Invariant
- **PROHIBITED**: NEVER quote a fixed interest rate (e.g. do not state "18% interest" or "24% interest under GST").
- **MANDATORY**: ALWAYS state:
  > *"Interest under Section 50"*

### 6.3 Mandatory Disclaimers
1. **On GSTR-1 JSON Preview**:
   > *"Preview: test in the official offline tool before use."*
2. **On Printable Reconciliation Summary**:
   > *"Prepared by software. Verified and filed by a person."*
3. **On Outward Liability Adjustments**:
   > *"Outward liability adjustments post-filing must be reported via Form GSTR-1A per Notification No. 12/2024-Central Tax."*
