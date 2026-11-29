# Security Audit Report — Lane F: Security Quick Scan & Policy Verification

**Project:** GST Saathi  
**Audit Scope:** `src/` (Next.js App Router, Server Actions, Proxy, Auth, Uploads, Env) and `supabase/` (Migrations, RLS, Storage Policies, Auth Config, pgTAP Tests), plus `scripts/` CLI utilities  
**Lane:** Lane F — Security Quick Scan  
**Mode:** READ-ONLY Codebase Audit (No code or config modified; no `.env.local` read or secret values disclosed)  
**Status:** COMPLETE

---

## 1. Executive Summary

This security audit conducted a fresh, code-verified inspection of GST Saathi across six core security domains. While fundamental cryptography, tenant RLS policies, storage bucket privacy (`public = false`), and invite-token handling are well-designed, the scan identified **three High-severity** and **four Medium-severity** security issues — alongside **four Low-severity** and **one Informational** observations — that were previously undocumented or inaccurate in earlier QA notes.

Notably:
- **Resolved since prior notes:** `sendInviteOtpAction` and `verifyAndAcceptInviteAction` in `src/app/(auth)/invite/[token]/actions.ts` now enforce `isValidInviteToken(token)` (`^[0-9a-f]{64}$/i`) before path interpolation in `redirect()`.
- **Newly identified High risks:**
  1. `src/proxy.ts` trusts user-editable `user.user_metadata` (`firm`, `clients`, `home`) to skip `getSessionContext(supabase)` and determine route gating.
  2. `src/app/(auth)/forgot-password/actions.ts` lets unvalidated `origin`, `host`, and `x-forwarded-*` headers override `env.NEXT_PUBLIC_SITE_URL` in password-reset `redirectTo` links.
  3. `supabase/migrations/20261101000120_uploads.sql` defines `check_upload_quota` and `cleanup_stale_uploads` as `SECURITY DEFINER` and grants `EXECUTE` to `anon` without `auth.uid()` or tenancy checks.

### Summary of Posture

| Security Domain | Status | Highest Risk | Key Verified Observations |
| :--- | :--- | :--- | :--- |
| **1. Service-Role & Admin Client Isolation** | **PASS WITH FINDING** | **MEDIUM** | `createAdminClient` guarded by `import 'server-only'` and unused in any `'use client'` bundle (`23` client files). However, `src/lib/uploads/cleanup.ts` lacks `'server-only'`, catches import errors silently, and embeds an unguarded local demo `service_role` JWT fallback. |
| **2. `'server-only'` Boundaries & Action Guards** | **PARTIAL / NEEDS HARDENING** | **HIGH** | All `12` `'use server'` files enforce guards on mutations (except `handleCreatePreviewUrl` relies only on Storage RLS). However, **only `1` file** (`src/lib/supabase/admin.ts`) imports `'server-only'`, and `src/proxy.ts` accepts spoofable `user_metadata` claims before layouts re-verify DB access. |
| **3. Open Redirects & Origin Validation** | **PARTIAL / NEEDS FIX** | **HIGH** | All `22` `redirect()` / `NextResponse.redirect()` calls resolve safely (`getValidRedirect` & `getAuthRedirect` block external origins/schemes). However, `forgotPasswordAction` injects untrusted `origin`/`host` headers into Supabase `resetPasswordForEmail({ redirectTo })` links. |
| **4. Sensitive Data Logging & PII Hygiene** | **PASS** | **INFO** | Zero logging of GSTINs, passwords, API/service-role keys, invite tokens, or raw bill/OCR text in `src/`. Exactly `15` `console.error` calls exist in `src/` (recommend redacting raw `err` objects in auth actions). Local CLI scripts log synthetic `FAKE` fixtures to terminal. |
| **5. Storage Bucket Policies & Upload Pipeline** | **FAIL / NEEDS FIX** | **HIGH / MEDIUM** | `documents` bucket is private (`public = false`) with UUID path regex RLS. However: (a) `check_upload_quota`/`cleanup_stale_uploads` are callable unauthenticated (`anon`); (b) `confirmUpload`/`discardUpload` storage `.remove()` silently fails for staff/owners due to admin-only delete RLS; (c) no bucket size/MIME cap (`50MiB` global limit) and `confirmUpload` skips size/expected-MIME/SHA-256 verification. |
| **6. Invite Token Lifecycle & Demo Mode Guards** | **PASS WITH HARDENING** | **LOW** | 256-bit CSPRNG invite tokens stored solely as SHA-256 hashes with 7-day expiry and `FOR UPDATE` single-use consumption. Minor `anon` RPC grants and missing soft-delete filters remain in SQL. `checkIsDemoMode()` strictly enforces `NODE_ENV !== 'production' && NEXT_PUBLIC_DEMO_MODE === 'true'`. |

---

## 2. Audit Scope & Verification Inventory

All file counts, symbol usages, and line numbers were verified directly against the current repository state:
- **Server Actions (`'use server'`):** `12` unique files (`8` module-level action files + `4` inline RSC closures in `src/app/(app)/app/layout.tsx:24`, `src/app/(app)/app/clients/[id]/bills/page.tsx:83`, `src/app/(portal)/portal/layout.tsx:11`, `src/app/no-access/page.tsx:9`).
- **Client Components (`'use client'`):** `23` unique files.
- **Compile-time Server Boundary (`'server-only'`):** `1` unique file (`src/lib/supabase/admin.ts:1`).
- **Redirect Calls (`redirect(` / `NextResponse.redirect`):** `22` call sites across `src/` (`21` `redirect()`, `1` `NextResponse.redirect()`).
- **Console Statements in `src/`:** `15` calls (`console.error` only; zero `console.log/warn/info/debug`).
- **Cache Directives (`'use cache'`):** `0` files (`next.config.ts:5` enables `cacheComponents: true`; auth-gated layouts call `await connection()`).
- **Database Migrations & pgTAP Suites:** `13` migrations (`20261101000000`–`20261101000120`) and `6` pgTAP suites totaling `301` assertions (`30 + 54 + 38 + 73 + 60 + 46`).

