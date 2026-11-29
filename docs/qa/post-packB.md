# Post-Fix Audit Lane E — Pack B Re-Check Report
**Auditor:** Post-Fix Audit Lane E Subagent  
**Date:** 2026-11-15  
**Target Repository:** `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main`  
**Scope:** Pack B Re-check (Demo Mode, Next.js 16 Dynamic Rendering, Copy Honesty, Token Guard, and CI Workflow)

---

## Executive Summary

Every requirement and previously identified defect in Pack B has been re-audited against the live codebase. All 12 items have been verified with exact file paths and line numbers.

| # | Requirement / Inspection Item | Verdict | Key Evidence & File Reference |
|---|---|:---:|---|
| 1 | Demo mode gating & `withDemoTimeout` | **FIXED** | `src/lib/env.ts:71-76`, `src/lib/auth/dev-mock.ts:13, 19-25, 48-83`, `.env.example:16-19` |
| 2 | Single demo firm ID consistency | **FIXED** | `src/lib/auth/dev-mock.ts:11`, `src/lib/cases/queries.ts:109, 130`, `src/app/.../bills/[docId]/page.tsx:75, 283` |
| 3 | `/bills/[docId]` demo renders without `notFound()` | **FIXED** | `src/app/(app)/app/clients/[id]/bills/[docId]/page.tsx:75-224, 282-297` |
| 4 | `/bills/new` route resolution | **FIXED** | `src/app/(app)/app/clients/[id]/bills/new/page.tsx:1-18` |
| 5 | Next.js 16 blocking-prerender errors & Admin link | **FIXED** | `admin/rules/page.tsx:79`, `gstr2b/page.tsx:59`, `reconciliation/page.tsx:59`, `layout.tsx:24, 81-88`, 3 `loading.tsx` |
| 6 | Mock supplier fabrication removed | **FIXED** | `src/lib/review/supplier-queries.ts:22-39, 47-196`, `supplier-queries.test.ts:30` |
| 7 | Fabricated fallback confidence removed | **FIXED** | `src/lib/uploads/queries.ts:653-675, 735` |
| 8 | Hardcoded client counts replaced with real data | **FIXED** | `src/lib/clients/queries.ts:44-54, 405-432`, `src/app/(app)/app/page.tsx:15` |
| 9 | Landing copy claims & product boundaries | **FIXED** | `src/components/sections/Hero.tsx:15`, `HowItWorks.tsx:29-31`, `WhatItChecks.tsx:13-30`, `Footer.tsx:18-19` |
| 10 | "18% a year" fixed interest rate removed | **FIXED** | `Problem.tsx:11-13`, `verify-text.ts:45`, `DATA_MODEL.md:1531`, `DECISIONS.md:178, 1251`, `RULES_TO_VERIFY.md:237, 249` |
| 11 | `check-tokens` scans rgb() and hsl() | **FIXED** | `scripts/check-tokens.mjs:11, 14, 196-204` (136 files scanned, 0 disallowed patterns) |
| 12 | CI workflow comprehensive quality gates | **FIXED** | `.github/workflows/ci.yml:13-88` (11 automated validation stages) |

---

## Detailed Item-by-Item Verification

### 1. Demo Mode Gating and `withDemoTimeout`
- **Verdict:** **FIXED**
- **Requirements Checked:**
  - `NEXT_PUBLIC_DEMO_MODE === 'true'` AND `NODE_ENV !== 'production'` requirement.
  - `.env.example` default setting.
  - `withDemoTimeout(promise, fallback, 1500ms)` helper used across Supabase calls in demo mode so pages never stall over 2s.
