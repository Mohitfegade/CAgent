# Row-Level Security (RLS) Policy Matrix & Architecture

This document specifies the Row-Level Security (RLS) architecture, policy matrix, security-definer helper functions, and storage bucket security policies for **GST Saathi**.

---

## 1. Security Architecture & Threat Model

GST Saathi manages sensitive financial, operational, and tax compliance data for Chartered Accountant (CA) firms, tax practitioners, and their SME retail clients. Under the **Digital Personal Data Protection (DPDP) Act, 2023** and **Sections 35 & 36 of the Central Goods and Services Tax (CGST) Act, 2017**, data isolation, tamper-proof record keeping, and granular access control are statutory requirements.

### Defense-in-Depth Principle
Application-layer multi-tenancy (e.g., relying purely on ORM query filters like `where({ firm_id })`) is vulnerable to developer error, missed where-clauses, and accidental data exposure in complex joins or GraphQL/REST endpoints. 

GST Saathi enforces **database engine-level tenant isolation** using PostgreSQL Row-Level Security (RLS) managed via Supabase. Even if an application query omits tenant filters (`SELECT * FROM invoices`), the database kernel enforces row filtering based on the authenticated session (`auth.uid()`), guaranteeing zero cross-tenant leakage.

---

## 2. Roles & Actor Context

The access control model distinguishes between internal firm personnel, external client stakeholders, platform super-admins, and untrusted outsiders:

| Role Identifier | Description | Mapping Source | Typical Permissions |
|---|---|---|---|
| **Firm Admin** | Managing CA, partner, or firm owner with full administrative authority over the firm and all assigned clients. | `firm_members` with `role = 'admin'` (`deleted_at IS NULL`) | Full CRUD across firm profile, firm team roster, all firm clients, client invites/access grants, and audit log reads. |
| **Firm Staff** | Articles, junior accountants, and staff accountants employed by the firm. | `firm_members` with `role = 'staff'` (`deleted_at IS NULL`) | Read/Write access across operational client tables (`clients`, `documents`, `invoices`, `gstr2b_*`, `reconciliation_*`, `sales_*`, `return_*`, `alerts`). Cannot alter firm memberships, archive/restore clients, view `audit_events`, or delete records. |
| **Client Owner** | SME business owner, shopkeeper, or primary authorized signatory for a registered GSTIN. | `client_access` with `role = 'owner'` (`deleted_at IS NULL`) | Read access (`is_client_owner`) to their client metadata, `documents`, `suppliers`, `invoices`, `invoice_lines`, `invoice_payments`, `reconciliation_*`, `sales_*`, `return_*`, and `alerts`. Write access limited to uploading/soft-deleting `documents` (`purchase_bill`, `sales_file` + storage delete of own uploads) and managing `sales_entries`. Zero access to `extraction_fields`, `gstr2b_*`, `audit_events`, or other clients. |
| **Client Staff** | Planned retail shop staff / cashier role in `client_role` enum. | `client_access` with `role = 'staff'` (`deleted_at IS NULL`) | **Not yet enabled in MVP RLS or portal routing**: SQL policies across operational tables check `is_client_owner(client_id)` rather than `has_client_access(client_id)`, and `/portal` redirects require `role = 'owner'`. Consequently, `client_role = 'staff'` currently has zero operational SQL access (`client_access` self-select only). |
| **Platform Admin** | Platform operations, DevOps, or system engineers managing global GST rules and infrastructure. | `platform_admins` with `user_id = auth.uid()` | Full access to global GST rate rules/parameters (and append-only `rule_snapshots` reads/inserts), plus break-glass administrative access across tenant tables. |
| **Authenticated Outsider / Anonymous** | Unauthenticated visitors (`anon`) or authenticated users belonging to a different firm/client. | Unmatched `auth.uid()` or `auth.role() = 'anon'` | **Denied (Deny All)** across all tenant tables and private Storage. Zero rows returned; business RPC `EXECUTE` privileges revoked from `anon` in Migration `140`. |

---

## 3. Security-Definer Helper Functions

To avoid recursive RLS query loops, eliminate repetitive join expressions, and enforce active soft-delete checks in one canonical place, access checks are encapsulated inside PostgreSQL `SECURITY DEFINER` functions hardened in Migration `140` (`supabase/migrations/20261101000140_security_fixes.sql`).

