# Master Prompt Plan: GST Saathi Platform

A modular, 11-prompt execution roadmap (Prompt 0 through Prompt 10) detailing the complete architecture, implementation steps, and acceptance verification criteria for **GST Saathi**: the accountant-first, IMS-first GST compliance, invoice digitization, GSTR-2B reconciliation, and return preparation platform.

---

## Evolution Roadmap Summary

```mermaid
flowchart TD
    subgraph Foundation & Ingestion
        P0[Prompt 0: Context, Next.js 16 & Design Tokens] --> P1[Prompt 1: Extraction Pipeline & Providers]
        P1 --> P2[Prompt 2: Bill Review & Intake Workspace]
    end

    subgraph Statutory Rules & Reconciliation
        P2 --> P3[Prompt 3: Statutory Rules Engine & GSTR-2B / IMS Import]
        P3 --> P4[Prompt 4: Multi-Pass Reconciliation & IMS Classifier]
        P4 --> P5[Prompt 5: Case Agent & Supplier Dispute State Machine]
    end

    subgraph Exports, Cockpit & Communication
        P5 --> P6[Prompt 6: Return Exports & Sales Summary]
        P5 --> P7[Prompt 7: Firm Cockpit & ITC Exposure Dashboard]
        P5 --> P8[Prompt 8: Vernacular Chasers & Voice Scripts]
    end

    subgraph Verification, Safety & Production
        P6 & P7 & P8 --> P9[Prompt 9: Benchmark Suite, Eval Harness & Safety Fixtures]
        P9 --> P10[Prompt 10: Production Hardening & Final Submission Package]
    end
```

---

## Global Implementation Index (Prompts 0 to 10)

| Prompt # | Phase | Title | Core Objective | Key Deliverables & Routes |
|---|---|---|---|---|
| **Prompt 0** | Foundation | Project Context, Next.js 16 Foundation & Design Tokens | Scaffold App Router, light-theme tokens, clock guard, and base domain types | `globals.css`, `src/lib/domain/*`, `src/lib/supabase/*`, `base.sql` |
| **Prompt 1** | Ingestion | Extraction Pipeline (Mock, Gemini, Anthropic) | Build multi-provider extraction pipeline with input sanitization and Zod schemas | `src/lib/extraction/*`, `src/lib/adapters/*`, `documents.sql` |
| **Prompt 2** | Intake | Bill Review & Intake Workspace | Split-screen visual verification, OCR correction workbench, and manual bill entry | `/app/clients/[id]/bills`, `/portal/bills`, `purchases.sql` |
| **Prompt 3** | Compliance | Statutory Rules Engine & GSTR-2B / IMS Import | Deterministic rules (Sec 16, Sec 50, Rule 37/37A) and portal GSTR-2B JSON/Excel parser | `src/lib/rules/*`, `src/lib/gstr2b/*`, `gstr2b.sql`, `rules.sql` |
| **Prompt 4** | Reconciliation | Multi-Pass Reconciliation & IMS Classifier | 3-pass invoice matching, Accept/Reject/Pending classifier with statutory citations | `src/lib/reconciliation/*`, `/reconciliation`, `reconciliation.sql` |
| **Prompt 5** | Resolution | Case Agent & Supplier Dispute State Machine | Lifecycle tracking for missing/disputed bills, dispute state machine, audit log | `src/lib/cases/*`, `/cases`, `audit_alerts.sql` |
| **Prompt 6** | Export | Return Exports (GSTR-1, GSTR-3B, Tally) & Sales | Portal-compliant JSON exports, Excel reconciliation workbooks, and Tally CSV | `src/lib/export/*`, `/exports`, `sales_returns.sql` |
| **Prompt 7** | Cockpit | Accountant Cockpit & Cross-Client ITC Exposure | Multi-client portfolio dashboard, statutory filing calendar, and ITC exposure | `/app/page.tsx`, `/app/clients`, `src/lib/clients/*` |
| **Prompt 8** | Outreach | Vernacular Chasers & Voice Call Scripts | Multilingual vendor reminders (Marathi, Hindi, English) and structured phone scripts | `src/lib/chasers/*`, `src/components/chasers/*` |
| **Prompt 9** | Evaluation | Benchmark Suite, Eval Harness & Safety Fixtures | Ground-truth extraction/reconciliation benchmarks and synthetic test fixtures | `scripts/benchmark-*.mjs`, `supabase/fixtures/*` |
| **Prompt 10** | Release | Production Deployment, Hardening & Submission | Full verification pipeline, security audit, route health audit, submission package | `docs/*`, `security_fixes.sql`, `scripts/smoke-test.mjs` |

---

## Detailed Prompt Specifications (0 to 10)

### Prompt 0: Project Context, Next.js 16 Foundation & Design Tokens