- **Evidence & File Proof:**
  - `src/lib/env.ts:71-76`:
    ```ts
    export function checkIsDemoMode(): boolean {
      return (
        process.env.NODE_ENV !== 'production' &&
        process.env.NEXT_PUBLIC_DEMO_MODE === 'true'
      );
    }
    ```
  - `src/lib/env.ts:126-129`: `env.isDemoMode` dynamically evaluates `checkIsDemoMode()` via a property getter.
  - `src/lib/auth/dev-mock.ts:19-25`:
    ```ts
    export function assertDemoMode(): void {
      if (!checkIsDemoMode()) {
        throw new Error(
          'Demo mode is not enabled. Mock session and dev data cannot be supplied.'
        );
      }
    }
    ```
  - `src/lib/auth/dev-mock.ts:324-336`: `Proxy` traps guard `DEV_MOCK_SESSION` and `RAW_DEV_CLIENTS`, throwing an error if accessed when `checkIsDemoMode()` is false.
  - `.env.example:16-19`:
    ```bash
    # Demo Mode (default: false)
    # Demo mode activates ONLY when BOTH NEXT_PUBLIC_DEMO_MODE=true AND NODE_ENV !== 'production'.
    # Keep false for real Supabase authentication and database-backed flows.
    NEXT_PUBLIC_DEMO_MODE=false
    ```
  - `src/lib/auth/dev-mock.ts:13, 48-83`:
    - `export const DEMO_TIMEOUT_MS = 1500;`
    - `withDemoTimeout` clamps effective timeout: `Math.max(0, Math.min(timeoutMs, DEMO_TIMEOUT_MS))` (line 57), ensuring timeout is hard-capped at 1500 ms regardless of caller argument.
    - Preserves Next.js control-flow exceptions (`NEXT_REDIRECT`, `NEXT_NOT_FOUND`, `NEXT_HTTP_ERROR_FALLBACK`) at lines 71-73.
    - Used across 22 query and page call-sites (`src/lib/clients/queries.ts:320, 373, 435, 480`, `src/lib/uploads/queries.ts:283, 460, 740`, `src/lib/gstr2b/queries.ts:59`, `src/lib/cases/queries.ts:350, 535`, `src/lib/auth/roles.ts:168, 193`, and client/portal pages).

---

### 2. Single Demo Firm ID Consistency
- **Verdict:** **FIXED**
- **Requirements Checked:**
  - Unification of `DEMO_FIRM_ID` across fixtures, sessions, actions, and queries.
- **Evidence & File Proof:**
  - `src/lib/auth/dev-mock.ts:11`:
    ```ts
    export const DEMO_FIRM_ID = '11111111-1111-4111-8111-111111111111';
    ```
  - `src/lib/auth/dev-mock.ts:107-283`: All 12 clients in `RAW_DEV_CLIENTS` explicitly assign `firm_id: DEMO_FIRM_ID`.
  - `src/lib/auth/dev-mock.ts:312`: `DEV_MOCK_SESSION.firm.id` is `DEMO_FIRM_ID`.
  - `src/app/(app)/app/clients/[id]/bills/[docId]/page.tsx:75`: `DEFAULT_DEMO_FIRM_ID = '11111111-1111-4111-8111-111111111111'`.
  - `src/app/(app)/app/clients/[id]/bills/[docId]/page.tsx:283`: `const demoFirmId = session.firm?.id || DEV_MOCK_SESSION.firm?.id || DEFAULT_DEMO_FIRM_ID;`
  - `src/lib/cases/queries.ts:109, 130`: `firmId: DEMO_FIRM_ID`.
  - `.env.example:34`: `DEV_FIRM_ID=11111111-1111-4111-8111-111111111111`.

---

### 3. `/bills/[docId]` Demo Renders Without `notFound()`
- **Verdict:** **FIXED**
- **Requirements Checked:**
  - Verify firm ID match between demo bill detail and session firm to prevent multi-tenant isolation rejections.
  - Verify `getDemoMockBillDetail` returns complete mock bill detail.
- **Evidence & File Proof:**
  - `src/app/(app)/app/clients/[id]/bills/[docId]/page.tsx:80-224`: `getDemoMockBillDetail(clientId, docId, firmId)` constructs a full `BillDetailData` payload containing document metadata, invoice lines, extraction fields, and compliance flags.
  - Lines 282-285:
    ```ts
    if (!billData && demoMode) {
      const demoFirmId = session.firm?.id || DEV_MOCK_SESSION.firm?.id || DEFAULT_DEMO_FIRM_ID;
      billData = getDemoMockBillDetail(clientId, docId, demoFirmId);
    }
    ```
  - Lines 292-297:
    ```ts
    // Multi-tenant isolation verification: bill must belong to this client and firm
    if (
      billData.document.clientId !== clientId ||
      (billData.document.firmId && billData.document.firmId !== session.firm.id)
    ) {
      notFound();
    }
    ```
  - Because `billData.document.firmId` matches `session.firm.id` (`11111111-1111-4111-8111-111111111111`), the tenant check passes cleanly and renders `Review Purchase Bill` with `ReviewWorkspace`.