> [!SECURITY]
> **Search Path, Soft-Delete & Privilege Hardening (Migration `140`)**:
> 1. Every security-definer function executes `SET search_path = ''` and schema-qualifies all table references (`public.*`).
> 2. All four tenant predicates (`is_firm_member`, `is_firm_admin`, `has_client_access`, `is_client_owner`) require `deleted_at IS NULL` across memberships, access grants, clients, and parent firms — ensuring removed staff, revoked owners, archived clients, and deleted firms immediately lose RLS access.
> 3. **Helper vs Business RPC Privilege Boundary**: RLS policies across migrations `020`–`090` evaluate under the invoking PostgreSQL role (including `anon` in pgTAP `SELECT` checks expecting 0 rows rather than SQLSTATE `42501`), so the 5 RLS predicates remain callable by `public` and immediately short-circuit to `false` when `auth.uid() IS NULL`. By contrast, Migration `140` revokes `EXECUTE` from `public` and `anon` across all **8 business RPCs** (`create_firm_with_admin`, `create_client_invite`, `peek_client_invite`, `accept_client_invite`, `check_upload_quota`, `cleanup_stale_uploads`, `confirm_document_upload`, `fail_document_upload`) and all **3 `SECURITY DEFINER` trigger functions**.

```mermaid
flowchart TD
    Req[Incoming Client Request] --> Auth[Supabase Auth Engine]
    Auth --> RLS[PostgreSQL RLS Engine]
    
    subgraph Security Definer Functions
        F1["is_firm_member(firm)"]
        F2["is_firm_admin(firm)"]
        F3["has_client_access(client)"]
        F4["is_client_owner(client)"]
        F5["is_platform_admin()"]
    end
    
    RLS --> F1 & F2 & F3 & F4 & F5
    F1 & F2 --> Memb["(firm_members JOIN firms)<br/>deleted_at IS NULL"]
    F3 & F4 --> Access["(client_access JOIN clients JOIN firms)<br/>deleted_at IS NULL"]
    F3 --> Clients["(clients JOIN firms JOIN firm_members)<br/>deleted_at IS NULL"]
    F5 --> Admins[(platform_admins)]
```

### Function Specifications

#### 1. `public.is_firm_member(firm uuid) -> boolean`
- **Purpose**: Checks whether the authenticated user (`auth.uid()`) holds an active membership (`admin` or `staff`) in an active firm.
- **Implementation (Migration `140`)**:
  ```sql
  create or replace function public.is_firm_member(firm uuid)
  returns boolean
  language plpgsql
  security definer
  set search_path = ''
  as $$
  begin
    if auth.uid() is null then
      return false;
    end if;

    return exists (
      select 1
      from public.firm_members fm
      join public.firms f on f.id = fm.firm_id
      where fm.firm_id = firm
        and fm.user_id = auth.uid()
        and fm.deleted_at is null
        and f.deleted_at is null
    );
  end;
  $$;
  ```

#### 2. `public.is_firm_admin(firm uuid) -> boolean`
- **Purpose**: Verifies that the authenticated user is an active administrator (`role = 'admin'`) of an active firm.
- **Implementation (Migration `140`)**:
  ```sql
  create or replace function public.is_firm_admin(firm uuid)
  returns boolean
  language plpgsql
  security definer
  set search_path = ''
  as $$
  begin
    if auth.uid() is null then
      return false;
    end if;

    return exists (
      select 1
      from public.firm_members fm
      join public.firms f on f.id = fm.firm_id
      where fm.firm_id = firm
        and fm.user_id = auth.uid()
        and fm.role = 'admin'
        and fm.deleted_at is null
        and f.deleted_at is null
    );
  end;
  $$;
  ```

#### 3. `public.has_client_access(client uuid) -> boolean`
- **Purpose**: Dual-path access resolver used in quota and stale-upload RPC checks (`check_upload_quota`, `cleanup_stale_uploads`). Grants access only if the client and owning firm are active (`deleted_at IS NULL`) and:
  1. The user holds an active row in `public.client_access`, **OR**
  2. The user holds an active membership in the managing firm via `public.firm_members`.
- **Implementation (Migration `140`)**:
  ```sql
  create or replace function public.has_client_access(client uuid)
  returns boolean
  language plpgsql
  security definer
  set search_path = ''
  as $$
  begin
    if auth.uid() is null then
      return false;
    end if;

    -- Path A: Direct client_access grant (active grant, client, and firm)
    if exists (
      select 1
      from public.client_access ca
      join public.clients c on c.id = ca.client_id and c.firm_id = ca.firm_id
      join public.firms f on f.id = c.firm_id
      where ca.client_id = client
        and ca.user_id = auth.uid()
        and ca.deleted_at is null
        and c.deleted_at is null
        and f.deleted_at is null
    ) then
      return true;
    end if;

    -- Path B: Active firm membership through active client's active firm
    return exists (
      select 1
      from public.clients c
      join public.firms f on f.id = c.firm_id
      join public.firm_members fm on fm.firm_id = c.firm_id
      where c.id = client
        and fm.user_id = auth.uid()
        and c.deleted_at is null
        and f.deleted_at is null
        and fm.deleted_at is null
    );
  end;
  $$;
  ```

