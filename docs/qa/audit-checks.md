# Automated Checks Audit Report — Lane C

**Audit Role:** Lane C — Read-Only Automated Checks Auditor  
**Audit Timestamp (UTC):** `2026-11-11T18:04:08Z` to `2026-11-11T18:08:40Z`  
**Audit Timestamp (IST/+05:30):** `2026-11-11T23:34:08+05:30` to `2026-11-11T23:38:40+05:30`  
**Project Root:** `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main`  
**Git HEAD:** `de7acdae4502cd4da0736503ed3a8b4781e960e5`  
**Tooling Stack:** Next.js `16.4.3` (Turbopack, Cache Components, Partial Prefetching), React `19.3.0`, TypeScript `5`, ESLint `9` (`eslint-config-next` `16.4.3`), Vitest `5.0.5`, Tailwind CSS `4`  
**Overall Verdict:** **PASS — 6 / 6 automated checks passed (0 errors, 0 warnings, 0 skipped tests)**

---

## 1. Summary Verification Matrix

All 6 requested scripts were executed sequentially in `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main` under strict read-only audit rules (no code, configuration, migrations, or tests modified).

| # | Script | Underlying Command | Start (UTC) | End (UTC) | Duration | Exit Code | Result / Exact Counts | Warnings / Errors |
|---:|---|---|---|---|---|---:|---|---|
| 1 | `npm run lint` | `eslint` | `2026-11-11T18:04:08.3717644Z` | `2026-11-11T18:05:54.1811688Z` | `105.81s` | `0` | **PASS** (0 lint issues) | `0` errors, `0` warnings |
| 2 | `npm run typecheck` | `tsc --noEmit` | `2026-11-11T18:05:59.9628092Z` | `2026-11-11T18:06:10.0222100Z` | `10.06s` | `0` | **PASS** (strict TypeScript clean) | `0` errors, `0` warnings |
| 3 | `npm run check-tokens` | `node scripts/check-tokens.mjs` | `2026-11-11T18:06:19.4867191Z` | `2026-11-11T18:06:20.8267231Z` | `1.34s` | `0` | **PASS** (0 hex colour matches across 37 scanned files) | `0` errors, `0` warnings |
| 4 | `npm run check:schema` | `node scripts/check-schema-sync.mjs` | `2026-11-11T18:06:26.4097546Z` | `2026-11-11T18:06:27.9309830Z` | `1.52s` | `0` | **PASS** (`25/25` tables matched across `13` migrations) | `0` errors, `0` warnings |
| 5 | `npm run test` | `vitest run` | `2026-11-11T18:06:34.4393257Z` | `2026-11-11T18:06:41.8626043Z` | `7.42s` (suite `4.15s`) | `0` | **PASS** (`23/23` files, `373/373` tests passed, `0` failed, `0` skipped, `0` todo) | `0` errors, `0` warnings |
| 6 | `npm run build` | `next build` | `2026-11-11T18:08:13.6431614Z` | `2026-11-11T18:08:40.1427961Z` | `26.50s` | `0` | **PASS** (`21` routes + `1` Proxy Middleware; `23/23` static generation workers completed) | `0` errors, `0` warnings |

---

## 2. Detailed Command Evidence & Outputs

### Check 1: `npm run lint`

- **Command:** `npm run lint` (`eslint`)
- **Configuration:** `eslint.config.mjs` (`eslint-config-next/core-web-vitals`, `eslint-config-next/typescript`, ignoring `.next/**`, `out/**`, `build/**`, `next-env.d.ts`)
- **Start:** `2026-11-11T23:34:08.3717644+05:30` (`2026-11-11T18:04:08.3717644Z`)
- **End:** `2026-11-11T23:35:54.1811688+05:30` (`2026-11-11T18:05:54.1811688Z`)
- **Exit Code:** `0`
- **Counts:** `0` errors, `0` warnings
- **Observed Command Output:**

```text
2026-11-11T23:34:08.3717644+05:30

> gst-saathi@0.1.0 lint
> eslint

EXIT_CODE=0
2026-11-11T23:35:54.1811688+05:30
```

---

### Check 2: `npm run typecheck`

