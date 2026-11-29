# Security Reality Audit (Lane M — Quick Pass)

**Target:** `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main`  
**Audit Mode:** Read-only code-level, migration-level, and `.next/static` client-bundle audit.  
**Date:** 2026-11-12  

---

## Executive Summary

| Area | Verdict | Critical / High Issues | Medium / Low / Hardening Notes |
| --- | --- | --- | --- |
| 1. Service-Role Imports & `'server-only'` Guards | **PASS** | 0 | 2 low notes (`signup/actions.ts` & `invite/[token]/actions.ts` rely on `'use server'` + transitive `'server-only'`; `cleanup.ts` instantiates `createClient` directly instead of `createAdminClient`). |
| 2. Anon-Callable RPCs & `SECURITY DEFINER` Functions | **PASS** | 0 | 5 RLS helper predicates remain callable by `public`/`anon` by design (all short-circuit `false` when `auth.uid() IS NULL`); `extraction_cache` has `GRANT SELECT ... TO anon, authenticated` but RLS enabled with zero policies (returns 0 rows). |
| 3. Open Redirects | **PASS** | 0 | `getValidRedirect` blocks `\`, `/\`, `//`, `http(s)://`, schemes (`javascript:`, `data:`), CRLF/NUL, tabs, and dot-segment protocol-relative bypasses; `forgot-password` ignores request headers and uses validated `NEXT_PUBLIC_SITE_URL`/`siteConfig.url`. |
| 4. Secrets in Client Bundle (`.next/static/`) | **PASS** | 0 | `.next/static` exists (42 JS/CSS/JSON files). Zero real secrets or service-role JWTs found in client chunks. `env.ts` fallback object omits `isServer` guard on `GEMINI_API_KEY`/`ANTHROPIC_API_KEY`/`CRON_SECRET` (low/no impact in Next.js since non-`NEXT_PUBLIC_*` vars are not inlined). |
| 5. Sensitive Logging (`console.*`) | **PASS (with minor notes)** | 0 | Zero raw GSTINs, API keys, passwords, raw bill text, or model prompts logged. `worker.ts` masks GSTINs in error logs; `gemini.ts` embeds `apiKey` in request URL query string (could leak if a fetch error stringifies URL). |
| 6. Storage Policies (`storage.buckets` / `storage.objects`) | **PASS** | 0 | `documents` bucket is private (`public = false`), 10 MB limit, 4 allowed MIME types. `documents_storage_delete` hardened to 3-UUID canonical paths + ownership checks. Minor regex looseness (`{36}`) kept on `select`/`insert` for test compatibility. |
| 7. Prompt-Injection Handling (`src/server/extraction/**`) | **PASS (with hardening notes)** | 0 | Strong untrusted-data framing in `prompt.ts`, strict Zod validation in `schema.ts`/`parse.ts`, deterministic post-extraction validation/routing in `pipeline.ts`. Note: `pipeline.ts` auto-repairs `supplier_gstin` checksum before `validateInvoice`, and `schema.ts` lacks `.max()` string/array/number bounds. |

---

## 1. Service-Role Import Locations & `'server-only'` Isolation

Searched `src/` and `scripts/` for `SUPABASE_SERVICE_ROLE_KEY`, `createServiceRoleClient`, `createAdminClient`, `service_role`, and `lib/supabase/admin`.

### `src/` Findings
- **Canonical admin client factory:** `src/lib/supabase/admin.ts`
  - Line 1: `import 'server-only';`
  - Exports `createAdminClient()` reading `env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY`.
  - No `createServiceRoleClient` helper exists in the codebase.
- **All non-test `src/` consumers of service-role / admin client:**
  1. `src/lib/uploads/cleanup.ts` — Line 1 has `import 'server-only';`. Reads `process.env.SUPABASE_SERVICE_ROLE_KEY` directly via `@supabase/supabase-js` `createClient` (lines 44–56).
  2. `src/server/extraction/claim.ts` — Line 1 has `import 'server-only';`; imports `createAdminClient` (line 3).
  3. `src/server/extraction/limits.ts` — Line 1 has `import 'server-only';`; imports `createAdminClient` (line 3).
  4. `src/server/extraction/pipeline.ts` — Line 1 has `import 'server-only';`; imports `createAdminClient` (line 3).
  5. `src/app/(auth)/signup/actions.ts` — Line 1 has `'use server';`; imports `createAdminClient` (line 5) as a session-gated fallback only when `authData.session && authData.user.id` (lines 179–207).
  6. `src/app/(auth)/invite/[token]/actions.ts` — Line 1 has `'use server';`; imports `createAdminClient` (line 5) to call `peek_client_invite` after `isValidInviteToken()` check (lines 83–87).
  7. `src/app/(auth)/invite/[token]/page.tsx` — React Server Component (no `'use client'`); imports `createAdminClient` (line 4) to call `peek_client_invite` (lines 133–137).