---

## 3. Findings Register

| ID | Severity | Area | Location | Summary |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-01** | **HIGH** | Proxy / Auth Boundary | `src/proxy.ts:72-101` | Proxy trusts user-editable `user_metadata` (`firm`, `clients`, `home`) and skips DB session resolution (`getSessionContext`). |
| **SEC-02** | **HIGH** | Auth / Origin Injection | `src/app/(auth)/forgot-password/actions.ts:29-50`, `supabase/config.toml:164` | Untrusted `origin`/`host`/`x-forwarded-*` headers override `NEXT_PUBLIC_SITE_URL` in password-reset `redirectTo`. |
| **SEC-03** | **HIGH** | Database RPC AuthZ | `supabase/migrations/20261101000120_uploads.sql:16-73, 235-236` | `SECURITY DEFINER` RPCs `check_upload_quota` & `cleanup_stale_uploads` lack `auth.uid()`/tenancy checks and are granted to `anon`. |
| **SEC-04** | **MEDIUM** | Upload Storage & RLS Mismatch | `src/lib/uploads/actions.ts:306,421-425,511-529,578-592`, `20261101000020_documents.sql:76-94,176-188` | Storage `DELETE` & DB `DELETE`/`UPDATE` RLS blocks staff/owners, causing orphaned malicious/cancelled blobs and broken owner soft-delete. |
| **SEC-05** | **MEDIUM** | Upload Verification & Limits | `20261101000020_documents.sql:100-102`, `supabase/config.toml:119`, `src/lib/uploads/actions.ts:137-207,395-438`, `queries.ts:180-218` | Bucket lacks size/MIME caps (50 MiB global limit); `confirmUpload` omits size, expected-MIME, and SHA-256 verification; quota check is non-atomic. |
| **SEC-06** | **MEDIUM** | Admin Key Fallback | `src/lib/uploads/cleanup.ts:28-61`, `scripts/*.mjs` | `cleanup.ts` silently catches admin-client errors and falls back to a hardcoded local demo `service_role` JWT without `NODE_ENV !== 'production'` or `'server-only'`. |
| **SEC-07** | **MEDIUM** | Server-Only Boundaries | `src/lib/supabase/server.ts`, `src/lib/uploads/{cleanup,queries}.ts`, `src/lib/clients/queries.ts`, `src/lib/auth/*` | Only `1` module imports `'server-only'`; server modules using dynamic `next/headers` (`cleanup.ts`, `dev-mock.ts`, `session.ts`) lack build-time isolation. |
| **SEC-08** | **LOW** | Signup Fallback Edge Case | `src/app/(auth)/signup/actions.ts:169-215` | Admin-client fallback provisions firm/admin without checking `authData.session` (relevant if email confirmations are enabled and RPC fails). |
| **SEC-09** | **LOW** | Soft-Delete RLS Gap | `supabase/migrations/20261101000000_base.sql:48-145` | `is_firm_member`, `is_firm_admin`, `has_client_access`, and `is_client_owner` do not check `deleted_at is null`. |
| **SEC-10** | **LOW** | Invite RPC Grants & Peeks | `supabase/migrations/20261101000100_invites.sql:150-183,234-237`, `src/app/(auth)/invite/[token]/page.tsx:60` | Excess `EXECUTE` grants to `anon` on admin/auth RPCs; `peek_client_invite` skips `deleted_at` joins, returns internal UUIDs, and is case-sensitive from `InvitePage`. |
| **SEC-11** | **LOW** | Redirect Validation Hygiene | `src/lib/auth/redirect.ts:113-146`, `src/app/(auth)/login/actions.ts:48-56`, `reset-password/actions.ts:60-66` | Unused `validateRedirectUrl()` duplicates `getValidRedirect()` and has dead colon check; `resolveDestination` delegates cross-portal `next` checks downstream. |
| **SEC-12** | **INFO** | Logging & Demo Mode Ops | `src/` (`15` `console.error`), `scripts/`, `src/lib/env.ts`, `src/lib/auth/dev-mock.ts`, `next.config.ts:5` | Safe logging & strict demo-mode gating (`NODE_ENV !== 'production' && NEXT_PUBLIC_DEMO_MODE === 'true'`); raw error objects in auth logs & preview-env hygiene noted. |

---

### Detailed Findings

#### SEC-01 [HIGH]: Proxy Trusts User-Editable `user_metadata` for Role & Home Resolution
- **Location:** `src/proxy.ts:72-101`
- **Mechanism:** When a Supabase user cookie is present, `proxy.ts` inspects:
  ```ts
  const metaFirm = (user.app_metadata?.firm || user.user_metadata?.firm) as AuthFirm | undefined;
  const metaClients = (user.app_metadata?.clients || user.user_metadata?.clients) as AuthClient[] | undefined;
  const metaHome = (user.app_metadata?.home || user.user_metadata?.home) as HomeRoute | undefined;
  ```
  If any of those three properties is defined (`line 82`), `proxy.ts` constructs `session` from metadata alone and skips `await getSessionContext(supabase)` (`line 100`).
