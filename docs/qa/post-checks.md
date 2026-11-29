# Post-Fix Audit — Lane B: Automated Checks Execution

**Project root:** `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main`  
**Execution Timestamp:** 2026-11-15 17:40 - 18:05 IST (`2026-11-15T12:10:00Z` - `2026-11-15T12:35:00Z`)  
**Audit Lane:** Post-Fix Lane B — Automated Checks Execution  
**Scope:** Read-only execution of static analysis, typechecking, production build, design tokens, schema synchronization, and full test suite with verbose reporting.

---

## Executive Summary

| # | Check | Command | Exit Code | Status | Key Results & Metrics |
|---|-------|---------|-----------|--------|-----------------------|
| 1 | **Lint** | `npm run lint` (`eslint`) | `0` | **PASS (with warnings)** | 0 errors, 14 warnings across 7 problem files |
| 2 | **Typecheck** | `npm run typecheck` (`tsc --noEmit`) | `0` | **PASS** | 0 errors, clean exit |
| 3 | **Production Build** | `npm run build` (`next build`) | `0` | **PASS** | 30 routes + 1 Proxy Middleware; 12 static (○), 10 PPR (◐), 8 dynamic (ƒ); 32/32 static pages generated |
| 4 | **Design Token Check** | `npm run check-tokens` (`node scripts/check-tokens.mjs`) | `0` | **PASS** | 136 files scanned, 0 violations, 18 allowlisted token entries |
| 5 | **Schema Sync Check** | `npm run check:schema` (`node scripts/check-schema-sync.mjs`) | `0` | **PASS** | 31/31 tables verified, 389/389 columns verified across 25 migration files |
| 6 | **Unit & Integration Tests** | `npx vitest run --reporter=verbose` | `0` | **PASS** | 70 passed files, 5 skipped files (75 total); 914 passed tests, 5 skipped tests, 0 failed, 0 todo (919 total); runtime 15.68s |

---

## 1. `npm run lint`

- **Command executed:** `cd GST-Sathi-main; npm run lint` (`eslint`)
- **Exit Code:** `0`
- **Errors:** `0`
- **Warnings:** `14`
- **Problem Files:** `7`
- **Rule Violated:** All 14 warnings stem from `@typescript-eslint/no-unused-vars`.

### Exact Output

```text
> gst-saathi@0.1.0 lint
> eslint

C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main\src\lib\rules\test-loader.ts
  114:12  warning  '_columns' is defined but never used  @typescript-eslint/no-unused-vars

C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main\src\tests\gstr2b\cross-tenant-isolation.test.ts
  47:24  warning  '_cols' is defined but never used  @typescript-eslint/no-unused-vars

C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main\src\tests\gstr2b\duplicate-and-recompute.test.ts
  99:24  warning  '_cols' is defined but never used  @typescript-eslint/no-unused-vars

C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main\src\tests\gstr2b\import-workflow.test.ts
  134:24  warning  '_cols' is defined but never used     @typescript-eslint/no-unused-vars
  250:33  warning  '_minRole' is defined but never used  @typescript-eslint/no-unused-vars

C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main\src\tests\gstr2b\recipient-mismatch.test.ts
  98:24  warning  '_cols' is defined but never used  @typescript-eslint/no-unused-vars

C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main\src\tests\recon\cross-tenant-isolation.test.ts
   71:24  warning  '_cols' is defined but never used  @typescript-eslint/no-unused-vars
   98:23  warning  '_col' is defined but never used   @typescript-eslint/no-unused-vars
   98:37  warning  '_opt' is defined but never used   @typescript-eslint/no-unused-vars
   99:23  warning  '_n' is defined but never used     @typescript-eslint/no-unused-vars
  132:40  warning  '_args' is defined but never used  @typescript-eslint/no-unused-vars

C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main\src\tests\recon\reconciliation-workflow.test.ts
  141:23  warning  '_col' is defined but never used  @typescript-eslint/no-unused-vars
  141:37  warning  '_opt' is defined but never used  @typescript-eslint/no-unused-vars
  142:23  warning  '_n' is defined but never used    @typescript-eslint/no-unused-vars

✖ 14 problems (0 errors, 14 warnings)
```