---

### 4. `/bills/new` Route Resolution
- **Verdict:** **FIXED**
- **Requirements Checked:**
  - Verify whether `/app/clients/[id]/bills/new` exists or redirects cleanly to the upload panel without being swallowed by dynamic `[docId]`.
- **Evidence & File Proof:**
  - `src/app/(app)/app/clients/[id]/bills/new/page.tsx` exists as a dedicated page:
    ```ts
    import { redirect } from 'next/navigation';
    import { connection } from 'next/server';

    export const instant = false;

    interface PageProps {
      params: Promise<{ id: string }>;
    }

    /**
     * Prevents `/app/clients/[id]/bills/new` from being captured by `[docId]` (`docId === 'new'`).
     * Redirects directly to the client's bills workspace where the accountant upload panel lives.
     */
    export default async function NewClientBillPage({ params }: PageProps) {
      await connection();
      const { id } = await params;
      redirect(`/app/clients/${encodeURIComponent(id)}/bills`);
    }
    ```
  - In Next.js App Router, the static route segment `new/page.tsx` takes priority over the dynamic sibling parameter `[docId]/page.tsx`. Requests to `/app/clients/[id]/bills/new` invoke `NewClientBillPage`, await `connection()`, and stream a 307 redirect directly to `/app/clients/[id]/bills`.

---

### 5. Next.js 16 Blocking-Prerender-Dynamic Errors & Admin Link
- **Verdict:** **FIXED**
- **Requirements Checked:**
  - `src/app/(app)/app/admin/rules/page.tsx`, `gstr2b/page.tsx`, `reconciliation/page.tsx`:
    - `await connection()` is invoked first.
    - Dynamic content is wrapped in `<Suspense>`.
    - `loading.tsx` exists for each.
  - `/app/admin/rules` is linked only for platform admins in layout.
- **Evidence & File Proof:**
  - **`admin/rules/page.tsx`**:
    - Line 79: `await connection()` is first inside `AdminRulesContent()` before any DB calls or cookies.
    - Lines 173-175: `<Suspense fallback={<AdminRulesSkeleton />}> <AdminRulesContent /> </Suspense>`.
    - `src/app/(app)/app/admin/rules/loading.tsx` exists.
  - **`gstr2b/page.tsx`**:
    - Line 59: `await connection()` is first inside `Gstr2bContent()` before `await params` and date evaluations.
    - Lines 47-49: `<Suspense fallback={<Gstr2bPageSkeleton />}> <Gstr2bContent params={params} /> </Suspense>`.
    - `src/app/(app)/app/clients/[id]/gstr2b/loading.tsx` exists.
  - **`reconciliation/page.tsx`**:
    - Line 59: `await connection()` is first inside `ReconciliationContent()` before reading params or dates.
    - Lines 190-192: `<Suspense fallback={<ReconciliationSkeleton />}> <ReconciliationContent ... /> </Suspense>`.
    - `src/app/(app)/app/clients/[id]/reconciliation/loading.tsx` exists.
  - **Platform Admin Navigation Guard (`src/app/(app)/app/layout.tsx`)**:
    - Line 24: `await connection();`
    - Line 29: `isPlatformAdmin = await checkIsPlatformAdmin(session.user.id);`
    - Lines 81-88:
      ```tsx
      {isPlatformAdmin && (
        <Link
          href="/app/admin/rules"
          className="min-h-[48px] inline-flex items-center px-3 py-2 text-sm font-medium text-ink hover:text-accent transition-colors rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Rules Registry
        </Link>
      )}
      ```
    - In `src/lib/auth/roles.ts:161-175`, `checkIsPlatformAdmin` returns `false` for unauthenticated demo sessions (`isDemo && !(await hasSupabaseAuthCookie())`), keeping `/app/admin/rules` hidden from regular demo accountants.