#### 4. `public.is_client_owner(client uuid) -> boolean`
- **Purpose**: Verifies that the user holds an active `'owner'` grant in `public.client_access` for an active client in an active firm. Used by operational RLS policies (`020`–`070`, `090`, `140`).
- **Implementation (Migration `140`)**:
  ```sql
  create or replace function public.is_client_owner(client uuid)
  returns boolean
  language plpgsql
  security definer
  set search_path = ''
  as $$
  begin
    if auth.uid() is null then
      return false;
    end if;

    return exists (
      select 1
      from public.client_access ca
      join public.clients c on c.id = ca.client_id and c.firm_id = ca.firm_id
      join public.firms f on f.id = c.firm_id
      where ca.client_id = client
        and ca.user_id = auth.uid()
        and ca.role = 'owner'
        and ca.deleted_at is null
        and c.deleted_at is null
        and f.deleted_at is null
    );
  end;
  $$;
  ```

#### 5. `public.is_platform_admin() -> boolean`
- **Purpose**: Confirms system-level superuser status for platform maintainers.
- **Implementation**:
  ```sql
  create or replace function public.is_platform_admin()
  returns boolean
  language plpgsql
  security definer
  set search_path = ''
  as $$
  begin
    if auth.uid() is null then
      return false;
    end if;
    return exists (
      select 1
      from public.platform_admins
      where user_id = auth.uid()
    );
  end;
  $$;
  ```

---

## 4. Row-Level Security Policy Matrix

All application tables enable Row-Level Security (`ALTER TABLE <name> ENABLE ROW LEVEL SECURITY;`). Default behavior for unhandled actions is implicit **DENY**. Unless noted, every policy also permits `is_platform_admin()` as an administrative override.

### Policy Summary Table

