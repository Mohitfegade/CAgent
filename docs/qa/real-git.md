# Read-Only Reality Audit — Lane A: Git & Repository

**Audit Date:** 2026-11-12  
**Repository Root:** `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main`  
**Scope:** Strictly read-only inspection of git state, commit history, tracked files, secret/key hygiene, `.gitignore` coverage, `LICENSE`, and `package.json`.

---

## 1. Branch, Working Tree, Unpushed Commits & Remotes

### Current Branch (`git branch -a` & `git branch -vv`)
- Active local branch: `* main` (`2c5dc23`, tracking `origin/main`, `[origin/main: ahead 51]`)
- Remote-tracking branch: `remotes/origin/main` (`c54f91f`, `2026-11-07 12:48:20 +0530 chore: checkpoint`)

### Uncommitted Files (`git status --short`)
- **Clean working tree** prior to writing this audit report (`git status --short` returned 0 lines).
- Ignored local paths present on disk (`git status --ignored -s`):
  - `!! .env.local`
  - `!! .next/`
  - `!! .vercel/`
  - `!! eval/results/`
  - `!! next-env.d.ts`
  - `!! node_modules/`
  - `!! supabase/.temp/`
  - `!! tsconfig.tsbuildinfo`

### Unpushed Commits
- `git rev-list --count origin/main..HEAD` = **51** unpushed commits (`HEAD` has 78 total commits; `origin/main` has 27 commits).
- `git log --branches --not --remotes --oneline` lists all 51 local commits on `main` ahead of `origin/main` (from `d5599e1` on `2026-11-07` through `2c5dc23` on `2026-11-12`).

### Remotes (`git remote -v`)
- `origin` -> `https://github.com/Mohitfegade/GST-Sathi.git` (fetch)
- `origin` -> `https://github.com/Mohitfegade/GST-Sathi.git` (push)

---

## 2. Last 40 Commits (`git log -n 40 --format="%h %ad %s" --date=iso`)