- **Security Impact:** In Supabase Auth, `user.user_metadata` is writable by the end user at any time via `supabase.auth.updateUser({ data: ... })` (whereas only `service_role` can modify `app_metadata`). Any authenticated user (e.g., an invited SME shop owner or a `/no-access` user) can write `{ firm: { id: '...', name: '...', role: 'admin' }, home: '/app' }` into `user_metadata` to spoof firm membership/admin role at the Next.js proxy perimeter and bypass edge redirects in `getAuthRedirect()`.
- **Mitigating Factor:** Server Component layouts (`src/app/(app)/app/layout.tsx:21`, `src/app/(portal)/portal/layout.tsx:23`), Server Actions (`requireFirmRole`, `requireClientAccess`), and PostgreSQL RLS do **not** read `user_metadata` — they invoke `getSessionContext()` against `firm_members` / `client_access` and database RLS. Nevertheless, edge proxy gating is trivially spoofable.
- **Remediation:** Remove all `user.user_metadata` fallbacks in `src/proxy.ts:72-80`. Read pre-computed claims strictly from `user.app_metadata` (only if managed exclusively by trusted server triggers/Admin API) or always resolve `getSessionContext(supabase)`.

---

#### SEC-02 [HIGH]: Host / Origin Header Injection in Password Reset Emails
- **Location:** `src/app/(auth)/forgot-password/actions.ts:29-50` (related config: `supabase/config.toml:160, 164`)
- **Mechanism:** `forgotPasswordAction` initializes `origin = env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'` (`line 29`), then overrides `origin` from incoming request headers (`line 31-39`):
  - `headersList.get('origin')` (if present, used verbatim with zero allowlist check), or
  - `${proto}://${host}` using `host`, `x-forwarded-host`, and `x-forwarded-proto`.
  It then passes ``redirectTo: `${normalizedOrigin}/reset-password` `` to `supabase.auth.resetPasswordForEmail()` (`line 49`).
- **Security Impact:** Even when `NEXT_PUBLIC_SITE_URL` is explicitly configured in production, an attacker sending a forged `Origin` or `Host` / `X-Forwarded-Host` header can replace the password-reset target domain in the email dispatched to a victim. Depending on reverse-proxy header sanitization and Supabase Auth's redirect allowlist (note locally `supabase/config.toml:164` uses wildcard `additional_redirect_urls = ["http://localhost:3000/**", "http://127.0.0.1:3000/**"]`), this enables phishing/token or PKCE `code` interception leading to account takeover.
- **Remediation:** Always construct `redirectTo` from validated `env.NEXT_PUBLIC_SITE_URL` in production, or validate request headers against an explicit server-side origin allowlist before accepting them. Never let arbitrary `Origin` headers override a configured `NEXT_PUBLIC_SITE_URL`.

---

#### SEC-03 [HIGH]: Unauthenticated (`anon`) Execution of Tenant-Mutating & Enumeration Upload RPCs
- **Location:** `supabase/migrations/20261101000120_uploads.sql:16-73, 235-236`
- **Mechanism:** Unlike `confirm_document_upload` (`lines 82-159`) and `fail_document_upload` (`lines 168-226`), both of which check `auth.uid() is null` and verify firm/client ownership:
  1. `public.check_upload_quota(client_id_param uuid, n int default 1)` (`lines 16-41`) is `SECURITY DEFINER`, performs **zero** `auth.uid()` or tenancy checks, and does not reject `n <= 0` (`(current_count + coalesce(n, 1)) > 100`).
  2. `public.cleanup_stale_uploads(client_id_param uuid)` (`lines 50-73`) is `SECURITY DEFINER`, performs **zero** `auth.uid()` or tenancy checks, and updates `public.documents.deleted_at = clock_timestamp()` for unconfirmed `'uploaded'` rows older than 1 hour.
  3. Lines `235-236` grant `EXECUTE` on both functions to `authenticated, anon`.
- **Security Impact:** Any unauthenticated caller holding only the public `NEXT_PUBLIC_SUPABASE_ANON_KEY` (exposed in browser bundles) can invoke `/rest/v1/rpc/cleanup_stale_uploads` or `/rest/v1/rpc/check_upload_quota` for **any arbitrary `client_id_param` UUID**:
  - **Cross-tenant data tampering & orphaned storage blobs:** Calling `cleanup_stale_uploads` soft-deletes other tenants' stale `'uploaded'` DB records without deleting the underlying Storage objects, hiding those rows from `src/lib/uploads/cleanup.ts` (`which filters .is('deleted_at', null)` at `cleanup.ts:108`) and creating permanent orphaned files in Storage.
  - **Cross-tenant activity enumeration:** Calling `check_upload_quota(target_client_id, n)` with `n = 1..100` (e.g., 7 binary-search calls) reveals the exact number of bills uploaded by any client in the past hour.
- **Remediation:** In a new migration: (a) `revoke execute on function ... from anon` for `check_upload_quota`, `cleanup_stale_uploads`, `confirm_document_upload`, and `fail_document_upload`; (b) add `auth.uid() is not null` and `public.has_client_access(client_id_param) or public.is_platform_admin()` inside `check_upload_quota` (plus `n > 0` validation) and `cleanup_stale_uploads` (restricting unauthenticated cleanup exclusively to `service_role` / `postgres` maintenance jobs).

---