| Table Name | Tenant Key | Select Policy | Insert Policy | Update Policy | Delete Policy | Notes |
|---|---|---|---|---|---|---|
| **`firms`** | `id` | `is_firm_member(id) OR is_platform_admin()` | `auth.uid() IS NOT NULL` (`TO authenticated`) | `is_firm_admin(id) OR is_platform_admin()` | `is_firm_admin(id) OR is_platform_admin()` | Signup uses `create_firm_with_admin` RPC so `firm_members` admin row is created atomically. |
| **`firm_members`** | `firm_id` | `is_firm_member(firm_id) OR is_platform_admin()` | `is_firm_admin(firm_id) OR is_platform_admin()` | `is_firm_admin(firm_id) OR is_platform_admin()` | `is_firm_admin(firm_id) OR is_platform_admin()` | Admin manages team roster; staff can view colleagues. |
| **`clients`** | `firm_id` | `is_firm_member(firm_id) OR is_client_owner(id) OR is_platform_admin()` | `is_firm_member(firm_id) OR is_platform_admin()` | `is_firm_member(firm_id) OR is_platform_admin()` | `is_firm_admin(firm_id) OR is_platform_admin()` | Trigger `trg_check_client_archive_permission` rejects `deleted_at` changes unless caller is `is_firm_admin` or `is_platform_admin`. |
| **`client_access`** | `firm_id` | `is_firm_member(firm_id) OR user_id = auth.uid() OR is_platform_admin()` | `is_platform_admin() OR (is_firm_admin(firm_id) AND EXISTS (... clients c ...))` | `is_platform_admin() OR (is_firm_admin(firm_id) AND EXISTS (... clients c ...))` | `is_platform_admin() OR (is_firm_admin(firm_id) AND EXISTS (... clients c ...))` | Strictly managed by Firm Admin (or Platform Admin) and `accept_client_invite` RPC; client owners cannot manage grants. |
| **`client_invites`** | `firm_id`, `client_id` | `is_firm_admin(firm_id) OR is_platform_admin()` | `is_firm_admin(firm_id) OR is_platform_admin()` | `(is_firm_admin(firm_id) OR is_platform_admin()) AND accepted_at IS NULL` | `(is_firm_admin(firm_id) OR is_platform_admin()) AND accepted_at IS NULL` | **Firm admins only** (`firm_members.role = 'admin'`); firm staff have zero direct table access. Accepted invites are immutable. `anon` has no table or RPC `EXECUTE` access (`peek_client_invite` runs via `service_role` in SSR; `accept_client_invite` requires `authenticated`). |
| **`platform_admins`** | `user_id` | `is_platform_admin()` | **DENY** (no policy) | **DENY** (no policy) | **DENY** (no policy) | Read-only via RLS (`SELECT` only); managed out-of-band via migrations / `service_role`. |
| **`documents`** | `firm_id`, `client_id` | `is_firm_member(firm_id) OR is_client_owner(client_id) OR is_platform_admin()` | `is_firm_member(firm_id) OR (is_client_owner(client_id) AND kind IN ('purchase_bill','sales_file')) OR is_platform_admin()` | `is_firm_member(firm_id) OR is_client_owner(client_id) OR is_platform_admin()` | `is_firm_admin(firm_id) OR is_platform_admin()` | Client owners can insert `'purchase_bill'`/`'sales_file'` and soft-delete/update own client documents (`Migration 140`). Hard `DELETE` restricted to firm/platform admin. |
| **`suppliers`** | `firm_id`, `client_id` | `is_firm_member(firm_id) OR is_client_owner(client_id) OR is_platform_admin()` | `is_firm_member(firm_id) OR is_platform_admin()` | `is_firm_member(firm_id) OR is_platform_admin()` | `is_firm_admin(firm_id) OR is_platform_admin()` | Vendor master. Firm members write; client owners have read-only access. |
| **`invoices`** | `firm_id`, `client_id` | `is_firm_member(firm_id) OR is_client_owner(client_id) OR is_platform_admin()` | `is_firm_member(firm_id) OR is_platform_admin()` | `is_firm_member(firm_id) OR is_platform_admin()` | `is_firm_admin(firm_id) OR is_platform_admin()` | Purchase bills. Client owners have read-only access; firm members handle entry/edits. |
| **`invoice_lines`** | via `invoice_id` | Parent `invoices`: `is_firm_member(inv.firm_id) OR is_client_owner(inv.client_id) OR is_platform_admin()` | Parent `invoices`: `is_firm_member(inv.firm_id) OR is_platform_admin()` | Parent `invoices`: `is_firm_member(inv.firm_id) OR is_platform_admin()` | Parent `invoices`: `is_firm_admin(inv.firm_id) OR is_platform_admin()` | HSN line items. Client owners have read-only visibility. |
| **`invoice_payments`** | via `invoice_id` | Parent `invoices`: `is_firm_member(inv.firm_id) OR is_client_owner(inv.client_id) OR is_platform_admin()` | Parent `invoices`: `is_firm_member(inv.firm_id) OR is_platform_admin()` | Parent `invoices`: `is_firm_member(inv.firm_id) OR is_platform_admin()` | Parent `invoices`: `is_firm_admin(inv.firm_id) OR is_platform_admin()` | Rule 37 180-day payment tracking. Firm writes only. |
| **`extraction_fields`** | via `document_id` | Parent `documents`: `is_firm_member(d.firm_id) OR is_platform_admin()` | Parent `documents`: `is_firm_member(d.firm_id) OR is_platform_admin()` | Parent `documents`: `is_firm_member(d.firm_id) OR is_platform_admin()` | Parent `documents`: `is_firm_admin(d.firm_id) OR is_platform_admin()` | **Firm-only (`040_extraction.sql`)**: zero client owner or client staff access to OCR tokens/bounding boxes. |
| **`gstr2b_imports`** | `firm_id`, `client_id` | `is_firm_member(firm_id) OR is_platform_admin()` | `is_firm_member(firm_id) OR is_platform_admin()` | `is_firm_member(firm_id) OR is_platform_admin()` | `is_firm_admin(firm_id) OR is_platform_admin()` | **Firm-only (`050_gstr2b.sql`)**: zero client access to portal GSTR-2B JSON/Excel batches. |
| **`gstr2b_records`** | via `import_id` | Parent `gstr2b_imports`: `is_firm_member(imp.firm_id) OR is_platform_admin()` | Parent `gstr2b_imports`: `is_firm_member(imp.firm_id) OR is_platform_admin()` | Parent `gstr2b_imports`: `is_firm_member(imp.firm_id) OR is_platform_admin()` | Parent `gstr2b_imports`: `is_firm_admin(imp.firm_id) OR is_platform_admin()` | **Firm-only (`050_gstr2b.sql`)**: zero client access to counterparty B2B/CDNR/IMS rows. |
| **`reconciliation_runs`** | `firm_id`, `client_id` | `is_firm_member(firm_id) OR is_client_owner(client_id) OR is_platform_admin()` | `is_firm_member(firm_id) OR is_platform_admin()` | `is_firm_member(firm_id) OR is_platform_admin()` | `is_firm_admin(firm_id) OR is_platform_admin()` | Client owners can inspect reconciliation run summaries; firm members execute runs. |
| **`reconciliation_results`**| via `run_id` | Parent `reconciliation_runs`: `is_firm_member(rr.firm_id) OR is_client_owner(rr.client_id) OR is_platform_admin()` | Parent `reconciliation_runs`: `is_firm_member(rr.firm_id) OR is_platform_admin()` | Parent `reconciliation_runs`: `is_firm_member(rr.firm_id) OR is_platform_admin()` | Parent `reconciliation_runs`: `is_firm_admin(rr.firm_id) OR is_platform_admin()` | Match pass outputs. Client owners read-only; firm members manage overrides. |
| **`sales_entries`** | `firm_id`, `client_id` | `is_firm_member(firm_id) OR is_client_owner(client_id) OR is_platform_admin()` | `is_firm_member(firm_id) OR is_client_owner(client_id) OR is_platform_admin()` | `is_firm_member(firm_id) OR is_client_owner(client_id) OR is_platform_admin()` | `is_firm_admin(firm_id) OR is_platform_admin()` | Daily shop sales summaries. Only table alongside `documents` permitting client owner `INSERT` and `UPDATE`; hard `DELETE` is firm admin only. |
| **`sales_invoices`** | `firm_id`, `client_id` | `is_firm_member(firm_id) OR is_client_owner(client_id) OR is_platform_admin()` | `is_firm_member(firm_id) OR is_platform_admin()` | `is_firm_member(firm_id) OR is_platform_admin()` | `is_firm_admin(firm_id) OR is_platform_admin()` | Outward tax invoices (GSTR-1). Firm writes; client owners read-only. |
| **`return_periods`** | `firm_id`, `client_id` | `is_firm_member(firm_id) OR is_client_owner(client_id) OR is_platform_admin()` | `is_firm_member(firm_id) OR is_platform_admin()` | `is_firm_member(firm_id) OR is_platform_admin()` | `is_firm_admin(firm_id) OR is_platform_admin()` | Filing status periods. Firm writes; client owners read-only. |
| **`return_drafts`** | via `return_period_id` | Parent `return_periods`: `is_firm_member(rp.firm_id) OR is_client_owner(rp.client_id) OR is_platform_admin()` | Parent `return_periods`: `is_firm_member(rp.firm_id) OR is_platform_admin()` | Parent `return_periods`: `is_firm_member(rp.firm_id) OR is_platform_admin()` | Parent `return_periods`: `is_firm_admin(rp.firm_id) OR is_platform_admin()` | Draft payloads. Firm writes; client owners read-only. |
| **`rule_snapshots`** | *Global* | `auth.role() = 'authenticated'` | `is_platform_admin()` | **DENY** (no policy) | **DENY** (no policy) | Global immutable version snapshots (`080_rules.sql`). |
| **`gst_rate_rules`** | *Global* | `auth.role() = 'authenticated'` | `is_platform_admin()` | `is_platform_admin()` | `is_platform_admin()` | Master HSN tax rate schedules. |
| **`rule_params`** | *Global* | `auth.role() = 'authenticated'` | `is_platform_admin()` | `is_platform_admin()` | `is_platform_admin()` | Platform threshold/late-fee/interest config. |
| **`audit_events`** | `firm_id`, `client_id` | `is_firm_admin(firm_id) OR is_platform_admin()` | `auth.role() = 'service_role' OR (auth.uid() IS NOT NULL AND actor_id = auth.uid() AND (is_firm_member(firm_id) OR is_platform_admin()))` | **STRICTLY FORBIDDEN** (no policy + trigger) | **STRICTLY FORBIDDEN** (no policy + trigger) | **Statutory Append-Only Ledger**. Migration `140` blocks `actor_id IS NULL` or spoofed `actor_id` from authenticated sessions. |
| **`alerts`** | `firm_id`, `client_id` | `is_firm_member(firm_id) OR (client_id IS NOT NULL AND is_client_owner(client_id)) OR is_platform_admin()` | `is_firm_member(firm_id) OR is_platform_admin()` | `is_firm_member(firm_id) OR is_platform_admin()` | `is_firm_admin(firm_id) OR is_platform_admin()` | Only CA firm members (or platform admins) can insert/update alert status; client owners have read-only visibility (`090_audit_alerts.sql`). |

