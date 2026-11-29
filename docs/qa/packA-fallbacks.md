# Pack A QA Audit — Mock Fallbacks, Silent Catches, Hardcoded Data & Stub Routes (`R3`)

**Audit Scope:** All non-test files under `src/` (`src/app/**`, `src/lib/**`, `src/server/**`, `src/components/**`, `src/proxy.ts`).  
**Date:** 2026-11-12  
**Status:** Read-only code audit (no source files modified).

---

## Executive Summary (Verification Questions)

### 1. Are there any remaining mock fallbacks in production (`isDemoMode() === false`) paths? What happens if Supabase credentials are missing or a query/RPC fails in production?
- **Yes — mock/fixture fallbacks remain reachable in production:**
  1. `getSupplierHistory()` (`src/lib/review/supplier-queries.ts:192-338`) calls `getDeterministicMockHistory()` unconditionally when a `suppliers` query errors, an `invoices` query errors, or an exception is thrown in `try/catch` (lines `229-231`, `245-247`, `280-282`, `334-337`), returning hardcoded fake vendors (e.g., `'Ganesh Stationery'`, `'27AAAAA0000A1Z5'`) and synthesized `mock-sup-*` history even when `checkIsDemoMode()` is `false`.
  2. `AdminRulesPage` (`src/app/(app)/app/admin/rules/page.tsx:40-54`) silently falls back to local JSON fixtures (`getFallbackRuleParams()`, `getFallbackRateRules()`) on any DB query error, empty table, or thrown error, with no `isDemoMode` gate or error indicator.
  3. `getBillDetail()` (`src/lib/uploads/queries.ts:662-670`) synthesizes fake overall confidence values (`0.96`, `0.93`, `0.78`) if `extraction_fields` returns 0 rows or throws (`catch` at lines `613-615`).
- **Missing Supabase credentials:**
  - `src/lib/env.ts:9-16, 79-82, 104-107` silently defaults missing `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` to `'https://placeholder-project.supabase.co'` and `'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.placeholderKey'` even when `NODE_ENV === 'production'`. Missing public Supabase credentials do **not** fail loudly at startup.
  - `SUPABASE_SERVICE_ROLE_KEY` does fail loudly when used (`src/lib/supabase/admin.ts:17-21`, `src/lib/uploads/cleanup.ts:37-49`).
- **Failed queries / RPCs in production:**
  - **Write mutations / RPCs** (`src/lib/review/actions.ts`, `src/lib/uploads/actions.ts`, `src/lib/recon/run.ts:startReconciliationRun` & `setUserDecisionAction`, `src/lib/rules/admin-actions.ts`) are **fail-closed** (`CLEAN`).
  - **Read queries & SSR pages** frequently swallow DB errors and `catch` blocks in production (`!demoMode`), displaying empty lists, `0` counts, or spurious `404` (`notFound()`) instead of propagating errors to `error.tsx` boundaries (detailed under **DEFECT (Fix in Pack A)** below).