#### SEC-04 [MEDIUM]: Broken Storage Cleanup & Client-Owner Soft Delete Due to RLS Mismatch
- **Location:** `src/lib/uploads/actions.ts:304-312, 419-437, 510-529, 577-592` vs `supabase/migrations/20261101000020_documents.sql:76-94, 176-188`
- **Mechanism:** Storage and database policies deliberately restrict `DELETE` / `UPDATE`:
  - `documents_storage_delete` (`020:176-188`) permits storage object deletion **only** for `is_firm_admin` or `is_platform_admin` (verified in `supabase/tests/rls_rules_audit_storage.test.sql:722-740` for firm staff and client owners).
  - `documents_delete` (`020:88-94`) permits `DELETE` on `public.documents` **only** for `is_firm_admin` or `is_platform_admin`.
  - `documents_update` (`020:76-86`) permits `UPDATE` on `public.documents` **only** for `is_firm_member` or `is_platform_admin` (denies client owners).
  However, `src/lib/uploads/actions.ts` executes all of these operations with the caller's session `createServerClient()`:
  1. `confirmUpload` (`lines 419-431`): On invalid magic bytes (`!isValidMime`), calls `supabase.storage.from('documents').remove([doc.storage_path])` inside a `try/catch` without inspecting `{ error }`, then calls `fail_document_upload` (setting `status = 'failed'`). Because staff and client owners lack storage `DELETE` permission, **spoofed/malicious binaries remain stored in Supabase Storage**, and since `status = 'failed'`, `cleanupStaleUploads` (`status = 'uploaded'`) will **never** purge them.
  2. `discardUpload` (`lines 511-529`): Storage `.remove()` fails silently for staff and client owners; `deleted_at` update (`line 525`) is skipped altogether when `!isFirmMember`, leaving abandoned files in Storage and active `'failed'` rows in `documents`.
  3. `prepareUploads` (`line 306`): On signed-URL creation failure, calls `.from('documents').delete().eq('id', documentId)` without checking `{ error }`; this fails silently for staff/owners, consuming hourly quota (`deleted_at` remains `null`).
  4. `deleteDocument` (`lines 578-592`): Authorizes `isClientOwner` in JS, then fails against `documents_update` RLS when a client owner runs `.update({ deleted_at })`.
- **Remediation:** Perform server-validated Storage object deletion (`confirmUpload` rejection and `discardUpload`) via `createAdminClient()` *strictly after* confirming authorization + status transition via the user-scoped RPC, update `prepareUploads` rollback consistently, and either grant client owners scoped `deleted_at` soft-delete via a `SECURITY DEFINER` RPC or remove owner deletion claims if only firm members may delete.

---

#### SEC-05 [MEDIUM]: Incomplete Upload Byte / Hash Verification & Missing Bucket Limits
- **Location:** `supabase/migrations/20261101000020_documents.sql:100-102`, `supabase/config.toml:119`, `src/lib/uploads/actions.ts:137-207, 395-438`, `src/lib/uploads/sniff.ts:110-135`, `src/lib/uploads/queries.ts:180-218`, `src/app/(app)/app/clients/[id]/bills/page.tsx:82-85`
- **Mechanism:**
  1. **No Bucket-Level File Size / MIME Enforcement:** `020:100-102` inserts the `documents` bucket with only `(id, name, public = false)` and no `file_size_limit` or `allowed_mime_types`. Local config sets global `[storage] file_size_limit = "50MiB"` (`config.toml:119`). Users given a signed upload URL can PUT up to 50 MiB of arbitrary content directly to Supabase Storage regardless of `sizeBytes <= 10 MB` (`MAX_FILE_SIZE_BYTES`) in `prepareUploads`.
  2. **Incomplete `confirmUpload` Checks (`actions.ts:395-438`):** Downloads the entire Storage object into memory (`await fileBlob.arrayBuffer()`) with no byte-size limit (DoS / OOM risk if a 50 MiB file is uploaded), calls only `sniffMimeType(bytes)`, and does **not**: (a) verify `bytes.length <= MAX_FILE_SIZE_BYTES`; (b) verify `detectedMime` matches `doc.mime_type` (even though `isValidDocumentBytes(bytes, doc.mime_type)` already exists in `sniff.ts:110-135`); or (c) compute SHA-256 on the uploaded bytes to ensure consistency with client-supplied `doc.sha256` (allowing hash-spoofed deduplication collisions or mismatched checksums).
  3. **Non-Atomic Quota Check & Pre-Filter Order (`actions.ts:137-207`):** `check_upload_quota(cleanClientId, files.length)` runs before deduplication/rejection filtering and without row locking across concurrent `prepareUploads` requests.
  4. **Unscoped Preview Helper (`bills/page.tsx:82-85`, `queries.ts:180-218`):** `handleCreatePreviewUrl(storagePath)` forwards `storagePath` directly to `createPreviewUrl()` without re-calling `requireFirmRole('staff')` or validating `parseDocumentStoragePath(storagePath)` against the active `clientId`. (`documents_storage_select` RLS still blocks cross-firm and cross-client-owner reads, though firm staff could request a signed URL for another client within their own firm.)
- **Remediation:** Set `file_size_limit = 10485760` and `allowed_mime_types` on `storage.buckets` (`id = 'documents'`); enforce size cap, `isValidDocumentBytes(bytes, doc.mime_type)`, and server-side SHA-256 verification in `confirmUpload`; validate `parseDocumentStoragePath(storagePath)` + client scoping in preview URL actions.

---