- **Command:** `npm run typecheck` (`tsc --noEmit`)
- **Configuration:** `tsconfig.json` (`strict: true`, `noEmit: true`, `moduleResolution: "bundler"`, `jsx: "react-jsx"`)
- **Start:** `2026-11-11T18:05:59.9628092Z`
- **End:** `2026-11-11T18:06:10.0222100Z`
- **Exit Code:** `0`
- **Counts:** `0` errors, `0` warnings
- **Observed Command Output:**

```text
START=2026-11-11T18:05:59.9628092Z

> gst-saathi@0.1.0 typecheck
> tsc --noEmit

EXIT_CODE=0
END=2026-11-11T18:06:10.0222100Z
```

---

### Check 3: `npm run check-tokens`

- **Command:** `npm run check-tokens` (`node scripts/check-tokens.mjs`)
- **Start:** `2026-11-11T18:06:19.4867191Z`
- **End:** `2026-11-11T18:06:20.8267231Z`
- **Exit Code:** `0`
- **Counts:** `0` hardcoded hex colour violations found
- **Observed Scope Note:** Per `scripts/check-tokens.mjs`, the script recursively scans `src/components/` plus `src/app/page.tsx` (`37` files total) against `/#[0-9a-fA-F]{3,8}\b/g`. Other files under `src/app/` (`46` files, such as `src/app/globals.css` and nested app routes) and `src/lib/` are not included in this script's file list.
- **Observed Command Output:**

```text
START=2026-11-11T18:06:19.4867191Z

> gst-saathi@0.1.0 check-tokens
> node scripts/check-tokens.mjs

[check-tokens] SUCCESS: No hex colour patterns found in scanned files.
EXIT_CODE=0
END=2026-11-11T18:06:20.8267231Z
```

---

### Check 4: `npm run check:schema`

- **Command:** `npm run check:schema` (`node scripts/check-schema-sync.mjs`)
- **Start:** `2026-11-11T18:06:26.4097546Z`
- **End:** `2026-11-11T18:06:27.9309830Z`
- **Exit Code:** `0`
- **Counts:** `13` migration files scanned; `25 / 25` public SQL tables matched to domain models in `src/lib/domain/`; `0` missing models
- **Observed Command Output:**

```text
START=2026-11-11T18:06:26.4097546Z

> gst-saathi@0.1.0 check:schema
> node scripts/check-schema-sync.mjs

[check-schema-sync] Verifying Supabase migrations <-> domain models...

Found 25 table(s) defined across 13 migration file(s).

Matched models (25/25):
  ✓ alerts                    -> src/lib/domain/audit.ts (alert)
  ✓ audit_events              -> src/lib/domain/audit.ts (auditEvent)
  ✓ client_access             -> src/lib/domain/tenancy.ts (clientAccess)
  ✓ client_invites            -> src/lib/domain/tenancy.ts (clientInvite)
  ✓ clients                   -> src/lib/domain/tenancy.ts (client)
  ✓ documents                 -> src/lib/domain/documents.ts (file:documents)
  ✓ extraction_fields         -> src/lib/domain/extraction.ts (extractionField)
  ✓ firm_members              -> src/lib/domain/tenancy.ts (firmMember)
  ✓ firms                     -> src/lib/domain/tenancy.ts (firm)
  ✓ gst_rate_rules            -> src/lib/domain/rules.ts (gstRateRule)
  ✓ gstr2b_imports            -> src/lib/domain/gstr2b.ts (gstr2bImport)
  ✓ gstr2b_records            -> src/lib/domain/gstr2b.ts (gstr2bRecord)
  ✓ invoice_lines             -> src/lib/domain/purchases.ts (invoiceLine)
  ✓ invoice_payments          -> src/lib/domain/purchases.ts (invoicePayment)
  ✓ invoices                  -> src/lib/domain/purchases.ts (invoice)
  ✓ platform_admins           -> src/lib/domain/tenancy.ts (platformAdmin)
  ✓ reconciliation_results    -> src/lib/domain/reconciliation.ts (reconciliationResult)
  ✓ reconciliation_runs       -> src/lib/domain/reconciliation.ts (reconciliationRun)
  ✓ return_drafts             -> src/lib/domain/returns.ts (returnDraft)
  ✓ return_periods            -> src/lib/domain/returns.ts (returnPeriod)
  ✓ rule_params               -> src/lib/domain/rules.ts (ruleParam)
  ✓ rule_snapshots            -> src/lib/domain/rules.ts (ruleSnapshot)
  ✓ sales_entries             -> src/lib/domain/sales.ts (salesEntry)
  ✓ sales_invoices            -> src/lib/domain/sales.ts (salesInvoice)
  ✓ suppliers                 -> src/lib/domain/purchases.ts (supplier)

[check-schema-sync] SUCCESS: All 25 migration table(s) have corresponding domain models in src/lib/domain/.

EXIT_CODE=0
END=2026-11-11T18:06:27.9309830Z
```

