# Lane G — Next.js 16 Route Health & Runtime Audit

**Audit Scope:** Full route inventory, Next.js 16 runtime verification (`HTTP` + headless Chromium), auth/redirect checks, and planned-vs-actual route comparison  
**Target Workspace:** `GST-Sathi-main`  
**Audit Date:** November 11, 2026  
**Framework & Config:** Next.js `16.4.3` (Turbopack), React `19.3.0`, `cacheComponents: true`, `partialPrefetching: true` (`next.config.ts`)  
**Verdict:** **PASS WITH FINDINGS** — Core public, auth, legal, accountant list/create/bills/edit, and owner portal routes serve cleanly with zero React 19 hydration errors, zero `Date.now()`/clock prerender errors, and zero Next.js dev overlay dialogs; however, **two High-severity demo/offline client bugs** (`OwnerAccess`/`requireClientAccess` silent redirect on demo clients `004–012`, and `7.5s–38s` offline Supabase stalls causing a `25s` Playwright `networkidle` timeout on client detail), **no bill detail route**, **missing planned `/dashboard*` and `/upload` routes**, and **HTTP `200` status on streamed dynamic `(app)` `notFound()` responses** were identified.

> **Important Change vs. Prior Report:** The earlier `docs/qa/audit-routes.md` (Nov 7, 2026) tested only `curl.exe` assuming demo mode was active by default (`isDemoMode: true`). Under current `.env.local` and `src/lib/env.ts`, `NEXT_PUBLIC_DEMO_MODE` is unset by default, so unauthenticated requests to `/app*` and `/portal*` redirect (`307`) to `/login`. Testing in real Chromium with `NEXT_PUBLIC_DEMO_MODE=true` also uncovered client-side Server Action issues invisible to `curl`.

---

## 1. Test Environments & Methodology

All tests ran against temporary Next.js dev servers (`NEXT_TELEMETRY_DISABLED=1`, all servers stopped and verified clean post-audit) with `.env.local` unmodified and local Supabase (`127.0.0.1:54321`) offline:

| Run | Port | Environment | Client / Method |
|---|---|---|---|
| **Run 1 (Default / Unauthenticated)** | `3099` | `.env.local` default (`NEXT_PUBLIC_DEMO_MODE` unset -> `isDemoMode === false`) | `fetch(..., { redirect: 'manual' })` across 23 routes + Playwright headless Chromium (`1280×800`, 25s `networkidle`) |
| **Run 2 (Demo Mode)** | `3098` | Process env `NEXT_PUBLIC_DEMO_MODE=true` (`.env.local` untouched -> `isDemoMode === true`) | `fetch(..., { redirect: 'manual' })` across 29 route/parameter checks + Playwright headless Chromium (`25s` sweep + `45s/35s` deep follow-up) |

Checks captured per route: raw HTTP status & `Location` headers, `NEXT_HTTP_ERROR_FALLBACK;404` streaming marker presence, Next.js dev server stdout/stderr logs & timing breakdowns, browser `console` errors/warnings, uncaught `pageerror`s, failed network requests, and Next.js `<nextjs-portal>` shadow DOM overlays (`[data-nextjs-dialog]`, `[data-issues]`).

---

## 2. Complete `src/app/` Route Inventory & Comparison with Planned Routes

### 2.1 Implemented Routes (46 files total in `src/app/`)