| # | Hash | Date (`--date=iso`) | Subject |
|---|---|---|---|
| 1 | `2c5dc23` | `2026-11-12 13:04:45 +0530` | `docs(recon): reconciliation manual, adr-0011, and qa audits` |
| 2 | `8d2354c` | `2026-11-12 13:04:35 +0530` | `test(recon): integration test suite for reconciliation and ims suggestions` |
| 3 | `ab9fd2e` | `2026-11-12 13:04:26 +0530` | `feat(recon): evaluation harness on synthetic defect fixtures` |
| 4 | `1ae6c0a` | `2026-11-12 13:03:59 +0530` | `feat(recon): reconciliation server actions and client tab ui` |
| 5 | `213ab6b` | `2026-11-12 13:03:47 +0530` | `feat(recon): itc at risk report and integer paise helpers` |
| 6 | `daa50c0` | `2026-11-12 13:03:30 +0530` | `feat(recon): statutory ims classifier and deadline calculation` |
| 7 | `2dd111c` | `2026-11-12 13:03:18 +0530` | `feat(recon): deterministic multi-pass matcher and diff calculations` |
| 8 | `2f176af` | `2026-11-12 13:03:05 +0530` | `feat(recon): migration 170 and domain model extensions` |
| 9 | `e94b592` | `2026-11-12 11:32:11 +0530` | `docs(gstr2b): gstr2b manual, adr-0010, and import qa audits` |
| 10 | `751a07f` | `2026-11-12 11:31:51 +0530` | `test(gstr2b): gstr2b import integration test suite` |
| 11 | `eb36796` | `2026-11-12 11:31:29 +0530` | `feat(gstr2b): synthetic dataset generator and ground truth manifest` |
| 12 | `a7f2d7b` | `2026-11-12 11:31:12 +0530` | `feat(gstr2b): import server actions and client gstr2b tab ui` |
| 13 | `b2100d8` | `2026-11-12 11:30:50 +0530` | `feat(gstr2b): portal json and generic csv parser with normalization` |
| 14 | `3b8b282` | `2026-11-12 11:30:39 +0530` | `feat(rules): platform admin rules management screen` |
| 15 | `d457355` | `2026-11-12 11:30:31 +0530` | `feat(rules): rules engine and effective date lookup` |
| 16 | `247132f` | `2026-11-12 11:30:19 +0530` | `feat(rules): statutory rules fixtures and seed script` |
| 17 | `0ee3e54` | `2026-11-12 11:30:07 +0530` | `feat(rules): migration 160 and domain model extensions` |
| 18 | `89675a6` | `2026-11-12 10:14:59 +0530` | `docs(review): review manual, adr-0009, and qa audits` |
| 19 | `4492486` | `2026-11-12 10:14:47 +0530` | `test(review): integration test suites` |
| 20 | `5798f27` | `2026-11-12 10:14:34 +0530` | `feat(review): review workspace page and owner portal resend` |
| 21 | `80710d2` | `2026-11-12 10:14:25 +0530` | `feat(review): exceptions queue and batch approval modal` |
| 22 | `3bbfd9e` | `2026-11-12 10:13:43 +0530` | `feat(review): editable review components and supplier history` |
| 23 | `c54919c` | `2026-11-12 10:13:24 +0530` | `feat(review): server-side revalidation engine` |
| 24 | `8d86efc` | `2026-11-12 10:13:01 +0530` | `feat(review): review schemas and server actions` |
| 25 | `bb303c5` | `2026-11-12 10:12:38 +0530` | `feat(review): migration 150 optimistic locking and approval rpcs` |
| 26 | `20380b7` | `2026-11-12 03:52:09 +0530` | `chore(review): route map and contracts` |
| 27 | `ca45ff6` | `2026-11-12 03:48:58 +0530` | `docs(extraction): decisions, data flows, updated manual` |
| 28 | `130e1c0` | `2026-11-12 03:48:43 +0530` | `test(extraction): eval harness, 12 fake bills, integration suite` |
| 29 | `e629697` | `2026-11-12 03:48:38 +0530` | `feat(extraction): bill detail page and flags list` |
| 30 | `6eed6be` | `2026-11-12 03:48:31 +0530` | `feat(extraction): pipeline, worker, cron, enqueue` |
| 31 | `531f0dc` | `2026-11-12 03:48:19 +0530` | `feat(extraction): normalization and pure statutory validators` |
| 32 | `834e09b` | `2026-11-12 03:48:13 +0530` | `feat(extraction): provider agnostic vision extractor` |
| 33 | `d26cc3b` | `2026-11-12 03:48:02 +0530` | `feat(extraction): migration 130 and rpc` |
| 34 | `3c406e7` | `2026-11-12 01:39:01 +0530` | `chore(extraction): contracts` |
| 35 | `0fa8d7a` | `2026-11-12 01:26:40 +0530` | `docs: lock story and agent header` |
| 36 | `576e45e` | `2026-11-12 00:50:54 +0530` | `docs: update data model, rls documentation, and hardening audit reports` |
| 37 | `2433496` | `2026-11-12 00:50:35 +0530` | `feat(schema): sync domain zod schemas and add CI/tooling workflows` |
| 38 | `54c7763` | `2026-11-12 00:50:16 +0530` | `refactor(branding): unify site metadata, semantic tokens, and marketing copy` |
| 39 | `dae7790` | `2026-11-12 00:50:05 +0530` | `feat(portal): isolate demo mode, preserve client params, and fix poller server actions` |
| 40 | `fb3c464` | `2026-11-12 00:49:51 +0530` | `feat(uploads): implement magic byte sniffing, sha256 checksum, and client soft-delete` |

---

## 3. Tracked Secrets & Sensitive File Scan

Total tracked files (`git ls-files`): **451**

