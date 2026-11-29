# Reality Audit — Lane J: Prompts 6–7 (Exports & Accountant Cockpit)

**Project root:** `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main`  
**Audit date:** 2026-11-12  
**Scope:** Strictly read-only code & schema inspection of Prompts 6–7 (`docs/PROMPT_PLAN.md` lines 286–360) and all live export, sales, return-draft, cockpit KPI, time-trial, and deadline-calendar paths.

---

## Executive Verdict

**Prompts 6 and 7 are UNBUILT.** Beyond the foundational database tables (`20261101000070_sales_returns.sql`), Zod schemas (`src/lib/domain/{returns,sales}.ts`), pure statutory date math (`src/lib/period.ts`), and the basic Phase-1 workspace/client pages (`/app`, `/app/clients`), **zero export generators, zero sales workflows, zero return readiness gates, zero `time_trials` tracking, and zero cross-client cockpit/calendar widgets exist in `src/`.**

Additionally, the current `/app` workspace and `/app/clients` pages contain **hardcoded/synthetic demo fallbacks (`12` active clients, cyclic statuses, mock bill `INV-2024-8841`)** when `isDemoMode` is active without an authenticated non-empty DB firm, and `getBillDetail()` contains a **hardcoded confidence fallback (`0.96` / `0.93` / `0.78`)** even in non-demo paths when `extraction_fields` lack confidence scores.

| # | Audit Area | Verdict | Short Summary |
|---|---|---|---|
| 1 | Exports Gate / Return Readiness Gate | **`MISSING`** | No `/exports` route, no `PreFilingModal`, no readiness validator; `Returns` tab renders `<ComingNext />`. |
| 2 | IMS Sheet Export | **`MISSING`** | Reconciliation UI saves `user_decision` to DB, but has zero CSV/XLSX/JSON export. |
| 3 | Reconciliation Summary Export | **`MISSING`** | `src/lib/export/` does not exist; `package.json` has zero Excel/CSV/PDF libraries. |
| 4 | Sales CSV Import/Export & Table Usage | **`MISSING` / `SCHEMA-ONLY`** | Zero Sales UI/import/export; `sales_invoices` & `return_drafts` unused; `sales_entries` seed-only; `return_periods` read-only for `status` label. |
| 5 | GSTR-1 JSON Export & GSTN Offline Tool Testing | **`MISSING` / `NEVER TESTED`** | `gstr1-builder.ts` does not exist; zero GSTR-1 JSON payloads exist; **never tested in the official GSTN offline tool**. |
| 6 | Cockpit Queries & KPI / Fake-Number Audit | **`PARTIAL` / `FAKE FALLBACKS`** | Only 1 KPI (`Active clients`) on `/app`; hardcoded `12` in `getClientCounts()` demo/empty fallback; hardcoded `0.96/0.93/0.78` confidence fallback in `getBillDetail()`. |
| 7 | `time_trials` Tracking / Table / UI | **`MISSING`** | Zero occurrences in migrations, types, `src/`, `scripts/`, or `docs/`. |
| 8 | Deadline Calendar (`return_periods`, route/widget) | **`PARTIAL`** | Pure date math (`src/lib/period.ts`) and per-client 14th IMS banner exist; zero `/calendar` route, zero `FilingCalendarWidget`, `return_periods.due_date` never queried. |

---

## 1. Exports Gate / Return Readiness Gate — `MISSING`

### Planned (`docs/PROMPT_PLAN.md`)
- `docs/PROMPT_PLAN.md` (lines 297–300, 315) specifies:
  - `src/app/(app)/app/clients/[id]/exports/page.tsx`
  - `src/components/exports/ExportCard.tsx`
  - `src/components/exports/PreFilingModal.tsx` (pre-filing sign-off modal with human confirmation checklist and explicit *"Filing returns remains 100% human on the GST portal"* boundary)