### 2. Does `VisionExtractor` (`src/server/extraction/providers/*`) ever silently fall back to `mock` when `EXTRACTION_PROVIDER` is configured to `gemini`/`anthropic` or unset?
- **No — `CLEAN`.** `resolveProvider()` (`src/server/extraction/providers/index.ts:28-77`) reads `process.env.EXTRACTION_PROVIDER` directly (ignoring `env.ts`'s `'mock'` default):
  - If `gemini` or `anthropic` is selected without an API key, it throws immediately (lines `40-54`).
  - If `EXTRACTION_PROVIDER` is unset, it checks `GEMINI_API_KEY`, then `ANTHROPIC_API_KEY`, then `checkIsDemoMode()` (`NODE_ENV !== 'production' && NEXT_PUBLIC_DEMO_MODE === 'true'`), and throws otherwise (lines `62-76`).
  - `runExtractionPipeline()` (`src/server/extraction/pipeline.ts:321-359`) only falls back from `gemini` to `anthropic` if `ANTHROPIC_API_KEY` is configured; it never degrades to `mock`.

### 3. Does `src/lib/rules/*` fall back to hardcoded JS rule numbers if DB `rule_params` is missing, or does it fail loudly?
- **Partial — DB errors throw when `options.supabase` is passed, but several unguarded fallbacks remain:**
  - `loadRuleParamRows()` and `loadRateRuleRows()` (`src/lib/rules/lookup.ts:134-158, 179-199`) throw loudly on Supabase query errors when `options.supabase` is supplied, **but** silently fall back to `rules/*.json` fixtures if `options.supabase` is omitted (lines `160-168, 201-208`) without gating on test/demo mode.
  - `getRule()` (`src/lib/rules/engine.ts:41-43`) throws if `rows.length === 0`, **but** silently returns `rows[0]` when rows exist for a key yet none match `onDate` within `[effective_from, effective_to]` (lines `50-64`).
  - `getRateForItem()` (`src/lib/rules/engine.ts:201-215`) silently returns hardcoded `18.0` (`standard_goods_fallback`) even if `gst_rate_rules` is completely empty (`allRules.length === 0`).
  - `src/lib/extraction/thresholds.ts:11-50` loads `MONEY_TOLERANCE_LINE` and `PLAUSIBLE_GST_RATES` statically from `rules/*.json` rather than DB `rule_params`, and `src/lib/recon/matcher.ts:79-80, 198-199` defines `DEFAULT_TAXABLE_TOLERANCE = 1.0` / `DEFAULT_TAX_TOLERANCE = 1.0` if options are omitted (though `recon/run.ts:177-190` passes DB `amount_tolerance`).
  - Hardcoded domain fallbacks also exist in `src/lib/recon/classifier.ts:121` (`'042026'`), `src/lib/gstr2b/parse-csv.ts:402` (`'042026'`), and `src/lib/review/actions.ts:328-330` (`'INV'`, `'27'`).

### 4. Does `src/app/(app)/**` or `src/app/portal/**` still contain any `FAKE` or stub pages?
- **Prompt 0–4 routes:** No stub/fake-only pages remain. All Prompt 0–4 routes (`/app`, `/app/clients`, `/app/clients/new`, `/app/clients/[id]`, `/app/clients/[id]/edit`, `/app/clients/[id]/bills`, `/app/clients/[id]/bills/[docId]`, `/app/clients/[id]/gstr2b`, `/app/clients/[id]/reconciliation`, `/app/admin/rules`, `/portal`, `/portal/bills`) are backed by live DB queries/actions. Mock GSTIN `'27FAKES1234A1ZJ'` in `src/app/(portal)/portal/page.tsx:69` and mock data in `src/lib/auth/dev-mock.ts` / `getDemoMockBillDetail()` are gated by `isDemoMode`.
- **Prompt 5+ / future routes (`OUT OF SCOPE / FUTURE PROMPT`):** `/app/cases` and `/app/exports` routes are unbuilt and not linked from navigation (`src/app/(app)/app/layout.tsx:55-68`). On `/app/clients/[id]`, the `Returns` tab intentionally renders `<ComingNext title="Draft GSTR-1 and GSTR-3B returns" ... />` (`src/components/clients/DetailTabs.tsx:310-317`).

---

## Findings Breakdown

## 1. `DEFECT (Fix in Pack A)`

### 1.1 Unguarded Production Mock Fallback in Supplier History (`src/lib/review/supplier-queries.ts`)
- **`src/lib/review/supplier-queries.ts:21-77`**: Defines `KNOWN_MOCK_SUPPLIERS` (5 fake suppliers including `'27SUPPL1111S1Z8'`, `'27AAAAA0000A1Z5'` / `'Ganesh Stationery'`).
- **`src/lib/review/supplier-queries.ts:93-185`**: `getDeterministicMockHistory()` synthesizes fake `billsCount`, `totalSpend`, `lastInvoiceNo: 'INV-2026-...'`, and `supplierId: 'mock-sup-...'` with no `assertDemoMode()` or `checkIsDemoMode()` guard.
- **`src/lib/review/supplier-queries.ts:229-231, 245-247, 280-282, 334-337`**: Inside `getSupplierHistory()`, if any `suppliers` query errors (lines `229-231`, `245-247`), the `invoices` query errors (lines `280-282`), or any exception is caught (`catch` at lines `334-337`), it unconditionally returns `getDeterministicMockHistory(...)` — leaking fabricated vendor history directly into the Accountant Bill Review workspace (`/app/clients/[id]/bills/[docId]`) in production.

### 1.2 Silent Fallback to Local JSON Fixtures in Rules Admin (`src/app/(app)/app/admin/rules/page.tsx`)
- **`src/app/(app)/app/admin/rules/page.tsx:40-54`**: Queries `rule_params` and `gst_rate_rules`, then silently falls back to `getFallbackRuleParams()` and `getFallbackRateRules()` whenever `error` is truthy, `data` is empty (`length === 0`), or an exception is thrown (`catch` lines `51-54`). In production (`isDemoMode() === false`), admins see local fixture rules as if they were live database rows without any warning or error.

### 1.3 Silent Placeholder Defaults for Missing Supabase Credentials (`src/lib/env.ts`)
- **`src/lib/env.ts:9-16, 79-82, 104-107`**: `NEXT_PUBLIC_SUPABASE_URL` defaults to `'https://placeholder-project.supabase.co'` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` defaults to `'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.placeholderKey'` across all environments, including `NODE_ENV === 'production'`. Missing credentials in production fail silently at boot and only fail later as network/DNS errors or trigger silent query `catch` blocks.
- **`src/lib/env.ts:35-37, 89, 115`**: `envSchema` defaults `EXTRACTION_PROVIDER` to `'mock'`. While `src/server/extraction/providers/index.ts:33` reads `process.env.EXTRACTION_PROVIDER` directly (so extraction is safe), any consumer reading `env.EXTRACTION_PROVIDER` gets `'mock'` when unset in production.

### 1.4 Synthetic Confidence Fallback & Swallowed Query Errors in Document/Bill Queries (`src/lib/uploads/queries.ts`)
- **`src/lib/uploads/queries.ts:662-670`**: In `getBillDetail()`, when `overallConfidence === 0` (including when `extraction_fields` query throws and hits `catch { fields = []; }` at lines `613-615`), it invents hardcoded fake confidence scores (`0.96`, `0.93`, or `0.78`) based on `document.status`.
- **`src/lib/uploads/queries.ts:529-540, 572-583, 605-615`**: `getBillDetail()` ignores `.error` on `invoices`, `invoice_lines`, and `extraction_fields` queries and silently swallows thrown errors in bare `catch` blocks (`// Graceful fallback for mock environments`), returning incomplete invoice details in production.
- **`src/lib/uploads/queries.ts:186-191, 263-265, 275-280`** (`listDocuments`), **`410-415, 444-449`** (`getDocumentStatusCounts`), **`307-309`** (`getDocument`): When called without a `customClient` (normal Next.js server rendering), Supabase `.error` and thrown exceptions are silently swallowed and return empty lists (`{ items: [], total: 0, ... }`), all-zero counts, or `null` instead of throwing in production.

### 1.5 Silent DB Error Swallowing Across App & Portal Read Paths (`!isDemoMode`)
- **`src/app/(app)/app/page.tsx:15`**: `await getClientCounts().catch(() => ({ total: 0, active: 0, archived: 0 }))` silently renders `0` active clients if DB fails.
- **`src/lib/clients/queries.ts:330-348`** (`getClientById`): Swallows exceptions in `catch` (lines `341-348`) and returns `null` when `!isDemoMode`, turning DB outages into 404 (`notFound()`) instead of surfacing an error (unlike `listClients` at line `284` and `getClientCounts` at line `414`, which correctly rethrow when `!isDemoMode`). Also lines `104-145` (`enrichClientsWithDetails`) never check `.error` on `ownersRes`, `invitesRes`, `periodsRes`, or `docsRes`.
- **`src/lib/clients/invite-actions.ts:323-326, 376-380`** (`getClientOwnerAccessData`): Ignores `accessRes.error` / `invitesRes.error` and returns `emptyResult` (`owners: [], pendingInvites: []`) on any non-redirect exception in production.
- **`src/lib/recon/run.ts:328-333, 394-398`**: `getLatestReconciliationRun()` and `getReconciliationRunItems()` silently return `null` / `[]` on both Supabase `error` and `catch`, causing `/app/clients/[id]/reconciliation` to appear as if no reconciliation run exists during DB errors.
- **`src/lib/gstr2b/queries.ts:51-55`**: `getGstr2bImports()` silently returns `[]` on `error` or `catch` in production, hiding GSTR-2B import history failures on `/gstr2b` and `/reconciliation`.
- **Page-level unguarded `catch` blocks swallowing errors in production (`!demoMode`)**:
  - `src/app/(app)/app/clients/[id]/page.tsx:85-87` (swallows `clients` detail query failure).
  - `src/app/(app)/app/clients/[id]/edit/page.tsx:62-64` (swallows query failure -> `notFound()`).
  - `src/app/(app)/app/clients/[id]/bills/page.tsx:227-229, 318-320` (swallows `listDocuments`, `getDocumentStatusCounts`, and `invoices` clean-bills count failures -> renders `0` / empty state).
  - `src/app/(app)/app/clients/[id]/bills/[docId]/page.tsx:245-247, 317-319` (swallows `getBillDetail()` failure -> `notFound()`, and swallows `invoices.version` / `nextDocId` failure -> defaults `invoiceVersion = 1`).
  - `src/app/(portal)/portal/page.tsx:75-108, 136-138` (ignores `.error` on `clients`, swallows throws and falls back to `session.clients` without GSTIN, and swallows `getDocumentStatusCounts`/`listDocuments` errors -> renders `"No bills sent yet"`).
  - `src/app/(portal)/portal/bills/page.tsx:137-179, 257-259, 345-347` (swallows client detail, `listDocuments`, and `documents`/`invoices` status errors -> renders `<EmptyBillsState />` or stale statuses).

### 1.6 Rules Engine & Domain Hardcoded Fallbacks (`src/lib/rules/*`, `src/lib/extraction/thresholds.ts`, `src/lib/recon/*`, `src/lib/review/actions.ts`, `src/lib/gstr2b/*`)
- **`src/lib/rules/lookup.ts:160-168, 201-208`**: `loadRuleParamRows()` and `loadRateRuleRows()` fall back to local JSON fixtures (`rules/*.json`) whenever `options?.supabase` is omitted, without asserting test/demo mode.
- **`src/lib/rules/engine.ts:50-64`**: In `getRule()`, if rows exist for `key` in DB but none cover `targetDate` (`[effective_from, effective_to]`), it silently returns `rows[0]` instead of throwing or rejecting an expired/future rule lookup.
- **`src/lib/rules/engine.ts:201-215`**: In `getRateForItem()`, if `loadRateRuleRows()` returns `[]` (e.g., empty `gst_rate_rules` table in DB), it silently returns a hardcoded `rate: 18.0` (`standard_goods_fallback`) instead of failing when the rules registry is empty.
- **`src/lib/extraction/thresholds.ts:11-50`**: `MONEY_TOLERANCE_LINE` (`1.00`) and `PLAUSIBLE_GST_RATES` are imported statically from `rules/tolerances.json` and `rules/plausible_rates.json` rather than resolved from DB `rule_params`.
- **`src/lib/recon/matcher.ts:79-80, 198-199`**: Hardcodes `DEFAULT_TAXABLE_TOLERANCE = 1.0` and `DEFAULT_TAX_TOLERANCE = 1.0` if `MatchOptions` omits tolerances (safe when called from `recon/run.ts:177-190`, which supplies DB `amount_tolerance`, but unguarded for direct callers).
- **`src/lib/recon/classifier.ts:121`**: Hardcodes `'042026'` fallback period (`match.record?.return_period_fp || '042026'`) when computing credit note `pending_deadline`.
- **`src/lib/gstr2b/parse-csv.ts:402`**: Hardcodes `'042026'` fallback (`returnPeriodFp: detectedPeriod || '042026'`) if CSV has no period metadata or parseable dates.
- **`src/lib/review/actions.ts:328-330`**: Hardcodes fallback `invoice_no: ... ?? 'INV'` and `place_of_supply: ... ?? '27'` (Maharashtra state code) during server-side edit revalidation if missing from both patch and DB row.

---

## 2. `CLEAN`

- **Extraction Provider Selection & Pipeline (`src/server/extraction/providers/index.ts:28-77`, `src/server/extraction/pipeline.ts:321-359`)**:
  - `resolveProvider()` never silently degrades `gemini` or `anthropic` to `mock`, throws on missing API keys or unconfigured providers in production, and only selects `mock` when explicitly configured or when `checkIsDemoMode()` is true.
  - `pipeline.ts` never falls back to `mock` if real VLM extraction fails.
- **Demo Session & Proxy Gating (`src/lib/env.ts:71-76`, `src/lib/auth/dev-mock.ts:15-33`, `src/proxy.ts:68-79`, `src/lib/auth/session.ts:78-84, 98-103`)**:
  - `checkIsDemoMode()` strictly requires `NODE_ENV !== 'production' && NEXT_PUBLIC_DEMO_MODE === 'true'`.
  - `DEV_MOCK_SESSION` / `RAW_DEV_CLIENTS` / `withDemoTimeout()` enforce `assertDemoMode()`, throwing if accessed outside demo mode.
  - `src/proxy.ts` and `src/lib/auth/session.ts` gate mock sessions strictly on `isDemoMode`.
- **Supabase Admin Key Check (`src/lib/supabase/admin.ts:14-21`, `src/lib/uploads/cleanup.ts:37-49`)**:
  - Throws explicitly if `SUPABASE_SERVICE_ROLE_KEY` (or `NEXT_PUBLIC_SUPABASE_URL` in `cleanup.ts`) is missing.
- **Client List & Count Queries (`src/lib/clients/queries.ts:188-286, 355-416`)**:
  - `listClients()` and `getClientCounts()` gate `queryDevClients` / `{ total: 12, ... }` strictly on `isDemoMode && !client` and rethrow errors in production (lines `284`, `414`).
- **Write Mutations & RPCs**:
  - `src/lib/review/actions.ts` (all review RPCs: save edits, approve, reject, approve clean batch, photo resend) fail closed on RPC errors without fallback `.update()` bypasses.
  - `src/lib/uploads/actions.ts` (`prepareUploads`, `confirmUpload`, `discardUpload`, `deleteDocument`) fail closed on RPC/DB/storage errors.
  - `src/lib/recon/run.ts:176-197, 256-258, 287-306` (`startReconciliationRun`, `setUserDecisionAction`) passes `ruleSupabase` to `getRule` and `classifyReconciliationResults`, and surfaces RPC errors cleanly.
  - `src/lib/rules/admin-actions.ts:33-94` validates inputs with Zod, enforces `requirePlatformAdmin()`, and returns DB errors directly.
  - `src/app/api/extraction/run/route.ts:19-66` requires `CRON_SECRET` via timing-safe comparison across all environments and returns `500` on worker failure.
  - `src/server/extraction/claim.ts:22-44` throws explicitly on `claim_next_document` RPC errors.
- **Rules DB Queries when `supabase` Supplied (`src/lib/rules/lookup.ts:134-158, 179-199`)**:
  - Throws explicitly on Supabase `error` when `options.supabase` is provided.
- **UI Input Placeholders & Mock Fixtures**:
  - `'27AAAAA0000A1Z5'` in `ReviewWorkspace.tsx:591` and `src/lib/clients/messages.ts:64` is an HTML `placeholder` / helper string (`CLEAN`).
  - `'27FAKES1234A1ZJ'` in `src/app/(portal)/portal/page.tsx:69` and `getDemoMockBillDetail()` in `src/app/(app)/app/clients/[id]/bills/[docId]/page.tsx:71-197, 250-252` are inside `if (isDemoMode)` / `if (!billData && demoMode)` guards (`CLEAN`).
  - `src/server/extraction/providers/mock.ts` is isolated to demo/test selection via `resolveProvider()` (`CLEAN`).
  - `src/app/(auth)/login/actions.ts:114-146` and `src/app/(auth)/forgot-password/actions.ts:69-82` catch errors intentionally for zero-account-enumeration UX (`CLEAN`).

---

## 3. `OUT OF SCOPE / FUTURE PROMPT`

- **Returns Tab Placeholder (`src/components/clients/DetailTabs.tsx:310-317`, `src/components/clients/ComingNext.tsx`)**:
  - The `Returns` tab on `/app/clients/[id]` renders `<ComingNext title="Draft GSTR-1 and GSTR-3B returns" ... />` — an explicit milestone placeholder for upcoming Draft Returns prompts rather than silent fake data.
- **Unbuilt Later-Prompt Routes (`/app/cases`, `/app/exports`)**:
  - Neither `/app/cases` nor `/app/exports` exists under `src/app/`, and `src/app/(app)/app/layout.tsx:55-68` contains no links to unbuilt routes.
- **Integration Boundary Adapters & Synthetic GSTR-2B Note (`src/lib/adapters/*`, `src/lib/gstr2b/parse-json.ts:4-6, 162, 505`, `src/lib/gstr2b/parse-csv.ts:416`)**:
  - `OfflineGstinVerifierAdapter` (`src/lib/adapters/gstin-verifier.ts:137-145`), `InMemoryNotifierAdapter` (`src/lib/adapters/notifier.ts:33-82`), and `LocalGstr2bFileSourceAdapter` (`src/lib/adapters/gstr2b-source.ts:72-209`) are intentional offline/in-memory adapter implementations pending future external GSTN API & notification integrations.
  - `parse-json.ts` / `parse-csv.ts` mark outputs with `validatedAgainst: 'synthetic_only'` (flagged via `TODO(CA-VERIFY)` for real portal JSON verification).
- **Daily Extraction Cap Fail-Open Behavior (`src/server/extraction/limits.ts:34-42`)**:
  - `checkDailyFirmCap()` returns `{ allowed: true, count: 0, cap }` on DB query error by explicit comment (`// Allow processing to proceed so transient DB query glitches don't lock out firms`). Worth reviewing in ops hardening, though it does not fabricate user-facing mock data.
