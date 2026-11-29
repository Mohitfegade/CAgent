# Pack B QA Report — Live Route Sweep & Runtime Honesty Audit

**Reviewer:** R2 (Read-Only Reviewer — Live Route Sweep & Runtime Honesty Audit)  
**Target Workspace:** `C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main`  
**Isolated Test Port:** `3198` (cleaned up after sweeps; no `.next/dev/lock` or lingering process)

---

## Executive Summary

| Audit Area | Outcome | Key Evidence |
|---|---|---|
| **Sweep 1: Demo Mode (`next dev`, `NODE_ENV=development`, `NEXT_PUBLIC_DEMO_MODE=true`)** | **PASS** | All 22 routes + `POST /api/extraction/run` responded cleanly with 0 `blocking-prerender` errors and 0 server exceptions. Warm latencies ranged from **22 ms to 834 ms** (all `< 2000 ms`). `Sharma General Stores`, `Review Purchase Bill`, `12` active clients, and `Dev UI/UX Preview` rendered on expected routes; `Rules Registry` stayed hidden and `/app/admin/rules` streamed `NEXT_REDIRECT -> /app`. |
| **Sweep 2: Real Mode (`next dev`, `NODE_ENV=development`, `NEXT_PUBLIC_DEMO_MODE=false`)** | **PASS** | All 13 protected `/app*` and `/portal*` routes immediately failed closed with HTTP `307` -> `/login?next=<encoded_path>` in **18–24 ms**. `/login` rendered without `Dev UI/UX Preview`. Public routes returned `200` cleanly. |
| **Sweep 3: Production Fail-Safe (`next start`, `NODE_ENV=production`, `NEXT_PUBLIC_DEMO_MODE=true`)** | **PASS** | `/app` returned `307 -> /login?next=%2Fapp` (19 ms cold / 9 ms warm) and `/portal` returned `307 -> /login?next=%2Fportal` (9 ms cold / 8 ms warm), proving `NODE_ENV=production` disables Demo Mode even when `NEXT_PUBLIC_DEMO_MODE=true` is forced. |
| **Demo/Mock Leakage & Runtime Honesty** | **PASS (with 1 minor observation)** | `KNOWN_MOCK_SUPPLIERS` is completely absent from runtime code (`supplier-queries.ts` never fabricates history). `ConfidenceMark` renders `"Not available"` on `null`/`undefined`/non-finite inputs, and `getClientCounts()` dynamically derives `{ total: 12, active: 12, archived: 0 }` from `RAW_DEV_CLIENTS` in demo mode or exact Supabase `head: true` counts in real mode. *Minor note:* `getBillDetail` coerces individual `extraction_fields` row `f.confidence ?? 0` at `src/lib/uploads/queries.ts:731` (while keeping `overallConfidence` `null` when no confidence rows exist). |

---

## 1. Static Architecture Inspection

- **`src/lib/env.ts`**: `checkIsDemoMode()` (lines 71–76) enforces `process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEMO_MODE === 'true'`. `env.isDemoMode` is a live getter calling `checkIsDemoMode()`.
- **`src/proxy.ts`**:
  - Checks for Supabase `sb-*-auth-token` cookies before calling `getSessionContext(supabase)`.
  - Injects `DEV_MOCK_SESSION` **only** when `!session && env.isDemoMode` and the pathname is `/app`, `/app/*`, `/portal`, or `/portal/*` (lines 68–79). Note that `/no-access` is intentionally excluded, so unauthenticated requests to `/no-access` redirect `307 -> /login` in both Demo and Real modes.
  - Delegates all route-protection redirects to `getAuthRedirect(request.nextUrl.pathname, session)` (`src/lib/auth/redirect.ts`).
- **`src/lib/auth/dev-mock.ts`**:
  - Exports `DEMO_TIMEOUT_MS = 1500` and `withDemoTimeout()` (lines 48–83), which calls `assertDemoMode()` first and rethrows Next.js control-flow errors (`NEXT_REDIRECT`, `NEXT_NOT_FOUND`, `NEXT_HTTP_ERROR_FALLBACK`) instead of swallowing them.
  - Wraps `DEV_MOCK_SESSION` and `RAW_DEV_CLIENTS` in `Proxy` traps that throw if accessed when `checkIsDemoMode()` is `false` (lines 324–336).
- **`src/lib/auth/roles.ts`**:
  - `checkIsPlatformAdmin()` (lines 151–175) returns `false` when `isDemo && !(await hasSupabaseAuthCookie())` — ensuring unauthenticated demo users never gain platform admin privileges or see the `Rules Registry` nav link.
  - `requirePlatformAdmin()` (lines 184–201) redirects unauthenticated demo users (without a real Supabase auth cookie) or non-admin DB users to `session.home || '/no-access'`.