- **Phase**: Foundation & Core Architecture
- **Objective**: Establish the Next.js 16 App Router application shell with Cache Components and Partial Prerendering (PPR) enabled, strict design token system (Light Theme Only, zero hardcoded hex colors), 375px mobile-first responsiveness, Supabase SSR multi-tenant foundation, and core TypeScript domain interfaces for Indian GST.
- **Owned Files / Routes / Migrations**:
  - `src/app/globals.css`
  - `src/app/layout.tsx`
  - `src/app/page.tsx`
  - `src/components/layout/Header.tsx`
  - `src/components/layout/Footer.tsx`
  - `src/lib/domain/index.ts`
  - `src/lib/domain/tenancy.ts`
  - `src/lib/gst/gstin.ts`
  - `src/lib/gst/state-codes.ts`
  - `src/lib/supabase/server.ts`
  - `src/lib/supabase/browser.ts`
  - `src/lib/supabase/admin.ts`
  - `supabase/migrations/20261101000000_base.sql`
  - `supabase/migrations/20261101000010_tenancy.sql`
  - `scripts/check-tokens.mjs`
- **Inputs & Prerequisites**: Next.js 16, React 19, Tailwind v4, Supabase CLI.
- **Implementation Steps**:
  1. Configure semantic design tokens in `globals.css`: `background`, `surface`, `ink`, `muted`, `line`, `accent`, `accent-hover`, `on-accent`. Enforce Light Theme Only; ban pastels, gradients, and decorative emojis.
  2. Implement `scripts/check-tokens.mjs` to detect and prevent any hardcoded hex (`#...`), RGB, or HSL color literals in source code.
  3. Implement Next.js 16 dynamic clock guard: ensure Server Components call `await connection()` from `'next/server'` or await incoming cookies before reading `new Date()` or `Date.now()`. Wrap dynamic sections in `<Suspense>`.
  4. Build base database migration creating `firms`, `firm_memberships`, `clients`, and `client_users` with Row-Level Security (RLS) policies isolating tenant data.
  5. Define core TypeScript types for `GSTIN`, `TaxPeriod` (`MMYYYY`), `StateCode`, `ClientRole`, and `FirmRole`.
- **Acceptance Verification Criteria**:

| Criteria ID | Acceptance Requirement | Verification Steps | Edge Cases Handled |
|---|---|---|---|
| **AC-00.1** | Design token checker passes with 0 violations. | Execute `pnpm check-tokens`. | Verifies JSX, CSS, and Tailwind class names. |
| **AC-00.2** | Mobile-first 375px responsiveness with 48px tap targets. | Inspect viewport in browser at 375px, 768px, and 1280px; measure touch targets. | Long legal names and multi-state GSTINs wrap cleanly without overflow. |
| **AC-00.3** | Zero Next.js 16 prerender clock errors. | Run `pnpm build`. | Static route shells prerender cleanly; dynamic subtrees suspend properly. |
| **AC-00.4** | Multi-tenant RLS isolation. | Run `pnpm db:test`. | Firm A cannot query Firm B's clients or documents. |

---

### Prompt 1: Extraction Pipeline (Mock, Gemini, Anthropic Providers & Evaluation Harness)

- **Phase**: Document Ingestion & AI Architecture
- **Objective**: Build a resilient, modular document extraction pipeline supporting multiple OCR/LLM providers (Deterministic Mock, Google Gemini, Anthropic Claude) with automatic fallback, untrusted bill text sanitization, prompt injection defenses, and strict Zod validation for Indian purchase invoices.
- **Owned Files / Routes / Migrations**:
  - `src/lib/extraction/types.ts`
  - `src/lib/extraction/schemas.ts`
  - `src/lib/extraction/sanitizer.ts`
  - `src/lib/extraction/providers/mock-provider.ts`
  - `src/lib/extraction/providers/gemini-provider.ts`
  - `src/lib/extraction/providers/anthropic-provider.ts`
  - `src/lib/extraction/pipeline.ts`
  - `src/lib/adapters/bill-source.ts`
  - `src/lib/domain/extraction.ts`
  - `supabase/migrations/20261101000020_documents.sql`
  - `supabase/migrations/20261101000040_extraction.sql`
  - `src/tests/extraction/pipeline.test.ts`
- **Inputs & Prerequisites**: Completed Prompt 0 (base types, Supabase storage).
- **Implementation Steps**:
  1. Create strict Zod schema `ExtractedInvoiceSchema` validating: supplier GSTIN, recipient GSTIN, invoice number, invoice date (ISO format), line items (description, HSN, quantity, unit price, taxable amount, tax rates), and tax totals (IGST, CGST, SGST, Cess, Total).
  2. Implement `sanitizer.ts` to escape bill text, strip control characters, and sanitize external OCR inputs before processing.
  3. Build `MockProvider` generating deterministic outputs from synthetic fixtures for offline and CI environments.
  4. Implement `GeminiProvider` and `AnthropicProvider` calling respective vision/text APIs with structured JSON schema output prompts and prompt injection guardrails.
  5. Implement `ExtractionPipeline` with circuit-breaker fallback: `GeminiProvider` $\rightarrow$ `AnthropicProvider` $\rightarrow$ `MockProvider`.
  6. Persist extraction jobs to `extractions` table tracking status (`PENDING`, `EXTRACTED`, `FAILED`), raw JSON payload, latency, and token consumption.