### A. Filename & Path Checks (`git ls-files`)
| Category | Finding | Details |
|---|---|---|
| `.env*` files | **Pass** | Only `.env.example` is tracked. `.env.local` exists locally and is ignored. |
| `*key*` / `*secret*` / `.pem` | **Pass** | No `.pem`, `.key`, `.p12`, `.pfx`, or credential files are tracked. Matches for `key`/`secret`/`token` in filenames are code/audit files (`docs/qa/agent1-secrets-audit.md`, `scripts/check-tokens.mjs`, `src/lib/auth/invite-token.ts`, `src/app/(auth)/invite/[token]/*`). |
| `eval/private` | **Pass** | **0** files tracked under `eval/private/`. Tracked eval files are `eval/README.md` and 12 synthetic JSON fixtures in `eval/fake/bill-01..12*.json`. |
| Real bills / PDFs / images | **Pass** | **0** real taxpayer bills/PDFs/images tracked. Tracked media/PDF files consist of 5 template SVGs in `public/` (`file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg`) and 3 synthetic fake fixtures in `supabase/fixtures/bills/` (`fake_invoice_1.png`, `fake_invoice_2.jpg`, `fake_invoice_3.pdf`, generated by `scripts/generate-fake-bills.mjs`). Synthetic JSON fixtures (`supabase/fixtures/clients.fake.json`, `fake-dev-users.json`, `fake-tenants.json`, `supabase/fixtures/synthetic/*`) explicitly contain mock/fake data only. |

### B. Content Scan (`git grep` across all 451 tracked files; values redacted)
- **Live provider keys / private keys / DB URIs:**
  - `AIza...` (Google/Gemini API keys): **0 matches**
  - `sk-ant-...` (Anthropic keys): **0 matches**
  - `sk-...` (OpenAI/Stripe keys): **0 matches**
  - `ghp_...`, `sbp_...`, `AKIA...`, `xox...`: **0 matches**
  - `-----BEGIN ... PRIVATE KEY-----`: **0 matches**
  - `postgres://` / `postgresql://`: **0 matches**
  - Hardcoded non-test `password`/`secret`/`apikey`/`token` string literals (`>= 16` chars, excluding docs, tests, `.env.example`, lockfile): **0 matches**
- **JWTs (`eyJhbGciOiJ...`) in tracked files:**
  - Matches appear in:
    - `.env.example` (lines 26–27)
    - `docs/qa/audit-git.md` (lines 191–199, audit documentation)
    - `scripts/dev-invite.mjs` (line 52)
    - `scripts/dev-upload.mjs` (line 70)
    - `scripts/seed-clients.mjs` (line 53)
    - `scripts/smoke-test.mjs` (lines 4–5)
  - Base64-decoded payload inspection confirms **all** of these JWTs have `iss: "supabase-demo"` (`exp: 1983812996`, standard local Supabase CLI `anon` / `service_role` demo tokens, not live/hosted project keys).
  - *Minor hygiene note:* Those 4 local dev/smoke scripts fall back to the local `supabase-demo` JWT when env vars are unset; they are dev-only scripts, not imported by the Next.js app.
