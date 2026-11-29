# Reality Audit — Lane B: Automated Checks

**Project root:** `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main`  
**Audit date:** 2026-11-12 (executed directly in this turn)  
**Scope:** Read-only execution of all static analysis, build, token, schema-sync, and test checks.

---

## Summary Table

| # | Check | Command | Exit Code | Result | Key Metrics |
|---|-------|---------|-----------|--------|-------------|
| 1 | Lint | `npm run lint` (`eslint`) | `0` | PASS (with warnings) | 0 errors, 15 warnings across 7 files |
| 2 | Typecheck | `npm run typecheck` (`tsc --noEmit`) | `0` | PASS | 0 errors |
| 3 | Production Build | `npm run build` (`next build`) | `0` (retry) / `1` (concurrent initial run) | PASS on clean sequential run | 26 routes + Proxy, 28/28 static workers; compile 1894ms, TS 3.5s, pages 1422ms, ~16s total; initial concurrent run hit Windows `EBUSY` unlink lock on `.next\static\chunks\0cz1d0mv5g_q7.js` |
| 4 | Design Token Check | `npm run check-tokens` (`node scripts/check-tokens.mjs`) | `0` | PASS | 119 files scanned, 0 violations, 18 allowlisted entries |
| 5 | Schema Sync Check | `npm run check:schema` (`node scripts/check-schema-sync.mjs`) | `0` | PASS | 27/27 tables, 351/351 columns across 18 migration files |
| 6 | Unit & Integration Tests | `npx vitest run --reporter=verbose` | `0` | PASS | 55/55 test files passed, 768/768 tests passed, 0 failed, 0 skipped, 0 todo (5.12s verbose / 6.06s dot) |

---

## 1. `npm run lint`

- **Command:** `eslint` (via `npm run lint`)
- **Exit code:** `0`
- **Errors:** `0`
- **Warnings:** `15` (all rule `@typescript-eslint/no-unused-vars`)

### Warnings Breakdown by File & Rule

1. `scripts/eval-recon.mjs` (1 warning)
   - `411:49` — `'_context' is assigned a value but never used` (`@typescript-eslint/no-unused-vars`)
2. `src/tests/gstr2b/cross-tenant-isolation.test.ts` (1 warning)
   - `47:24` — `'_cols' is defined but never used` (`@typescript-eslint/no-unused-vars`)
3. `src/tests/gstr2b/duplicate-and-recompute.test.ts` (1 warning)
   - `99:24` — `'_cols' is defined but never used` (`@typescript-eslint/no-unused-vars`)
4. `src/tests/gstr2b/import-workflow.test.ts` (2 warnings)
   - `134:24` — `'_cols' is defined but never used` (`@typescript-eslint/no-unused-vars`)
   - `250:33` — `'_minRole' is defined but never used` (`@typescript-eslint/no-unused-vars`)
5. `src/tests/gstr2b/recipient-mismatch.test.ts` (1 warning)
   - `98:24` — `'_cols' is defined but never used` (`@typescript-eslint/no-unused-vars`)
6. `src/tests/recon/cross-tenant-isolation.test.ts` (5 warnings)
   - `65:24` — `'_cols' is defined but never used` (`@typescript-eslint/no-unused-vars`)
   - `86:23` — `'_col' is defined but never used` (`@typescript-eslint/no-unused-vars`)
   - `86:37` — `'_opt' is defined but never used` (`@typescript-eslint/no-unused-vars`)
   - `87:23` — `'_n' is defined but never used` (`@typescript-eslint/no-unused-vars`)
   - `117:40` — `'_args' is defined but never used` (`@typescript-eslint/no-unused-vars`)
7. `src/tests/recon/reconciliation-workflow.test.ts` (4 warnings)
   - `85:24` — `'_cols' is defined but never used` (`@typescript-eslint/no-unused-vars`)
   - `101:23` — `'_col' is defined but never used` (`@typescript-eslint/no-unused-vars`)
   - `101:37` — `'_opt' is defined but never used` (`@typescript-eslint/no-unused-vars`)
   - `102:23` — `'_n' is defined but never used` (`@typescript-eslint/no-unused-vars`)