- **17 App Router Page Routes (`page.tsx`):**
  - **Public / Legal (3):**
    - `/` — `src/app/page.tsx` (Marketing landing page)
    - `/terms` — `src/app/terms/page.tsx` (Terms of Service)
    - `/privacy` — `src/app/privacy/page.tsx` (Privacy Policy)
  - **Auth / Onboarding / Access (6):**
    - `/login` — `src/app/(auth)/login/page.tsx`
    - `/signup` — `src/app/(auth)/signup/page.tsx`
    - `/forgot-password` — `src/app/(auth)/forgot-password/page.tsx`
    - `/reset-password` — `src/app/(auth)/reset-password/page.tsx`
    - `/invite/[token]` — `src/app/(auth)/invite/[token]/page.tsx`
    - `/no-access` — `src/app/no-access/page.tsx`
  - **Accountant Workspace (6):**
    - `/app` — `src/app/(app)/app/page.tsx` (`layout.tsx`: `AccountantAppLayout`)
    - `/app/clients` — `src/app/(app)/app/clients/page.tsx`
    - `/app/clients/new` — `src/app/(app)/app/clients/new/page.tsx`
    - `/app/clients/[id]` — `src/app/(app)/app/clients/[id]/page.tsx` (`not-found.tsx` override)
    - `/app/clients/[id]/edit` — `src/app/(app)/app/clients/[id]/edit/page.tsx`
    - `/app/clients/[id]/bills` — `src/app/(app)/app/clients/[id]/bills/page.tsx`
  - **Shop Owner Portal (2):**
    - `/portal` — `src/app/(portal)/portal/page.tsx` (`layout.tsx`: `PortalLayout`, supports `?client=`)
    - `/portal/bills` — `src/app/(portal)/portal/bills/page.tsx` (supports `?client=&month=&page=`)
- **Metadata & Asset Routes (4):**
  - `/robots.txt` (`src/app/robots.ts`)
  - `/sitemap.xml` (`src/app/sitemap.ts`)
  - `/icon` (`src/app/icon.tsx`)
  - `/favicon.ico` (`src/app/favicon.ico`)
- **Boundary & Support Files:** Root `layout.tsx`, `globals.css`, `error.tsx`, `not-found.tsx`; segment `loading.tsx` / `error.tsx` boundaries across `(app)`, `(app)/clients`, `(app)/clients/new`, `(app)/clients/[id]`, `(app)/clients/[id]/bills`, `(auth)/invite/[token]`, `(portal)`, `(portal)/bills`; Server Action modules `login/actions.ts`, `signup/actions.ts`, `forgot-password/actions.ts`, `reset-password/actions.ts`, `invite/[token]/actions.ts`.
- **API Route Handlers (`route.ts`):** **0** (`src/app/api/**` does not exist).

### 2.2 Planned Routes (`docs/PROMPT_PLAN.md`) & Bill Detail Route Audit

| Planned / Expected Path | Status in Codebase | Verified Runtime Behavior | Notes / Alternative Implemented Route |
|---|---|---|---|
| **Bill detail route** (`/app/clients/[id]/bills/[billId]`, `/app/bills/[id]`, `/portal/bills/[id]`, `/dashboard/review/[documentId]`) | **Missing (none exists)** | `/app/clients/c1000000-0000-4000-a000-000000000001/bills/1` returns `307 -> /login?next=...` (unauth) / **`404`** `"Page not found"` (demo mode) | Bill preview opens a 5-min signed storage URL (`createPreviewUrl`) in a new tab from `/app/clients/[id]/bills` (`DocumentList.tsx`) or `/portal/bills` |
| `/dashboard` | **Missing** | **`404`** `"Page not found"` | Replaced by `/app` |
| `/upload` | **Missing** | **`404`** `"Page not found"` | Replaced by `/app/clients/[id]/bills` (accountant) and `/portal/bills` (owner) |
| `/dashboard/reconciliation` | **Missing** | Not implemented (`404`) | Rendered as `"GSTR-2B"` tab placeholder (`<ComingNext>`) inside `DetailTabs.tsx` |
| `/dashboard/signoff` | **Missing** | Not implemented (`404`) | Rendered as `"Returns"` tab placeholder (`<ComingNext>`) inside `DetailTabs.tsx` |
| `/api/clients/[id]/documents` | **Missing** (`0` `route.ts` files) | Referenced as uninvoked fallback URL in `src/lib/uploads/client/useDocumentStatus.ts:203` | `DocumentList.tsx:168` overrides via `refreshAction: () => router.refresh()` |

---

## 3. Run 1 — Default `.env.local` (Unauthenticated, Demo Mode Disabled, Port `3099`)

Server startup: `Next.js 16.4.3 (Turbopack)`, `Environments: .env.local`, `Cache Components enabled`, `Partial Prefetching enabled`, `Ready in 3.1s`.