- **Service-role & server secret isolation in `src/`:**
  - `src/lib/supabase/admin.ts`: has `import 'server-only';` at line 1 and throws if `SUPABASE_SERVICE_ROLE_KEY` is missing (no hardcoded fallback).
  - `src/lib/uploads/cleanup.ts`: has `import 'server-only';` at line 1 and requires `process.env.SUPABASE_SERVICE_ROLE_KEY` (no embedded fallback).
  - `src/lib/env.ts`: masks `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `CRON_SECRET`, and `EXTRACTION_*` behind `typeof window === 'undefined'` (`isServer`).
  - `src/app/api/extraction/run/route.ts`: reads `CRON_SECRET` from `env`/process env and returns `500` in production if unconfigured or `401` if mismatched.
  - Across all **42** `'use client'` files in `src/`, `0` files reference `SUPABASE_SERVICE_ROLE_KEY`, `supabase/admin`, `createAdminClient`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, or `CRON_SECRET`.

---

## 4. `.gitignore` Coverage & Gaps

Inspected [`.gitignore`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/.gitignore) (51 lines) and [`supabase/.gitignore`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/.gitignore) (8 lines), verified via `git check-ignore -v`:

| Target | Ignored? | Rule / Location | Notes |
|---|---|---|---|
| `.env*` (`.env`, `.env.local`, `.env.production`, `supabase/.env`) | **Yes** | `.gitignore:22` (`.env*`, `!.env.example`) & `supabase/.gitignore:6-8` | `.env.local` is present and properly ignored. |
| `eval/private/` | **Yes** | `.gitignore:50` (`eval/private/`) | Files inside `eval/private/*` are ignored (e.g., `eval/private/invoice1.pdf`). |
| `eval/results/` | **Yes** | `.gitignore:51` (`eval/results/`) | Present locally and ignored. |
| `.next/` | **Yes** | `.gitignore:15` (`/.next/`) | Present locally and ignored. |
| `node_modules/` | **Yes** | `.gitignore:2` (`/node_modules`) | Present locally and ignored. |
| Supabase temp & branches | **Yes** | `supabase/.gitignore:2-3` (`.branches`, `.temp`) | `supabase/.temp/` is present locally (`cli-latest`) and ignored. |
| Vercel & TypeScript artifacts | **Yes** | `.gitignore:43,46-47` (`.vercel`, `*.tsbuildinfo`, `next-env.d.ts`) | `.vercel/`, `tsconfig.tsbuildinfo`, `next-env.d.ts` are present locally and ignored. |

### Identified `.gitignore` Gaps (Defense-in-Depth)
1. **Private bills outside `eval/private/`:** Only `eval/private/` is ignored. Any real bills placed in paths such as `private/`, `private-bills/`, `bills/`, `fixtures/private/`, or `supabase/fixtures/bills/real_*.pdf` are **not** ignored by `.gitignore`.
2. **Additional key/credential file patterns:** `.gitignore` ignores `*.pem`, but does **not** ignore `*.key`, `*.p12`, `*.pfx`, `service-account*.json`, `*credentials*.json`, or `secrets*.json`.
3. **Supabase local override files:** `supabase/.gitignore` ignores `.temp`, `.branches`, `.env.keys`, `.env.local`, `.env.*.local`, but would not ignore local override files like `supabase/seed.local.sql` or `supabase/config.local.toml` if added later.

---

## 5. `LICENSE` and `package.json`

### `LICENSE`
- **Exists:** Yes ([`LICENSE`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/LICENSE), 1,080 bytes, 21 lines)
- **Summary:** **MIT License**, `Copyright (c) 2026 GST Saathi Contributors`, standard permissive MIT grant with no warranty/liability clauses.

### `package.json`
- **File:** [`package.json`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/package.json)
- **`name`:** `"gst-saathi"` (note: directory/remote uses `GST-Sathi`, package uses lowercase `"gst-saathi"`)
- **`version`:** `"0.1.0"`
- **`description`:** `"GST compliance platform for accountants and the small retail businesses they serve in India"`
- **`license`:** `"MIT"`
- **`private`:** `true`
- **`scripts` (19 entries):**
  - `dev`: `next dev`
  - `build`: `next build`
  - `start`: `next start`
  - `lint`: `eslint`
  - `typecheck`: `tsc --noEmit`
  - `check-tokens`: `node scripts/check-tokens.mjs`
  - `dev:invite`: `node scripts/dev-invite.mjs`
  - `dev:upload`: `node scripts/dev-upload.mjs`
  - `uploads:cleanup`: `node scripts/cleanup-uploads.mjs`
  - `db:start`: `supabase start`
  - `db:reset`: `supabase db reset`
  - `db:seed:clients`: `node scripts/seed-clients.mjs`
  - `db:types`: `supabase gen types typescript --local > src/lib/database.types.ts`
  - `db:test`: `supabase test db`
  - `test`: `vitest run`
  - `check:schema`: `node scripts/check-schema-sync.mjs`
  - `extraction:worker`: `node scripts/extraction-worker.mjs`
  - `extraction:eval`: `node scripts/eval-extraction.mjs`
  - `recon:eval`: `node scripts/eval-recon.mjs`