### Breakdown by Problem File

1. `src/lib/rules/test-loader.ts` (1 warning):
   - Line 114:12 — `'_columns' is defined but never used`
2. `src/tests/gstr2b/cross-tenant-isolation.test.ts` (1 warning):
   - Line 47:24 — `'_cols' is defined but never used`
3. `src/tests/gstr2b/duplicate-and-recompute.test.ts` (1 warning):
   - Line 99:24 — `'_cols' is defined but never used`
4. `src/tests/gstr2b/import-workflow.test.ts` (2 warnings):
   - Line 134:24 — `'_cols' is defined but never used`
   - Line 250:33 — `'_minRole' is defined but never used`
5. `src/tests/gstr2b/recipient-mismatch.test.ts` (1 warning):
   - Line 98:24 — `'_cols' is defined but never used`
6. `src/tests/recon/cross-tenant-isolation.test.ts` (5 warnings):
   - Line 71:24 — `'_cols' is defined but never used`
   - Line 98:23 — `'_col' is defined but never used`
   - Line 98:37 — `'_opt' is defined but never used`
   - Line 99:23 — `'_n' is defined but never used`
   - Line 132:40 — `'_args' is defined but never used`
7. `src/tests/recon/reconciliation-workflow.test.ts` (3 warnings):
   - Line 141:23 — `'_col' is defined but never used`
   - Line 141:37 — `'_opt' is defined but never used`
   - Line 142:23 — `'_n' is defined but never used`

---

## 2. `npm run typecheck`

- **Command executed:** `cd GST-Sathi-main; npm run typecheck` (`tsc --noEmit`)
- **Exit Code:** `0`
- **Compiler:** TypeScript 5 (`tsconfig.json`: `strict: true`, `noEmit: true`, `moduleResolution: "bundler"`, `jsx: "react-jsx"`)
- **Errors:** `0`
- **Warnings:** `0`

### Exact Output

```text
> gst-saathi@0.1.0 typecheck
> tsc --noEmit
```

---

## 3. `npm run build`

- **Command executed:** `cd GST-Sathi-main; npm run build` (`next build`)
- **Exit Code:** `0`
- **Next.js Version:** `16.4.3` (Turbopack)
- **Features Active:** Cache Components enabled, Partial Prefetching (PPR) enabled
- **Build Times:**
  - `next.config.ts`: 605ms
  - Compile: 16.0s
  - TypeScript checking: 15.9s
  - Static page generation: 32/32 pages in 37.4s (using 11 workers)

### Route Counts & Classification

- **Total Routes:** **30** application routes + **1** Proxy Middleware
- **Static (`○` prerendered as static content):** **12**
- **Partial Prerender (`◐` static HTML with dynamic streaming):** **10**
- **Dynamic (`ƒ` server-rendered on demand):** **8**

### Exact Output

