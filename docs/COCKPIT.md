# Accountant Cockpit Architecture & Statutory Specification

This document defines the complete technical, statutory, and operational architecture for the **Accountant Cockpit** (`/app` and `/app/cockpit`) of **GST Saathi**. It specifies the multi-client portfolio data pipeline, the deterministic 6-state compliance state machine, statutory deadline arithmetic, empirical time trial tracking, multi-tenant Row Level Security (RLS), and Next.js 16 Partial Prerendering (PPR) integration.

---

## 1. Executive Summary & Core Principles

The **Accountant Cockpit** is the primary command surface for practicing Chartered Accountants (CAs), tax practitioners, and accounting firm staff managing multi-client SME portfolios. Unlike consumer dashboards that prioritize decorative graphs or speculative forecasts, the Cockpit is built as an **audit-grade, accountant-first operational console**. It aggregates inward bill triage, GSTR-2B counterpart reconciliation, statutory return readiness, and empirical firm productivity metrics across all registered clients.

```mermaid
flowchart TD
    subgraph SME Client Portals
        U1["Client 1 Purchase Bills"] --> DocTbl["public.documents"]
        U2["Client 2 Purchase Bills"] --> DocTbl
        U3["Client N Purchase Bills"] --> DocTbl
    end

    subgraph GSTN Portal / File Imports
        G1["GSTR-2B JSON / CSV"] --> ReconTbl["public.reconciliation_runs"]
        G2["Sales CSV Register"] --> SalesTbl["public.sales_invoices"]
    end

    subgraph Deterministic Engines
        DocTbl & ReconTbl --> MatchEngine["4-Pass Matcher & Classifier"]
        MatchEngine --> ClassifyTbl["public.invoices & cases"]
        SalesTbl & ClassifyTbl --> ExportEngine["Statutory Export Engine"]
        ExportEngine --> ExpTbl["public.exports (SHA-256)"]
    end

    subgraph Empirical Productivity
        TimeInput["Empirical Practitioner Stopwatch"] --> TT["public.time_trials"]
    end

    subgraph High-Performance RPC
        ClassifyTbl & ExpTbl & TT & DocTbl --> RPC["public.firm_overview(p_firm_id) (SECURITY DEFINER)"]
    end

    subgraph Next.js 16 App Router
        RPC --> SSR["Async Leaf: CockpitStream (await connection())"]
        SSR --> UI1["Statutory Deadlines Strip (14th / 20th / 22nd / 24th)"]
        SSR --> UI2["Total Rupee ITC at Risk (₹XX,XXX.XX)"]
        SSR --> UI3["Client Portfolio Grid (6 Discrete States)"]
        SSR --> UI4["Empirical Capacity Card ('based on N trials')"]
    end
```

### 1.1 Core Principles

1. **Real Rows Only (Zero Invention Rule)**:
   - Every metric, client count, rupee sum, and status indicator displayed on the Cockpit is derived directly and deterministically from active rows in PostgreSQL.
   - Zero hardcoded fallback numbers, zero mock benchmark cards, and zero synthetic vanity metrics. If zero invoices are at risk, the Cockpit renders `₹0.00`. If zero clients are onboarded, counts display `0`.

2. **Strict Human Filing Boundary**:
   - The Cockpit monitors compliance readiness, tracks deadlines, and surfaces portal-ready exports (IMS Action Sheets, GSTR-1 JSON, Recon HTML).
   - The system **never auto-files returns** and stores **no GST portal passwords or OTP tokens**. Statutory return submission stays strictly human on the official Goods and Services Tax Network (GSTN) portal (`gst.gov.in`).

3. **Empirical Productivity Claims Only**:
   - Firm capacity multipliers and time-reduction metrics are derived **strictly from empirical user-entered `time_trials` rows**.
   - If zero time trials have been recorded ($N = 0$), all capacity and time-saving widgets are **completely absent** from the UI.
   - When trials exist ($N \ge 1$), claims are calculated via exact arithmetic and must explicitly cite the sample size: `"based on N trials"` (or `"based on 1 trial"`).

4. **Multi-Tenant Row Level Security (RLS)**:
   - All data access is strictly partitioned by `firm_id`. Accountants belonging to Firm A cannot discover, aggregate, or view compliance metrics or clients belonging to Firm B.
   - Aggregate statistics are compiled via a security-definer PostgreSQL procedure (`public.firm_overview(p_firm_id uuid)`) that cryptographically verifies the caller's active firm membership (`is_firm_member(p_firm_id)`) before executing.

5. **Next.js 16 PPR Compliance**:
   - Layout navigation shells, sidebars, and statutory static headers prerender statically into instant edge cache shells.
   - Dynamic data access, wall-clock time evaluation, and database queries are strictly isolated inside React `<Suspense>` boundaries and enforce `await connection()` precedence before executing any timestamp logic.

---

## 2. Core Philosophy: Real Rows & Zero Hallucination

