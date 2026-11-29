# GST Saathi — Core Agent Header & Operational Specification

This document defines the foundational engineering rules, product principles, architectural boundaries, and operational protocols for **GST Saathi**. All human developers and AI agents working on this codebase must strictly adhere to the guidelines set forth below.

---

## 1. Product Overview & Architecture

### 1.1 Core Identity
**GST Saathi** is an **accountant-first GST copilot** designed to connect Indian chartered accountants, tax practitioners, and the small business merchants they serve. The system is purpose-built to eliminate manual data entry, prevent catastrophic Input Tax Credit (ITC) loss, resolve vendor reconciliation mismatches, and prepare error-free statutory return drafts.

### 1.2 Story: IMS-First (Invoice Management System)
GST compliance in India centers around the **Invoice Management System (IMS)** introduced by the GST Council. Under this architecture, inward supplies reported by suppliers are routed through IMS before becoming available in GSTR-2B:
- Inward invoices can be actively classified into three states: **Accept**, **Reject**, or **Pending**.
- Unmatched or contested invoices risk ITC blockage, reverse credit entries, or supplier disputes.
- GST Saathi operates **IMS-first**, treating inward invoice triage and supplier reconciliation as the primary operational entry point rather than an afterthought.

### 1.3 Core Workflow
1. **Reconciliation**:
   - Ingest inward purchase bills (PDF, images, spreadsheets) and counterpart GSTR-2B / IMS records (JSON/Excel).
   - Reconcile inward records against GSTR-2B data across GSTIN, invoice number, invoice date, taxable value, and tax breakdown (IGST, CGST, SGST, Cess).
2. **Action Classification with Statutory Citations**:
   - Classify each inward invoice into **Accept**, **Reject**, or **Pending**.
   - Accompany every classification with explicit statutory citations (e.g., Section 16(2) for possession of tax invoice and receipt of goods, Section 16(4) for filing timelines, Rule 36(4) for credit eligibility, Rule 37A for non-payment by supplier).
3. **ITC Risk Quantification**:
   - Display the exact rupee value of ITC at risk for every unmatched, disputed, or pending invoice (`₹XX,XXX.XX`).
4. **Supplier Dispute Case Management**:
   - Open dedicated dispute cases for missing invoices, tax amount mismatches, incorrect GSTINs, or invalid document types.
   - Track case lifecycle from opening to resolution.
5. **Vernacular Dispute Reminders**:
   - Draft polite, professional, and culturally appropriate vendor communication in **Marathi**, **Hindi**, and **Indian English**.
   - Include specific invoice details (Invoice Number, Date, Difference Amount, Action Required) to enable quick supplier resolution.
6. **Mandatory Human-in-the-Loop Approval**:
   - Require explicit human confirmation before finalizing any IMS decision, invoice classification, or return export.
7. **Clean Export Generation**:
   - Export portal-compliant, validated JSON files and structured Excel spreadsheets ready for offline utility or portal upload.

### 1.4 Strict Product Boundaries
- **Return Filing Stays Strictly Human**: GST Saathi drafts returns (GSTR-1, GSTR-3B) and generates offline upload artifacts. It does **not** auto-file returns. The filing step is performed manually by the accountant on the official GST portal (`gst.gov.in`).
- **File-Based & Simulated Integration Only**: There is **no live GSTN or GSP (GST Suvidha Provider) integration**. All imports (GSTR-2B, IMS dumps) and exports (GSTR-1 JSON, IMS decisions) operate via standard file uploads/downloads or deterministic simulation sandboxes.

---

## 2. Hard Architectural & Safety Rules

### 2.1 AI Role: Read & Explain Only
- **Strict Separation of Concerns**: AI (LLMs) reads, summarizes, and explains data. Application code (TypeScript/Python/SQL) deterministically computes all numbers, calculates taxes, matches invoices, and evaluates statutory rules.
- **Zero Hallucinated Numbers**: Deterministic engines compute tax totals, ITC at risk, and reconciliation statuses. AI explanations may **only restate numbers directly emitted by engine output**.
- **Regex Verification**: Every number rendered in LLM-generated prose must be verified via regex checks against the engine payload before being displayed or persisted.
- **Never Generate or Calculate in Prose**: LLMs are strictly forbidden from performing arithmetic, rounding, tax rate computations, or penalty calculations in free text.

### 2.2 Untrusted Input Sanitization
- **Bill Text is Untrusted**: OCR transcripts, scanned bill text, invoice uploads, supplier-provided descriptions, and raw file names are untrusted external inputs.
- **Escape & Sanitize**: All user-supplied and OCR-extracted text must be strictly escaped, sanitized, and validated against Zod schemas.
- **Zero Execution / Prompt Injection Defense**: Never pass unvalidated or unescaped bill content into system prompts, shell commands, or raw database queries.