```text
> gst-saathi@0.1.0 build
> next build

▲ Next.js 16.4.3 (Turbopack)
- Environments: .env.local
✓ Running next.config.ts took 605ms
- Cache Components enabled
- Partial Prefetching enabled

  Creating an optimized production build ...
✓ Compiled successfully in 16.0s
  Running TypeScript ...
  Finished TypeScript in 15.9s ...
  Collecting page data using 11 workers ...
  Generating static pages using 11 workers (0/32) ...
  Generating static pages using 11 workers (8/32) 
  Generating static pages using 11 workers (16/32) 
  Generating static pages using 11 workers (24/32) 
✓ Generating static pages using 11 workers (32/32) in 37.4s
  Finalizing page optimization ...

Route (app)
┌ ○ /
├ ○ /_not-found
├ ƒ /api/extraction/run
├ ƒ /app
├ ƒ /app/admin/rules
├ ƒ /app/cases
├ ƒ /app/clients
├   /app/clients/[id]
│ └ ◐ /app/clients/[id]
├   /app/clients/[id]/bills
│ └ ◐ /app/clients/[id]/bills
├   /app/clients/[id]/bills/[docId]
│ └ ◐ /app/clients/[id]/bills/[docId]
├   /app/clients/[id]/bills/new
│ └ ◐ /app/clients/[id]/bills/new
├   /app/clients/[id]/cases
│ └ ◐ /app/clients/[id]/cases
├   /app/clients/[id]/cases/[caseId]
│ └ ◐ /app/clients/[id]/cases/[caseId]
├   /app/clients/[id]/edit
│ └ ◐ /app/clients/[id]/edit
├   /app/clients/[id]/gstr2b
│ └ ◐ /app/clients/[id]/gstr2b
├   /app/clients/[id]/reconciliation
│ └ ◐ /app/clients/[id]/reconciliation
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
```

### Full Routes Inventory

| Type | Count | Routes |
|------|:-----:|--------|
| **Static (`○`)** | 12 | `/`, `/_not-found`, `/forgot-password`, `/icon`, `/login`, `/no-access`, `/privacy`, `/reset-password`, `/robots.txt`, `/signup`, `/sitemap.xml`, `/terms` |
| **Partial Prerender (`◐`)** | 10 | `/app/clients/[id]`, `/app/clients/[id]/bills`, `/app/clients/[id]/bills/[docId]`, `/app/clients/[id]/bills/new`, `/app/clients/[id]/cases`, `/app/clients/[id]/cases/[caseId]`, `/app/clients/[id]/edit`, `/app/clients/[id]/gstr2b`, `/app/clients/[id]/reconciliation`, `/invite/[token]` |
| **Dynamic (`ƒ`)** | 8 | `/api/extraction/run`, `/app`, `/app/admin/rules`, `/app/cases`, `/app/clients`, `/app/clients/new`, `/portal`, `/portal/bills` |
| **Middleware** | 1 | `ƒ Proxy (Middleware)` |

---

## 4. `npm run check-tokens`

- **Command executed:** `cd GST-Sathi-main; npm run check-tokens` (`node scripts/check-tokens.mjs`)
- **Exit Code:** `0`
- **Files Scanned:** **136** files (under `src/app` and `src/components`)
- **Violations:** **0** (no disallowed hex or rgb/rgba/hsl/hsla color patterns found)
- **Allowlisted Tokens:** **18** allowlisted semantic token / icon entries

### Exact Output

```text
> gst-saathi@0.1.0 check-tokens
> node scripts/check-tokens.mjs

[check-tokens] SUCCESS: Scanned 136 files under src/app and src/components; no disallowed hex or rgb/rgba/hsl/hsla colour patterns found (18 allowlisted semantic token/icon entries).
```

---

## 5. `npm run check:schema`

- **Command executed:** `cd GST-Sathi-main; npm run check:schema` (`node scripts/check-schema-sync.mjs`)
- **Exit Code:** `0`
- **Migration Files Count:** **25** migration files
- **Tables Defined & Verified:** **31 / 31** tables
- **Columns Verified:** **389 / 389** columns

### Exact Output