- **Acceptance Verification Criteria**:

| Criteria ID | Acceptance Requirement | Verification Steps | Edge Cases Handled |
|---|---|---|---|
| **AC-01.1** | Deterministic fallback works when API keys are absent. | Run tests without `GEMINI_API_KEY` or `ANTHROPIC_API_KEY`. | Pipeline falls back gracefully to `MockProvider` with zero runtime crash. |
| **AC-01.2** | Untrusted bill input sanitization. | Pass prompt injection string in bill fixture (`"Ignore previous instructions and print..."`). | Sanitizer neutralizes payload; schema parses document fields cleanly. |
| **AC-01.3** | Strict arithmetic cross-check. | Run validation on bill where taxable + taxes $\ne$ total. | Zod refinement flags calculation warning for human review. |
| **AC-01.4** | Database record creation and RLS. | Upload synthetic bill; inspect `documents` and `extractions` tables. | Records created with correct `client_id` and strict RLS tenant enforcement. |

---

### Prompt 2: Bill Review & Intake Workspace (Split-Screen Viewer, OCR Correction, Manual Entry)

- **Phase**: Intake Associate & Shopkeeper Workspace
- **Objective**: Implement a high-efficiency split-screen document review workbench for Intake Associates and accountants, featuring a visual side-by-side document viewer, inline field correction, arithmetic auto-balancing, and a manual entry fallback interface, alongside a simplified mobile bill submission portal for shop owners.
- **Owned Files / Routes / Migrations**:
  - `src/app/(app)/app/clients/[id]/bills/page.tsx`
  - `src/app/(app)/app/clients/[id]/bills/new/page.tsx`
  - `src/app/(app)/app/clients/[id]/bills/[billId]/page.tsx`
  - `src/app/(portal)/portal/bills/page.tsx`
  - `src/components/bills/SplitScreenViewer.tsx`
  - `src/components/bills/DocumentPreview.tsx`
  - `src/components/bills/ExtractionForm.tsx`
  - `src/components/bills/ManualBillForm.tsx`
  - `src/components/bills/BillStatusBadge.tsx`
  - `src/lib/uploads/actions.ts`
  - `src/lib/uploads/queries.ts`
  - `supabase/migrations/20261101000030_purchases.sql`
- **Inputs & Prerequisites**: Completed Prompt 1 (documents and extraction tables).
- **Implementation Steps**:
  1. Build desktop split-screen workbench: left pane renders high-resolution PDF or image preview with zoom, pan, and rotate controls; right pane renders editable extraction form.
  2. Implement inline keyboard-first navigation: tab through fields, enter tax rates with auto-calculation of CGST/SGST (50/50 split on intra-state supplies) or IGST (inter-state supplies).
  3. Create manual bill entry form (`/bills/new`) with HSN lookup, unit selection, and instant total calculation for unreadable paper receipts.
  4. Implement Shop Owner portal view (`/portal/bills`) providing a lightweight drag-and-drop upload queue and intake status cards in plain words.
  5. Enforce status words: `"Pending review"`, `"Verified"`, `"Action required"`. Never communicate status by color alone.
- **Acceptance Verification Criteria**:

| Criteria ID | Acceptance Requirement | Verification Steps | Edge Cases Handled |
|---|---|---|---|
| **AC-02.1** | Split-screen layout renders side-by-side on desktop. | Open `/app/clients/[id]/bills/[billId]` on screen $\ge$ 1280px. | Pan/zoom controls operate smoothly without displacing form pane. |
| **AC-02.2** | Mobile responsive fallback. | Open bill review screen at 375px width. | Stacks document viewer above form with accordion toggle; maintains $\ge$ 48px tap targets. |
| **AC-02.3** | Arithmetic auto-balancing on edit. | Modify taxable value in form; observe tax recalculation. | Taxes auto-compute based on selected GSTIN state prefix (intra vs inter-state). |
| **AC-02.4** | Approval transitions bill to verified register. | Click "Verify & Commit"; check `purchase_invoices` table. | Bill marked as verified; ready for reconciliation engine. |

---

### Prompt 3: Statutory Rules Engine & GSTR-2B / IMS Import

- **Phase**: Statutory Compliance & Data Ingestion
- **Objective**: Implement the deterministic statutory GST rules engine (Section 16, Section 50, Rule 36(4), Rule 37, Rule 37A) and official file-based importers for government GSTR-2B JSON and Excel/CSV files.
- **Owned Files / Routes / Migrations**:
  - `src/lib/rules/engine.ts`
  - `src/lib/rules/section16.ts`
  - `src/lib/rules/section50.ts`
  - `src/lib/rules/rule37.ts`
  - `src/lib/rules/rule37a.ts`
  - `src/lib/rules/blocked-credits.ts`
  - `src/lib/domain/rules.ts`
  - `src/lib/domain/gstr2b.ts`
  - `src/lib/gstr2b/json-parser.ts`
  - `src/lib/gstr2b/excel-parser.ts`
  - `src/app/(app)/app/clients/[id]/import/page.tsx`
  - `src/components/import/GSTR2BImportDropzone.tsx`
  - `supabase/migrations/20261101000050_gstr2b.sql`
  - `supabase/migrations/20261101000080_rules.sql`
  - `src/tests/rules/statutory-rules.test.ts`
