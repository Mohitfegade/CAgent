# GST Saathi — Accountant-First, IMS-First GST Copilot for Indian Chartered Accountants and MSMEs

[![Next.js 16](https://img.shields.io/badge/Next.js-16.4.3_(Turbopack_%2B_Cache_Components)-black?logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-blue?logo=typescript)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL_15_%2B_RLS-3ECF8E?logo=supabase)](https://supabase.com/)
[![Vitest](https://img.shields.io/badge/Vitest-106_Files_%7C_1483_Passed-6E9F18?logo=vitest)](https://vitest.dev/)
[![Theme](https://img.shields.io/badge/Theme-Light_Only_(No_Dark%2FNeons)-white)](#design-system-and-accessibility)
[![Viewport](https://img.shields.io/badge/Design-Mobile--First_(375px)-blueviolet)](#design-system-and-accessibility)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**GST Saathi** is an **accountant-first, IMS-first GST copilot** purpose-built for Indian Chartered Accountants (CAs), tax practitioners, and the millions of retail Micro, Small, and Medium Enterprises (MSMEs) they serve. It bridges the physical-to-digital divide between chaotic paper bills and statutory GST compliance, eliminating manual data entry, arresting catastrophic Input Tax Credit (ITC) leakage, streamlining supplier dispute resolution in regional languages, and drafting portal-ready statutory returns with uncompromising human-in-the-loop auditability.

### Quick Navigation & Evaluation Guides

| Document | Purpose | Time to Review |
|---|---|---|
| **[3-Minute Judge Quickstart](docs/JUDGE_QUICKSTART.md)** | Fast-track evaluation walkthrough with instant zero-setup demo mode & judge tenant | ~3 mins |
| **[4-Minute Demo Script](docs/DEMO_SCRIPT.md)** | Second-by-second walkthrough script: corrupted GSTIN, IMS credit note, Marathi reminder, export | ~4 mins |
| **[5-Minute Master Pitch](docs/PITCH.md)** | Pitch outline, claim-safe wording matrix (avoid vs say), and 12 hard judge questions | ~5 mins |
| **[8-Slide Deck Outline](docs/DECK_OUTLINE.md)** | Slide-by-slide presentation deck with exact repo grounding sources and voiceover | ~5 mins |
| **[Production Deployment Guide](docs/DEPLOY.md)** | Supabase Cloud Mumbai (`ap-south-1`) + Vercel Next.js 16 deployment runbook | ~5 mins |
| **[Privacy & DPDP Compliance](docs/PRIVACY_AND_DPDP.md)** | DPDP Act (2023) architecture, consent notices, and data flows | ~5 mins |
| **[Final Verification Status](docs/qa/FINAL_STATUS.md)** | Verification matrix across typecheck, tests, build, tokens, and bundle scanner | ~2 mins |

---

## The Problem: The MSME & CA Ground Reality

Across Indian commercial corridors—from Crawford Market in Mumbai to Sadar Bazaar in Delhi, and thousands of Tier-2/Tier-3 mandis—small retail MSMEs (kirana stores, electrical and hardware traders, cloth merchants, auto-parts distributors) face steep operational barriers:

1. **The Paper Chaos**: Business owners operate on handwritten carbon-copy receipts, faded thermal cash slips, delivery challans, and blurry WhatsApp smartphone snapshots. Shopkeepers lack the accounting bandwidth or English fluency to record bills into complex ERPs.
2. **The 3-Step Monthly Crunch**: Every month, CA practices and SME clients undergo an intense statutory deadline cycle:
   - **11th of the month**: Suppliers file **GSTR-1** (outward supplies).
   - **14th of the month**: GSTN generates the static **GSTR-2B** ledger and executes the **Invoice Management System (IMS)** cut-off.
   - **20th of the month**: Taxpayer must finalize inward ITC, compute net cash liability, pay challans (PMT-06), and file **GSTR-3B**.
3. **Silent ITC Blockage under Section 16(2)(aa)**: Under the Central Goods and Services Tax (CGST) Act, 2017:
   - Section 16(2)(aa) mandates that **no taxpayer can claim Input Tax Credit unless their supplier has reported that specific invoice in their GSTR-1**.
   - If a supplier forgets to report an invoice, reports the wrong buyer GSTIN, or mismatches the invoice number, the buyer's ITC is silently blocked.
4. **The CA Practice Bottleneck**: Accounting firms drown in manual data entry. Article assistants spend hundreds of unbillable hours copying line items, running fragile spreadsheet `VLOOKUP` routines, and manually dialing suppliers to plead for missing invoices.

---

## The Story: Why IMS-First?

In late 2024, the GST Council transformed Indian indirect tax compliance by rolling out the **Invoice Management System (IMS)**. Inward supplies reported by suppliers in GSTR-1 are routed into IMS before locking into the buyer's GSTR-2B. Inward invoices can be actively triaged into three statutory states: **Accept**, **Reject**, or **Pending**.

> ### The Mandatory Statutory Reality:
> **"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."**

Traditional accounting software approaches reconciliation as a post-facto calculation on the 18th or 19th of the month. Under IMS, that is already too late:
- If a CA does not actively reject or defer an erroneous, duplicate, or non-received invoice before the 14th cut-off, it is **deemed accepted**.
- The business is saddled with wrongful ITC, inviting statutory scrutiny notices, demand orders, and mandatory **interest under Section 50**.
- Conversely, legitimate invoices missing in GSTR-2B cannot be claimed in GSTR-3B without triggering automated portal flags under Rule 36(4).

**GST Saathi is built IMS-first.** Inward bill verification, 4-pass reconciliation, and IMS action triage (Accept, Reject, Pending) form the foundational, first-class workflow of the application.

---

## Comprehensive Architecture

The following diagram illustrates the end-to-end data pipeline, tenant isolation boundaries, deterministic engines, and human approval gates across GST Saathi:

```mermaid
flowchart TD
    subgraph Intake["1. Document & Return Intake"]
        direction TB
        ShopOwner["Shop Owner (/portal)<br/>Camera Snaps, Bills, Vernacular Voice Notes"]
        IntakeAssoc["Intake Associate (/app/intake)<br/>Batch Scanning & Quality Triage"]
        GSTR2BImport["GSTR-2B & IMS Ledger Import<br/>Official JSON & CSV Dumps"]
        SalesCSV["Outward Sales Register<br/>CSV Intake & Tax Split"]
    end

    subgraph Extraction["2. Vision OCR & Deterministic Extraction"]
        direction TB
        Queue["Document Queue<br/>FOR UPDATE SKIP LOCKED"]
        VisionOCR["Vision Extractor Adapter<br/>Gemini / Anthropic / Mock"]
        ZodSchema["Strict Zod Schema Parser<br/>Normalized Dates & Numerals"]
        Validators["14 Deterministic Validators<br/>Luhn Mod-36, Tax Math, FY Cutoffs"]
    end

    subgraph Review["3. Split-Screen CA Review Workspace"]
        direction TB
        ReviewUI["CA Review Console (/app/clients/[id]/bills/[docId])<br/>Side-by-Side PDF/Image & Extracted Lines"]
        GSTINRepair["Non-Destructive GSTIN Repair<br/>Lookalike & Checksum Fix Suggestions"]
        OptimisticLock["Optimistic Version Locking & Audit Trail<br/>Canonical JSON + SHA-256 Hash Log"]
    end

    subgraph Recon["4. Deterministic Inward Reconciliation"]
        direction TB
        Pass1["Pass 1: Exact Match<br/>GSTIN + Doc No + FY (&lt; ₹0.01)"]
        Pass2["Pass 2: Value Tolerance<br/>Normalized No + Rounding (&lt;= ₹1.00)"]
        Pass3["Pass 3: Period Shift<br/>Reported in Adjacent GSTR-2B Period"]
        Pass4["Pass 4: Fuzzy Match<br/>Levenshtein &lt;= 2, Date ±7 Days"]
        RiskEngine["Integer-Paise ITC Risk Engine<br/>Exact Rupee At-Risk Exposure (₹XX,XXX.XX)"]
    end

    subgraph StatutoryRules["5. Statutory Rules Registry"]
        direction TB
        RulesDB["Data-Driven Rules (rules/*.json)<br/>rule_params &amp; gst_rate_rules"]
        Citations["Statutory Provisions<br/>Sec 16(2), Sec 16(4), Rule 36(4), Rule 37A, Rule 60(7)"]
    end

    subgraph DisputeCases["6. Supplier Dispute Case Management"]
        direction TB
        CaseAgent["Case Aggregation Agent (/app/cases)<br/>Group Missing / Mismatched Invoices by Supplier"]
        Multilingual["Deterministic Vernacular Templates<br/>Marathi (mr), Hindi (hi), English (en)"]
        WhatsAppDraft["WhatsApp Pre-Filled Links (wa.me)<br/>Zero-Hallucination Regex Guarded"]
    end

    subgraph HumanGate["7. Human-in-the-Loop Approval Gate"]
        direction TB
        CAApproval["Mandatory CA Decision &amp; Sign-Off<br/>Accept, Reject, Pending Action Finalization"]
    end

    subgraph Exports["8. Portal-Ready Statutory Exports"]
        direction TB
        IMSActionSheet["IMS Action Sheet (CSV)<br/>Direct Action Upload on gst.gov.in"]
        GSTR1Draft["Draft GSTR-1 JSON (Preview)<br/>Table 4 (B2B) &amp; Table 9B (CDNR)"]
        ReconSummary["Reconciliation Summary (HTML)<br/>CA Audit &amp; Client Sign-Off"]
    end

    ShopOwner --> Queue
    IntakeAssoc --> Queue
    Queue --> VisionOCR
    VisionOCR --> ZodSchema
    ZodSchema --> Validators
    Validators --> ReviewUI
    ReviewUI --> GSTINRepair
    GSTINRepair --> OptimisticLock
    OptimisticLock --> Pass1
    GSTR2BImport --> Pass1
    Pass1 --> Pass2
    Pass2 --> Pass3
    Pass3 --> Pass4
    Pass4 --> RiskEngine
    RulesDB --> Citations
    Citations --> RiskEngine
    RiskEngine --> CaseAgent
    CaseAgent --> Multilingual
    Multilingual --> WhatsAppDraft
    RiskEngine --> CAApproval
    SalesCSV --> CAApproval
    CAApproval --> IMSActionSheet
    CAApproval --> GSTR1Draft
    CAApproval --> ReconSummary
```

---

## Core System Architecture & Highlights

### 1. Inward Intake & Vernacular Voice Notes
- **Shopkeeper Portal (`/portal`, `/portal/bills`)**: Mobile-first interface localized into **English (`en`)**, **Hindi (`hi`)**, and **Marathi (`mr`)**. Small merchants can snap phone photos of receipts or record short 120-second voice notes explaining context (e.g., cash advance paid, broken goods, transport freight).
- **Intake Associate Role (`'intake'`)**: A purpose-built, air-gapped staff role for junior scanning assistants or cyber cafe operators (`/app/intake`). Intake associates can upload documents and triage scan legibility, but are **cryptographically barred by Row Level Security (RLS) from viewing client tax books, GSTR-2B ledgers, or reconciliation workspaces**.
- **Voice Storage Security**: Audio files uploaded to the private Supabase storage bucket undergo binary magic-byte verification (`webm`, `mp3`, `m4a`, `wav`), capped at 5 MB.

### 2. Provider-Agnostic Vision OCR & 14 Deterministic Validators
- **Extraction Pipeline (`src/server/extraction/`)**: Background worker claims queued documents using atomic PostgreSQL transactions with `FOR UPDATE SKIP LOCKED`.
- **Pluggable Adapters**: Seamlessly operates on **`mock`** (offline zero-dependency fixture mode), Google **`gemini`**, or Anthropic **`anthropic`**.
- **14 Deterministic Validators (`src/lib/extraction/validate/`)**: AI outputs are strictly parsed through Zod schemas and validated against deterministic statutory rules:
  1. Supplier GSTIN format & 15-character Mod-36 Luhn checksum verification.
  2. Buyer GSTIN match against client registration.
  3. Tax type consistency (Intra-state CGST + SGST vs Inter-state IGST based on State Code and Place of Supply).
  4. Line item taxable value multiplied by tax rate equals tax amount (within ₹1.00 tolerance).
  5. Sum of line taxable values equals invoice header taxable amount (within ₹2.00 tolerance).
  6. Sum of line tax amounts equals invoice header tax total (within ₹2.00 tolerance).
  7. Taxable value + taxes = grand invoice total (within ₹2.00 roundoff tolerance).
  8. Plausible statutory GST tax rates bracket verification (0%, 0.1%, 0.25%, 1.5%, 3%, 5%, 6%, 7.5%, 12%, 18%, 28%).
  9. Invoice date parsing & format validation.
  10. Future invoice date detection (`date_in_future`).
  11. Invoice aging check against statutory Section 16(4) financial year cutoffs.
  12. Invoice serial number legal format normalization (max 16 characters, alphanumeric, `/`, `-`).
  13. PAN entity constitution compatibility check (4th character of PAN: P, C, F, H, etc. vs legal constitution).
  14. Complete illegibility & corrupted scan detection routing to manual review.
- **Non-Destructive GSTIN Repair**: The engine detects common OCR optical errors (such as `0` vs `O`, `1` vs `I`, `8` vs `B`) and suggests corrected check digits without ever overwriting raw extracted text.

### 3. Split-Screen CA Review Workspace
- **Review Console (`/app/clients/[id]/bills/[docId]`)**: Side-by-side workspace displaying the raw uploaded PDF or image alongside structured extracted header and itemized lines.
- **Validation Flags**: Highlights arithmetic discrepancies, tax type mismatches, or suggested GSTIN corrections.
- **Optimistic Version Locking**: Prevents concurrent overwrite conflicts between article assistants and senior accountants using strict incrementing `version` checks.
- **Cryptographic Audit Trail**: Every approval, edit, or rejection produces an immutable entry in `audit_events` recording the actor, timestamp, and payload hash computed via **SHA-256** (`sha256(canonicalPayload)`).

### 4. 4-Pass Deterministic Reconciliation Engine
The reconciliation engine ([`src/lib/recon/matcher.ts`](src/lib/recon/matcher.ts)) ingests approved inward purchase bills and official GSTR-2B JSON/CSV files, executing a strict 4-pass match:
- **Pass 1 (Exact Match)**: Matches Supplier GSTIN + Normalized Invoice Number + Financial Year, requiring difference `< ₹0.01`.
- **Pass 2 (Tolerance Match)**: Matches normalized invoice numbers with minor rounding differences within statutory tolerance (`<= ₹1.00`).
- **Pass 3 (Period Shift)**: Identifies invoices declared by the supplier in an adjacent or subsequent GSTR-2B return period.
- **Pass 4 (Fuzzy Match)**: Matches records from the same supplier where taxable values match within tolerance, invoice dates are within `±7 days`, and Levenshtein edit distance on invoice number is `<= 2`.
- **Integer-Paise Money Math**: All financial computations are executed strictly in integer paise (`toPaise()`, `toRupees()`) to prevent floating-point IEEE-754 drift.
- **ITC Risk Quantification**: Categorizes risk exposure into `missing_in_2b` (full tax value at risk) and `mismatch` (difference at risk where 2B < books), computing exact rupee totals (`₹XX,XXX.XX`).

### 5. Statutory Rules Registry
- Declarative JSON files in [`rules/*.json`](rules/) (`gst_rates.json`, `ims_rules.json`, `plausible_rates.json`, `statutory_deadlines.json`, `tolerances.json`) seed into PostgreSQL tables `rule_params` and `gst_rate_rules`.
- Every statutory decision explicitly cites the governing provision:
  - **Section 16(2)**: Possession of tax invoice, physical receipt of goods, payment of tax to treasury.
  - **Section 16(4)**: Statutory deadline for availing inward credit for a financial year.
  - **Rule 36(4)**: Inward credit restricted strictly to invoices reflected in GSTR-2B.
  - **Rule 37A**: Mandatory reversal of availed ITC when supplier fails to file GSTR-3B.
  - **CGST Rule 60(7)**: Generation of GSTR-2B and deemed acceptance in IMS.

### 6. Supplier Dispute Case Management & Vernacular Reminders
- **Case Aggregation Agent (`/app/cases`, `/app/clients/[id]/cases`)**: Automatically groups inward reconciliation exceptions (`missing_in_2b`, `mismatch`) by supplier and tax period into unified dispute cases.
- **Deterministic Vernacular Drafts**: Drafts polite, professional follow-up reminders in **Marathi (`mr`)**, **Hindi (`hi`)**, and **English (`en`)**.
- **Zero-Hallucination Regex Guard**: `verifyDraftText()` scans every rupee amount, invoice number, and date (including Devanagari numerals) against verified input parameters, rejecting any prompt that hallucinated or altered numbers.
- **WhatsApp Direct Action**: One-click `wa.me` links prefill verified messages for human accountants to dispatch.

### 7. Human-in-the-Loop Statutory Exports
- **Strict Approval Gate**: Return exports and statutory action files are cryptographically locked until reconciliation exceptions receive explicit human accountant approval.
- **Generated Artifacts**:
  1. **IMS Action Sheet (CSV)**: Formatted for direct upload to the GSTN Invoice Management System portal to record Accept, Reject, and Pending decisions before the 14th cut-off.
  2. **Draft GSTR-1 JSON (Preview)**: Conforms to official GSTN offline schemas for **Table 4 (B2B)** and **Table 9B (CDNR)**. Carries the statutory header notice: *"Preview: test in the official offline tool before use."*
  3. **Reconciliation Summary (HTML)**: Audit-ready statement showing matching statistics, supplier breakdowns, and net ITC claimed.

### 8. Accountant Home Cockpit & Urgency Strip
- **Command Cockpit (`/app`)**: Real-time operational console aggregating multi-client compliance status, pending inward bill queues, and total firm-wide ITC at risk.
- **Urgency Strip & Filing Calendar (`/app/calendar`)**: Highlights upcoming statutory deadlines (11th GSTR-1, 14th IMS / GSTR-2B, 20th GSTR-3B, 22nd/24th QRMP).
- **6 Discrete Compliance States**: Each client is deterministically categorized into:
  - `needs_bills`: Inward purchase documents missing for current tax period.
  - `needs_ocr_review`: Unprocessed bills or extraction flags awaiting accountant sign-off.
  - `needs_gstr2b`: GSTR-2B counterpart ledger not yet uploaded.
  - `needs_reconciliation`: Re-run required after bill or 2B modifications.
  - `has_exceptions`: Inward invoices missing or mismatched in GSTR-2B requiring IMS action.
  - `ready_to_file`: Fully reconciled; statutory export artifacts unlocked and ready.

---

## Non-Negotiable Boundaries & Safety Invariants

To safeguard taxpayers and practitioners against legal and regulatory liability, GST Saathi enforces four inviolable engineering boundaries:

| # | Boundary Rule | Statutory & Architectural Rationale |
|---|---|---|
| **1** | **Return filing stays strictly human on `gst.gov.in`. Zero live GSTN/GSP integration.** | Statutory return filing constitutes a legal declaration under digital signature (DSC) or Electronic Verification Code (EVC) governed by Sections 122 and 132 of the CGST Act. GST Saathi drafts validated artifacts; humans execute the legal filing. |
| **2** | **Voice note transcripts are notes for humans, never used for tax math.** | Spoken vernacular audio provides operational context (e.g., cash settlement, supplier dispute), but must never populate tax rate, taxable amount, or GSTIN calculations. Every transcript renders with an amber `"Not verified"` warning badge. |
| **3** | **AI reads and explains; deterministic code calculates every number.** | Large Language Models (LLMs) act strictly as optical digitizers. All tax arithmetic, CGST/SGST/IGST splits, roundings, Luhn checksums, and reconciliation statuses are evaluated by pure TypeScript/SQL code. AI never computes numbers. |
| **4** | **Light theme only, design tokens only, mobile-first 375px.** | The UI is strictly Light Theme Only (no dark mode, no neons, no gradients). All styling consumes semantic design tokens (`background`, `surface`, `ink`, `muted`, `line`, `accent`). Interactive touch targets strictly exceed 48px × 48px. |

---

## Screenshots & Interface Gallery

The table below catalogs key operational workflows across the platform. Image files are stored under [`docs/screenshots/`](docs/screenshots/):

| Filename | Workflow & Screen Description | Direct Preview Link |
|---|---|---|
| `docs/screenshots/01-cockpit.png` | **Accountant Home Cockpit & Urgency Strip**: Multi-client portfolio compliance matrix, total rupee ITC at risk, and statutory deadline countdown (11th, 14th, 20th). | [01-cockpit.png](docs/screenshots/01-cockpit.png) |
| `docs/screenshots/02-bill-review-ocr.png` | **Split-Screen OCR Review & Corrupted GSTIN Detection**: Side-by-side bill image preview, line-item table, arithmetic validation flags, and non-destructive GSTIN repair suggestions. | [02-bill-review-ocr.png](docs/screenshots/02-bill-review-ocr.png) |
| `docs/screenshots/03-reconciliation-ims.png` | **4-Pass GSTR-2B Matcher & IMS Action Triage**: Multi-pass inward matching results, rupee ITC-at-risk breakdown, and statutory IMS action triage (Accept, Reject, Pending). | [03-reconciliation-ims.png](docs/screenshots/03-reconciliation-ims.png) |
| `docs/screenshots/04-cases-marathi-reminder.png` | **Supplier Dispute Case & Marathi WhatsApp Reminder**: Grouped vendor discrepancies, immutable event timeline, and zero-hallucination Devanagari WhatsApp drafts. | [04-cases-marathi-reminder.png](docs/screenshots/04-cases-marathi-reminder.png) |
| `docs/screenshots/05-portal-multilingual-voice.png` | **Multilingual Shop Owner Portal & Voice Note Intake**: Mobile-first owner interface in Marathi and Hindi with bill camera uploads, voice note recorder, and upload badges. | [05-portal-multilingual-voice.png](docs/screenshots/05-portal-multilingual-voice.png) |
| `docs/screenshots/06-benchmark-dashboard.png` | **Empirical Accuracy Benchmark & Dataset Badging**: Automated evaluation dashboard tracking Silent Error Rate, throughput, and clear `[SYNTHETIC DATASET]` provenance badges. | [06-benchmark-dashboard.png](docs/screenshots/06-benchmark-dashboard.png) |

---

## Clean-Clone Setup Guide

### System Prerequisites
- **Node.js**: `20.x` or later (tested on Node 20.x and 24.x)
- **npm**: `10.x` or later
- **Docker**: (Required only for Full Local Supabase Mode; **not** required for Demo Mode)

---

### Option A: 2-Minute Zero-Dependency Demo Mode (No Docker Required)

Evaluate the full application, simulated extraction, 4-pass reconciliation, case management, and accountant cockpit without starting Docker or configuring database containers:

```bash
# 1. Clone repository and navigate to workspace
git clone https://github.com/your-org/gst-saathi.git
cd gst-saathi

# 2. Install dependencies
npm ci

# 3. Configure offline demo environment
cp .env.example .env.local
```

Open `.env.local` in your editor and ensure demo mode is activated:
```ini
NODE_ENV=development
NEXT_PUBLIC_DEMO_MODE=true
EXTRACTION_PROVIDER=mock
```

Start the development server:
```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser:
- Navigate to `/login` and click **"Enter Instant Demo"** or browse `/app` to explore the Accountant Cockpit with synthetic demo clients.
- Visit `/portal` to inspect the multilingual mobile shopkeeper portal with Hindi and Marathi localization.
- Visit `/app/benchmark` to review synthetic evaluation benchmarks.

---

### Option B: Full Local Supabase Mode (Complete PostgreSQL 15 + RLS)

For full local development, database migrations, Row Level Security testing, and background extraction queue execution:

```bash
# 1. Install dependencies
npm ci

# 2. Set up environment configuration
cp .env.example .env.local
# (Keep NEXT_PUBLIC_DEMO_MODE=false)

# 3. Start local Supabase container cluster
npm run db:start

# 4. Apply SQL migrations and execute idempotent seed
npm run db:reset

# 5. Idempotently sync statutory rules registry from rules/*.json
npm run db:seed:rules

# 6. (Optional) Seed 12 synthetic SME client businesses
npm run db:seed:clients

# 7. Start Next.js development server
npm run dev
```

#### Local Infrastructure Services:
- **Application Web**: [http://localhost:3000](http://localhost:3000)
- **Supabase API Gateway**: `http://127.0.0.1:54321`
- **Supabase Studio (DB Browser)**: [http://localhost:54323](http://localhost:54323)
- **Mailpit (Local Auth Email Inbucket)**: [http://localhost:54324](http://localhost:54324)

To preview on a mobile device on the same local network:
```bash
npm run dev -- --hostname 0.0.0.0
```

---

## Running Verification & Quality Checks

Run the project verification suite to validate type safety, schema parity, test integrity, and design system tokens:

```bash
# 1. Run full Vitest test suite (104 test files | 1434 unit & workflow tests)
npm test

# 2. TypeScript typecheck (tsc --noEmit)
npm run typecheck

# 3. ESLint static analysis
npm run lint

# 4. Check semantic CSS design token compliance (verifies zero hardcoded hex/rgb/hsl colors)
npm run check-tokens

# 5. Verify SQL migrations match TypeScript domain contracts
npm run check:schema

# 6. Compile Next.js 16 production build with Turbopack & Cache Components
npm run build
```

### Running Synthetic Evaluation Harnesses
```bash
# Evaluates bill extraction accuracy against synthetic fixtures in eval/fake/
npm run extraction:eval

# Evaluates 4-pass reconciliation against 560 synthetic test fixtures
npm run recon:eval
```

---

## Environment Variables Reference

All environment variables consumed across [`src/lib/env.ts`](src/lib/env.ts), [`src/config/site.ts`](src/config/site.ts), and [`scripts/`](scripts/):

| Variable | Default / Example | Required | Purpose |
|---|---|---|---|
| `NODE_ENV` | `development` | Yes | Runtime environment (`development`, `production`, `test`). Demo mode is strictly disabled in `production`. |
| `NEXT_PUBLIC_DEMO_MODE` | `false` | No | When `true` (in non-production), enables offline demo session & mock fixtures in `/app*` and `/portal*`. |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` | No | Public base URL used for email redirects and dev CLI utilities. |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` | No | Canonical site origin used in metadata and SEO manifests. |
| `NEXT_PUBLIC_CONTACT_EMAIL` | `support@gstsaathi.in` | No | Support contact email rendered in legal and footer views. |
| `NEXT_PUBLIC_SUPABASE_URL` | `http://127.0.0.1:54321` | Yes (real mode) | Local or remote Supabase API URL. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | *(Local demo anon JWT)* | Yes (real mode) | Supabase public anonymous API key. |
| `SUPABASE_SERVICE_ROLE_KEY` | *(Local demo service JWT)* | Yes (workers/seeding) | Server-only service role key used by extraction workers and admin seeding scripts. |
| `EXTRACTION_PROVIDER` | `mock` | No | Vision OCR adapter: `mock` (offline default), `gemini`, or `anthropic`. |
| `EXTRACTION_MODEL` | *(empty)* | No | Optional LLM model override (e.g., `gemini-1.5-flash`, `claude-3-5-sonnet-20241022`). |
| `GEMINI_API_KEY` | *(empty)* | If `gemini` | Google Gemini Vision API key (paid enterprise/zero-data-retention tier required for real bills). |
| `ANTHROPIC_API_KEY` | *(empty)* | If `anthropic` | Anthropic Claude Vision API key (paid enterprise/zero-data-retention tier required for real bills). |
| `CRON_SECRET` | `dev-cron-secret-change-in-production` | Yes (for worker API) | Bearer secret for authenticating `POST /api/extraction/run`. |
| `EXTRACTION_DAILY_CAP` | `300` | No | Maximum automated extraction documents processed per CA firm per day. |
| `EXTRACTION_CONCURRENCY` | `3` | No | Maximum parallel extraction jobs processed per worker batch. |

---

## What Works Today vs. What Is Planned

| Capability / Module | Status | Implementation Details & Routes |
|---|---|---|
| **Accountant Auth & Client Directory** | **Implemented** | Firm signup, login, password reset, and multi-tenant client CRUD (`/app/clients`, `/app/clients/[id]`). Protected by Supabase Auth and Row Level Security. |
| **Intake Associate Role & Queue** | **Implemented** | Restricted `'intake'` firm role with air-gapped queue access at `/app/intake`. Can upload and triage scans; strictly blocked from financial and reconciliation views. |
| **Multilingual Shopkeeper Portal** | **Implemented** | Mobile-first portal (`/portal`, `/portal/bills`) with 100% key-parity message catalogs in English (`en`), Hindi (`hi`), and Marathi (`mr`). Native review tagged (`// NEEDS_NATIVE_REVIEW`). |
| **Vernacular Voice Notes Intake** | **Implemented** | 120-second audio recording with binary magic-byte validation (`webm`, `mp3`, `m4a`, `wav`). Transcripts render with mandatory `"Not verified"` status badges. |
| **Vision Extraction Pipeline** | **Implemented** | Provider-agnostic queue worker (`mock`, `gemini`, `anthropic`) with `FOR UPDATE SKIP LOCKED` atomic claiming, fallback chains, and dead-letter retry logic. |
| **14 Deterministic Validators** | **Implemented** | Evaluates Luhn mod-36 checksum, tax math, FY cutoffs, place of supply, and non-destructive GSTIN repair suggestions (`src/lib/extraction/validate/`). |
| **CA Split-Screen Review Console** | **Implemented** | Side-by-side bill review (`/app/clients/[id]/bills/[docId]`), optimistic version locking (`version`), and SHA-256 cryptographic audit logs (`audit_events`). |
| **GSTR-2B JSON & CSV Ingestion** | **Implemented** | Parses official portal JSON and CSV files (`/app/clients/[id]/gstr2b`) with recipient GSTIN validation, period deduplication, and recompute support. |
| **Outward Sales CSV Intake** | **Implemented** | Sales invoice register intake (`/app/clients/[id]/sales`) with tax split validation and Table 4 B2B / Table 9B CDNR structuring. |
| **4-Pass Deterministic Reconciliation** | **Implemented** | Evaluates Pass 1 (Exact), Pass 2 (Tolerance), Pass 3 (Period Shift), and Pass 4 (Fuzzy). Evaluated in integer paise (`src/lib/recon/`). |
| **Statutory Rules Registry** | **Implemented** | Data-driven JSON rules (`rules/*.json`) seeded into PostgreSQL `rule_params` and `gst_rate_rules` with admin dashboard at `/app/admin/rules`. |
| **Supplier Dispute Case Management** | **Implemented** | Groups reconciliation exceptions by supplier (`/app/cases`, `/app/clients/[id]/cases/[caseId]`), timeline tracking, and zero-hallucination Devanagari WhatsApp drafts. |
| **Human-in-the-Loop Statutory Exports** | **Implemented** | Generates IMS Action Sheet CSV, GSTR-1 offline JSON preview (B2B/CDNR), and Recon Summary HTML, protected by mandatory CA approval gates. |
| **Accountant Cockpit & Urgency Strip** | **Implemented** | Command cockpit (`/app`) with 6-state compliance matrix, total rupee ITC at risk, and statutory filing countdown calendar (`/app/calendar`). |
| **Empirical Accuracy Benchmarks** | **Implemented** | Automated benchmark dashboard (`/app/benchmark`) with `[SYNTHETIC DATASET]` and `[REAL MASKED DATASET]` provenance isolation and time trial stopwatch (`/app/trials`). |
| **Rule 42 / 43 Common Credit Reversals** | `PLANNED` | Automated runtime calculation of input tax reversals for mixed business and exempt supplies. |
| **Rule 37 180-Day Payment Tracker** | `PLANNED` | Automated vendor payment tracking with statutory Section 50 interest calculations for payments exceeding 180 days. |
| **Two-Way ERP Sync (Tally / Zoho)** | `PLANNED` | Direct Tally Prime XML and Zoho Books purchase register connector for bidirectional ledger sync. |
| **Form GSTR-1A Post-Filing Amendments** | `PLANNED` | Support for post-filing outward invoice amendments introduced under Notification No. 12/2024-Central Tax. |
| **Live GSTN / GSP API Auto-Filing** | `OUT OF SCOPE` | Intentionally excluded by architectural design. Return filing stays strictly human on `gst.gov.in`. |

---

## Repository Map

```text
├── docs/                         # Architectural specifications, statutory rules & QA audits
│   ├── adr/                      # Architecture Decision Records
│   ├── qa/                       # Read-only security, route-health, and honesty audits
│   ├── screenshots/              # UI screenshot gallery (01-cockpit through 06-benchmark)
│   ├── AGENT_HEADER.md           # Core engineering invariants, safety boundaries & statutory rules
│   ├── AUTH.md                   # Auth, session lifecycle, role hierarchy & route matrix
│   ├── BENCHMARK.md              # Empirical benchmarking methodology & dataset provenance
│   ├── CASES.md                  # Supplier dispute case agent & vernacular reminder spec
│   ├── COCKPIT.md                # Accountant cockpit architecture & 6-state compliance model
│   ├── DATA_MODEL.md             # PostgreSQL schema, relations & Row Level Security (RLS)
│   ├── EXPORTS.md                # Statutory exports (IMS sheet, GSTR-1 JSON preview, recon HTML)
│   ├── EXTRACTION.md             # Vision extraction pipeline, queue & 14 deterministic validators
│   ├── I18N.md                   # Multilingual i18n architecture & native review protocols
│   ├── INTAKE.md                 # Intake associate role & vernacular voice notes specification
│   ├── NEXT16_DYNAMIC.md         # Next.js 16 dynamic rendering, connection() & Suspense rules
│   ├── RECONCILIATION.md         # 4-pass deterministic matching & integer-paise ITC risk math
│   └── REVIEW.md                 # Split-screen CA review console & SHA-256 audit logging
├── eval/                         # Synthetic evaluation fixtures and benchmark outputs
│   ├── fake/                     # 12 synthetic ground-truth bill JSON fixtures
│   ├── results/                  # Benchmark execution results (rules.json, eval-recon.json)
│   └── README.md                 # Evaluation methodology documentation
├── public/                       # Static public assets, favicon, manifests
├── rules/                        # Declarative statutory GST rules & tolerances (*.json)
│   ├── gst_rates.json            # Official GST tax rate brackets and HSN classifications
│   ├── ims_rules.json            # CGST Rule 60(7) and GSTN IMS deemed acceptance rules
│   ├── plausible_rates.json      # Valid statutory tax percentage brackets
│   ├── statutory_deadlines.json  # 11th, 14th, 20th cut-offs and Rule 37 180-day parameters
│   └── tolerances.json           # Arithmetic and roundoff thresholds (₹1.00 / ₹2.00)
├── scripts/                      # Developer tooling, database seeding & evaluation CLIs
│   ├── check-bundle-secrets.mjs  # Scans .next bundles for leaked secrets/keys
│   ├── check-schema-sync.mjs     # Verifies SQL migrations match TypeScript domain types
│   ├── check-tokens.mjs          # Enforces semantic CSS token usage (disallows raw hex colors)
│   ├── cleanup-uploads.mjs       # Purges stale unconfirmed uploads from private storage
│   ├── create-judge-tenant.mjs   # Generates isolated FAKE tenant & demo credentials
│   ├── demo-reset.mjs            # Resets and re-seeds local demo database state
│   ├── dev-invite.mjs            # Generates local shop-owner portal invite links
│   ├── dev-upload.mjs            # Uploads synthetic bills for local queue testing
│   ├── eval-extraction.mjs       # Runs 12-fixture extraction eval harness
│   ├── eval-recon.mjs            # Runs 560-item reconciliation eval harness
│   ├── extraction-worker.mjs     # CLI background extraction queue worker
│   ├── seed-clients.mjs          # Seeds 12 synthetic SME client businesses
│   ├── seed-fixtures.mjs         # Seeds local database mock records
│   ├── seed-rules.mjs            # Idempotently seeds rules/*.json into PostgreSQL
│   └── smoke-test.mjs            # End-to-end multi-tenant isolation smoke test
├── src/
│   ├── app/                      # Next.js 16 App Router (Cockpit, Portal, Admin, APIs)
│   │   ├── (app)/                # Accountant firm workspace (/app/*)
│   │   ├── (auth)/               # Auth flows (/login, /signup, /invite, /reset-password)
│   │   ├── (portal)/             # Multilingual shopkeeper portal (/portal/*)
│   │   ├── api/                  # Extraction trigger routes (/api/extraction/run)
│   │   └── layout.tsx            # Root layout with tokenized CSS theme variables
│   ├── components/               # Accessible UI components (auth, cockpit, recon, voice, etc.)
│   ├── config/                   # Site metadata & branding configuration (site.ts)
│   ├── lib/                      # Core domain logic, GSTIN tools, i18n, recon matcher & Supabase
│   │   ├── domain/               # Zod schemas & TypeScript type contracts
│   │   ├── extraction/           # Normalizers, validators, confidence scorers & flag messages
│   │   ├── i18n/                 # Message catalogs (en.ts, hi.ts, mr.ts) & language resolver
│   │   ├── recon/                # 4-pass matcher, classifier, and integer-paise ITC risk engine
│   │   └── rules/                # Statutory rules registry loader and engine
│   ├── server/                   # Server-only extraction pipeline & multimodal vision adapters
│   ├── tests/                    # Vitest test suite (unit, workflow, multi-tenant isolation)
│   └── proxy.ts                  # Next.js 16 request proxy (auth routing & demo mode session)
├── supabase/
│   ├── fixtures/                 # Synthetic tenants, sample bills & test fixtures
│   ├── migrations/               # PostgreSQL schema migrations (000_base through 220_benchmark)
│   ├── tests/                    # pgTAP database tests & RLS policy verification
│   ├── config.toml               # Local Supabase CLI configuration
│   └── seed.sql                  # Idempotent local database seed
├── .env.example                  # Environment variable template
├── package.json                  # Scripts and dependencies (Next.js 16, React 19, Vitest)
└── tsconfig.json                 # TypeScript strict configuration
```

---

## License & Statutory Disclaimer

### License
This project is licensed under the **MIT License**. See the [LICENSE](LICENSE) file for details.

### Statutory Disclaimer
GST Saathi is an accounting copilot designed to assist tax professionals and business owners. It does **not** provide formal legal or tax counsel. All statutory tax return filings, classifications, and determinations must be reviewed and executed by a certified Chartered Accountant or authorized tax practitioner in compliance with the provisions of the Central Goods and Services Tax Act, 2017, State GST Acts, Integrated GST Act, and rules framed thereunder. In compliance with GSTN regulations, return filing stays strictly human on the official portal (`gst.gov.in`).
