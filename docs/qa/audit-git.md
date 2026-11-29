# Lane B Audit Report: Git State & Secrets Tracking

- **Audit Scope:** Read-only Git state, remotes, commit history, tracked secrets hygiene, and `.gitignore` verification
- **Project Root:** `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main`
- **Audit Timestamp:** `2026-11-11T23:36:31+05:30`
- **Verdict:** **PASS (Clean working tree, 8 unpushed local commits on `main`, zero live secrets or real invoices tracked; minor `.gitignore` ordering/coverage notes)**

---

## Summary Findings

1. **Branch & Working Tree:** Checked out on `main` tracking `origin/main`, **8 commits ahead / 0 behind**, with a **clean working tree** (no modified, staged, or untracked files at audit time).
2. **Unpushed Commits:** 8 local commits (`d5599e1` through `de7acda`) have not been pushed to `origin/main`.
3. **Remotes:** Single remote `origin` pointing to `https://github.com/Mohitfegade/GST-Sathi.git` (fetch & push).
4. **Tracked `.env*` Files:** Out of 277 files in `git ls-files`, only `.env.example` is tracked. `.env.local` exists on disk and is ignored.
5. **Sensitive Files, Real Bills, Keys, Service Role Isolation:** No `eval/private`, no real customer bills/invoices, no production API keys/tokens, and zero `SUPABASE_SERVICE_ROLE_KEY` or `createAdminClient` exposure in client code. All bill fixtures and JSON seeds are synthetic `[FAKE]` test data, and all hardcoded JWTs are either public Supabase CLI local Docker demo tokens (`iss: "supabase-demo"`) or the literal placeholder in `src/lib/env.ts`.
6. **`.gitignore` Effectiveness:** `.env.local` and `.vercel` are actively ignored by `.gitignore`. Two `.gitignore` hygiene gaps were found:
   - Line 52 (`.env*`) overrides line 25 (`!.env.example`), causing `git check-ignore -v .env.example` to match line 52 (`.env.example` remains tracked only because it is already indexed).
   - `eval/private` is not currently matched by any rule in `.gitignore`.

---

## 1. Current Branch

Command: `git branch -vv`
```text
* main de7acda [origin/main: ahead 8] docs(qa): add security and routes review reports for hardening pass
```

Command: `git branch -a -vv`
```text
* main                de7acda [origin/main: ahead 8] docs(qa): add security and routes review reports for hardening pass
  remotes/origin/main c54f91f chore: checkpoint
```

Command: `git status -sb`
```text
## main...origin/main [ahead 8]
```

Exact HEAD / upstream SHAs (`git rev-parse HEAD` / `git rev-parse origin/main`):
- `HEAD` (`main`): `de7acdae4502cd4da0736503ed3a8b4781e960e5`
- `origin/main`: `c54f91f84b457c06c54f91f4c08e703ac4b55fb8`
- Tags / Stashes (`git tag -l`, `git stash list`): none (empty output).

---

## 2. Uncommitted / Untracked Files

Command: `git status --porcelain` (and `git status --porcelain -uall`)
```text
(empty output — clean working tree)
```

---

## 3. Unpushed Commits

Command: `git rev-list --left-right --count @{u}...HEAD`
```text
0	8
```

Command: `git log @{u}..HEAD --oneline`
```text
de7acda docs(qa): add security and routes review reports for hardening pass
9ebefdf docs: sync client_invites, database RPCs, and RLS policies
1701e5e feat(ux): add accessible error boundaries and loading skeletons
7cdcd8e fix(nav): centralize branding, support root anchor links, and link legal pages
e27ef9c fix(security): strictly validate invitation tokens and prevent malformed redirects
40ace77 fix(auth): strictly gate demo mode and remove public preview card in production
2b2a1e5 chore(pkg): update package metadata, add MIT license, and refresh .env.example
d5599e1 fix(clients): remove unused error parameter in client query catch block
```