---

### Check 5: `npm run test` (Vitest)

- **Command:** `npm run test` (`vitest run`, Vitest `v5.0.5`, config `vitest.config.mts`)
- **Start:** `2026-11-11T18:06:34.4393257Z`
- **End:** `2026-11-11T18:06:41.8626043Z`
- **Exit Code:** `0`
- **Test File Counts:** `23` passed, `0` failed (`23 passed (23)`)
- **Test Case Counts:** `373` passed, `0` failed (`373 passed (373)`)
- **Skipped / Todo Tests:**
  - **Exact Skipped Count:** `0`
  - **Exact Todo Count:** `0`
  - **Names of Skipped / Todo Tests:** None (`0` skipped, `0` todo)
  - **Verification:** Confirmed across three independent checks:
    1. `npm run test` summary reported `Test Files  23 passed (23)` and `Tests  373 passed (373)`.
    2. Supplemental `npx vitest run --reporter=verbose` execution (`EXIT_CODE=0`, `3.00s`) printed 373 individual `✓` test lines with zero skipped (`↓`) or todo (`✎`) entries.
    3. Static repository scan of `.ts/.tsx/.js/.jsx/.mts/.mjs` files confirmed zero occurrences of `it.skip`, `test.skip`, `describe.skip`, `it.todo`, `test.todo`, `describe.todo`, `it.only`, `skipIf`, `runIf`, `xit`, `xtest`, or `xdescribe`.

#### Per-File Vitest Breakdown (23 Files / 373 Tests)

| # | Test File | Passed | Failed | Skipped | Todo | Duration |
|---:|---|---:|---:|---:|---:|---:|
| 1 | `src/lib/uploads/client/__tests__/downscale.test.ts` | 11 | 0 | 0 | 0 | 114ms |
| 2 | `src/tests/auth/invite.test.ts` | 27 | 0 | 0 | 0 | 98ms |
| 3 | `src/tests/clients/invites.test.ts` | 4 | 0 | 0 | 0 | 288ms |
| 4 | `src/tests/auth/isolation.test.ts` | 14 | 0 | 0 | 0 | 340ms |
| 5 | `src/lib/auth/__tests__/dev-mock.test.ts` | 9 | 0 | 0 | 0 | 525ms |
| 6 | `src/tests/auth/signup.test.ts` | 32 | 0 | 0 | 0 | 75ms |
| 7 | `src/lib/uploads/client/__tests__/useDocumentStatus.test.ts` | 16 | 0 | 0 | 0 | 52ms |
| 8 | `src/tests/clients/permissions.test.ts` | 5 | 0 | 0 | 0 | 492ms |
| 9 | `src/lib/auth/__tests__/session.test.ts` | 26 | 0 | 0 | 0 | 956ms |
| 10 | `src/tests/clients/isolation.test.ts` | 4 | 0 | 0 | 0 | 443ms |
| 11 | `src/tests/clients/crud.test.ts` | 14 | 0 | 0 | 0 | 541ms |
| 12 | `src/lib/uploads/client/__tests__/queue.test.ts` | 15 | 0 | 0 | 0 | 1196ms |
| 13 | `src/lib/uploads/__tests__/hash.test.ts` | 14 | 0 | 0 | 0 | 64ms |
| 14 | `src/tests/uploads/validation-quota.test.ts` | 14 | 0 | 0 | 0 | 47ms |
| 15 | `src/tests/uploads/upload-flow.test.ts` | 10 | 0 | 0 | 0 | 50ms |
| 16 | `src/lib/gst/__tests__/gstin.test.ts` | 18 | 0 | 0 | 0 | 27ms |
| 17 | `src/lib/uploads/__tests__/paths.test.ts` | 18 | 0 | 0 | 0 | 15ms |
| 18 | `src/tests/uploads/access-isolation.test.ts` | 8 | 0 | 0 | 0 | 30ms |
| 19 | `src/lib/uploads/__tests__/sniff.test.ts` | 37 | 0 | 0 | 0 | 19ms |
| 20 | `src/lib/__tests__/money.test.ts` | 21 | 0 | 0 | 0 | 16ms |
| 21 | `src/lib/auth/__tests__/redirect.test.ts` | 40 | 0 | 0 | 0 | 30ms |
| 22 | `src/lib/__tests__/period.test.ts` | 11 | 0 | 0 | 0 | 17ms |
| 23 | `src/tests/clients/search.test.ts` | 5 | 0 | 0 | 0 | 24ms |
| | **Total** | **373** | **0** | **0** | **0** | **4.15s** |

