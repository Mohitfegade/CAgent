# Hackathon Submission Readiness Audit Report (Lane I)

**Auditor / Role:** Lane I — Submission Readiness & Packaging Auditor (Read-Only)  
**Audit Date:** 2026-11-11  
**Workspace:** `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main`  
**Local Branch / HEAD:** `main` @ `de7acda`  
**Remote Tracking Branch (`origin/main`):** `https://github.com/Mohitfegade/GST-Sathi.git` @ `c54f91f` (**Local `main` is 8 commits ahead / unpushed**)  
**Output File:** [`docs/qa/audit-submission.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/qa/audit-submission.md)

---

## Executive Verdict: **NO-GO (NOT READY TO SUBMIT AS-IS)**

Although the **local codebase at `HEAD` (`de7acda`)** is clean, well-tested (`23` test files / `373` tests passing; `0` ESLint warnings/errors; `0` TypeScript errors; `25/25` schema sync; MIT `LICENSE` and `package.json` metadata fixed), **you cannot safely submit the GitHub URL + Vercel link right now**:

1. **GitHub `origin/main` (`c54f91f`) is 8 commits behind local `HEAD` (`de7acda`).** Anyone cloning GitHub right now still receives:
   - `"name": "mysterious-bose"` in `package.json` with **no `LICENSE` file** and **no `"license"` field**.
   - Broken `.env.example` with literal `eyJ...` truncated JWTs and missing `NEXT_PUBLIC_DEMO_MODE` / `DEV_FIRM_ID`.
   - **Two unpushed security fixes** ([`40ace77`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/env.ts#L44-L49) production Demo Mode gating / `/login` Dev UI/UX Preview bypass removal, and `e27ef9c` strict 64-hex invite token validation).
2. **Zero UI screenshots, GIFs, or demo video links exist** anywhere in the repository or [`README.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/README.md).
3. **Production Vercel live evaluation readiness is unverified and high-risk:** Demo mode is strictly disabled when `NODE_ENV === 'production'` ([`checkIsDemoMode`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/env.ts#L44-L49)), local `.env.local` still points to `http://127.0.0.1:54321`, and neither a hosted Supabase project nor a working live Vercel URL / judge credentials are documented in `README.md`.

---

## Submission Readiness Scorecard

| Audit Dimension | Local `HEAD` (`de7acda`) | What Judges See on `origin/main` (`c54f91f`) | Status | Primary Blocker / Gap |
|---|---|---|---|---|
| **1. `README.md` Completeness** | Amber | Amber | **Needs Work** | Omits `.env.local` copy, Docker + Supabase CLI prereqs, architecture diagram, problem statement, live demo/screenshots, implemented-vs-roadmap scope, and has stale email/script refs |
| **2. Screenshots & Demo Assets** | Red | Red | **Missing** | `0` app screenshots, `0` GIFs, `0` video links; only Next.js template SVGs in `public/` |
| **3. Clean-Clone Setup** | Amber | Red | **Blocked / Partial** | Clean `npm install` + test/lint/typecheck, **but** `db:*` commands are blocked without Docker & global Supabase CLI; seed files conflict across docs |
| **4. `LICENSE` & Metadata** | **Green** | **RED (Missing)** | **Unpushed Fix** | Fixed in unpushed commit `2b2a1e5` (`LICENSE` + `"name": "gst-saathi"` + `"license": "MIT"`); absent on `origin/main` |
| **5. `.env.example` Completeness** | Amber-Green | **RED (Broken)** | **Unpushed Fix** | Fixed in `2b2a1e5`, minor gaps remain (`NEXT_PUBLIC_APP_URL` unused in `src/`, fallback vars undocumented, unused `GST_API_*` comments, stale `.env.local`) |
| **6. Hackathon Form Fit (GitHub + Vercel)** | Amber | **RED (NO-GO)** | **BLOCKED** | Unpushed commits, missing visual/live demo proof, unverified prod Supabase + Vercel config, dual `vercel.json` risk |

---

## 1. `README.md` Completeness Audit

**Inspected:** [`README.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/README.md) (`277` lines) cross-checked against [`package.json`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/package.json), [`.env.example`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/.env.example), `src/`, `scripts/`, `supabase/`, and [`.github/workflows/ci.yml`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/.github/workflows/ci.yml).

### Strengths
- Clear documentation of the direct-to-storage purchase-bill upload pipeline ([`README.md#L181-L260`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/README.md#L181-L260)), accepted MIME formats/magic bytes, client image downscaling, quota limits, and synthetic `[FAKE]` safety labeling.
- Concise auth workflow explanations including local Inbucket/Mailpit interception (`http://localhost:54324`) and CLI invite/upload helper scripts.

### Concrete Gaps & Inaccuracies Found

| # | Area | Finding & Evidence | Impact |
|---|---|---|---|
| **1.1** | **Installation skips `.env.local` & Demo Mode** | [`README.md#L13-L25`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/README.md#L13-L25) jumps straight from `npm install` to `npm run dev`. It omits copying `.env.example` to `.env.local` and never explains that `NEXT_PUBLIC_DEMO_MODE=true` is now **explicitly required** in non-production to preview `/app` or `/portal` without a live Supabase database ([`src/lib/env.ts#L44-L49`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/env.ts#L44-L49)). | High (first-run auth errors) |
| **1.2** | **Missing Prerequisites (`Docker`, `Supabase CLI`)** | [`README.md#L8-L12`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/README.md#L8-L12) lists only `Node.js 18.x or later` and `npm`. Neither **Docker** (mentioned once in passing at L90) nor the **Supabase CLI** is listed, even though `supabase` is **not** in [`package.json`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/package.json) dependencies and `db:start` / `db:reset` / `db:types` / `db:test` all invoke global `supabase`. | High (setup failure) |
| **1.3** | **Node.js Version Conflict (`18.x` vs `20` vs `24`)** | [`README.md#L10`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/README.md#L10) promises `Node.js 18.x or later`, whereas [`.github/workflows/ci.yml#L25`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/.github/workflows/ci.yml#L25) uses Node `20`, `package.json` pins `@types/node: ^24.19.2` ([L36](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/package.json#L36)), and [`scripts/cleanup-uploads.mjs#L19`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/cleanup-uploads.mjs#L19) directly imports a `.ts` module (`../src/lib/uploads/cleanup.ts`), which fails on Node 18.x / Node 20 without extra TS stripping flags (passes on Node 24.13.1 tested here). | Medium (`npm run uploads:cleanup` fails on Node 18/20) |
| **1.4** | **Seed & Test User Persona Mismatch** | [`README.md#L174-L179`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/README.md#L174-L179) tells users to test with [`supabase/fixtures/fake-dev-users.json`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/fixtures/fake-dev-users.json) emails (`ca_admin@fake-test.local`, `ca_staff@fake-test.local`, `shop_owner@fake-test.local`, `no_access@fake-test.local`). However, [`scripts/seed-fixtures.mjs#L83-L88`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/seed-fixtures.mjs#L83-L88) inserts completely different emails (`admin1@fake-tax.example.com`, `staff1@fake-tax.example.com`, `admin2@fake-apex.example.com`, `owner1@fake-ganesh.example.com`, etc.) with no password hashes, [`docs/AUTH.md#L744-L750`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/AUTH.md#L744-L750) lists a third set (`admin@alphatax.in`), and [`src/lib/auth/dev-mock.ts#L30`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/auth/dev-mock.ts#L30) uses `ca.demo@gstsaathi.in`. Also [`supabase/config.toml#L72`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/config.toml#L72) references `./seed.sql`, which does not exist. | High (evaluators follow dead credentials) |
| **1.5** | **Overstated "How to Rename the App" Claim** | [`README.md#L37-L47`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/README.md#L37-L47) asserts `"All navigation headers, titles, and site metadata read directly from this file"` ([`src/config/site.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/config/site.ts)). Actually, `"GST Saathi"` remains hardcoded in at least 15 source locations including [`src/app/(auth)/login/page.tsx#L53-L56`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(auth)/login/page.tsx#L53-L56), [`src/app/(app)/app/layout.tsx#L11`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(app)/app/layout.tsx#L11), [`src/app/(portal)/portal/layout.tsx#L47`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(portal)/portal/layout.tsx#L47), [`src/components/clients/OwnerAccess.tsx#L183`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/components/clients/OwnerAccess.tsx#L183), and [`supabase/config.toml#L5`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/config.toml#L5) still sets `project_id = "mysterious-bose"`. | Low-Medium (doc inaccuracy) |
| **1.6** | **`## Scripts` & `Folder Map` Drift** | [`README.md#L261-L277`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/README.md#L261-L277) omits `"check-tokens": "node scripts/check-tokens.mjs"` (run in CI). The Folder Map ([L49-L83](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/README.md#L49-L83)) omits `scripts/cleanup-uploads.mjs`, `scripts/smoke-test.mjs` (undocumented, no npm script), `src/proxy.ts`, `src/components/clients/`, `src/components/uploads/`, `LICENSE`, `vercel.json`, `.github/`, and newer `docs/*.md` + `docs/qa/` files. | Low |
| **1.7** | **Missing Problem Statement, Architecture Diagram, Live Demo, & MVP Scope Matrix** | Judges reading only `README.md` miss: (a) Problem Statement (documented in [`docs/PRODUCT_BRIEF.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/PRODUCT_BRIEF.md)), (b) System Architecture diagram (only inside `docs/*.md`), (c) Live Deployed URL + video walkthrough + demo login instructions, and (d) explicit **Implemented vs Coming Next** status: auth/multi-tenancy/client management + GSTIN mod-36 + direct-to-storage purchase bills work, while extraction ([`src/lib/uploads/enqueue.ts#L8-L15`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/enqueue.ts#L8-L15) stub) and GSTR-2B / Draft Returns tabs render [`ComingNext`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/components/clients/DetailTabs.tsx#L229-L245) placeholders. | Critical (hackathon judging clarity) |

---

## 2. Screenshots & Demo Assets Inventory

A complete workspace check found **zero UI screenshots, zero animated GIFs, zero demo videos, and zero rendered architecture diagrams** in `README.md` or anywhere in the repository (`assets/`, `screenshots/`, `docs/images/`, and `public/screenshots/` do not exist).

### Existing Media Files in Repository
- `public/`: `file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg` (all 5 are standard Next.js template boilerplate icons; not app screenshots).
- `src/app/`: `favicon.ico` and [`src/app/icon.tsx`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/icon.tsx) (dynamic 32x32 monogram icon).
- `supabase/fixtures/bills/`: `fake_invoice_1.png`, `fake_invoice_2.jpg`, `fake_invoice_3.pdf` (synthetic test invoices generated by [`scripts/generate-fake-bills.mjs`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/generate-fake-bills.mjs) for upload tests).

### Minimum Visual Assets Needed Before Submission
- Landing Hero & Workflow section (`/`)
- Accountant Workspace Client List & Client Detail (`/app`, `/app/clients/[id]`)
- Client Onboarding Form with GSTIN validation (`/app/clients/new`)
- SME Shopkeeper Upload Portal & Upload Queue (`/portal`)
- Short 60-90s end-to-end demo video link (hosted URL linked at the top of `README.md` and on the hackathon form)

---

## 3. Clean-Clone Setup Walkthrough & Honest Verification Status

### Verified Local Execution on `HEAD` (`de7acda`)

| Check / Command | Lane I Execution Status | Exact Result | Caveats / Notes |
|---|---|---|---|
| `node -v` / `npm -v` | Executed | `v24.13.1` / `11.8.0` | Works cleanly on Node 24 |
| `docker --version` / `supabase --version` | Executed | **`NOT FOUND`** / **`NOT FOUND`** | Local container stack absent on this Windows host; `127.0.0.1:54321` port closed |
| `npm run lint` | **PASS** (Exit `0`) | `0` errors, `0` warnings | Previous unused `err` warning in [`queries.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/clients/queries.ts#L341) fixed in commit `d5599e1` |
| `npm run typecheck` (`tsc --noEmit`) | **PASS** (Exit `0`) | `0` errors | — |
| `npm run check-tokens` | **PASS** (Exit `0`) | `0` hex literals in scanned files | Scope caveat: [`scripts/check-tokens.mjs#L33-L41`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/check-tokens.mjs#L33-L41) only scans `src/components/` and `src/app/page.tsx` (not subroutes under `src/app/`) |
| `npm run check:schema` | **PASS** (Exit `0`) | `25/25` tables matched across `13` migrations | Verified against `src/lib/domain/` |
| `npm run test` (`vitest run`) | **PASS** (Exit `0`) | **23 test files passed, 373 tests passed** (`3.03s`) | **Note:** `npm run test` is still **omitted** from [`.github/workflows/ci.yml`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/.github/workflows/ci.yml) |
| Node ESM import of [`src/lib/uploads/cleanup.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/cleanup.ts) | **PASS** (`IMPORT_OK`) | Exports resolve on Node `24.13.1` | Emits `MODULE_TYPELESS_PACKAGE_JSON`; will **fail** on Node `18.x` / `20.x` |
| `npm run build` | **NOT RUN in Lane I** | Pre-existing `.next/` dir on disk (`2026-11-11 23:38:40`) | Lane I did not directly execute `next build` |
| `npm run db:start` / `db:reset` / `db:test` | **BLOCKED (NOT RUN)** | Cannot run on host without Docker & Supabase CLI | Requires Docker Desktop + global `supabase` CLI |

### Clean-Clone Failure Modes Today
1. **Cloning `origin/main` right now gives `c54f91f` (stale):** Missing `LICENSE`, `package.json` named `"mysterious-bose"`, truncated `.env.example`, and missing security/error-boundary commits (`d5599e1..de7acda`).
2. **Cloning without `.env.local` (even once pushed):** `npm install` + `npm run dev` renders public routes (`/`, `/login`, `/signup`, `/terms`, `/privacy`) via placeholder defaults in [`src/lib/env.ts#L9-L16`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/env.ts#L9-L16), **but login/signup/API actions fail** against `https://placeholder-project.supabase.co` unless either:
   - Docker + global Supabase CLI are installed and running (`npm run db:start` -> `npm run db:reset` -> manual `node scripts/seed-fixtures.mjs` because `supabase/seed.sql` does not exist -> `npm run db:seed:clients`), **OR**
   - `.env.local` sets `NODE_ENV=development` and `NEXT_PUBLIC_DEMO_MODE=true`.

---

## 4. `LICENSE` File & `package.json` Metadata (`HEAD` vs `origin/main`)

| Item | Local `HEAD` (`de7acda`, commit `2b2a1e5`) | GitHub `origin/main` (`c54f91f`) | Verdict |
|---|---|---|---|
| Root [`LICENSE`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/LICENSE) | Present (`21` lines, MIT License, `Copyright (c) 2026 GST Saathi Contributors`) | **DOES NOT EXIST** (`git cat-file -e` exit `128`) | Must push `main` |
| [`package.json#L2-L6`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/package.json#L2-L6) `"name"` | `"gst-saathi"` | **`"mysterious-bose"`** | Must push `main` |
| `package.json` `"description"` | `"GST compliance platform for accountants and the small retail businesses they serve in India"` | **MISSING** | Must push `main` |
| `package.json` `"license"` | `"MIT"` | **MISSING** | Must push `main` |
| `package.json` `"private"` | `true` (prevents accidental `npm publish`; fine alongside MIT `LICENSE`) | `true` | OK |

---

## 5. `.env.example` Completeness & Local Environment Audit

Inspected [`.env.example`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/.env.example) vs `src/` + `scripts/` + [`supabase/config.toml`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/config.toml) + local `.env.local` (names and URL host classification inspected without exposing secrets).

> **CRITICAL REMOTE DRIFT:** `origin/main:.env.example` still ships truncated literal `...` JWT strings (`eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...`), `NEXT_PUBLIC_CONTACT_EMAIL=hello@example.com`, and omits `NEXT_PUBLIC_DEMO_MODE` and `DEV_FIRM_ID`. Commit `2b2a1e5` fixed this locally by adding full standard local Supabase demo JWTs, `NEXT_PUBLIC_DEMO_MODE=false`, `DEV_FIRM_ID`, and `support@gstsaathi.in`, **but it is not pushed yet**.

### Variable Cross-Reference Matrix

| Variable | In `HEAD` `.env.example`? | In Local `.env.local`? | Used By | Audit Finding |
|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes (`http://127.0.0.1:54321`) | Yes (`http://127.0.0.1:54321`) | [`src/lib/env.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/env.ts), all Supabase clients/scripts | Required in prod; fallback in `env.ts` is placeholder URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes (full local JWT) | **Yes (STALE: 39-char `...` ellipsis)** | `src/lib/env.ts`, browser/SSR clients, scripts | Local `.env.local` still holds old broken `...` key from pre-`2b2a1e5` template |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes (full local JWT) | **Yes (STALE: 39-char `...` ellipsis)** | [`src/lib/supabase/admin.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/supabase/admin.ts#L15), [`cleanup.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/cleanup.ts#L48), scripts | Server-only; required for `dev:*`, `seed:*`, and `cleanup` scripts |
| `NEXT_PUBLIC_SITE_URL` | Yes (`http://localhost:3000`) | Yes (`http://localhost:3000`) | [`src/config/site.ts#L32`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/config/site.ts#L32), [`src/lib/env.ts#L23`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/env.ts#L23), [`invite-actions.ts#L87`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/clients/invite-actions.ts#L87), `dev-invite.mjs` | Must be set in Vercel prod; otherwise `invite-actions.ts:87` yields relative `/invite/<token>` instead of `siteConfig.url` |
| `NEXT_PUBLIC_DEMO_MODE` | Yes (`false`) | **No** | [`src/lib/env.ts#L44-L49`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/env.ts#L44-L49) | Document clearly that `true` works **only** when `NODE_ENV !== 'production'` |
| `NODE_ENV` | Yes (`development`) | Yes (len `11` = `development`) | Next.js / `src/lib/env.ts` | Setting `NODE_ENV=development` manually in `.env.local` overrides `next build`/`next start` if misused |
| `NEXT_PUBLIC_CONTACT_EMAIL` | Yes (`support@gstsaathi.in`) | Yes (`hello@example.com`) | [`src/config/site.ts#L31`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/config/site.ts#L31) | Local `.env.local` still overrides `site.ts` with `hello@example.com` |
| `DEV_FIRM_ID` | Yes (`11111111-...`) | **No** | [`scripts/seed-clients.mjs#L165`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/seed-clients.mjs#L165) | Matches `fake-tenants.json` firm UUID |
| `NEXT_PUBLIC_APP_URL` | Yes (`http://localhost:3000`) | Yes (`http://localhost:3000`) | [`scripts/dev-invite.mjs#L66`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/dev-invite.mjs#L66) **only** | **Unused anywhere in `src/`** — can confuse deployers setting only one URL var |
| `# GST_API_URL`, `# GST_API_KEY` | Commented placeholders | No | **Unused anywhere** | Contradicts `docs/PRODUCT_BRIEF.md` ("Live GSP APIs out of scope"); recommend removing |
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `FIRM_ID` | No | No | Script fallbacks (`cleanup.ts:53`, `dev-invite.mjs:57`, `dev-upload.mjs:74`, `seed-clients.mjs:57,62,165`) | Optional script-only fallback names; harmless if documented as aliases or unified |
| `VERCEL_OIDC_TOKEN` | No | Present locally (`len=1364`) | Vercel CLI local link (`vercel env pull`) | Not read by app; correctly excluded by `.gitignore` |
| `supabase/config.toml` `env(...)` | No | No | Optional commented/disabled Auth/S3 integrations in `supabase/config.toml` | Inactive unless enabled (`OPENAI_API_KEY`, `SENDGRID_API_KEY`, etc.) |

**Minor Hygiene Findings:**
- [`.gitignore#L52`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/.gitignore#L52) ends with `.env*`, which overrides `!.env.example` at [`L25`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/.gitignore#L25) for new/untracked matching (though `.env.example` is already tracked in git).
- Local `.env.local` should be refreshed from the updated `.env.example` if testing local DB workflows, or have `NEXT_PUBLIC_DEMO_MODE=true` set for local UI testing.

---

## 6. Overall Hackathon Form Readiness (GitHub + Vercel)

### 6.1 GitHub Repository Readiness (`https://github.com/Mohitfegade/GST-Sathi.git`): **FAIL RIGHT NOW (P0 Blocker)**
- **Cause:** Local `main` (`de7acda`) has **8 unpushed commits** ahead of `origin/main` (`c54f91f`):
  - `d5599e1` lint warning fix
  - `2b2a1e5` **`package.json` rename + MIT `LICENSE` + `.env.example` refresh**
  - `40ace77` **Demo mode & `/login` Dev UI/UX Preview bypass security fix**
  - `e27ef9c` **Invite token validation security fix**
  - `7cdcd8e` branding/nav/legal link fixes
  - `1701e5e` 16 accessible loading/error boundary states
  - `9ebefdf` RLS / RPC / `client_invites` doc sync
  - `de7acda` security & routes QA reports
- Also note the working tree currently has 4 modified sibling QA audit files (`M docs/qa/audit-checks.md`, `M docs/qa/audit-db.md`, `M docs/qa/audit-extraction.md`, `M docs/qa/audit-git.md`) plus this updated `docs/qa/audit-submission.md`. Wait for parallel audit lanes to complete, review/commit clean QA docs if desired, and **push `main` to `origin`**.

### 6.2 Live Vercel Deployment Readiness (`gst-saathi`): **HIGH RISK / UNVERIFIED FOR JUDGES**
Inspected [`.vercel/project.json`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/.vercel/project.json) (`projectName: "gst-saathi"`), [`GST-Sathi-main/vercel.json`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/vercel.json), and parent wrapper [`../vercel.json`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/vercel.json):
1. **Unverified Live Deployment Code Version:** Because `origin/main` is stuck at `c54f91f`, Vercel Git integration would deploy the **pre-hardening** snapshot (`"mysterious-bose"`, public `/login` Dev Preview bypass card exposed!) unless `main` is pushed or `vercel --prod` was triggered manually from `HEAD`.
2. **Dual `vercel.json` Configuration:** The Git repo root [`vercel.json`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/vercel.json) sets `{"framework": "nextjs"}` while an outer parent directory file [`../vercel.json`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/vercel.json) sets `"rootDirectory": "GST-Sathi-main"`. Ensure Vercel Project Settings Root Directory matches the GitHub repository root (empty / `.`) so builds don't fail looking for a nested folder.
3. **Auth & Database Will Fail in Production Unless Cloud Supabase Is Provisioned:**
   - [`checkIsDemoMode()`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/env.ts#L44-L49) strictly returns `false` whenever `NODE_ENV === 'production'`. That is good security hygiene, **meaning a Vercel production URL CANNOT fall back to demo mode**.
   - Local `.env.local` still points to `http://127.0.0.1:54321` with truncated `...` keys.
   - Without a live hosted Supabase project (with all `13` SQL migrations applied, private `documents` bucket created, and `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL` set in Vercel Production env vars), `/` and static `/login` render, **but every signup, login, invite, `/app`, and `/portal` flow fails against `https://placeholder-project.supabase.co`**.
4. **Judge Experience Gap:** Even with a live Vercel URL and hosted Supabase, judges have no seeded demo credentials or clear instructions in `README.md` (they would have to sign up manually as a new CA firm, create a client, generate an invite link, and create a second user to see the portal).

---

## Pre-Submission Remediation Checklist

### P0 — Mandatory Before Filling Out Hackathon Form
- [ ] **Push `main` (`d5599e1..de7acda` + final QA updates) to `origin/main` (`Mohitfegade/GST-Sathi`)** and verify `LICENSE`, `"name": "gst-saathi"`, and security fixes are visible on GitHub.
- [ ] **Verify Cloud Supabase + Vercel Production Environment Variables:**
  - Confirm hosted Supabase project has all 13 migrations pushed (`supabase db push`) and private `documents` bucket provisioned.
  - Confirm Vercel env vars (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL=https://<your-vercel-domain>`) and Root Directory setting are live on `Production`.
  - Smoke-test live Vercel deployment end-to-end: CA signup -> `/app` -> create client -> upload/view purchase bill -> invite shop owner -> `/portal`.
- [ ] **Provide Judge-Ready Demo Access & Links:**
  - Put the verified Vercel Live URL, 60-90s demo video link, and non-destructive seeded demo credentials (or a clear "Sign up in 10s as a CA Firm Admin" quickstart + screenshot tour) at the top of `README.md`.

### P1 — High-Impact README & Packaging Polish
- [ ] **Capture & commit 4-5 UI screenshots** (e.g., `docs/images/*.png` or `public/screenshots/*.png`) and embed them cleanly in `README.md`.
- [ ] **Update `README.md`:**
  - Add Problem Statement summary (from [`docs/PRODUCT_BRIEF.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/PRODUCT_BRIEF.md)), concise System Architecture Mermaid diagram, and clear **Implemented in Hackathon MVP vs Planned (`ComingNext` / extraction stub)** table.
  - Fix Setup Steps: add `cp .env.example .env.local` + how to enable `NEXT_PUBLIC_DEMO_MODE=true` locally; list **Docker** & **Supabase CLI** under Prerequisites; state Node `>=22.6` or `24.x` (or note `uploads:cleanup` `.ts` import constraint vs Node `20` in CI).
  - Resolve credential contradiction between `README.md` (`fake-dev-users.json`), `scripts/seed-fixtures.mjs`, and `docs/AUTH.md` (note `supabase/seed.sql` does not exist).
  - Add `npm run check-tokens` to `## Scripts` and refresh the `Folder Map`.

### P2 — Non-Blocking Hygiene
- [ ] Add `- name: Run tests` (`run: npm run test`) to [`.github/workflows/ci.yml`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/.github/workflows/ci.yml).
- [ ] Clean `.env.example` unused `# GST_API_*` / `NEXT_PUBLIC_APP_URL` references, fix `.gitignore` line 52 `.env*` ordering above `!.env.example`, and unify `invite-actions.ts:87` fallback with `siteConfig.url`.
- [ ] Update `supabase/config.toml` `project_id = "gst-saathi"` and replace remaining hardcoded `"GST Saathi"` strings with `siteConfig.name` if keeping the `README.md` rename guarantee.

---
*Lane I Read-Only Audit Complete — verified directly on workspace files and tool executions on `2026-11-11`.*