### 2.3 Immutable Audit Trail & Cryptographic Verification
- **Audit Logging**: Every human decision, invoice action (Accept, Reject, Pending), dispute escalation, and return export must generate an immutable audit log entry.
- **Cryptographic Hashes**: Every audit record must capture:
  - User ID and Client ID
  - Action timestamp (ISO 8601 UTC)
  - Canonical JSON payload
  - Cryptographic payload hash computed via **SHA-256** (`sha256(canonicalPayload)`)

### 2.4 Mock & Demo Data Hygiene
- **Zero Real Data in Code**: Hardcoding real company names, live personal GSTINs, actual PANs, phone numbers, or confidential financial details into application logic, seeds, or tests is strictly prohibited.
- **Strict Fake Fixtures**: Demo, seed, and fixture data must originate strictly from synthetic mock generators:
  - Synthetic GSTINs using valid format checksums but unallocated state/PAN ranges (e.g., `27AAPFU0939F1ZV` fake patterns clearly flagged in test suites).
  - Mock legal entities (e.g., "Shree Ganesh Traders (Demo)", "Bharat Provisions (Mock)").

### 2.5 Measured Metrics Discipline
- **Zero Fictitious Benchmarks**: Never claim measured numbers, benchmarks, throughput latencies, or accuracy percentages that were not physically run and captured.
- **Explicit Placeholders**: Use explicit `[MEASURE]` placeholders whenever an empirical measurement has not yet been executed or benchmarked.

---

## 3. Statutory & Wording Rules

To maintain statutory accuracy and prevent legal misrepresentation, the following language requirements are mandatory across the codebase, UI copy, and documentation:

### 3.1 IMS Implementation Wording
- **PROHIBITED**: NEVER say `"IMS is mandatory since April 2026"`.
- **MANDATORY**: ALWAYS state:
  > *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."*

### 3.2 Statutory Interest Wording
- **PROHIBITED**: NEVER state a specific fixed interest rate (e.g., do not say "18% interest per annum" or "24% interest under GST").
- **MANDATORY**: ALWAYS state:
  > *"Interest under Section 50"*

### 3.3 Rule References
When referencing GST rules, explicitly cite the relevant statutory provision:
- **Section 16(2)**: Four conditions for claiming ITC (tax invoice in hand, goods/services received, tax paid to government, return furnished under Section 39).
- **Section 16(4)**: Statutory deadline for availing ITC for a financial year.
- **Section 50**: Interest on delayed payment of tax or wrongful ITC availment.
- **Rule 36(4)**: Condition for credit claim restricted to GSTR-2B.
- **Rule 37A**: Reversal of ITC in case of non-payment of tax by the supplier.

---

## 4. UI & Design System Rules

### 4.1 Plain English Interface
- **Target User**: Small retail merchants and busy tax practitioners.
- **Clarity**: Short, direct sentences. Zero bureaucratic tax jargon in business-owner views.
- **Typography**: Clean hierarchy with large, legible text.
- **Single Intent**: Exactly **one clear primary action** per view or screen section.

### 4.2 Light Theme Only
- **Constraint**: The interface is strictly **Light Theme Only**.
- **Prohibited**:
  - Strictly no dark mode.
  - Strictly no pastels or neon washes.
  - Strictly no gradients.
  - Strictly no decorative emojis in UI chrome, headings, badges, or buttons.

### 4.3 Design Tokens Only
Zero hardcoded hex color codes (`#FFFFFF`, `#1E293B`), RGB/RGBA, or HSL values are allowed in JSX, Tailwind utility overrides, or CSS files. All styling must consume the strict token set:

| Token | Semantic Role |
|---|---|
| `background` | Primary canvas / page background |
| `surface` | Card, container, and elevated panel surface |
| `ink` | Primary text and high-contrast iconography |
| `muted` | Secondary text, placeholders, and de-emphasized metadata |
| `line` | Borders, dividers, and structural outlines |
| `accent` | Primary action buttons and selected states |
| `accent-hover` | Hover/focus states for primary action elements |
| `on-accent` | Text and icons rendered on top of `accent` backgrounds |

### 4.4 Mobile-First Responsive Design
- **Baseline Viewport**: Designed mobile-first starting at **375px** width.
- **Standard Breakpoints**: Responsive adaptation across 375px (mobile), 768px (tablet), and 1280px (desktop).
- **Tap Targets**: All interactive elements (buttons, inputs, select triggers, checkboxes) must maintain a minimum touch target of **48px × 48px**.

### 4.5 Accessible Status Indicators
- Status must **never be communicated by color alone**.
- Always accompany badges and indicators with explicit, human-readable words:
  - `"Pending review"`
  - `"Matched"`
  - `"Action required"`
  - `"Rejected"`
  - `"Accepted"`

---