| Route | Raw HTTP (`manual`) | `Location` Header | Payload Size | Chromium Final URL / Status | Rendered `<h1>` | Console / Page Errors |
|---|---|---|---:|---|---|---|
| `/` | `200` | — | `52,756 B` | `.../ ` (`200`) | `GST paperwork, sorted before the deadline.` | `0` errors / `0` warnings |
| `/login` | `200` | — | `20,539 B` | `.../login` (`200`) | `Log in to GST Saathi` (no dev demo card) | `0` errors / `0` warnings |
| `/signup` | `200` | — | `20,343 B` | `.../signup` (`200`) | `Create your accounting firm account` | `0` errors / `0` warnings |
| `/forgot-password` | `200` | — | `17,285 B` | `.../forgot-password` (`200`) | `Reset your password` | `0` errors / `0` warnings |
| `/reset-password` | `200` | — | `18,400 B` | `.../reset-password` (`200`) | `Choose a new password` | `0` errors / `0` warnings |
| `/terms` | `200` | — | `29,760 B` | `.../terms` (`200`) | `Terms of Service` | `0` errors / `0` warnings |
| `/privacy` | `200` | — | `31,152 B` | `.../privacy` (`200`) | `Privacy Policy` | `0` errors / `0` warnings |
| `/invite/bad` | `200` | — | `21,809 B` | `.../invite/bad` (`200`) | `Invitation not found or expired` | `0` errors / `0` warnings |
| `/invite/00000000-0000-4000-8000-000000000001` | `200` | — | `21,875 B` | `.../invite/0000...0001` (`200`) | `Invitation not found or expired` | `0` errors / `0` warnings |
| `/no-access` | **`307`** | `/login` | `6 B` | `.../login` (`200`) | `Log in to GST Saathi` | `0` errors / `0` warnings |
| `/app` | **`307`** | `/login?next=%2Fapp` | `18 B` | `.../login?next=%2Fapp` (`200`) | `Log in to GST Saathi` | `0` errors / `0` warnings |
| `/app/clients` | **`307`** | `/login?next=%2Fapp%2Fclients` | `28 B` | `.../login?next=%2Fapp%2Fclients` (`200`) | `Log in to GST Saathi` | `0` errors / `0` warnings |
| `/app/clients/new` | **`307`** | `/login?next=%2Fapp%2Fclients%2Fnew` | `34 B` | `.../login?next=%2Fapp%2Fclients%2Fnew` (`200`) | `Log in to GST Saathi` | `0` errors / `0` warnings |
| `/app/clients/1` | **`307`** | `/login?next=%2Fapp%2Fclients%2F1` | `32 B` | `.../login?next=%2Fapp%2Fclients%2F1` (`200`) | `Log in to GST Saathi` | `0` errors / `0` warnings |
| `/app/clients/c1000000-0000-4000-a000-000000000001` | **`307`** | `/login?next=%2Fapp%2Fclients%2Fc100...0001` | `67 B` | `.../login?next=...` (`200`) | `Log in to GST Saathi` | `0` errors / `0` warnings |
| `/app/clients/c1000000-0000-4000-a000-000000000001/edit` | **`307`** | `/login?next=%2Fapp%2Fclients%2Fc100...0001%2Fedit` | `74 B` | `.../login?next=...` (`200`) | `Log in to GST Saathi` | `0` errors / `0` warnings |
| `/app/clients/c1000000-0000-4000-a000-000000000001/bills` | **`307`** | `/login?next=%2Fapp%2Fclients%2Fc100...0001%2Fbills` | `75 B` | `.../login?next=...` (`200`) | `Log in to GST Saathi` | `0` errors / `0` warnings |
| `/app/clients/1/bills` | **`307`** | `/login?next=%2Fapp%2Fclients%2F1%2Fbills` | `40 B` | `.../login?next=...` (`200`) | `Log in to GST Saathi` | `0` errors / `0` warnings |
| `/app/clients/c1000000-0000-4000-a000-000000000001/bills/1` | **`307`** | `/login?next=%2Fapp%2Fclients%2Fc100...0001%2Fbills%2F1` | `79 B` | `.../login?next=...` (`200`) | `Log in to GST Saathi` | `0` errors / `0` warnings |
| `/portal` | **`307`** | `/login?next=%2Fportal` | `21 B` | `.../login?next=%2Fportal` (`200`) | `Log in to GST Saathi` | `0` errors / `0` warnings |
| `/portal/bills` | **`307`** | `/login?next=%2Fportal%2Fbills` | `29 B` | `.../login?next=%2Fportal%2Fbills` (`200`) | `Log in to GST Saathi` | `0` errors / `0` warnings |
| `/dashboard` | **`404`** | — | `14,675 B` | `.../dashboard` (`404`) | `Page not found` | `1` expected 404 resource error; `0` `pageerror`s |
| `/upload` | **`404`** | — | `14,672 B` | `.../upload` (`404`) | `Page not found` | `1` expected 404 resource error; `0` `pageerror`s |