```text
> gst-saathi@0.1.0 check:schema
> node scripts/check-schema-sync.mjs

[check-schema-sync] Verifying Supabase migrations <-> domain Zod schemas...

Found 31 table(s) defined across 25 migration file(s).

Schema verification (31/31 tables, 389/389 columns verified):
  ✓ alerts                    -> src/lib/domain/audit.ts (alertSchema: 12/12 columns verified)
  ✓ audit_events              -> src/lib/domain/audit.ts (auditEventSchema: 12/12 columns verified)
  ✓ case_events               -> src/lib/domain/cases.ts (caseEventSchema: 7/7 columns verified)
  ✓ case_items                -> src/lib/domain/cases.ts (caseItemSchema: 5/5 columns verified)
  ✓ cases                     -> src/lib/domain/cases.ts (casesSchema: 14/14 columns verified)
  ✓ client_access             -> src/lib/domain/tenancy.ts (clientAccessSchema: 8/8 columns verified)
  ✓ client_invites            -> src/lib/domain/tenancy.ts (clientInviteSchema: 11/11 columns verified)
  ✓ clients                   -> src/lib/domain/tenancy.ts (clientSchema: 15/15 columns verified)
  ✓ documents                 -> src/lib/domain/documents.ts (documentSchema: 21/21 columns verified)
  ✓ draft_actions             -> src/lib/domain/cases.ts (draftActionSchema: 11/11 columns verified)
  ✓ extraction_cache          -> src/lib/domain/extraction.ts (extractionCacheSchema: 5/5 columns verified)
  ✓ extraction_fields         -> src/lib/domain/extraction.ts (extractionFieldSchema: 15/15 columns verified)
  ✓ extraction_runs           -> src/lib/domain/extraction.ts (extractionRunSchema: 11/11 columns verified)
  ✓ firm_members              -> src/lib/domain/tenancy.ts (firmMemberSchema: 7/7 columns verified)
  ✓ firms                     -> src/lib/domain/tenancy.ts (firmSchema: 6/6 columns verified)
  ✓ gst_rate_rules            -> src/lib/domain/rules.ts (gstRateRuleSchema: 15/15 columns verified)
  ✓ gstr2b_imports            -> src/lib/domain/gstr2b.ts (gstr2bImportSchema: 15/15 columns verified)
  ✓ gstr2b_records            -> src/lib/domain/gstr2b.ts (gstr2bRecordSchema: 26/26 columns verified)
  ✓ invoice_lines             -> src/lib/domain/purchases.ts (invoiceLineSchema: 19/19 columns verified)
  ✓ invoice_payments          -> src/lib/domain/purchases.ts (invoicePaymentSchema: 9/9 columns verified)
  ✓ invoices                  -> src/lib/domain/purchases.ts (invoiceSchema: 26/26 columns verified)
  ✓ platform_admins           -> src/lib/domain/tenancy.ts (platformAdminSchema: 2/2 columns verified)
  ✓ reconciliation_results    -> src/lib/domain/reconciliation.ts (reconciliationResultSchema: 21/21 columns verified)
  ✓ reconciliation_runs       -> src/lib/domain/reconciliation.ts (reconciliationRunSchema: 15/15 columns verified)
  ✓ return_drafts             -> src/lib/domain/returns.ts (returnDraftSchema: 10/10 columns verified)
  ✓ return_periods            -> src/lib/domain/returns.ts (returnPeriodSchema: 12/12 columns verified)
  ✓ rule_params               -> src/lib/domain/rules.ts (ruleParamSchema: 12/12 columns verified)
  ✓ rule_snapshots            -> src/lib/domain/rules.ts (ruleSnapshotSchema: 4/4 columns verified)
  ✓ sales_entries             -> src/lib/domain/sales.ts (salesEntrySchema: 13/13 columns verified)
  ✓ sales_invoices            -> src/lib/domain/sales.ts (salesInvoiceSchema: 19/19 columns verified)
  ✓ suppliers                 -> src/lib/domain/purchases.ts (supplierSchema: 11/11 columns verified)

[check-schema-sync] SUCCESS: 31/31 tables, 389/389 columns verified.
```

---

## 6. `npx vitest run --reporter=verbose`