A foundational design flaw in modern accounting SaaS is the fabrication of artificial benchmarks (e.g., claiming "saves 15 hours a week" or displaying synthetic demo statistics when user data is empty). GST Saathi adheres to a non-negotiable **Data Defensibility Standard**.

### 2.1 The Real Rows Only Policy

| Cockpit Surface | Prohibited Behavior | Mandatory Engineering Standard |
|---|---|---|
| **Client Portfolio Counts** | Hardcoding sample counts (e.g., "52 clients", "48 matched") or showing demo rows when unauthenticated. | Execute `COUNT(*)` against `public.clients` where `firm_id = session.firm.id AND deleted_at IS NULL`. |
| **ITC Exposure Radar** | Displaying estimated or national average risk figures (e.g., "Industry avg 8% ITC lost"). | Calculate exact arithmetic sum of unaccepted mismatches and blocked credits in paise: `SUM(tax_difference_paise) / 100.0`. |
| **Filing Deadlines** | Static hardcoded calendar countdowns that do not account for state categories or leap years. | Compute calendar day deltas dynamically using `src/lib/period.ts` anchored to request-time timestamps. |
| **Productivity Benchmarks** | Advertising ungrounded speedup claims (e.g., "3x faster", "99.8% automated"). | Derive claims exclusively from `public.time_trials`. If $N = 0$, completely suppress all capacity UI cards. |

### 2.2 Invariant Language Requirements

To maintain statutory accuracy and prevent legal misrepresentation under the Central Goods and Services Tax Act, 2017 (CGST Act), all Cockpit UI components, headers, tooltips, and documentation must adhere to the following mandatory invariants:

> [!IMPORTANT]
> **Statutory Notice Invariant**:
> Every view rendering return deadlines or filing countdowns must prominently display the exact notice:
> *"Statutory compliance schedule: verify dates on the GST portal."*

> [!IMPORTANT]
> **IMS Default Action Invariant**:
> When referencing the Invoice Management System (IMS) or GSTR-2B generation on the 14th:
> - **PROHIBITED**: NEVER state *"IMS is mandatory since April 2026"*.
> - **MANDATORY**: ALWAYS state:
>   > *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."*

> [!IMPORTANT]
> **Section 50 Interest Invariant**:
> When referencing potential interest liabilities arising from delayed tax payment or wrongful ITC availment:
> - **PROHIBITED**: NEVER quote a specific fixed interest rate (e.g., do not say *"18% per annum"* or *"24% under GST"*).
> - **MANDATORY**: ALWAYS state:
>   > *"Interest under Section 50"*

---

## 3. Client Compliance Status State Machine

To prevent ambiguous statuses (such as "In Progress" or "Pending"), every client in the Cockpit is classified into exactly one of **six discrete, mutually exclusive states** for a selected return period `fp` (`MMYYYY`).

```mermaid
stateDiagram-v2
    [*] --> NoActivityYet: Client Onboarded

    NoActivityYet --> DocumentsWaiting: Inward Bills Uploaded OR 2B Imported
    DocumentsWaiting --> NeedsReview: Inward Bills Awaiting Verification
    
    NeedsReview --> IssuesFound: Unmatched / Blocked ITC / Section 17(5) / Cases
    NeedsReview --> ReadyForReview: All Invoices Matched & Reconciled
    
    IssuesFound --> ReadyForReview: Discrepancies Resolved / Accepted by CA
    
    ReadyForReview --> Exported: Return Export Approved & Generated (SHA-256)
    
    Exported --> [*]
```

### 3.1 The 6 Discrete Status Definitions

| State Label | Database Trigger Condition | UI Token Presentation | Practitioner Operational Meaning |
|---|---|---|---|
| **1. No activity yet** | No return period created, or zero purchase bills, zero sales invoices, zero GSTR-2B imports, and zero dispute cases exist. | `bg-surface` border `border-line` text `text-muted` | Newly onboarded client or idle period. Accountant is waiting for the client to begin activity. |
| **2. Documents waiting** | OCR or document extraction queue pending (`documentsWaiting > 0`), or inward purchase bills exist without counterpart GSTR-2B imported. | `bg-surface` border `border-accent/40` text `text-ink` | Document intake in flight. Inward bills queued for OCR or counterpart return data waiting for import. |
| **3. Needs review** | One or more inward purchase bills require human accountant review/verification (`billsNeedingReview > 0`), but no statutory issues or disputes exist. | `bg-surface` border `border-line` text `text-ink` font-medium | Extraction complete; CA staff must review line items or verify OCR confidence before reconciliation. |
| **4. Issues found** | Reconciliation detected unresolved tax differences (`rupeesAtRisk > 0`), unmatched invoices (`unmatchedInvoices > 0`), or active supplier dispute cases (`openCases > 0`). | `bg-surface` border `border-line` text `text-ink` font-semibold (accompanied by warning icon) | High ITC risk or supplier non-compliance. Requires vendor communication, credit reversal, or dispute escalation. |
| **5. Ready for review** | Reconciliation run completed (`hasReconciledRun = true`), zero unmatched invoices, zero open dispute cases, zero rupees at risk, but no signed export generated yet. | `bg-surface` border `border-accent` text `text-accent` font-semibold | Mathematical and statutory checks pass. Ready for final Chartered Accountant pre-filing sign-off. |
| **6. Exported** | An approved statutory export record exists in `public.exports` for this client and period with valid `approved_by`, `approved_at`, and 64-character SHA-256 `payload_hash` (`hasExportedActivePeriod = true`). | `bg-surface` border `border-line` text `text-ink` (with lock/check badge) | Cryptographically sealed export (IMS CSV, Recon Summary, or GSTR-1 JSON) downloaded for portal action. |

