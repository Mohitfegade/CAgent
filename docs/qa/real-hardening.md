# Lane D Reality Audit: Prompt 0 Documentation & Security Hardening

**Audit Date:** 2026-11-12  
**Scope:** Prompt 0 & Hardening reality audit against actual source code, SQL migrations, scripts, and CI configuration (earlier docs/QA reports were not relied upon as proof).

## Verdict Legend

- **DONE**: Verified complete and enforced in actual source code, SQL migrations, or CI configuration.
- **PARTIAL**: Implemented in part, but contains verified gaps, inconsistencies, scope omissions, or enforcement edge cases.
- **MISSING**: Specified or expected, but absent from code, SQL, or CI.
- **FAKE**: Claimed or scaffolded without real backing enforcement.

---

## Executive Summary

| Audit Area | Item | Verdict | Primary Proof |
|---|---|---|---|
| **Part 1: Docs** | Core planning/rules docs exist (`AGENT_HEADER.md`, `STORY.md`, `PROMPT_PLAN.md`, `RULES_TO_VERIFY.md`) | **DONE** | [`AGENT_HEADER.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/AGENT_HEADER.md), [`STORY.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/STORY.md), [`PROMPT_PLAN.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/PROMPT_PLAN.md), [`RULES_TO_VERIFY.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/RULES_TO_VERIFY.md) |
| **Part 1: Docs** | Internal consistency across docs & vs actual codebase (`Prompts 0–10`) | **PARTIAL** | Conflicting pass counts, case FSMs, wording rules, `pnpm` vs `npm`, and Prompts 5/6/8/9 routes/modules absent in `src/` |
| **Part 2: Hardening** | RLS `deleted_at is null` inside helper functions | **DONE** | [`20261101000140_security_fixes.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000140_security_fixes.sql#L14-L129) |
| **Part 2: Hardening** | `anon` EXECUTE revokes on `SECURITY DEFINER` RPCs | **PARTIAL** | All 16 business/worker RPCs & 3 triggers revoked from `anon`; 5 RLS helper predicates intentionally remain `public`-callable |
| **Part 2: Hardening** | Proxy / auth `user_metadata` removal | **DONE** | [`src/proxy.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/proxy.ts#L52-L66), [`src/lib/auth/session.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/auth/session.ts#L92-L191) |
| **Part 2: Hardening** | Forgot-password redirect / open redirect hardening | **DONE** | [`forgot-password/actions.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(auth)/forgot-password/actions.ts#L13-L65), [`src/lib/auth/redirect.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/auth/redirect.ts#L115-L177) |
| **Part 2: Hardening** | Invite OTP / token peek hardening | **PARTIAL** | `peek_client_invite` hardened, but `accept_client_invite` omits `deleted_at is null` & `lower(p_token)`, and invites are not email-bound |
| **Part 2: Hardening** | `deleteDocument` affected-rows check | **PARTIAL** | DB soft-delete fails closed on 0 rows, but `deleteDocument` does not touch storage and `cleanupStaleUploads` omits affected-rows check |
| **Part 2: Hardening** | Storage `documents` bucket limits (10 MB, JPEG/PNG/WebP/PDF) | **DONE** | [`20261101000140_security_fixes.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000140_security_fixes.sql#L414-L426), [`src/lib/uploads/limits.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/limits.ts#L6-L20) |
| **Part 2: Hardening** | Demo-mode gating (`NODE_ENV !== 'production'` + explicit opt-in) | **DONE** | [`src/lib/env.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/env.ts#L71-L138), [`src/lib/auth/dev-mock.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/auth/dev-mock.ts#L15-L324) (Note: `DEMO_SAFE` identifier does not exist; uses `checkIsDemoMode` / `isDemoMode`) |
| **Part 2: Hardening** | CI workflow checks | **PARTIAL** | [`ci.yml`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/.github/workflows/ci.yml#L28-L55) runs lint, typecheck, Vitest, schema sync, token check, and build; `db:test`, `db:reset`, evals, and smoke-test do not run in CI |

---

## Part 1: Documentation Reality & Internal Consistency Audit

### 1.1 Document Inventory & Scope

1. **[`docs/AGENT_HEADER.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/AGENT_HEADER.md)** (251 lines) — **DONE**:
   - Establishes foundational architecture and engineering rules: IMS-first compliance, human-only GST portal filing, no live GSTN/GSP APIs, AI read/explain with regex number verification, SHA-256 audit payloads, mock-data hygiene, `[MEASURE]` discipline, strict statutory wording rules (banning `"IMS is mandatory since April 2026"` and specific fixed interest rates; mandating `"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th"` and `"Interest under Section 50"`), Light Theme Only + 8 design tokens, Next.js 16 `connection()` + `<Suspense>`, multi-agent lane boundaries, and the 4-step verification/close protocol.
2. **[`docs/STORY.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/STORY.md)** (729 lines) — **DONE**:
   - Product narrative, field context, IMS workflow, 3 user personas (Owner, Intake Associate, Accountant/CA), Modules `M1`–`M9`, 7 non-goals, monthly compliance calendar, RLS tenancy model, and CGST Section 36 72-month retention rules.
3. **[`docs/PROMPT_PLAN.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/PROMPT_PLAN.md)** (471 lines) — **DONE (as plan doc)**:
   - Defines an 11-prompt execution roadmap (**Prompt 0 through Prompt 10**) with owned files, routes, migrations, and acceptance criteria (`AC-00` through `AC-10`). Covers Foundation (`P0`), Extraction (`P1`), Bill Review (`P2`), Rules & GSTR-2B (`P3`), Reconciliation & IMS (`P4`), Case Agent (`P5`), Exports (`P6`), Accountant Cockpit (`P7`), Vernacular Chasers (`P8`), Benchmarks (`P9`), and Hardening/Submission (`P10`).
4. **[`docs/RULES_TO_VERIFY.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/RULES_TO_VERIFY.md)** (741 lines) — **DONE (as pre-prod checklist)**:
   - Statutory GST checklist (`RULE-01` through `RULE-18`) requiring CA verification before production use. All 18 rules remain marked `UNVERIFIED`, the sign-off block is empty, and it carries a `TODO(CA-VERIFY)` gate for real GSTN GSTR-2B JSON and IMS CSV validation.

### 1.2 Verified Internal & Doc-vs-Reality Divergences (**PARTIAL**)

1. **Reconciliation Pass Count (`STORY.md` vs `PROMPT_PLAN.md`)**:
   - [`STORY.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/STORY.md#L294-L333) specifies a **4-pass** reconciliation engine (Pass 1 Exact, Pass 2 Normalized Fuzzy, Pass 3 Amount Tolerance, Pass 4 Date Windowing & Period Shift).
   - [`PROMPT_PLAN.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/PROMPT_PLAN.md#L44) and [`Prompt 4`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/PROMPT_PLAN.md#L225-L228) specify a **3-pass** algorithm.
2. **Supplier Dispute Case State Machine (`STORY.md` vs `PROMPT_PLAN.md`)**:
   - [`STORY.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/STORY.md#L401-L418) defines states `OPEN -> CONTACTED -> SUPPLIER_RESPONDED -> ESCALATED -> LEGAL_HOLD -> RESOLVED -> CLOSED`.
   - [`PROMPT_PLAN.md` Prompt 5](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/PROMPT_PLAN.md#L267-L269) defines `DETECTED -> CASE_OPENED -> CHASER_SENT -> VENDOR_ACKNOWLEDGED -> AMENDED_IN_IMS -> RESOLVED` plus `WRITTEN_OFF`.
3. **Unmeasured Benchmark Numbers (`AGENT_HEADER.md` vs `STORY.md`)**:
   - [`AGENT_HEADER.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/AGENT_HEADER.md) §2.5 prohibits presenting unmeasured performance claims without `[MEASURE]`.
   - [`STORY.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/STORY.md#L598-L610) Module `M9` presents un-tagged claimed numbers (`45 to 60 Minutes`, `10,000 / minute`, `99.8% (Multi-Pass)`, `0%`, `< 0.5% of clients`, `100% Cryptographic`).
4. **Statutory Interest Rate Wording (`AGENT_HEADER.md` vs `RULES_TO_VERIFY.md`)**:
   - [`AGENT_HEADER.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/AGENT_HEADER.md#L86-L90) prohibits stating specific fixed interest rates and mandates `"Interest under Section 50"`.
   - [`RULES_TO_VERIFY.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/RULES_TO_VERIFY.md#L237) and [line 249](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/RULES_TO_VERIFY.md#L249) state `18% p.a.` under `RULE-06` (though `RULE-03` notes the engine should not hardcode a single fixed rate without legal sign-off).
5. **Package Manager & Script Mismatches (`AGENT_HEADER.md` & `PROMPT_PLAN.md` vs `package.json` & `ci.yml`)**:
   - Both [`AGENT_HEADER.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/AGENT_HEADER.md#L204-L228) and [`PROMPT_PLAN.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/PROMPT_PLAN.md#L448-L456) specify `pnpm` commands (`pnpm db:reset`, `pnpm types:generate` in `AGENT_HEADER.md` vs `pnpm db:types` in `PROMPT_PLAN.md`, and `pnpm smoke-test` in `PROMPT_PLAN.md`).
   - Actual repository uses `npm` (`package-lock.json` and [`.github/workflows/ci.yml`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/.github/workflows/ci.yml#L29-L52)); [`package.json`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/package.json#L8-L26) defines `db:types` (not `types:generate`) and has **no** `smoke-test` npm script even though [`scripts/smoke-test.mjs`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/smoke-test.mjs) exists.
6. **`PROMPT_PLAN.md` Scope vs Actual Codebase**:
   - **Prompts 0–4, 7, and 10** are implemented in `src/` and `supabase/migrations/`, though several paths differ from `PROMPT_PLAN.md` (e.g., `src/lib/recon/*` vs `src/lib/reconciliation/*`, [`parse-json.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/gstr2b/parse-json.ts) vs `json-parser.ts`, [`src/server/extraction/*`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/server/extraction/pipeline.ts) + [`src/lib/extraction/*`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/extraction/types.ts), and `gstr2b/page.tsx` vs `import/page.tsx`).
   - **Prompts 5, 6, and 8** (`src/lib/cases/*`, `/app/clients/[id]/cases`, `src/lib/export/*`, `/app/clients/[id]/exports`, `src/lib/chasers/*`, `src/components/chasers/*`) are **MISSING** from `src/` (only underlying SQL tables exist in `070_sales_returns.sql` and `090_audit_alerts.sql`).
   - **Prompt 9** (`scripts/benchmark-*.mjs`, `docs/BENCHMARKS.md`) paths do not exist under those names, though [`scripts/eval-extraction.mjs`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/eval-extraction.mjs) and [`scripts/eval-recon.mjs`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/eval-recon.mjs) exist.

---

## Part 2: Hardening Verification (Code, SQL & CI Evidence)

### 2.1 RLS `deleted_at is null` Inside Helper Functions — **DONE**

- **Original Gap:** [`20261101000000_base.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000000_base.sql#L48-L145) created `is_firm_member`, `is_firm_admin`, `has_client_access`, and `is_client_owner` without filtering `deleted_at is null`.
- **Hardening Proof:** [`20261101000140_security_fixes.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000140_security_fixes.sql#L14-L129) idempotently replaces all four functions (`SECURITY DEFINER`, `set search_path = ''`, preserving parameter names `firm`/`client`):
  - [`is_firm_member(firm uuid)`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000140_security_fixes.sql#L14-L35): checks `fm.deleted_at is null and f.deleted_at is null`.
  - [`is_firm_admin(firm uuid)`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000140_security_fixes.sql#L38-L60): checks `fm.role = 'admin' and fm.deleted_at is null and f.deleted_at is null`.
  - [`has_client_access(client uuid)`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000140_security_fixes.sql#L63-L102): checks `ca.deleted_at is null and c.deleted_at is null and f.deleted_at is null` (and `c.firm_id = ca.firm_id`) on direct grants, and `c.deleted_at is null and f.deleted_at is null and fm.deleted_at is null` on firm grants.
  - [`is_client_owner(client uuid)`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000140_security_fixes.sql#L105-L129): checks `ca.role = 'owner' and ca.deleted_at is null and c.deleted_at is null and f.deleted_at is null` (with `c.firm_id = ca.firm_id`).
- **Note:** [`is_platform_admin()`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000000_base.sql#L148-L163) queries `public.platform_admins`, which has no `deleted_at` column.
- **Database Tests:** Verified by pgTAP tests in [`rls_security_fixes.test.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/tests/rls_security_fixes.test.sql) (tests not executed in this audit).

### 2.2 `anon` EXECUTE Revokes on `SECURITY DEFINER` RPCs — **PARTIAL**

Earlier migrations ([`100_invites.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000100_invites.sql#L234-L237) and [`120_uploads.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000120_uploads.sql#L235-L238)) explicitly granted `EXECUTE` to `anon` on all 8 invite and upload RPCs. Subsequent hardening revoked `public` and `anon` across all business, worker, and trigger `SECURITY DEFINER` functions:

- **Migrations 090–120 (fixed in `140_security_fixes.sql` lines 295–323):**
  - `revoke all ... from public, anon, authenticated, service_role` + narrow `grant execute` to `authenticated` (and `service_role` only for `peek_client_invite` and `cleanup_stale_uploads`) on all 8 business RPCs: `create_firm_with_admin`, `create_client_invite`, `peek_client_invite`, `accept_client_invite`, `check_upload_quota`, `cleanup_stale_uploads`, `confirm_document_upload`, `fail_document_upload`.
  - `revoke all ... from public, anon` on all 3 `SECURITY DEFINER` trigger functions (`prevent_audit_modification`, `audit_entity_change`, `check_client_archive_permission`).
- **Subsequent Migrations (130, 150, 160, 170):**
  - [`130_extraction.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000130_extraction.sql#L524-L530): `claim_next_document`, `complete_extraction`, `fail_extraction` -> `REVOKE EXECUTE ... FROM public, anon, authenticated; GRANT ... TO service_role`.
  - [`150_review.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000150_review.sql#L476-L483): `approve_invoice`, `reject_invoice`, `save_invoice_edits` -> `REVOKE EXECUTE ... FROM public, anon; GRANT ... TO authenticated, service_role`.
  - [`160_rules_import.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000160_rules_import.sql#L235-L236): `import_gstr2b_batch` -> `revoke all ... from public, anon; grant ... to authenticated, service_role`.
  - [`170_reconciliation.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql#L236-L237) and [lines 354–355](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql#L354-L355): `run_reconciliation`, `set_user_decision` -> `revoke execute ... from public, anon; grant ... to authenticated`.
- **Nuance Explaining `PARTIAL`:** As documented in [`140_security_fixes.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000140_security_fixes.sql#L280-L291), the 5 `SECURITY DEFINER` **RLS helper predicate** functions (`is_firm_member`, `is_firm_admin`, `has_client_access`, `is_client_owner`, `is_platform_admin`) intentionally retain default `EXECUTE` for `public`/`anon` because RLS policies across migrations `020`–`090` do not specify `TO authenticated`, so revoking `EXECUTE` from `anon` causes `SELECT` queries by `anon` to error with `42501`. Every helper returns `false` when `auth.uid() is null` (safe, though technically still RPC-callable as `anon`).

### 2.3 Proxy & Auth `user_metadata` Removal — **DONE**

- [`src/proxy.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/proxy.ts#L52-L66) gates session resolution on Supabase auth cookies (`sb-*-auth-token`) and calls [`getSessionContext(supabase)`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/auth/session.ts#L58-L192). It never reads `user_metadata` or `app_metadata`.
- [`src/lib/auth/session.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/auth/session.ts#L92-L191) authenticates via `supabase.auth.getUser()` and queries `public.firm_members` (joined with `firms`) and `public.client_access` (joined with `clients`) with `.is('deleted_at', null)` plus JS-side `deleted_at` filtering. Neither `user_metadata` nor `app_metadata` is trusted for role or tenancy assignment.
- Codebase-wide search across `src/` confirms `user_metadata` and `app_metadata` only appear in [`signup/actions.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(auth)/signup/actions.ts#L150) (writing `full_name` on signup), [`dev-mock.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/auth/dev-mock.ts#L290-L291) (mock `User` shape), and test fixtures ([`proxy.test.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/auth/__tests__/proxy.test.ts#L262-L292) explicitly testing that forged `user_metadata`/`app_metadata` claims are ignored).

### 2.4 Forgot-Password Redirect & Open-Redirect Hardening — **DONE**

- **Forgot-Password Action:** [`src/app/(auth)/forgot-password/actions.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(auth)/forgot-password/actions.ts#L13-L65) does **not** accept any user-supplied `next`, `Origin`, or `Host` header for `redirectTo`. It derives the base origin strictly from [`getConfiguredSiteOrigin()`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(auth)/forgot-password/actions.ts#L36-L42) (`env.NEXT_PUBLIC_SITE_URL` -> `siteConfig.url` -> `'https://gstsaathi.in'`, validated as `http:`/`https:`) and passes hardcoded `redirectTo: \`${origin}/reset-password\`` (lines 63–65). It also returns a constant response (`ok: true`) regardless of whether the email exists (lines 66–82).
- **Reset-Password Action:** [`src/app/(auth)/reset-password/actions.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(auth)/reset-password/actions.ts#L12-L92) ignores any user redirect target and hardcodes `redirect('/login?reset=success')` (line 91).
- **General `next` Sanitization:** [`getValidRedirect`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/auth/redirect.ts#L115-L164) and [`validateRedirectUrl`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/auth/redirect.ts#L172-L177) enforce relative same-origin paths: rejects empty values, `[\r\n\0]`, missing leading `/`, `//`, `/\`, `\`, `:` before `/`, and parses with `new URL(trimmed, 'http://localhost')` verifying `parsed.origin === 'http://localhost'` and re-validating `pathname + search + hash`. [`resolveDestination`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(auth)/login/actions.ts#L23-L62) uses `getValidRedirect(nextParam)` before redirecting after login.
- **Minor Observation:** [`login/page.tsx`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(auth)/login/page.tsx#L168) propagates raw `nextParam` into client links to `/forgot-password?next=...` and [line 387](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(auth)/login/page.tsx#L387) to `/signup?next=...`, though neither destination reads `next` (both ignore it and redirect to fixed internal paths).

### 2.5 Invite OTP / Token Peek Hardening — **PARTIAL**

- **What is DONE (`peek_client_invite` & App Flow):**
  - [`20261101000140_security_fixes.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000140_security_fixes.sql#L240-L275) hardens `peek_client_invite(p_token text)`: hashes `lower(p_token)` with `extensions.digest(..., 'sha256')`, joins `public.clients c on c.id = ci.client_id and c.firm_id = ci.firm_id` and `public.firms f on f.id = ci.firm_id`, and checks `ci.expires_at > clock_timestamp()`, `ci.accepted_at is null`, `ci.deleted_at is null`, `c.deleted_at is null`, and `f.deleted_at is null`. Direct `anon` execution is revoked (lines 302–303).
  - [`src/app/(auth)/invite/[token]/actions.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(auth)/invite/[token]/actions.ts#L67-L203) validates 64-char hex tokens via `isValidInviteToken`, uses `createAdminClient()` server-side to call `peek_client_invite`, checks `isUsableInviteRecord(data)` before sending email OTP (`signInWithOtp` with `shouldCreateUser: true`), verifies the 6-digit OTP (`verifyOtp`), and calls `accept_client_invite` as the newly authenticated user.
- **Verified Gaps (`PARTIAL`):**
  1. **`accept_client_invite` was NOT hardened in `140_security_fixes.sql`:** In [`20261101000100_invites.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000100_invites.sql#L186-L231), `accept_client_invite(p_token text)` only queries `public.client_invites` (lines 206–212) without joining `clients` or `firms` to check `c.deleted_at is null` / `f.deleted_at is null` or normalizing `lower(p_token)`. An `authenticated` caller invoking `accept_client_invite` directly via Supabase RPC on a token whose client or firm was soft-deleted will still insert/reactivate `client_access`.
  2. **Bearer Token Not Bound to Invited Email:** `client_invites` has no `email` column; anyone who obtains the invite URL can enter any email address in `sendInviteOtp` (`shouldCreateUser: true`), verify OTP on that email, and claim client `owner` access.
  3. **Non-Atomic Session Creation on Failure:** In [`verifyAndAcceptInvite`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(auth)/invite/[token]/actions.ts#L150-L200), `supabase.auth.verifyOtp` establishes a user session cookie before `accept_client_invite` runs; if `accept_client_invite` fails (e.g., already consumed), the user remains signed in with `/no-access` instead of rolling back/signing out.

### 2.6 `deleteDocument` Affected-Rows Check — **PARTIAL**

- **What is DONE (`deleteDocument` & `discardUpload` DB Update):**
  - [`deleteDocument`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/actions.ts#L709-L771) verifies `requireUser()`, checks document existence & permission, executes `.update({ deleted_at: ... }).eq('id', cleanDocId).is('deleted_at', null).select('id')` (lines 747–752), and fails closed if `updateError || !deletedRows || deletedRows.length === 0` (lines 754–756).
  - [`discardUpload`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/actions.ts#L675-L684) similarly checks `!deletedRows || deletedRows.length === 0`.
  - [`20261101000140_security_fixes.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000140_security_fixes.sql#L352-L408) updated `documents_update` and `documents_storage_delete` RLS policies to allow active client owners alongside firm members.
- **Verified Gaps / Caveats (`PARTIAL`):**
  1. **No Storage Object Removal in `deleteDocument`:** Unlike `discardUpload`, `deleteDocument` only soft-deletes the `documents` DB row (`deleted_at`) and never calls `storage.from('documents').remove(...)` (which preserves the file for CGST Section 36 retention, but differs from hard-deleting storage).
  2. **Swallowed Storage Delete Errors in `discardUpload`:** [`discardUpload`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/actions.ts#L661-L665) wraps `supabase.storage.from(STORAGE_BUCKET).remove(...)` in an empty `try/catch` and ignores `{ data, error }`.
  3. **Missing Affected-Rows Check in `cleanupStaleUploads`:** [`src/lib/uploads/cleanup.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/cleanup.ts#L147-L162) checks `removeError` and `removeData.length` for storage removal (lines 125–135), but on the DB soft-delete update it omits `.select('id')` and increments `totalCleaned++` whenever `!updateError` without verifying `deletedRows.length > 0`.

### 2.7 Storage `documents` Bucket Limits — **DONE**

- **Original Gap:** [`20261101000020_documents.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000020_documents.sql#L100-L102) created bucket `'documents'` (`public: false`) with no `file_size_limit` or `allowed_mime_types`.
- **SQL Hardening:** [`20261101000140_security_fixes.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000140_security_fixes.sql#L414-L426) upserts `storage.buckets` (`id = 'documents'`) with `public = false`, `file_size_limit = 10485760` (10 MB, overriding the global `50MiB` default in [`supabase/config.toml`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/config.toml)), and `allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']::text[]`.
- **Application Enforcement:** [`src/lib/uploads/limits.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/limits.ts#L6-L20) enforces `MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024` and the same 4 MIME types, backed by server-side magic-byte sniffing and SHA-256 verification in `confirmUpload` ([`src/lib/uploads/actions.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/uploads/actions.ts#L540-L559)).

### 2.8 Demo-Mode Gating — **DONE**

- Note on naming: `DEMO_SAFE` does not appear anywhere in `src/`, `scripts/`, or `docs/`. The actual runtime gating uses [`checkIsDemoMode()` / `isDemoMode`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/env.ts#L71-L138).
- **Strict Opt-In & Production Kill-Switch:** [`checkIsDemoMode()`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/env.ts#L71-L76) returns `true` **only** when `process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEMO_MODE === 'true'`. Both `env.isDemoMode` (getter, lines 126–128) and `isDemoMode` (line 138) delegate to it.
- **Mock Guard & Proxy Trap:** [`assertDemoMode()`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/auth/dev-mock.ts#L15-L21) throws an explicit `Error` whenever `!checkIsDemoMode()`, and both [`DEV_MOCK_SESSION`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/auth/dev-mock.ts#L312-L317) and [`RAW_DEV_CLIENTS`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/auth/dev-mock.ts#L319-L324) are wrapped in `Proxy` traps invoking `assertDemoMode()` on property access.
- **Proxy / Session / CI:** [`src/proxy.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/proxy.ts#L68-L79) only supplies `DEV_MOCK_SESSION` for `/app*` and `/portal*` when `!session && env.isDemoMode` (ignoring cookies/query/metadata), and [`.github/workflows/ci.yml`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/.github/workflows/ci.yml#L51) builds with `NEXT_PUBLIC_DEMO_MODE: 'false'`.
- **Minor Caveat:** In [`getSessionContext`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/auth/session.ts#L78-L83) and [lines 98–102](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/auth/session.ts#L98-L102), when `isDemoMode` is active locally (`NODE_ENV !== 'production'`), calling `getSessionContext()` directly without an auth cookie returns `DEV_MOCK_SESSION` regardless of route (unlike `proxy.ts`, which scopes bypass to `/app*` and `/portal*`).

### 2.9 CI Steps — **PARTIAL**

- [`.github/workflows/ci.yml`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/.github/workflows/ci.yml#L1-L55) runs on `push`/`pull_request` (`main`, `master`) with Node 20 and executes 6 real checks:
  1. `npm ci` (line 29)
  2. `npm run lint` (`eslint`, line 32)
  3. `npm run typecheck` (`tsc --noEmit`, line 35)
  4. `npm test` (`vitest run`, line 38)
  5. `npm run check:schema` (`node scripts/check-schema-sync.mjs`, line 41 — inspected 980 lines: genuinely parses all `supabase/migrations/*.sql` `CREATE/ALTER TABLE` statements and verifies parity against runtime-loaded Zod schemas in `src/lib/domain/*.ts`)
  6. `npm run check-tokens` (`node scripts/check-tokens.mjs`, line 44 — inspected 239 lines: genuinely scans `src/app` and `src/components` `.ts/.tsx/.css/.js/.jsx` files for hardcoded `#hex` literals outside `@theme`/`:root` in `globals.css` and Satori `ImageResponse` in `icon.tsx`)
  7. `npm run build` (`next build`, lines 46–52, with placeholder Supabase env vars and `NEXT_PUBLIC_DEMO_MODE: 'false'`)
- **What CI Does NOT Run (Gaps):**
  - `npm run db:test` (pgTAP RLS database suite) and `npm run db:reset` are **commented out** at lines 54–55 because Supabase CLI + Docker are not provisioned in CI.
  - `npm run extraction:eval`, `npm run recon:eval`, and `node scripts/smoke-test.mjs` are not executed in CI.
  - [`scripts/check-tokens.mjs`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/check-tokens.mjs#L11) only checks `#hex` literals; it does not scan `rgb(...)`, `rgba(...)`, or `hsl(...)` literals (contrary to `AGENT_HEADER.md` §4.3 / `PROMPT_PLAN.md` Prompt 0).

---

## Part 3: Incidental Hardening Defects Observed During Audit

1. **Runtime-Breaking `audit_events` Inserts in [`20261101000170_reconciliation.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql#L197-L223) & [lines 321–342](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql#L321-L342):**
   - Both `run_reconciliation` and `set_user_decision` run with `set search_path = ''`, yet call unqualified `digest(...)` instead of `extensions.digest(...)` (lines 222 and 321), and cast `entity_id` to `::text` (`v_run_id::text` at line 212, `p_result_id::text` at line 339) when inserting into `public.audit_events.entity_id`, whose column type in [`090_audit_alerts.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000090_audit_alerts.sql#L15) is `uuid not null`. Because CI does not run `db:reset`/`db:test`, this went undetected in CI.
2. **Unnecessary `GRANT SELECT` on `extraction_cache`:**
   - [`20261101000130_extraction.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000130_extraction.sql#L87-L90) enables RLS with zero policies (blocking row reads), yet explicitly runs `GRANT SELECT ON public.extraction_cache TO anon, authenticated;` despite the cache being service-role-only.
3. **`api/extraction/run` Authentication When `CRON_SECRET` Is Unset in Non-Prod:**
   - [`src/app/api/extraction/run/route.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/api/extraction/run/route.ts#L15-L37) fails closed (500/401) in `NODE_ENV === 'production'`, but in non-production environments when `CRON_SECRET` is unset, `POST /api/extraction/run` runs unauthenticated without checking `requireFirmRole()` or `CRON_SECRET`.