#### Observed Command Output (`npm run test`)

```text
START=2026-11-11T18:06:34.4393257Z

> gst-saathi@0.1.0 test
> vitest run


 RUN  v5.0.5 C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main

 ✓ src/lib/uploads/client/__tests__/downscale.test.ts (11 tests) 114ms
 ✓ src/tests/auth/invite.test.ts (27 tests) 98ms
 ✓ src/tests/clients/invites.test.ts (4 tests) 288ms
 ✓ src/tests/auth/isolation.test.ts (14 tests) 340ms
   ✓ Auth Routing & Multi-Tenant Isolation Tests (src/tests/auth/isolation.test.ts) (14)
     ✓ 1. User with firm membership is routed to /app (4)
       ✓ requireFirmRole allows access to firm member 307ms
 ✓ src/lib/auth/__tests__/dev-mock.test.ts (9 tests) 525ms
   ✓ Demo Mode & Mock Guards (9)
     ✓ isDemoMode Guard Evaluation (6)
       ✓ is false in production even if NEXT_PUBLIC_DEMO_MODE is true 446ms
 ✓ src/tests/auth/signup.test.ts (32 tests) 75ms
 ✓ src/lib/uploads/client/__tests__/useDocumentStatus.test.ts (16 tests) 52ms
 ✓ src/tests/clients/permissions.test.ts (5 tests) 492ms
   ✓ Client Role Permissions Tests (src/tests/clients/permissions.test.ts) (5)
     ✓ allows firm staff to create a new client business 472ms
 ✓ src/lib/auth/__tests__/session.test.ts (26 tests) 956ms
   ✓ Session Context & Role Guards (26)
     ✓ getSessionContext (11)
       ✓ returns null if auth.getUser returns an error 823ms
 ✓ src/tests/clients/isolation.test.ts (4 tests) 443ms
   ✓ Multi-Tenant Client Isolation Tests (src/tests/clients/isolation.test.ts) (4)
     ✓ Firm A accountant cannot update a Firm B client 413ms
 ✓ src/tests/clients/crud.test.ts (14 tests) 541ms
   ✓ Client CRUD Integration Tests (src/tests/clients/crud.test.ts) (14)
     ✓ 1. Client Creation (6)
       ✓ creates a new client successfully with valid payload and derives state code from GSTIN 512ms
 ✓ src/lib/uploads/client/__tests__/queue.test.ts (15 tests) 1196ms
 ✓ src/lib/uploads/__tests__/hash.test.ts (14 tests) 64ms
 ✓ src/tests/uploads/validation-quota.test.ts (14 tests) 47ms
 ✓ src/tests/uploads/upload-flow.test.ts (10 tests) 50ms
 ✓ src/lib/gst/__tests__/gstin.test.ts (18 tests) 27ms
 ✓ src/lib/uploads/__tests__/paths.test.ts (18 tests) 15ms
 ✓ src/tests/uploads/access-isolation.test.ts (8 tests) 30ms
 ✓ src/lib/uploads/__tests__/sniff.test.ts (37 tests) 19ms
 ✓ src/lib/__tests__/money.test.ts (21 tests) 16ms
 ✓ src/lib/auth/__tests__/redirect.test.ts (40 tests) 30ms
 ✓ src/lib/__tests__/period.test.ts (11 tests) 17ms
 ✓ src/tests/clients/search.test.ts (5 tests) 24ms

 Test Files  23 passed (23)
      Tests  373 passed (373)
   Start at  23:36:37
   Duration  4.15s (tests 43%, import 38%, transform 17%, worker 3%)

    Isolate  23 workers spawned · ~750ms startup each (spawn + environment, per file)
             at least ~818ms faster with isolate: false — reuses workers across files instead of one per file

EXIT_CODE=0
END=2026-11-11T18:06:41.8626043Z
```