**Summary line:** `✖ 15 problems (0 errors, 15 warnings)`

---

## 2. `npm run typecheck`

- **Command:** `tsc --noEmit` (via `npm run typecheck`)
- **Exit code:** `0`
- **Errors:** `0` (no diagnostic output emitted)

---

## 3. `npm run build`

- **Command:** `next build` (via `npm run build`, Next.js `16.4.3` Turbopack)
- **Environment:** `.env.local`
- **Features enabled:** Cache Components enabled, Partial Prefetching enabled

### Observed Runs
1. **Initial run (concurrent with Vitest/grep):** Failed with **Exit code `1`**:
   ```
   Error: EBUSY: resource busy or locked, unlink 'C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main\.next\static\chunks\0cz1d0mv5g_q7.js'
       at ignore-listed frames {
     errno: -4082,
     code: 'EBUSY',
     syscall: 'unlink',
     path: 'C:\\Users\\aksha\\Downloads\\GST-Sathi-main\\GST-Sathi-main\\.next\\static\\chunks\\0cz1d0mv5g_q7.js'
   }
   ```
2. **Sequential retry run:** Succeeded with **Exit code `0`**, `0` errors, `0` warnings.

### Build Duration Breakdown (Successful Run)
- `Running next.config.ts`: `54ms`
- `Compiled successfully`: `1894ms`
- `Finished TypeScript`: `3.5s`
- `Generating static pages using 11 workers (28/28)`: `1422ms`
- **Total wall-clock duration:** ~`16s` (`13:30:09` → `13:30:25`)

### Route Table (`next build` output)

```text
Route (app)
┌ ○ /
├ ○ /_not-found
├ ƒ /api/extraction/run
├ ƒ /app
├ ƒ /app/admin/rules
├ ƒ /app/clients
├   /app/clients/[id]
│ └ ◐ /app/clients/[id]
├   /app/clients/[id]/bills
│ └ ◐ /app/clients/[id]/bills
├   /app/clients/[id]/bills/[docId]
│ └ ◐ /app/clients/[id]/bills/[docId]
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

**Route counts:** 12 Static (`○`), 7 Partial Prerender (`◐`), 7 Dynamic (`ƒ`) = **26 app routes** + `ƒ Proxy (Middleware)`.

---

## 4. `npm run check-tokens`

- **Command:** `node scripts/check-tokens.mjs` (via `npm run check-tokens`)
- **Exit code:** `0`
- **Files scanned:** `119` files under `src/app` and `src/components` (extensions `.ts`, `.tsx`, `.css`, `.js`, `.jsx`)
- **Violations:** `0` disallowed hex colour patterns found
- **Allowlisted entries:** `18` semantic token / Satori icon entries:
  - **`src/app/globals.css` (16 entries):**
    - `@theme` block (lines 4–11, 8 entries):
      - `--color-background: #FFFFFF`
      - `--color-surface: #F6F6F4`
      - `--color-ink: #0B0B0C`
      - `--color-muted: #55555C`
      - `--color-line: #E3E3E0`
      - `--color-accent: #1D4ED8`
      - `--color-accent-hover: #1E40AF`
      - `--color-on-accent: #FFFFFF`
    - `:root` block (lines 16–23, 8 entries):
      - `--background: #FFFFFF`
      - `--surface: #F6F6F4`
      - `--ink: #0B0B0C`
      - `--muted: #55555C`
      - `--line: #E3E3E0`
      - `--accent: #1D4ED8`
      - `--accent-hover: #1E40AF`
      - `--on-accent: #FFFFFF`
  - **`src/app/icon.tsx` (2 entries):**
    - Inside Satori `new ImageResponse(...)` inline styles (lines 20–21):
      - `backgroundColor: "#0B0B0C"`
      - `color: "#FFFFFF"`

---

## 5. `npm run check:schema`