### 3.2 Exact Precedence Hierarchy

When evaluating the compliance status of a client for period `fp`, the evaluation order is strict and deterministic. Precedence is evaluated from top to bottom (first matching condition wins):

$$\begin{aligned}
\text{Status} = \begin{cases}
\text{'Exported'} & \text{if } \text{hasExportedActivePeriod} = \text{true} \\
\text{'Issues found'} & \text{else if } (\text{openCases} > 0 \lor \text{unmatchedInvoices} > 0 \lor \text{rupeesAtRisk} > 0) \\
\text{'Needs review'} & \text{else if } \text{billsNeedingReview} > 0 \\
\text{'Documents waiting'} & \text{else if } \text{documentsWaiting} > 0 \\
\text{'Ready for review'} & \text{else if } \text{hasReconciledRun} = \text{true} \land \text{hasExportedActivePeriod} = \text{false} \\
\text{'No activity yet'} & \text{otherwise (zero documents, zero bills, zero runs, zero cases)}
\end{cases}
\end{aligned}$$

### 3.3 TypeScript State Derivation Engine (`status.ts`)

The canonical state derivation logic in `src/lib/cockpit/status.ts` implements this exact precedence:

```typescript
// src/lib/cockpit/status.ts

import type {
  ClientCockpitStatus,
  StatusDerivationInput,
  UrgencyScoreInput,
} from './types';

/**
 * Derives the statutory cockpit status for a client.
 *
 * Precedence Rules:
 * 1. If `hasExportedActivePeriod`: 'Exported' (return export approved and generated for the active cycle)
 * 2. If `openCases > 0` or `unmatchedInvoices > 0` or `rupeesAtRisk > 0`: 'Issues found' (statutory risk or active supplier dispute)
 * 3. If `billsNeedingReview > 0`: 'Needs review' (purchase bills awaiting human accountant review/verification)
 * 4. If `documentsWaiting > 0`: 'Documents waiting' (OCR/extraction queue pending)
 * 5. If `hasReconciledRun && !hasExportedActivePeriod`: 'Ready for review' (all invoices matched, ready for CA sign-off)
 * 6. If zero documents, zero bills, zero runs, zero cases: 'No activity yet'
 */
export function deriveClientStatus(
  input?: StatusDerivationInput | null
): ClientCockpitStatus {
  if (!input) {
    return 'No activity yet';
  }

  // 1. Exported: Return export approved and generated for the active cycle
  if (input.hasExportedActivePeriod) {
    return 'Exported';
  }

  // 2. Issues found: Statutory risk or active supplier dispute
  const openCases = Math.max(0, input.openCases ?? 0);
  const unmatchedInvoices = Math.max(0, input.unmatchedInvoices ?? 0);
  const rupeesAtRisk = Math.max(0, input.rupeesAtRisk ?? 0);
  if (openCases > 0 || unmatchedInvoices > 0 || rupeesAtRisk > 0) {
    return 'Issues found';
  }

  // 3. Needs review: Purchase bills awaiting human accountant review/verification
  const billsNeedingReview = Math.max(0, input.billsNeedingReview ?? 0);
  if (billsNeedingReview > 0) {
    return 'Needs review';
  }

  // 4. Documents waiting: OCR/extraction queue pending
  const documentsWaiting = Math.max(0, input.documentsWaiting ?? 0);
  if (documentsWaiting > 0) {
    return 'Documents waiting';
  }

  // 5. Ready for review: All invoices matched, ready for CA sign-off
  if (input.hasReconciledRun && !input.hasExportedActivePeriod) {
    return 'Ready for review';
  }

  // 6. No activity yet: Zero documents, zero bills, zero runs, zero cases
  return 'No activity yet';
}
```

### 3.4 Urgency Score Formulation

To ensure high-risk clients surface at the top of the Cockpit grid, GST Saathi calculates a deterministic composite urgency score $U$:

$$U = \lfloor \frac{\text{rupeesAtRisk}}{1000} \rfloor + 100 \times \text{openCases} + 20 \times \text{billsNeedingReview} + 5 \times \text{documentsWaiting} + S_{\text{deadline}}$$

where $S_{\text{deadline}}$ adds statutory urgency:
- Overdue ($\Delta d < 0$): $+200$
- Due today ($\Delta d = 0$): $+150$
- Due within 2 days ($\Delta d \le 2$): $+80$
- Due within 5 days ($\Delta d \le 5$): $+40$
- Due within 10 days ($\Delta d \le 10$): $+15$
- Due in $> 10$ days: $+0$

