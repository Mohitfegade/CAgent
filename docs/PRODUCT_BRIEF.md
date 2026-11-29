# Product Brief: GST Saathi

> [!NOTE]
> **Implementation Status Notice**: This document captures the overall product architecture and roadmap. As of today, **Shop Owner Upload Portal, Vision OCR (`mock` verified + `gemini`/`anthropic` HTTP adapters), Split-Screen Bill Review, Rules Registry, GSTR-2B JSON/CSV Import, and Deterministic 4-Pass Reconciliation with IMS Triage** are implemented. **Supplier Dispute Case FSM (`M4`), Pre-Filing Return Modal (`M5`), Vernacular Bill Chasers & Voice Scripts (`M6`), Return Drafting & Tally/Excel Exports (`M7`), Firm Multi-Client KPI Cockpit & Rule 37/42/43/17(5) Runtime Calculators (`M8`), and `/benchmark` UI (`M9`)** are **`[PLANNED]`**. See `README.md` and `docs/STORY.md` for verified status.

A resilient, accountant-first, IMS-first GST copilot built to connect Indian Chartered Accountants, tax practitioners, and the small business merchants they represent.

---

## 1. High-Level Overview

In the Indian Goods and Services Tax (GST) ecosystem, small retail merchants (stationery shops, kirana stores, bookshops, hardware vendors) do not understand complex tax rules, statutory deadlines, or credit mechanisms. Instead, they collect crumpled paper bills, transport receipts, and WhatsApp photos, handing them off to an accounting firm right before monthly deadlines.

Meanwhile, Chartered Accountants (CAs) and Tax Return Preparers (TRPs) manage dozens or hundreds of client GSTINs simultaneously. They bear the entire operational burden: organizing receipts, verifying line items, cross-referencing government records, resolving missing supplier invoices, and defending client Input Tax Credit (ITC).

Compliance in India is anchored by the **Invoice Management System (IMS)** introduced by the GST Council:
- Inward supplies reported by suppliers are routed into IMS before becoming locked into GSTR-2B.
- Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.
- Unmatched, disputed, or missing invoices risk catastrophic ITC disallowance, reversal demands, and interest under Section 50.

**GST Saathi** is an **accountant-first, IMS-first GST copilot**. It eliminates tedious data entry, runs multi-pass reconciliation against GSTR-2B, recommends statutory IMS actions (Accept, Reject, Pending), quantifies exact rupee ITC exposure, coordinates vernacular vendor disputes, and drafts verified return exports—while keeping return filing strictly in human hands.

---

## 2. Target Personas & Three Distinct Roles

GST Saathi features an asymmetric, three-role collaboration workflow tailored to the realities of Indian tax practices:

```mermaid
flowchart LR
    ShopOwner["1. Shop Owner\n(Retail Merchant)"] -->|"Snap & Send Bills\n(Mobile / Web PWA)"| IntakeAssoc["2. Intake Associate\n(Firm Staff)"]
    IntakeAssoc -->|"OCR Verification &\nLine-Item Correction"| CA["3. Chartered Accountant\n(Firm Principal)"]
    CA -->|"Multi-Pass Reconciliation &\nIMS Decisions (Accept/Reject/Pending)"| IMS["Invoice Management System (IMS)"]
    CA -->|"One-Click Export\n(Portal JSON / Tally)"| Portal["Official GST Portal\n(Manual CA Filing)"]
```

### Role 1: Shop Owner (Retail Merchant / Client)
- **Profile**: Small retail shopkeepers, book depot owners, kirana merchants.
- **Pain Point**: Overwhelmed by GST terminology, HSN codes, and portal bureaucracy; only wants to know: *"Kitna tax bharna hai?"* (How much tax do I need to pay?).
- **User Experience**:
  - **Zero Jargon**: Plain-English interface available in English, Hindi, and Marathi.
  - **Frictionless Bill Ingestion**: Mobile-first capture (camera snapshot, WhatsApp-style drag-and-drop file receiver, batch PDF/image upload).
  - **Real-Time Intake Status**: Transparent status card (e.g., *"14 bills submitted, 2 pending review"*).
  - **Challan Download**: Clear view of net cash tax payable with downloadable payment summary.