---

### 6. Mock Supplier Fabrication Removed
- **Verdict:** **FIXED**
- **Requirements Checked:**
  - `src/lib/review/supplier-queries.ts`: verify `KNOWN_MOCK_SUPPLIERS` and hash-invented spend/invoice counts were deleted for non-demo paths.
- **Evidence & File Proof:**
  - `src/lib/review/supplier-queries.ts:22-38`:
    ```ts
    function buildEmptySupplierHistory(
      cleanGstin: string | null,
      cleanName: string | null,
      error?: string | null
    ): SupplierHistorySummary {
      return {
        supplierId: null,
        supplierName: cleanName || cleanGstin || (error ? 'Supplier' : 'New Supplier'),
        gstin: cleanGstin,
        billsCount: 0,
        totalSpend: 0,
        firstBillDate: null,
        lastBillDate: null,
        lastInvoiceNo: null,
        isKnownSupplier: false,
        ...(error ? { error } : {}),
      };
    }
    ```
  - Lines 70-185: When a supplier is searched, real rows are selected from `public.suppliers` and `public.invoices`. If no records exist, `buildEmptySupplierHistory` returns 0 bills, ₹0 total spend, and `isKnownSupplier: false`.
  - `KNOWN_MOCK_SUPPLIERS` and hash-based spend synthesis are absent from `src/lib/review/supplier-queries.ts`.
  - `src/lib/review/__tests__/supplier-queries.test.ts:30-45` explicitly tests and asserts: `"does not fabricate KNOWN_MOCK_SUPPLIERS or hash-invented history when no DB client is present"`.

---

### 7. Fabricated Confidence Fallback Removed
- **Verdict:** **FIXED**
- **Requirements Checked:**
  - `src/lib/uploads/queries.ts`: verify fake `0.96 / 0.93 / 0.78` fallback confidence scores were removed.
- **Evidence & File Proof:**
  - `src/lib/uploads/queries.ts:654-675`:
    ```ts
    // 8. Overall confidence calculation — null when no real extraction field scores exist
    let overallConfidence: number | null = null;
    if (fields.length > 0) {
      const fieldConfidences = fields
        .map((f) =>
          f.confidence !== null && f.confidence !== undefined
            ? typeof f.confidence === 'number'
              ? f.confidence
              : parseFloat(String(f.confidence))
            : NaN
        )
        .filter((c) => Number.isFinite(c));

      if (fieldConfidences.length > 0) {
        const avg = fieldConfidences.reduce((a, b) => a + b, 0) / fieldConfidences.length;
        let penalties = 0;
        for (const flag of flags) {
          if (flag.severity === 'critical') penalties += 0.25;
          else if (flag.severity === 'warning') penalties += 0.05;
        }
        overallConfidence = Math.round(Math.max(0, Math.min(1, avg - penalties)) * 100) / 100;
      }
    }
    ```
  - Line 735: `overallConfidence` is returned as calculated or `null`. No fallback values (`0.96`, `0.93`, or `0.78`) exist. When `overallConfidence` is null, the frontend component (`ConfidenceMark`) renders `"Not available"`.

---

### 8. Hardcoded Client Counts Removed
- **Verdict:** **FIXED**
- **Requirements Checked:**
  - `src/lib/clients/queries.ts` and `/app`: verify hardcoded `{ total: 12, active: 12, archived: 0 }` is replaced with honest calculation from data.