If a client's status is `'Exported'`, the urgency score is capped at zero ($U = 0$).

---

## 4. Cockpit Metrics & Statutory Deadlines

The Cockpit features an executive compliance header providing cross-client risk quantification and a dynamic statutory milestone countdown strip.

### 4.1 Statutory Compliance Milestones

The GST compliance cycle is anchored to strict statutory calendar dates in the month subsequent to the tax period (or subsequent to the quarter for QRMP filers):

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                        Monthly GST Statutory Compliance Strip                          │
├────────────────────┬──────────────────────────────────────┬────────────────────────────┤
│ 11th of the Month  │ 14th of the Month                    │ 20th / 22nd / 24th         │
├────────────────────┼──────────────────────────────────────┼────────────────────────────┤
│ Form GSTR-1 Due    │ Form GSTR-2B Generation & IMS Cutoff │ Form GSTR-3B Due Date      │
│ Outward supplies   │ Counterpart invoices auto-drafted.   │ Summary return & tax pay.  │
│ filed by suppliers │ Unacted invoices treated as accepted │ Regular: 20th              │
│ (13th for QRMP)    │                                      │ QRMP Cat 1: 22nd, Cat 2: 24│
└────────────────────┴──────────────────────────────────────┴────────────────────────────┘
```

#### 1. Form GSTR-2B Auto-Generation (14th of the Month)
- **Statutory Anchor**: Under CGST Rule 60(7), Form GSTR-2B is auto-generated on the **14th of the subsequent month** based on supplies declared by vendors in GSTR-1 / IFF by the 13th.
- **IMS Impact**: Unacted IMS invoices freeze into GSTR-2B credit on this date.
- **Mandatory Copy**: *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."*

#### 2. Form GSTR-3B Due Date (20th / 22nd / 24th)
- **Regular Scheme**: Filed on or before the **20th of the subsequent month** for all taxpayers not registered under QRMP.
- **QRMP Scheme (Quarterly Return Monthly Payment)**:
  - Staggered quarterly due date governed by Notification No. 82/2020-Central Tax:
  - **Category 1 States (Due: 22nd of the month following quarter)**:
    Chhattisgarh (22), Madhya Pradesh (23), Gujarat (24), Daman & Diu (25), Dadra & Nagar Haveli (26), Maharashtra (27), Karnataka (29), Goa (30), Lakshadweep (31), Kerala (32), Tamil Nadu (33), Puducherry (34), Andaman & Nicobar Islands (35), Telangana (36), Andhra Pradesh (37).
  - **Category 2 States (Due: 24th of the month following quarter)**:
    Jammu & Kashmir (01), Himachal Pradesh (02), Punjab (03), Chandigarh (04), Uttarakhand (05), Haryana (06), Delhi (07), Rajasthan (08), Uttar Pradesh (09), Bihar (10), Sikkim (11), Arunachal Pradesh (12), Nagaland (13), Manipur (14), Mizoram (15), Tripura (16), Meghalaya (17), Assam (18), West Bengal (19), Jharkhand (20), Odisha (21), Ladakh (38).

#### 3. Countdown Calculation Logic (`calculateDeadlineCountdowns`)
The countdown function in `src/lib/cockpit/queries.ts` computes exact calendar days remaining from the current Indian Standard Time (IST) request date $D_{\text{req}}$ to the statutory due date $D_{\text{statutory}}$:

```typescript
export function calculateDeadlineCountdowns(referenceDate?: Date | string): {
  daysToNextGstr2b: number;
  daysToNextGstr3b: number;
} {
  const now = referenceDate ? new Date(referenceDate) : new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  const currentDay = now.getDate();

  // GSTR-2B: auto-generated on the 14th
  const target2b =
    currentDay <= 14
      ? new Date(currentYear, currentMonth, 14)
      : new Date(currentYear, currentMonth + 1, 14);

  // GSTR-3B: regular return due on the 20th
  const target3b =
    currentDay <= 20
      ? new Date(currentYear, currentMonth, 20)
      : new Date(currentYear, currentMonth + 1, 20);

  const startOfToday = new Date(currentYear, currentMonth, currentDay).getTime();
  const startOf2b = new Date(target2b.getFullYear(), target2b.getMonth(), target2b.getDate()).getTime();
  const startOf3b = new Date(target3b.getFullYear(), target3b.getMonth(), target3b.getDate()).getTime();

  const msPerDay = 1000 * 60 * 60 * 24;
  const daysToNextGstr2b = Math.round((startOf2b - startOfToday) / msPerDay);
  const daysToNextGstr3b = Math.round((startOf3b - startOfToday) / msPerDay);

  return {
    daysToNextGstr2b: Math.max(0, daysToNextGstr2b),
    daysToNextGstr3b: Math.max(0, daysToNextGstr3b),
  };
}
```

Every view showing these countdowns carries the non-negotiable footnote:
> *"Statutory compliance schedule: verify dates on the GST portal."*

### 4.2 Cross-Client ITC at Risk Metric

The Cockpit aggregates total Input Tax Credit currently at risk across the firm's entire active portfolio.

$$\text{Total ITC at Risk (₹)} = \frac{1}{100} \sum_{k \in \text{Clients}} \left( \sum_{i \in \text{Mismatches}_k} \text{diff\_paise}_i + \sum_{j \in \text{Missing}_k} \text{tax\_paise}_j + \sum_{m \in \text{Blocked}_k} \text{blocked\_paise}_m \right)$$

- **Currency Formatting**: Rendered strictly using the Indian Rupee symbol and standard numbering format (`₹XX,XXX.XX`):
  ```typescript
  export function formatInrRupees(rupees: number): string {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(rupees);
  }
  ```
- **Audit Defensibility**: If a firm has 12 clients and none have discrepancies, the metric displays `₹0.00`. It is never padded with industry estimates or hypothetical savings.

---

## 5. Time Trials & Capacity Arithmetic Engine

Accounting technology providers frequently make unfounded claims (e.g., "enables 10x capacity"). In GST Saathi, firm capacity multipliers and time-reduction metrics are treated as **strictly empirical scientific measurements**.

### 5.1 Database Schema: `public.time_trials`

Defined in `supabase/migrations/20261101000200_cockpit.sql`:

```sql
-- Migration 200: Cockpit Overview and Time Trials
-- Table: public.time_trials

