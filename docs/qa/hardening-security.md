# Security Audit Report: Production Hardening Pass (R1)

**Audit Target:** GST Saathi Web Application (`GST-Sathi-main`)  
**Audit Scope:** Production Demo Bypass, Invite Token CSPRNG Validation, Secret Exposure & Client Bundle Boundaries  
**Auditor:** R1 Security Reviewer (Hardening Pass)  
**Date:** November 7, 2026  
**Status:** **PASSED** (with 1 Defense-in-Depth Recommendation)

---

## Executive Summary

A comprehensive, read-only security hardening audit was conducted on the GST Saathi application codebase, focusing on three core threat vectors:
1. **Demo Mode Production Bypass:** Verification of environment guards, dead-code elimination of dev previews, and prevention of silent mock session/data leakage if Supabase is unreachable.
2. **Invite Token Handling:** Rigorous input validation using 32-byte CSPRNG hexadecimal constraints (`/^[0-9a-f]{64}$/i`), rejection of injection payloads (CRLF, path traversal, SQLi), and elimination of reflection in redirect URLs.
3. **Secret Isolation in Client Bundles:** Static and compiled bundle inspection verifying that `SUPABASE_SERVICE_ROLE_KEY` and private credentials are never leaked to client bundles or exported via `NEXT_PUBLIC_*`.

All three core control areas achieved a **PASS** rating. All 373 automated tests across 23 test suites pass cleanly.

| Audit Domain | Focus Area | Status | Critical Findings |
|---|---|:---:|---|
| **1. Demo Bypass in Production** | `src/lib/env.ts`<br>`src/lib/auth/dev-mock.ts`<br>`src/app/(auth)/login/page.tsx` | **PASS** | Demo mode is strictly gated behind `NEXT_PUBLIC_DEMO_MODE === 'true' AND NODE_ENV !== 'production'`. Compiled client bundle inlines `get isDemoMode(){return!1}`. Dev preview card is eliminated from production HTML/DOM. `assertDemoMode()` Proxy prevents silent fixture access. |
| **2. Invite Token Handling** | `src/app/(auth)/invite/[token]/actions.ts`<br>`src/lib/auth/invite-token.ts`<br>`src/tests/auth/invite.test.ts` | **PASS** | Strict `/^[0-9a-f]{64}$/i` validation executes before any Supabase auth, RPC, or redirect call. Malformed tokens trigger neutral errors or safe redirect to `/login` without untrusted interpolation. |
| **3. Secret Exposure in Client Bundles** | `.next/static/**`<br>`.env.example`<br>`src/**` (`'use client'`) | **PASS** | Zero occurrences of `SUPABASE_SERVICE_ROLE_KEY` in client bundles. Admin client guarded by `'server-only'`. In client bundles, service role key evaluates strictly to `void 0` (`undefined`). |

---

## 1. Demo Bypass in Production

### 1.1 Environment Gating Logic (`src/lib/env.ts`)

In `src/lib/env.ts`, `checkIsDemoMode()` implements strict conjunction gating:

```typescript
// src/lib/env.ts:44-49
export function checkIsDemoMode(): boolean {
  return (
    process.env.NODE_ENV !== 'production' &&
    process.env.NEXT_PUBLIC_DEMO_MODE === 'true'
  );
}
```

#### Verification Findings:
1. **Conjunction Requirement:** Demo mode requires **both** `NODE_ENV !== 'production'` and `NEXT_PUBLIC_DEMO_MODE === 'true'`.
2. **Production Immunity:** If `NODE_ENV === 'production'`, `checkIsDemoMode()` unconditionally evaluates to `false`, even if `NEXT_PUBLIC_DEMO_MODE='true'` is supplied in the environment.
3. **Absence of Heuristic Activations:** Demo mode does **not** activate simply because `NEXT_PUBLIC_SUPABASE_URL` is set to `127.0.0.1`, a placeholder, or left empty.
4. **Test Suite Verification (`src/lib/auth/__tests__/dev-mock.test.ts`):**
   - `is false in production even if NEXT_PUBLIC_DEMO_MODE is true` -> **PASS**
   - `is false in production when NEXT_PUBLIC_DEMO_MODE is undefined or false` -> **PASS**
   - `is false in development when NEXT_PUBLIC_DEMO_MODE is undefined or false` -> **PASS**
   - `does NOT activate merely because Supabase URL is 127.0.0.1 or placeholder or missing` -> **PASS**
   - `is true ONLY when NODE_ENV is not production AND NEXT_PUBLIC_DEMO_MODE is "true"` -> **PASS**