### Actual Codebase Reality
- **Routes & components absent:** None of `src/app/(app)/app/clients/[id]/exports/`, `src/components/exports/`, `src/lib/export/`, or `src/tests/export/` exist. Confirmed by Next.js build route table (`docs/qa/real-checks.md` lines 95–137): 26 routes total, with zero `/exports` or `/returns` routes.
- **Placeholder tab:** `src/components/clients/DetailTabs.tsx` (lines 31, 310–317) still renders `<ComingNext />` for the `Returns` tab:
  ```tsx
  {activeTab === 'returns' && (
    <div role="tabpanel" id="tabpanel-returns" aria-labelledby="tab-returns">
      <ComingNext
        title="Draft GSTR-1 and GSTR-3B returns"
        description="Review auto-drafted returns, preview tax liabilities and input tax credit, and export JSON for human portal filing."
      />
    </div>
  )}
  ```
  `src/components/clients/ComingNext.tsx` (line 12) defaults `scopeNotice` to: `"This milestone focuses on client onboarding and owner access. Upload and tax processing features will connect here next."`
- **No readiness gate logic:** No function in `src/lib/` checks return readiness (e.g., open `needs_review` bills, unresolved `reconciliation_results`, missing sales entries, Rule 37 reversals, or GSTR-2B import completeness). Only raw DB column `return_drafts.approved_by` and enum `return_status` (`'not_started' | 'draft' | 'in_review' | 'approved' | 'filed'`) exist in `supabase/migrations/20261101000070_sales_returns.sql` and `src/lib/domain/returns.ts`.

---

## 2. IMS Sheet Export — `MISSING`

### What Exists
- `src/components/recon/ReconciliationManager.tsx` and `src/components/recon/ReconResultsTable.tsx` display deterministic `ims_suggestion` badges (`Accept`, `Reject`, `Pending`, `None`) and `DecisionButtons.tsx` (lines 13–131) persists accountant decisions (`accepted`, `disputed`, `ignored`) via `setUserDecisionAction` -> `set_user_decision` RPC (`src/lib/recon/run.ts`).

### What Is Missing
- **Zero export capability:** Neither `ReconciliationManager.tsx`, `ReconResultsTable.tsx`, nor `src/lib/recon/` contains any button, server action, API route, or formatter to export IMS action sheets (CSV, Excel, or portal-uploadable IMS JSON).
- Repo-wide search of `src/` for `Blob(`, `createObjectURL`, `text/csv`, `xlsx`, `excel`, and `tally` returned **zero matches**.

---

## 3. Reconciliation Summary Export — `MISSING`

### Planned (`docs/PROMPT_PLAN.md`)
- `docs/PROMPT_PLAN.md` (lines 293–294, 313–314) specifies:
  - `src/lib/export/excel-builder.ts` (multi-tab workbook: Books Register, GSTR-2B Register, Reconciliation Matrix, Discrepancies, ITC at Risk)
  - `src/lib/export/tally-builder.ts` (Tally Prime CSV & XML voucher export)

### Actual Codebase Reality
- **`src/lib/export/` does not exist.**
- **Zero export libraries installed:** `package.json` (lines 28–36) lists only `@supabase/ssr`, `@supabase/supabase-js`, `next`, `react`, `react-dom`, `server-only`, and `zod`. There is no `exceljs`, `xlsx`, `papaparse`, `csv-stringify`, `pdfkit`, or `jspdf`.
- `ReconciliationManager.tsx` and `ReconResultsTable.tsx` support in-browser tab filtering and text search only; there is no download/export UI for reconciliation summaries, discrepancies, GSTR-2B imports (`Gstr2bManager.tsx`), or Tally vouchers.

---

## 4. Sales CSV Import/Export & Table Usage (`sales_invoices`, `sales_entries`, `return_drafts`, `return_periods`)

### 4.1 Sales CSV Import & Export — `MISSING`
- Only GSTR-2B CSV/JSON inward import exists (`src/lib/gstr2b/parse-csv.ts`, `src/lib/gstr2b/import.ts`, `src/components/gstr2b/Gstr2bUploadCard.tsx`).
- Although `doc_kind` includes `'sales_file'` and `sales_source` includes `'csv'` (`src/lib/domain/sales.ts` line 9), there is **zero** CSV parser, importer, exporter, server action, or UI page/component anywhere in `src/` for outward sales files, `sales_entries`, or `sales_invoices`.

### 4.2 Exact Usage Matrix Across `src/`, `supabase/`, and `scripts/`