create table if not exists public.time_trials (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  client_id uuid references public.clients(id) on delete set null,
  batch_label text not null,
  bills_count integer not null check (bills_count > 0),
  manual_minutes numeric(10, 2) not null check (manual_minutes >= 0),
  platform_minutes numeric(10, 2) not null check (platform_minutes >= 0),
  notes text,
  measured_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz
);

comment on table public.time_trials is 'Empirical time-trial benchmark measurements comparing manual vs platform processing minutes.';
comment on column public.time_trials.firm_id is 'Firm conducting or owning the time trial.';
comment on column public.time_trials.client_id is 'Optional client whose bills were measured.';
comment on column public.time_trials.batch_label is 'Descriptive label for the bill batch measured.';
comment on column public.time_trials.bills_count is 'Count of bills in the measured batch (must be > 0).';
comment on column public.time_trials.manual_minutes is 'Measured accountant minutes spent manually processing the batch.';
comment on column public.time_trials.platform_minutes is 'Measured minutes spent processing the batch on GST Saathi platform.';
comment on column public.time_trials.notes is 'Optional qualitative notes or context for the trial.';
comment on column public.time_trials.measured_by is 'User who conducted or recorded the empirical measurement.';

-- Indexes on time_trials
create index if not exists idx_time_trials_firm_id on public.time_trials (firm_id);
create index if not exists idx_time_trials_client_id on public.time_trials (client_id);

-- Updated_at trigger for time_trials
drop trigger if exists set_time_trials_updated_at on public.time_trials;
create trigger set_time_trials_updated_at
  before update on public.time_trials
  for each row
  execute function public.set_updated_at();

-- RLS Enforcement
alter table public.time_trials enable row level security;

create policy "time_trials_select"
  on public.time_trials for select
  using (
    public.is_firm_member(firm_id)
    or public.is_platform_admin()
  );

create policy "time_trials_insert"
  on public.time_trials for insert
  with check (
    public.is_firm_member(firm_id)
    or public.is_platform_admin()
  );

create policy "time_trials_update"
  on public.time_trials for update
  using (
    public.is_firm_member(firm_id)
    or public.is_platform_admin()
  )
  with check (
    public.is_firm_member(firm_id)
    or public.is_platform_admin()
  );

create policy "time_trials_delete"
  on public.time_trials for delete
  using (
    public.is_firm_admin(firm_id)
    or public.is_platform_admin()
  );