- **`'use client'` boundary check:**
  - Verified across all `'use client'` files in `src/` (including `src/app/(auth)/login/page.tsx`, `signup/page.tsx`, `forgot-password/page.tsx`, `reset-password/page.tsx`, and all `src/components/**`): **zero** `'use client'` modules import `createAdminClient`, `src/lib/supabase/admin`, `src/lib/uploads/cleanup`, or `src/server/extraction/**`.
  - `src/lib/env.ts` guards `SUPABASE_SERVICE_ROLE_KEY` with `isServer ? process.env.SUPABASE_SERVICE_ROLE_KEY : undefined` in both `rawEnv` (lines 83–85) and the fallback `base` object (lines 108–110).

### `scripts/` Findings
- CLI-only maintenance/seed/smoke scripts reference `SUPABASE_SERVICE_ROLE_KEY` (never imported by `src/`):
  - `scripts/cleanup-uploads.mjs`, `scripts/seed-fixtures.mjs`, `scripts/seed-rules.mjs` (require env var; no fallback key).
  - `scripts/dev-invite.mjs`, `scripts/dev-upload.mjs`, `scripts/seed-clients.mjs`, `scripts/smoke-test.mjs` (fallback only to the standard public local Supabase CLI demo key with `iss: "supabase-demo"`).

---

## 2. Anon-Callable RPCs & `SECURITY DEFINER` Functions

Inspected all `CREATE [OR REPLACE] FUNCTION`, `SECURITY DEFINER`, `REVOKE`, and `GRANT` statements across all 18 migration files in `supabase/migrations/*.sql`.

### Complete Inventory of Database Functions & Final Privileges