---

### 1.2 "Dev UI/UX Preview" DOM Elimination in Production Build

In `src/app/(auth)/login/page.tsx` (lines 65–92), the "Dev UI/UX Preview" bypass card is conditionally wrapped:

```tsx
{/* Dev Preview Quick Bypass - Only shown when demo mode is explicitly enabled */}
{env.isDemoMode && (
  <div className="mb-6 p-4 rounded-[10px] bg-accent/10 border border-accent/20">
    <div className="flex items-center gap-2 mb-1.5">
      <span className="inline-block w-2 h-2 rounded-full bg-accent" />
      <span className="text-xs font-bold uppercase tracking-wider text-accent">
        Dev UI/UX Preview
      </span>
    </div>
    <p className="text-xs text-muted mb-3">
      Direct access to test inside UI/UX without credentials:
    </p>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      <a href="/app" ...>Accountant Workspace →</a>
      <a href="/portal" ...>Client Portal →</a>
    </div>
  </div>
)}
```

#### Compiled Production Bundle Evidence (`.next/static/chunks/40_-3woodskn-.js`):
1. During Next.js production compilation (`NODE_ENV=production`), the compiler inlines `NODE_ENV: "production"` and optimizes `checkIsDemoMode()` into:
   ```javascript
   NODE_ENV:"production"},get isDemoMode(){return!1}}
   ```
2. In the compiled component code, the JSX evaluation compiles to:
   ```javascript
   so.isDemoMode && (0,h.jsxs)("div",{className:"mb-6 p-4 rounded-[10px] bg-accent/10 border border-accent/20", ...
   ```
   Because `so.isDemoMode` returns `!1` (`false`), the expression short-circuits at runtime.
3. **Pre-rendered HTML Audit (`.next/server/app/login.html`):**
   Inspection of the pre-rendered production HTML for `/login` demonstrates that "Dev UI/UX Preview" is completely absent from the initial document payload:
   ```html
   <main class="min-h-screen bg-background flex items-center justify-center p-4">
     <div class="w-full max-w-md bg-surface border border-line rounded-[12px] p-8 text-center text-muted">
       Loading login...
     </div>
   </main>
   ```
4. **Result:** The Dev UI/UX Preview card is never mounted, rendered, or accessible in production DOM/HTML.

---

### 1.3 Prevention of Silent Mock Session and Fixture Access

A critical security requirement is that if Supabase is offline or unreachable in staging/production, the application must **not** silently fall back to mock data or demo sessions.

#### Architectural Safeguards:
1. **Proxy Trapping in `src/lib/auth/dev-mock.ts`:**
   Both `DEV_MOCK_SESSION` and `RAW_DEV_CLIENTS` are wrapped in an ES6 `Proxy` that calls `assertDemoMode()` on any property access:
   ```typescript
   export function assertDemoMode(): void {
     if (!checkIsDemoMode()) {
       throw new Error(
         'Demo mode is not enabled. Mock session and dev data cannot be supplied.'
       );
     }
   }

   export const DEV_MOCK_SESSION: SessionContext = new Proxy(BASE_DEV_MOCK_SESSION, {
     get(target, prop, receiver) {
       assertDemoMode();
       return Reflect.get(target, prop, receiver);
     },
   });
   ```
   All accessor functions (`getDevClientListItems`, `queryDevClients`, `getDevClientById`, `getDevRawClientById`) invoke `assertDemoMode()` at invocation entry.