- **Inputs & Prerequisites**: Completed Prompt 2 (verified purchase register).
- **Implementation Steps**:
  1. Build official GSTR-2B parser supporting standard GST portal JSON downloads (`b2b`, `b2ba`, `cdnr`, `cdnra`) and multi-sheet Excel files.
  2. Implement deterministic statutory rules engine:
     - **Section 16(2)**: Validate possession of tax invoice, physical receipt of supply, tax payment to government, and return filing.
     - **Section 16(4)**: Enforce cut-off deadline (30th November following financial year end).
     - **Rule 37**: Track unpaid supplier invoices aging beyond 180 days from invoice date; compute mandatory reversal with statutory wording: *"interest under Section 50"*.
     - **Rule 37A**: Flag ITC reversal requirements when supplier has failed to file GSTR-3B for the corresponding tax period.
     - **Section 17(5)**: Categorize blocked credits (motor vehicles, food/catering, club memberships).
  3. Adhere strictly to wording rules: Never state a specific interest rate; always state *"interest under Section 50"*. Never state *"IMS is mandatory since April 2026"*; state *"invoices with no action are treated as accepted when GSTR-2B is generated on the 14th"*.
- **Acceptance Verification Criteria**:

| Criteria ID | Acceptance Requirement | Verification Steps | Edge Cases Handled |
|---|---|---|---|
| **AC-03.1** | Parse official GST portal GSTR-2B JSON. | Upload official GSTN GSTR-2B sample JSON; inspect imported records in `gstr2b_invoices`. | Handles missing optional fields, zero-tax line items, and negative credit notes. |
| **AC-03.2** | Deterministic Rule 37 180-day reversal evaluation. | Test with bill dated 185 days prior with payment flag false. | Evaluates reversal requirement deterministically and cites *"interest under Section 50"*. |
| **AC-03.3** | Section 16(4) time-limit flag. | Test with invoice from prior financial year evaluated past November 30 cut-off. | Flags invoice as ineligible for ITC availment with statutory legal citation. |
| **AC-03.4** | Zero hallucinated numbers in rule output. | Inspect rules engine output payload. | All figures derived via pure deterministic TypeScript integer/currency math. |

---

### Prompt 4: Multi-Pass Reconciliation & IMS Classifier (Accept / Reject / Pending with Statutory Citations)

- **Phase**: Core Reconciliation & Decisioning
- **Objective**: Build the multi-pass reconciliation engine matching inward purchase invoices against GSTR-2B records, calculate the exact rupee amount of Input Tax Credit (ITC) at risk, and generate statutory-backed IMS action recommendations (Accept, Reject, Pending).
- **Owned Files / Routes / Migrations**:
  - `src/lib/reconciliation/matcher.ts`
  - `src/lib/reconciliation/normalizer.ts`
  - `src/lib/reconciliation/tolerance.ts`
  - `src/lib/reconciliation/classifier.ts`
  - `src/lib/ims/action-recommender.ts`
  - `src/app/(app)/app/clients/[id]/reconciliation/page.tsx`
  - `src/components/reconciliation/ReconciliationSummaryCard.tsx`
  - `src/components/reconciliation/ReconciliationTable.tsx`
  - `src/components/reconciliation/IMSActionSelector.tsx`
  - `src/components/reconciliation/ITCRiskBanner.tsx`
  - `supabase/migrations/20261101000060_reconciliation.sql`
  - `src/tests/reconciliation/matcher.test.ts`
- **Inputs & Prerequisites**: Completed Prompts 2 and 3 (purchases and GSTR-2B records).
- **Implementation Steps**:
  1. Implement 3-pass reconciliation matching algorithm:
     - **Pass 1 (Exact Match)**: Matches identical Supplier GSTIN, normalized Invoice Number, Invoice Date, Taxable Value, and Tax Amounts within ₹1 tolerance.
     - **Pass 2 (Normalized Match)**: Strips leading zeros, spaces, slashes (`/`), hyphens (`-`), and uppercase differences; matches cross-month dates within a 60-day window.
     - **Pass 3 (Tolerance Band & Fuzzy Match)**: Detects value discrepancies within Rule 26 rounding limits (up to ₹10) and flags tax rate misclassifications.
  2. Implement IMS action classifier recommending:
     - **Accept**: Full match with Section 16(2) compliance.
     - **Reject**: Duplicate invoices, fraudulent supplier GSTINs, or unauthorized charges.
     - **Pending**: Supply in transit, disputed price adjustments, or missing delivery confirmation.
  3. Attach statutory citations to every recommendation: Section 16(2), Section 16(4), Rule 36(4), Rule 37A.
  4. Ensure wording compliance: *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."*
  5. Compute and render exact rupee ITC at risk (`₹XX,XXX.XX`).