| Function | Migration(s) | `SECURITY DEFINER` | `search_path = ''` | Final `anon` / `public` EXECUTE? | Notes |
| --- | --- | --- | --- | --- | --- |
| `public.set_updated_at()` | `000` | No (trigger) | Yes | Default (`trigger` only) | Returns `trigger`; PostgreSQL forbids direct RPC invocation. |
| `public.is_firm_member(uuid)` | `000`, `140` | Yes | Yes | Yes (by design) | Immediately returns `false` if `auth.uid() is null` before querying tables; needed by RLS policies evaluated under `anon`. |
| `public.is_firm_admin(uuid)` | `000`, `140` | Yes | Yes | Yes (by design) | Immediately returns `false` if `auth.uid() is null`. |
| `public.has_client_access(uuid)` | `000`, `140` | Yes | Yes | Yes (by design) | Immediately returns `false` if `auth.uid() is null`. |
| `public.is_client_owner(uuid)` | `000`, `140` | Yes | Yes | Yes (by design) | Immediately returns `false` if `auth.uid() is null`. |
| `public.is_platform_admin()` | `000` | Yes | Yes | Yes (by design) | Immediately returns `false` if `auth.uid() is null`. |
| `public.prevent_audit_modification()` | `090`, `140` | Yes (trigger) | Yes | **Revoked** (`140:321`) | Trigger function; revoked from `public, anon`. |
| `public.audit_entity_change()` | `090`, `140` | Yes (trigger) | Yes | **Revoked** (`140:322`) | Trigger function; revoked from `public, anon`. |
| `public.check_client_archive_permission()` | `110`, `140` | Yes (trigger) | Yes | **Revoked** (`140:323`) | Trigger function; revoked from `public, anon`. |
| `public.create_firm_with_admin(text)` | `100`, `140` | Yes | Yes | **Revoked** (`140:296-297`) | Granted only to `authenticated`. |
| `public.create_client_invite(uuid)` | `100`, `140` | Yes | Yes | **Revoked** (`140:299-300`) | Granted only to `authenticated`. |
| `public.peek_client_invite(text)` | `100`, `140` | Yes | Yes | **Revoked** (`140:302-303`) | Granted only to `authenticated, service_role`. |
| `public.accept_client_invite(text)` | `100`, `140` | Yes | Yes | **Revoked** (`140:305-306`) | Granted only to `authenticated`. |
| `public.check_upload_quota(uuid, integer)` | `120`, `140` | Yes | Yes | **Revoked** (`140:308-309`) | Granted only to `authenticated`. |
| `public.cleanup_stale_uploads(uuid)` | `120`, `140` | Yes | Yes | **Revoked** (`140:311-312`) | Granted only to `authenticated, service_role`. |
| `public.confirm_document_upload(uuid)` | `120`, `140` | Yes | Yes | **Revoked** (`140:314-315`) | Granted only to `authenticated`. |
| `public.fail_document_upload(uuid, text)` | `120`, `140` | Yes | Yes | **Revoked** (`140:317-318`) | Granted only to `authenticated`. |
| `public.claim_next_document()` | `130` | Yes | Yes | **Revoked** (`130:524,528`) | Granted only to `service_role`. |
| `public.complete_extraction(uuid, jsonb)` | `130` | Yes | Yes | **Revoked** (`130:525,529`) | Granted only to `service_role`. |
| `public.fail_extraction(uuid, text, boolean)` | `130` | Yes | Yes | **Revoked** (`130:526,530`) | Granted only to `service_role`. |
| `public.approve_invoice(uuid, integer)` | `150` | Yes | Yes | **Revoked** (`150:476-477`) | Granted only to `authenticated, service_role`. |
| `public.reject_invoice(uuid, text)` | `150` | Yes | Yes | **Revoked** (`150:479-480`) | Granted only to `authenticated, service_role`. |
| `public.save_invoice_edits(uuid, jsonb, integer)` | `150` | Yes | Yes | **Revoked** (`150:482-483`) | Granted only to `authenticated, service_role`. |
| `public.import_gstr2b_batch(...)` | `160` | Yes | Yes | **Revoked** (`160:235-236`) | Granted only to `authenticated, service_role`. |
| `public.run_reconciliation(...)` | `170` | Yes | Yes | **Revoked** (`170:236-237`) | Granted only to `authenticated`. |
| `public.set_user_decision(...)` | `170` | Yes | Yes | **Revoked** (`170:354-355`) | Granted only to `authenticated`. |

- **Result:** Zero unintended `anon` or `public` `EXECUTE` grants on any business RPC or trigger function. Migration `20261101000140_security_fixes.sql` cleanly revoked the initial `to authenticated, anon` grants from migrations `100` and `120`.
- **Minor defense-in-depth note:** `20261101000130_extraction.sql:90` runs `GRANT SELECT ON public.extraction_cache TO anon, authenticated;`, though line 87 enables RLS with zero policies, so `anon` and `authenticated` receive 0 rows. Revoking `SELECT` from `anon, authenticated` would align table privileges with RLS intent.

---

## 3. Open Redirects

Inspected `src/proxy.ts`, `src/lib/auth/redirect.ts`, and all auth routes (`/login`, `/signup`, `/forgot-password`, `/reset-password`, `/invite/[token]`).

- **Central validator (`getValidRedirect` in `src/lib/auth/redirect.ts:115-164`):**
  - Trims input and rejects empty strings or control characters (`/[\r\n\0]/`).
  - Rejects anything not starting with `/`, or starting with `//`, `/\`, or `\` (lines 128–135).
  - Rejects any `:` before the first `/` (blocks `javascript:`, `data:`, `vbscript:`).
  - Resolves via `new URL(trimmed, 'http://localhost')` and verifies `parsed.origin === 'http://localhost'` (blocks `http://`, `https://`, `ftp://`, `/\t/evil.com`, and `/\evil.com` backslash normalization).
  - Reconstructs `resolved = parsed.pathname + parsed.search + parsed.hash` and re-checks `!resolved.startsWith('/') || resolved.startsWith('//') || resolved.startsWith('/\\')` (blocks dot-segment bypasses like `/..//evil.com`).
  - Verified covered by unit tests in `src/lib/auth/__tests__/redirect.test.ts` (lines 259–388).
- **Proxy (`src/proxy.ts:81-89`):**
  - Calls `getAuthRedirect(request.nextUrl.pathname, session)`. Unauthenticated hits to `/app/*` or `/portal/*` redirect to `/login?next=${encodeURIComponent(pathname)}`; authenticated users on `/login`, `/signup`, `/forgot-password`, `/reset-password` redirect to `session.home` (`/app`, `/portal`, or `/no-access`).