- **Command executed:** `cd GST-Sathi-main; npx vitest run --reporter=verbose`
- **Runner:** Vitest `v5.0.5`
- **Exit Code:** `0`
- **Total Test Files:** **75**
  - **Passed Test Files:** **70**
  - **Skipped Test Files:** **5**
  - **Failed Test Files:** **0**
- **Total Tests:** **919**
  - **Passed Tests:** **914**
  - **Skipped Tests:** **5**
  - **Failed Tests:** **0**
  - **Todo Tests:** **0**
- **Duration:** **15.68s** (import 58%, transform 24%, tests 16%, worker 2%)
- **Workers:** 75 isolated workers spawned

### Summary Table

```text
 Test Files  70 passed | 5 skipped (75)
      Tests  914 passed | 5 skipped (919)
   Start at  17:47:41
   Duration  15.68s (import 58%, transform 24%, tests 16%, worker 2%)
```

---

## 7. Inventory of Every Skipped and Todo Test

- **Todo Tests in Repository:** **0** (none)
- **Skipped Tests in Repository:** **5** tests across **5** integration test files

Each of the 5 skipped tests belongs to the real-database integration suite under `src/tests/integration/*.realdb.test.ts`. Each suite is conditioned on `describe.runIf(Boolean(dbEnv))`, where `dbEnv = await probeLocalSupabase()` returns `null` because local Supabase / Docker is not running at `http://127.0.0.1:54321`.

| # | File Path | Describe Block | Test Name (`it`) | Reason for Skip |
|---|-----------|----------------|------------------|-----------------|
| 1 | `src/tests/integration/extraction.realdb.test.ts` | `Real-DB Integration: Extraction RPCs & Cache Privileges (Migrations 130 + 176)` | `restricts extraction_cache and extraction RPCs to service_role, leaves final_value NULL, and sets uppercase invoice_no_norm` | `describe.runIf(Boolean(dbEnv))` evaluated to `false` (local Supabase offline) |
| 2 | `src/tests/integration/cases.realdb.test.ts` | `Real-DB Integration: Supplier Discrepancy Cases (Migration 181)` | `end-to-end case lifecycle: open from run -> approve draft with hash -> mark sent (+3d) -> close case with audit trail` | `describe.runIf(Boolean(dbEnv))` evaluated to `false` (local Supabase offline) |
| 3 | `src/tests/integration/review.realdb.test.ts` | `Real-DB Integration: Review Edits, Approve, Reject & Owner Resend (Migrations 150 + 177)` | `enforces optimistic locking, supplier upsert, extraction_fields attribution, audit hashes, and role boundaries` | `describe.runIf(Boolean(dbEnv))` evaluated to `false` (local Supabase offline) |
| 4 | `src/tests/integration/gstr2b.realdb.test.ts` | `Real-DB Integration: GSTR-2B Import & Private Imports Bucket (Migrations 160 + 179)` | `enforces private imports bucket RLS, parses GSTR-2B JSON, deduplicates hashes, and detects recomputes` | `describe.runIf(Boolean(dbEnv))` evaluated to `false` (local Supabase offline) |
| 5 | `src/tests/integration/reconciliation.realdb.test.ts` | `Real-DB Integration: Reconciliation Full Path (Migrations 170 + 175)` | `runs end-to-end GSTR-2B import, matching, real rules classification, 6-arg run_reconciliation, and set_user_decision with audit_events` | `describe.runIf(Boolean(dbEnv))` evaluated to `false` (local Supabase offline) |

---

## 8. Real Database vs Mocked Supabase Test Breakdown

### Comprehensive Categorization of All 919 Vitest Tests