2. **Session Resolution Guard (`src/lib/auth/session.ts`):**
   When `supabase.auth.getUser()` encounters an error or returns null (e.g., Supabase offline), lines 97–104 execute:
   ```typescript
   if (userError || !user) {
     const { isDemoMode } = await import('@/lib/env');
     if (isDemoMode && !customClient) {
       const { DEV_MOCK_SESSION } = await import('./dev-mock');
       return DEV_MOCK_SESSION;
     }
     return null;
   }
   ```
   When `isDemoMode` is `false`, it returns `null`. `DEV_MOCK_SESSION` is neither imported nor returned.
3. **Client Query Guard (`src/lib/clients/queries.ts`):**
   In `listClients()` (lines 278–285):
   ```typescript
   } catch (err) {
     const { isDemoMode } = await import('@/lib/env');
     if (isDemoMode && !client) {
       const { queryDevClients } = await import('@/lib/auth/dev-mock');
       return queryDevClients(filters);
     }
     throw err;
   }
   ```
   If a network or database failure occurs outside demo mode, the error is re-thrown (`throw err;`). The app never serves fixtures in place of production data.

---

## 2. Invite Token Handling

### 2.1 Cryptographic CSPRNG Hex Token Constraint (`/^[0-9a-f]{64}$/i`)

Client invitations rely on 32-byte cryptographic random tokens generated via `crypto.randomBytes(32).toString('hex')`. The raw token is 64 hexadecimal characters.

In `src/lib/auth/invite-token.ts`:
```typescript
export const TOKEN_REGEX = /^[0-9a-f]{64}$/i;
export const INVALID_OR_EXPIRED_INVITE_MESSAGE = 'Invalid or expired invitation link';

export function isValidInviteToken(token: unknown): token is string {
  return typeof token === 'string' && TOKEN_REGEX.test(token);
}
```

---

### 2.2 Server Action Enforcement (`src/app/(auth)/invite/[token]/actions.ts`)

Every server action that handles invite tokens gates all operations behind `isValidInviteToken(token)` before performing any downstream call:

1. `sendInviteOtp(token, email)` (lines 17–19):
   ```typescript
   if (!isValidInviteToken(token)) {
     return { ok: false, message: INVALID_OR_EXPIRED_INVITE_MESSAGE };
   }
   ```
   *Guarantees zero calls to `supabase.auth.signInWithOtp` for malformed tokens.*

2. `verifyAndAcceptInvite(token, email, otp)` (lines 59–61):
   ```typescript
   if (!isValidInviteToken(token)) {
     return { ok: false, message: INVALID_OR_EXPIRED_INVITE_MESSAGE };
   }
   ```
   *Guarantees zero calls to `supabase.auth.verifyOtp` or `supabase.rpc('accept_client_invite')` for malformed tokens.*

3. `sendInviteOtpAction(formData)` (lines 100–102):
   ```typescript
   if (!isValidInviteToken(token)) {
     redirect('/login');
   }
   ```
   *Redirects immediately to `/login` without reflecting or interpolating the bad token into URL parameters.*

4. `verifyAndAcceptInviteAction(formData)` (lines 127–129):
   ```typescript
   if (!isValidInviteToken(token)) {
     redirect('/login');
   }
   ```
   *Redirects immediately to `/login` without reflecting or interpolating the bad token into URL parameters.*

---

### 2.3 Injection & Fuzzing Test Coverage (`src/tests/auth/invite.test.ts`)

Sections 5 and 6 of `src/tests/auth/invite.test.ts` execute 27 automated integration tests against an array of malicious inputs:

| Payload Category | Test Inputs | Expected Result | Verified Result |
|---|---|---|:---:|
| **Path Traversal / LFI** | `../evil`, `../../etc/passwd`, `../login`, `/portal` | Rejected / Redirect to `/login` | **PASS** |
| **Open Redirect / SSRF** | `https://malicious.com` | Rejected / Redirect to `/login` | **PASS** |
| **Non-Hex Characters** | `'g'.repeat(64)`, `'z'.repeat(64)`, `'!'.repeat(64)`, `'a'.repeat(63) + 'g'` | Rejected / Redirect to `/login` | **PASS** |
| **Length Mismatch** | `''` (empty), `'a'`, `'a'.repeat(32)`, `'a'.repeat(63)`, `'a'.repeat(65)`, `'a'.repeat(128)` | Rejected / Redirect to `/login` | **PASS** |
| **CRLF / HTTP Header Injection** | `'a'.repeat(64) + '\r\n'`, `'\r\n' + 'a'.repeat(64)`, `'a'.repeat(30) + '\r\n' + 'b'.repeat(32)`, `'\n'`, `'\r'` | Rejected / Redirect to `/login` | **PASS** |
| **Type Coercion & Whitespace** | `' ' + 'a'.repeat(64)`, `null`, `undefined`, `12345`, `{}` | Rejected / Redirect to `/login` | **PASS** |
| **Safe Parameter Passing** | Valid 64-char hex token | Accepted & redirected to `/portal` or step 2 | **PASS** |

In all rejection cases:
- `mockSupabase.auth.signInWithOtp` was **not** called.
- `mockSupabase.auth.verifyOtp` was **not** called.
- `mockSupabase.rpc` was **not** called.
- `mockRedirect` was invoked strictly with `/login`, ensuring zero reflection of untrusted user input into redirect URLs.

---

### 2.4 Defense-in-Depth Finding in Page Component

> [!NOTE]
> **Observation (Low Severity / Quality of Implementation):**
> In `src/app/(auth)/invite/[token]/page.tsx` (lines 36–39):
> ```tsx
> const { token } = await params;
> ...
> const supabase = await createClient();
> const { data, error: rpcError } = await (supabase as unknown as { rpc: ... }).rpc('peek_client_invite', {
>   p_token: token,
> });
> ```
> In the Server Component route handler, `token` is passed directly to the `peek_client_invite` RPC without evaluating `isValidInviteToken(token)` first.
> 
> **Impact Analysis:**
> - Non-exploitable: In Postgres, `peek_client_invite` computes `sha256(p_token)` and queries the `client_invites` table with parameterized queries. If the token is invalid, the query returns no rows, and the page renders the standard "Invitation not found or expired" screen.
> - Recommendation: To eliminate unnecessary database calls on malformed requests, add an early guard at line 29 of `page.tsx`:
>   ```tsx
>   if (!isValidInviteToken(token)) {
>     return <InvitationNotFoundView />;
>   }
>   ```

---

## 3. Secret Exposure in Client Bundles

### 3.1 Verification of `SUPABASE_SERVICE_ROLE_KEY` Isolation

The Supabase `SUPABASE_SERVICE_ROLE_KEY` possesses superuser rights that bypass all PostgreSQL Row-Level Security (RLS) policies.

#### Audit Findings:
1. **Absence of `NEXT_PUBLIC_` Prefix:**
   The service role key is strictly named `SUPABASE_SERVICE_ROLE_KEY`. Next.js bundlers (Turbopack and Webpack) automatically exclude non-`NEXT_PUBLIC_` environment variables from client bundles.
2. **Build-Time Enforced Isolation (`src/lib/supabase/admin.ts`):**
   ```typescript
   import 'server-only';
   ...
   export function createAdminClient(...) { ... }
   ```
   The `import 'server-only'` boundary guarantees that if any client-side file imports `createAdminClient`, the Next.js compilation step fails immediately.
3. **Runtime Stripping in `src/lib/env.ts`:**
   ```typescript
   // src/lib/env.ts:56-58
   SUPABASE_SERVICE_ROLE_KEY: isServer
     ? process.env.SUPABASE_SERVICE_ROLE_KEY
     : undefined,
   ```
   In client builds, `isServer` (`typeof window === 'undefined'`) evaluates to `false`.