### Client Invites RLS & Security-Definer Token Architecture

Invitations issued to prospective SME client owners require specialized access control:

1. **Table-Level RLS Protection (`public.client_invites`)**:
   - `SELECT`: Restricted to `is_firm_admin(firm_id)` or `is_platform_admin()`. Unauthenticated (`anon`) users and non-admin firm staff (`role = 'staff'`) are strictly denied direct table access.
   - `INSERT`: Restricted to `is_firm_admin(firm_id)` or `is_platform_admin()`.
   - `UPDATE`: Restricted to `(is_firm_admin(firm_id) OR is_platform_admin()) AND accepted_at IS NULL`. Once accepted, an invite is locked as an immutable audit record (`Migration 110`).
   - `DELETE`: Restricted to `(is_firm_admin(firm_id) OR is_platform_admin()) AND accepted_at IS NULL`. Allows firm admins to delete pending invites; accepted invites cannot be deleted.

2. **Controlled Token Handshake via `SECURITY DEFINER` RPCs**:
   - Unauthenticated visitors arriving at `/invite/[token]` cannot query `client_invites` or call `peek_client_invite` directly (`EXECUTE` revoked from `anon` and `public` in Migration `140`).
   - Server-side SSR preview and `sendInviteOtp` invoke `public.peek_client_invite(p_token text)` via `service_role` (`createAdminClient()`):
     - Runs with `SECURITY DEFINER` and `SET search_path = ''`.
     - Normalizes case (`lower(p_token)`), hashes with SHA-256, and verifies active invite, client, and firm rows (`accepted_at IS NULL AND expires_at > clock_timestamp()` and `deleted_at IS NULL` across `client_invites`, `clients`, and `firms`).
     - Returns only safe public metadata (`client_name`, `firm_name`, `client_id`, `firm_id`, `expires_at`).
   - Claiming the invite is handled by `public.accept_client_invite(p_token text)` (`EXECUTE` granted strictly to `authenticated`):
     - Requires an active authenticated session (`auth.uid() IS NOT NULL`).
     - Acquires a row-level lock (`FOR UPDATE`) to prevent concurrent double-claim race conditions.
     - Upserts `client_access` with role `'owner'` and sets `accepted_at = clock_timestamp()`, `accepted_by = auth.uid()`.