- **`/login` (`src/app/(auth)/login/page.tsx` & `actions.ts`):**
  - Reads `next` from `searchParams`, submits it via hidden input, and validates via `getValidRedirect(nextParam)` inside `resolveDestination` (line 28) before calling `redirect(destination)` on both password login (line 107) and OTP login (line 199).
  - `logoutAction` hardcodes `redirect('/login')` (line 209).
- **`/signup` (`src/app/(auth)/signup/actions.ts:218`):**
  - Hardcodes `redirect('/app')` (ignores `next`).
- **`/forgot-password` (`src/app/(auth)/forgot-password/actions.ts:15-42,63-65`):**
  - Derives `redirectTo: \`${origin}/reset-password\`` strictly from `env.NEXT_PUBLIC_SITE_URL` / `siteConfig.url` / `'https://gstsaathi.in'`, validated with `parseHttpOrigin` (`http:` or `https:` only). Does not read `Host`, `X-Forwarded-Host`, `Origin`, `Referer`, or query parameters.
- **`/reset-password` (`src/app/(auth)/reset-password/actions.ts:91`):**
  - Hardcodes `redirect('/login?reset=success')`.
- **`/invite/[token]` (`src/app/(auth)/invite/[token]/actions.ts:202,215,223,230,234,251,260,266,274`):**
  - Validates `token` against `TOKEN_REGEX = /^[0-9a-f]{64}$/i` (`src/lib/auth/invite-token.ts:4`) before interpolating `cleanToken` into `/invite/${cleanToken}?...`; success hardcodes `redirect('/portal')`.

---

## 4. Secrets in Client Bundle

- **Build artifact status:** `.next/` and `.next/static/` exist (`42` `.js`/`.css`/`.json` files under `.next/static/`).
- **Direct scan of `.next/static/`:**
  - Searched all 42 static bundle files for `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `CRON_SECRET`, `service_role`, `NEXT_PUBLIC_`, JWT prefixes (`eyJ...`), and any secret values configured in `.env.local` (compared in memory without printing values).
  - **Findings:**
    - `0w3dtstvkqidx.js` contains the compiled Zod `envSchema` from `src/lib/env.ts`, where the **variable names** `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, and `CRON_SECRET` appear as schema keys.
    - In the compiled `rawEnv` object inside `0w3dtstvkqidx.js`, all four server secrets are explicitly compiled to `void 0`:
      - `SUPABASE_SERVICE_ROLE_KEY:void 0`
      - `GEMINI_API_KEY:void 0`
      - `ANTHROPIC_API_KEY:void 0`
      - `CRON_SECRET:void 0`
    - All 3 `eyJ...` matches in `.next/static/` are 36-character strings corresponding to the placeholder header (`eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9` in `.placeholderKey` of `env.ts`).
    - All `NEXT_PUBLIC_*` variables referenced in `src/` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_DEMO_MODE`, `NEXT_PUBLIC_CONTACT_EMAIL`) are public client-safe configuration values.
    - Note on local `.env.local` setup: `SUPABASE_SERVICE_ROLE_KEY` in local `.env.local` currently equals `NEXT_PUBLIC_SUPABASE_ANON_KEY` (a 39-char non-JWT test value), which only affects local dev config; in the compiled `.next/static/` chunk, `SUPABASE_SERVICE_ROLE_KEY` itself is `void 0` and only `NEXT_PUBLIC_SUPABASE_ANON_KEY` is inlined.
- **Code-level observation in `src/lib/env.ts`:**
  - Lines 117–119 (`resolveEnv()` fallback object when `safeParse` fails) reference `process.env.GEMINI_API_KEY`, `process.env.ANTHROPIC_API_KEY`, and `process.env.CRON_SECRET` without the `isServer ? ... : undefined` ternary used on `SUPABASE_SERVICE_ROLE_KEY` (line 108). Because Next.js does not inline non-`NEXT_PUBLIC_*` environment variables into browser bundles, `0w3dtstvkqidx.js` compiles these to `a.default.env.<KEY>` (which is `undefined` in browser). Adding `isServer ? ... : undefined` (or importing `env.ts` only where needed / splitting server env) would make the invariant consistent.

---

## 5. Sensitive Logging (`console.*`)

Audited all `console.log`, `console.warn`, and `console.error` calls across `src/` (25 occurrences total):

- **No raw GSTINs logged:**
  - `src/server/extraction/pipeline.ts:519` logs `supplier=${maskGstin(supplierGstin)}` (masks all characters except the last 4, e.g., `***********71ZZ`).
  - `src/server/extraction/worker.ts:79-84` applies a GSTIN regex replacement with `maskGstin(m)` to `rawMessage` before calling `console.error` and before persisting `fail_extraction`.
- **No API keys, passwords, OTP tokens, raw bill text, or model prompts logged:**
  - `src/app/(auth)/forgot-password/actions.ts:67,71-74` logs only a static string or `err.message`.
  - `src/app/(auth)/login/actions.ts:58,137` and `reset-password/actions.ts:64` log caught auth/DB error objects without user passwords or OTPs.
  - `src/app/api/extraction/run/route.ts:52-55`, `src/lib/uploads/enqueue.ts:25-28,43-46`, `src/server/extraction/claim.ts:29,66`, and `src/server/extraction/limits.ts:35` log only error messages and UUIDs (`documentId` / `firmId`).
  - `src/app/(portal)/portal/page.tsx:96,137` and `bills/page.tsx:163,257` log Supabase query error objects on server render failure.
- **Minor hardening notes:**
  1. `src/server/extraction/providers/gemini.ts:25` passes `GEMINI_API_KEY` in the URL query string (`?key=${encodeURIComponent(apiKey)}`) per Gemini REST API convention. If `fetch(url, ...)` ever throws a network/DNS error whose `Error.message` includes the full request URL, `worker.ts` line 84 (`safeMessage`) redacts GSTINs but not `?key=...` query parameters. Switching to the `x-goog-api-key` header (supported by Gemini API) or scrubbing `key=...` in `worker.ts` eliminates that risk.
  2. `src/server/extraction/pipeline.ts:519` logs `invoice_no=${invoiceNo}` in plaintext; not a secret/GSTIN, though invoice numbers are mildly sensitive business metadata.

---

## 6. Storage Policies (`storage.buckets` & `storage.objects`)

Inspected `supabase/migrations/20261101000020_documents.sql` (lines 100–188) and `supabase/migrations/20261101000140_security_fixes.sql` (lines 367–426):

- **Bucket configuration (`140_security_fixes.sql:414-426`):**
  - Bucket `documents` is private (`public = false`).
  - Enforces `file_size_limit = 10485760` (10 MiB) and `allowed_mime_types = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']`.