| Table / File | Schema, RLS & Zod Types | Seed / Fixtures | Runtime Queries / Mutations in `src/` |
|---|---|---|---|
| **`sales_invoices`** | Defined in `supabase/migrations/20261101000070_sales_returns.sql` (L87–164), `src/lib/database.types.ts`, `src/lib/domain/sales.ts` (`salesInvoiceSchema`, L69–115). | None (`supabase/seed.sql` has 0 rows; `scripts/seed-fixtures.mjs` has 0 rows). | **ZERO.** Only referenced in `src/lib/database.types.ts`. |
| **`sales_entries`** | Defined in `20261101000070_sales_returns.sql` (L8–81), `src/lib/database.types.ts`, `src/lib/domain/sales.ts` (`salesEntrySchema`, L25–63). | 3 `[FAKE]` rows in `supabase/seed.sql` (L194–196) + fixture upserter in `scripts/seed-fixtures.mjs` (L380–392, L573–585). | **ZERO.** Only referenced in `src/lib/database.types.ts`. |
| **`return_drafts`** | Defined in `20261101000070_sales_returns.sql` (L251–351), audit trigger `trg_audit_return_drafts` in `20261101000090_audit_alerts.sql` (L245–259, L325–349), `src/lib/domain/returns.ts` (L63–94). | None. | **ZERO.** Only referenced in `src/lib/database.types.ts`. |
| **`return_periods`** | Defined in `20261101000070_sales_returns.sql` (L170–245), `src/lib/domain/returns.ts` (L24–57). | None in `supabase/seed.sql` (referenced in `20261101000090_audit_alerts.sql` trigger lookup). | **READ-ONLY IN ONE PLACE:** `enrichClientsWithDetails()` in `src/lib/clients/queries.ts` (L118–122) selects `client_id, status, deleted_at` to compute `deriveClientStatus()` (L23–59). Also mocked in `src/tests/clients/isolation.test.ts` (L77) & `search.test.ts` (L62). **Zero inserts/updates; `due_date`, `fp`, `return_type`, `filed_on`, and `ack_ref` are never queried.** |

---

## 5. GSTR-1 JSON Export & Official GSTN Offline Tool Testing — `MISSING` / `NEVER TESTED`

- **GSTR-1 JSON Export (`src/lib/export/gstr1-builder.ts`)**: **Does NOT exist.** Searching `src/` for `gstr1` finds only:
  - `returnTypeSchema = z.enum(['gstr1', 'gstr3b', 'cmp08', 'gstr4'])` in `src/lib/domain/returns.ts` (line 8)
  - `getGstr1DueDate(fp, scheme)` in `src/lib/period.ts` (lines 149–163, tested in `src/lib/__tests__/period.test.ts`, unused by UI)
  - `src/lib/database.types.ts`
  - UI copy in `DetailTabs.tsx` (line 313) inside `<ComingNext />`
- **GSTR-3B JSON / Summary (`src/lib/export/gstr3b-builder.ts`)**: **Does NOT exist.**
- **Ever tested in the official GSTN offline tool?**: **NO — NEVER TESTED.** Because no GSTR-1 JSON export builder, Table 4/7/8/12 serializer, or generated GSTR-1 JSON artifact exists anywhere in `src/`, `scripts/`, or `eval/`, no exported file has ever been produced or validated in the official GSTN offline tool (contrary to target descriptions in `docs/DECISIONS.md` L224, `docs/DEMO_SCRIPT.md` L178, `docs/STORY.md` L544, and `docs/PROMPT_PLAN.md` L304).

---

## 6. Cockpit Queries & KPI / Fake-Number Audit

### 6.1 Prompt 7 Cockpit Deliverables (`docs/PROMPT_PLAN.md` L331–349)
All four planned cockpit widgets are **`MISSING`**:
- `src/components/cockpit/FirmSummaryMetrics.tsx` — absent
- `src/components/cockpit/FilingCalendarWidget.tsx` — absent
- `src/components/cockpit/ClientHealthGrid.tsx` — absent
- `src/components/cockpit/CrossClientExposureCard.tsx` — absent
- `supabase/migrations/20261101000110_client_support.sql` exists, but contains only client GSTIN uniqueness index, search indexes, archive-permission trigger, and invite RLS policies — no cockpit or exposure aggregation views/RPCs.

### 6.2 Every Number / KPI Shown Across Dashboard & Portal Pages