---

## 5. Append-Only Audit Table Guarantee (`audit_events`)

Under **Section 35(1) and Rule 56(1) of the CGST Rules**, registered taxable persons and tax practitioners must maintain true, complete, and unalterable accounts of inward and outward supplies. Furthermore, the **DPDP Act, 2023** mandates accountability regarding who accessed or modified personally identifiable business data.

The `audit_events` table stores immutable audit trails:
- `firm_id`: Firm tenancy identifier.
- `client_id`: Specific client context (if applicable).
- `actor_id`: Authenticated `auth.uid()` (or `NULL` only when written by `SECURITY DEFINER` database triggers / `service_role`).
- `action`: DML operation (`'INSERT'`, `'UPDATE'`, `'DELETE'`).
- `entity`: Database table name (`clients`, `invoices`, `return_drafts`, `reconciliation_results`, etc.).
- `entity_id`: Primary key of affected row.
- `before`: JSON snapshot of row state prior to modification.
- `after`: JSON snapshot of row state following modification.
- `created_at`: `timestamptz default clock_timestamp()`.

### Technical Guarantee of Immutability

1. **Row-Level Security Policies (`090_audit_alerts.sql` + `140_security_fixes.sql`)**:
   - `SELECT`: Restricted to `is_firm_admin(firm_id)` or `is_platform_admin()`.
   - `INSERT`: `auth.role() = 'service_role'` OR `(auth.uid() IS NOT NULL AND actor_id = auth.uid() AND (public.is_firm_member(firm_id) OR public.is_platform_admin()))` (prevents `actor_id` spoofing or `actor_id IS NULL` injection from authenticated sessions).
   - `UPDATE`: No policy defined (implicit deny).
   - `DELETE`: No policy defined (implicit deny).

2. **Trigger-Level Database Enforcement (`090_audit_alerts.sql`)**:
   Even if a privileged role or future schema migration alters RLS, a `BEFORE UPDATE OR DELETE` trigger strictly aborts any mutation attempt:

   ```sql
   create or replace function public.prevent_audit_modification()
   returns trigger
   language plpgsql
   security definer
   set search_path = ''
   as $$
   begin
     raise exception 'audit_events is append-only: updates and deletes are prohibited';
   end;
   $$;

   create trigger trg_audit_no_update_delete
     before update or delete on public.audit_events
     for each row
     execute function public.prevent_audit_modification();
   ```
   Automated entity triggers (`trg_audit_clients`, `trg_audit_invoices`, `trg_audit_return_drafts`, `trg_audit_reconciliation_results`) invoke `public.audit_entity_change()` (`SECURITY DEFINER`) to capture row transitions automatically; direct `EXECUTE` on both trigger functions is revoked from `public` and `anon` in Migration `140`.

