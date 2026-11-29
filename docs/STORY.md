# GST Saathi: The Product Story, Architecture & Operational Blueprint

> **An accountant-first, IMS-first GST compliance and reconciliation copilot connecting Indian Chartered Accountants and the MSMEs they protect.**

> [!NOTE]
> **Implementation & Honesty Notice:** This document separates **Implemented** capabilities (present in `src/`, `supabase/migrations/`, `rules/`, and `scripts/`) from **`[PLANNED]`** roadmap modules, marks unmeasured field claims with `[MEASURE]`, and labels offline synthetic evaluations clearly as **synthetic fixture evals**.

---

## Table of Contents

1. [Executive Summary & The Mission](#1-executive-summary--the-mission)
2. [The Problem & Field Reality](#2-the-problem--field-reality)
   - [2.1 The Daily Chaos of Indian SME Tax Compliance](#21-the-daily-chaos-of-indian-sme-tax-compliance)
   - [2.2 How Mismatches Erode SME Working Capital](#22-how-mismatches-erode-sme-working-capital)
   - [2.3 The Invoice Management System (IMS) Paradigm Shift](#23-the-invoice-management-system-ims-paradigm-shift)
3. [The User Personas & Role Architecture](#3-the-user-personas--role-architecture)
   - [3.1 Role 1: Owner (Shopkeeper / SME Merchant)](#31-role-1-owner-shopkeeper--sme-merchant)
   - [3.2 Role 2: Intake Associate (CA Firm Staff)](#32-role-2-intake-associate-ca-firm-staff)
   - [3.3 Role 3: Chartered Accountant / Firm Admin (Fiduciary Authority)](#33-role-3-chartered-accountant--firm-admin-fiduciary-authority)
4. [Implementation Truth Matrix & Core Architectural Modules (`M1`–`M9`)](#4-implementation-truth-matrix--core-architectural-modules-m1m9)
   - [4.0 Implementation Status Summary](#40-implementation-status-summary)
   - [4.1 Module M1: Multi-Pass Reconciliation Engine (IMPLEMENTED — Core & DB RPCs)](#41-module-m1-multi-pass-reconciliation-engine-implemented--core--db-rpcs)
   - [4.2 Module M2: IMS Classifier & Statutory Rules Registry (IMPLEMENTED — Core & Rules Registry)](#42-module-m2-ims-classifier--statutory-rules-registry-implemented--core--rules-registry)
   - [4.3 Module M3: ITC at Risk Calculator (IMPLEMENTED — Core; Rule 37 / Rule 42/43 / Sec 17(5) PLANNED)](#43-module-m3-itc-at-risk-calculator-implemented--core-rule-37--rule-4243--sec-175-planned)
   - [4.4 Module M4: Minimal Case Agent & Supplier Dispute Lifecycle (IMPLEMENTED — Core, State Machine & DB RPCs)](#44-module-m4-minimal-case-agent--supplier-dispute-lifecycle-implemented--core-state-machine--db-rpcs)
   - [4.5 Module M5: Approval Gate & Cryptographic Audit Log (PARTIAL — Invoice/Recon Audit Implemented; Return Modal `[PLANNED]`)](#45-module-m5-approval-gate--cryptographic-audit-log-partial--invoicerecon-audit-implemented-return-modal-planned)
   - [4.6 Module M6: Vernacular Reminder Drafts & WhatsApp Action (IMPLEMENTED — Text Only; Voice Non-Goal)](#46-module-m6-vernacular-reminder-drafts--whatsapp-action-implemented--text-only-voice-non-goal)
   - [4.7 Module M7: Return & Accounting Exports — GSTR-1, GSTR-3B, Excel & Tally Prime (`[PLANNED]`)](#47-module-m7-return--accounting-exports-gstr-1-gstr-3b-excel--tally-prime-planned)
   - [4.8 Module M8: CA Firm Cockpit & Filing Calendar (PARTIAL — Workspace Shell Implemented; Cross-Client KPIs & Calendar `[PLANNED]`)](#48-module-m8-ca-firm-cockpit--filing-calendar-partial--workspace-shell-implemented-cross-client-kpis--calendar-planned)
   - [4.9 Module M9: Operational Benchmark & Synthetic Eval Harness (PARTIAL — CLI Synthetic Evals Implemented; Web UI `/benchmark` `[PLANNED]`)](#49-module-m9-operational-benchmark--synthetic-eval-harness-partial--cli-synthetic-evals-implemented-web-ui-benchmark-planned)
5. [Explicit Non-Goals (Deliberately Out of Scope)](#5-explicit-non-goals-deliberately-out-of-scope)
6. [The End-to-End Monthly Compliance Lifecycle](#6-the-end-to-end-monthly-compliance-lifecycle)
7. [Security, Tenancy Isolation & Statutory Defense](#7-security-tenancy-isolation--statutory-defense)

---

## 1. Executive Summary & The Mission

For large enterprises with dedicated ERP teams, Goods and Services Tax (GST) compliance is a structured data pipeline. For India's Micro, Small, and Medium Enterprises (MSMEs)—kirana stores, stationery shops, hardware dealers, and regional traders—compliance runs on paper bills, thermal receipts, and last-minute WhatsApp forwards.

On the other side sits the practicing Chartered Accountant (CA) or Tax Return Preparer managing dozens of SME client GSTINs (`[MEASURE: typical client GSTIN count per firm]`). Between the 11th and the 20th of each month, CA firms sort through blurry receipt photos, reconcile supplier uploads against GSTR-2B spreadsheets, and track missing tax credits before statutory filing deadlines.

**GST Saathi** is an **accountant-first, IMS-first GST compliance and reconciliation platform** designed to bridge small retail merchants and their accounting professionals:
- **Implemented today (Offline/Mock/DB-Ready)**: A multi-tenant Next.js 16 + Supabase workspace covering shop-owner mobile bill uploads (`SHA-256` deduplication + client-side image downscaling), Vision OCR extraction (`mock` provider locally; `gemini` and `anthropic` HTTP adapters untested live against paid APIs) with deterministic validation flags, split-screen accountant bill review with optimistic locking, a data-driven statutory rules registry (`rules/*.json` + DB), GSTR-2B JSON/CSV import (tested on synthetic fixtures only; `TODO(CA-VERIFY)`), deterministic 4-pass reconciliation (`P1 Exact -> P2 Tolerance -> P3 Period Shift -> P4 Fuzzy`), IMS action suggestions with rule citations, and integer-paise ITC-at-risk calculation.
- **Strictly preserved boundaries**: Return filing stays **strictly human** on `gst.gov.in`, there is **no live GSTN/GSP integration**, AI only reads/structures bill text while deterministic application code computes every tax figure, and critical human approvals emit append-only `audit_events` rows with `SHA-256` payload hashes.

---

## 2. The Problem & Field Reality

### 2.1 The Daily Chaos of Indian SME Tax Compliance

```
+-----------------------------------------------------------------------------------+
|                            THE FIELD REALITY CHASM                                |
+-----------------------------------------------------------------------------------+
|  THE SMALL MERCHANT (Retail / MSME)       |  THE CHARTERED ACCOUNTANT (CA Firm)   |
|  - Thermal receipts & carbon-copy bills   |  - Manages [MEASURE] client GSTINs    |
|  - Bulk hand-offs right before the 20th   |  - Downloads GSTR-2B JSON/CSV dumps   |
|  - Supplier bills with GSTIN typos        |  - Manual spreadsheet reconciliation    |
|  - Uncertainty on monthly cash tax due    |  - Department ASMT-10 mismatch risk   |
+-----------------------------------------------------------------------------------+
```

1. **Physical Ingestion Friction**: Purchase invoices arrive as thermal receipts, handwritten counter slips, folded transport consignment notes (*biltis*), and WhatsApp photos rather than clean EDI feeds.
2. **Last-Minute Filing Crunch**: Books and bills often reach the CA office days before the GSTR-3B deadline on the 20th, forcing manual re-keying by junior staff.
3. **Supplier Reporting Errors**: Suppliers transpose digits in a buyer's 15-character GSTIN, misclassify IGST vs CGST+SGST, omit invoice prefixes, or delay GSTR-1 filing—blocking Input Tax Credit (ITC) for the buyer.

### 2.2 How Mismatches Erode SME Working Capital

For small retail merchants operating on thin margins (`[MEASURE: baseline SME gross margin %]`), GST mismatches create direct working-capital strain (`[MEASURE: annual SME net profit impact %]`):

1. **Blocked Input Tax Credit (`[MEASURE: average annual ITC leakage per client]`)**:
   Under **Section 16(2)(aa) of the CGST Act**, a recipient cannot claim ITC unless the supplier furnishes the invoice in Form GSTR-1/IFF and it appears in Form GSTR-2B. If a supplier fails to file by the 11th, the buyer must fund the tax gap in cash when filing GSTR-3B on the 20th until the supplier rectifies the filing—or risk losing the credit permanently after the **Section 16(4)** statutory cutoff.
2. **Statutory Interest & Late Fees (`[MEASURE: average annual penalty/interest overhead]`)**:
   - Wrongful ITC availment or delayed net tax payment attracts **Interest under Section 50**.
   - Delayed returns attract daily late fees under **Section 47**.
   - Unpaid supplier invoices crossing 180 days trigger mandatory reversal under **Rule 37** with **Interest under Section 50**.
3. **Manual Compliance & Notice Overhead (`[MEASURE: ASMT-10 notice exposure & defense cost]`)**:
   Last-minute data entry and unreviewed GSTR-2B discrepancies increase exposure to scrutiny notices (e.g., Form ASMT-10 / DRC-01A).

### 2.3 The Invoice Management System (IMS) Paradigm Shift

Under GSTN's **Invoice Management System (IMS)**, inward supplies reported by suppliers flow through an interactive inbox where recipients can mark invoices as **Accept**, **Reject**, or **Pending** prior to GSTR-2B generation on the 14th.

```mermaid
stateDiagram-v2
    [*] --> InwardInvoiceUploaded: Supplier Files GSTR-1 / IFF / GSTR-1A
    
    InwardInvoiceUploaded --> ReviewWindow: Available in Recipient IMS Inbox (1st to 13th)
    
    state ReviewWindow {
        [*] --> PendingDecision
        PendingDecision --> ExplicitAccept: Buyer Marks "Accept"
        PendingDecision --> ExplicitReject: Buyer Marks "Reject"
        PendingDecision --> ExplicitPending: Buyer Marks "Pending"
        PendingDecision --> AutoAcceptedOn14th: NO ACTION TAKEN BY 14th GENERATION
    }
    
    ExplicitAccept --> IncludedIn2B: ITC Flows into GSTR-2B
    AutoAcceptedOn14th --> IncludedIn2B: Treated as Accepted on 14th
    ExplicitReject --> ExcludedFrom2B: Excluded from GSTR-2B; Supplier Notified
    ExplicitPending --> RolledOver: Deferred to Future Periods (Subject to Caps)
    
    IncludedIn2B --> GSTR2BGenerated: GSTR-2B Generated on 14th
    ExcludedFrom2B --> GSTR2BGenerated
    RolledOver --> GSTR2BGenerated

    GSTR2BGenerated --> ActionAfter14th: Action Modified After 14th
    ActionAfter14th --> ManualRecomputeRequired: Requires Manual "Recompute GSTR-2B" on Portal
    ManualRecomputeRequired --> FinalGSTR3B: Updated ITC for GSTR-3B
```

#### The 14th Cutoff Rule
The operational rule governing GST Saathi's IMS-first design is:
> **"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."**

If an erroneous, duplicate, or unreceived supplier invoice sits unreviewed when GSTR-2B is generated on the 14th, it is treated as accepted—forcing post-14th manual portal actions and a *"Recompute GSTR-2B"* cycle before GSTR-3B filing. GST Saathi puts inward reconciliation and IMS classification at the start of the workflow so accountants can triage exceptions systematically.

---

## 3. The User Personas & Role Architecture

GST Saathi separates responsibilities across the **Shop Owner** (`/portal`, `/portal/bills`), **CA Firm Staff** (`/app`, `/app/clients/*`), and **Firm Admin / Platform Admin** (`/app/admin/rules`).

### 3.1 Role 1: Owner (Shopkeeper / SME Merchant)
- **Implemented Today (`/portal`, `/portal/bills`)**:
  - Passwordless email / invite-token onboarding (`/invite/[token]`, `/login`) and multi-business switcher (`requireClientAccess()`).
  - Mobile-first (`375px` baseline, `48px × 48px` tap targets, strictly Light Theme) bill capture and PDF/image upload (`UploadPanel` with client-side JPEG downscaling, offline queue, `SHA-256` deduplication, 10 MB / 4-MIME enforcement).
  - Plain-English bill status counters (`Total sent`, `Checked`, `Being read`, `Needs a look`) and photo resend modal (`OwnerPhotoResendModal`) when the CA flags an unreadable scan.
- **`[PLANNED]`**:
  - Plain-language monthly ITC protected / cash tax payable summary card and one-click PMT-06 challan summary view.
  - Full Hindi (`hi`) and Marathi (`mr`) UI localization of `/portal` screens (currently `clients.language` persists `'en' | 'hi' | 'mr'` in DB, while portal copy is English-only).

### 3.2 Role 2: Intake Associate (CA Firm Staff)
- **Implemented Today (`/app/clients/[id]/bills`, `/app/clients/[id]/bills/[docId]`)**:
  - Client purchase bills queue with status badges (`Pending review`, `Matched`, `Action required`, `Rejected`, `Accepted`).
  - Split-screen review workspace (`ReviewWorkspace`) with zoomable/rotatable raw document preview on the left and structured extracted fields + line items on the right (`LineItemsEditor`, `ApproveBar`, `ConfidenceChip`, `ValidationFlags`).
  - Keyboard shortcuts (`Ctrl+Enter` / `Cmd+Enter` approve, `N` next bill), low-confidence highlighting, and optimistic-lock version verification.

### 3.3 Role 3: Chartered Accountant / Firm Admin (Fiduciary Authority)
- **Implemented Today (`/app`, `/app/clients/*`, `/app/clients/[id]/gstr2b`, `/app/clients/[id]/reconciliation`)**:
  - Client creation/editing (`/app/clients/new`, `/app/clients/[id]/edit`) with automatic GSTIN state detection and Shop Owner invite links (`OwnerAccess` with Copy Link and WhatsApp onboarding share).
  - GSTR-2B JSON/CSV import (`Gstr2bUploadCard`, duplicate-upload detection, normalized record storage).
  - Deterministic 4-pass reconciliation trigger (`startReconciliationRun`), IMS 14th countdown banner (`ImsCountdownBanner`), supplier reliability summary (`SupplierReliabilityPanel`), ITC-at-risk breakdown, and human decision overrides (`DecisionButtons`: accept / dispute / ignore).
- **`[PLANNED]`**:
  - Multi-client firm-wide KPI cockpit & filing calendar (`/app/calendar`, cross-client ITC exposure radar), supplier dispute case manager (`/cases`), vernacular supplier chasers, pre-filing return approval modal, and GSTR-1/3B/Tally/Excel exports (`/app/clients/[id]/returns` currently displays `<ComingNext />`).

---

## 4. Implementation Truth Matrix & Core Architectural Modules (`M1`–`M9`)

### 4.0 Implementation Status Summary

| Module | Current Status | What Exists in Repo Today | What Is `[PLANNED]` / Caveat |
|---|---|---|---|
| **Intake & Upload** | **IMPLEMENTED** | `/portal`, `/portal/bills`, `src/lib/uploads/*` (downscaling, `SHA-256`, 10 MB / 4-MIME limits, offline queue) | Live storage requires running Supabase; Demo Mode operates pre-upload/mocked |
| **OCR Extraction** | **IMPLEMENTED (Mock Verified; Paid APIs Untested Live)** | `src/server/extraction/*`, `src/lib/extraction/*`, `/api/extraction/run` (`mock`, `gemini`, `anthropic` adapters) | `mock` provider verified locally; live `gemini` / `anthropic` API calls not yet executed against paid keys |
| **Bill Review** | **IMPLEMENTED (DB-Ready)** | `/app/clients/[id]/bills/[docId]`, `src/lib/review/*`, `20261101000150_review.sql` optimistic-lock RPCs + `SHA-256` audit | `npm run db:reset` / `db:test` not yet run locally (requires Docker/Postgres) |
| **Rules Registry & 2B Import** | **IMPLEMENTED (Synthetic-Only)** | `rules/*.json`, `scripts/seed-rules.mjs`, `/app/admin/rules`, `/app/clients/[id]/gstr2b`, `src/lib/gstr2b/*` | `verified_by_ca: false`; `parse-json.ts` carries `TODO(CA-VERIFY)` pending real portal GSTR-2B files |
| **M1: 4-Pass Matcher** | **IMPLEMENTED** | `src/lib/recon/matcher.ts` (`P1 Exact -> P2 Tolerance -> P3 Period Shift -> P4 Fuzzy`), `src/lib/recon/run.ts` | Live DB `run_reconciliation` RPC execution blocked locally until Docker/Supabase runs |
| **M2: IMS Classifier** | **IMPLEMENTED** | `src/lib/recon/classifier.ts`, `ImsCountdownBanner.tsx`, `/app/clients/[id]/reconciliation` | Rule registry parameters must be seeded into DB for live runs |
| **M3: ITC at Risk** | **IMPLEMENTED (Core); Statutory Add-ons `[PLANNED]`** | `src/lib/recon/itc-risk.ts` (integer paise math, credit-note handling, supplier grouping) | Rule 37 180-day aging, Rule 37A, Rule 42/43 reversal, & Sec 17(5) runtime calculators are `[PLANNED]` |
| **M4: Dispute Case FSM** | **`[PLANNED]`** | `reconciliation_results.user_decision = 'disputed'` enum & `DecisionButtons.tsx` | Full `cases`/`case_events` tables, FSM transitions, and `/cases` UI routes are `[PLANNED]` |
| **M5: Approval Gate & Audit** | **PARTIAL (`[PLANNED]` Return Gate)** | Append-only `audit_events` (`090_audit_alerts.sql`) + `SHA-256` `payload_hash` RPCs (`150_review.sql`, `170_reconciliation.sql`) | Pre-filing return checklist modal, return sealing, and audit trace viewer UI are `[PLANNED]` |
| **M6: Vernacular Chasers** | **`[PLANNED]`** | `clients.language` (`en\|hi\|mr`) DB field; English portal-invite `wa.me` link in `OwnerAccess.tsx` | Marathi/Hindi/English bill chaser templates, numeric regex verifier, and voice call scripts are `[PLANNED]` |
| **M7: Return & Accounting Exports** | **`[PLANNED]`** | SQL tables `return_drafts`, `return_periods`, `sales_invoices`, `sales_entries` (`070_sales_returns.sql`) | GSTR-1/3B JSON builders, Tally XML, Excel workbooks, and Returns UI (`<ComingNext />` today) are `[PLANNED]` |
| **M8: Firm Cockpit & Calendar** | **PARTIAL (`[PLANNED]` Cockpit Widgets)** | `/app` workspace (`Active clients` count + 3 onboarding cards); `src/lib/period.ts` due-date helpers | Cross-client ITC exposure cards, filing funnel, and `/app/calendar` route are `[PLANNED]` |
| **M9: Benchmark & Evals** | **PARTIAL (`[PLANNED]` Web UI)** | CLI harnesses `npm run extraction:eval` (`mock`, 12 fixtures) and `npm run recon:eval` (560 synthetic items) | Dedicated `/benchmark` web UI route and 50+ real-bill throughput harness are `[PLANNED]` |

---

### 4.1 Module M1: Multi-Pass Reconciliation Engine (IMPLEMENTED — Core & DB RPCs)

Reconciliation between internal approved purchase invoices (`invoices`) and government GSTR-2B inward records (`gstr2b_records`) runs in `src/lib/recon/matcher.ts` via a **deterministic 4-pass sequential matching algorithm** executed in this exact code order:

```mermaid
flowchart TD
    Start([Approved Books Invoices + GSTR-2B Records]) --> P1[Pass 1: Exact Match]
    
    P1 -->|Matched: diff < ₹0.01, same FY, non-adjacent| Bucket1[Status = 'matched', match_pass = 1]
    P1 -->|Unmatched Residue| P2[Pass 2: Value Tolerance Match]
    
    P2 -->|Matched within taxable & tax tolerance| Bucket2[Status = 'matched', match_pass = 2]
    P2 -->|Matched GSTIN + Inv# + FY, exceeds tolerance| Bucket2b[Status = 'mismatch', match_pass = 2]
    P2 -->|Unmatched Residue| P3[Pass 3: Period Shift Match]
    
    P3 -->|Matched in adjacent period within tolerance| Bucket3[Status = 'period_shift', match_pass = 3]
    P3 -->|Unmatched Residue| P4[Pass 4: Fuzzy Match]
    
    P4 -->|Same GSTIN, within tolerance, ±7 days, edit dist <= 2| Bucket4[Status = 'fuzzy_match', match_pass = 4]
    P4 -->|Unmatched Residue| ResidualAnalysis{Residual Buckets}
    
    ResidualAnalysis -->|In Books, Absent in 2B| B5[Status = 'missing_in_2b': ITC at Risk]
    ResidualAnalysis -->|In 2B, Absent in Books| B6[Status = 'missing_in_books': Review Required]
```

#### Actual Pass Order & Criteria (`src/lib/recon/matcher.ts`)
1. **Pass 1 (`P1`): Exact Match (`match_pass = 1`)**
   - **Criteria**: Same normalized 15-character Supplier GSTIN + normalized Invoice Number (`normalizeInvoiceNo`) + same Indian Financial Year (`April–March`) + non-adjacent period + `|taxable_diff| < 0.01` and `|total_tax_diff| < 0.01`.
2. **Pass 2 (`P2`): Value Tolerance Match (`match_pass = 2`)**
   - **Criteria**: Same normalized Supplier GSTIN + normalized Invoice Number + same Financial Year + non-adjacent period.
   - **Outcome**: If `|taxable_diff| <= taxableTolerance` and `|total_tax_diff| <= taxTolerance` (default `₹1.00`, configured via `rules/tolerances.json`), marks `'matched'`; otherwise flags `'mismatch'` with exact head-wise diffs (`cgst_diff`, `sgst_diff`, `igst_diff`, `cess_diff`).
3. **Pass 3 (`P3`): Period Shift Match (`match_pass = 3`)**
   - **Criteria**: Same normalized Supplier GSTIN + normalized Invoice Number + same Financial Year + adjacent return period (`isAdjacentPeriod`) + within taxable and tax tolerances.
   - **Outcome**: Marks `'period_shift'` when an invoice dated in one month is reported by the supplier in the adjacent return period.
4. **Pass 4 (`P4`): Fuzzy Match (`match_pass = 4`)**
   - **Criteria**: Same normalized Supplier GSTIN + within taxable and tax tolerances + invoice date within `±7 days` + Levenshtein edit distance `<= 2` (checked on both normalized and raw uppercase invoice numbers).
   - **Outcome**: Marks `'fuzzy_match'` to surface minor clerical typos (e.g., `O` vs `0`) for accountant verification.

#### Residual Categories
- **`missing_in_2b`**: Approved books invoice absent from GSTR-2B; feeds directly into ITC-at-Risk calculation.
- **`missing_in_books`**: Record present in GSTR-2B without a matching purchase invoice in books; flagged for receipt confirmation before IMS acceptance.

---

### 4.2 Module M2: IMS Classifier & Statutory Rules Registry (IMPLEMENTED — Core & Rules Registry)

The M2 Classifier (`src/lib/recon/classifier.ts`) maps each reconciliation result into an advisory IMS action (`accept`, `reject`, `pending`, or `none`) paired with a plain-English rationale, rule ID, statutory citation, and credit-note pending deadline (`calculatePendingDeadline`). Statutory thresholds live outside application logic in `rules/*.json` (`gst_rates.json`, `ims_rules.json`, `plausible_rates.json`, `statutory_deadlines.json`, `tolerances.json`) and are seeded into `rule_params` and `gst_rate_rules` via `scripts/seed-rules.mjs` (currently flagged `verified_by_ca: false` pending formal CA review).

| Scenario / Match Outcome | Classifier Output | Primary Statutory Citation |
|---|---|---|
| **Probable Duplicate in Books** (same supplier + normalized inv# in books, `missing_in_2b`) | **`reject`** | Rule / Section citation + `Interest under Section 50` |
| **Credit Note / CDNR** | **`pending`** (with deadline) | 1 tax period (monthly) or 1 quarter (QRMP) pending cap |
| **Matched / Fuzzy Matched** | **`accept`** | Section 16(2) / statutory tolerance registry |
| **Period Shift** | **`accept`** | Adjacent-period timing verification; 14th IMS deemed acceptance rule |
| **Amount Mismatch** (beyond tolerance) | **`pending`** | Difference breakdown shown; verify invoice or request GSTR-1A amendment |
| **Missing in Books** (in GSTR-2B only) | **`pending`** | Section 16(2)(b) + *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th"* |
| **Missing in 2B** (in books only) | **`none`** (ITC at Risk) | Section 16(2)(aa) CGST Act, 2017 |

---

### 4.3 Module M3: ITC at Risk Calculator (IMPLEMENTED — Core; Rule 37 / Rule 42/43 / Sec 17(5) `[PLANNED]`)

The M3 calculator (`src/lib/recon/itc-risk.ts`) computes exact rupee exposure in **integer paise** (`toPaise`, `toRupees`, `formatRupees`) to eliminate floating-point drift, with signed credit-note normalization (`getSignedTaxPaise`):
- **`missing_in_2b` (regular invoices)**: Full positive tax (`CGST + SGST + IGST + Cess`) is added to `missing_in_2b_risk`. Credit notes clamp to `0` so they never inflate positive risk.
- **`mismatch` items**: Adds positive excess (`booksTaxPaise - recTaxPaise`) to `mismatch_risk` when GSTR-2B reports less tax than books.
- **Per-Supplier Grouping**: Aggregates `by_supplier` exposure and exact `invoice_ids` for every rupee of risk.

#### `[PLANNED]` Statutory Sub-Engines
- **Rule 37 (180-Day Payment Aging)** & **Rule 37A (Supplier GSTR-3B Non-Filing)**: Parameters exist in `rules/statutory_deadlines.json`, but automated 150-day warnings, 180-day reversal staging, and `Interest under Section 50` calculators are **`[PLANNED]`**.
- **Rule 42/43 (Mixed Taxable/Exempt Proportional Reversal)** & **Section 17(5) (Blocked Credits Runtime Calculator)**: Not yet implemented in `src/` (**`[PLANNED]`**).

---

### 4.4 Module M4: Minimal Case Agent & Supplier Dispute Lifecycle (IMPLEMENTED — Core, State Machine & DB RPCs)

> [!NOTE]
> **Status: IMPLEMENTED.** Groups unresolved inward reconciliation exceptions (`missing_in_2b` and `mismatch`) by supplier and period into trackable dispute cases. Backed by dedicated tables (`cases`, `case_items`, `case_events`, `draft_actions` in [`supabase/migrations/20261101000181_cases.sql`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000181_cases.sql)), a pure deterministic state machine ([`src/lib/cases/state-machine.ts`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/cases/state-machine.ts)), stored procedures (`open_cases_from_run`, `approve_draft`, `mark_sent`, `close_case`), and firm staff UI (`/app/cases`, `/app/clients/[id]/cases`, `/app/clients/[id]/cases/[caseId]`).

Lifecycle:
`open -> awaiting_supplier (+3d follow-up) -> resolved / abandoned`.
- Code opens cases idempotently per `(client_id, supplier_id, period_fp)`.
- Human accountant explicitly approves drafts and marks them sent.
- Append-only `case_events` ledger records all code and human actions immutably via database triggers.

---

### 4.5 Module M5: Approval Gate & Cryptographic Audit Log (PARTIAL — Invoice/Recon Audit Implemented; Return Modal `[PLANNED]`)

- **Implemented Today**:
  - `public.audit_events` table (`supabase/migrations/20261101000090_audit_alerts.sql`) enforced as append-only via database triggers rejecting `UPDATE` and `DELETE`.
  - Invoice review RPCs (`approve_invoice`, `reject_invoice`, `save_invoice_edits` in `20261101000150_review.sql`) and reconciliation RPCs (`run_reconciliation`, `set_user_decision` in `20261101000170_reconciliation.sql`) compute canonical `SHA-256` `payload_hash` digests on mutations.
  - Optimistic concurrency version locking on invoice approval/edits (`invoices.version` / `OPTIMISTIC_LOCK_CONFLICT`).
- **`[PLANNED]`**:
  - Pre-Filing Return Approval Checklist Modal (`PreFilingModal`) gating return generation.
  - Return-pack cryptographic sealing and dedicated audit-trace inspection UI.

---

### 4.6 Module M6: Vernacular Reminder Drafts & WhatsApp Action (IMPLEMENTED — Text Only; Voice Non-Goal)

> [!NOTE]
> **Status: IMPLEMENTED (Text/WhatsApp Only; Voice Non-Goal).** Deterministic, unhallucinated reminder templates in **English (`en`)**, **Hindi (`hi`)**, and **Marathi (`mr`)** ([`src/lib/cases/templates/`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/cases/templates/)).
> - **Zero LLM Math & Zero Hallucinated Numbers**: Deterministic text verifier ([`src/lib/cases/verify-text.ts`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/cases/verify-text.ts)) normalizes Devanagari numerals and rejects any ungrounded invoice numbers, dates, amounts, or prohibited interest rates.
> - **Statutory Rules Compliance**: Enforces exact phrases: *"Interest under Section 50"* and *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."*
> - **Cryptographic Approval Gate**: Staff approval requires bit-for-bit SHA-256 `payload_hash` verification before sending.
> - **WhatsApp Action**: Prefilled `wa.me` click-to-chat link with manual "Mark as Sent" transitioning the case to `awaiting_supplier` and scheduling follow-up for +3 days.
> - **Non-Goals Honored**: Auto-sending and voice synthesis/calling are strictly excluded from product scope.

---

### 4.7 Module M7: Return & Accounting Exports — GSTR-1, GSTR-3B, Excel & Tally Prime (`[PLANNED]`)

> [!IMPORTANT]
> **Status: `[PLANNED]`.** Database schema tables (`return_drafts`, `return_periods`, `sales_invoices`, `sales_entries` in `20261101000070_sales_returns.sql`) exist, while the client **Returns** tab (`src/components/clients/DetailTabs.tsx`) currently displays `<ComingNext title="Draft GSTR-1 and GSTR-3B returns" />`. GSTR-1/GSTR-3B offline JSON builders, Tally Prime XML exporters, Excel audit workbooks, and Sales CSV import/UI are **`[PLANNED]`** and have not yet been tested against the official GSTN offline utility.

---

### 4.8 Module M8: CA Firm Cockpit & Filing Calendar (PARTIAL — Workspace Shell Implemented; Cross-Client KPIs & Calendar `[PLANNED]`)

- **Implemented Today**:
  - `/app` (`src/app/(app)/app/page.tsx`) displays `Active clients` count (`getClientCounts()`) and 3-step onboarding cards.
  - `/app/clients` provides client directory search, filtering, and pagination (`12` synthetic clients in Demo Mode via `src/lib/auth/dev-mock.ts`).
  - Per-client `ImsCountdownBanner` and `SupplierReliabilityPanel` render inside `/app/clients/[id]/reconciliation`, and `src/lib/period.ts` provides due-date helpers (`getGstr1DueDate`, `getGstr3bDueDate`, `getGstr2bGenerationDate`).
- **`[PLANNED]`**:
  - Cross-client firm-wide ITC exposure cards, filing stage kanban/funnel, high-risk supplier radar across clients, and `/app/calendar`.

---

### 4.9 Module M9: Operational Benchmark & Synthetic Eval Harness (PARTIAL — CLI Synthetic Evals Implemented; Web UI `/benchmark` `[PLANNED]`)

> [!CAUTION]
> All real-world time-savings, throughput, and ITC-recovery benchmarks remain **`[MEASURE]`** until field pilots run. Only **synthetic CLI fixture evaluations** have been executed in this repository (`eval/results/eval-extraction.json` and `eval/results/eval-recon.json`).

#### A. Actually Measured Synthetic Fixture Evals (CLI Scripts Importing Real `src/` Modules)

| Eval Suite | Command | Dataset & Provider | Measured Results (Synthetic Only) | Caveats |
|---|---|---|---|---|
| **Synthetic Extraction Eval** (`eval/results/eval-extraction.json`) | `npm run extraction:eval` (`scripts/eval-extraction.mjs`) | **12 synthetic bills** (`eval/fake/*.json`), `provider: "mock"` | **`39 ms`** total (local run); **`98.33%`** normalized field match (`11/12` supplier GSTIN exact, `12/12` invoice no/date/taxable/total); **`75%`** routing accuracy (`9/12` status matches); **`0%`** silent errors; simulated token estimate `₹0.0363/bill` | Runs `mock` fixture outputs through real `src/lib/extraction/*` & `src/server/extraction/*` normalization/validation; **not** live Gemini/Anthropic OCR on real paper scans |
| **Synthetic Reconciliation Eval** (`eval/results/eval-recon.json`) | `npm run recon:eval` (`scripts/eval-recon.mjs`) | **560 synthetic ground-truth items** (`535` purchase invoices vs `520` GSTR-2B records, incl. 10 synthetic `period_shift` items) | **`123 ms`** total (local run); micro & macro **P/R/F1 = `1.00`** (`560 TP, 0 FP, 0 FN`); **`₹52,200.00`** ITC at risk across `40` invoices | Executes real `src/lib/recon/{matcher,classifier,itc-risk}.ts` + `src/lib/rules/*` in memory on synthetic fixtures; **not** end-to-end PostgreSQL throughput or real portal GSTR-2B data |
| **Unit & Integration Test Suite** | `npm test` (`vitest run`) | Mocked Supabase & LLM `fetch` | **65/69 files passed (`4` real-DB files skipped), 864/868 tests passed (`4` skipped, `0` failed)** | PostgreSQL pgTAP suite (`npm run db:test`, 541 planned assertions across 11 files) is **`NOT RUN`** locally when Docker/Supabase is absent |

#### B. Unmeasured Operational Metrics (`[MEASURE]` — Field Study Pending)

| Metric Dimension | Traditional Manual Baseline | GST Saathi Target / Observed Field Metric |
|---|---|---|
| Time Spent per Client Month | `[MEASURE: baseline manual hours per client]` | `[MEASURE: GST Saathi minutes per client]` |
| End-to-End DB Invoice Reconciliation Throughput | `[MEASURE: manual spreadsheet invoices/hr]` | `[MEASURE: end-to-end DB invoices/min]` |
| Average Annual ITC Leakage per Client | `[MEASURE: baseline annual ITC leakage ₹]` | `[MEASURE: post-adoption residual leakage ₹]` |
| Real-World OCR & Recon Accuracy | `[MEASURE: baseline manual error rate %]` | `[MEASURE: real-bill field accuracy %]` |
| ASMT-10 Notice Exposure Rate | `[MEASURE: baseline ASMT-10 rate %]` | `[MEASURE: post-adoption notice rate %]` |
| Web UI `/benchmark` Route | N/A | **`[PLANNED]`** (not yet implemented under `src/app/`) |

---

## 5. Explicit Non-Goals (Deliberately Out of Scope)

To maintain regulatory safety and clear professional boundaries, GST Saathi permanently excludes:

1. **No Auto-Filing Without Human Verification**: Returns are never submitted automatically to `gst.gov.in`; accountants file manually using DSC or EVC.
2. **No Portal Credential Storage or CAPTCHA Bypassing**: Never collects GST portal passwords or automates government logins.
3. **No Live GSP or Direct GSTN API Dependencies**: Operates via offline portal JSON/CSV file imports and human-verified downloads (`src/lib/adapters/gstin-verifier.ts` is offline-only).
4. **No Full Bookkeeping or General Ledger ERP**: Focuses on bill intake, OCR review, GSTR-2B reconciliation, and IMS preparation rather than balance sheets or P&L ledgers.
5. **No Tax Rate Guessing from Raw UPI SMS**: GST rates must come from verified invoices/HSN rules, never guessed from bank payment alerts.
6. **No Credit Scoring or Loan Brokering**: Does not generate credit scores or share merchant financial data with lenders.
7. **No Legal Notice Drafting or Appellate Litigation**: Generates audit records to support CAs, never legal briefs or tribunal representation.

---

## 6. The End-to-End Monthly Compliance Lifecycle

The diagram below distinguishes **implemented** workflow stages from **`[PLANNED]`** stages across a monthly cycle:

```mermaid
sequenceDiagram
    autonumber
    actor Owner as Shopkeeper (/portal/bills)
    actor Staff as CA Staff (/app/clients/[id]/bills)
    actor CA as CA Partner (/app/clients/[id]/reconciliation)
    participant Saathi as GST Saathi Engine
    actor Vendor as Supplier Accountant
    actor Portal as GST Portal (gst.gov.in)

    Note over Owner,Portal: PHASE 1: PROGRESSIVE INTAKE & REVIEW (IMPLEMENTED)
    Owner->>Saathi: Uploads purchase bills (downscaled + SHA-256 hashed)
    Saathi->>Saathi: Runs extraction (mock locally; Gemini/Anthropic adapters) + deterministic flags
    Staff->>Saathi: Reviews split-screen OCR workbench; edits & approves (optimistic lock + SHA-256 audit)

    Note over Owner,Portal: PHASE 2: GSTR-2B IMPORT & 4-PASS RECONCILIATION (IMPLEMENTED; SYNTHETIC-VERIFIED)
    Vendor->>Portal: Suppliers file GSTR-1 / IFF by 11th
    CA->>Portal: Downloads GSTR-2B JSON/CSV manually
    CA->>Saathi: Imports GSTR-2B at /app/clients/[id]/gstr2b
    Saathi->>Saathi: M1 4-Pass Matcher (P1 Exact -> P2 Tolerance -> P3 Shift -> P4 Fuzzy)
    Saathi->>Saathi: M2 IMS Classifier + M3 Paise ITC-at-Risk Calculation
    Note right of CA: Rule: Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.
    CA->>Saathi: Marks human decisions (accept / dispute / ignore) with SHA-256 audit log

    Note over Owner,Portal: PHASE 3: DISPUTES, CHASERS & EXPORTS ([PLANNED])
    CA->>Saathi: [PLANNED] M4 Open Dispute Case + M6 Vernacular Chaser (Marathi/Hindi/English)
    CA-->>Vendor: [PLANNED] Sends invoice discrepancy details for GSTR-1A amendment
    CA->>Saathi: [PLANNED] M5 Pre-Filing Approval Modal + M7 GSTR-1/3B JSON & Tally XML Export

    Note over Owner,Portal: PHASE 4: HUMAN-ONLY PORTAL FILING (PERMANENT BOUNDARY)
    CA->>Portal: Logs into gst.gov.in manually, verifies & files with DSC/EVC
```

---

## 7. Security, Tenancy Isolation & Statutory Defense

1. **Row-Level Multi-Tenant Isolation (PostgreSQL RLS)**:
   Every tenant table carries `firm_id` and/or `client_id` with Row Level Security policies (`20261101000010_tenancy.sql`, hardened in `20261101000140_security_fixes.sql`) enforced via `is_firm_member()` and `has_client_access()`, plus DB-backed role checks in `src/lib/auth/roles.ts` and `src/proxy.ts`.
2. **Untrusted Input Defense**:
   OCR transcripts and uploaded bill text are treated as untrusted external inputs, validated through Zod schemas (`src/server/extraction/schema.ts`, `src/lib/gstr2b/parse-json.ts`), never interpolated into system prompts or raw SQL.
3. **AI Read-Only vs Deterministic Math**:
   LLMs only extract/structure raw text. All tax totals, normalization, 4-pass matching, and ITC-at-risk numbers are computed deterministically in TypeScript (`src/lib/recon/*`, `src/lib/money.ts`).
4. **Cryptographic Audit & Soft-Delete Retention**:
   Critical review and reconciliation actions record `audit_events` rows protected by append-only triggers (`090_audit_alerts.sql`) and `SHA-256` `payload_hash` digests (`150_review.sql`, `170_reconciliation.sql`), alongside `deleted_at` soft deletes to support **Section 36 CGST Act** 72-month record retention requirements.