### Role 2: Intake Associate (Accounting Firm Staff)
- **Profile**: Junior accountants, article assistants, data entry operators at accounting firms.
- **Pain Point**: Hours spent deciphering handwritten or low-resolution paper receipts, manually keying line items into tally sheets, and hunting down missing invoice numbers.
- **User Experience**:
  - **Intake Workspace**: Consolidated queue of all submitted receipts and uploaded documents.
  - **Split-Screen Verification Workbench**: Side-by-side document viewer (PDF/image zoom) alongside editable OCR extraction fields.
  - **First-Pass Data Correction**: Rapid keyboard-driven validation of GSTIN, Invoice Number, Invoice Date, Taxable Value, and Tax Breakdown (IGST, CGST, SGST, Cess).
  - **Manual Fallback Entry**: Clean, structured manual entry form for unreadable or damaged physical receipts.

### Role 3: Chartered Accountant / Tax Practitioner (Primary User)
- **Profile**: Practicing CA, TRP, or firm owner managing 20 to 150+ client GSTINs.
- **Pain Point**: Severe liability under Sections 73, 74, and 122 for incorrect credit claims, tedious invoice matching across hundreds of supplier records, vendor disputes, and last-minute filing bottlenecks.
- **User Experience**:
  - **Accountant Cockpit**: Multi-client portfolio health dashboard with statutory countdowns and cross-client exposure metrics.
  - **Multi-Pass Reconciliation**: Automated algorithmic matching between inward purchase bills and GSTR-2B / IMS records.
  - **IMS Action Decisioning**: Statutory-backed recommendation engine (Accept, Reject, Pending) with exact legal citations.
  - **Supplier Dispute Automation**: Automated vendor case generation with multilingual chaser messages and phone scripts.
  - **Final Pre-Filing Sign-Off**: Cryptographically hashed audit log approval and portal-compliant export package generation.

---

## 3. Core Modules (M1 to M9)

### M1: Multi-Pass Reconciliation Engine
- Ingests inward purchase records from verified bills and counterpart records from official GSTR-2B / IMS JSON or Excel downloads.
- Executes tiered matching passes:
  - **Pass 1 (Exact Match)**: Matches identical GSTIN, normalized invoice number, invoice date, taxable value, and tax amounts within ₹1 tolerance.
  - **Pass 2 (Normalized Match)**: Strips punctuation, leading zeros, separators (`/`, `-`), and whitespace from invoice numbers; matches across cross-month billing dates.
  - **Pass 3 (Tolerance Band & Fuzzy Match)**: Flags value mismatches within statutory rounding thresholds (Rule 26) and fuzzy vendor name matching.
- Buckets all invoices into four clear categories: **Matched**, **Missing in GSTR-2B**, **Missing in Books**, and **Value Mismatch**.

### M2: IMS Classifier
- Recommends actionable decisions for every inward invoice:
  - **Accept**: Invoice matches GSTR-2B; all statutory conditions under Section 16(2) satisfied.
  - **Reject**: Erroneous supplier invoice, duplicate supply, cancelled GSTIN, or unauthorized billing.
  - **Pending**: Supply in transit, disputed tax value, or delayed delivery requiring cross-month deferral.
- Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.
- Every recommendation is accompanied by statutory citations: **Section 16(2)** (eligibility criteria), **Section 16(4)** (annual cut-off), **Rule 36(4)** (credit cap), and **Rule 37A** (supplier non-payment).

### M3: ITC at Risk Dashboard & Exposure Meter
- Quantifies the exact rupee value of Input Tax Credit at risk (`₹XX,XXX.XX`) across all clients and per invoice.
- Tracks:
  - Missing supplier invoices (unclaimed ITC).
  - Ineligible and blocked credits under Section 17(5) (motor vehicles, food/catering, club memberships).
  - Supplier defaults subject to Rule 37A reversals.
  - 180-day unpaid supplier aging under Rule 37 with statutory interest under Section 50.

### M4: Supplier Dispute Case State Machine
- Automatically spins up dedicated dispute cases for flagged discrepancies (e.g., missing in GSTR-2B, tax amount discrepancy, incorrect invoice type).
- Formal state transitions:
  $$\text{DETECTED} \longrightarrow \text{CASE\_OPENED} \longrightarrow \text{CHASER\_SENT} \longrightarrow \text{VENDOR\_ACKNOWLEDGED} \longrightarrow \text{AMENDED\_IN\_IMS} \longrightarrow \text{RESOLVED}$$
- Captures supplier contact details, audit timestamps, and resolution notes.

### M5: Human Approval Gate & SHA-256 Audit Log
- Enforces strict human-in-the-loop control: no IMS decision, tax reversal, or return export is finalized without explicit CA confirmation.
- Every decision is recorded in an immutable audit log capturing:
  - Authenticated User ID and Client ID
  - Action type and UTC timestamp
  - Canonical JSON payload
  - Cryptographic payload hash computed via **SHA-256** (`sha256(canonicalPayload)`) for non-repudiation and statutory defensibility.