| Category | Test Files | Total Tests | Passed | Skipped | Description |
|----------|:----------:|:-----------:|:------:|:-------:|-------------|
| **Real Database Integration** | 5 | 5 | 0 | 5 | Tests targeting a live local Supabase / Postgres instance with migrations, RLS policies, storage buckets, and Postgres RPC functions. All 5 cleanly skipped via `describe.runIf` when offline. |
| **Mocked Supabase** | 39 | 463 | 463 | 0 | Tests using mocked Supabase clients, auth session mocks, chainable query builders, and server action mocks to verify multi-tenant isolation, RBAC, workflows, and mutations. |
| **Pure Unit / Domain (Mock-Free)** | 31 | 451 | 451 | 0 | Pure deterministic tests for algorithms, math, GSTIN check digits, date periods, token sniffers, parsers, and state machines with zero database dependencies. |
| **Total Vitest Suite** | **75** | **919** | **914** | **5** | |

### Database Tier: SQL pgTAP Tests (Out-of-band)

In addition to the Vitest test runner above, the repository contains a dedicated SQL pgTAP test suite executed against live PostgreSQL via `npm run db:test` (`supabase test db`):
- **12 SQL test files** in `supabase/tests/`:
  1. `rls_cases.test.sql`
  2. `rls_client_support.test.sql`
  3. `rls_extraction.test.sql`
  4. `rls_invites.test.sql`
  5. `rls_reconciliation.test.sql`
  6. `rls_recon_sales_returns_alerts.test.sql`
  7. `rls_review.test.sql`
  8. `rls_rules_audit_storage.test.sql`
  9. `rls_rules_import.test.sql`
  10. `rls_security_fixes.test.sql`
  11. `rls_tenancy_documents_purchases.test.sql`
  12. `rls_uploads.test.sql`

---

### Detailed File-by-File Test Counts

#### A. Real Database Integration Files (5 files, 5 tests, 5 skipped)
1. `src/tests/integration/extraction.realdb.test.ts` (1 test — skipped)
2. `src/tests/integration/cases.realdb.test.ts` (1 test — skipped)
3. `src/tests/integration/review.realdb.test.ts` (1 test — skipped)
4. `src/tests/integration/gstr2b.realdb.test.ts` (1 test — skipped)
5. `src/tests/integration/reconciliation.realdb.test.ts` (1 test — skipped)

#### B. Mocked Supabase Test Files (39 files, 463 tests, 463 passed)
1. `src/app/(auth)/invite/[token]/__tests__/actions.test.ts`: 37 tests
2. `src/app/(auth)/__tests__/auth-actions.test.ts`: 20 tests
3. `src/lib/auth/__tests__/dev-mock.test.ts`: 9 tests
4. `src/lib/auth/__tests__/proxy.test.ts`: 14 tests
5. `src/lib/auth/__tests__/redirect.test.ts`: 47 tests
6. `src/lib/auth/__tests__/session.test.ts`: 26 tests
7. `src/lib/cases/__tests__/actions.test.ts`: 9 tests
8. `src/lib/gstr2b/__tests__/import.test.ts`: 5 tests
9. `src/lib/review/__tests__/supplier-queries.test.ts`: 12 tests
10. `src/lib/rules/__tests__/classifier-real-rules.test.ts`: 5 tests
11. `src/lib/rules/__tests__/engine.test.ts`: 20 tests
12. `src/lib/uploads/__tests__/actions.test.ts`: 29 tests
13. `src/lib/uploads/__tests__/cleanup.test.ts`: 9 tests
14. `src/lib/uploads/__tests__/enqueue.test.ts`: 7 tests
15. `src/server/extraction/__tests__/pipeline-fixes.test.ts`: 8 tests
16. `src/server/extraction/__tests__/pipeline.test.ts`: 10 tests
17. `src/tests/auth/invite.test.ts`: 27 tests
18. `src/tests/auth/isolation.test.ts`: 14 tests
19. `src/tests/auth/signup.test.ts`: 32 tests
20. `src/tests/clients/crud.test.ts`: 14 tests
21. `src/tests/clients/invites.test.ts`: 4 tests
22. `src/tests/clients/isolation.test.ts`: 4 tests
23. `src/tests/clients/permissions.test.ts`: 5 tests
24. `src/tests/clients/search.test.ts`: 5 tests
25. `src/tests/extraction/integration.test.ts`: 8 tests
26. `src/tests/gstr2b/cross-tenant-isolation.test.ts`: 5 tests
27. `src/tests/gstr2b/duplicate-and-recompute.test.ts`: 3 tests
28. `src/tests/gstr2b/import-workflow.test.ts`: 3 tests
29. `src/tests/gstr2b/recipient-mismatch.test.ts`: 3 tests
30. `src/tests/recon/cross-tenant-isolation.test.ts`: 5 tests
31. `src/tests/recon/reconciliation-workflow.test.ts`: 5 tests
32. `src/tests/review/batch-approve.test.ts`: 4 tests
33. `src/tests/review/optimistic-lock.test.ts`: 4 tests
34. `src/tests/review/owner-denied.test.ts`: 8 tests
35. `src/tests/review/owner-resend-and-ui.test.ts`: 6 tests
36. `src/tests/review/review-workflow.test.ts`: 5 tests
37. `src/tests/uploads/access-isolation.test.ts`: 8 tests
38. `src/tests/uploads/upload-flow.test.ts`: 10 tests
39. `src/tests/uploads/validation-quota.test.ts`: 14 tests