#### SEC-06 [MEDIUM]: Unguarded Local `service_role` Demo JWT Fallback in `src/lib/uploads/cleanup.ts`
- **Location:** `src/lib/uploads/cleanup.ts:28-62` (also present in CLI dev scripts: `scripts/dev-invite.mjs:51-62`, `scripts/dev-upload.mjs:69-79`, `scripts/seed-clients.mjs:52-64`, `scripts/smoke-test.mjs:4`)
- **Mechanism:** `cleanup.ts` imports `@/lib/supabase/admin` dynamically (`line 37`), swallows any thrown error (`lines 43-45` — including the missing `SUPABASE_SERVICE_ROLE_KEY` error intentionally thrown by `createAdminClient()`), and falls back to `process.env.SUPABASE_SERVICE_ROLE_KEY || '<SUPABASE_LOCAL_DEMO_SERVICE_ROLE_JWT>'` against `'http://127.0.0.1:54321'` without checking `NODE_ENV !== 'production'`. Because `cleanup.ts` lacks `import 'server-only'` and has no static `next/headers` import, an accidental import from a client component would inline the fallback literal into client JS.
- **Note:** The literal string is the public Supabase CLI local-development demo `service_role` JWT (`iss: "supabase-demo"`), not a production credential; `cleanup.ts` is currently only imported by `scripts/cleanup-uploads.mjs` and unit tests.
- **Remediation:** Add `import 'server-only';` to `src/lib/uploads/cleanup.ts`, remove the embedded fallback JWT from `src/` (require `SUPABASE_SERVICE_ROLE_KEY` via `createAdminClient()` or inject an explicit client from CLI scripts), and enforce `NODE_ENV !== 'production'` in any local CLI default.

---

#### SEC-07 [MEDIUM]: Missing `'server-only'` Compile-Time Guards on Sensitive Server Modules
- **Location:** `src/lib/supabase/admin.ts:1` is currently the **only** file in `src/` importing `'server-only'`.
- **Modules Missing `'server-only'`:**
  - **High-priority (lack static `next/headers` imports, so client bundling would NOT fail automatically):**
    - `src/lib/uploads/cleanup.ts`
    - `src/lib/auth/dev-mock.ts`
    - `src/lib/auth/session.ts` (uses dynamic `await import('next/headers')` / `next/server`)
    - `src/lib/auth/require-user.ts` (uses dynamic `await import('next/server')`)
  - **Defense-in-depth (import `server.ts` / `next/headers` dynamically or transitively):**
    - `src/lib/supabase/server.ts`, `src/lib/auth/roles.ts`, `src/lib/clients/queries.ts`, `src/lib/uploads/queries.ts`
  - **Exception:** `src/lib/env.ts` is intentionally imported by both `src/lib/supabase/browser.ts` (`'client'` public env) and server code, and properly guards `SUPABASE_SERVICE_ROLE_KEY` with `typeof window === 'undefined'` (`lines 3, 56-58, 74-76`).
- **Remediation:** Add `import 'server-only';` to `cleanup.ts`, `dev-mock.ts`, `session.ts`, `require-user.ts`, `roles.ts`, `supabase/server.ts`, `clients/queries.ts`, and `uploads/queries.ts`.

---

#### SEC-08 [LOW]: Signup Admin-Client Fallback Invoked Without Verifying Active Session
- **Location:** `src/app/(auth)/signup/actions.ts:169-215` (and `supabase/config.toml:227`)
- **Mechanism:** `signUpAction` calls `supabase.auth.signUp()` (`line 145`) and `supabase.rpc('create_firm_with_admin', ...)` (`line 170`). If the RPC returns an error, lines `179-207` fall back to `createAdminClient()` using `authData.user.id` without verifying `authData.session`. When `enable_confirmations = true` in production Supabase Auth, `signUp()` returns `user` with `session: null` (including obfuscated user objects on duplicate email registrations). Currently dormant locally (`enable_confirmations = false` at `config.toml:227` and RPC exists in migration `100`).
- **Remediation:** Gate the admin-client fallback behind `if (authData.session && authData.user.id)` (or remove the fallback entirely and rely on `create_firm_with_admin`).

---

#### SEC-09 [LOW]: Database RLS Helper Functions Ignore Soft-Deletes (`deleted_at IS NULL`)
- **Location:** `supabase/migrations/20261101000000_base.sql:48-145` vs `src/lib/auth/session.ts:107-117`
- **Mechanism:** While `getSessionContext()` (`session.ts:107-117`) carefully filters `deleted_at IS NULL` across `firm_members`, `firms`, `client_access`, and `clients`, the PostgreSQL RLS helper functions `is_firm_member`, `is_firm_admin`, `has_client_access`, and `is_client_owner` (`base.sql:48-145`) do **not** check `deleted_at is null`. Consequently, a soft-deleted firm member or client owner whose JWT has not yet expired retains database RLS access if querying PostgREST or Storage directly.
- **Remediation:** Replace these four helper functions in a migration to include `deleted_at is null` checks on membership (`firm_members`, `client_access`) and parent entity (`clients`, `firms`) tables.

---

#### SEC-10 [LOW]: Excess `anon` RPC Grants & Invite Hardening Nuances
- **Location:** `supabase/migrations/20261101000100_invites.sql:150-183, 234-237`, `src/app/(auth)/invite/[token]/page.tsx:60`, `src/app/(auth)/invite/[token]/actions.ts:63, 100, 127`, `src/lib/clients/invite-actions.ts:183`
- **Verified Status:** Both `sendInviteOtpAction` (`actions.ts:100`) and `verifyAndAcceptInviteAction` (`actions.ts:127`) validate `isValidInviteToken(token)` before calling `redirect('/invite/${token}...')`, resolving the prior open-redirect report.
- **Remaining Minor Items:**
  1. `100_invites.sql:234-235, 237` grant `EXECUTE` to `anon` on `create_firm_with_admin`, `create_client_invite`, and `accept_client_invite`. All three verify `auth.uid()`/`is_firm_admin()` internally, so unauthenticated calls fail, but revoking `anon` reduces attack surface (`peek_client_invite` must retain `anon`).
  2. `peek_client_invite` (`100_invites.sql:166-180`) omits `c.deleted_at is null and f.deleted_at is null` and returns `client_id` / `firm_id` UUIDs in its JSON response even though `InvitePage` only renders `client_name` and `firm_name`.
  3. `InvitePage` (`page.tsx:60`) passes `token` without `.toLowerCase()` to `peek_client_invite`, whereas `create_client_invite` hashes lowercase hex and `verifyAndAcceptInvite` (`actions.ts:63`) lowercases `token` — meaning uppercase-hex URLs pass `isValidInviteToken` (`TOKEN_REGEX` uses `/i`) yet fail `peek_client_invite` (`SHA-256` mismatch).
  4. `getClientOwnerAccessData` (`invite-actions.ts:183`) calls `requireClientAccess(clientId)` rather than `requireFirmRole('staff')` (RLS on `client_invites` still restricts reads to firm admins).
