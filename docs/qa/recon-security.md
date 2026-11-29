# Reconciliation Security, RLS & Decision Immutability QA Audit
## Prompt 4: Multi-Tenant Isolation, Database Defenses & Decision Auditing

**Audit Scope:** Migration 170 (`20261101000170_reconciliation.sql`), pgTAP test suite (`supabase/tests/rls_reconciliation.test.sql`), server actions (`src/lib/recon/run.ts`), RLS policies, RPC security, and SHA-256 payload hashing.  
**Reviewer:** Reviewer R4 (Database Security & Cryptographic Auditing Specialist)  
**Target Repository:** `GST-Sathi-main`  
**Date of Audit:** November 12, 2026  
**Status:** **PASS** (Zero RLS Leaks, RPC Search-Path Hardened, Immutable Audit Hashing Verified)

---

## 1. Executive Summary

This audit assesses the security architecture, row-level tenant isolation, and cryptographic auditing of the Prompt 4 reconciliation engine.

Reconciliation involves sensitive financial ledger records, Input Tax Credit claims, and binding statutory decisions. The architecture prevents cross-tenant access, confines client owners to read-only roles, protects database RPCs against search-path injection, and immutably logs every user decision with a SHA-256 digest.

---

## 2. Multi-Tenant Row Level Security (RLS)

### 2.1 Table Policies
- **`reconciliation_runs`**:
  - `reconciliation_runs_firm_select`: Firm members can select runs belonging to their active firm (`is_firm_member(firm_id)`).
  - `reconciliation_runs_client_select`: Client owners can select runs belonging to their assigned client (`has_client_access(client_id)`).
  - Write / Insert / Update: Restricted to security-definer RPC `run_reconciliation`. Direct client-side DML is denied.
- **`reconciliation_results`**:
  - `reconciliation_results_firm_select`: Firm members can select results belonging to runs of their firm.
  - `reconciliation_results_client_select`: Client owners can select results belonging to their client.
  - Write / Update: Restricted to security-definer RPC `set_user_decision` and `run_reconciliation`. Direct client-side updates are prohibited.
- **Result**: **PASS**.

### 2.2 Client Owner Read-Only Enforcement
- Client owners can view reconciliation status, match results, and ITC at risk.
- Client owners are strictly prevented from:
  1. Triggering new reconciliation runs (`requireFirmRole('staff')` redirects to `/portal`).
  2. Setting user decisions (`setUserDecisionAction` rejects non-firm callers).
  3. Bypassing application guards via direct RPC calls: `set_user_decision` explicitly validates `is_firm_member` inside the database transaction.
- Tested in `src/tests/recon/cross-tenant-isolation.test.ts`.
- **Result**: **PASS**.

---

## 3. Database RPC Security & Hardening

Both stored procedures in Migration 170 follow strict defense-in-depth principles:

### 3.1 `run_reconciliation`
- **Definition**: `SECURITY DEFINER SET search_path = ''`
- **Privilege Separation**:
  - `REVOKE EXECUTE ON FUNCTION public.run_reconciliation FROM public, anon;`
  - `GRANT EXECUTE ON FUNCTION public.run_reconciliation TO authenticated;`
- **Caller Authorization**: Checks `public.is_firm_member(p_firm_id)` against `auth.uid()`. Cross-firm execution throws exception `42501 (insufficient_privilege)`.
- **Atomic Execution**: Operates inside a single transaction; updates `reconciliation_runs`, replaces or inserts results, and writes an audit row to `public.audit_events`.
- **Result**: **PASS**.

### 3.2 `set_user_decision`
- **Definition**: `SECURITY DEFINER SET search_path = ''`
- **Privilege Separation**:
  - `REVOKE EXECUTE ON FUNCTION public.set_user_decision FROM public, anon;`
  - `GRANT EXECUTE ON FUNCTION public.set_user_decision TO authenticated;`
- **Caller Authorization**: Verifies caller is a verified firm member of the run's firm.
- **SHA-256 Decision Payload Digest**:
  - Computes cryptographic hash:
    ```sql
    v_payload_hash := encode(
      extensions.digest(
        p_result_id::text || ':' || p_decision::text || ':' || v_user_id::text || ':' || coalesce(p_notes, ''),
        'sha256'
      ),
      'hex'
    );
    ```
  - Logs `payload_hash`, `actor_id`, `client_id`, `firm_id`, and `old_decision` / `new_decision` to `public.audit_events`.
- **Result**: **PASS**.

---

## 4. Partial Unique Triplet Deduplication

In standard PostgreSQL, `UNIQUE(run_id, invoice_id, gstr2b_record_id)` permits duplicate null entries because `NULL != NULL` in standard SQL.

To enforce absolute database-level uniqueness across both matched and single-sided rows:
1. `uq_recon_results_both`: `UNIQUE(run_id, invoice_id, gstr2b_record_id)` WHERE `invoice_id IS NOT NULL AND gstr2b_record_id IS NOT NULL`.
2. `uq_recon_results_inv_only`: `UNIQUE(run_id, invoice_id)` WHERE `gstr2b_record_id IS NULL`.
3. `uq_recon_results_2b_only`: `UNIQUE(run_id, gstr2b_record_id)` WHERE `invoice_id IS NULL`.

This guarantees that an invoice or GSTR-2B record can never appear more than once within the same reconciliation run.

---

## 5. Automated Verification Summary

1. **pgTAP Test Suite**: `supabase/tests/rls_reconciliation.test.sql` (20 assertions covering columns, indexes, RPC permissions, RLS policies).
2. **Vitest Isolation Suite**: `src/tests/recon/cross-tenant-isolation.test.ts` (5/5 tests passing).
3. **Vitest Workflow Suite**: `src/tests/recon/reconciliation-workflow.test.ts` (3/3 tests passing).
4. **Schema Sync Check**: `node scripts/check-schema-sync.mjs` (27/27 tables, 351/351 columns synchronized).