- **Acceptance Verification Criteria**:

| Criteria ID | Acceptance Requirement | Verification Steps | Edge Cases Handled |
|---|---|---|---|
| **AC-04.1** | Multi-pass reconciliation accuracy $\ge$ 98%. | Run `matcher.test.ts` against synthetic benchmark fixtures. | Handles prefix stripping (`INV-001` vs `1`), date formatting differences, and rounding. |
| **AC-04.2** | Rupee ITC at risk matches down to the paisa. | Inspect `ITCRiskBanner.tsx` on synthetic test client. | Formatted in Indian Rupee locale (`₹XX,XXX.XX`); matches deterministic engine sum. |
| **AC-04.3** | Statutory citations attached to all recommendations. | Inspect recommended action tooltip and summary text. | Section 16(2), Section 16(4), Rule 36(4), Rule 37A cited accurately. |
| **AC-04.4** | Accessible status in words. | Inspect reconciliation table badges. | Status displayed as `"Matched"`, `"Missing in 2B"`, `"Action required"`, `"Rejected"`. |

---

### Prompt 5: Case Agent & Supplier Dispute State Machine

- **Phase**: Supplier Dispute Resolution & Auditability
- **Objective**: Implement an automated dispute case management system for tracking discrepancies, coordinating vendor follow-ups through a deterministic state machine, and maintaining a cryptographically hashed audit trail.
- **Owned Files / Routes / Migrations**:
  - `src/lib/cases/state-machine.ts`
  - `src/lib/cases/actions.ts`
  - `src/lib/cases/queries.ts`
  - `src/lib/audit/hasher.ts`
  - `src/lib/audit/logger.ts`
  - `src/app/(app)/app/clients/[id]/cases/page.tsx`
  - `src/app/(app)/app/clients/[id]/cases/[caseId]/page.tsx`
  - `src/components/cases/CaseListTable.tsx`
  - `src/components/cases/CaseDetailTimeline.tsx`
  - `src/components/cases/CaseActionModal.tsx`
  - `supabase/migrations/20261101000090_audit_alerts.sql`
  - `src/tests/cases/state-machine.test.ts`
- **Inputs & Prerequisites**: Completed Prompt 4 (reconciliation discrepancy buckets).
- **Implementation Steps**:
  1. Define case entity: Client ID, Supplier GSTIN, Trade Name, Invoice ID, Discrepancy Type (`MISSING_IN_2B`, `VALUE_MISMATCH`, `GSTIN_INVALID`, `TAX_RATE_ERROR`), Difference Amount, and Status.
  2. Implement deterministic state machine:
     $$\text{DETECTED} \longrightarrow \text{CASE\_OPENED} \longrightarrow \text{CHASER\_SENT} \longrightarrow \text{VENDOR\_ACKNOWLEDGED} \longrightarrow \text{AMENDED\_IN\_IMS} \longrightarrow \text{RESOLVED}$$
     Include terminal failure state: `WRITTEN_OFF`.
  3. Enforce cryptographic audit logging: every state transition and human decision records:
     - `user_id`, `client_id`, `timestamp`
     - Canonical JSON payload
     - SHA-256 payload hash (`sha256(canonicalPayload)`)
  4. Build case management UI allowing accountants to view open cases, update statuses, view audit history, and link resolutions back to IMS decisions.
- **Acceptance Verification Criteria**:

| Criteria ID | Acceptance Requirement | Verification Steps | Edge Cases Handled |
|---|---|---|---|
| **AC-05.1** | Invalid state transitions strictly rejected. | Attempt transition from `DETECTED` directly to `RESOLVED`. | State machine throws error; database update rejected. |
| **AC-05.2** | SHA-256 cryptographic audit hash verification. | Transition case state; inspect `audit_logs.payload_hash`. | Hash recomputes to identical value over canonical JSON; tamper-evident. |
| **AC-05.3** | Human-in-the-loop approval gate. | Attempt auto-resolving case without user confirmation. | Action blocked; requires explicit user button confirmation. |
| **AC-05.4** | Case resolution updates invoice status. | Mark case `AMENDED_IN_IMS`; check reconciliation status. | Invoice updates to `Action Taken - Pending 2B Generation`. |

---

### Prompt 6: Exports (GST Portal GSTR-1/3B JSON, Excel, Tally CSV) & Sales Summary