- **Remediation:** Revoke `anon` execute permissions on `create_firm_with_admin`, `create_client_invite`, and `accept_client_invite`; filter archived firms/clients and drop unnecessary UUIDs in `peek_client_invite`; normalize `lower(p_token)` in SQL/page.

---

#### SEC-11 [LOW]: Redirect Validation Duplication & Minor Flow Hygiene
- **Location:** `src/lib/auth/redirect.ts:113-146`, `src/app/(auth)/login/actions.ts:19-56`, `src/app/(auth)/reset-password/actions.ts:60-66`
- **Mechanism:**
  - All production `redirect()` and `NextResponse.redirect()` calls (`22` call sites) are properly bounded against external schemes and protocol-relative URLs.
  - However, `validateRedirectUrl()` (`redirect.ts:113-146`) is unused outside unit tests while `login/actions.ts:19-39` implements its own `getValidRedirect()`. Inside `validateRedirectUrl()`, lines `134-136` check `colonIndex < firstSlashIndex` *after* line `124` already guarantees `trimmed.startsWith('/')` (`firstSlashIndex === 0`), making the colon check dead code (safe only because `startsWith('/')`, `//`, and `/\` reject scheme URLs earlier).
  - `resolveDestination` (`login/actions.ts:48-56`) honors `nextParam` before checking user role (`firm` vs `owner`), delegating cross-portal enforcement (e.g., an owner logging in with `?next=/app`) to `proxy.ts` and portal layouts.
  - `resetPasswordAction` (`reset-password/actions.ts:60-66`) ignores errors from `exchangeCodeForSession(code)` rather than failing early, relying on `supabase.auth.updateUser` to fail if no valid recovery session exists.
- **Remediation:** Consolidate `getValidRedirect` and `validateRedirectUrl` using URL parsing against a dummy origin (`parsed.origin === dummyOrigin`), and return a clear expired-link error if `exchangeCodeForSession` fails.

---

#### SEC-12 [INFO]: Logging Audit, Error Boundaries, & Demo Mode Deployment Hygiene
- **Logging (`src/`):** Exactly `15` `console.error` calls (`6` client error boundaries, `4` auth actions, `4` portal RSC error catches, `1` client status poller). Zero GSTINs, passwords, API keys, service-role keys, invite tokens, or OCR/bill text are logged. Recommend logging sanitized `{ code, message }` rather than raw Supabase `err` objects in `forgot-password/actions.ts:53`, `login/actions.ts:83,162`, and `reset-password/actions.ts:64`.
- **Logging (`scripts/`):** CLI scripts (`dev-invite.mjs`, `dev-upload.mjs`, `seed-clients.mjs`, `smoke-test.mjs`) log invite URLs, synthetic emails, 16-char test token prefixes, and fake GSTINs (`27FAKE...`) for local development workflows only.
- **Demo Mode (`src/lib/env.ts:44-49`, `src/lib/auth/dev-mock.ts:15-21, 60-65, 281-286`):** `checkIsDemoMode()` requires both `process.env.NODE_ENV !== 'production'` and `process.env.NEXT_PUBLIC_DEMO_MODE === 'true'`, and `DEV_MOCK_SESSION` / `RAW_DEV_CLIENTS` wrap data behind ES `Proxy` traps calling `assertDemoMode()`. When active, `proxy.ts:103-110` and `session.ts:78-82, 98-102` bypass auth cookies for `/app` and `/portal` with a synthetic Admin CA session; CI/CD should reject `NEXT_PUBLIC_DEMO_MODE=true` in any internet-facing staging/preview build where `NODE_ENV` could be non-production. Also note `next.config.ts:5` enables `cacheComponents: true` (`0` `'use cache'` usages currently; layouts call `await connection()`); ensure auth/session functions are never annotated with `'use cache'`.

---

## 4. Detailed Area-by-Area Verification

### 4.1 Area 1: Service-Role Key & Admin Client Isolation
Verified matches for `SUPABASE_SERVICE_ROLE_KEY`, `createAdminClient`, `supabase/admin`, and `service_role`:
1. **`src/lib/supabase/admin.ts:1, 11-34`:** Declares `import 'server-only';` on line 1; reads `env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY` and throws if missing. Never imported in any `'use client'` file.
2. **`src/lib/env.ts:17-22, 56-58, 74-76`:** Server-only key without `NEXT_PUBLIC_` prefix, explicitly masked via `isServer ? process.env.SUPABASE_SERVICE_ROLE_KEY : undefined`.
3. **`src/app/(auth)/signup/actions.ts:5, 181`:** Server Action (`'use server'`) using `createAdminClient()` strictly as a fallback when `create_firm_with_admin` RPC fails (see **SEC-08**).
4. **`src/lib/uploads/cleanup.ts:35-61`:** Dynamically imports `@/lib/supabase/admin` with silent fallback to hardcoded local demo `service_role` JWT (see **SEC-06**, **SEC-07**). Only imported in `scripts/cleanup-uploads.mjs` and tests.
5. **CLI Scripts:** `scripts/dev-invite.mjs`, `scripts/dev-upload.mjs`, `scripts/seed-clients.mjs`, `scripts/seed-fixtures.mjs`, and `scripts/smoke-test.mjs` — outside Next.js runtime/bundles.

---

### 4.2 Area 2: Server-Only Usage & Server Actions Authorization Matrix
All `12` `'use server'` files in `src/` were inspected directly:

| File | Server Action / Export | Auth Guard Enforced | Input / RLS Notes |
| :--- | :--- | :--- | :--- |
| `src/lib/clients/actions.ts` | `createClient`, `updateClient` | `requireFirmRole('staff')` | Zod + GSTIN regex/checksum; `firm_id` forced to `session.firm.id`. |
| `src/lib/clients/actions.ts` | `archiveClient`, `restoreClient` | `requireFirmRole('staff')` + role check `'admin'` + `requireFirmRole('admin')` | Enforced in DB by `check_client_archive_permission()` trigger (`110:37-60`). |
| `src/lib/clients/invite-actions.ts` | `createClientInviteAction`, `revokeClientInviteAction` | `requireFirmRole('staff')` + `'admin'` check | RPC `create_client_invite` checks `is_firm_admin`; RLS `client_invites_update` restricts revokes to unaccepted invites (`110:79-91`). |
| `src/lib/clients/invite-actions.ts` | `getClientOwnerAccessData` | `requireClientAccess(clientId)` | Returns owners/pending invites (`client_invites` RLS limits reads to firm admins). |
| `src/lib/uploads/actions.ts` | `prepareUploads`, `confirmUpload`, `discardUpload`, `deleteDocument` | `requireUser()` + firm/client checks (`requireFirmRole`/`requireClientAccess` in `prepareUploads`; session membership check in others) | See **SEC-04** and **SEC-05** for RLS mismatch on storage `.remove()` / owner soft-delete and incomplete byte/hash checks. |
| `src/app/(app)/app/clients/[id]/bills/page.tsx:82-85` | `handleCreatePreviewUrl` (inline `'use server'`) | None inside closure (`createPreviewUrl` uses session `createServerClient()`) | Relies on `documents_storage_select` RLS; lacks explicit `clientId` path check (**SEC-05**). |
| `src/app/(app)/app/layout.tsx:23-28`, `(portal)/portal/layout.tsx:10-15`, `no-access/page.tsx:8-13` | `logoutAction` / `handleLogout` (inline `'use server'`) | Calls `supabase.auth.signOut()` + `redirect('/login')` | Safe session termination. |
| `src/app/(auth)/login/actions.ts` | `loginWithPassword`, `sendLoginOtp`, `verifyLoginOtp`, `logoutAction` | Public / session auth entrypoints | Zero account enumeration; `getValidRedirect` on `next`. |
| `src/app/(auth)/signup/actions.ts` | `signUpAction` | Public signup entrypoint | Validated fields, 10-char password floor; see **SEC-08**. |
| `src/app/(auth)/forgot-password/actions.ts` | `forgotPasswordAction` | Public recovery entrypoint | Zero enumeration; see **SEC-02** for `redirectTo` header injection. |
| `src/app/(auth)/reset-password/actions.ts` | `resetPasswordAction` | Code exchange + active recovery session | Min 10-char password; `updateUser` requires authenticated recovery session. |
| `src/app/(auth)/invite/[token]/actions.ts` | `sendInviteOtp`, `verifyAndAcceptInvite`, form wrappers | `isValidInviteToken(token)` + email OTP + `accept_client_invite` | 64-hex token validated before redirects. |

---

### 4.3 Area 3: Open Redirect Defenses
All `22` `redirect()` / `NextResponse.redirect()` call sites in `src/` were checked:
- `src/app/(auth)/login/actions.ts:19-39` (`getValidRedirect`): Rejects non-leading `/`, `//`, `/\`, verifies `new URL(trimmed, 'http://localhost').origin === 'http://localhost'`, and strips origin.
- `src/lib/auth/redirect.ts:46-101` (`getAuthRedirect`): Only returns fixed internal routes (`session.home`, `/login`, or `/login?next=${encodeURIComponent(pathname)}`).
- `src/app/(auth)/invite/[token]/actions.ts:100-143`: Enforces `isValidInviteToken(token)` (`^[0-9a-f]{64}$/i`) on both form actions prior to interpolating `/invite/${token}`, redirecting malformed tokens to `/login`.
- External origin exposure is limited to **SEC-02** (`forgotPasswordAction` constructing `resetPasswordForEmail` `redirectTo` from request headers).

---

### 4.4 Area 4: Sensitive Data Logging
All `15` `console.*` occurrences in `src/` are `console.error`:
1. `src/app/error.tsx:16`
2. `src/app/(app)/app/error.tsx:13`
3. `src/app/(app)/app/clients/error.tsx:14`
4. `src/app/(app)/app/clients/[id]/bills/error.tsx:14`
5. `src/app/(portal)/portal/error.tsx:13`
6. `src/app/(portal)/portal/bills/error.tsx:14`
7. `src/app/(auth)/forgot-password/actions.ts:53`
8. `src/app/(auth)/login/actions.ts:83`
9. `src/app/(auth)/login/actions.ts:162`
10. `src/app/(auth)/reset-password/actions.ts:64`
11. `src/app/(portal)/portal/page.tsx:90`
12. `src/app/(portal)/portal/page.tsx:131`
13. `src/app/(portal)/portal/bills/page.tsx:98`
14. `src/app/(portal)/portal/bills/page.tsx:184`
15. `src/lib/uploads/client/useDocumentStatus.ts:330`

**Result:** No GSTINs, passwords, API keys, service-role keys, invite tokens, or raw invoice/OCR payloads are logged in `src/`. Auth error catches should still log only sanitized error codes/messages (**SEC-12**).

---

### 4.5 Area 5: Storage Bucket Policies & Upload Pipeline
- **Bucket Privacy (`20261101000020_documents.sql:100-102`):** `documents` bucket created with `public = false`. No `file_size_limit` or `allowed_mime_types` configured in SQL; `supabase/config.toml:119` sets global `file_size_limit = "50MiB"` (**SEC-05**).
- **Storage RLS (`storage.objects` in `020:104-188`):**
  - `documents_storage_select` & `documents_storage_insert`: Enforces bucket `documents`, path regex `^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/` (prevents UUID cast errors), and `is_firm_member(folder[1])` OR (`is_client_owner(folder[2])` paired with `clients.firm_id = folder[1]`) OR `is_platform_admin()`.
  - `documents_storage_update`: Firm member (`folder[1]`) or platform admin only (blocks client owners).
  - `documents_storage_delete`: Firm **admin** (`folder[1]`) or platform admin only (blocks firm staff and client owners — causing **SEC-04**).
- **pgTAP Coverage (`supabase/tests/`):**
  - `rls_rules_audit_storage.test.sql`: `73` assertions covering storage `SELECT`/`INSERT`/`UPDATE`/`DELETE` isolation, path mismatch (`42501`), and append-only `audit_events`.
  - `rls_uploads.test.sql`: `46` assertions covering `check_upload_quota`, `cleanup_stale_uploads`, `confirm_document_upload`, `fail_document_upload`, and `documents` RLS. *(Note: none of the `rls_uploads.test.sql` assertions test `anon` callers against `check_upload_quota` or `cleanup_stale_uploads`, which is why **SEC-03** went undetected.)*

---

### 4.6 Area 6: Invite Token Lifecycle & Demo Mode Guards
- **Invite Token Lifecycle (`20261101000100_invites.sql`, `110_client_support.sql`):**
  - **Entropy:** `extensions.gen_random_bytes(32)` -> 256-bit (64-char hex) raw token (`100:139`).
  - **Hashing:** Only `sha256` hex digest (`token_hash`, unique) is persisted; plaintext is returned once to the creating firm admin (`100:140-145`) and never logged (`invite-actions.ts:86`).
  - **Expiry & Single-Use:** Default 7-day `expires_at`; `accept_client_invite` locks the row with `FOR UPDATE` where `accepted_at is null and deleted_at is null and expires_at > clock_timestamp()`, upserts `client_access`, and stamps `accepted_at`/`accepted_by` (`100:206-229`). Migration `110` blocks `UPDATE`/`DELETE` on already-accepted invites.
  - **SQL Hardening Gaps:** See **SEC-10** (`anon` `EXECUTE` grants, `peek_client_invite` missing `deleted_at` filter on joined client/firm & returning UUIDs, case sensitivity on `InvitePage`).
- **Demo Mode (`src/lib/env.ts`, `src/lib/auth/dev-mock.ts`, `src/proxy.ts`):**
  - Strictly gated behind `NODE_ENV !== 'production' && NEXT_PUBLIC_DEMO_MODE === 'true'`; mock exports protected with `Proxy` `assertDemoMode()` traps (**SEC-12**).

---

## 5. Verification Checklist

- [x] **Service-role key absent from `'use client'` components:** VERIFIED (`23` client components checked; `src/lib/supabase/admin.ts` uses `'server-only'`).
- [ ] **Service-role / fallback key fully hardened across `src/`:** FAILED — **SEC-06** (`src/lib/uploads/cleanup.ts` unguarded local demo JWT fallback without `'server-only'` or `NODE_ENV` guard).
- [ ] **`'server-only'` boundary enforced across server data/auth modules:** PARTIAL — **SEC-07** (`1` of ~`9` sensitive server helper modules imports `'server-only'`).
- [ ] **Proxy session resolution resistant to client-editable claims:** FAILED — **SEC-01** (`src/proxy.ts` trusts `user_metadata`).
- [ ] **Auth password reset protected against Host / Origin injection:** FAILED — **SEC-02** (`forgot-password/actions.ts` overrides `NEXT_PUBLIC_SITE_URL` from headers).
- [x] **`redirect()` / `NextResponse.redirect()` protected against open redirects:** VERIFIED (`22` call sites, including fixed `invite/[token]/actions.ts`).
- [x] **Zero PII / GSTIN / credential / OCR logging in `src/`:** VERIFIED (`15` `console.error` calls; no sensitive fields logged, though raw error objects should be redacted — **SEC-12**).
- [x] **Storage bucket `documents` private (`public = false`):** VERIFIED (`20261101000020_documents.sql:101`).
- [ ] **Upload RPCs, storage cleanup & byte verification end-to-end sound:** FAILED — **SEC-03**, **SEC-04**, **SEC-05** (`anon` access to `check_upload_quota`/`cleanup_stale_uploads`, broken staff/owner storage delete & owner soft-delete, missing bucket caps & size/expected-MIME/SHA-256 verification).
- [x] **Invite token crypto, hashing, expiry & single-use locking:** VERIFIED (with minor SQL grant/filter hardening in **SEC-10**).
- [x] **Demo mode disabled in production builds:** VERIFIED (`NODE_ENV !== 'production' && NEXT_PUBLIC_DEMO_MODE === 'true'`, with preview-env caution in **SEC-12**).

---
*End of Report — Lane F Security Audit*
