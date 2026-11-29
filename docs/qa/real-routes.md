# Live Routes Audit (`docs/qa/real-routes.md`)

- **Audit Lane:** Lane L (Read-Only Live Routes Audit)
- **Target:** Next.js 16.4.3 (Turbopack) dev server on isolated port `3199` (`http://127.0.0.1:3199`)
- **Database State During Audit:** Local Supabase (`http://127.0.0.1:54321` per `.env.local`) was **offline** (not listening on `54321`).
- **Config Discipline:** `.env.local` was **not** modified. Mode overrides were passed inline to child processes (`NEXT_PUBLIC_DEMO_MODE=false` vs `NEXT_PUBLIC_DEMO_MODE=true`). All temporary dev servers on port `3199` were cleanly terminated after testing.

---

## 1. Demo Mode Activation Mechanics

Per [`src/lib/env.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/env.ts#L66-L76) and [`src/proxy.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/proxy.ts#L68-L79):

- **Activating env vars:** Demo mode activates **only** when **both**:
  1. `NODE_ENV !== 'production'` (e.g., `NODE_ENV=development`)
  2. `NEXT_PUBLIC_DEMO_MODE === 'true'`
- **Unused env var names:** `NEXT_PUBLIC_DEV_MOCK_AUTH`, `DEV_MOCK_AUTH`, and `DEMO_SAFE` do **not** exist in `src/` and have no effect.
- **Workspace `.env.local` default:** `.env.local` currently sets `NODE_ENV=development` and `NEXT_PUBLIC_DEMO_MODE=true`. Therefore, to test **Real Mode**, the server was launched with `NEXT_PUBLIC_DEMO_MODE=false` in the child environment (which takes precedence over `.env.local`).
- **Scope of mock session in [`src/proxy.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/proxy.ts#L68-L79):** When `env.isDemoMode` is true and no `sb-*-auth-token` cookie exists, `proxy.ts` injects `DEV_MOCK_SESSION` (`ca.demo@gstsaathi.in`, firm `11111111-1111-4111-8111-111111111111` `"Sharma & Associates CA Firm [Demo]"`, role `admin`, plus 12 mock clients `c1000000-0000-4000-a000-000000000001`..`0012` with role `owner`) **only** for `/app`, `/app/*`, `/portal`, and `/portal/*`.
  - `/no-access` is **not** injected with `DEV_MOCK_SESSION` in `proxy.ts`, so `/no-access` still redirects `307 -> /login` even in Demo Mode.
  - `/login`, `/signup`, `/forgot-password`, `/reset-password` still render `200` in Demo Mode (they do not redirect to `/app`).

---

## 2. Route Inventory (`src/app/`)

### 2.1 Implemented Route Files (`page.tsx`, `route.ts`, and Next.js Metadata Routes)

| # | Route | Source File | Auth / Access Guard |
|---|---|---|---|
| 1 | `/` | `src/app/page.tsx` | Public |
| 2 | `/robots.txt` | `src/app/robots.ts` | Public (MetadataRoute) |
| 3 | `/sitemap.xml` | `src/app/sitemap.ts` | Public (MetadataRoute) |
| 4 | `/icon` | `src/app/icon.tsx` | Public (ImageResponse PNG) |
| 5 | `/privacy` | `src/app/privacy/page.tsx` | Public |
| 6 | `/terms` | `src/app/terms/page.tsx` | Public |
| 7 | `/no-access` | `src/app/no-access/page.tsx` | Authenticated without firm/client (`proxy.ts` redirects unauth to `/login`) |
| 8 | `/login` | `src/app/(auth)/login/page.tsx` | Public auth (unauth only; auth redirects to `session.home`) |
| 9 | `/signup` | `src/app/(auth)/signup/page.tsx` | Public auth |
| 10 | `/forgot-password` | `src/app/(auth)/forgot-password/page.tsx` | Public auth |
| 11 | `/reset-password` | `src/app/(auth)/reset-password/page.tsx` | Public auth |
| 12 | `/invite/[token]` | `src/app/(auth)/invite/[token]/page.tsx` | Public token redemption |
| 13 | `/app` | `src/app/(app)/app/page.tsx` | `requireFirmRole('staff')` (layout + page) |
| 14 | `/app/clients` | `src/app/(app)/app/clients/page.tsx` | `requireFirmRole('staff')` |
| 15 | `/app/clients/new` | `src/app/(app)/app/clients/new/page.tsx` | `requireFirmRole('staff')` |
| 16 | `/app/clients/[id]` | `src/app/(app)/app/clients/[id]/page.tsx` | `requireFirmRole('staff')` |
| 17 | `/app/clients/[id]/edit` | `src/app/(app)/app/clients/[id]/edit/page.tsx` | `requireFirmRole('staff')` |
| 18 | `/app/clients/[id]/bills` | `src/app/(app)/app/clients/[id]/bills/page.tsx` | `requireFirmRole('staff')` |
| 19 | `/app/clients/[id]/bills/[docId]` | `src/app/(app)/app/clients/[id]/bills/[docId]/page.tsx` | `requireFirmRole('staff')` |
| 20 | `/app/clients/[id]/gstr2b` | `src/app/(app)/app/clients/[id]/gstr2b/page.tsx` | `requireFirmRole('staff')` |
| 21 | `/app/clients/[id]/reconciliation` | `src/app/(app)/app/clients/[id]/reconciliation/page.tsx` | `requireFirmRole('staff')` |
| 22 | `/app/admin/rules` | `src/app/(app)/app/admin/rules/page.tsx` | `requirePlatformAdmin()` |
| 23 | `/portal` | `src/app/(portal)/portal/page.tsx` | `requireClientAccess()` (layout + page) |
| 24 | `/portal/bills` | `src/app/(portal)/portal/bills/page.tsx` | `requireClientAccess(clientId)` |
| 25 | `/api/extraction/run` | `src/app/api/extraction/run/route.ts` | `POST` only; `CRON_SECRET` if configured/prod |

*(Supporting boundary files under `src/app/`: root `layout.tsx`, `error.tsx`, `not-found.tsx`; `(app)/app/layout.tsx`, `loading.tsx`, `error.tsx`; `(app)/app/clients/loading.tsx`, `error.tsx`; `(app)/app/clients/new/loading.tsx`; `(app)/app/clients/[id]/loading.tsx`, `not-found.tsx`; `(app)/app/clients/[id]/bills/loading.tsx`, `error.tsx`; `(auth)/invite/[token]/loading.tsx`, `error.tsx`; `(portal)/portal/layout.tsx`, `loading.tsx`, `error.tsx`; `(portal)/portal/bills/loading.tsx`, `error.tsx`.)*

### 2.2 Planned Routes Referenced in `docs/PROMPT_PLAN.md` / `.env.example` / Audit Scope That Are Missing

| Planned Route | Source Reference | Status in `src/app/` |
|---|---|---|
| `/app/clients/[id]/bills/new` | `PROMPT_PLAN.md` (Prompt 2) | **Missing** — captured by dynamic `[docId]` route (`docId = "new"`)! |
| `/app/clients/[id]/intake` | Audit scope | **Missing** (404) |
| `/app/clients/[id]/import` | `PROMPT_PLAN.md` (Prompt 3) | **Missing** (404 — implemented at `/app/clients/[id]/gstr2b` instead) |
| `/app/clients/[id]/cases` | `PROMPT_PLAN.md` (Prompt 5) | **Missing** (404) |
| `/app/clients/[id]/cases/[caseId]` | `PROMPT_PLAN.md` (Prompt 5) | **Missing** (404) |
| `/app/clients/[id]/exports` | `PROMPT_PLAN.md` (Prompt 6) | **Missing** (404) |
| `/app/clients/[id]/returns` | Audit scope | **Missing** (404) |
| `/app/benchmark` | Audit scope | **Missing** (404) |
| `/app/calendar` | Audit scope | **Missing** (404) |
| `/api/cron/extract` | `.env.example` line 48 | **Missing** (404 — implemented at `/api/extraction/run`) |

---

## 3. Measured Live Route Results

> **Timing note:** Each route was hit twice (`Cold` = first request triggering Turbopack on-demand compilation; `Warm` = second request measuring steady-state runtime). Requests > `3000 ms` are flagged with **`>3s`**. Redirects were measured with `redirect: 'manual'`.

### 3.1 Real Mode (`NEXT_PUBLIC_DEMO_MODE=false`, `NODE_ENV=development`)

| Route | Method | HTTP Status & Redirect | Renders / Body Outcome | Cold / Warm (ms) | Console / Server Errors |
|---|---|---|---|---|---|
| `/` | GET | `200` | Valid HTML (`GST paperwork, sorted before the deadline.`), no error digest/overlay | 1178 / 100 | None |
| `/login` | GET | `200` | Valid HTML (`Log in to GST Saathi`), no error | 310 / 84 | None |
| `/signup` | GET | `200` | Valid HTML (`Create your accounting firm account`), no error | 170 / 58 | None |
| `/forgot-password` | GET | `200` | Valid HTML (`Reset your password`), no error | 149 / 63 | None |
| `/reset-password` | GET | `200` | Valid HTML (`Choose a new password`), no error | 131 / 50 | None |
| `/no-access` | GET | `307 -> /login` | Expected auth redirect via `proxy.ts` | 9 / 8 | None |
| `/privacy` | GET | `200` | Valid HTML (`Privacy Policy`), no error | 94 / 68 | None |
| `/terms` | GET | `200` | Valid HTML (`Terms of Service`), no error | 89 / 54 | None |
| `/invite/test-token` | GET | `200` | Valid HTML (`Invitation not found or expired` fallback when Supabase offline/invalid token) | 1053 / 127 | None |
| `/robots.txt` | GET | `200` | `text/plain` (`User-Agent: * Allow: /`) | 50 / 33 | None |
| `/sitemap.xml` | GET | `200` | `application/xml` (lists `/`, `/privacy`, `/terms`) | 96 / 35 | None |
| `/icon` | GET | `200` | `image/png` generated icon | 393 / 34 | None |
| `/app` | GET | `307 -> /login?next=%2Fapp` | Expected auth redirect via `proxy.ts` | 15 / 10 | None |
| `/app/clients` | GET | `307 -> /login?next=%2Fapp%2Fclients` | Expected auth redirect via `proxy.ts` | 8 / 9 | None |
| `/app/clients/new` | GET | `307 -> /login?next=%2Fapp%2Fclients%2Fnew` | Expected auth redirect via `proxy.ts` | 9 / 10 | None |
| `/app/admin/rules` | GET | `307 -> /login?next=%2Fapp%2Fadmin%2Frules` | Expected auth redirect via `proxy.ts` | 11 / 9 | None |
| `/app/clients/00000000-0000-0000-0000-000000000001` | GET | `307 -> /login?next=%2Fapp%2Fclients%2F00000000-0000-0000-0000-000000000001` | Expected auth redirect via `proxy.ts` | 12 / 10 | None |
| `/app/clients/00000000-0000-0000-0000-000000000001/edit` | GET | `307 -> /login?next=...%2Fedit` | Expected auth redirect via `proxy.ts` | 10 / 10 | None |
| `/app/clients/00000000-0000-0000-0000-000000000001/bills` | GET | `307 -> /login?next=...%2Fbills` | Expected auth redirect via `proxy.ts` | 10 / 9 | None |
| `/app/clients/00000000-0000-0000-0000-000000000001/bills/00000000-0000-0000-0000-000000000002` | GET | `307 -> /login?next=...%2Fbills%2F00000000-0000-0000-0000-000000000002` | Expected auth redirect via `proxy.ts` | 11 / 9 | None |
| `/app/clients/00000000-0000-0000-0000-000000000001/gstr2b` | GET | `307 -> /login?next=...%2Fgstr2b` | Expected auth redirect via `proxy.ts` | 11 / 9 | None |
| `/app/clients/00000000-0000-0000-0000-000000000001/reconciliation` | GET | `307 -> /login?next=...%2Freconciliation` | Expected auth redirect via `proxy.ts` | 8 / 10 | None |
| `/app/clients/c1000000-0000-4000-a000-000000000001` (+ `/edit`, `/bills`, `/bills/4444...`, `/gstr2b`, `/reconciliation`) | GET | `307 -> /login?next=...` | Expected auth redirect via `proxy.ts` | 9–14 / 9–12 | None |
| `/app/clients/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa` (+ `/bills`) | GET | `307 -> /login?next=...` | Expected auth redirect via `proxy.ts` | 11 / 6–9 | None |
| `/portal` | GET | `307 -> /login?next=%2Fportal` | Expected auth redirect via `proxy.ts` | 9 / 9 | None |
| `/portal/bills` | GET | `307 -> /login?next=%2Fportal%2Fbills` | Expected auth redirect via `proxy.ts` | 9 / 19 | None |
| `/api/extraction/run` | GET | `405` | Empty 405 Method Not Allowed (expected, POST-only route) | 527 / 24 | None |
| `/api/extraction/run` | POST | `200` | JSON `{"processed":0,"succeeded":0,"failed":0,"results":[]}` (**unauthenticated** because `CRON_SECRET` is unset in `.env.local` and `NODE_ENV !== 'production'`) | 33 / 27 | `[stderr] [claim] Failed to execute claim_next_document RPC: TypeError: fetch failed` & `[worker] Failed to claim next document: Worker queue claim failed: TypeError: fetch failed` |
| Planned `/app/*` routes (`bills/new`, `intake`, `import`, `cases`, `cases/[caseId]`, `exports`, `returns`, `benchmark`, `calendar`) | GET | `307 -> /login?next=...` | `proxy.ts` intercepts all `/app/*` before 404 resolution | 6–8 / 6–10 | None |
| `/api/cron/extract` | GET | `404` | Custom 404 HTML (`Page not found`) | 119 / 74 | None |

---

### 3.2 Demo Mode (`NEXT_PUBLIC_DEMO_MODE=true`, `NODE_ENV=development`)

| Route | Method | HTTP Status & Redirect | Renders / Body Outcome | Cold / Warm (ms) | Console / Server Errors |
|---|---|---|---|---|---|
| `/` | GET | `200` | Valid HTML (`GST paperwork, sorted before the deadline.`) | 1021 / 97 | None |
| `/login` | GET | `200` | Valid HTML (`Log in to GST Saathi`) | 333 / 94 | None |
| `/signup` | GET | `200` | Valid HTML (`Create your accounting firm account`) | 159 / 91 | None |
| `/forgot-password` | GET | `200` | Valid HTML (`Reset your password`) | 175 / 85 | None |
| `/reset-password` | GET | `200` | Valid HTML (`Choose a new password`) | 184 / 78 | None |
| `/no-access` | GET | `307 -> /login` | Redirects even in Demo Mode (`proxy.ts` only injects `DEV_MOCK_SESSION` for `/app*` and `/portal*`) | 13 / 9 | None |
| `/privacy` | GET | `200` | Valid HTML (`Privacy Policy`) | 124 / 70 | None |
| `/terms` | GET | `200` | Valid HTML (`Terms of Service`) | 164 / 72 | None |
| `/invite/test-token` | GET | `200` | Valid HTML (`Invitation not found or expired`) | 1202 / 75 | None |
| `/robots.txt` | GET | `200` | `text/plain` | 38 / 21 | None |
| `/sitemap.xml` | GET | `200` | `application/xml` | 66 / 32 | None |
| `/icon` | GET | `200` | `image/png` | 386 / 51 | None |
| `/app` | GET | `200` | Renders Accountant Workspace (`Sharma & Associates CA Firm [Demo]`, `ca.demo@gstsaathi.in`, `12` active clients) | 239 / 97 | None |
| `/app/clients` | GET | `200` | Renders Clients list (`Clients`, 12 demo clients from `dev-mock.ts`) | 312 / 166 | None |
| `/app/clients/new` | GET | `200` | Renders `Add a client business` form | 215 / 107 | None |
| `/app/admin/rules` | GET | **`200`** (streamed **`NEXT_REDIRECT;replace;/app`**) | **Unexpected 200 + slow timeout + client-side redirect:** Layout shell renders (`Sharma & Associates CA Firm [Demo]`), then `requirePlatformAdmin()` hits offline Supabase without `withDemoTimeout` and emits `NEXT_REDIRECT;replace;/app` inside the streamed HTML | **7645 (`>3s`) / 7198 (`>3s`)** | `[stderr] Error: Route "/app/admin/rules": Next.js encountered uncached data during prerendering or a navigation.` (`blocking-prerender-dynamic`) |
| `/app/clients/00000000-0000-0000-0000-000000000001` | GET | `200` (streamed **`NEXT_NOT_FOUND`**) | Renders layout shell + Not Found boundary (`0000...0001` is not in `BASE_RAW_DEV_CLIENTS`) | 980 / 102 | None (note: HTTP status is `200` instead of `404` because `AccountantAppLayout` awaits `connection()` and streams before page `notFound()`) |
| `/app/clients/00000000-0000-0000-0000-000000000001/edit` | GET | `200` (streamed **`NEXT_NOT_FOUND`**) | Layout shell + Not Found boundary | 898 / 96 | None |
| `/app/clients/00000000-0000-0000-0000-000000000001/bills` | GET | `200` (streamed **`NEXT_NOT_FOUND`**) | Layout shell + Not Found boundary | 1203 / 196 | None |
| `/app/clients/00000000-0000-0000-0000-000000000001/bills/00000000-0000-0000-0000-000000000002` | GET | `200` (streamed **`NEXT_NOT_FOUND`**) | Layout shell + Not Found boundary | 1906 / 173 | None |
| `/app/clients/00000000-0000-0000-0000-000000000001/gstr2b` | GET | `200` (streamed **`NEXT_NOT_FOUND`**) | Layout shell + Not Found boundary | 1680 / 154 | `[stderr] Error: Route "/app/clients/[id]/gstr2b": Next.js encountered uncached data during prerendering or a navigation.` |
| `/app/clients/00000000-0000-0000-0000-000000000001/reconciliation` | GET | `200` (streamed **`NEXT_NOT_FOUND`**) | Layout shell + Not Found boundary | 1436 / 185 | `[stderr] Error: Route "/app/clients/[id]/reconciliation": Next.js encountered uncached data during prerendering or a navigation.` |
| `/app/clients/c1000000-0000-4000-a000-000000000001` | GET | `200` | Renders client detail (`Sharma General Stores`, GSTIN `27FAKES1234A1ZJ`) | 301 / 180 | None |
| `/app/clients/c1000000-0000-4000-a000-000000000001/edit` | GET | `200` | Renders `Edit client` form for `Sharma General Stores` | 211 / 186 | None |
| `/app/clients/c1000000-0000-4000-a000-000000000001/bills` | GET | `200` | Renders `Sharma General Stores` Purchase Bills & Exceptions workspace (empty bills state in demo mode) | 427 / 325 | None |
| `/app/clients/c1000000-0000-4000-a000-000000000001/bills/44444444-4444-4444-8444-444444444441` | GET | **`200` (streamed `NEXT_NOT_FOUND`)** | **BROKEN IN DEMO MODE:** Renders Not Found boundary instead of `Review Purchase Bill`! (`getDemoMockBillDetail` sets `firmId: '00000000-0000-0000-0000-000000000001'`, failing tenant check against `DEV_MOCK_SESSION.firm.id` = `'11111111-1111-4111-8111-111111111111'`) | 247 / 255 | None (silent `notFound()`) |
| `/app/clients/c1000000-0000-4000-a000-000000000001/gstr2b` | GET | `200` | Renders `Sharma General Stores` GSTR-2B & IMS Ledger after ~7.3s Supabase connect timeout | **7299 (`>3s`) / 7388 (`>3s`)** | `[stderr] Error: Route "/app/clients/[id]/gstr2b": Next.js encountered uncached data during prerendering or a navigation.` |
| `/app/clients/c1000000-0000-4000-a000-000000000001/reconciliation` | GET | `200` | Renders `Sharma General Stores` Inward Reconciliation & IMS Suggestions after ~14.2s (two sequential Supabase timeouts) | **14341 (`>3s`) / 14249 (`>3s`)** | `[stderr] Error: Route "/app/clients/[id]/reconciliation": Next.js encountered uncached data during prerendering or a navigation.` |
| `/app/clients/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa` | GET | `200` (streamed **`NEXT_NOT_FOUND`**) | Not Found boundary (`seed.sql` uses `aaaa...` IDs, whereas `dev-mock.ts` uses `c1000000-...` IDs) | 123 / 104 | None |
| `/app/clients/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/bills` | GET | `200` (streamed **`NEXT_NOT_FOUND`**) | Not Found boundary (ID mismatch with `dev-mock.ts`) | 178 / 126 | None |
| `/portal` | GET | `200` | Renders `Shop Owner Portal` (`Sharma General Stores`, 12 demo businesses switcher, `ca.demo@gstsaathi.in`) | 296 / 137 | None |
| `/portal/bills` | GET | `200` | Renders `Bills for Sharma General Stores` + Upload panel + Empty bills state | 250 / 93 | None |
| `/api/extraction/run` | GET | `405` | Empty 405 Method Not Allowed | 681 / 56 | None |
| `/api/extraction/run` | POST | `200` | JSON `{"processed":0,"succeeded":0,"failed":0,"results":[]}` (unauthenticated when `CRON_SECRET` unset) | 37 / 30 | `[stderr] [claim] Failed to execute claim_next_document RPC: TypeError: fetch failed` & `[worker] Failed to claim next document: Worker queue claim failed: TypeError: fetch failed` |
| `/app/clients/c1000000-0000-4000-a000-000000000001/bills/new` | GET | `200` (streamed `NEXT_NOT_FOUND`) | **Route collision:** Matched by `[docId]` dynamic segment (`docId="new"`, title `Review Bill new – GST Saathi`), then hits `notFound()` via `firmId` bug | 192 / 165 | None |
| `/app/clients/c1000000-0000-4000-a000-000000000001/intake` | GET | `404` | Custom 404 HTML (`Page not found`) | 142 / 81 | None |
| `/app/clients/c1000000-0000-4000-a000-000000000001/import` | GET | `404` | Custom 404 HTML (`Page not found`) | 68 / 60 | None |
| `/app/clients/c1000000-0000-4000-a000-000000000001/cases` | GET | `404` | Custom 404 HTML (`Page not found`) | 71 / 67 | None |
| `/app/clients/c1000000-0000-4000-a000-000000000001/cases/00000000-0000-0000-0000-000000000001` | GET | `404` | Custom 404 HTML (`Page not found`) | 88 / 88 | None |
| `/app/clients/c1000000-0000-4000-a000-000000000001/exports` | GET | `404` | Custom 404 HTML (`Page not found`) | 73 / 64 | None |
| `/app/clients/c1000000-0000-4000-a000-000000000001/returns` | GET | `404` | Custom 404 HTML (`Page not found`) | 74 / 70 | None |
| `/app/benchmark` | GET | `404` | Custom 404 HTML (`Page not found`) | 73 / 79 | None |
| `/app/calendar` | GET | `404` | Custom 404 HTML (`Page not found`) | 95 / 88 | None |
| `/api/cron/extract` | GET | `404` | Custom 404 HTML (`Page not found`) | 86 / 92 | None |

---

## 4. Key Runtime Findings & Defects Observed Live

1. **Bill Review Workspace (`/app/clients/[id]/bills/[docId]`) is broken in Demo Mode (triggers `notFound()`):**
   - In [`src/app/(app)/app/clients/[id]/bills/[docId]/page.tsx`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(app)/app/clients/[id]/bills/[docId]/page.tsx#L71-L75), `getDemoMockBillDetail()` hardcodes `firmId: '00000000-0000-0000-0000-000000000001'`, whereas `DEV_MOCK_SESSION.firm.id` in [`src/lib/auth/dev-mock.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/auth/dev-mock.ts#L300) is `'11111111-1111-4111-8111-111111111111'`.
   - Line 261 (`billData.document.firmId !== session.firm.id`) fails for **every** `docId` in Demo Mode and invokes `notFound()`.
2. **Severe Latency (`> 3s`, up to `14.3s`) on 3 Authenticated Routes in Demo Mode (offline Supabase):**
   - `/app/admin/rules`: **7.6s cold / 7.2s warm** — `requirePlatformAdmin()` in [`src/lib/auth/roles.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/auth/roles.ts#L117-L132) makes an unguarded Supabase query without `withDemoTimeout`, stalling until network timeout before redirecting.
   - `/app/clients/[id]/gstr2b`: **7.3s cold / 7.4s warm** — `getGstr2bImports()` in [`src/lib/gstr2b/queries.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/gstr2b/queries.ts#L20-L35) has no demo-mode bypass or `withDemoTimeout`.
   - `/app/clients/[id]/reconciliation`: **14.3s cold / 14.2s warm** — runs both `getGstr2bImports()` (~7.1s) and `getLatestReconciliationRun()` (~7.1s) sequentially without `withDemoTimeout`.
3. **Next.js 16 `blocking-prerender-dynamic` Server Errors in Logs:**
   - `/app/admin/rules`, `/app/clients/[id]/gstr2b`, and `/app/clients/[id]/reconciliation` all emit `Error: Route "...": Next.js encountered uncached data during prerendering or a navigation` to `stderr` because they lack `export const instant = false` and do not wrap `requireFirmRole` / `requirePlatformAdmin` inside `<Suspense>`.
4. **Dynamic `[docId]` Route Swallows Planned `/bills/new`:**
   - `src/app/(app)/app/clients/[id]/bills/new/page.tsx` does not exist, so `GET /app/clients/<id>/bills/new` is matched by `[docId]` (`docId = "new"`), setting `<title>Review Bill new – GST Saathi</title>` before hitting `notFound()`.
5. **Streamed HTTP `200` on `notFound()` and `redirect()` under `(app)/app/layout.tsx`:**
   - Because `AccountantAppLayout` awaits `connection()` and begins streaming, child `notFound()` calls (e.g., invalid client IDs) and child `redirect()` calls (`/app/admin/rules`) return HTTP `200` with embedded `NEXT_NOT_FOUND` / `NEXT_REDIRECT` flight markers rather than HTTP `404` / `307` status codes.
6. **`seed.sql` Client IDs vs `dev-mock.ts` Client IDs:**
   - `supabase/seed.sql` defines `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa`, `bbbbbbbb-...`, `cccccccc-...`, whereas `src/lib/auth/dev-mock.ts` defines `c1000000-0000-4000-a000-000000000001`..`0012`. In Demo Mode without local Supabase, `seed.sql` IDs resolve to `notFound()`.
7. **`POST /api/extraction/run` Unauthenticated in Dev when `CRON_SECRET` is Unset:**
   - `.env.local` omits `CRON_SECRET`, and [`src/app/api/extraction/run/route.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/api/extraction/run/route.ts#L15-L37) only rejects missing `CRON_SECRET` in `production`, so unauthenticated `POST /api/extraction/run` executes `runExtractionBatch()` and returns `200` while logging Supabase `fetch failed` errors to `stderr`.
8. **9 Planned Routes + 1 Cron Route Are Unimplemented (`404` in Demo Mode, `307 -> /login` in Real Mode):**
   - `/app/clients/[id]/intake`, `/import`, `/cases`, `/cases/[caseId]`, `/exports`, `/returns`, `/app/benchmark`, `/app/calendar`, and `/api/cron/extract` are not implemented under `src/app/`.