- **`src/app/(app)/app/layout.tsx`**:
  - Calls `await connection()`, then `await requireFirmRole('staff')`, then `checkIsPlatformAdmin(session.user.id)` inside `try/catch` to conditionally render the `Rules Registry` link (`/app/admin/rules`).
- **Route & API Inventory (`src/app/**/page.tsx` + `src/app/api/**/route.ts`)**:
  - 22 page routes + 1 API route (`POST /api/extraction/run` in `src/app/api/extraction/run/route.ts`, protected by constant-time `timingSafeEqual` comparison against `CRON_SECRET` across all environments).

---

## 2. Live Route Sweep Results

### Sweep 1: Demo Mode (`next dev -p 3198`, `NODE_ENV=development`, `NEXT_PUBLIC_DEMO_MODE=true`)

- **Server Logs:** `0` `blocking-prerender` errors, `0` unhandled server exceptions.
- **Cold Latency > 2000 ms (first-compile in `next dev`):** 8 dynamic routes exceeded 2000 ms on cold compile (`/invite/...`: 3186 ms, `/app/clients/[id]`: 3071 ms, `.../edit`: 3077 ms, `.../bills`: 3276 ms, `.../bills/new`: 3976 ms, `.../bills/[docId]`: 3237 ms, `.../gstr2b`: 2883 ms, `.../reconciliation`: 3032 ms). **Every warm request was `< 850 ms`** (all well under 2000 ms).
- **`Rules Registry` Check:** Absent across every `/app*` HTML payload for unauthenticated demo user.

| Route | HTTP Status | Redirect / Streamed `NEXT_REDIRECT` | Cold (ms) | Warm (ms) | Verified Markers / Notes |
|---|---:|---|---:|---:|---|
| `/` | 200 | — | 440 | 241 | Public landing page renders cleanly |
| `/privacy` | 200 | — | 205 | 219 | Privacy policy renders cleanly |
| `/terms` | 200 | — | 369 | 221 | Terms of service renders cleanly |
| `/login` | 200 | — | 975 | 198 | `Dev UI/UX Preview` banner visible |
| `/signup` | 200 | — | 435 | 209 | Signup form renders cleanly |
| `/forgot-password` | 200 | — | 386 | 183 | Password reset request renders cleanly |
| `/reset-password` | 200 | — | 425 | 194 | Password reset form renders cleanly |
| `/no-access` | 307 | `Location: /login` | 35 | 22 | Unauthenticated proxy redirect (demo session only injected for `/app*` & `/portal*`) |
| `/invite/0000...0000` | 200 | — | 3186 | 313 | Graceful `"Could not open this invitation"` fallback when local DB is offline |
| `/app` | 200 | — | 687 | 304 | `12` active clients (`12 businesses under management`), no `Rules Registry` |
| `/app/clients` | 200 | — | 879 | 618 | `Sharma General Stores`, `12 clients`, no `Rules Registry` |
| `/app/clients/new` | 200 | — | 598 | 370 | Add client form renders cleanly, no `Rules Registry` |
| `/app/clients/c1000000-...-0001` | 200 | — | 3071 | 429 | `Sharma General Stores`, no `Rules Registry` |
| `/app/clients/c1000000-...-0001/edit` | 200 | — | 3077 | 544 | `Sharma General Stores`, no `Rules Registry` |
| `/app/clients/c1000000-...-0001/bills` | 200 | — | 3276 | 834 | `Sharma General Stores`, no `Rules Registry` |
| `/app/clients/c1000000-...-0001/bills/new` | 200 | `NEXT_REDIRECT: replace -> /app/clients/c1000000-0000-4000-a000-000000000001/bills (307)` | 3976 | 675 | Prevents `[docId]` from capturing `new`; streams redirect to bills workspace |
| `/app/clients/c1000000-...-0001/bills/4444...4441` | 200 | — | 3237 | 780 | `Sharma General Stores`, `Review Purchase Bill`, no `Rules Registry` |
| `/app/clients/c1000000-...-0001/gstr2b` | 200 | — | 2883 | 604 | `Sharma General Stores`, no `Rules Registry` |
| `/app/clients/c1000000-...-0001/reconciliation` | 200 | — | 3032 | 614 | `Sharma General Stores`, no `Rules Registry` |
| `/app/admin/rules` | 200 | `NEXT_REDIRECT: replace -> /app (307)` | 565 | 476 | `requirePlatformAdmin()` blocks unauthenticated demo user and redirects to `/app` |
| `/portal` | 200 | — | 736 | 474 | `Sharma General Stores` |
| `/portal/bills` | 200 | — | 797 | 449 | `Sharma General Stores` |
| `POST /api/extraction/run` (no secret) | 401 | — | 1809 | — | `{"error":"Unauthorized: Invalid or missing cron secret"}` |