**Auth/Redirect Assessment (Run 1):**
- `src/proxy.ts` + `getAuthRedirect` (`src/lib/auth/redirect.ts`) cleanly enforce fail-closed auth redirects for all `/app*`, `/portal*`, and `/no-access` paths, preserving URL-encoded `next=` parameters on `/app*` and `/portal*`.
- Notice that `proxy.ts` gates `/app*` before Next.js route matching runs, so non-existent nested paths under `/app/` (such as `/app/clients/.../bills/1`) redirect unauthenticated visitors to `/login?next=...` rather than leaking route existence via `404`.
- `/invite/[token]` remains accessible unauthenticated: invalid tokens short-circuit via `isValidInviteToken`, and valid-format tokens fail gracefully when the `peek_client_invite` RPC errors offline (`Invitation not found or expired`).

---

## 4. Run 2 — Demo Mode (`NEXT_PUBLIC_DEMO_MODE=true`, Port `3098`)

Server startup: `Next.js 16.4.3 (Turbopack)`, `Environments: .env.local`, `Cache Components enabled`, `Partial Prefetching enabled`, `Ready in 1793ms`.

### 4.1 Route Verification Matrix (HTTP + Dev Server Timings + Playwright Chromium)

| Route | Raw HTTP | Cold / Warm Server Log | Browser Final URL & Outcome | Rendered `<h1>` | Browser / Server Findings |
|---|---|---:|---|---|---|
| `/` | `200` | `4.0s` / `227ms` | `.../` (`200`) — Pass | `GST paperwork, sorted before the deadline.` | Clean (`0` errors) |
| `/login` | `200` | `1.65s` / `307ms` | `.../login` (`200`) — Pass | `Log in to GST Saathi` | Renders `"DEV UI/UX PREVIEW"` links to `/app` & `/portal`; `proxy.ts:106` intentionally leaves `/login` reachable in demo mode |
| `/signup` | `200` | `2.0s` / `170ms` | `.../signup` (`200`) — Pass | `Create your accounting firm account` | Clean (`0` errors) |
| `/forgot-password` | `200` | `488ms` | HTTP verified (`17,285 B`) | `Reset your password` | Clean |
| `/reset-password` | `200` | `462ms` | HTTP verified (`18,400 B`) | `Choose a new password` | Clean |
| `/invite/0000...0001` | `200` | `2.0s` | HTTP verified (`21,875 B`) | `Invitation not found or expired` | Clean graceful RPC fallback |
| `/terms`, `/privacy` | `200` | `358ms`, `308ms` | `.../terms`, `.../privacy` (`200`) — Pass | `Terms of Service`, `Privacy Policy` | Clean (`0` errors) |
| `/no-access` | `307` | — | `.../login` (`200`, `237ms`) — Pass | `Log in to GST Saathi` | `proxy.ts:106` only mocks `/app*` and `/portal*`, so `/no-access` has `session=null` and redirects to `/login` |
| `/robots.txt` | `200` | `985ms` | HTTP `text/plain` (`24 B`) — Pass | — | `User-Agent: *\nAllow: /` |
| `/sitemap.xml` | `200` | `550ms` | HTTP `application/xml` (`200 B`) — Warn | — | `<loc>http://localhost:3000</loc>` (bound to `NEXT_PUBLIC_SITE_URL`, not port `3098`) |
| `/app` | `200` | `2.6s` / `316ms` | `.../app` (`200`) — Pass | `Accountant Workspace` | Displays `12` active clients (`Sharma & Associates CA Firm [Demo]`) |
| `/app/clients` | `200` | `2.1s` / `573ms` | `.../app/clients` (`200`) — Pass | `Clients` | Renders all `12` `RAW_DEV_CLIENTS` (`193,203 B`); `0` errors |
| `/app/clients/new` | `200` | `735ms` / `392ms` | `.../app/clients/new` (`200`) — Pass | `Add a client business` | Clean (`0` errors) |
| `/app/clients/c100...0001` | `200` | `10.9s` / `7.5s–7.6s` | `25s` timeout in Pass 1; settled at `38.0s` (`tDom=7.7s`) in Pass 2 — **Degraded** | `Sharma General Stores` | **Bug 2:** SSR queries offline Supabase (`7.5s`), then `<OwnerAccess>` runs two `14.1s` `getClientOwnerAccessData` `POST`s |
| `/app/clients/c100...0004` | `200` | `7.7s` / `7.5s–7.6s` | **`.../app` (Silently redirected!)** (`tDom=7.5s`, `tSettled=23.9s`) — **FAIL** | Initial: `Mehta Textile Wholesale` -> Final: **`Accountant Workspace`** | **Bug 1 + Bug 2:** `<OwnerAccess>` calls `getClientOwnerAccessData("...0004")` -> `requireClientAccess` misses `DEV_MOCK_SESSION.clients` -> `7.06s` Supabase hang -> `redirect('/app')` + smooth-scroll warning |
| `/app/clients/c100...0001/edit` | `200` | `11.2s` / `7.5s` | `.../edit` (`200`) — Slow | `Edit client` | Clean render, but hits offline Supabase before `getDevRawClientById` fallback (`7.5s`) |
| `/app/clients/c100...0004/edit` | `200` | `7.6s` | HTTP verified (`71,014 B`) — Slow | `Edit client` | Same `7.6s` offline Supabase delay; no `<OwnerAccess>` so no redirect |
| `/app/clients/c100...0001/bills` | `200` | `9.8s` / `7.8s` | `.../bills` (`200`) — Slow / Partial | `Sharma General Stores` | Clean Chromium render (`0` errors), but `bills/page.tsx:52-58` queries offline Supabase (`7.8s`) without fallback so `clientRecord` is `null` |
| `/app/clients/c100...0004/bills` | `200` | `7.7s` | HTTP verified (`99,590 B`) — Slow | `Mehta Textile Wholesale` | Same `7.7s` Supabase delay and `clientRecord=null` (`initialTab="bills"`, so `<OwnerAccess>` does not mount unless tab switched to Overview) |
| `/app/clients/1` | `200`* | `3.6s` / `352ms` | `.../app/clients/1` (`200`*) — Warn | Raw HTML: `null`; Chromium: `Client not found` | Streamed `NEXT_HTTP_ERROR_FALLBACK;404` inside `200` response; accessible `ClientNotFound` renders cleanly |
| `/app/clients/1/bills` | `200`* | `480ms` / `434ms` | `.../app/clients/1/bills` (`200`*) — Warn | Raw HTML: `null`; Chromium: `Client not found` | Streamed `NEXT_HTTP_ERROR_FALLBACK;404` inside `200` response; `0` console errors |
| `/app/clients/1/edit` | `200`* | `7.5s` | HTTP verified (`79,798 B`) — Slow/Warn | Raw HTML: `null` (`hasNextNotFound: true`) | Waits `7.5s` on offline Supabase before hitting `notFound()` (`NEXT_HTTP_ERROR_FALLBACK;404`) |
| `/app/clients/c100...0001/bills/1` | **`404`** | `443ms` / `294ms` | `.../bills/1` (`404`) | `Page not found` | No bill detail route exists; root `not-found.tsx` (`1` expected 404 resource log) |
| `/portal` | `200` | `672ms` / `435ms` | `.../portal` (`200`) — Pass | `Shop Owner Portal` | Fast (`0` errors); lists 3 clients from `DEV_MOCK_SESSION.clients` |
| `/portal?client=c100...0004` | `200` | `87ms` | `.../portal?client=...0004` (`200`) — Warn | `Shop Owner Portal` | Silently ignores `...0004` and renders `session.clients[0]` (`Sharma General Stores`) |
| `/portal/bills` | `200` | `875ms` / `368ms` | `.../portal/bills` (`200`) — Pass | `Bills for Sharma General Stores` | Clean (`0` errors) |
| `/portal/bills?client=c100...0002` | `200` | `348ms` / `225ms` | `.../portal/bills?client=...0002` (`200`) — Pass | `Bills for Patil Hardware Mart` | Fast (`tSettled=2.01s`, `0` errors); note header still displays `session.clients[0]` (`Sharma General Stores`) |
| `/portal/bills?client=c100...0004` | `200`* | `7.4s` / `7.1s` | **`.../app` (`tDom=7.16s`) — FAIL** | Raw HTML: `null`; Final: **`Accountant Workspace`** | `portal/bills/page.tsx:45` calls `requireClientAccess("...0004")` -> `7.1s` offline Supabase stall -> `redirect('/app')` |
| `/dashboard`, `/upload` | **`404`** | `671ms`, `217ms` | HTTP verified (`404`) | `Page not found` | Planned routes not implemented |