- **Evidence & File Proof:**
  - `src/lib/clients/queries.ts:44-54`:
    ```ts
    export function getDevClientCounts(): {
      total: number;
      active: number;
      archived: number;
    } {
      assertDemoMode();
      const active = RAW_DEV_CLIENTS.filter((c) => !c.deleted_at).length;
      const archived = RAW_DEV_CLIENTS.filter((c) => Boolean(c.deleted_at)).length;
      const total = RAW_DEV_CLIENTS.length;
      return { total, active, archived };
    }
    ```
  - `src/lib/clients/queries.ts:405-431`: In database mode, executes exact head counts:
    ```ts
    const [activeRes, archivedRes] = await Promise.all([
      supabase.from('clients').select('*', { count: 'exact', head: true }).eq('firm_id', resolvedFirmId).is('deleted_at', null),
      supabase.from('clients').select('*', { count: 'exact', head: true }).eq('firm_id', resolvedFirmId).not('deleted_at', 'is', null),
    ]);
    const active = activeRes.count ?? 0;
    const archived = archivedRes.count ?? 0;
    const total = active + archived;
    return { total, active, archived };
    ```
  - `src/app/(app)/app/page.tsx:15`:
    ```ts
    const counts = await getClientCounts().catch(() => ({ total: 0, active: 0, archived: 0 }));
    ```
    No hardcoded object is used.

---

### 9. Landing Copy Claims & Product Boundaries
- **Verdict:** **FIXED**
- **Requirements Checked:**
  - `src/components/sections/*`: verify unbuilt features (live GSTN connection, automatic filing, payment gateways) are not advertised as live.
- **Evidence & File Proof:**
  - `src/components/sections/Hero.tsx:15`: `"A person reviews every decision and files on the GST portal."`
  - `src/components/sections/HowItWorks.tsx:25`: `"Import GSTR-2B JSON or CSV files. Missing supplier bills and mismatches are listed with rupees of ITC at risk."`
  - `src/components/sections/HowItWorks.tsx:29-31`: `"Approve and file separately... An accountant reviews and approves every decision, then handles GST portal filing separately. Nothing is filed automatically."`
  - `src/components/sections/WhatItChecks.tsx:13-15`: `"Matches approved purchase bills against imported GSTR-2B JSON or CSV files and shows the rupees of input tax credit at risk."`
  - `src/components/layout/Footer.tsx:18-19`: `"Organizes purchase bills and matches them with GSTR-2B. Filing is done by the shop owner or a professional."`

---

### 10. "18% a year" Fixed Interest Rate Removed
- **Verdict:** **FIXED**
- **Requirements Checked:**
  - `Problem.tsx`, landing pages, and docs: verify all fixed interest percentages (18%/24%) are replaced with statutory phrase `"Interest under Section 50"`.
- **Evidence & File Proof:**
  - `src/components/sections/Problem.tsx:11-13`:
    ```tsx
    {
      figure: "Section 50",
      description: "Interest under Section 50 on delayed tax payment or wrong credit claimed",
    },
    ```
  - `src/lib/cases/verify-text.ts:45`: Enforces regex check and rejects fixed rate injections: `message: 'PROHIBITED_INTEREST_RATE: Do not state a fixed interest rate (e.g. 18% or 24%). State "Interest under Section 50".'`
  - `src/lib/cases/__tests__/verify-text.test.ts:99-104`: Unit test asserts rejection of injected `18% interest rate`.
  - Core Documentation:
    - `docs/PITCH.md:68, 94`: Mandates `"Interest under Section 50" (never quote a fixed interest percentage)`.
    - `docs/DEMO_SCRIPT.md:67, 167`: Mandates *"Interest under Section 50"* and prohibits fixed rates.
    - `docs/STORY.md:305`: Confirms Section 50 invariant.
    - `docs/DATA_MODEL.md:1531`: `"preventing illegal credit availing that could attract Interest under Section 50 and penalties under Section 122."`
    - `docs/DECISIONS.md:178`: `"wrongful availing or utilization of Input Tax Credit (ITC) exposes the taxpayer to Interest under Section 50 plus statutory penalties..."`
    - `docs/DECISIONS.md:1251`: Discloses risk of hallucinating fixed 18% or 24% interest instead of `"Interest under Section 50"`.
    - `docs/RULES_TO_VERIFY.md:237`: `"Interest Calculation: Interest under Section 50 applies from the date of availing ITC up to the date of reversal (do not hardcode a fixed rate in product copy or runtime logic without legal sign-off)."`
    - `docs/RULES_TO_VERIFY.md:249`: `ReversalTrigger --> IntCalc["Note Interest under Section 50"]`.
    *(Note: Historical statutory legal debate in `docs/RULES_TO_VERIFY.md` under RULE-03 analyzes past notifications 13/2017-CT and 14/2022-CT, explicitly accompanied by line 133 cautioning that software engines must never hardcode a single fixed rate).*