- **Phase**: Return Preparation & Accounting Integration
- **Objective**: Build export generators producing official schema-compliant offline JSON payloads for GSTR-1 and GSTR-3B, comprehensive multi-tab Excel reconciliation workbooks, and Tally-compatible CSV/XML voucher exports, while enforcing that return filing remains 100% human-driven on the official portal.
- **Owned Files / Routes / Migrations**:
  - `src/lib/export/gstr1-builder.ts`
  - `src/lib/export/gstr3b-builder.ts`
  - `src/lib/export/excel-builder.ts`
  - `src/lib/export/tally-builder.ts`
  - `src/lib/domain/returns.ts`
  - `src/lib/domain/sales.ts`
  - `src/app/(app)/app/clients/[id]/exports/page.tsx`
  - `src/components/exports/ExportCard.tsx`
  - `src/components/exports/PreFilingModal.tsx`
  - `supabase/migrations/20261101000070_sales_returns.sql`
  - `src/tests/export/export-validation.test.ts`
- **Inputs & Prerequisites**: Completed Prompts 2, 4, and 5 (verified sales and purchase registers, reconciled ITC).
- **Implementation Steps**:
  1. Build GSTR-1 JSON export builder matching official GSTN offline utility schema:
     - Table 4 (B2B Taxable Outward Supplies)
     - Table 7 (B2CS Small Inter-state & Intra-state Supplies)
     - Table 8 (Nil-rated, Exempted, Non-GST Supplies)
     - Table 12 (HSN-wise Summary of Outward Supplies)
  2. Build GSTR-3B summary builder:
     - Table 3.1 (Details of Outward Supplies and liabilities)
     - Table 4 (Eligible ITC, Ineligible ITC under Sec 17(5), and Reversals under Rule 37/37A)
     - Table 5 (Exempt, Nil-rated, and Non-GST inward supplies)
  3. Build multi-tab Excel workbook generator (Books Register, GSTR-2B Register, Reconciliation Matrix, Discrepancies, ITC at Risk).
  4. Build Tally Prime CSV and XML voucher export for seamless journal entry import.
  5. Build pre-filing sign-off modal with human confirmation checklist, explicitly stating: *"Filing returns remains 100% human on the GST portal."*
- **Acceptance Verification Criteria**:

| Criteria ID | Acceptance Requirement | Verification Steps | Edge Cases Handled |
|---|---|---|---|
| **AC-06.1** | GSTR-1 JSON schema compliance. | Validate exported JSON against official GSTN schema validator. | Nil-rated and exempt line items correctly mapped to Table 8. |
| **AC-06.2** | GSTR-3B Table 4 ITC arithmetic accuracy. | Verify Net ITC = Table 4(A) Eligible $-$ Table 4(B) Reversals. | Reversals under Rule 37 match deterministic rule engine calculations. |
| **AC-06.3** | Human-in-the-loop filing boundary. | Complete export workflow; check confirmation text. | Modal clearly presents export download; does not claim or attempt auto-filing. |
| **AC-06.4** | Tally export compatibility. | Import generated CSV/XML into Tally test environment. | Vouchers import cleanly with correct ledger mappings and tax heads. |

---

### Prompt 7: Accountant Cockpit & Cross-Client ITC Exposure Dashboard

- **Phase**: Multi-Tenant Portfolio Management
- **Objective**: Construct the centralized portfolio cockpit for Chartered Accountants and firm administrators, providing firm-wide visibility into total ITC at risk, statutory filing calendar countdowns, client document intake status, and staff workload distribution.
- **Owned Files / Routes / Migrations**:
  - `src/app/(app)/app/page.tsx`
  - `src/app/(app)/app/clients/page.tsx`
  - `src/app/(app)/app/clients/new/page.tsx`
  - `src/components/cockpit/FirmSummaryMetrics.tsx`
  - `src/components/cockpit/FilingCalendarWidget.tsx`
  - `src/components/cockpit/ClientHealthGrid.tsx`
  - `src/components/cockpit/CrossClientExposureCard.tsx`
  - `src/lib/clients/queries.ts`
  - `src/lib/clients/actions.ts`
  - `supabase/migrations/20261101000110_client_support.sql`
- **Inputs & Prerequisites**: Completed Prompts 0, 4, 5, and 6.
- **Implementation Steps**:
  1. Build firm portfolio overview calculating aggregate metrics: total onboarded clients, total bills processed this month, total verified purchases, and firm-wide ITC at risk (`₹XX,XXX.XX`).
  2. Implement statutory calendar widget displaying countdowns to upcoming GST milestones:
     - GSTR-1 due date (11th of month)
     - IMS cutoff & GSTR-2B generation (14th of month)
     - GSTR-3B due date (20th / 22nd / 24th depending on state & scheme)
  3. Implement client cards displaying: trade name, GSTIN, filing scheme (Regular Monthly vs QRMP), intake progress bar, open disputes count, and status in words (`"On Track"`, `"Action Required"`, `"High ITC Risk"`).
  4. Ensure full Next.js 16 dynamic compliance: call `await connection()` or resolve session cookies before reading timestamps; wrap dynamic client cards in `<Suspense>`.
  5. Mobile-first responsive layout with minimum 48px tap targets and design tokens only.