| Surface & File | Number / KPI Displayed | Data Source & Exact Behavior | Fake / Hardcoded Risk |
|---|---|---|---|
| **Accountant Home (`/app`)**<br>`src/app/(app)/app/page.tsx` (L15, L38–46) | Only 1 KPI: `Active clients` (`{counts.active}`) + `({counts.archived} hidden)` if `> 0`. Zero bill totals, zero verified purchases, zero firm-wide ITC at risk, zero deadline countdowns. | Calls `getClientCounts()` in `src/lib/clients/queries.ts` (L355–416), with `.catch(() => ({ total: 0, active: 0, archived: 0 }))`. | **`FAKE` IN DEMO/EMPTY MODE:** `getClientCounts()` returns **hardcoded `{ total: 12, active: 12, archived: 0 }`** whenever `isDemoMode` is true (`NODE_ENV !== 'production' && NEXT_PUBLIC_DEMO_MODE === 'true'`) AND **any** of: `!hasAuthCookie` (L371–373), `total === 0` in live DB (L404–406), or DB error (L411–413). In production (`NODE_ENV === 'production'`), `isDemoMode` is `false` (`src/lib/env.ts` L71–76), so real DB counts (`count: 'exact', head: true`) are returned. |
| **Clients Directory (`/app/clients`)**<br>`src/app/(app)/app/clients/page.tsx` (L62, L133, L196)<br>`ClientTable.tsx`, `ClientCard.tsx` | `{totalCount} clients`, `Page {currentPage} of {totalPages}`, plus per-client `status_label` badge. Zero bill counts, zero ITC exposure, zero cash liability. | Calls `listClients(filters)` in `src/lib/clients/queries.ts` (L188–286), which derives `status_label` from real `return_periods` + `documents` rows via `deriveClientStatus()` (L23–59). | **`FAKE` IN DEMO/EMPTY MODE:** `listClients()` (L194–209, L264–267, L280–283) and `getClientById()` (L303–318, L332–335, L343–346) fall back to `queryDevClients()` / `getDevClientById()` (`src/lib/auth/dev-mock.ts` L334–401) — **12 hardcoded fake clients** with **synthetic cyclic `status_label`** (`STATUS_LABELS[index % 5]`, L337). |
| **Client Purchase Bills (`/app/clients/[id]/bills`)**<br>`src/app/(app)/app/clients/[id]/bills/page.tsx` (L203–330, L475–495) | `exceptionsCount`, `allBillsCount`, `cleanBillsCount`, `cleanBillsTotalAmount`, `statusBreakdown` (`needsReview`, `draft`, `approved`, `rejected`, `processing`), `exceptionsDocs.length`. | Real queries via `listDocuments()`, `getDocumentStatusCounts()` (`src/lib/uploads/queries.ts`), and `invoices` select (`bills/page.tsx` L269–317). | **Real DB rows** when authenticated (or outside demo mode). When `demoMode && !hasAuthCookie` or on query error, renders `0` (`emptyCounts`, `cleanBillsCount = 0`). |
| **Bill Review Detail (`/app/clients/[id]/bills/[docId]`)**<br>`src/app/(app)/app/clients/[id]/bills/[docId]/page.tsx` (L71–197, L250–252)<br>`src/lib/uploads/queries.ts` (L639–670) | Extracted invoice totals, line items, flag counts, `overallConfidence`. | `getBillDetail(docId)` queries `documents`, `invoices`, `invoice_lines`, `extraction_fields`. | **1. `FAKE` DEMO BILL (`bills/[docId]/page.tsx` L71–197, L250–252):** If `demoMode` is true and no DB row exists, renders hardcoded mock bill `INV-2024-8841` (`₹53,100`, `0.88` confidence).<br>**2. HARDCODED CONFIDENCE FALLBACK IN PROD PATH (`src/lib/uploads/queries.ts` L662–670):** If `extraction_fields` has no numeric `confidence` values (`overallConfidence === 0`), `getBillDetail()` invents **`0.96`** (`flags.length === 0`), **`0.93`** (`done`/`draft` with flags), or **`0.78`** (`needs_review`). |
| **Client Reconciliation (`/app/clients/[id]/reconciliation`)**<br>`src/components/recon/ReconciliationManager.tsx` (L56–90, L109–238) | `total_itc_at_risk`, 6 match-status counts (`matched`, `fuzzy_match`, `period_shift`, `mismatch`, `missing_in_2b`, `missing_in_books`), `items.length`, `pendingItems.length`, `SupplierReliabilityPanel` totals, `ImsCountdownBanner` `daysRemaining`, `PendingDeadlineStrip` `diffDays`. | Real `reconciliation_runs` and `reconciliation_results` DB queries (`getLatestReconciliationRun`, `getReconciliationRunItems` in `src/lib/recon/run.ts`); `daysRemaining` computed dynamically against `getGstr2bGenerationDate(periodFp)` (`ImsCountdownBanner.tsx` L17–24). | **Real DB rows** (`0` if no run exists). Note: `ImsCountdownBanner.tsx` (L22) and `PendingDeadlineStrip.tsx` (L19) call `new Date()`, and `reconciliation/page.tsx` (L45) calls `new Date()` when `availablePeriods.length === 0` (after `requireFirmRole` reads cookies). |
| **Shop Owner Portal (`/portal`)**<br>`src/app/(portal)/portal/page.tsx` (L62–71, L117–148, L349–383) | `billCounts.total`, `billCounts.done`, `inProgressCount`, `needsAttentionCount`. | Real `documents` table aggregation via `getDocumentStatusCounts()` and `listDocuments()` (`src/lib/uploads/queries.ts` L119–281, L367–450). | **Bill counts are real DB rows** (`0` if unauthenticated/no cookie). Note: in `isDemoMode` (L62–71), business name and GSTIN come from `RAW_DEV_CLIENTS` instead of DB `clients`. |