*\*`200*` indicates Next.js 16 dynamic streaming HTTP `200` headers sent by parent layouts before `notFound()` or `redirect()` ran inside the page component.*

---

## 5. Detailed Runtime & Next.js 16 Findings

### Finding 1 (High) — Demo Clients `004–012` Silently Redirected Away from `/app/clients/[id]` and `/portal/bills?client=`
- **Observed Symptom:** Navigating in Chromium to `/app/clients/c1000000-0000-4000-a000-000000000004` (`Mehta Textile Wholesale`, linked from `/app/clients`) renders the client detail page for ~7.5 seconds and then **unexpectedly navigates to `/app` (`Accountant Workspace`)**. Navigating to `/portal/bills?client=c1000000-0000-4000-a000-000000000004` likewise stalls for `7.1–7.4s` and lands on `/app`.
- **Root Cause:**
  1. `RAW_DEV_CLIENTS` (`src/lib/auth/dev-mock.ts:86-279`) defines **12** demo clients (`...0001` through `...0012`), all displayed on `/app/clients`.
  2. However, `BASE_DEV_MOCK_SESSION.clients` (`src/lib/auth/dev-mock.ts:40-56`) only lists **3** clients (`...0001`, `...0002`, `...0003`).
  3. While `ClientDetailPage` (`src/app/(app)/app/clients/[id]/page.tsx`) uses `requireFirmRole('staff')` + `getClientById` (which falls back to `getDevClientById` covering all 12), its child `<DetailTabs>` mounts `<OwnerAccess>` (`src/components/clients/OwnerAccess.tsx:83`), which triggers `getClientOwnerAccessData(clientId)` (`src/lib/clients/invite-actions.ts:183`).
  4. `getClientOwnerAccessData` calls `requireClientAccess(clientId)` (`src/lib/auth/roles.ts:54-105`), which checks `session.clients` (missing `004–012`), then queries Supabase `clients` (offline -> `~7.06s`), finds no row, lacks an `isDemoMode` fallback to `getDevRawClientById`, and invokes `redirect('/app')`.
  5. Additionally, in dev server logs during this client redirect (`task-149.log:40-46, 76-81`), Next.js logged follow-up action requests including `POST /app/clients/[id]/bills` (`getClientOwnerAccessData("...0004")`, `~7.1s`) and `POST /app` (`~7.3–8.1s`) plus `net::ERR_ABORTED` on the interrupted transition.