Command: `git cherry -v`
```text
+ d5599e16dce88562791ed8aba53bb12141de842c fix(clients): remove unused error parameter in client query catch block
+ 2b2a1e5aecd3f70cdd19b9b6fde88e952a9d751c chore(pkg): update package metadata, add MIT license, and refresh .env.example
+ 40ace774ad4574afadac3fa4f6a7afcb220c27f7 fix(auth): strictly gate demo mode and remove public preview card in production
+ e27ef9c75d3af17d15f31a3cdc286a5ce0147f74 fix(security): strictly validate invitation tokens and prevent malformed redirects
+ 7cdcd8e5ff5ffaabab77fef2c651162bd2258b6f fix(nav): centralize branding, support root anchor links, and link legal pages
+ 1701e5ebcabe317b8cdb61be84725208679323e9 feat(ux): add accessible error boundaries and loading skeletons
+ 9ebefdf033df974fd22326762357b9052b97ddae docs: sync client_invites, database RPCs, and RLS policies
+ de7acdae4502cd4da0736503ed3a8b4781e960e5 docs(qa): add security and routes review reports for hardening pass
```

---

## 4. Remotes

Command: `git remote -v`
```text
origin	https://github.com/Mohitfegade/GST-Sathi.git (fetch)
origin	https://github.com/Mohitfegade/GST-Sathi.git (push)
```

---

## 5. Last 25 Commit Messages

Total commits in history (`git rev-list --count HEAD`): `35`

Command: `git log -n 25 --oneline --decorate`
```text
de7acda (HEAD -> main) docs(qa): add security and routes review reports for hardening pass
9ebefdf docs: sync client_invites, database RPCs, and RLS policies
1701e5e feat(ux): add accessible error boundaries and loading skeletons
7cdcd8e fix(nav): centralize branding, support root anchor links, and link legal pages
e27ef9c fix(security): strictly validate invitation tokens and prevent malformed redirects
40ace77 fix(auth): strictly gate demo mode and remove public preview card in production
2b2a1e5 chore(pkg): update package metadata, add MIT license, and refresh .env.example
d5599e1 fix(clients): remove unused error parameter in client query catch block
c54f91f (origin/main) chore: checkpoint
23b9c6d chore(git): harden gitignore against env files and add pre-push QA audits
51e33e6 fix(next16): remove blocking Date.now() during prerender
f9d4c47 chore(uploads): dev tooling, synthetic fixtures, QA reports, and ADR-0008
05b5285 feat(ui): accountant bills tab and shop owner upload portal
811347f feat(uploads): direct signed uploads, sniffing, queue, and queries
acf5092 feat(db): upload quota, stale cleanup, and confirmation RPCs
7a9a84a chore(uploads): contracts
c814a80 feat(clients): client management for accountants
63b4844 chore(clients): contracts
5e206d9 feat(landing): add log in and create account links
c0fb537 docs(auth): record route map, ADRs, QA reviews, and smoke test results
bbc9a89 test(auth): add pgTAP invites tests, session, redirect, signup, invite, and isolation suites
e6393ca feat(dev): add dev-invite generator, fake dev users, and supabase configuration
5c4ba37 feat(auth): implement public auth screens, legal pages, and role shells
901ff29 feat(auth): implement session context, role guards, proxy route protection, and schemas
1322129 feat(db): add client_invites table, security-definer RPCs, and domain schemas
```

---

## 6. Sensitive File & Secret Tracking Check

Total tracked files (`(git ls-files).Count`): `277`

### 6.1 Tracked `.env*` Files

Command: `git ls-files | Where-Object { $_ -match '(^|/)\.env' }`
```text
.env.example
```