### M6: Vernacular Chasers & Voice Call Scripts
- Generates professional, polite, and culturally resonant vendor reminders in **Marathi**, **Hindi**, and **Indian English**.
- Reminders include exact invoice numbers, invoice dates, difference amounts, and required supplier actions (e.g., file GSTR-1, amend B2B invoice).
- Generates structured, step-by-step phone call scripts for accounting firm staff to handle supplier follow-ups over the phone.

### M7: Statutory Return & Tally Exports
- Generates official, schema-compliant JSON payloads for **GSTR-1** (Table 4 B2B, Table 7 B2CS, Table 8 Nil-rated, Table 12 HSN) and **GSTR-3B** (Table 3.1 Outward supplies, Table 4 Eligible/Ineligible ITC, Table 5 Exempt inward).
- Generates comprehensive Excel reconciliation workbooks with audit trails.
- Generates Tally-compatible CSV and XML formats for immediate accounting software synchronization.

### M8: Firm Cockpit
- Unified portfolio view for managing 20 to 150+ clients from a single screen.
- Real-time client health metrics: total ITC at risk, document intake progress, upcoming return due dates (GSTR-1 on the 11th, GSTR-3B on the 20th/22nd/24th).
- Task allocation across firm staff and audit alerts for unassigned or delayed client accounts.

### M9: Benchmark Suite & Eval Harness
- Integrated evaluation harness assessing:
  - Document OCR extraction accuracy against ground-truth bill sets.
  - Multi-pass reconciliation precision, recall, and runtime latency.
  - Strict synthetic test fixtures ensuring zero realistic or sensitive customer data is ever hardcoded.
  - Transparent benchmark reporting with unmeasured metrics explicitly tagged `[MEASURE]`.

---

## 4. Explicit Non-Goals

To maintain clear operational boundaries, legal safety, and software reliability, the following capabilities are explicitly out of scope:

1. **Auto-Filing of Tax Returns**:
   - GST Saathi drafts returns and compiles export payloads.
   - Filing returns remains 100% human-driven. The Chartered Accountant uploads the exported JSON file directly to `gst.gov.in` and authenticates using their client's DSC (Digital Signature Certificate) or EVC (Electronic Verification Code).
2. **Direct Portal Login & CAPTCHA Automation**:
   - Zero automated portal scraping, headless browser scripts, or CAPTCHA bypass mechanisms.
   - Zero storage of client portal passwords. All data enters via standard file imports (GSTR-2B JSON/Excel) or manual uploads.
3. **Live GSP / GSTN API Subscriptions**:
   - Eliminates expensive third-party GST Suvidha Provider (GSP) API costs and network outages.
   - All workflows operate through deterministic file-based processing.
4. **Full Voice Bookkeeping**:
   - Voice capabilities are strictly limited to phone call scripts and reminders.
   - No speculative voice-to-accounting or conversational speech-to-ledger engines.
5. **Tax Rate Guessing from Raw UPI Strings**:
   - Does not attempt to guess GST rates or HSN classifications from unstructured bank statements or raw UPI transaction narratives.
6. **Credit Scoring & Financial Passports**:
   - Not a loan underwriting, business credit scoring, or financial passport generation platform.
7. **Departmental Notice Drafting**:
   - Does not generate legal dispute pleadings, show-cause notice replies, or appellate petitions.

---

## 5. Design Principles & System Constraints

- **Plain English Interface**: Direct, accessible copy. No legalistic jargon in shopkeeper views. Every view features exactly one primary action button.
- **Light Theme Only**: High-contrast, clean light theme. Strictly no dark mode, no pastels, no neon washes, no gradients, and no decorative emojis.
- **Design Tokens Exclusively**: Styled strictly using the semantic token palette:
  - `background`, `surface`, `ink`, `muted`, `line`, `accent`, `accent-hover`, `on-accent`.
  - Zero hardcoded hex color codes in JSX, Tailwind classes, or CSS.
- **Mobile-First 375px Baseline**: Fully responsive across mobile (375px), tablet (768px), and desktop (1280px). All interactive touch targets are at least 48px × 48px.
- **Deterministic Tax Logic**: AI reads and explains only. Deterministic application code executes all tax calculations, reconciliation logic, and statutory rules. AI explanations only restate numbers verified by regex from engine output. Every human approval is cryptographically anchored with SHA-256.