### Finding 2 (High) — `7.5s–38s` Offline Supabase Stalls & `25s` Playwright `networkidle` Timeout on `/app/clients/[id]*`
- **Observed Symptom:** While `getClientById` (`src/lib/clients/queries.ts:303-318`) short-circuits cleanly when `isDemoMode && !hasAuthCookie` (keeping `/app`, `/app/clients`, `/portal` at `87–573ms`), four code paths unconditionally call `createServerClient()` and query Supabase `127.0.0.1:54321` even in demo mode without an auth cookie:
  - `src/app/(app)/app/clients/[id]/page.tsx:43-54` (`+7.5s` on SSR)
  - `src/app/(app)/app/clients/[id]/edit/page.tsx:29-40` (`+7.5s` on SSR, including for nonexistent IDs like `/app/clients/1/edit`)
  - `src/app/(app)/app/clients/[id]/bills/page.tsx:52-58` (`+7.8s` on SSR; **also lacks `try/catch` and `getDevRawClientById` fallback**, so `clientRecord` is always `null` in `<DetailTabs>`)
  - `src/lib/clients/invite-actions.ts:185-225` (`getClientOwnerAccessData` executes two sequential unguarded queries against `client_access` and `client_invites`, taking `14.1s` per invocation; React dev StrictMode double-invokes the effect, causing Playwright's `waitUntil: 'networkidle'` (`25s` timeout) to time out on `/app/clients/c1000000-0000-4000-a000-000000000001` and settle only at **`38.0s`** with a 45s/35s budget).

### Finding 3 (Medium) — Streamed `notFound()` Inside Authenticated Layouts Sends HTTP `200`
- Under `cacheComponents: true`, `AccountantAppLayout` (`src/app/(app)/app/layout.tsx:20-21`) awaits `connection()` and `requireFirmRole('staff')`, streaming the outer `200 OK` HTTP headers before `[id]/page.tsx`, `[id]/edit/page.tsx`, or `[id]/bills/page.tsx` invokes `notFound()`.
- Consequently, `/app/clients/1`, `/app/clients/1/bills`, and `/app/clients/1/edit` return HTTP status **`200`** with `NEXT_HTTP_ERROR_FALLBACK;404` in the RSC payload (even though Chromium visually renders `ClientNotFound` `"Client not found"` cleanly). Unguarded non-existent routes (`/dashboard`, `/upload`, `/app/clients/.../bills/1`) return true HTTP `404`.

### Finding 4 (Low / Info) — Next.js 16 Dynamic Prerendering, Hydration & Browser Console Checks
- **`Date.now()` / Clock Safety (`docs/NEXT16_DYNAMIC.md`):** **PASS.** Zero `blocking-prerender-current-time` or `NEXT_PRERENDER_INTERRUPTED` errors appeared across either dev server log.
- **React 19 Hydration & Dev Overlay:** **PASS.** Zero hydration warnings, zero uncaught `pageerror`s, and zero `<nextjs-portal>` `[data-nextjs-dialog]` or `[data-issues]` error overlays occurred across all Chromium checks.
- **Smooth Scroll Notice (Low):** When `OwnerAccess`'s `redirect('/app')` triggered a client transition on `/app/clients/c100...0004`, Chromium and Next.js server logs emitted:
  ```txt
  [browser] Detected `scroll-behavior: smooth` on the `<html>` element. To disable smooth scrolling during route transitions, add `data-scroll-behavior="smooth"` to your <html> element.
  ```
  Cause: `src/app/layout.tsx:23` sets `className={... scroll-smooth}` without `data-scroll-behavior="smooth"` on `<html>`.
- **Portal Layout Label Mismatch (Low):** On `/portal/bills?client=c1000000-0000-4000-a000-000000000002`, the page `<h1>` updates to `Bills for Patil Hardware Mart`, but `PortalLayout` (`src/app/(portal)/portal/layout.tsx:23-27`) always reads `session.clients[0].name`, leaving `GST Saathi / Sharma General Stores` in the top header.