- Only `.env.example` is tracked in `HEAD`. It contains local loopback defaults (`http://localhost:3000`, `http://127.0.0.1:54321`), placeholder external example URL (`# GST_API_URL=https://api.example.com/gst`), and the public Supabase CLI local Docker demo keys (`iss: "supabase-demo"`).
- History check (`git log --all --stat -- "*.env*" ".env*"`): only `.env.example` appears across commits `cb4cc1b`, `1e77cda`, `e6393ca`, and `2b2a1e5`. No `.env`, `.env.local`, or `.env.production` file has ever been committed.
- `.env.local` exists on disk (containing local config keys including `VERCEL_OIDC_TOKEN`) and is excluded from tracking.

### 6.2 `eval/private`, Real Bills, Invoice Images/PDFs, API Keys & Tokens

1. **`eval/private`:**
   - Not present in `git ls-files`, not present in `git log --all`, and not present on disk.
2. **Tracked Images, PDFs, JSONs, and Bill Fixtures:**
   Command: `git ls-files | Where-Object { $_ -match 'eval|private|secret|key|cert|pem|pfx|p12|id_rsa|invoice|bill|pdf|png|jpg|jpeg|webp|xlsx|xls|csv|json|ico|svg' }`
   ```text
   docs/qa/agent1-secrets-audit.md
   package-lock.json
   package.json
   public/file.svg
   public/globe.svg
   public/next.svg
   public/vercel.svg
   public/window.svg
   scripts/generate-fake-bills.mjs
   src/app/(app)/app/clients/[id]/bills/error.tsx
   src/app/(app)/app/clients/[id]/bills/loading.tsx
   src/app/(app)/app/clients/[id]/bills/page.tsx
   src/app/(portal)/portal/bills/error.tsx
   src/app/(portal)/portal/bills/loading.tsx
   src/app/(portal)/portal/bills/page.tsx
   src/app/favicon.ico
   src/app/icon.tsx
   src/components/uploads/EmptyBillsState.tsx
   src/lib/adapters/bill-source.ts
   supabase/fixtures/bills/fake_invoice_1.png
   supabase/fixtures/bills/fake_invoice_2.jpg
   supabase/fixtures/bills/fake_invoice_3.pdf
   supabase/fixtures/clients.fake.json
   supabase/fixtures/fake-dev-users.json
   supabase/fixtures/fake-tenants.json
   tsconfig.json
   vercel.json
   ```
   - `supabase/fixtures/bills/fake_invoice_1.png`, `fake_invoice_2.jpg`, and `fake_invoice_3.pdf` are synthetic fixtures programmatically generated by `scripts/generate-fake-bills.mjs`, watermarked with `SAMPLE FAKE BILL FOR TESTING ONLY` / `*** FAKE SAMPLE ***` / `DO NOT FILE WITH GSTN`.
   - `supabase/fixtures/clients.fake.json`, `fake-dev-users.json`, and `fake-tenants.json` contain strictly synthetic `[FAKE]` entities, `@fake-test.local` addresses, and mock test credentials (`FakePassword123!`).
   - Zero real bills, customer invoices, or real taxpayer PII are tracked.
3. **API Keys & Tokens across Tracked Source Files:**
   Command: `git grep -o -E "eyJ[A-Za-z0-9._-]+" -- src/ scripts/ supabase/ .env.example | Sort-Object -Unique`
   ```text
   .env.example:eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0
   .env.example:eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU
   scripts/dev-invite.mjs:eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU
   scripts/dev-upload.mjs:eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU
   scripts/seed-clients.mjs:eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU
   scripts/smoke-test.mjs:eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0
   scripts/smoke-test.mjs:eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU
   src/lib/env.ts:eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.placeholderKey
   src/lib/uploads/cleanup.ts:eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU
   ```
   - No live API keys (`sk_live_`, `AIza`, `ghp_`, `AKIA`, PEM private keys) or real tokens appear anywhere in `src/`, `scripts/`, `supabase/`, or `.env.example`.
   - `supabase/config.toml` references external secrets strictly via `env(...)` placeholders.
   - Note on prior git history: commit `c54f91f` (already pushed to `origin/main`) recorded `.vercel/project.json` project/org identifiers and decoded `VERCEL_OIDC_TOKEN` claim metadata (not the raw JWT) inside prior `docs/qa/audit-git.md` and `docs/qa/audit-extraction.md`.