---

### Sweep 2: Real Mode (`next dev -p 3198`, `NODE_ENV=development`, `NEXT_PUBLIC_DEMO_MODE=false`)

- **Server Logs:** `0` `blocking-prerender` errors, `0` unhandled server exceptions.
- **Cold Latency > 2000 ms:** Only `/invite/0000...0000` (2674 ms cold -> 244 ms warm) due to first-compile + offline local Supabase RPC fail-fast.
- **Fail-Closed Verification:** Every `/app*` and `/portal*` route redirected at the proxy layer (`307` -> `/login?next=...`) in **18–24 ms**. `/login` no longer renders `Dev UI/UX Preview` (body length dropped from `21564` to `20647` bytes).

| Route | HTTP Status | Redirect `Location` | Cold (ms) | Warm (ms) | Notes |
|---|---:|---|---:|---:|---|
| `/` | 200 | — | 543 | 208 | Clean public render |
| `/privacy` | 200 | — | 238 | 195 | Clean public render |
| `/terms` | 200 | — | 344 | 172 | Clean public render |
| `/login` | 200 | — | 854 | 161 | `Dev UI/UX Preview` **hidden** |
| `/signup` | 200 | — | 368 | 167 | Clean public render |
| `/forgot-password` | 200 | — | 366 | 142 | Clean public render |
| `/reset-password` | 200 | — | 406 | 165 | Clean public render |
| `/no-access` | 307 | `/login` | 22 | 19 | Fail-closed redirect |
| `/invite/0000...0000` | 200 | — | 2674 | 244 | Graceful offline Supabase handling |
| `/app` | 307 | `/login?next=%2Fapp` | 24 | 21 | Fail-closed redirect |
| `/app/clients` | 307 | `/login?next=%2Fapp%2Fclients` | 20 | 19 | Fail-closed redirect |
| `/app/clients/new` | 307 | `/login?next=%2Fapp%2Fclients%2Fnew` | 21 | 18 | Fail-closed redirect |
| `/app/clients/c1000000-...-0001` | 307 | `/login?next=%2Fapp%2Fclients%2Fc1000000-0000-4000-a000-000000000001` | 22 | 20 | Fail-closed redirect |
| `/app/clients/c1000000-...-0001/edit` | 307 | `/login?next=%2Fapp%2Fclients%2Fc1000000-0000-4000-a000-000000000001%2Fedit` | 19 | 18 | Fail-closed redirect |
| `/app/clients/c1000000-...-0001/bills` | 307 | `/login?next=%2Fapp%2Fclients%2Fc1000000-0000-4000-a000-000000000001%2Fbills` | 23 | 18 | Fail-closed redirect |
| `/app/clients/c1000000-...-0001/bills/new` | 307 | `/login?next=%2Fapp%2Fclients%2Fc1000000-0000-4000-a000-000000000001%2Fbills%2Fnew` | 18 | 22 | Fail-closed redirect |
| `/app/clients/c1000000-...-0001/bills/4444...4441` | 307 | `/login?next=%2Fapp%2Fclients%2Fc1000000-0000-4000-a000-000000000001%2Fbills%2F44444444-4444-4444-8444-444444444441` | 21 | 19 | Fail-closed redirect |
| `/app/clients/c1000000-...-0001/gstr2b` | 307 | `/login?next=%2Fapp%2Fclients%2Fc1000000-0000-4000-a000-000000000001%2Fgstr2b` | 20 | 21 | Fail-closed redirect |
| `/app/clients/c1000000-...-0001/reconciliation` | 307 | `/login?next=%2Fapp%2Fclients%2Fc1000000-0000-4000-a000-000000000001%2Freconciliation` | 21 | 18 | Fail-closed redirect |
| `/app/admin/rules` | 307 | `/login?next=%2Fapp%2Fadmin%2Frules` | 21 | 21 | Fail-closed redirect |
| `/portal` | 307 | `/login?next=%2Fportal` | 22 | 19 | Fail-closed redirect |
| `/portal/bills` | 307 | `/login?next=%2Fportal%2Fbills` | 20 | 23 | Fail-closed redirect |
| `POST /api/extraction/run` (no secret) | 401 | — | 1866 | — | `{"error":"Unauthorized: Invalid or missing cron secret"}` |

