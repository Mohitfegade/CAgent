# 3-Minute Fast Track Evaluation Guide for Judges

> **GST Saathi — Accountant-First GST Copilot & IMS Reconciliation Engine**  
> Built for Indian Chartered Accountants, tax practitioners, and the small retail merchants they serve.

---

## 1. Executive Summary & Evaluation Paths

GST Saathi solves the most painful bottleneck in Indian SME tax compliance: **Invoice Management System (IMS)** triage, Input Tax Credit (ITC) reconciliation against GSTR-2B, and supplier discrepancy dispute management.

To respect your evaluation time, you can evaluate the platform via **either of two paths**:

| Evaluation Path | Setup Time | Prerequisites | Best For |
|---|---|---|---|
| **Path A: Instant Offline Demo Mode** | **< 30 seconds** | Node.js v20+ (`npm install`) | Rapid evaluation of UI/UX, 6 stops, OCR review, 4-pass reconciliation, and Marathi dispute workflows without database overhead. |
| **Path B: Full Local Database Mode** | **~2 minutes** | Docker & Supabase CLI | Full audit of PostgreSQL schema, 29 migrations, Row-Level Security (RLS) policies, and dedicated Judge tenant provisioning. |

---

## 2. Path A: Zero-Dependency Instant Offline Demo Mode

GST Saathi features a dedicated **in-memory demo mode** that works completely offline with zero Docker or Supabase dependencies.

### Step 1: Verify `.env.local`
Ensure `NEXT_PUBLIC_DEMO_MODE=true` is set in your `.env.local` file (this is already pre-configured by default):
```bash
NEXT_PUBLIC_DEMO_MODE=true
```

### Step 2: Start Development Server
```bash
npm run dev
```
Open **`http://localhost:3000`** in your browser.

### Step 3: Instant Login Credentials
In Demo Mode, you can log in instantly using the demo buttons on the login page (`/login`) or with the following credentials:

- **Accountant Portal (Full CA Access)**:
  - **URL**: [`http://localhost:3000/app`](http://localhost:3000/app)
  - **Email**: `ca.demo@gstsaathi.in`
  - **Role**: `admin` (Firm Administrator)
- **Shop Owner Portal (SME Merchant View)**:
  - **URL**: [`http://localhost:3000/portal/bills`](http://localhost:3000/portal/bills)
  - **Email**: `client.demo@gstsaathi.in`
  - **Role**: `owner` (Client: Sharma General Stores)

---

## 3. Path B: Full Local Database Mode

For evaluators who wish to inspect the live PostgreSQL database, Row Level Security (RLS), and database triggers:

### Step 1: Start Local Supabase Stack
```bash
# Starts local PostgreSQL, Auth, and Storage containers
npm run db:start

# Applies all 29 database migrations & seeds core data
npm run db:reset
```

### Step 2: Generate the Isolated Judge Tenant
Run the standalone tenant generator:
```bash
node scripts/create-judge-tenant.mjs
```

This command automatically generates:
1. **Firm**: `"Judge Evaluation Practice LLP"`
2. **Accountant**: `admin` role with email `judge-ca-<random>@example.com`
3. **Client**: `"Shree Ganesh Traders (Demo)"` (GSTIN: `27AAPFU0939F1ZV`, Maharashtra, Regular scheme)
4. **Client Owner**: `owner` role with email `judge-owner-<random>@example.com`
5. **Intake Associate**: `intake` role with email `judge-intake-<random>@example.com`
6. **One-Time Secure Passwords**: Cryptographically random passwords printed to stdout (never hardcoded or committed to git).
7. **Rich Synthetic Data**:
   - 3 inward purchase bills (clean matched, discrepancy mismatch, and voice note intake).
   - GSTR-2B counterpart records (Period 102026).
   - 1 reconciliation run with mismatch and quantified ITC at risk.
   - 1 supplier dispute case with Marathi draft reminder and SHA-256 payload hash.
   - 1 Marathi voice note attached to Bill 3.

---

## 4. The 6 Exact Evaluation Stops (3-Minute Tour)

Follow these 6 stops in order to experience the end-to-end architecture:

```mermaid
flowchart LR
    Stop1["Stop 1: /app<br/>Accountant Cockpit"] --> Stop2["Stop 2: Bill Review<br/>Vision OCR & Checksum"]
    Stop2 --> Stop3["Stop 3: Reconciliation<br/>4-Pass GSTR-2B Matcher"]
    Stop3 --> Stop4["Stop 4: Dispute Cases<br/>Marathi Reminder Draft"]
    Stop4 --> Stop5["Stop 5: Shop Owner Portal<br/>Voice Note Intake"]
    Stop5 --> Stop6["Stop 6: Benchmarks<br/>Empirical Accuracy & F1"]
```

---

### STOP 1: Accountant Cockpit Overview
- **URL**: [`http://localhost:3000/app`](http://localhost:3000/app)
- **Persona**: CA / Tax Practitioner (`admin` / `staff` role)

#### What to Observe:
1. **Compliance Countdown Strip**: Real-time statutory countdown to the upcoming **14th GSTR-2B generation deadline** and subsequent **20th GSTR-3B payment deadline**.
2. **Statutory IMS Implementation Notice**: Displays the exact statutory rule:
   > *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."*
3. **Rupees at Risk Ticker (`₹XX,XXX.XX`)**: Deterministically aggregated rupee value of unfiled, mismatched, or pending invoices across the firm's client portfolio.
4. **Time Trials Capacity Card**: Displays empirical practitioner time savings (`XX hrs saved across N trials`) derived from physical time-tracking benchmarks.

---

### STOP 2: CA Split-Screen Bill Review & Vision OCR
- **Demo Mode URL**: [`http://localhost:3000/app/clients/c1000000-0000-4000-a000-000000000001/bills/doc-demo-001`](http://localhost:3000/app/clients/c1000000-0000-4000-a000-000000000001/bills/doc-demo-001)
- **Database Mode URL**: Navigate to `/app/clients`, select *Shree Ganesh Traders*, and open Bill 2.

#### What to Observe:
1. **Side-by-Side Split Workspace**: Raw scanned purchase invoice / PDF preview on the left; structured extracted fields on the right.
2. **GSTIN Checksum Validator**: Built-in Luhn mod-36 checksum validator that instantly catches corrupted characters or typo swaps in supplier GSTINs without external API calls.
3. **Statutory Flag Badges**:
   - `Section 31(1)(b)`: Flagged if recipient GSTIN is missing on B2B invoices.
   - `Notification No. 78/2020`: Flagged if line items lack statutory 4/6/8-digit HSN codes.
4. **Human-in-the-Loop Approval Gate**: Extracted data remains in `draft` or `needs_review` until explicitly confirmed by the accountant.

---

### STOP 3: 4-Pass GSTR-2B Matcher & IMS Triage
- **Demo Mode URL**: [`http://localhost:3000/app/clients/c1000000-0000-4000-a000-000000000001/reconciliation?period=102026`](http://localhost:3000/app/clients/c1000000-0000-4000-a000-000000000001/reconciliation?period=102026)
- **Database Mode URL**: Click **Reconciliation** tab under client overview for period `102026`.

#### What to Observe:
1. **4-Pass Reconciliation Engine**:
   - **Pass 1 (Exact)**: Matches GSTIN, normalized invoice number, invoice date, and total tax.
   - **Pass 2 (Fuzzy Normalization)**: Strips leading zeros, prefixes, and delimiters (`/`, `-`, `_`).
   - **Pass 3 (Period Shift)**: Catches invoices billed in prior months but uploaded late by suppliers.
   - **Pass 4 (Tax Variance)**: Identifies taxable value and tax rate rounding differences.
2. **IMS Action Triage**: Interactive `[Accept]`, `[Reject]`, and `[Pending]` action buttons with **Section 16(2)** statutory rationale chips.
3. **Immutable SHA-256 Audit Hash**: Every action logs an append-only audit event containing the SHA-256 hash of the decision payload.

---

### STOP 4: Supplier Dispute Cases & Multilingual Reminder
- **URL**: [`http://localhost:3000/app/cases`](http://localhost:3000/app/cases)
- **Persona**: CA / Staff resolving supplier discrepancies

#### What to Observe:
1. **Vendor Grouping**: Unresolved discrepancies (missing invoices, taxable value differences) are automatically grouped into a single case per supplier (e.g., *Patil Industrial Tools*).
2. **Deterministic Marathi Reminder Draft**:
   - Click into the case to view the draft reminder drafted in authentic, professional Marathi.
   - **Statutory Wording Conformance**:
     - Includes: *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."*
     - Includes: *"Interest under Section 50"* (strictly avoids fictitious fixed percentage claims like 18% or 24%).
     - Includes: `कलम 16(2) [Section 16(2)]` and `Rule 37A` statutory reversal warnings.
3. **Human Approval Gate**: Draft reminders are held in `draft_requires_approval` and cannot be dispatched or marked sent without explicit CA confirmation.

---

### STOP 5: Multilingual Shop Owner Portal
- **URL**: [`http://localhost:3000/portal/bills`](http://localhost:3000/portal/bills)
- **Persona**: Small business shop owner (`owner` role, e.g., Sharma General Stores)

#### What to Observe:
1. **Mobile-First Responsive Layout**: Optimized for 375px+ smartphones with high contrast and light theme design tokens (strictly light theme only).
2. **Accessible 48px Tap Targets**: Every button, input, and action meets the minimum 48px touch target for busy shop counters.
3. **Trilingual Switcher**: Instant switching between **English**, **हिन्दी (Hindi)**, and **मराठी (Marathi)**.
4. **Voice Note Intake**:
   - Shop owners can record audio notes explaining receipts or cash vouchers.
   - Validates **5 MB file size limit** and verifies **audio magic bytes** client-side.
5. **Plain-English / Plain-Language Notices**: Transparent guidance explaining why bills are needed without intimidating legal jargon.

---

### STOP 6: Empirical Benchmark Suite
- **URL**: [`http://localhost:3000/app/benchmark`](http://localhost:3000/app/benchmark)
- **Persona**: Evaluator / Auditor inspecting system accuracy and metrics

#### What to Observe:
1. **Raw Model vs. Post-Validator Accuracy**:
   - Compares raw LLM OCR extraction against post-validator checksum repair.
   - Demonstrates zero silent data corruption on GSTINs and tax math.
2. **Reconciliation F1 Score**: Displays precision, recall, and F1 across synthetic and real-masked test sets.
3. **Ground Truth Statutory Rule Tests**: Live verification that statutory tax rules (Section 16(2), Section 16(4), Rule 36(4), Rule 37A) evaluate with 100% deterministic accuracy.
4. **Dataset Badges**: Transparent badges clearly distinguishing `SYNTHETIC STRESS TEST` datasets from `REAL-WORLD MASKED AUDIT` fixtures.
5. **Zero Hallucinated Numbers Architecture**: Verification that all calculations are performed by deterministic code engines rather than free-form LLM arithmetic.

---

## 5. Architectural & Statutory Boundaries Reminder

When presenting or scoring GST Saathi, please note our strict architectural commitments:

1. **Return Filing Stays Strictly Human**:
   - GST Saathi drafts return packages (GSTR-1 JSON, GSTR-3B offline summaries).
   - Final return filing is **never automated**; it is executed manually by the licensed Chartered Accountant on the official portal ([`gst.gov.in`](https://www.gst.gov.in)).
2. **Simulated File-Based Integration Only**:
   - There is **no live GSTN or GSP API connection**. All imports (GSTR-2B JSON, Excel dumps) and exports operate via standard file uploads/downloads or deterministic simulation sandboxes.
3. **AI Reads & Explains Only**:
   - Language models are strictly restricted to reading documents and drafting polite communications.
   - Application code (TypeScript / PostgreSQL) deterministically computes every rupee, percentage, and tax calculation.
4. **Immutable Audit Ledger**:
   - All human approvals and IMS triage decisions are committed to an append-only audit trail verified via SHA-256 hashes.