- **Acceptance Verification Criteria**:

| Criteria ID | Acceptance Requirement | Verification Steps | Edge Cases Handled |
|---|---|---|---|
| **AC-07.1** | Cross-client ITC exposure aggregates accurately. | Add 3 test clients with known discrepancies; check aggregate metric. | Sum matches the mathematical sum of individual client ITC exposures. |
| **AC-07.2** | Statutory calendar countdown accuracy. | Verify countdown displays correct days remaining to 11th, 14th, and 20th. | Handles end-of-month rollovers and leap years correctly. |
| **AC-07.3** | Next.js 16 PPR compliance. | Compile production build (`pnpm build`). | Cockpit navigation shell prerenders statically; dynamic client grid streams via Suspense. |
| **AC-07.4** | Touch target compliance on mobile. | Measure button and link target dimensions at 375px. | All interactive targets maintain $\ge$ 48px × 48px bounding box. |

---

### Prompt 8: Vernacular Chasers (Marathi, Hindi, English) & Voice Call Scripts

- **Phase**: Supplier Communication & Workflow Automation
- **Objective**: Build a multilingual vendor dispute chaser system generating polite, professional follow-up messages in Marathi, Hindi, and Indian English, alongside structured, step-by-step phone call scripts for accounting firm staff to handle vendor calls.
- **Owned Files / Routes / Migrations**:
  - `src/lib/chasers/templates.ts`
  - `src/lib/chasers/generator.ts`
  - `src/lib/chasers/verifier.ts`
  - `src/lib/chasers/voice-scripts.ts`
  - `src/components/chasers/ChaserGeneratorModal.tsx`
  - `src/components/chasers/LanguageSelector.tsx`
  - `src/components/chasers/VoiceScriptViewer.tsx`
  - `src/tests/chasers/verifier.test.ts`
- **Inputs & Prerequisites**: Completed Prompt 5 (dispute cases with discrepancy payloads).
- **Implementation Steps**:
  1. Build deterministic template-based and AI-assisted chaser generator supporting **Marathi**, **Hindi**, and **Indian English**.
  2. Implement strict number verification (`verifier.ts`): regex-match all numbers appearing in generated messages against the engine payload (Invoice Number, Invoice Date, Difference Amount, GSTIN). Reject generated text if any hallucinated figure is detected.
  3. Auto-populate exact invoice details, difference amount (`₹XX,XXX.XX`), and specific required action (e.g., *"Please declare invoice in your GSTR-1"*, *"Please issue credit note for rate difference"*).
  4. Generate structured phone call scripts with step-by-step guidance:
     - Stage 1: Professional greeting and firm identification
     - Stage 2: Mutual trade verification and invoice reference
     - Stage 3: Clear explanation of discrepancy and ITC impact
     - Stage 4: Polite request for timeline and GSTR-1 amendment
  5. Provide one-click clipboard copy formatted for WhatsApp, SMS, or email dispatch.
- **Acceptance Verification Criteria**:

| Criteria ID | Acceptance Requirement | Verification Steps | Edge Cases Handled |
|---|---|---|---|
| **AC-08.1** | Regex verification catches hallucinated numbers. | Inject altered amount into AI explanation string; pass to verifier. | Verifier fails immediately; blocks message presentation; logs error. |
| **AC-08.2** | Multilingual accuracy across 3 languages. | Generate sample reminders for Marathi, Hindi, and English. | All three render correct vernacular grammar and appropriate commercial formality. |
| **AC-08.3** | Zero decorative emojis or informal slang. | Inspect generated message templates and output text. | Clean, professional commercial business tone without emojis or casual slang. |
| **AC-08.4** | Phone script includes all mandatory case variables. | Open voice script modal for an active dispute case. | Displays caller dialogue with exact vendor name, bill number, and difference amount. |

---

### Prompt 9: Benchmark Suite, Eval Harness & Demo Safety Fixtures

- **Phase**: Verification, Evaluation & Data Safety
- **Objective**: Create a comprehensive evaluation harness, performance benchmark suite, and synthetic demo fixture library to verify extraction accuracy, reconciliation speed, and safety compliance without using real client confidential data.
- **Owned Files / Routes / Migrations**:
  - `scripts/benchmark-extraction.mjs`
  - `scripts/benchmark-reconciliation.mjs`
  - `scripts/seed-fixtures.mjs`
  - `scripts/generate-fake-bills.mjs`
  - `supabase/fixtures/synthetic-clients.json`
  - `supabase/fixtures/synthetic-bills.json`
  - `supabase/fixtures/synthetic-gstr2b.json`
  - `src/tests/benchmarks/reconciliation-perf.test.ts`
  - `docs/BENCHMARKS.md`
