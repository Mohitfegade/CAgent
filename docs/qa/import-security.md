# GSTR-2B & IMS Inward Ingestion Security Audit
## Prompt 3: Tenant Boundary Isolation, Authorization Guards & RPC Security

**Audit Scope:** Multi-tenant isolation, firm role enforcement, recipient GSTIN mismatch barrier, duplicate file hash detection, and PostgreSQL RPC permissions.  
**Reviewer:** Reviewer R2 (Security, Tenancy & Hardening Specialist)  
**Target Repository:** `GST-Sathi-main`  
**Date of Audit:** November 12, 2026  
**Status:** **PASS** (Zero Authorization Leaks, Zero Tenancy Vulnerabilities)

---

## 1. Executive Summary

This security audit verifies multi-tenant isolation, identity checks, and authorization barriers across the GSTR-2B inward ingestion pipeline.

Inward tax returns contain sensitive commercial transaction data between businesses. Cross-client data leaks or cross-firm access would violate taxpayer privacy and Section 158 of the CGST Act.

### Key Security Invariants Verified
1. **Cross-Firm Isolation**: Firm staff cannot trigger imports or access inward data of clients belonging to other firms.
2. **Client Owner Read-Only Access**: Portal client owners cannot invoke mutation RPCs or upload GSTR-2B documents.
3. **Recipient GSTIN Safety Barrier**: Mismatched inward files cannot be imported accidentally without explicit user confirmation.
4. **Cryptographic Deduplication**: SHA-256 file hashing blocks redundant imports.
5. **PostgreSQL RPC Security**: `import_gstr2b_batch` executes with `search_path = ''`, revokes privileges from `anon` and `PUBLIC`, and executes tenancy checks within the function body.

---

## 2. Multi-Tenant Boundary Analysis

### 2.1 Server Action Guards (`import.ts`)
- Both `uploadAndImport` and `importGstr2bFileDirect` invoke:
  ```typescript
  const session = await requireFirmRole('staff');
  ```
- Evaluates:
  1. `session.user` must be authenticated.
  2. `session.firm` must be active and not soft-deleted.
  3. `session.firm.role` must be `'staff'` or `'admin'`. Client owners (`role = 'owner'`) are rejected and redirected to `/no-access`.
  4. Active firm ID is checked against `clients.firm_id`:
     ```typescript
     if (session.firm && client.firm_id !== session.firm.id) {
       return { success: false, error: 'Access denied: Client belongs to a different firm.' };
     }
     ```

### 2.2 Storage & File Boundary
- Storage paths are strictly partitioned by client ID:
  ```
  documents/${clientId}/${docId}/${filename}
  ```
- Downloads use signed private bucket calls; files belonging to other clients or soft-deleted documents return 404/Access Denied.

---

## 3. Recipient GSTIN Mismatch Barrier

When an accountant manages 20+ clients, uploading Client A's downloaded GSTR-2B into Client B's file is a catastrophic operational risk:
1. `parseGstr2bJson` and `parseGstr2bCsv` extract `recipientGstin`.
2. Action compares `recipientGstin.trim().toUpperCase()` against `client.gstin.trim().toUpperCase()`.
3. If they differ:
   - Unless `options.confirmGstinMismatch === true`, the action aborts immediately:
     ```typescript
     return {
       success: false,
       requiresGstinConfirm: true,
       clientGstin,
       fileGstin: fileRecipient,
       error: `GSTIN mismatch: The uploaded file lists recipient GSTIN "${fileRecipient}", which does not match client GSTIN "${clientGstin}".`,
     };
     ```
   - Verified in `src/tests/gstr2b/recipient-mismatch.test.ts`.

---

## 4. PostgreSQL RPC Hardening (`import_gstr2b_batch`)

Migration `20261101000160_rules_import.sql` defines `import_gstr2b_batch`:

```sql
CREATE OR REPLACE FUNCTION public.import_gstr2b_batch(
  p_client_id uuid,
  p_return_period_fp text,
  p_file_hash text,
  p_generated_on timestamptz,
  p_records jsonb,
  p_document_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
...
```

### Verified Protections:
- **`SECURITY DEFINER SET search_path = ''`**: Prevents schema hijacking attacks via maliciously crafted search paths.
- **Tenancy Check Inside RPC**: Resolves `v_client_firm_id` from `clients WHERE id = p_client_id AND deleted_at IS NULL` and verifies caller access via `is_firm_member(v_client_firm_id)`.
- **Privilege Revocation**:
  ```sql
  REVOKE EXECUTE ON FUNCTION public.import_gstr2b_batch FROM PUBLIC, anon;
  GRANT EXECUTE ON FUNCTION public.import_gstr2b_batch TO authenticated;
  ```
- **Atomicity**: Recomputing an existing return period archives/deletes previous records and inserts new records within a single database transaction. If any record insertion fails, all mutations roll back.