---

### 11. `check-tokens` Scans rgb() and hsl()
- **Verdict:** **FIXED**
- **Requirements Checked:**
  - `scripts/check-tokens.mjs`: verify regex scans `#hex`, `rgb()`, `rgba()`, `hsl()`, `hsla()`.
- **Evidence & File Proof:**
  - `scripts/check-tokens.mjs:11`:
    ```js
    const HEX_COLOR_REGEX = /#[0-9a-fA-F]{3,8}\b/g;
    ```
  - `scripts/check-tokens.mjs:14`:
    ```js
    const CSS_COLOR_FUNC_REGEX = /\b(?:rgba?|hsla?)\s*\(/gi;
    ```
  - Lines 196-204:
    ```js
    const hexMatches = line.match(HEX_COLOR_REGEX) || [];
    const funcMatches = line.match(CSS_COLOR_FUNC_REGEX) || [];
    const disallowedHexMatches = allowedLineNumbers.has(lineNumber) ? [] : hexMatches;
    const matches = [...disallowedHexMatches, ...funcMatches];
    ```
  - **Live Execution Output:**
    ```
    node scripts/check-tokens.mjs
    [check-tokens] SUCCESS: Scanned 136 files under src/app and src/components; no disallowed hex or rgb/rgba/hsl/hsla colour patterns found (18 allowlisted semantic token/icon entries).
    Exit code: 0
    ```

---

### 12. CI Workflow Checks
- **Verdict:** **FIXED**
- **Requirements Checked:**
  - `.github/workflows/ci.yml` or relevant CI configs: verify what checks run.
- **Evidence & File Proof:**
  - `.github/workflows/ci.yml:13-88` executes an 11-stage automated gate on push and pull_request to `main` and `master`:
    1. Checkout: `actions/checkout@v4` (line 20)
    2. Node Setup: `actions/setup-node@v4` with Node 20 & npm cache (lines 23-26)
    3. Install: `npm ci` (line 29)
    4. Lint: `npm run lint` (line 32)
    5. Typecheck: `npm run typecheck` (`tsc --noEmit`) (line 35)
    6. Unit & Integration Tests: `npm test` (`vitest run`) (line 38)
    7. Schema Sync Verification: `npm run check:schema` (line 41)
    8. Design Token Lint: `npm run check-tokens` (line 44)
    9. Next.js Build: `npm run build` with `NEXT_PUBLIC_DEMO_MODE=false` (lines 46-52)
    10. Supabase CLI & pgTAP DB Tests: `supabase start`, `npm run db:reset`, `npm run db:test` (lines 54-66)
    11. Auth & Invite Smoke Suite: `npm run smoke` against local Supabase (lines 71-85)
    12. Cleanup: `supabase stop --no-backup` in `always()` block (lines 86-88)

---

## Local Test Suite & Quality Gate Results

| Test / Check | Command | Result | Details |
|---|---|:---:|---|
| Vitest Test Suite | `npm test` | **PASS** | 70 passed, 5 skipped (real DB suites) across 75 files; 914 tests passed in 5.55s |
| Schema Sync | `node scripts/check-schema-sync.mjs` | **PASS** | 31/31 tables, 389/389 columns synced across 25 migrations |
| Design Tokens | `node scripts/check-tokens.mjs` | **PASS** | 136 files scanned; 0 disallowed hex / rgb / rgba / hsl / hsla patterns |
| TypeScript Compiler | `npm run typecheck` | **PASS** | `tsc --noEmit` exited with code 0 |
| ESLint | `npm run lint` | **PASS** | 0 errors (14 unused test helper warnings) |

---

## Conclusion
All 12 items in Pack B have achieved **FIXED** status with verified code, tests, and documentation. No outstanding defects or regressions were detected in Lane E.