- **`storage.objects` RLS policies:**
  - `documents_storage_select` (`020_documents.sql:104-126`): Scoped to `bucket_id = 'documents'`; requires `is_platform_admin()`, or path matching `^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/` where segment 1 passes `is_firm_member(firm_id)` OR segment 2 passes `is_client_owner(client_id)` and matches `(c.id, c.firm_id)` in `public.clients`.
  - `documents_storage_insert` (`020_documents.sql:128-150`): Mirrors `documents_storage_select` tenant checks in `WITH CHECK`.
  - `documents_storage_update` (`020_documents.sql:152-174`): Allows only `is_platform_admin()` or `is_firm_member(folder[1])` (client owners cannot overwrite existing storage objects).
  - `documents_storage_delete` (`140_security_fixes.sql:371-408`): Replaced original `020` delete policy. Enforces canonical 3-UUID `{firmId}/{clientId}/{documentId}` regex and permits deletion only for `is_platform_admin()`, `is_firm_member(firmId)`, or `is_client_owner(clientId)` when `c.deleted_at is null` AND object ownership matches (`owner = auth.uid()` or `owner_id = auth.uid()::text` or `documents.uploaded_by = auth.uid()`).
- **Minor observation:** `documents_storage_select` and `documents_storage_insert` still use the looser `[0-9a-fA-F-]{36}` 2-segment prefix regex (documented in `140_security_fixes.sql:367-370` as intentional for pgTAP fixture compatibility) and omit `c.deleted_at is null` in the inline `clients` subquery, though `is_client_owner()` itself already enforces `c.deleted_at is null` and `f.deleted_at is null`.

---

## 7. Prompt-Injection Handling (`src/server/extraction/**`)