### 6.3 `SUPABASE_SERVICE_ROLE_KEY` Isolation in Client Code

Command: `git grep -n "SUPABASE_SERVICE_ROLE_KEY"` (in `src/` and `scripts/`):
- `src/lib/env.ts` (lines 17, 56–57, 74–75): `SUPABASE_SERVICE_ROLE_KEY: isServer ? process.env.SUPABASE_SERVICE_ROLE_KEY : undefined` where `isServer = typeof window === 'undefined'`.
- `src/lib/supabase/admin.ts` (line 1): `import 'server-only';` — read-only check confirms only `src/app/(auth)/signup/actions.ts` (`'use server'`), `src/lib/uploads/cleanup.ts` (dynamic import), and `src/tests/auth/signup.test.ts` (Vitest mock) reference it.
- `src/lib/supabase/browser.ts` uses only `env.NEXT_PUBLIC_SUPABASE_URL` and `env.NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- `src/app/(auth)/login/page.tsx` is a `'use client'` page that imports `{ env } from '@/lib/env'` solely to check `env.isDemoMode`. Because `SUPABASE_SERVICE_ROLE_KEY` lacks the `NEXT_PUBLIC_` prefix and is gated on `isServer`, Next.js does not inline it into client bundles.
- Checking all 23 `'use client'` files in `src/app/` and `src/components/`, `src/components/`, and `src/lib/uploads/client/`: **0 imports** of `supabase/admin`, `supabase/server`, `uploads/cleanup`, or `SUPABASE_SERVICE_ROLE_KEY`.
- Minor hygiene observation: `src/lib/uploads/cleanup.ts` lacks `import 'server-only';` and contains a CLI fallback to the local `supabase-demo` `service_role` key (`lines 47–49`). It is currently only imported by `scripts/cleanup-uploads.mjs` and `src/tests/uploads/access-isolation.test.ts` (not by any Next.js route or client module).

### 6.4 `.gitignore` Effectiveness Check (`.env.local`, `.vercel`, `eval/private`)

Command: `git check-ignore -v`
```text
.gitignore:52:.env*	.env.local
.gitignore:52:.env*	.env
.gitignore:52:.env*	.env.production
.gitignore:52:.env*	.env.development.local
.gitignore:51:.vercel	.vercel
.gitignore:51:.vercel	.vercel/project.json
.gitignore:52:.env*	.env.example
```
(`git check-ignore -v eval/private` produced no match / exited non-zero.)

- **`.env.local`:** On disk and **effectively ignored** (`git check-ignore` matches `.gitignore:52:.env*`; also covered by lines 22–24 and `supabase/.gitignore` lines 7–8).
- **`.vercel`:** On disk (`.vercel/project.json`, `.vercel/README.txt`) and **effectively ignored** (`git check-ignore` matches `.gitignore:51:.vercel`; also covered on line 45).
- **`.gitignore` Ordering Bug (Low Severity):** `.gitignore` defines `!.env.example` on line 25, `.vercel` on line 45, and then repeats `.vercel` (line 51) and `.env*` (line 52) at the bottom. Because `.env*` on line 52 comes *after* `!.env.example` on line 25, Git treats `.env.example` as ignored (`git check-ignore -v .env.example` -> `.gitignore:52:.env*`). `.env.example` remains tracked only because it is already in the index, but removing or reordering lines 51–52 (or repeating `!.env.example` after `.env*`) would prevent future untracked `.env.example` issues.
- **`eval/private` Coverage Gap (Low Severity):** `.gitignore` has no rule for `eval/private` (or `eval/`). Adding `eval/private/` to `.gitignore` is recommended before storing any private evaluation datasets locally.