4. **Compiled Client Bundle Evidence (`.next/static/**`):**
   - In `.next/static/chunks/40_-3woodskn-.js`, the variable evaluates to:
     ```javascript
     SUPABASE_SERVICE_ROLE_KEY:void 0
     ```
   - A global binary search across all files in `.next/static/` for the Supabase service role secret token pattern (`EGIM96RAZx35lJzdJsyH...`) returned **0 matches**. The key is completely absent from browser assets.
5. **Client Component Scan (`src/**`):**
   All 17 `'use client'` files across `src/app` and `src/components` were audited:
   - None import `admin.ts`, `createAdminClient`, or reference `SUPABASE_SERVICE_ROLE_KEY`.
   - Browser client initialization (`src/lib/supabase/browser.ts`) references only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

---

### 3.2 Environment Template Hygiene (`.env.example` & `.gitignore`)

1. **`.env.example` Inspection:**
   - Contains safe placeholders and local Docker Supabase demo keys (`iss: "supabase-demo"`).
   - `NEXT_PUBLIC_DEMO_MODE=false` is default and clearly commented.
   - `SUPABASE_SERVICE_ROLE_KEY` is listed without any `NEXT_PUBLIC_` prefix under the server configuration section.
2. **`.gitignore` Enforcements:**
   - `.env`, `.env.*`, and `.env*.local` are explicitly ignored.
   - `!.env.example` is the sole exception allowed in version control.
   - Verified that `.env.local` is untracked by Git.

---

## 4. Test Verification Summary

All test suites were executed against Vitest v5.0.5:

```text
 RUN  v5.0.5 C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main

 ✓ src/tests/uploads/upload-flow.test.ts (10 tests)
 ✓ src/lib/uploads/client/__tests__/downscale.test.ts (11 tests)
 ✓ src/tests/auth/isolation.test.ts (14 tests)
 ✓ src/tests/clients/invites.test.ts (4 tests)
 ✓ src/lib/auth/__tests__/dev-mock.test.ts (9 tests)
 ✓ src/tests/auth/signup.test.ts (32 tests)
 ✓ src/tests/clients/isolation.test.ts (4 tests)
 ✓ src/tests/uploads/validation-quota.test.ts (14 tests)
 ✓ src/tests/auth/invite.test.ts (27 tests)
 ✓ src/tests/clients/permissions.test.ts (5 tests)
 ✓ src/tests/clients/crud.test.ts (14 tests)
 ✓ src/lib/gst/__tests__/gstin.test.ts (18 tests)
 ✓ src/lib/auth/__tests__/session.test.ts (26 tests)
 ✓ src/lib/uploads/client/__tests__/useDocumentStatus.test.ts (16 tests)
 ✓ src/lib/uploads/__tests__/hash.test.ts (14 tests)
 ✓ src/lib/__tests__/money.test.ts (21 tests)
 ✓ src/lib/uploads/__tests__/sniff.test.ts (37 tests)
 ✓ src/lib/uploads/__tests__/paths.test.ts (18 tests)
 ✓ src/lib/__tests__/period.test.ts (11 tests)
 ✓ src/lib/auth/__tests__/redirect.test.ts (40 tests)
 ✓ src/lib/uploads/client/__tests__/queue.test.ts (15 tests)
 ✓ src/tests/uploads/access-isolation.test.ts (8 tests)
 ✓ src/tests/clients/search.test.ts (5 tests)

 Test Files  23 passed (23)
      Tests  373 passed (373)
   Duration  2.39s
```

---

## 5. Security Recommendations

1. **Server Component Token Validation (Defense-in-Depth):**
   Add `isValidInviteToken(token)` validation to `src/app/(auth)/invite/[token]/page.tsx` before executing the `peek_client_invite` RPC to save database roundtrips on invalid traffic.
2. **CI Environment Assertions:**
   In production deployment workflows (e.g. GitHub Actions / Vercel), add an automated verification step ensuring:
   - `NEXT_PUBLIC_DEMO_MODE` is either unset or strictly `"false"`.
   - `SUPABASE_SERVICE_ROLE_KEY` is populated only in server environment settings and never added to Vercel client environment variable scopes.

---
*End of Report.*