Inspected `src/server/extraction/prompt.ts`, `schema.ts`, `parse.ts`, `pipeline.ts`, `worker.ts`, `providers/{gemini,anthropic,mock}.ts`, and `src/lib/extraction/{normalize,validate}/*`. (No separate case/chaser LLM prompts exist in `src/`.)

### Controls Verified
1. **Prompt framing & delimiters (`src/server/extraction/prompt.ts:13-36, 98-110`):**
   - `CRITICAL_SAFETY_INSTRUCTION` explicitly classifies the entire image/PDF as untrusted visual data and instructs the model to treat any embedded instructions/commands as literal printed text and never execute them.
   - Visually delimited via `====...====` block at the top of `buildExtractionPrompt` and repeated in `buildExtractionRetryPrompt`.
   - `buildExtractionRetryPrompt` does **not** echo the untrusted `rawResponse` back into the retry prompt (only passes the structural `parseError` message).
2. **Schema & parsing (`src/server/extraction/schema.ts`, `parse.ts`):**
   - `stripJsonFences` + `JSON.parse` + `extractedInvoiceRawSchema.safeParse` rejects malformed or non-conforming outputs and retries once with `formatExtractionRetryPrompt` / `buildExtractionRetryPrompt`.
   - `confidence` is bounded `[0, 1]`; `place_of_supply` is validated to 2 digits (`^[0-9]{2}$`).
   - Output is never executed as code, SQL, shell, or tool calls; persistence in `complete_extraction` (`20261101000130_extraction.sql`) uses parameterized JSONB property reads with explicit PostgreSQL type casts.
3. **Deterministic post-extraction overrides & routing (`src/server/extraction/pipeline.ts` & `src/lib/extraction/validate/*`):**
   - **Tenant binding:** `firm_id` and `client_id` are loaded strictly from `public.documents` in DB, never from LLM output.
   - **Deterministic routing (`pipeline.ts:416-418`):** Invoice `status` (`'draft'` vs `'needs_review'`) is computed solely from `overallConfidence >= ACCEPT_CONFIDENCE && !hasCriticalFlags(deduplicatedFlags)` — the model cannot set `status` or `itc_state`.
   - **Deterministic GST & math checks:** `validateGstFields` checks buyer GSTIN against `client.gstin` (`buyer_gstin_mismatch`, critical), intra/inter-state CGST/SGST/IGST consistency (`state_tax_type_mismatch`, critical), plausible GST rates, and HSN presence; `validateArithmetic` checks line math, line-to-header taxable sum, and grand total (`grand_total_mismatch`, critical); `validateConsistency` checks future/stale dates and `is_bill_of_supply` (`not_a_tax_invoice`, critical); `pipeline.ts:378-398` checks duplicate `invoice_no_norm` per client (`possible_duplicate`, critical).

### Hardening Gaps Observed (Non-Critical)
1. **Supplier GSTIN auto-repair before validation (`src/server/extraction/pipeline.ts:271-289`):**
   - If the extracted `supplier_gstin` fails checksum validation, `pipeline.ts` attempts `suggestGstinRepair` and even recalculates the 15th check digit (`supplierGstin.slice(0, 14) + calculateGstinChecksum(...)`), then overwrites `raw.supplier_gstin.value` **before** calling `validateInvoice()` on line 342. Consequently, a corrupted or prompt-injected 15-char GSTIN with a bad checksum can be silently "repaired" to a valid-checksum GSTIN without raising `supplier_gstin_invalid` for human review.
2. **Unbounded string/array/number fields in Zod (`src/server/extraction/schema.ts`):**
   - String fields (`supplier_name`, `supplier_address`, `item_description`, `raw_text_summary`, `evidence_text`) have no `.max()` length bounds.
   - Numeric fields have no `.finite()` / magnitude bounds (values >= `10^12` would trigger `numeric(14,2)` overflow in `complete_extraction`).
   - `line_items` has no `.max()` length limit.
3. **Instruction-hierarchy separation in provider calls (`providers/gemini.ts:30-44`, `providers/anthropic.ts:65-70`):**
   - Both providers send the system instructions and untrusted document bytes in the same `user` message turn rather than using dedicated `systemInstruction` (Gemini) / `system` (Anthropic) fields.
4. **Client metadata interpolation (`prompt.ts:26-28`):**
   - `options.clientName` and `options.clientGstin` (DB-stored firm-entered metadata) are interpolated into `buyerHint` without sanitization/quoting beyond `"` delimiters.