---

## 6. Storage Bucket Security Policies

Source tax documents, receipt photos, GSTR-2B JSON files, and Tally export files are stored in Supabase Storage under a private bucket named `documents` (`public = false`, `file_size_limit = 10485760` [10 MB], `allowed_mime_types = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']` enforced in Migration `140`).

### Directory Partitioning Standard
To align storage paths directly with database RLS predicates, all application uploads use a strict 3-segment UUID key:
```
{firm_id}/{client_id}/{document_id}
```
Where:
- `{firm_id}`: UUID of the managing CA firm (`foldername[1]`).
- `{client_id}`: UUID of the client business entity (`foldername[2]`).
- `{document_id}`: UUID of the corresponding record in `public.documents`.

```mermaid
flowchart LR
    ClientReq[Upload / Download / Delete Request] --> PathCheck{"Parse Canonical Path Tokens:
    [1] firm_id (UUID)
    [2] client_id (UUID)
    [3] document_id (UUID)"}
    
    PathCheck -->|SELECT & INSERT| P1["is_firm_member(firm_id)<br/>OR is_client_owner(client_id)<br/>+ active client firm match<br/>OR is_platform_admin()"]
    PathCheck -->|UPDATE| P2["is_firm_member(firm_id)<br/>OR is_platform_admin()"]
    PathCheck -->|DELETE - 3 UUIDs| P3["is_platform_admin()<br/>OR is_firm_member(firm_id)<br/>OR (is_client_owner(client_id) AND object owner/uploader)"]
    
    P1 -->|Pass| Allow[Allow Storage Operation]
    P2 -->|Pass| Allow
    P3 -->|Pass| Allow
    P1 & P2 & P3 -->|Fail| Deny[Deny: 403 Forbidden]
```

### Storage Object Policies (`storage.objects`)

#### 1. Download & Read Access (`SELECT` — `020_documents.sql`)
Users can download or sign previews only for their firm's clients or (as client owners) their own active client folder:
```sql
create policy "documents_storage_select"
  on storage.objects
  for select
  using (
    bucket_id = 'documents'
    and (
      public.is_platform_admin()
      or (
        name ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/'
        and (
          public.is_firm_member((storage.foldername(name))[1]::uuid)
          or (
            public.is_client_owner((storage.foldername(name))[2]::uuid)
            and exists (
              select 1 from public.clients c
              where c.id = (storage.foldername(name))[2]::uuid
                and c.firm_id = (storage.foldername(name))[1]::uuid
            )
          )
        )
      )
    )
  );
```

#### 2. Upload Access (`INSERT` — `020_documents.sql`)
Firm members (`admin` or `staff`) and client owners (`is_client_owner`) may upload into paths whose `firm_id`/`client_id` pair matches `public.clients`:
```sql
create policy "documents_storage_insert"
  on storage.objects
  for insert
  with check (
    bucket_id = 'documents'
    and (
      public.is_platform_admin()
      or (
        name ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/'
        and (
          public.is_firm_member((storage.foldername(name))[1]::uuid)
          or (
            public.is_client_owner((storage.foldername(name))[2]::uuid)
            and exists (
              select 1 from public.clients c
              where c.id = (storage.foldername(name))[2]::uuid
                and c.firm_id = (storage.foldername(name))[1]::uuid
            )
          )
        )
      )
    )
  );
```

#### 3. Overwrite & Metadata Update (`UPDATE` — `020_documents.sql`)
Storage object updates are restricted to firm members and platform admins:
```sql
create policy "documents_storage_update"
  on storage.objects
  for update
  using (
    bucket_id = 'documents'
    and (
      public.is_platform_admin()
      or (
        name ~ '^[0-9a-fA-F-]{36}/'
        and public.is_firm_member((storage.foldername(name))[1]::uuid)
      )
    )
  )
  with check (
    bucket_id = 'documents'
    and (
      public.is_platform_admin()
      or (
        name ~ '^[0-9a-fA-F-]{36}/'
        and public.is_firm_member((storage.foldername(name))[1]::uuid)
      )
    )
  );
```