- **Command:** `node scripts/check-schema-sync.mjs` (via `npm run check:schema`)
- **Exit code:** `0`
- **Migrations scanned:** `18` migration file(s)
- **Verification total:** **27/27 tables**, **351/351 columns** verified

### Exact Tables & Columns Verified

| Table | Domain Schema File & Symbol | Verified Columns |
|-------|-----------------------------|------------------|
| `alerts` | `src/lib/domain/audit.ts` (`alertSchema`) | 12/12 |
| `audit_events` | `src/lib/domain/audit.ts` (`auditEventSchema`) | 12/12 |
| `client_access` | `src/lib/domain/tenancy.ts` (`clientAccessSchema`) | 8/8 |
| `client_invites` | `src/lib/domain/tenancy.ts` (`clientInviteSchema`) | 11/11 |
| `clients` | `src/lib/domain/tenancy.ts` (`clientSchema`) | 15/15 |
| `documents` | `src/lib/domain/documents.ts` (`documentSchema`) | 21/21 |
| `extraction_cache` | `src/lib/domain/extraction.ts` (`extractionCacheSchema`) | 5/5 |
| `extraction_fields` | `src/lib/domain/extraction.ts` (`extractionFieldSchema`) | 15/15 |
| `extraction_runs` | `src/lib/domain/extraction.ts` (`extractionRunSchema`) | 11/11 |
| `firm_members` | `src/lib/domain/tenancy.ts` (`firmMemberSchema`) | 7/7 |
| `firms` | `src/lib/domain/tenancy.ts` (`firmSchema`) | 6/6 |
| `gst_rate_rules` | `src/lib/domain/rules.ts` (`gstRateRuleSchema`) | 15/15 |
| `gstr2b_imports` | `src/lib/domain/gstr2b.ts` (`gstr2bImportSchema`) | 15/15 |
| `gstr2b_records` | `src/lib/domain/gstr2b.ts` (`gstr2bRecordSchema`) | 26/26 |
| `invoice_lines` | `src/lib/domain/purchases.ts` (`invoiceLineSchema`) | 19/19 |
| `invoice_payments` | `src/lib/domain/purchases.ts` (`invoicePaymentSchema`) | 9/9 |
| `invoices` | `src/lib/domain/purchases.ts` (`invoiceSchema`) | 25/25 |
| `platform_admins` | `src/lib/domain/tenancy.ts` (`platformAdminSchema`) | 2/2 |
| `reconciliation_results` | `src/lib/domain/reconciliation.ts` (`reconciliationResultSchema`) | 21/21 |
| `reconciliation_runs` | `src/lib/domain/reconciliation.ts` (`reconciliationRunSchema`) | 15/15 |
| `return_drafts` | `src/lib/domain/returns.ts` (`returnDraftSchema`) | 10/10 |
| `return_periods` | `src/lib/domain/returns.ts` (`returnPeriodSchema`) | 12/12 |
| `rule_params` | `src/lib/domain/rules.ts` (`ruleParamSchema`) | 12/12 |
| `rule_snapshots` | `src/lib/domain/rules.ts` (`ruleSnapshotSchema`) | 4/4 |
| `sales_entries` | `src/lib/domain/sales.ts` (`salesEntrySchema`) | 13/13 |
| `sales_invoices` | `src/lib/domain/sales.ts` (`salesInvoiceSchema`) | 19/19 |
| `suppliers` | `src/lib/domain/purchases.ts` (`supplierSchema`) | 11/11 |

---

## 6. `npx vitest run`

- **Command:** `npx vitest run --reporter=verbose` (and verified with `npx vitest run --reporter=dot` and `npx vitest list --filesOnly`)
- **Runner:** Vitest `v5.0.5`
- **Exit code:** `0`
- **Test Files:** `55 passed (55)`
- **Tests:** `768 passed (768)`
  - **Passed:** `768`
  - **Failed:** `0`
  - **Skipped:** `0`
  - **Todo:** `0`
- **Duration:** `5.12s` (`--reporter=verbose`) / `6.06s` (`--reporter=dot`)