**Out-of-scope test assets observed (not executed by `npm run test`):**
- `supabase/tests/*.test.sql` (`6` pgTAP RLS SQL files: `rls_client_support.test.sql`, `rls_invites.test.sql`, `rls_recon_sales_returns_alerts.test.sql`, `rls_rules_audit_storage.test.sql`, `rls_tenancy_documents_purchases.test.sql`, `rls_uploads.test.sql`), which target `npm run db:test` (`supabase test db`).

---

### Check 6: `npm run build`

- **Command:** `npm run build` (`next build`)
- **Start:** `2026-11-11T18:08:13.6431614Z`
- **End:** `2026-11-11T18:08:40.1427961Z`
- **Exit Code:** `0`
- **Warnings / Errors:** `0` errors, `0` warnings
- **Build Phases Observed:**
  - `Next.js 16.4.3 (Turbopack)`, `.env.local` loaded
  - `next.config.ts` executed in `72ms` (`Cache Components enabled`, `Partial Prefetching enabled`)
  - `Compiled successfully in 3.9s`
  - `Finished TypeScript in 7.9s`
  - `Generating static pages using 11 workers (23/23) in 6.4s`
- **Route Compilation Summary:**
  - `○` **Static:** `12` routes (`/`, `/_not-found`, `/forgot-password`, `/icon`, `/login`, `/no-access`, `/privacy`, `/reset-password`, `/robots.txt`, `/signup`, `/sitemap.xml`, `/terms`)
  - `◐` **Partial Prerender:** `4` routes (`/app/clients/[id]`, `/app/clients/[id]/bills`, `/app/clients/[id]/edit`, `/invite/[token]`)
  - `ƒ` **Dynamic:** `5` routes (`/app`, `/app/clients`, `/app/clients/new`, `/portal`, `/portal/bills`) + `ƒ Proxy (Middleware)`
  - **Total App Routes Listed:** `21` routes + `1` Proxy (Middleware) (`23/23` static generation workers reported by Next.js)

#### Observed Command Output (`npm run build`)

```text
START=2026-11-11T18:08:13.6431614Z

> gst-saathi@0.1.0 build
> next build

▲ Next.js 16.4.3 (Turbopack)
- Environments: .env.local
✓ Running next.config.ts took 72ms
- Cache Components enabled
- Partial Prefetching enabled

  Creating an optimized production build ...
✓ Compiled successfully in 3.9s
  Running TypeScript ...
  Finished TypeScript in 7.9s ...
  Collecting page data using 11 workers ...
  Generating static pages using 11 workers (0/23) ...
  Generating static pages using 11 workers (5/23) 
  Generating static pages using 11 workers (11/23) 
  Generating static pages using 11 workers (17/23) 
✓ Generating static pages using 11 workers (23/23) in 6.4s
  Finalizing page optimization ...

Route (app)
┌ ○ /
├ ○ /_not-found
├ ƒ /app
├ ƒ /app/clients
├   /app/clients/[id]
│ └ ◐ /app/clients/[id]
├   /app/clients/[id]/bills
│ └ ◐ /app/clients/[id]/bills
├   /app/clients/[id]/edit
│ └ ◐ /app/clients/[id]/edit
├ ƒ /app/clients/new
├ ○ /forgot-password
├ ○ /icon
├   /invite/[token]
│ └ ◐ /invite/[token]
├ ○ /login
├ ○ /no-access
├ ƒ /portal
├ ƒ /portal/bills
├ ○ /privacy
├ ○ /reset-password
├ ○ /robots.txt
├ ○ /signup
├ ○ /sitemap.xml
└ ○ /terms


ƒ Proxy (Middleware)

○  (Static)             prerendered as static content
◐  (Partial Prerender)  prerendered as static HTML with dynamic server-streamed content
ƒ  (Dynamic)            server-rendered on demand

EXIT_CODE=0
END=2026-11-11T18:08:40.1427961Z
```

---

## 3. Audit Compliance Attestation

- Executed all 6 commands sequentially right now in `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main` and reported only directly observed exit codes, counts, timestamps, and outputs.
- Made zero edits to application code, configuration files, migrations, or test files; wrote only `docs/qa/audit-checks.md`.