*(Note: Public marketing copy on `/` in `src/components/sections/Problem.tsx` contains statutory penalty figures `"₹50 a day"`, `"18% a year"`, `"14th"` — static editorial copy, not cockpit KPIs.)*

---

## 7. `time_trials` Tracking / Table / UI — `MISSING`

- Searched across `supabase/migrations/`, `src/`, `scripts/`, `eval/`, and `docs/` for `time_trial`, `time_trials`, `time trial`, `stopwatch`, and `elapsed`:
  - **0 tables or columns** in any SQL migration or `src/lib/database.types.ts`
  - **0 schemas, actions, timers, or UI components** in `src/`
  - **0 mentions** in `docs/` (including `docs/PROMPT_PLAN.md` and `docs/DATA_MODEL.md`)

---

## 8. Deadline Calendar (`return_periods`, Calendar Route / Component) — `PARTIAL`

### What Exists
- **Pure deadline math (`src/lib/period.ts`, lines 133–230):**
  - `getGstr1DueDate(fp, scheme)` (11th regular / 13th QRMP post-quarter)
  - `getGstr2bGenerationDate(fp)` and `getGstr2bArrivalDate(fp)` (14th subsequent month)
  - `getGstr3bDueDate(fp, scheme, stateCode)` (20th regular / 22nd Cat-1 QRMP / 24th Cat-2 QRMP)
  - Tested by 11 unit tests in `src/lib/__tests__/period.test.ts`; statutory rule JSON exists at `rules/statutory_deadlines.json`.
- **Database deadline columns (unused):** `return_periods.due_date` (`20261101000070_sales_returns.sql` L176) and `alerts.due_date` (`20261101000090_audit_alerts.sql` L105).
- **Single per-client banner:** `src/components/recon/ImsCountdownBanner.tsx` (lines 10–72) calls `getGstr2bGenerationDate(periodFp)` to show days until the 14th GSTR-2B auto-generation on `/app/clients/[id]/reconciliation`, and `PendingDeadlineStrip.tsx` renders `pending_deadline` for pending/credit-note IMS items.

### What Is Missing
- **Zero calendar route:** No `/calendar` or `/app/calendar` route exists anywhere under `src/app/`.
- **Zero cockpit calendar widget:** No `FilingCalendarWidget.tsx` or firm-wide statutory countdown strip exists on `/app`, `/app/clients`, or `/portal`.
- **Unused DB & date functions:** `return_periods.due_date` and `alerts.due_date` are **never** queried anywhere in `src/`. `getGstr1DueDate` and `getGstr3bDueDate` are **never** imported or called anywhere in `src/app/` or `src/components/`.
