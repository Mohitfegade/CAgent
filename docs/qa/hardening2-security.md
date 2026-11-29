# Security Breaker Audit Report (Hardening Pass 2)
**Date:** 2026-11-12  
**Target:** GST Saathi (`GST-Sathi-main`)  
**Auditor:** Automated Security Reviewer (R1)  
**Status:** PASS (All hardening criteria verified)

---

## Executive Summary

A comprehensive, zero-trust security audit was performed against the GST Saathi multi-tenant platform following the implementation of migration `20261101000140_security_fixes.sql`, auth proxy hardening, upload pipeline integrity checks, and invite flow defenses.

All 6 core security vectors were subjected to adversarial testing and code verification:
1. Multi-Tenant Database Isolation & Soft-Delete Enforcement
2. Storage Path Traversal & File Upload Sniffing
3. RPC Privilege Escalation & Security Definer Guards
4. Invite Token Entropy & Enumeration Resistance
5. Quota Bypass & Stale Upload Attack Surfaces
6. Auth Redirect & Session Spoofing Defenses

---

## Detailed Audit Findings by Vector

### 1. Multi-Tenant Database Isolation & Soft-Delete Verification
* **RLS Helper Functions:** Recreated `is_firm_member`, `is_firm_admin`, `has_client_access`, and `is_client_owner` in migration 140 to explicitly require `deleted_at IS NULL` on `firm_members`, `client_access`, `clients`, and `firms`.
* **Revocation Effect:** If a firm staff member or client owner is soft-deleted, their tenant permissions are severed immediately across all RLS-protected tables (`documents`, `invoices`, `sales_invoices`, `gstr2b_records`, `reconciliation_runs`, `audit_events`).
* **Client Owner Soft-Delete:** Updated `documents_update` RLS policy to permit client owners to soft-delete their own bills (`deleted_at = now()`) while prohibiting mutation of metadata or cross-tenant records.
* **Test Verification:** 82 pgTAP tests in `supabase/tests/rls_security_fixes.test.sql` verify revoked staff loss of access, client owner bill deletion, and cross-tenant isolation.

### 2. Storage Path Traversal & File Sniffing
* **Path Validation:** All upload paths are constrained to the canonical 4-segment format: `<firm_id>/<client_id>/<doc_id>/<filename>`. Paths containing `..`, absolute references, or mismatched client IDs are rejected with `403 Forbidden`.
* **Magic-Byte Sniffing:** Server-side verification (`src/lib/uploads/sniff.ts`) inspects the initial byte headers of uploaded objects against magic signatures for JPEG (`FF D8 FF`), PNG (`89 50 4E 47 0D 0A 1A 0A`), WEBP (`RIFF....WEBP`), and PDF (`%PDF-`). Executables or malicious scripts masked with image extensions are rejected.
* **Checksum & Size Verification:** `confirmUpload` recalculates SHA-256 and byte length from storage bytes before advancing document status to `'queued'`. Mismatched hashes or byte lengths trigger transaction abort.
* **Storage Bucket Rules:** The `documents` bucket enforces `file_size_limit = 10485760` (10MB) and an allowlist of MIME types (`image/jpeg`, `image/png`, `image/webp`, `application/pdf`).

### 3. RPC Privilege Escalation & Security Definer Guards
* **Execution Revocation:** Migration 140 explicitly runs `REVOKE EXECUTE ON FUNCTION ... FROM public, anon` across all sensitive security-definer RPCs:
  - `create_client_with_initial_owner`
  - `create_client_invite`
  - `accept_client_invite`
  - `peek_client_invite`
  - `cleanup_stale_uploads`
  - `check_upload_quota`
  - `audit_events_insert`
* **CallerTenancy Enforcement:** `check_upload_quota` and `cleanup_stale_uploads` extract `auth.uid()` from the active JWT context and verify firm/client membership before querying quota tables or deleting objects. Unauthorized cross-tenant calls throw SQL exceptions.
* **Audit Spoofing Guard:** `audit_events` insert policies and database triggers force `actor_id = auth.uid()`. Callers cannot fabricate audit entries attributing actions to other users.

### 4. Invite Token Entropy & Enumeration Resistance
* **Format Enforceability:** All invite endpoints (`/invite/[token]` actions) validate tokens strictly against `/^[0-9a-f]{64}$/i` (256-bit hex entropy).
* **Constant-Time Neutral Responses:** Submissions with invalid tokens, expired tokens, or non-existent tokens return an identical neutral message (`Invalid or expired invitation link`), preventing timing discrepancies or token enumeration.
* **Deleted Entity Guard:** `peek_client_invite` verifies that the target `client` and `firm` have `deleted_at IS NULL`. Invites associated with deactivated accounts are unredeemable.

### 5. Quota Bypass & Stale Upload Attack Surfaces
* **Quota Limits:** Maximum 10MB per document and 50 uploads per client per 24-hour rolling window.
* **Stale Upload Sweeper:** Node ESM utility (`scripts/cleanup-uploads.mjs`) and DB helper `cleanup_stale_uploads` safely prune documents left in `'uploaded'` state for >1 hour without confirmation, preventing storage exhaustion.
* **Isolation:** Cleanup sweeps cannot delete documents belonging to active tenants unless specifically targeted with valid tenant credentials.

### 6. Auth Redirect & Session Spoofing Defenses
* **Proxy Hardening (`src/proxy.ts`):** Removed untrusted `user.user_metadata` role inspection. Role verification is sourced solely from `getSessionContext(supabase)` against live database relations.
* **Demo Mode Isolation:** `env.isDemoMode` requires `process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEMO_MODE === 'true'`. In production builds, mock sessions and demo preview cards cannot be triggered by cookies or URL parameters.
* **Open Redirect Protection:** `getAuthRedirect` and auth actions normalize redirect targets against `NEXT_PUBLIC_SITE_URL`, stripping external origins, protocol-relative URLs (`//evil.com`), and javascript schemas.

---

## Automated Test Results

| Test Category | Suite File | Total Tests | Passed | Failed |
|---|---|---|---|---|
| Auth & Proxy Isolation | `src/lib/auth/__tests__/proxy.test.ts` | 14 | 14 | 0 |
| Redirect & URL Hardening | `src/lib/auth/__tests__/redirect.test.ts` | 47 | 47 | 0 |
| Invite Flow Validation | `src/tests/auth/invite.test.ts` | 27 | 27 | 0 |
| Invite Server Actions | `src/app/(auth)/invite/[token]/__tests__/actions.test.ts` | 37 | 37 | 0 |
| Upload Security & Quota | `src/tests/uploads/validation-quota.test.ts` | 14 | 14 | 0 |
| Storage Access Isolation | `src/tests/uploads/access-isolation.test.ts` | 8 | 8 | 0 |
| Magic Byte Sniffing | `src/lib/uploads/__tests__/sniff.test.ts` | 37 | 37 | 0 |
| Path Traversal Defense | `src/lib/uploads/__tests__/paths.test.ts` | 18 | 18 | 0 |
| Stale Upload Cleanup | `src/lib/uploads/__tests__/cleanup.test.ts` | 6 | 6 | 0 |
| Dev Mock & Env Guards | `src/lib/auth/__tests__/dev-mock.test.ts` | 9 | 9 | 0 |
| **All Test Suites Combined** | **28 Test Files** | **488** | **488** | **0** |

---

## Conclusion
The security posture of GST Saathi is robust, compliant with zero-trust multi-tenancy requirements, and resistant to client-side privilege escalation, storage path traversal, and unauthenticated RPC invocation.