### Skipped / Todo Tests Verification
- **Skipped tests found:** **0** (`None`)
- **Todo tests found:** **0** (`None`)
- **Repo-wide grep verification:** Searched all `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.mts`, `.cts` files outside `node_modules`, `.next`, and `.git` for:
  - `\.(skip|todo)\b|(it|test|describe)\.(skip|todo)|skipIf|runIf` → **0 matches**
  - `\b(xit|xdescribe|xtest)\b|\.(skip|todo|skipIf|runIf)\b` → **0 matches**

### All 55 Test Files Executed (`npx vitest list --filesOnly`)
1. `src/lib/__tests__/money.test.ts`
2. `src/lib/__tests__/period.test.ts`
3. `src/tests/auth/invite.test.ts`
4. `src/tests/auth/isolation.test.ts`
5. `src/tests/auth/signup.test.ts`
6. `src/tests/clients/crud.test.ts`
7. `src/tests/clients/invites.test.ts`
8. `src/tests/clients/isolation.test.ts`
9. `src/tests/clients/permissions.test.ts`
10. `src/tests/clients/search.test.ts`
11. `src/tests/extraction/integration.test.ts`
12. `src/tests/gstr2b/cross-tenant-isolation.test.ts`
13. `src/tests/gstr2b/duplicate-and-recompute.test.ts`
14. `src/tests/gstr2b/import-workflow.test.ts`
15. `src/tests/gstr2b/recipient-mismatch.test.ts`
16. `src/tests/recon/cross-tenant-isolation.test.ts`
17. `src/tests/recon/ims-classification.test.ts`
18. `src/tests/recon/itc-risk.test.ts`
19. `src/tests/recon/matching-passes.test.ts`
20. `src/tests/recon/reconciliation-workflow.test.ts`
21. `src/tests/review/batch-approve.test.ts`
22. `src/tests/review/optimistic-lock.test.ts`
23. `src/tests/review/owner-denied.test.ts`
24. `src/tests/review/review-workflow.test.ts`
25. `src/tests/uploads/access-isolation.test.ts`
26. `src/tests/uploads/upload-flow.test.ts`
27. `src/tests/uploads/validation-quota.test.ts`
28. `src/app/(auth)/__tests__/auth-actions.test.ts`
29. `src/lib/auth/__tests__/dev-mock.test.ts`
30. `src/lib/auth/__tests__/proxy.test.ts`
31. `src/lib/auth/__tests__/redirect.test.ts`
32. `src/lib/auth/__tests__/session.test.ts`
33. `src/lib/gst/__tests__/gstin.test.ts`
34. `src/lib/extraction/__tests__/confidence.test.ts`
35. `src/lib/extraction/__tests__/normalize.test.ts`
36. `src/lib/extraction/__tests__/validate.test.ts`
37. `src/lib/gstr2b/__tests__/parse-csv.test.ts`
38. `src/lib/gstr2b/__tests__/parse-json.test.ts`
39. `src/lib/rules/__tests__/engine.test.ts`
40. `src/lib/review/__tests__/revalidate.test.ts`
41. `src/lib/review/__tests__/schema.test.ts`
42. `src/lib/review/__tests__/supplier-queries.test.ts`
43. `src/lib/uploads/__tests__/actions.test.ts`
44. `src/lib/uploads/__tests__/cleanup.test.ts`
45. `src/lib/uploads/__tests__/hash.test.ts`
46. `src/lib/uploads/__tests__/paths.test.ts`
47. `src/lib/uploads/__tests__/sniff.test.ts`
48. `src/server/extraction/__tests__/parse.test.ts`
49. `src/server/extraction/__tests__/pipeline.test.ts`
50. `src/server/extraction/__tests__/worker.test.ts`
51. `src/server/extraction/providers/__tests__/providers.test.ts`
52. `src/lib/uploads/client/__tests__/downscale.test.ts`
53. `src/lib/uploads/client/__tests__/queue.test.ts`
54. `src/lib/uploads/client/__tests__/useDocumentStatus.test.ts`
55. `src/app/(auth)/invite/[token]/__tests__/actions.test.ts`