#### 4. File Deletion (`DELETE` — Hardened in `140_security_fixes.sql`)
Deletion is permitted for platform admins, firm members cleaning failed/abandoned uploads, or an active client owner deleting a canonical 3-UUID object (`{firmId}/{clientId}/{documentId}`) that they own/uploaded — enabling `confirmUpload` failure eviction and `discardUpload` cleanup across both firm staff and client owners without weakening cross-owner isolation:
```sql
create policy "documents_storage_delete"
  on storage.objects
  for delete
  using (
    bucket_id = 'documents'
    and (
      public.is_platform_admin()
      or (
        name ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        and (
          public.is_firm_member((storage.foldername(name))[1]::uuid)
          or (
            public.is_client_owner((storage.foldername(name))[2]::uuid)
            and exists (
              select 1
              from public.clients c
              where c.id = (storage.foldername(name))[2]::uuid
                and c.firm_id = (storage.foldername(name))[1]::uuid
                and c.deleted_at is null
            )
            and (
              owner = auth.uid()
              or owner_id = auth.uid()::text
              or exists (
                select 1
                from public.documents d
                where d.storage_path = storage.objects.name
                  and d.firm_id = (storage.foldername(name))[1]::uuid
                  and d.client_id = (storage.foldername(name))[2]::uuid
                  and d.uploaded_by = auth.uid()
              )
            )
          )
        )
      )
    )
  );
```

---

## 7. Performance & Indexing Strategy

RLS policies execute on every row examined by a database query. The schema indexes every membership, ownership, and denormalised tenant key:

### Supporting Indexes Created Across Migrations
1. **`firm_members` Membership Indexes (`010_tenancy.sql`)**:
   ```sql
   create index idx_firm_members_firm_id on public.firm_members (firm_id);
   create index idx_firm_members_user_id on public.firm_members (user_id);
   -- Plus table UNIQUE constraint on (firm_id, user_id)
   ```
2. **`client_access` Ownership Indexes (`010_tenancy.sql`)**:
   ```sql
   create index idx_client_access_firm_id on public.client_access (firm_id);
   create index idx_client_access_client_id on public.client_access (client_id);
   create index idx_client_access_user_id on public.client_access (user_id);
   -- Plus table UNIQUE constraint on (client_id, user_id)
   ```
3. **`clients` Tenant Identity & Roster Indexes (`010_tenancy.sql`, `110_client_support.sql`)**:
   ```sql
   create index idx_clients_firm_id on public.clients (firm_id);
   create unique index uq_clients_firm_gstin_active on public.clients (firm_id, gstin) where deleted_at is null;
   -- Plus table UNIQUE constraint `uq_clients_id_firm_id` on (id, firm_id)
   ```
4. **Denormalised `firm_id` & `client_id` Indexes on Transactional Tables (`020`, `030`, `120`)**:
   ```sql
   create index idx_documents_firm_id on public.documents (firm_id);
   create index idx_documents_client_id on public.documents (client_id);
   create index idx_documents_client_status_created on public.documents (client_id, status, created_at);
   create index invoices_firm_id_idx on public.invoices (firm_id);
   create index invoices_client_id_idx on public.invoices (client_id);
   ```

---

## 8. Verification & pgTAP Automated Testing

To prevent regressions across schema updates, RLS policies and security-definer RPCs are verified by seven **pgTAP** suites in `supabase/tests/` (`rls_tenancy_documents_purchases.test.sql`, `rls_recon_sales_returns_alerts.test.sql`, `rls_rules_audit_storage.test.sql`, `rls_invites.test.sql`, `rls_client_support.test.sql`, `rls_uploads.test.sql` [46 checks], and `rls_security_fixes.test.sql` [80 checks]):

```sql
-- Representative pgTAP snippet matching supabase/tests/ conventions
begin;
select plan(4);

-- 1. Test unauthenticated anonymous role sees 0 rows on tenant tables
set local role anon;
select is_empty(
  'select id from public.clients',
  'Anonymous callers receive an empty result set on public.clients'
);

-- 2. Test Firm Staff cannot view clients of another firm
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000002"}', true);
select is_empty(
  'select id from public.clients where firm_id = ''22222222-2222-2222-2222-222222222222''',
  'Firm Staff from Firm A must receive empty set for Firm B clients'
);

-- 3. Test Client Owner update on invoices is a silent 0-row no-op under RLS
select set_config('request.jwt.claims', '{"sub": "c0000000-0000-0000-0000-000000000001"}', true);
select is_empty(
  'update public.invoices set taxable_value = 0 where client_id = ''bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'' returning id',
  'Client Owner cannot update invoices belonging to another shop'
);

-- 4. Test Audit Events cannot be deleted even by Firm Admin
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-000000000001"}', true);
select throws_ok(
  'delete from public.audit_events',
  'P0001',
  'audit_events is append-only: updates and deletes are prohibited',
  'trg_audit_no_update_delete blocks DELETE on public.audit_events'
);

select * from finish();
rollback;
```