```

### 5.2 Mathematical Derivation of Capacity Metrics

Let a firm have $N$ recorded time trials:

$$\mathcal{T} = \left\{ (M_i, P_i, C_i) \right\}_{i=1}^N$$

where:
- $M_i$ is the manual duration in minutes for trial $i$.
- $P_i$ is the platform duration in minutes for trial $i$.
- $C_i$ is the number of bills processed in trial $i$.

#### 1. Aggregate Duration Sums
$$S_{\text{manual}} = \sum_{i=1}^N M_i, \quad S_{\text{platform}} = \sum_{i=1}^N P_i, \quad C_{\text{total}} = \sum_{i=1}^N C_i$$

#### 2. Saved Time
$$\text{Saved Minutes} = S_{\text{manual}} - S_{\text{platform}}$$

#### 3. Average Time Reduction Percentage
$$\text{Average Reduction (\%)} = \text{round}\left( \frac{S_{\text{manual}} - S_{\text{platform}}}{S_{\text{manual}}} \times 100 \right)$$

#### 4. Empirical Capacity Multiplier
$$K = \frac{S_{\text{manual}}}{S_{\text{platform}}}$$

### 5.3 TypeScript Capacity Savings Engine (`computeCapacitySavings`)

Implemented in `src/lib/cockpit/queries.ts`:

```typescript
export function computeCapacitySavings(
  trials: TimeTrialItem[]
): CapacityMetrics | null {
  if (!trials || !Array.isArray(trials) || trials.length === 0) {
    return null;
  }

  let totalBills = 0;
  let totalManualMinutes = 0;
  let totalPlatformMinutes = 0;

  for (const trial of trials) {
    const bills = Number(trial.billsCount || trial.bills_count || 0);
    const manual = Number(trial.manualMinutes || trial.manual_minutes || 0);
    const platform = Number(trial.platformMinutes || trial.platform_minutes || 0);

    totalBills += Number.isFinite(bills) ? bills : 0;
    totalManualMinutes += Number.isFinite(manual) ? manual : 0;
    totalPlatformMinutes += Number.isFinite(platform) ? platform : 0;
  }

  const savedMinutes = totalManualMinutes - totalPlatformMinutes;
  const averageReductionPercent =
    totalManualMinutes > 0
      ? Math.round(((totalManualMinutes - totalPlatformMinutes) / totalManualMinutes) * 100)
      : 0;

  const count = trials.length;
  const label = count === 1 ? 'based on 1 trial' : `based on ${count} trials`;

  return {
    hasTrials: true,
    trialsCount: count,
    totalBills,
    totalManualMinutes,
    totalPlatformMinutes,
    savedMinutes,
    averageReductionPercent,
    label,
  };
}
```

### 5.4 UI Display Rules for Capacity Claims

1. **Zero Trials Case ($N = 0$)**:
   - The capacity card, multiplier badge, and time-savings widgets are **completely absent** from the Cockpit.
   - Zero hallucinated numbers: no estimated percentages, no placeholder multipliers.
2. **Empirical Case ($N \ge 1$)**:
   - Every claim **must explicitly include the sample size qualification**:
     > *"87% average time reduction (based on 3 trials)"*
     > *"170 minutes saved (based on 1 trial)"*
   - Rounding up to flattering vanity numbers (e.g. claiming "90%" when the math is 86.6%) is strictly prohibited.

---

## 6. Multi-Tenant Security & PostgreSQL RPC

To maintain millisecond responsiveness while adhering to strict PostgreSQL Row Level Security, the Cockpit reads aggregate data through a dedicated `SECURITY DEFINER` stored procedure: `public.firm_overview(p_firm_id uuid)`.

### 6.1 RPC Implementation: `public.firm_overview`

```sql
-- Migration: 20261101000200_cockpit.sql