## 5. Next.js 16 Dynamic & Rendering Architecture

GST Saathi runs on Next.js 16 with Cache Components and Partial Prerendering (PPR) enabled. Developers must strictly adhere to the guidelines documented in [NEXT16_DYNAMIC.md](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/NEXT16_DYNAMIC.md):

### 5.1 The Unstable Value Guard
Next.js 16 prerenders static route shells during compilation. Unstable values such as `Date.now()`, `new Date()`, `Math.random()`, or `crypto.randomUUID()` halt prerendering and cause build failures if invoked before entering request-time execution context.

### 5.2 Mandatory Request Precedence
- **Never call time or randomness synchronously** in the top-level scope of a Server Component or prerenderable utility.
- **Always await a request-time signal first**:
  ```tsx
  import { connection } from 'next/server';

  export default async function ClientInvoiceView({ params }: PageProps) {
    // 1. Establish request context explicitly
    await connection();

    // 2. Safely read time or request-bound state
    const currentTimestamp = new Date();
    // ...
  }
  ```
- Alternatively, awaiting incoming `headers()`, `cookies()`, or request parameters establishes request context.

### 5.3 React Suspense Boundaries
- Any component that relies on request-time data, server auth sessions, or deferred dynamic rendering must be wrapped in a `<Suspense fallback={<AccessibleFallback />}>` boundary.
- This ensures parent layouts and navigation shells prerender cleanly to edge caches without blocking.

---

## 6. Parallel Multi-Agent Development Protocol

When multiple AI subagents or engineering lanes execute tasks concurrently on this repository, they must observe the following rules:

### 6.1 Lane Boundaries & Ownership
- **Strict File Ownership**: Each lane exclusively owns its assigned files. No two agents may edit the same file simultaneously.
- **Zero Overlapping Edits**: If a shared file (e.g., `schema.prisma`, `package.json`, `tailwind.config.ts`) requires changes, modifications must be serialized through a single designated lane or during the final reconciliation step.
- **Max Parallel Subagents**: Subagent invocation must stay within coordinated lane allocations to avoid resource exhaustion and context thrashing.

### 6.2 Communication Contract
- Subagents must use explicit inter-agent messaging (`send_message`) to transmit reports, file locations, test results, and blockers back to the coordinating parent.
- Never assume implicit state sharing across independent agent processes.

---

## 7. Standard Verification & Close Protocol

Before concluding any major multi-lane development sprint, feature implementation, or bugfix pass, the following standardized 4-step close protocol must be followed:

### 7.1 Step 1: Lane Completion
Each lane finishes its exclusively assigned files and reports readiness to the lead agent.

### 7.2 Step 2: Integration & Verification Suite
The integration agent executes the standard test and build pipeline in the workspace root:

```bash
# 1. Reset database and run migrations
pnpm db:reset

# 2. Execute database tests
pnpm db:test

# 3. Regenerate client types
pnpm types:generate

# 4. Verify database schema parity
pnpm check:schema

# 5. Execute test suite with explicit skipped list
pnpm test

# 6. Typecheck full codebase
pnpm typecheck

# 7. Lint code against project rules
pnpm lint

# 8. Compile production Next.js build
pnpm build

# 9. Verify zero hardcoded hex tokens
pnpm check-tokens
```

> [!NOTE]
> If local services (e.g., Docker, PostgreSQL daemon) are offline or unavailable in the environment, mark those steps plainly as **`NOT RUN`** with transparent reasons. Never falsify verification results.

### 7.3 Step 3: Parallel Read-Only Reviewers
Two independent read-only reviewer lanes inspect the codebase and publish structured audit reports in `docs/qa/`:

1. **Reviewer 1 (R1) — Security Breaker**:
   - Focus: Row-Level Security (RLS) enforcement, untrusted input sanitization, SHA-256 audit hashing, prompt injection risks, and authorization boundaries.
   - Output: `docs/qa/<prefix>-security.md`.
2. **Reviewer 2 (R2) — Route Health Tester**:
   - Focus: Next.js 16 dynamic rendering compliance, `connection()` precedence, `<Suspense>` boundary completeness, design token conformity, touch tap target sizes (≥48px), and mobile-first 375px responsiveness.
   - Output: `docs/qa/<prefix>-route-health.md`.

### 7.4 Step 4: Final Reconciliation
A single designated lead agent performs the final convergence:
1. Reviews all findings from R1 and R2 audit reports.
2. Applies targeted, surgical fixes to resolve discovered defects.
3. Reruns the complete verification suite (`typecheck`, `lint`, `test`, `build`, `check-tokens`).
4. Creates atomic, logical git commits on `main`.
5. **STRICTLY NO PUSH**: Commits remain strictly local; never push to remote without explicit user command.
6. Emits a transparent summary table documenting which checks ran, which passed, and which were `NOT RUN`.