---

### Sweep 3: Production Mode Fail-Safe (`next start -p 3198`, `NODE_ENV=production`, `NEXT_PUBLIC_DEMO_MODE=true`)

- **Server Logs:** `0` `blocking-prerender` errors, `0` server errors.
- **Outcome:** Even with `NEXT_PUBLIC_DEMO_MODE=true` forced in the child process environment, `NODE_ENV=production` disables Demo Mode (`checkIsDemoMode()` returns `false`) and `/app` + `/portal` fail closed immediately.

| Route | HTTP Status | Redirect `Location` | Cold (ms) | Warm (ms) | Notes |
|---|---:|---|---:|---:|---|
| `/app` | 307 | `/login?next=%2Fapp` | 19 | 9 | Production fail-safe confirmed |
| `/portal` | 307 | `/login?next=%2Fportal` | 9 | 8 | Production fail-safe confirmed |
| `/login` | 200 | — | 60 | 13 | `Dev UI/UX Preview` **hidden** |
| `/` | 200 | — | 60 | 17 | Public page renders cleanly |
| `POST /api/extraction/run` (no secret) | 401 | — | 161 | — | `{"error":"Unauthorized: Invalid or missing cron secret"}` |

---

## 3. Code Hygiene & Runtime Honesty Audit

1. **`KNOWN_MOCK_SUPPLIERS` Elimination (`src/lib/review/supplier-queries.ts`)**:
   - Confirmed `KNOWN_MOCK_SUPPLIERS` does **not** exist in any production or app source file (only referenced in a negative regression test at `src/lib/review/__tests__/supplier-queries.test.ts:30`).
   - `getSupplierHistory()` queries `public.suppliers` and `public.invoices`, returns an empty honest summary (`billsCount: 0`, `totalSpend: 0`, `isKnownSupplier: false`) when no DB match or placeholder/demo DB is active, and sets `error: 'Could not load supplier history.'` on database errors rather than inventing vendor history.
2. **Confidence Honesty (`src/components/extraction/ConfidenceMark.tsx`, `src/lib/uploads/queries.ts`)**:
   - `ConfidenceMark` explicitly checks `if (confidence === null || confidence === undefined || !Number.isFinite(confidence))` (line 37) and renders `"Not available"` with a dashed border (`aria-label="Extraction confidence: Not available"`).
   - `getBillDetail()` (`src/lib/uploads/queries.ts:654-675`) initializes `overallConfidence` to `null` and leaves it `null` when no finite `extraction_fields.confidence` values exist.
   - *Minor non-blocking observation:* At `src/lib/uploads/queries.ts:731`, individual `fields` entries map `confidence: Number(f.confidence ?? 0)` (coercing a missing per-field confidence to `0` instead of `null`), while `overallConfidence` itself stays `null`. Additionally, `getDemoMockBillDetail()` in `src/app/(app)/app/clients/[id]/bills/[docId]/page.tsx:80-224` supplies synthetic demo confidence scores strictly when `demoMode === true` and no DB record is returned.
3. **`getClientCounts()` Honest Values (`src/lib/clients/queries.ts`)**:
   - In Demo Mode without an auth cookie (lines 396–398), `getClientCounts()` calls `getDevClientCounts()` (lines 44–54), which dynamically computes `{ total: 12, active: 12, archived: 0 }` from `RAW_DEV_CLIENTS` (`deleted_at` filtering) rather than returning hardcoded numbers.
   - In Real Mode (lines 400–432), `getClientCounts()` queries `public.clients` with `{ count: 'exact', head: true }` for active (`deleted_at IS NULL`) and archived (`deleted_at IS NOT NULL`) rows scoped to `resolvedFirmId`.
4. **Build/Test Verification Cross-Check**:
   - `src/lib/auth/__tests__/dev-mock.test.ts` already enforces `checkIsDemoMode()` returning `false` in `production` even when `NEXT_PUBLIC_DEMO_MODE=true`, returning `false` in `development` when `NEXT_PUBLIC_DEMO_MODE=false`, and throwing on any `DEV_MOCK_SESSION` / `RAW_DEV_CLIENTS` access outside Demo Mode.

---

## 4. Cleanup Verification

- All temporary sweep scripts and JSON outputs were deleted from scratch space.
- Port `3198` verified closed (`Get-NetTCPConnection -LocalPort 3198` empty) and `.next/dev/lock` confirmed absent (`False`).
- `.env.local` and all application source files remain untouched.