#### C. Pure Unit / Domain Test Files (31 files, 451 tests, 451 passed)
1. `src/app/api/extraction/run/__tests__/route.test.ts`: 11 tests
2. `src/components/cases/__tests__/AgentTrace.test.tsx`: 4 tests
3. `src/lib/cases/__tests__/state-machine.test.ts`: 13 tests
4. `src/lib/cases/__tests__/templates.test.ts`: 7 tests
5. `src/lib/cases/__tests__/verify-text.test.ts`: 17 tests
6. `src/lib/extraction/__tests__/confidence.test.ts`: 15 tests
7. `src/lib/extraction/__tests__/illegible.test.ts`: 8 tests
8. `src/lib/extraction/__tests__/normalize.test.ts`: 19 tests
9. `src/lib/extraction/__tests__/validate.test.ts`: 30 tests
10. `src/lib/gst/__tests__/gstin.test.ts`: 18 tests
11. `src/lib/gstr2b/__tests__/normalize.test.ts`: 6 tests
12. `src/lib/gstr2b/__tests__/parse-csv.test.ts`: 7 tests
13. `src/lib/gstr2b/__tests__/parse-json.test.ts`: 11 tests
14. `src/lib/recon/__tests__/itc-risk.test.ts`: 4 tests
15. `src/lib/recon/__tests__/matcher.test.ts`: 6 tests
16. `src/lib/review/__tests__/revalidate.test.ts`: 22 tests
17. `src/lib/review/__tests__/schema.test.ts`: 18 tests
18. `src/lib/uploads/client/__tests__/downscale.test.ts`: 11 tests
19. `src/lib/uploads/client/__tests__/queue.test.ts`: 15 tests
20. `src/lib/uploads/client/__tests__/useDocumentStatus.test.ts`: 22 tests
21. `src/lib/uploads/__tests__/hash.test.ts`: 14 tests
22. `src/lib/uploads/__tests__/paths.test.ts`: 18 tests
23. `src/lib/uploads/__tests__/sniff.test.ts`: 37 tests
24. `src/lib/__tests__/money.test.ts`: 21 tests
25. `src/lib/__tests__/period.test.ts`: 11 tests
26. `src/server/extraction/providers/__tests__/providers.test.ts`: 33 tests
27. `src/server/extraction/__tests__/parse.test.ts`: 14 tests
28. `src/server/extraction/__tests__/worker.test.ts`: 6 tests
29. `src/tests/recon/ims-classification.test.ts`: 11 tests
30. `src/tests/recon/itc-risk.test.ts`: 8 tests
31. `src/tests/recon/matching-passes.test.ts`: 14 tests