create or replace function public.firm_overview(p_firm_id uuid)
returns table (
  client_id uuid,
  client_name text,
  client_gstin text,
  filing_scheme text,
  documents_waiting bigint,
  bills_needing_review bigint,
  unreconciled_periods bigint,
  open_cases bigint,
  rupees_at_risk numeric,
  next_deadline text,
  last_activity timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- 1. Check authentication
  if auth.uid() is null then
    raise exception 'UNAUTHENTICATED';
  end if;

  -- 2. Validate membership in firm or platform admin
  if not (public.is_firm_member(p_firm_id) or public.is_platform_admin()) then
    raise exception 'FORBIDDEN_NOT_FIRM_MEMBER';
  end if;

  -- 3. Return overview rows for all active clients of the firm
  return query
  select
    c.id as client_id,
    coalesce(nullif(c.trade_name, ''), c.legal_name) as client_name,
    c.gstin as client_gstin,
    c.scheme::text as filing_scheme,
    (
      select count(*)::bigint
      from public.documents d
      where d.client_id = c.id
        and d.deleted_at is null
        and d.status::text in ('uploaded', 'queued', 'extracting')
    ) as documents_waiting,
    (
      select count(*)::bigint
      from public.invoices i
      where i.client_id = c.id
        and i.deleted_at is null
        and i.status::text in ('needs_review', 'flagged')
    ) as bills_needing_review,
    (
      select count(distinct b.period_fp)::bigint
      from public.invoices b
      where b.client_id = c.id
        and b.deleted_at is null
        and not exists (
          select 1
          from public.reconciliation_runs rr
          where rr.client_id = c.id
            and rr.period_fp = b.period_fp
            and rr.deleted_at is null
            and (
              rr.status = 'approved'
              or exists (
                select 1
                from public.reconciliation_results rres
                where rres.run_id = rr.id
                  and rres.user_decision is not null
                  and rres.user_decision <> 'none'
              )
            )
        )
    ) as unreconciled_periods,
    (
      select count(*)::bigint
      from public.cases cs
      where cs.client_id = c.id
        and cs.deleted_at is null
        and cs.state::text in ('open', 'awaiting_supplier')
    ) as open_cases,
    coalesce(
      (
        select sum(cs.total_itc_at_risk)::numeric
        from public.cases cs
        where cs.client_id = c.id
          and cs.deleted_at is null
          and cs.state::text in ('open', 'awaiting_supplier')
      ),
      0::numeric
    ) as rupees_at_risk,
    coalesce(
      (
        select to_char(min(rp.due_date), 'YYYY-MM-DD')
        from public.return_periods rp
        where rp.client_id = c.id
          and rp.deleted_at is null
          and rp.status <> 'filed'
          and rp.due_date >= current_date
      ),
      (
        select to_char(min(rp.due_date), 'YYYY-MM-DD')
        from public.return_periods rp
        where rp.client_id = c.id
          and rp.deleted_at is null
          and rp.status <> 'filed'
      ),
      (
        select to_char(min(a.due_date), 'YYYY-MM-DD')
        from public.alerts a
        where a.client_id = c.id
          and a.deleted_at is null
          and a.status = 'open'
          and a.due_date is not null
      ),
      case
        when c.scheme::text = 'composition' then
          to_char(date_trunc('quarter', current_date) + interval '3 months' + interval '17 days', 'YYYY-MM-DD')
        when c.scheme::text = 'qrmp' then
          case
            when extract(day from current_date) <= 13 then
              to_char(make_date(extract(year from current_date)::int, extract(month from current_date)::int, 13), 'YYYY-MM-DD')
            when extract(day from current_date) <= 22 then
              to_char(make_date(extract(year from current_date)::int, extract(month from current_date)::int, 22), 'YYYY-MM-DD')
            else
              to_char((date_trunc('month', current_date) + interval '1 month' + interval '12 days')::date, 'YYYY-MM-DD')
          end
        else
          case
            when extract(day from current_date) <= 11 then
              to_char(make_date(extract(year from current_date)::int, extract(month from current_date)::int, 11), 'YYYY-MM-DD')
            when extract(day from current_date) <= 20 then
              to_char(make_date(extract(year from current_date)::int, extract(month from current_date)::int, 20), 'YYYY-MM-DD')
            else
              to_char((date_trunc('month', current_date) + interval '1 month' + interval '10 days')::date, 'YYYY-MM-DD')
          end
      end
    ) as next_deadline,
    coalesce(
      (
        select max(act)
        from (
          select d.created_at as act from public.documents d where d.client_id = c.id and d.deleted_at is null
          union all
          select i.created_at from public.invoices i where i.client_id = c.id and i.deleted_at is null
          union all
          select cs.created_at from public.cases cs where cs.client_id = c.id and cs.deleted_at is null
          union all
          select rr.created_at from public.reconciliation_runs rr where rr.client_id = c.id and rr.deleted_at is null
        ) acts
      ),
      c.updated_at
    ) as last_activity
  from public.clients c
  where c.firm_id = p_firm_id
    and c.deleted_at is null
  order by c.legal_name asc;
end;
$$;

revoke all on function public.firm_overview(uuid) from public, anon;
grant execute on function public.firm_overview(uuid) to authenticated;
```

---

## 7. Next.js 16 Partial Prerendering (PPR) Architecture

Under Next.js 16 with Cache Components enabled (`cacheComponents: true` in `next.config.ts`), routes compile a static HTML shell at build time while dynamically streaming request-time data.

### 7.1 The Unstable Value Precedence Rule

When generating static shells, Next.js intercepts non-deterministic calls:
- `Date.now()`, `new Date()`
- `Math.random()`
- `crypto.randomUUID()`

If a Server Component invokes `new Date()` (to calculate deadline countdowns) before signaling request-time execution context, the prerender compilation halts and fails with:
```txt
Route "/app": Next.js encountered the unstable value `Date.now()` while prerendering.
Learn more: https://nextjs.org/docs/messages/blocking-prerender-current-time
```

#### The Mandatory Resolution:
1. **Never call `new Date()` in the top-level scope of a Server Component.**
2. **Always await a request-time signal FIRST**:
   - `await connection()` from `next/server`
   - or session authentication helpers (`const session = await requireFirmRole('staff')` which resolves `await cookies()`).
3. **Wrap the dynamic Server Component in a `<Suspense>` boundary** so parent layouts and page titles compile into static instant shells.

### 7.2 Canonical Page Architecture (`/app/page.tsx`)

Implemented in `src/app/(app)/app/page.tsx`:

```tsx
// src/app/(app)/app/page.tsx
import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { requireFirmRole } from '@/lib/auth/roles';
import { getFirmCockpitOverview, getTimeTrials } from '@/lib/cockpit/queries';
import { withDemoTimeout } from '@/lib/auth/dev-mock';
import { checkIsDemoMode } from '@/lib/env';
import type { FirmCockpitOverview, TimeTrialItem } from '@/lib/cockpit/types';
import { CockpitOverview } from '@/components/cockpit/CockpitOverview';
import { CockpitLoadingSkeleton } from './loading';

export const instant = false;

export const metadata: Metadata = {
  title: 'Practitioner Cockpit | GST Saathi',
  description:
    'Multi-client GST compliance overview, statutory deadline countdowns, and ITC risk tracking for accounting firms.',
};

interface PageProps {
  searchParams?: Promise<{ fp?: string }>;
}

export default async function AccountantCockpitPage({ searchParams }: PageProps) {
  // In Next.js 16, searchParams is a Promise: unwrap it if provided
  if (searchParams) {
    await searchParams;
  }

  return (
    <div className="space-y-8">
      {/* 1. Header: Practice Overview & Quick Action links (Prerendered Shell) */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            Practice Overview &amp; Cockpit
          </h1>
          <p className="mt-1 text-base text-muted">
            Manage client compliance, track statutory filing deadlines, and triage ITC risk across your firm portfolio.
          </p>
        </div>

        {/* Quick Action Links with >= 48px touch targets */}
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/app/clients/new"
            className="inline-flex items-center justify-center rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover transition-colors min-h-[48px] focus:outline-none focus:ring-2 focus:ring-accent"
          >
            + Add Client
          </Link>
          <Link
            href="/app/trials"
            className="inline-flex items-center justify-center rounded-lg border border-line bg-surface px-4 py-2.5 text-sm font-medium text-ink hover:bg-surface/80 transition-colors min-h-[48px] focus:outline-none focus:ring-2 focus:ring-accent"
          >
            Time Trials
          </Link>
          <Link
            href="/app/calendar"
            className="inline-flex items-center justify-center rounded-lg border border-line bg-surface px-4 py-2.5 text-sm font-medium text-ink hover:bg-surface/80 transition-colors min-h-[48px] focus:outline-none focus:ring-2 focus:ring-accent"
          >
            Filing Calendar
          </Link>
        </div>
      </header>

      {/* 2. Dynamic content deferred to request time behind Suspense boundary */}
      <Suspense fallback={<CockpitLoadingSkeleton />}>
        <CockpitDynamicContent />
      </Suspense>
    </div>
  );
}

/**
 * Async Server Component: executes strictly at request time.
 * Adheres strictly to Next.js 16 Partial Prerendering rules:
 * - Await connection() FIRST before any dynamic calls (Date.now(), auth, queries).
 * - Await requireFirmRole('staff').
 * - In demo mode: protected with withDemoTimeout.
 */
async function CockpitDynamicContent() {
  // 1. Establish request-time context FIRST before any dynamic calls
  await connection();

  // 2. Authorize firm staff membership
  const session = await requireFirmRole('staff');
  const firmId = session.firm.id;
  const isDemo = checkIsDemoMode();

  // 3. Load firm cockpit overview and time trials
  const loadCockpitData = async (): Promise<{
    overview: FirmCockpitOverview;
    trials: TimeTrialItem[];
  }> => {
    const [overview, trials] = await Promise.all([
      getFirmCockpitOverview(firmId),
      getTimeTrials(firmId),
    ]);
    return { overview, trials };
  };

  const { overview, trials } = isDemo
    ? await withDemoTimeout(loadCockpitData(), 1500)
    : await loadCockpitData();

  return (
    <CockpitOverview
      overview={overview}
      trials={trials}
      isDemo={isDemo}
    />
  );
}
```

---

## 8. Frontend Design System & Accessibility

In strict adherence to the project design tokens and UI rules:
1. **Light Theme Only**:
   - Zero dark mode variants (`dark:` classes are forbidden).
   - Zero gradients, pastels, or neon washes.
2. **Tokens Only**:
   - Styling consumes exclusively `background`, `surface`, `ink`, `muted`, `line`, `accent`, `accent-hover`, `on-accent`. Zero raw hex values (`#FFFFFF`, `#1E293B`).
3. **Touch Target Size**:
   - All interactive triggers, period selectors, and action buttons maintain a minimum bounding box of **48px × 48px** (`min-h-[48px] min-w-[48px]`).
4. **Accessible Status Communication**:
   - Status is **never communicated by color alone**. Badges combine high-contrast typography, explicit plain-English status words, and distinct border styles.

---

## 9. Verification & Audit Checklist

Before releasing changes to the Cockpit or statutory deadline utilities, run this checklist:

| Verification Item | Target Standard | Automated Check Command |
|---|---|---|
| **Zero Hardcoded Hex Codes** | Only design tokens (`ink`, `muted`, `surface`, etc.) in JSX/CSS. | `pnpm check-tokens` |
| **Next.js 16 PPR Build** | Zero `blocking-prerender-current-time` errors during compilation. | `pnpm build` |
| **Section 50 Invariant** | Prose never states "18%" or "24%". States *"Interest under Section 50"*. | `git grep -i "18%" src/ components/` |
| **IMS Wording Invariant** | Prose states *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th"*. | `git grep -i "mandatory since April" src/` |
| **Statutory Notice Invariant** | Notice states *"Statutory compliance schedule: verify dates on the GST portal"*. | Verification in `queries.test.ts` / UI tests |
| **Empirical Capacity Invariant** | Multipliers omitted when $N=0$; explicit "based on N trials" when $N \ge 1$. | `pnpm test src/lib/cockpit` |
| **6-State Derivation** | Exact precedence verified across all 27 branch tests. | `pnpm test src/lib/cockpit/status.test.ts` |