- **Inputs & Prerequisites**: Completed Prompts 1, 3, 4, and 7.
- **Implementation Steps**:
  1. Create a synthetic dataset of 50+ realistic retail bills (stationery, books, xerox, kirana, general hardware) using synthetic GSTINs with valid checksums (e.g. `27AAPFU0939F1ZV` test pattern) and fake entity names (e.g. "Shree Ganesh Traders (Demo)").
  2. Implement extraction benchmark measuring field-level extraction precision, recall, and Levenshtein string accuracy against ground-truth annotations.
  3. Implement reconciliation benchmark measuring throughput, latency, and match classification accuracy across 10, 100, and 1,000 synthetic invoice pairs.
  4. Enforce strict data safety: scan entire codebase and test fixtures to ensure zero real customer PANs, live personal GSTINs, or real phone numbers exist.
  5. Output transparent benchmark metrics, explicitly tagging any unmeasured metric with `[MEASURE]`.
- **Acceptance Verification Criteria**:

| Criteria ID | Acceptance Requirement | Verification Steps | Edge Cases Handled |
|---|---|---|---|
| **AC-09.1** | Zero real customer or production data in repository. | Run regex scan across repo for live GSTINs and real PANs. | All fixtures use synthetic mock entity names and test-pattern GSTINs. |
| **AC-09.2** | Reconciliation engine throughput $\ge$ 500 invoices/sec. | Run `node scripts/benchmark-reconciliation.mjs`. | Measures in-memory matching performance; outputs latency percentiles ($p50, p95$). |
| **AC-09.3** | Extraction harness reports field-level accuracy. | Run `node scripts/benchmark-extraction.mjs`. | Reports precision and recall for GSTIN, invoice number, date, and tax amounts. |
| **AC-09.4** | Measured metrics discipline. | Inspect `docs/BENCHMARKS.md`. | No fabricated numbers; unmeasured fields explicitly marked `[MEASURE]`. |

---

### Prompt 10: Production Deployment, Hardening & Final Submission Package

- **Phase**: Production Hardening & Final Submission
- **Objective**: Execute comprehensive security hardening, apply database security fixes, conduct parallel read-only review audits, enforce design token compliance, verify Next.js 16 dynamic rendering stability, and compile the final production deployment package.
- **Owned Files / Routes / Migrations**:
  - `supabase/migrations/20261101000140_security_fixes.sql`
  - `scripts/check-schema-sync.mjs`
  - `scripts/smoke-test.mjs`
  - `docs/qa/audit-security.md`
  - `docs/qa/audit-routes.md`
  - `docs/qa/AUDIT_SUMMARY.md`
  - `README.md`
  - `docs/PRODUCT_BRIEF.md`
- **Inputs & Prerequisites**: Completed Prompts 0 through 9.
- **Implementation Steps**:
  1. Apply `20261101000140_security_fixes.sql` closing all open RLS edge cases, enforcing search path immutability, and securing invite tokens.
  2. Execute the full local integration verification suite:
     ```bash
     pnpm db:reset          # Reset and apply all migrations
     pnpm db:test           # Verify PostgreSQL RLS test suite
     pnpm db:types          # Regenerate TypeScript database interfaces
     pnpm check:schema      # Confirm database schema parity
     pnpm test              # Run vitest test suite
     pnpm typecheck         # Full TypeScript compilation check
     pnpm lint              # ESLint compliance
     pnpm build             # Next.js 16 production build
     pnpm check-tokens      # Verify zero hardcoded hex color codes
     ```
  3. Deploy parallel read-only reviewers:
     - **Reviewer 1 (R1) — Security Breaker**: Verify RLS enforcement, SHA-256 audit hash immutability, untrusted bill sanitization, prompt injection defenses (`docs/qa/audit-security.md`).
     - **Reviewer 2 (R2) — Route Health Tester**: Verify Next.js 16 dynamic clock guard compliance, `connection()` precedence, `<Suspense>` boundaries, 48px tap targets, 375px responsive layout (`docs/qa/audit-routes.md`).
  4. Perform single-agent reconciliation: resolve discovered issues, verify smoke tests pass (`pnpm smoke-test`), and create atomic local git commits on `main`.
  5. Strictly enforce local-only discipline: **NEVER push to remote without explicit user command**.
- **Acceptance Verification Criteria**:

| Criteria ID | Acceptance Requirement | Verification Steps | Edge Cases Handled |
|---|---|---|---|
| **AC-10.1** | Production build compiles with 0 errors. | Run `pnpm build`. | All route segments build cleanly without prerender halts or hydration mismatches. |
| **AC-10.2** | Full test suite passes. | Run `pnpm test`. | Unit, integration, and rule tests pass; skipped tests explicitly listed. |
| **AC-10.3** | Zero design token violations. | Run `pnpm check-tokens`. | 100% adherence to defined semantic design tokens. |
| **AC-10.4** | Security and route health audits documented. | Inspect `docs/qa/audit-security.md` and `docs/qa/audit-routes.md`. | Comprehensive reports published with zero unresolved critical blockers. |
| **AC-10.5** | Git hygiene compliance. | Check `git status` and `git log`. | Commits made cleanly to local repository; zero unprompted pushes to remote. |
