# GST Saathi — Data Model & Schema Specification

**Document Version:** 1.0.0  
**Target Database:** PostgreSQL 15+ / Supabase  
**Regulatory Context:** Central Goods and Services Tax Act, 2017 (CGST Act) & Integrated Goods and Services Tax Act, 2017 (IGST Act)  
**Classification:** Core System Architecture Reference

---

## Table of Contents

1. [Architectural Overview & Multi-Tenancy](#1-architectural-overview--multi-tenancy)
   - [1.1 Tenancy Hierarchy: Firms and Clients](#11-tenancy-hierarchy-firms-and-clients)
   - [1.2 Dual-Persona Access Architecture](#12-dual-persona-access-architecture)
   - [1.3 Denormalised Tenancy & O(1) Row-Level Security](#13-denormalised-tenancy--o1-row-level-security)
   - [1.4 Custom Enumerations](#14-custom-enumerations)
2. [Entity-Relationship Diagram](#2-entity-relationship-diagram)
3. [Detailed Table Specifications](#3-detailed-table-specifications)
   - [3.1 Tenancy & Identity Subsystem](#31-tenancy--identity-subsystem)
   - [3.2 Document Storage & OCR Subsystem](#32-document-storage--ocr-subsystem)
   - [3.3 Purchase Invoicing & Accounts Payable](#33-purchase-invoicing--accounts-payable)
   - [3.4 Extraction & AI Auditing](#34-extraction--ai-auditing)
   - [3.5 GSTR-2B & Invoice Management System (IMS)](#35-gstr-2b--invoice-management-system-ims)
   - [3.6 Automated Reconciliation Engine](#36-automated-reconciliation-engine)
   - [3.7 Sales & Accounts Receivable](#37-sales--accounts-receivable)
   - [3.8 Statutory Returns & Filings](#38-statutory-returns--filings)
   - [3.9 Regulatory Tax Rules & Snapshot Engine](#39-regulatory-tax-rules--snapshot-engine)
   - [3.10 Compliance Alerts & Immutable Audit Trail](#310-compliance-alerts--immutable-audit-trail)
   - [3.11 PL/pgSQL Stored Procedures & Database Functions (RPCs)](#311-plpgsql-stored-procedures--database-functions-rpcs)
4. [Indexing Strategy & Performance Optimizations](#4-indexing-strategy--performance-optimizations)
5. [Statutory Compliance & Legal Governance](#5-statutory-compliance--legal-governance)
   - [5.1 GSTIN Format & Verification](#51-gstin-format--verification)
   - [5.2 CGST Act Section 35/36 & Rule 56 Immutability](#52-cgst-act-section-3536--rule-56-immutability)
   - [5.3 Rule 37 180-Day ITC Reversal Tracking](#53-rule-37-180-day-itc-reversal-tracking)
   - [5.4 Section 17(5) Blocked ITC Accounting](#54-section-175-blocked-itc-accounting)
   - [5.5 Multi-Pass Invoice Matching & Tolerance Engine](#55-multi-pass-invoice-matching--tolerance-engine)

---

## 1. Architectural Overview & Multi-Tenancy

### 1.1 Tenancy Hierarchy: Firms and Clients

GST Saathi implements a hierarchical, isolated multi-tenant architecture designed to mirror the operational reality of Indian tax compliance:

1. **Firm (Accounting Practice / CA Office)**:
   - The top-level administrative tenant representing a Chartered Accountancy firm, Tax Return Preparer (TRP) consultancy, or independent accountant office.
   - A Firm employs staff accountants (`firm_role: admin | staff`) who collectively oversee multiple commercial businesses.
2. **Client (Retail Shop / MSME / Trader)**:
   - The legal commercial entity registered under the Goods and Services Tax Network (GSTN).
   - Characterized by a distinct GSTIN (15-character alphanumeric identifier), legal entity name, trade name, tax registration scheme (`regular`, `qrmp`, `composition`, `unregistered`), and turnover bracket (`aato_band`).
   - A single Firm manages dozens or hundreds of distinct Clients.
3. **Client Access (Shopkeeper Delegation)**:
   - External end-users (shopkeepers, cashiers, accounts clerks) are linked to a single Client via `client_access` (`client_role: owner | staff`).
   - Shop owners have access only to their specific Client data and cannot inspect other clients managed by the same accounting firm.

```
+-------------------------------------------------------------------------+
|                              PLATFORM                                   |
|                        (platform_admins)                                |
+-------------------------------------------------------------------------+
                                    |
          +-------------------------+-------------------------+
          |                                                   |
          v                                                   v
+-----------------------+                           +---------------------+
|   FIRM: Mehta & Co.   |                           | FIRM: Sharma Tax CA |
|   (CA Practice A)     |                           |   (CA Practice B)   |
+-----------------------+                           +---------------------+
     |             |                                     |           |
     | Staff       | Manages                             | Staff     | Manages
     v             v                                     v           v
[firm_members]  [CLIENT: Patel Kirana]               [firm_members] [CLIENT: Apex Hardware]
                [CLIENT: Royal Stationery]                          [CLIENT: Deepak Traders]
                       |
                       | User Access
                       v
               [client_access]
               (Shopkeeper / Store Clerk)
```

### 1.2 Dual-Persona Access Architecture

The schema structurally supports two asymmetric personas:

- **The Accountant Cockpit (Desktop Power Experience)**:
  - Users with `is_firm_member(firm_id) = true`.
  - Access to portfolio-wide dashboards, cross-client return filing status, batch document processing, invoice OCR verification, multi-pass GSTR-2B reconciliation runs, and draft return approval workflows.
- **The Shopkeeper Portal (Mobile / PWA Ingestion Experience)**:
  - Users with `has_client_access(client_id) = true` (`client_role: owner | staff`).
  - Access restricted to the assigned client entity. In the active RLS policies (`020`–`070`), nearly all client-accessible tables check `is_client_owner(client_id)` (`role = 'owner'`); client portal users can upload purchase bills (`documents` `INSERT` and `UPDATE` per Migration 140), record daily sales (`sales_entries` `INSERT`/`UPDATE`), and view their bills/invoices/sales/returns, while GSTR-2B (`gstr2b_imports`, `gstr2b_records`) and AI extraction tokens (`extraction_fields`) remain strictly restricted to CA firm members.

### 1.3 Denormalised Tenancy & O(1) Row-Level Security

PostgreSQL Row-Level Security (RLS) is evaluated on **every single row** scanned during query execution. In a naive normalized schema, evaluating whether an accountant has access to a specific invoice requires traversing:
$$\text{invoices} \longrightarrow \text{clients} \longrightarrow \text{firm\_members} \longrightarrow \text{auth.users}$$

This introduces an $O(N)$ join penalty that degrades table scans, aggregate computations, and bulk insert performance.

**The Solution: Denormalised `firm_id`**:
- Every tenant-scoped operational table (`documents`, `suppliers`, `invoices`, `sales_entries`, `sales_invoices`, `return_periods`, `reconciliation_runs`, `alerts`, `audit_events`, `client_invites`) contains a direct, foreign-keyed, and indexed `firm_id` column.
- The PostgreSQL RLS `SELECT` policy on `public.invoices` (`invoices_select`, Migration `030`) performs a direct indexed lookup restricting client reads strictly to client owners:
  ```sql
  create policy invoices_select on public.invoices
    for select
    using (
      public.is_firm_member(firm_id)
      or public.is_client_owner(client_id)
      or public.is_platform_admin()
    );
  ```
- Result: **$O(1)$ RLS authorization evaluation** using primary B-tree indexes, ensuring that queries scale linearly with client record volume regardless of tenant count.
- **Cross-Tenant Referential Integrity**: Rather than triggers auto-populating `firm_id`, every denormalised table with both `client_id` and `firm_id` enforces a composite foreign key `fk_<table_name>_client_firm foreign key (client_id, firm_id) references public.clients(id, firm_id) on delete cascade` referencing `constraint uq_clients_id_firm_id unique (id, firm_id)` on `public.clients`. This mathematically guarantees at the constraint layer that a row's `firm_id` can never drift from its owning client's `firm_id`.

### 1.4 Custom Enumerations

The database schema defines 24 strongly typed enumeration types:

| Enum Name | Allowed Values | Domain Description |
|---|---|---|
| `firm_role` | `admin`, `staff` | Authorization tier within the CA practice. |
| `client_role` | `owner`, `staff` | Authorization tier for retail shop staff. |
| `scheme` | `regular`, `qrmp`, `composition`, `unregistered` | GST registration classification per GSTN rules. |
| `aato_band` | `below_40l`, `40l_to_1_5cr`, `1_5cr_to_5cr`, `above_5cr` | Aggregate Annual Turnover band for statutory rules. |
| `lang` | `en`, `hi`, `mr` | Preferred locale for notifications and UI (English, Hindi, Marathi). |
| `doc_kind` | `purchase_bill`, `gstr2b_file`, `sales_file`, `bank_file`, `other` | Classification of raw ingested files. |
| `doc_status` | `uploaded`, `queued`, `processing`, `needs_review`, `done`, `failed` | Ingestion and OCR processing pipeline state. |
| `inv_status` | `draft`, `needs_review`, `approved`, `rejected` | CA review and approval state of an invoice. |
| `inv_source` | `extracted`, `manual`, `imported` | Ingestion channel of the invoice record. |
| `itc_state` | `eligible`, `ineligible`, `blocked`, `pending` | Section 16 & 17(5) Input Tax Credit eligibility status. |
| `filing_status` | `unknown`, `filed`, `not_filed`, `cancelled` | Vendor GST compliance state queried from GSTN. |
| `pay_mode` | `cash`, `upi`, `bank`, `other` | Payment settlement instrument. |
| `rate_status` | `ok`, `mismatch`, `unknown` | HSN validation status against GST rate schedules. |
| `gstr2b_section` | `b2b`, `b2ba`, `cdnr`, `cdnra` | Official GSTR-2B table section. |
| `ims_action` | `none`, `accepted`, `rejected`, `pending` | Invoice Management System (IMS) response state. |
| `recon_status` | `matched`, `fuzzy_match`, `period_shift`, `missing_in_2b`, `missing_in_books`, `mismatch` | Result classification from the reconciliation algorithm. |
| `user_decision` | `none`, `accepted`, `disputed`, `ignored` | Accountant override action on a reconciliation row. |
| `sales_source` | `manual`, `csv`, `upi_statement` | Origin of sales register aggregation. |
| `sales_doc_type` | `tax_invoice`, `bill_of_supply`, `invoice_cum_bos`, `credit_note`, `debit_note` | Statutory document category under CGST Rules. |
| `return_type` | `gstr1`, `gstr3b`, `cmp08`, `gstr4` | Prescribed statutory return code. |
| `return_status` | `not_started`, `draft`, `in_review`, `approved`, `filed` | Lifecycle state of a monthly/quarterly return. |
| `alert_kind` | `deadline`, `itc_at_risk`, `threshold`, `missing_docs`, `rule_change`, `late_fee` | Categorization of statutory compliance warnings. |
| `severity` | `info`, `warn`, `urgent` | Operational priority of compliance alert. |
| `alert_status` | `open`, `dismissed`, `done` | Triage state of an alert. |

---

## 2. Entity-Relationship Diagram

```mermaid
erDiagram
    FIRMS ||--o{ FIRM_MEMBERS : "employs"
    FIRMS ||--o{ CLIENTS : "manages"
    FIRMS ||--o{ CLIENT_INVITES : "issues"
    FIRMS ||--o{ DOCUMENTS : "owns"
    FIRMS ||--o{ SUPPLIERS : "indexes"
    FIRMS ||--o{ INVOICES : "supervises"
    FIRMS ||--o{ GSTR2B_IMPORTS : "imports"
    FIRMS ||--o{ RECONCILIATION_RUNS : "runs"
    FIRMS ||--o{ SALES_ENTRIES : "records"
    FIRMS ||--o{ SALES_INVOICES : "tracks"
    FIRMS ||--o{ RETURN_PERIODS : "files"
    FIRMS ||--o{ AUDIT_EVENTS : "logs"
    FIRMS ||--o{ ALERTS : "monitors"

    CLIENTS ||--o{ CLIENT_ACCESS : "grants"
    CLIENTS ||--o{ CLIENT_INVITES : "invites"
    CLIENTS ||--o{ DOCUMENTS : "stores"
    CLIENTS ||--o{ SUPPLIERS : "engages"
    CLIENTS ||--o{ INVOICES : "receives"
    CLIENTS ||--o{ GSTR2B_IMPORTS : "fetches"
    CLIENTS ||--o{ RECONCILIATION_RUNS : "audits"
    CLIENTS ||--o{ SALES_ENTRIES : "enters"
    CLIENTS ||--o{ SALES_INVOICES : "issues"
    CLIENTS ||--o{ RETURN_PERIODS : "schedules"
    CLIENTS ||--o{ ALERTS : "receives"

    DOCUMENTS ||--o| INVOICES : "extracts_to"
    DOCUMENTS ||--o{ EXTRACTION_FIELDS : "has_fields"
    DOCUMENTS ||--o{ GSTR2B_IMPORTS : "contains_raw"
    DOCUMENTS ||--o{ SALES_ENTRIES : "sources"

    SUPPLIERS ||--o{ INVOICES : "bills"

    INVOICES ||--|{ INVOICE_LINES : "contains"
    INVOICES ||--o{ INVOICE_PAYMENTS : "settles"
    INVOICES ||--o{ EXTRACTION_FIELDS : "links"
    INVOICES ||--o{ RECONCILIATION_RESULTS : "evaluated_in"

    GST_RATE_RULES ||--o{ INVOICE_LINES : "validates"

    GSTR2B_IMPORTS ||--|{ GSTR2B_RECORDS : "details"
    GSTR2B_IMPORTS ||--o{ RECONCILIATION_RUNS : "supplies_target"

    GSTR2B_RECORDS ||--o{ RECONCILIATION_RESULTS : "matched_in"

    RECONCILIATION_RUNS ||--|{ RECONCILIATION_RESULTS : "yields"

    RETURN_PERIODS ||--o{ RETURN_DRAFTS : "versions"

    RULE_SNAPSHOTS ||--o{ EXTRACTION_FIELDS : "versioned_by"
    RULE_SNAPSHOTS ||--o{ RECONCILIATION_RUNS : "guided_by"
    RULE_SNAPSHOTS ||--o{ RETURN_DRAFTS : "locked_with"

    FIRMS {
        uuid id PK
        text name
        uuid created_by
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    FIRM_MEMBERS {
        uuid id PK
        uuid firm_id FK
        uuid user_id FK
        firm_role role
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    CLIENTS {
        uuid id PK
        uuid firm_id FK
        text legal_name
        text trade_name
        text gstin
        text state_code
        scheme scheme
        aato_band aato_band
        smallint fy_start_month
        lang language
        boolean sells_exempt
        boolean sells_taxable
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    CLIENT_ACCESS {
        uuid id PK
        uuid firm_id FK
        uuid client_id FK
        uuid user_id FK
        client_role role
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    CLIENT_INVITES {
        uuid id PK
        uuid firm_id FK
        uuid client_id FK
        text token_hash
        timestamptz expires_at
        uuid accepted_by FK
        timestamptz accepted_at
        uuid created_by FK
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    PLATFORM_ADMINS {
        uuid user_id PK
        timestamptz created_at
    }

    DOCUMENTS {
        uuid id PK
        uuid firm_id FK
        uuid client_id FK
        doc_kind kind
        text storage_path
        text original_name
        text mime_type
        bigint size_bytes
        text sha256
        doc_status status
        uuid uploaded_by
        text period_fp
        timestamptz deleted_at
        timestamptz created_at
        timestamptz updated_at
    }

    SUPPLIERS {
        uuid id PK
        uuid firm_id FK
        uuid client_id FK
        text gstin
        text name
        filing_status filing_status
        timestamptz last_checked_at
        text notes
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    INVOICES {
        uuid id PK
        uuid firm_id FK
        uuid client_id FK
        uuid supplier_id FK
        uuid document_id FK
        text invoice_no
        text invoice_no_norm
        date invoice_date
        text place_of_supply
        numeric taxable_value
        numeric cgst
        numeric sgst
        numeric igst
        numeric cess
        numeric round_off
        numeric total
        inv_status status
        inv_source source
        itc_state itc_state
        text period_fp
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    INVOICE_LINES {
        uuid id PK
        uuid invoice_id FK
        smallint line_no
        text description
        text hsn
        numeric qty
        text unit
        numeric unit_price
        numeric taxable_value
        numeric tax_rate
        numeric cgst
        numeric sgst
        numeric igst
        numeric cess
        uuid rate_rule_id
        rate_status rate_status
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    INVOICE_PAYMENTS {
        uuid id PK
        uuid invoice_id FK
        date paid_on
        numeric amount
        pay_mode mode
        text reference_no
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    EXTRACTION_FIELDS {
        uuid id PK
        uuid document_id FK
        uuid invoice_id FK
        text field_path
        text ai_initial_value
        numeric confidence
        jsonb bbox
        text final_value
        uuid modified_by
        timestamptz modified_at
        text model_version
        uuid rule_snapshot_id
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    GSTR2B_IMPORTS {
        uuid id PK
        uuid firm_id FK
        uuid client_id FK
        uuid document_id FK
        text return_period_fp
        timestamptz generated_on
        boolean is_recompute
        uuid imported_by
        integer record_count
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    GSTR2B_RECORDS {
        uuid id PK
        uuid import_id FK
        gstr2b_section section
        text supplier_gstin
        text supplier_name
        text doc_no
        text doc_no_norm
        date doc_date
        text doc_type
        numeric taxable_value
        numeric cgst
        numeric sgst
        numeric igst
        numeric cess
        boolean itc_available
        text itc_reason
        ims_action ims_action
        timestamptz ims_action_at
        uuid ims_action_by FK
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    RECONCILIATION_RUNS {
        uuid id PK
        uuid firm_id FK
        uuid client_id FK
        text period_fp
        uuid import_id FK
        text status
        timestamptz started_at
        timestamptz finished_at
        jsonb summary
        uuid rule_snapshot_id
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    RECONCILIATION_RESULTS {
        uuid id PK
        uuid run_id FK
        uuid invoice_id FK
        uuid gstr2b_record_id FK
        recon_status status
        smallint match_pass
        numeric diff_taxable
        numeric diff_tax
        numeric itc_at_risk
        user_decision user_decision
        uuid decided_by
        timestamptz decided_at
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    SALES_ENTRIES {
        uuid id PK
        uuid firm_id FK
        uuid client_id FK
        date entry_date
        numeric cash_total
        numeric upi_total
        numeric taxable_sales
        numeric exempt_sales
        sales_source source
        uuid document_id FK
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    SALES_INVOICES {
        uuid id PK
        uuid firm_id FK
        uuid client_id FK
        text invoice_no
        date invoice_date
        text buyer_gstin
        text buyer_name
        text place_of_supply
        numeric taxable_value
        numeric cgst
        numeric sgst
        numeric igst
        numeric cess
        numeric total
        sales_doc_type doc_type
        inv_status status
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    RETURN_PERIODS {
        uuid id PK
        uuid firm_id FK
        uuid client_id FK
        return_type return_type
        text fp
        date due_date
        return_status status
        timestamptz filed_on
        text ack_ref
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    RETURN_DRAFTS {
        uuid id PK
        uuid return_period_id FK
        integer version
        jsonb payload
        uuid rule_snapshot_id
        uuid created_by
        uuid approved_by
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    RULE_SNAPSHOTS {
        uuid id PK
        text label
        text checksum
        timestamptz created_at
    }

    GST_RATE_RULES {
        uuid id PK
        text hsn_prefix
        text description_pattern
        numeric rate
        date effective_from
        date effective_to
        text source_ref
        boolean verified_by_ca
        text notes
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    RULE_PARAMS {
        uuid id PK
        text key
        jsonb value
        date effective_from
        date effective_to
        text source_ref
        boolean verified_by_ca
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    AUDIT_EVENTS {
        uuid id PK
        uuid firm_id FK
        uuid client_id FK
        uuid actor_id FK
        text action
        text entity
        uuid entity_id
        jsonb before
        jsonb after
        timestamptz created_at
    }

    ALERTS {
        uuid id PK
        uuid firm_id FK
        uuid client_id FK
        alert_kind kind
        severity severity
        text title
        text body
        date due_date
        alert_status status
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }
```

---

## 3. Detailed Table Specifications

### 3.1 Tenancy & Identity Subsystem

#### `firms`
Represents an accounting practice, CA office, or tax consultancy tenant.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Unique firm identifier. |
| `name` | `text` | `not null` | Legal or business name of the accounting practice. |
| `created_by` | `uuid` | `null references auth.users(id) on delete set null` | User who registered the firm account. |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Registration timestamp. |
| `updated_at` | `timestamptz` | `not null default clock_timestamp()` | Last modification timestamp. |
| `deleted_at` | `timestamptz` | `null` | Soft deletion timestamp. |

#### `firm_members`
Staff members and accountants associated with a Firm.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Member record identifier. |
| `firm_id` | `uuid` | `not null references firms(id) on delete cascade` | Associated firm. |
| `user_id` | `uuid` | `not null references auth.users(id) on delete cascade` | Supabase Auth user UUID. |
| `role` | `firm_role` | `not null default 'staff'` | Firm authorization tier (`admin`, `staff`). |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Association timestamp. |
| `updated_at` | `timestamptz` | `not null default clock_timestamp()` | Last modification timestamp. |
| `deleted_at` | `timestamptz` | `null` | Soft deletion timestamp. |

- **Unique Constraint**: `unique (firm_id, user_id)`

#### `clients`
Retail business, trader, or enterprise client managed by an accounting practice.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Unique client identifier. |
| `firm_id` | `uuid` | `not null references firms(id) on delete cascade` | Managing accounting firm. |
| `legal_name` | `text` | `not null` | Legal name registered with PAN/MCA. |
| `trade_name` | `text` | `null` | Trading/DBA name (e.g., "Patel Stationery"). |
| `gstin` | `text` | `not null check (length(gstin) = 15 and gstin = upper(gstin))` | 15-char uppercase GST identification number. |
| `state_code` | `text` | `not null check (length(state_code) = 2 and state_code ~ '^[0-9]{2}$')` | 2-digit Indian State/UT code (e.g. '27' for MH). |
| `scheme` | `scheme` | `not null default 'regular'` | Registration scheme (`regular`, `qrmp`, `composition`, `unregistered`). |
| `aato_band` | `aato_band` | `not null default 'below_40l'` | Turnover band determining e-invoicing & HSN digits. |
| `fy_start_month` | `smallint` | `not null default 4 check (fy_start_month between 1 and 12)` | Financial year commencement month (default 4 = April). |
| `language` | `lang` | `not null default 'en'` | Default communication language (`en`, `hi`, `mr`). |
| `sells_exempt` | `boolean` | `not null default false` | Indicates if business makes nil-rated/exempt supplies. |
| `sells_taxable` | `boolean` | `not null default true` | Indicates if business makes taxable forward supplies. |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Onboarding timestamp. |
| `updated_at` | `timestamptz` | `not null default clock_timestamp()` | Metadata update timestamp. |
| `deleted_at` | `timestamptz` | `null` | Soft deletion (archive) timestamp. |

- **Composite Unique Constraint**: `constraint uq_clients_id_firm_id unique (id, firm_id)` (Referenced by `fk_*_client_firm` on child tables)
- **Unique Partial Index**: `uq_clients_firm_gstin_active on public.clients (firm_id, gstin) where deleted_at is null`

#### `client_access`
Delegates specific client shopkeeper access to end-users without granting firm-wide permissions.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Access grant identifier. |
| `firm_id` | `uuid` | `not null references firms(id) on delete cascade` | Denormalized firm reference. |
| `client_id` | `uuid` | `not null references clients(id) on delete cascade` | Target client shop. |
| `user_id` | `uuid` | `not null references auth.users(id) on delete cascade` | Shopkeeper's Supabase Auth UUID. |
| `role` | `client_role` | `not null default 'staff'` | Access tier (`owner`, `staff`). |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Grant timestamp. |
| `updated_at` | `timestamptz` | `not null default clock_timestamp()` | Modification timestamp. |
| `deleted_at` | `timestamptz` | `null` | Soft revocation timestamp. |

- **Unique & Composite FK Constraints**: `unique (client_id, user_id)`, `constraint fk_client_access_client_firm foreign key (client_id, firm_id) references public.clients(id, firm_id) on delete cascade`

#### `client_invites`
Invitations issued to SME client owners to claim and access their business portal.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Unique invite identifier. |
| `firm_id` | `uuid` | `not null references firms(id) on delete cascade` | Accounting firm issuing the invitation. |
| `client_id` | `uuid` | `not null references clients(id) on delete cascade` | Target client business being shared. |
| `token_hash` | `text` | `not null unique` | SHA-256 cryptographic hash of the single-use invite token. |
| `expires_at` | `timestamptz` | `not null default (clock_timestamp() + interval '7 days')` | Expiration timestamp (default: 7-day TTL). |
| `accepted_by` | `uuid` | `null references auth.users(id) on delete set null` | Auth user who accepted the invitation. |
| `accepted_at` | `timestamptz` | `null` | Timestamp when the invitation was accepted. |
| `created_by` | `uuid` | `null references auth.users(id) on delete set null` | Firm administrator who issued the invitation. |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Creation timestamp. |
| `updated_at` | `timestamptz` | `not null default clock_timestamp()` | Last modification timestamp. |
| `deleted_at` | `timestamptz` | `null` | Soft deletion (revocation) timestamp. |

- **Foreign Key Constraints**:
  - `firm_id references public.firms(id) on delete cascade`
  - `client_id references public.clients(id) on delete cascade`
  - `constraint fk_client_invites_client_firm foreign key (client_id, firm_id) references public.clients(id, firm_id) on delete cascade`
- **Unique Constraint**: `unique (token_hash)` (Active and historical invite tokens have unique SHA-256 digests)
- **Indexes**:
  - `idx_client_invites_firm_id on public.client_invites (firm_id)`
  - `idx_client_invites_client_id on public.client_invites (client_id)`
  - `idx_client_invites_token_hash on public.client_invites (token_hash)`
  - `idx_client_invites_expires_at on public.client_invites (expires_at)`
  - `idx_client_invites_accepted_at on public.client_invites (accepted_at)`
- **Trigger**:
  - `set_client_invites_updated_at` fires `before update` executing `public.set_updated_at()`.
- **Lifecycle & Security Rules**:
  - Unclaimed pending invitations can be revoked via soft delete (`deleted_at`) by firm admins (`accepted_at is null`).
  - Once accepted (`accepted_at is not null`), the invitation cannot be revoked or modified through RLS, and re-acceptance via `accept_client_invite(p_token)` fails.

#### `platform_admins`
System-wide operators and super-administrators.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `user_id` | `uuid` | `primary key references auth.users(id) on delete cascade` | Superuser identifier. |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Elevation timestamp. |

---

### 3.2 Document Storage & OCR Subsystem

#### `documents`
Tracks all physical bills, portal downloads, Excel sheets, and banking files uploaded to object storage.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Document record ID. |
| `firm_id` | `uuid` | `not null references firms(id) on delete cascade` | Denormalised firm tenant ID for O(1) RLS. |
| `client_id` | `uuid` | `not null references clients(id) on delete cascade` | Client entity owning this document. |
| `kind` | `doc_kind` | `not null` | File type (`purchase_bill`, `gstr2b_file`, `sales_file`, `bank_file`, `other`). |
| `storage_path` | `text` | `not null` | Supabase Storage object path (`{firm_id}/{client_id}/{document_id}`). |
| `original_name` | `text` | `not null` | Original filename as uploaded by user. |
| `mime_type` | `text` | `not null` | MIME format (e.g. `image/jpeg`, `application/pdf`). |
| `size_bytes` | `bigint` | `not null check (size_bytes > 0)` | File size in bytes. |
| `sha256` | `text` | `not null check (length(sha256) = 64)` | SHA-256 cryptographic digest for deduplication. |
| `status` | `doc_status` | `not null default 'uploaded'` | Pipeline status (`uploaded`, `queued`, `processing`, `needs_review`, `done`, `failed`). |
| `uploaded_by` | `uuid` | `null references auth.users(id) on delete set null` | Submitting user ID. |
| `period_fp` | `text` | `null check (period_fp is null or period_fp ~ '^(0[1-9]|1[0-2])[0-9]{4}$')` | Filing period string (`MMYYYY`, e.g. `102026`). |
| `deleted_at` | `timestamptz` | `null` | Soft deletion timestamp for retention audit. |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Upload timestamp. |
| `updated_at` | `timestamptz` | `not null default clock_timestamp()` | Status update timestamp. |

- **Unique Partial Index**: `uq_documents_client_sha256_active on public.documents (client_id, sha256) where deleted_at is null` (Guarantees accidental duplicate uploads are rejected immediately).

---

### 3.3 Purchase Invoicing & Accounts Payable

#### `suppliers`
Master index of third-party vendors and distributors selling goods or services to Clients.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Vendor ID. |
| `firm_id` | `uuid` | `not null references firms(id) on delete cascade` | Denormalised firm tenant ID. |
| `client_id` | `uuid` | `not null references clients(id) on delete cascade` | Client entity having relationship with vendor. |
| `gstin` | `text` | `not null check (length(gstin) = 15 and gstin = upper(gstin))` | 15-character uppercase Vendor GSTIN. |
| `name` | `text` | `not null` | Vendor business or trade name. |
| `filing_status` | `filing_status` | `not null default 'unknown'` | Portal status of supplier's GSTR-1/GSTR-3B filings. |
| `last_checked_at` | `timestamptz` | `null` | Timestamp when GSTN vendor API was last polled. |
| `notes` | `text` | `null` | CA notes on supplier compliance history. |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Registration timestamp. |
| `updated_at` | `timestamptz` | `not null default clock_timestamp()` | Modification timestamp. |
| `deleted_at` | `timestamptz` | `null` | Soft deletion timestamp. |

- **Unique Partial Index**: `suppliers_client_id_gstin_idx on public.suppliers (client_id, gstin) where deleted_at is null`

#### `invoices`
Purchase tax invoices, debit notes, and bills received by the client (Books of Accounts).

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Invoice record ID. |
| `firm_id` | `uuid` | `not null references firms(id) on delete cascade` | Denormalised firm tenant ID. |
| `client_id` | `uuid` | `not null references clients(id) on delete cascade` | Client purchaser. |
| `supplier_id` | `uuid` | `null references suppliers(id) on delete set null` | Vendor record (nullable before vendor assignment). |
| `document_id` | `uuid` | `null references documents(id) on delete set null` | Source scanned receipt or digital document. |
| `invoice_no` | `text` | `not null` | Invoice number as printed on bill. |
| `invoice_no_norm` | `text` | `not null` | Normalized alphanumeric string for matching. |
| `invoice_date` | `date` | `not null` | Date of invoice issuance. |
| `place_of_supply` | `text` | `not null check (length(place_of_supply) = 2)` | 2-digit POS code determining CGST+SGST vs IGST. |
| `taxable_value` | `numeric(14,2)` | `not null default 0` | Assessable value before taxes. |
| `cgst` | `numeric(14,2)` | `not null default 0` | Central GST amount. |
| `sgst` | `numeric(14,2)` | `not null default 0` | State GST amount. |
| `igst` | `numeric(14,2)` | `not null default 0` | Integrated GST amount. |
| `cess` | `numeric(14,2)` | `not null default 0` | Compensation cess amount. |
| `round_off` | `numeric(14,2)` | `not null default 0` | Rounding adjustment. |
| `total` | `numeric(14,2)` | `not null default 0` | Grand total payable ($taxable + taxes \pm round$). |
| `status` | `inv_status` | `not null default 'draft'` | Review lifecycle (`draft`, `needs_review`, `approved`, `rejected`). |
| `source` | `inv_source` | `not null default 'extracted'` | Ingestion mechanism (`extracted`, `manual`, `imported`). |
| `itc_state` | `itc_state` | `not null default 'eligible'` | Credit eligibility (`eligible`, `ineligible`, `blocked`, `pending`). |
| `period_fp` | `text` | `not null check (length(period_fp) = 6 and period_fp ~ '^(0[1-9]|1[0-2])[0-9]{4}$')` | Accounting tax period (`MMYYYY`, e.g. `102026`). |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Record creation timestamp. |
| `updated_at` | `timestamptz` | `not null default clock_timestamp()` | Record modification timestamp. |
| `deleted_at` | `timestamptz` | `null` | Soft deletion timestamp. |

- **Note on Deduplication & Validation**: Arithmetic total consistency is validated at the application domain layer rather than via a SQL `CHECK` constraint, and `invoices` currently has no composite SQL unique index on `(client_id, supplier_id, invoice_no_norm, period_fp)` (tracked as `GAP-08`).

#### `invoice_lines`
Itemized line entries extracted from purchase bills.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Line item ID. |
| `invoice_id` | `uuid` | `not null references invoices(id) on delete cascade` | Parent invoice. |
| `line_no` | `smallint` | `not null` | Ordinal index on invoice (1, 2, 3...). |
| `description` | `text` | `not null` | Item or service description. |
| `hsn` | `text` | `null` | Harmonized System of Nomenclature code (typically 2 to 8 digits). |
| `qty` | `numeric(12,3)` | `not null default 1` | Quantity purchased. |
| `unit` | `text` | `not null default 'NOS'` | Unit of measurement (e.g. `NOS`, `KGS`, `BOX`). |
| `unit_price` | `numeric(14,2)` | `not null default 0` | Pre-tax price per unit. |
| `taxable_value` | `numeric(14,2)` | `not null default 0` | Total taxable amount for line. |
| `tax_rate` | `numeric(5,2)` | `not null default 0` | Applicable GST rate percentage (e.g. `18.00`). |
| `cgst` | `numeric(14,2)` | `not null default 0` | CGST component. |
| `sgst` | `numeric(14,2)` | `not null default 0` | SGST component. |
| `igst` | `numeric(14,2)` | `not null default 0` | IGST component. |
| `cess` | `numeric(14,2)` | `not null default 0` | Cess component. |
| `rate_rule_id` | `uuid` | `null` | Matched statutory rate rule ID (`gst_rate_rules.id`, un-FKed reference). |
| `rate_status` | `rate_status` | `not null default 'unknown'` | Rate validation status (`ok`, `mismatch`, `unknown`). |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Creation timestamp. |
| `updated_at` | `timestamptz` | `not null default clock_timestamp()` | Modification timestamp. |
| `deleted_at` | `timestamptz` | `null` | Soft deletion timestamp. |

- **Unique Constraint**: `unique (invoice_id, line_no)`

#### `invoice_payments`
Payment disbursements made against purchase invoices, critical for Rule 37 180-day compliance.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Payment record ID. |
| `invoice_id` | `uuid` | `not null references invoices(id) on delete cascade` | Invoice being settled. |
| `paid_on` | `date` | `not null` | Date payment cleared / settled. |
| `amount` | `numeric(14,2)` | `not null check (amount > 0)` | Monetary amount disbursed. |
| `mode` | `pay_mode` | `not null default 'bank'` | Settlement mode (`cash`, `upi`, `bank`, `other`). |
| `reference_no` | `text` | `null` | UTR, cheque number, or bank transaction ref. |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Record creation timestamp. |
| `updated_at` | `timestamptz` | `not null default clock_timestamp()` | Record modification timestamp. |
| `deleted_at` | `timestamptz` | `null` | Soft deletion timestamp. |

---

### 3.4 Extraction & AI Auditing

#### `extraction_fields`
Granular bounding box coordinates and human-in-the-loop edits for every OCR-extracted invoice token.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Field record ID. |
| `document_id` | `uuid` | `not null references documents(id) on delete cascade` | Source document. |
| `invoice_id` | `uuid` | `null references invoices(id) on delete cascade` | Resulting invoice (if converted). |
| `field_path` | `text` | `not null` | JSON pointer path (e.g. `header.invoice_no`, `lines[0].hsn`). |
| `ai_initial_value` | `text` | `null` | Raw text predicted by Vision LLM / OCR model. |
| `confidence` | `numeric(4,3)` | `null check (confidence >= 0 and confidence <= 1)` | Model confidence score ($0.000$ to $1.000$). |
| `bbox` | `jsonb` | `null` | Bounding box coordinates `{ x, y, width, height, page }`. |
| `final_value` | `text` | `null` | Human-verified / corrected text value. |
| `modified_by` | `uuid` | `null references auth.users(id) on delete set null` | CA or staff member who edited the field. |
| `modified_at` | `timestamptz` | `null` | Modification timestamp. |
| `model_version` | `text` | `null` | Version string of extraction model (e.g. `gemini-1.5-pro-v2`). |
| `rule_snapshot_id` | `uuid` | `null` | Pinned rule snapshot ID (`rule_snapshots.id`, un-FKed reference). |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Extraction timestamp. |
| `updated_at` | `timestamptz` | `not null default clock_timestamp()` | Modification timestamp. |
| `deleted_at` | `timestamptz` | `null` | Soft deletion timestamp. |

---

### 3.5 GSTR-2B & Invoice Management System (IMS)

#### `gstr2b_imports`
Header metadata for monthly auto-drafted GSTR-2B statements imported from the GST portal.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Import run ID. |
| `firm_id` | `uuid` | `not null references firms(id) on delete cascade` | Denormalised firm tenant ID. |
| `client_id` | `uuid` | `not null references clients(id) on delete cascade` | Target client shop. |
| `document_id` | `uuid` | `null references documents(id) on delete set null` | Source JSON or Excel file stored in bucket. |
| `return_period_fp` | `text` | `not null check (length(return_period_fp) = 6 and return_period_fp ~ '^(0[1-9]|1[0-2])[0-9]{4}$')` | Return period (`MMYYYY`, e.g. `102026`). |
| `generated_on` | `timestamptz` | `not null` | Generation timestamp stated on GSTN portal statement. |
| `is_recompute` | `boolean` | `not null default false` | Flag if statement reflects mid-period recomputation. |
| `imported_by` | `uuid` | `null references auth.users(id) on delete set null` | User who uploaded or triggered sync. |
| `record_count` | `integer` | `not null default 0 check (record_count >= 0)` | Total invoice records contained. |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Import timestamp. |
| `updated_at` | `timestamptz` | `not null default clock_timestamp()` | Last modification timestamp. |
| `deleted_at` | `timestamptz` | `null` | Soft deletion timestamp. |

#### `gstr2b_records`
Individual line entries from the government's official GSTR-2B auto-drafted statement.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Record ID. |
| `import_id` | `uuid` | `not null references gstr2b_imports(id) on delete cascade` | Parent import batch. |
| `section` | `gstr2b_section` | `not null default 'b2b'` | Statement section (`b2b`, `b2ba`, `cdnr`, `cdnra`). |
| `supplier_gstin` | `text` | `not null check (length(supplier_gstin) = 15 and supplier_gstin = upper(supplier_gstin))` | Vendor GSTIN reported on portal. |
| `supplier_name` | `text` | `null` | Supplier trade name on GSTN portal. |
| `doc_no` | `text` | `not null` | Document/invoice number reported by vendor. |
| `doc_no_norm` | `text` | `not null` | Normalized alphanumeric document number. |
| `doc_date` | `date` | `not null` | Document issuance date reported by vendor. |
| `doc_type` | `text` | `not null default 'INV'` | Document type (`INV`, `CRN`, `DBN`). |
| `taxable_value` | `numeric(14,2)` | `not null default 0` | Taxable value declared by vendor. |
| `cgst` | `numeric(14,2)` | `not null default 0` | Central GST declared by vendor. |
| `sgst` | `numeric(14,2)` | `not null default 0` | State GST declared by vendor. |
| `igst` | `numeric(14,2)` | `not null default 0` | Integrated GST declared by vendor. |
| `cess` | `numeric(14,2)` | `not null default 0` | Cess declared by vendor. |
| `itc_available` | `boolean` | `not null default true` | Portal flag determining whether ITC is avail-eligible. |
| `itc_reason` | `text` | `null` | Statutory reason for ineligibility if flagged by GSTN. |
| `ims_action` | `ims_action` | `not null default 'none'` | Action logged in Invoice Management System (`none`, `accepted`, `rejected`, `pending`). |
| `ims_action_at` | `timestamptz` | `null` | Timestamp when the IMS action was taken. |
| `ims_action_by` | `uuid` | `null references auth.users(id) on delete set null` | User who recorded the IMS action. |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Insertion timestamp. |
| `updated_at` | `timestamptz` | `not null default clock_timestamp()` | Last modification timestamp. |
| `deleted_at` | `timestamptz` | `null` | Soft deletion timestamp. |

---

### 3.6 Automated Reconciliation Engine

#### `reconciliation_runs`
Execution run of the multi-pass comparison engine matching Books of Accounts against GSTR-2B.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Run ID. |
| `firm_id` | `uuid` | `not null references firms(id) on delete cascade` | Denormalised firm tenant ID. |
| `client_id` | `uuid` | `not null references clients(id) on delete cascade` | Target client. |
| `period_fp` | `text` | `not null check (length(period_fp) = 6 and period_fp ~ '^(0[1-9]|1[0-2])[0-9]{4}$')` | Target filing period (`MMYYYY`). |
| `import_id` | `uuid` | `null references gstr2b_imports(id) on delete set null` | Benchmark GSTR-2B dataset (nullable before import binding). |
| `status` | `text` | `not null default 'started'` | Execution status (e.g. `started`, `completed`, `failed`). |
| `started_at` | `timestamptz` | `not null default clock_timestamp()` | Engine execution start timestamp. |
| `finished_at` | `timestamptz` | `null` | Engine execution finish timestamp. |
| `summary` | `jsonb` | `null` | Aggregate metrics (matched count, missing in 2B, ITC at risk). |
| `rule_snapshot_id` | `uuid` | `null` | Pinned rule snapshot ID (`rule_snapshots.id`, un-FKed reference). |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Creation timestamp. |
| `updated_at` | `timestamptz` | `not null default clock_timestamp()` | Last modification timestamp. |
| `deleted_at` | `timestamptz` | `null` | Soft deletion timestamp. |

#### `reconciliation_results`
Row-by-row matching determination between purchase invoices and GSTR-2B records.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Result row ID. |
| `run_id` | `uuid` | `not null references reconciliation_runs(id) on delete cascade` | Parent reconciliation run. |
| `invoice_id` | `uuid` | `null references invoices(id) on delete cascade` | Books of accounts invoice (if matched or in books). |
| `gstr2b_record_id` | `uuid` | `null references gstr2b_records(id) on delete cascade` | Government GSTR-2B entry (if matched or in 2B). |
| `status` | `recon_status` | `not null` | Matching classification (`matched`, `fuzzy_match`, `period_shift`, `missing_in_2b`, `missing_in_books`, `mismatch`). |
| `match_pass` | `smallint` | `not null default 1` | Engine pass that found match (1=Exact, 2=Fuzzy No, 3=Period Shift, 4=Value Tolerance). |
| `diff_taxable` | `numeric(14,2)` | `not null default 0` | Difference: $Books_{taxable} - GSTR2B_{taxable}$. |
| `diff_tax` | `numeric(14,2)` | `not null default 0` | Difference: $Books_{tax} - GSTR2B_{tax}$. |
| `itc_at_risk` | `numeric(14,2)` | `not null default 0` | Disallowed or precarious ITC amount. |
| `user_decision` | `user_decision` | `not null default 'none'` | CA override (`none`, `accepted`, `disputed`, `ignored`). |
| `decided_by` | `uuid` | `null references auth.users(id) on delete set null` | Accountant making override decision. |
| `decided_at` | `timestamptz` | `null` | Decision timestamp. |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Row creation timestamp. |
| `updated_at` | `timestamptz` | `not null default clock_timestamp()` | Last modification timestamp. |
| `deleted_at` | `timestamptz` | `null` | Soft deletion timestamp. |

---

### 3.7 Sales & Accounts Receivable

#### `sales_entries`
Daily consolidated sales register (cash, UPI, credit) populated by the shopkeeper.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Entry ID. |
| `firm_id` | `uuid` | `not null references firms(id) on delete cascade` | Denormalised firm tenant ID. |
| `client_id` | `uuid` | `not null references clients(id) on delete cascade` | Client retail shop. |
| `entry_date` | `date` | `not null` | Date of business sales. |
| `cash_total` | `numeric(14,2)` | `not null default 0` | Cash collections recorded at till. |
| `upi_total` | `numeric(14,2)` | `not null default 0` | Digital collections via QR code / POS soundbox. |
| `taxable_sales` | `numeric(14,2)` | `not null default 0` | Portion of sales subject to GST. |
| `exempt_sales` | `numeric(14,2)` | `not null default 0` | Portion of sales exempt or nil-rated. |
| `source` | `sales_source` | `not null default 'manual'` | Input mechanism (`manual`, `csv`, `upi_statement`). |
| `document_id` | `uuid` | `null references documents(id) on delete set null` | Source daily ledger scan or Excel file. |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Record creation timestamp. |
| `updated_at` | `timestamptz` | `not null default clock_timestamp()` | Record update timestamp. |
| `deleted_at` | `timestamptz` | `null` | Soft deletion timestamp. |

#### `sales_invoices`
Formal outward supply documents issued to registered B2B buyers or high-value B2C customers.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Outward invoice ID. |
| `firm_id` | `uuid` | `not null references firms(id) on delete cascade` | Denormalised firm tenant ID. |
| `client_id` | `uuid` | `not null references clients(id) on delete cascade` | Issuing retail client. |
| `invoice_no` | `text` | `not null` | Outward invoice number. |
| `invoice_date` | `date` | `not null` | Date of outward supply. |
| `buyer_gstin` | `text` | `null check (buyer_gstin is null or (length(buyer_gstin) = 15 and buyer_gstin = upper(buyer_gstin)))` | B2B recipient GSTIN (null for B2C). |
| `buyer_name` | `text` | `null` | Legal or trade name of recipient buyer. |
| `place_of_supply` | `text` | `not null check (length(place_of_supply) = 2)` | 2-digit POS code. |
| `taxable_value` | `numeric(14,2)` | `not null default 0` | Assessable value before taxes. |
| `cgst` | `numeric(14,2)` | `not null default 0` | Central GST collected. |
| `sgst` | `numeric(14,2)` | `not null default 0` | State GST collected. |
| `igst` | `numeric(14,2)` | `not null default 0` | Integrated GST collected. |
| `cess` | `numeric(14,2)` | `not null default 0` | Compensation cess collected. |
| `total` | `numeric(14,2)` | `not null default 0` | Final invoice amount charged to buyer. |
| `doc_type` | `sales_doc_type` | `not null default 'tax_invoice'` | Document classification (`tax_invoice`, `bill_of_supply`, `invoice_cum_bos`, `credit_note`, `debit_note`). |
| `status` | `inv_status` | `not null default 'draft'` | Review state (`draft`, `needs_review`, `approved`, `rejected`). |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Creation timestamp. |
| `updated_at` | `timestamptz` | `not null default clock_timestamp()` | Modification timestamp. |
| `deleted_at` | `timestamptz` | `null` | Soft deletion timestamp. |

---

### 3.8 Statutory Returns & Filings

#### `return_periods`
Filing cadence tracker and deadline schedule for each statutory return type.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Period ID. |
| `firm_id` | `uuid` | `not null references firms(id) on delete cascade` | Denormalised firm tenant ID. |
| `client_id` | `uuid` | `not null references clients(id) on delete cascade` | Client filer. |
| `return_type` | `return_type` | `not null` | Statutory return form (`gstr1`, `gstr3b`, `cmp08`, `gstr4`). |
| `fp` | `text` | `not null check (length(fp) = 6 and fp ~ '^(0[1-9]|1[0-2])[0-9]{4}$')` | Filing period (`MMYYYY`, e.g. `102026`). |
| `due_date` | `date` | `not null` | Statutory filing deadline (e.g. 11th for GSTR-1, 20th for GSTR-3B). |
| `status` | `return_status` | `not null default 'not_started'` | Lifecycle state (`not_started`, `draft`, `in_review`, `approved`, `filed`). |
| `filed_on` | `timestamptz` | `null` | Exact submission timestamp on GST portal. |
| `ack_ref` | `text` | `null` | Application Reference Number (ARN) issued by GSTN. |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Creation timestamp. |
| `updated_at` | `timestamptz` | `not null default clock_timestamp()` | Lifecycle update timestamp. |
| `deleted_at` | `timestamptz` | `null` | Soft deletion timestamp. |

- **Unique Partial Index**: `return_periods_client_return_type_fp_idx on public.return_periods (client_id, return_type, fp) where deleted_at is null`

#### `return_drafts`
Versioned payloads generated for export to GSTN offline utility format or direct upload.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Draft version ID. |
| `return_period_id` | `uuid` | `not null references return_periods(id) on delete cascade` | Parent return period schedule. |
| `version` | `integer` | `not null default 1` | Incremental version number (1, 2, 3...). |
| `payload` | `jsonb` | `not null default '{}'::jsonb` | Full GSTN portal-compliant JSON return payload. |
| `rule_snapshot_id` | `uuid` | `null` | Pinned rule snapshot ID (`rule_snapshots.id`, un-FKed reference). |
| `created_by` | `uuid` | `null references auth.users(id) on delete set null` | Staff member who generated the draft. |
| `approved_by` | `uuid` | `null references auth.users(id) on delete set null` | Chartered Accountant who signed off on the draft. |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Version creation timestamp. |
| `updated_at` | `timestamptz` | `not null default clock_timestamp()` | Last modification timestamp. |
| `deleted_at` | `timestamptz` | `null` | Soft deletion timestamp. |

- **Unique Constraint**: `constraint return_drafts_period_version_key unique (return_period_id, version)`

---

### 3.9 Regulatory Tax Rules & Snapshot Engine

Rules tables are **global** (no `firm_id`), acting as the immutable legal rule repository for all tenants.

#### `rule_snapshots`
Cryptographically pinned bundles of statutory rules and threshold parameters.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Snapshot ID. |
| `label` | `text` | `not null` | Human-readable tag (e.g. `Rules-FY26-Q3-v1`). |
| `checksum` | `text` | `not null` | Digest/checksum of active rules and parameters. |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Snapshot freezing timestamp. |

#### `gst_rate_rules`
Statutory HSN / SAC code definitions and applicable GST rate schedules per Central Tax Notifications.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Rule ID. |
| `hsn_prefix` | `text` | `not null` | 2, 4, 6, or 8 digit HSN prefix. |
| `description_pattern` | `text` | `null` | Regex or pattern for item description matching. |
| `rate` | `numeric(5,2)` | `not null check (rate >= 0 and rate <= 100)` | Statutory GST percentage (e.g. `5.00`, `12.00`, `18.00`, `28.00`). |
| `effective_from` | `date` | `not null` | Date rule comes into force. |
| `effective_to` | `date` | `null` | Date superseded by subsequent notification (`chk_gst_rate_rules_effective_range`). |
| `source_ref` | `text` | `not null` | Legal gazette citation (e.g. "Notification 01/2017-CT(Rate)"). |
| `verified_by_ca` | `boolean` | `not null default false` | CA peer-review confirmation flag. |
| `notes` | `text` | `null` | Exclusions and conditions. |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Insertion timestamp. |
| `updated_at` | `timestamptz` | `not null default clock_timestamp()` | Last modification timestamp. |
| `deleted_at` | `timestamptz` | `null` | Soft deletion timestamp. |

#### `rule_params`
Global operational threshold parameters (e.g., e-invoicing limits, late fee calculations).

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Parameter ID. |
| `key` | `text` | `not null` | Parameter identifier (e.g. `e_invoicing_threshold`, `late_fee_per_day`). |
| `value` | `jsonb` | `not null` | JSON configuration value (scalar or structured). |
| `effective_from` | `date` | `not null` | Effective start date. |
| `effective_to` | `date` | `null` | Expiration date (`chk_rule_params_effective_range`). |
| `source_ref` | `text` | `not null` | Legal authority / notification reference. |
| `verified_by_ca` | `boolean` | `not null default false` | CA sign-off flag. |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Creation timestamp. |
| `updated_at` | `timestamptz` | `not null default clock_timestamp()` | Last modification timestamp. |
| `deleted_at` | `timestamptz` | `null` | Soft deletion timestamp. |

- **Unique Constraint**: `unique (key, effective_from)` (Supports versioned historical threshold changes over time).

---

### 3.10 Compliance Alerts & Immutable Audit Trail

#### `alerts`
Real-time automated warnings notifying accountants and shopkeepers of impending deadlines or compliance breaches.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Alert ID. |
| `firm_id` | `uuid` | `not null references firms(id) on delete cascade` | Denormalised firm tenant ID. |
| `client_id` | `uuid` | `null references clients(id) on delete cascade` | Target client (nullable for firm-wide alerts). |
| `kind` | `alert_kind` | `not null` | Category (`deadline`, `itc_at_risk`, `threshold`, `missing_docs`, `rule_change`, `late_fee`). |
| `severity` | `severity` | `not null default 'info'` | Priority (`info`, `warn`, `urgent`). |
| `title` | `text` | `not null` | Short alert headline. |
| `body` | `text` | `not null` | Detailed description and actionable guidance. |
| `due_date` | `date` | `null` | Relevant statutory cutoff date. |
| `status` | `alert_status` | `not null default 'open'` | Status (`open`, `dismissed`, `done`). |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Alert trigger timestamp. |
| `updated_at` | `timestamptz` | `not null default clock_timestamp()` | Triage update timestamp. |
| `deleted_at` | `timestamptz` | `null` | Soft deletion timestamp. |

#### `audit_events`
**Append-only immutable event log** meeting legal evidentiary standards under Sections 35 & 36 of the CGST Act.

| Column | Data Type | Constraints & Defaults | Description |
|---|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` | Event log ID. |
| `firm_id` | `uuid` | `not null references firms(id) on delete cascade` | Tenant firm context. |
| `client_id` | `uuid` | `null references clients(id) on delete cascade` | Client entity context. |
| `actor_id` | `uuid` | `null references auth.users(id) on delete set null` | Acting user ID (or null for system triggers). |
| `action` | `text` | `not null check (action in ('INSERT', 'UPDATE', 'DELETE'))` | SQL DML mutation verb (`INSERT`, `UPDATE`, `DELETE`). |
| `entity` | `text` | `not null` | Target table name (e.g. `clients`, `invoices`, `return_drafts`, `reconciliation_results`). |
| `entity_id` | `uuid` | `not null` | Primary key of modified record. |
| `before` | `jsonb` | `null` | Pre-mutation JSON representation (null on insert). |
| `after` | `jsonb` | `null` | Post-mutation JSON representation (null on delete). |
| `created_at` | `timestamptz` | `not null default clock_timestamp()` | Immutable event timestamp. |

- **Security Enforcement**: Row-level security omits `UPDATE`/`DELETE` policies and trigger `trg_audit_no_update_delete` (`BEFORE UPDATE OR DELETE`, calling `public.prevent_audit_modification()`) raises an exception on any mutation attempt. Automated entity audit triggers (`trg_audit_clients`, `trg_audit_invoices`, `trg_audit_return_drafts`, `trg_audit_reconciliation_results`) invoke `public.audit_entity_change()`.

---

### 3.11 PL/pgSQL Stored Procedures & Database Functions (RPCs)

To guarantee transactional atomicity, prevent race conditions, and uphold strict security boundaries, core business operations across firm creation, invitation onboarding, client lifecycle management, and document upload verification are encapsulated inside PostgreSQL stored procedures and trigger functions defined with `SECURITY DEFINER` and `SET search_path = ''`.

Migration `140` (`supabase/migrations/20261101000140_security_fixes.sql`) hardened these routines by adding `deleted_at is null` active-tenant checks, caller authorization checks in upload quota/cleanup RPCs, strict `EXECUTE` privilege revocations from `public` and `anon` across all 8 business RPCs and 3 `SECURITY DEFINER` trigger functions, and `lower(p_token)` normalization in invite lookup.

#### 1. `public.create_firm_with_admin(firm_name text) -> uuid`
- **Migration**: 100 (`20261101000100_invites.sql`), privilege hardened in 140 (`20261101000140_security_fixes.sql`)
- **Language / Security**: `plpgsql`, `SECURITY DEFINER`, `SET search_path = ''`
- **Purpose**: Atomically creates a new accounting practice firm record and assigns the calling authenticated user as its founding administrator (`role = 'admin'`).
- **Signature & Parameters**:
  - `firm_name text`: Business/trade name of the CA firm.
- **Return Type**: `uuid` (The generated primary key `id` of the newly created firm).
- **Behavior & Rules**:
  1. Requires an active authenticated session; raises exception `'Not authenticated'` if `auth.uid() IS NULL`.
  2. Inserts a row into `public.firms (name, created_by)` returning `id` into `v_firm_id`.
  3. Inserts a row into `public.firm_members (firm_id, user_id, role)` binding the user with `'admin'` authority.
  4. Returns `v_firm_id`.
- **Permissions**: `EXECUTE` granted strictly to `authenticated` (`public`, `anon`, and `service_role` revoked in Migration `140`).

#### 2. `public.create_client_invite(p_client_id uuid) -> text`
- **Migration**: 100 (`20261101000100_invites.sql`), privilege hardened in 140 (`20261101000140_security_fixes.sql`)
- **Language / Security**: `plpgsql`, `SECURITY DEFINER`, `SET search_path = ''`
- **Purpose**: Generates a single-use, cryptographically secure 32-byte invitation token for a client organization.
- **Signature & Parameters**:
  - `p_client_id uuid`: Client entity to which owner access will be granted.
- **Return Type**: `text` (The raw 64-character hexadecimal plaintext token, shown once to the CA and never stored).
- **Behavior & Rules**:
  1. Resolves `firm_id` from `public.clients` for `p_client_id`. Raises `'Client not found'` if missing.
  2. Authorizes caller: verifies `public.is_firm_admin(firm_id)` or `public.is_platform_admin()`. Raises `'Permission denied'` if unauthorized.
  3. Generates 32 cryptographically secure random bytes via `extensions.gen_random_bytes(32)` encoded as hex (`v_raw_token`).
  4. Calculates SHA-256 hash `v_hash := encode(extensions.digest(v_raw_token, 'sha256'), 'hex')`.
  5. Inserts into `public.client_invites (firm_id, client_id, token_hash, created_by) VALUES (v_firm_id, p_client_id, v_hash, auth.uid())`.
  6. Returns `v_raw_token`.
- **Permissions**: `EXECUTE` granted strictly to `authenticated` (`public`, `anon`, and `service_role` revoked in Migration `140`).

#### 3. `public.peek_client_invite(p_token text) -> jsonb`
- **Migration**: 100 (`20261101000100_invites.sql`), hardened in 140 (`20261101000140_security_fixes.sql`)
- **Language / Security**: `plpgsql`, `SECURITY DEFINER`, `SET search_path = ''`
- **Purpose**: Safely previews active invitation metadata (business name, inviting firm, expiry) without exposing token hashes or internal database columns. Invoked server-side on `/invite/[token]` via `service_role` (`createAdminClient()`).
- **Signature & Parameters**:
  - `p_token text`: Raw plaintext token extracted from the invitation URL path.
- **Return Type**: `jsonb` (JSON object containing public invite metadata, or `null` if invalid/expired/deleted).
- **Behavior & Rules**:
  1. Returns `null` immediately if `p_token IS NULL` or `p_token = ''`.
  2. Computes normalized SHA-256 hash `v_hash := encode(extensions.digest(lower(p_token), 'sha256'), 'hex')`.
  3. Queries `public.client_invites` joining `public.clients` (`c.id = ci.client_id AND c.firm_id = ci.firm_id`) and `public.firms`.
  4. Enforces active and validity filters: `ci.token_hash = v_hash AND ci.expires_at > clock_timestamp() AND ci.accepted_at IS NULL AND ci.deleted_at IS NULL AND c.deleted_at IS NULL AND f.deleted_at IS NULL`.
  5. Returns structured JSON:
     ```json
     {
       "client_name": "Patel Kirana Stores",
       "firm_name": "Mehta & Associates",
       "client_id": "...",
       "firm_id": "...",
       "expires_at": "2026-11-14T..."
     }
     ```
- **Permissions**: `EXECUTE` granted strictly to `authenticated, service_role` (`anon` and `public` revoked in Migration `140`).

#### 4. `public.accept_client_invite(p_token text) -> uuid`
- **Migration**: 100 (`20261101000100_invites.sql`), privilege hardened in 140 (`20261101000140_security_fixes.sql`)
- **Language / Security**: `plpgsql`, `SECURITY DEFINER`, `SET search_path = ''`
- **Purpose**: Atomically claims an invitation for an authenticated user, creating `client_access` ownership and marking the invitation accepted.
- **Signature & Parameters**:
  - `p_token text`: Plaintext invite token submitted upon claiming.
- **Return Type**: `uuid` (`client_id` of the claimed business organization).
- **Behavior & Rules**:
  1. Enforces authentication: raises `'Not authenticated'` if `auth.uid() IS NULL`.
  2. Hashes `p_token` with SHA-256 (`encode(extensions.digest(p_token, 'sha256'), 'hex')`).
  3. Obtains a pessimistic row lock (`FOR UPDATE`) on `public.client_invites` where `token_hash = v_hash AND expires_at > clock_timestamp() AND accepted_at IS NULL AND deleted_at IS NULL`.
  4. Raises `'Invalid or expired invite token'` if no active unaccepted invite matches.
  5. Upserts into `public.client_access (firm_id, client_id, user_id, role)` with role `'owner'`. If a record already exists, sets `role = 'owner'` and un-deletes (`deleted_at = NULL`).
  6. Updates `public.client_invites` marking `accepted_by = auth.uid()` and `accepted_at = clock_timestamp()`.
  7. Returns `v_invite.client_id` (does not write to `audit_events`).
- **Permissions**: `EXECUTE` granted strictly to `authenticated` (`public`, `anon`, and `service_role` revoked in Migration `140`).

#### 5. `public.check_client_archive_permission() -> trigger`
- **Migration**: 110 (`20261101000110_client_support.sql`), privilege hardened in 140 (`20261101000140_security_fixes.sql`)
- **Language / Security**: `plpgsql`, `SECURITY DEFINER`, `SET search_path = ''`
- **Purpose**: Trigger function attached `BEFORE UPDATE ON public.clients` restricting soft-deletion (archiving, `deleted_at = clock_timestamp()`) and restoration (`deleted_at = NULL`) strictly to firm administrators and platform administrators.
- **Signature & Parameters**: None (Trigger function executing on row mutation).
- **Return Type**: `trigger`.
- **Behavior & Rules**:
  1. Checks if `old.deleted_at IS DISTINCT FROM new.deleted_at`.
  2. Verifies whether caller is an admin: `public.is_firm_admin(new.firm_id) OR public.is_platform_admin()`.
  3. If unauthorized (e.g. firm staff accountant or client owner), raises exception `'Only firm admins can archive or restore clients'`.
  4. Returns `new` on authorization success.
- **Attached Trigger**: `trg_check_client_archive_permission BEFORE UPDATE ON public.clients FOR EACH ROW EXECUTE FUNCTION public.check_client_archive_permission();`
- **Permissions**: Direct `EXECUTE` revoked from `public` and `anon` in Migration `140`.

#### 6. `public.check_upload_quota(client_id_param uuid, n integer default 1) -> boolean`
- **Migration**: 120 (`20261101000120_uploads.sql`), hardened in 140 (`20261101000140_security_fixes.sql`)
- **Language / Security**: `plpgsql`, `SECURITY DEFINER`, `SET search_path = ''`
- **Purpose**: Enforces authenticated, tenant-authorized rate limiting on direct-to-storage document uploads, capping uploads at 100 documents per active client per rolling 1-hour window.
- **Signature & Parameters**:
  - `client_id_param uuid`: Client business entity receiving uploaded files.
  - `n integer DEFAULT 1`: Number of new documents in the requested upload batch.
- **Return Type**: `boolean` (`true` if within quota; `false` if invalid batch size, inactive client/firm, or quota exceeded).
- **Behavior & Rules**:
  1. Verifies caller authorization: requires `auth.uid() IS NOT NULL AND (public.has_client_access(client_id_param) OR public.is_platform_admin())`, else raises exception `'Access denied'` with `SQLSTATE '42501'`.
  2. Rejects non-positive or null batch sizes (`coalesce(n, 0) <= 0`), returning `false`.
  3. Verifies target client and owning firm exist and are active (`c.deleted_at IS NULL AND f.deleted_at IS NULL`), returning `false` otherwise.
  4. Counts active documents created within the rolling window:
     ```sql
     SELECT count(*) INTO current_count
     FROM public.documents
     WHERE client_id = client_id_param
       AND created_at >= clock_timestamp() - interval '1 hour'
       AND deleted_at IS NULL;
     ```
  5. If `(current_count + n::bigint) > 100`, returns `false`; otherwise returns `true`.
- **Permissions**: `EXECUTE` granted strictly to `authenticated` (`public`, `anon`, and `service_role` revoked in Migration `140`).

#### 7. `public.cleanup_stale_uploads(client_id_param uuid) -> integer`
- **Migration**: 120 (`20261101000120_uploads.sql`), hardened in 140 (`20261101000140_security_fixes.sql`)
- **Language / Security**: `plpgsql`, `SECURITY DEFINER`, `SET search_path = ''`
- **Purpose**: Scavenges unconfirmed abandoned uploads, soft-deleting documents that remained in `'uploaded'` status for more than 1 hour without being confirmed.
- **Signature & Parameters**:
  - `client_id_param uuid`: Target client UUID (or `NULL` exclusively when called by `service_role` or a platform admin to sweep across clients).
- **Return Type**: `integer` (Number of stale document records soft-deleted).
- **Behavior & Rules**:
  1. Enforces strict caller authorization: requires `auth.role() = 'service_role'` OR `(auth.uid() IS NOT NULL AND ((client_id_param IS NOT NULL AND public.has_client_access(client_id_param)) OR public.is_platform_admin()))`; otherwise raises `'Access denied'` (`SQLSTATE '42501'`). Tenant users cannot pass `NULL` to sweep across firms.
  2. Executes soft delete on qualifying stale uploads:
     ```sql
     UPDATE public.documents
     SET deleted_at = clock_timestamp(),
         updated_at = clock_timestamp()
     WHERE (client_id_param IS NULL OR client_id = client_id_param)
       AND status = 'uploaded'
       AND created_at < clock_timestamp() - interval '1 hour'
       AND deleted_at IS NULL;
     ```
  3. Returns the count of soft-deleted records.
- **Permissions**: `EXECUTE` granted strictly to `authenticated, service_role` (`anon` and `public` revoked in Migration `140`).

#### 8. `public.confirm_document_upload(document_id_param uuid) -> jsonb`
- **Migration**: 120 (`20261101000120_uploads.sql`), privilege hardened in 140 (`20261101000140_security_fixes.sql`)
- **Language / Security**: `plpgsql`, `SECURITY DEFINER`, `SET search_path = ''`
- **Purpose**: Confirms completion of a direct-to-storage upload, verifies that the file exists in Supabase Storage, and advances document status from `'uploaded'` to `'queued'`.
- **Signature & Parameters**:
  - `document_id_param uuid`: Primary key of the document record.
- **Return Type**: `jsonb` (`{"ok": true, "id": uuid, "status": "queued"}`).
- **Behavior & Rules**:
  1. Verifies authentication: raises `'Not authenticated'` if `auth.uid() IS NULL`.
  2. Locks document row `FOR UPDATE` from `public.documents WHERE id = document_id_param AND deleted_at IS NULL`. Raises `'Document not found'` if absent.
  3. Enforces client-level authorization: caller must satisfy `is_firm_member(firm_id)`, `is_client_owner(client_id)`, or `is_platform_admin()`.
  4. Enforces uploader authorization: caller must be `uploaded_by = auth.uid()`, a firm member, or platform admin.
  5. Idempotent check: if status is already `'queued'`, immediately returns success.
  6. Enforces prerequisite status: if status is not `'uploaded'`, raises exception `'Document status is not uploaded'`.
  7. Storage verification: verifies file exists in bucket `'documents'` at `storage.objects.name = d.storage_path`. Raises `'Storage object does not exist'` if missing.
  8. Transitions status to `'queued'` and sets `updated_at = clock_timestamp()`.
  9. Returns `jsonb_build_object('ok', true, 'id', d.id, 'status', 'queued')`.
- **Permissions**: `EXECUTE` granted strictly to `authenticated` (`public`, `anon`, and `service_role` revoked in Migration `140`).

#### 9. `public.fail_document_upload(document_id_param uuid, reason text default '') -> jsonb`
- **Migration**: 120 (`20261101000120_uploads.sql`), privilege hardened in 140 (`20261101000140_security_fixes.sql`)
- **Language / Security**: `plpgsql`, `SECURITY DEFINER`, `SET search_path = ''`
- **Purpose**: Marks a document record as `'failed'` if file transfer, size verification, checksum verification, or magic-byte validation fails.
- **Signature & Parameters**:
  - `document_id_param uuid`: Primary key of the document record.
  - `reason text DEFAULT ''`: Optional error diagnostic or failure reason.
- **Return Type**: `jsonb` (`{"ok": true, "id": uuid, "status": "failed", "reason": text}`).
- **Behavior & Rules**:
  1. Verifies authentication: raises `'Not authenticated'` if `auth.uid() IS NULL`.
  2. Locks document row `FOR UPDATE`. Raises `'Document not found'` if absent.
  3. Verifies access permissions (`is_firm_member`, `is_client_owner`, or `is_platform_admin`).
  4. Verifies uploader identity (`uploaded_by = auth.uid()`, firm member, or platform admin).
  5. Updates document status to `'failed'` and sets `updated_at = clock_timestamp()`.
  6. Returns `jsonb_build_object('ok', true, 'id', d.id, 'status', 'failed', 'reason', coalesce(reason, ''))`.
- **Permissions**: `EXECUTE` granted strictly to `authenticated` (`public`, `anon`, and `service_role` revoked in Migration `140`).

---

## 4. Indexing Strategy & Performance Optimizations

To support real-time sub-second query performance across large document and invoice sets, the schema applies a three-tiered indexing strategy matching the exact B-tree and partial unique indexes created across migrations `010`–`120`:

### 4.1 Tenancy & RLS Primary Indexes
Every tenant-scoped table maintains dedicated B-tree indexes on `firm_id` and `client_id` (alongside member and user foreign keys) so PostgreSQL isolates tenant partitions cleanly during RLS evaluation:

```sql
create index idx_firms_created_by on public.firms (created_by);
create index idx_firm_members_firm_id on public.firm_members (firm_id);
create index idx_firm_members_user_id on public.firm_members (user_id);

create index idx_clients_firm_id on public.clients (firm_id);
create index idx_client_access_firm_id on public.client_access (firm_id);
create index idx_client_access_client_id on public.client_access (client_id);
create index idx_client_access_user_id on public.client_access (user_id);

create index idx_documents_firm_id on public.documents (firm_id);
create index idx_documents_client_id on public.documents (client_id);

create index suppliers_firm_id_idx on public.suppliers (firm_id);
create index suppliers_client_id_idx on public.suppliers (client_id);

create index invoices_firm_id_idx on public.invoices (firm_id);
create index invoices_client_id_idx on public.invoices (client_id);

create index idx_gstr2b_imports_firm_id on public.gstr2b_imports (firm_id);
create index idx_gstr2b_imports_client_id on public.gstr2b_imports (client_id);

create index idx_reconciliation_runs_firm_id on public.reconciliation_runs (firm_id);
create index idx_reconciliation_runs_client_id on public.reconciliation_runs (client_id);

create index idx_sales_entries_firm_id on public.sales_entries (firm_id);
create index idx_sales_entries_client_id on public.sales_entries (client_id);

create index idx_sales_invoices_firm_id on public.sales_invoices (firm_id);
create index idx_sales_invoices_client_id on public.sales_invoices (client_id);

create index idx_return_periods_firm_id on public.return_periods (firm_id);
create index idx_return_periods_client_id on public.return_periods (client_id);

create index idx_alerts_firm_id on public.alerts (firm_id);
create index idx_alerts_client_id on public.alerts (client_id);

create index idx_client_invites_firm_id on public.client_invites (firm_id);
create index idx_client_invites_client_id on public.client_invites (client_id);
create index idx_client_invites_expires_at on public.client_invites (expires_at);
create index idx_client_invites_accepted_at on public.client_invites (accepted_at);

create index idx_audit_events_firm_id on public.audit_events (firm_id);
create index idx_audit_events_client_id on public.audit_events (client_id);
```

### 4.2 Composite & Domain Query Indexes
Common analytical, workbench, and queue queries use composite, prefix, and partial indexes defined in the migrations:

```sql
-- Client purchase invoices indexed by client and filing period
create index invoices_client_period_idx
  on public.invoices (client_id, period_fp);

-- GSTR-2B imports indexed by client and filing period
create index idx_gstr2b_imports_client_period
  on public.gstr2b_imports (client_id, return_period_fp);

-- Reconciliation runs and results lookup by period, run, and status
create index idx_reconciliation_runs_client_period
  on public.reconciliation_runs (client_id, period_fp);

create index idx_reconciliation_results_run_status
  on public.reconciliation_results (run_id, status);

-- Fast lookup of GSTR-2B entries during reconciliation passes
create index idx_gstr2b_records_import_id
  on public.gstr2b_records (import_id);

create index idx_gstr2b_records_match
  on public.gstr2b_records (supplier_gstin, doc_no_norm);

-- Outward sales register ordering and B2B invoice filtering
create index idx_sales_entries_entry_date
  on public.sales_entries (entry_date);

create index idx_sales_invoices_invoice_date
  on public.sales_invoices (invoice_date);

-- Active alerts for firm/client dashboards and due-date monitoring
create index idx_alerts_firm_status
  on public.alerts (firm_id, status)
  where deleted_at is null;

create index idx_alerts_client_status
  on public.alerts (client_id, status)
  where deleted_at is null;

create index idx_alerts_active_due
  on public.alerts (due_date)
  where status = 'open' and deleted_at is null;

-- Fast search and prefix lookups on client roster (Migration 110)
create index idx_clients_firm_legal_name
  on public.clients (firm_id, lower(legal_name));

create index idx_clients_firm_trade_name
  on public.clients (firm_id, lower(trade_name));

create index idx_clients_firm_gstin
  on public.clients (firm_id, gstin);

-- Document status tracking and hourly quota queries (Migration 120)
create index idx_documents_client_status_created
  on public.documents (client_id, status, created_at);
```

### 4.3 Unique Deduplication & Constraint-Backed Indexes
Enforces entity uniqueness without blocking soft-deleted archival history:

```sql
-- Active client GSTIN uniqueness per firm (re-enforced idempotently in Migration 110)
create unique index uq_clients_firm_gstin_active
  on public.clients (firm_id, gstin)
  where deleted_at is null;

-- Composite client identity supporting tenant foreign keys (`fk_*_client_firm`)
-- Table constraint on public.clients:
--   constraint uq_clients_id_firm_id unique (id, firm_id)

-- Unique active document hash per client (excluding soft deleted)
create unique index uq_documents_client_sha256_active
  on public.documents (client_id, sha256)
  where deleted_at is null;

-- Unique supplier GSTIN per client
create unique index suppliers_client_id_gstin_idx
  on public.suppliers (client_id, gstin);

-- Unique active return period per client, return type, and period
create unique index return_periods_client_return_type_fp_idx
  on public.return_periods (client_id, return_type, fp)
  where deleted_at is null;

-- Single draft version per return period (`return_drafts_period_version_key`)
-- Table constraint on public.return_drafts:
--   constraint return_drafts_period_version_key unique (return_period_id, version)

-- Additional table-level UNIQUE constraints:
--   public.firm_members:   unique (firm_id, user_id)
--   public.client_access:  unique (client_id, user_id)
--   public.invoice_lines:  unique (invoice_id, line_no)
--   public.rule_params:    unique (key, effective_from)
--   public.client_invites: token_hash unique (+ idx_client_invites_token_hash)
```

> [!NOTE]
> **Known Schema Uniqueness Gaps (`GAP-08`)**: `public.invoices`, `public.sales_invoices`, `public.gstr2b_imports`, and `public.gstr2b_records` currently enforce non-unique lookup indexes only (`invoices_client_period_idx`, `idx_sales_invoices_invoice_no`, `idx_gstr2b_imports_client_period`, `idx_gstr2b_records_match`). Application-layer deduplication or future composite unique partial indexes are tracked in [qa/audit-risks.md](qa/audit-risks.md) (`GAP-08`).

---

## 5. Statutory Compliance & Legal Governance

### 5.1 GSTIN Format & Verification

Every registered taxable person under GST is assigned a 15-character Goods and Services Tax Identification Number (GSTIN). The database enforces format validity at the schema level using POSIX regular expressions:

$$\underbrace{\mathtt{27}}_{\text{State Code}} \; \underbrace{\mathtt{ABCDE1234F}}_{\text{10-Digit Entity PAN}} \; \underbrace{\mathtt{1}}_{\text{Entity No.}} \; \underbrace{\mathtt{Z}}_{\text{Default}} \; \underbrace{\mathtt{5}}_{\text{Checksum}}$$

- **Positions 01–02**: 2-digit Indian State/UT code per Census 2011 (e.g. `27` for Maharashtra, `24` for Gujarat, `07` for Delhi).
- **Positions 03–12**: 10-character Permanent Account Number (PAN) issued by Income Tax Department (5 letters, 4 numerals, 1 letter).
- **Position 13**: Alphanumeric entity registration number (1–9, A–Z) representing the $n$-th registration under the same PAN within that State.
- **Position 14**: Default character `Z`.
- **Position 15**: Check digit calculated via a base-36 variant of the ISO/IEC 7064 Mod 37,36 or Luhn algorithm.

**Check Constraint Applied Across Tables**:
```sql
check (gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$')
```

### 5.2 CGST Act Section 35/36 & Rule 56 Immutability

Indian GST law enforces strict requirements regarding electronic accounting software:
- **Section 35(1) of CGST Act**: Requires every registered person to keep true and correct accounts of production, outward supply, inward supply, stock, input tax credit availed, and output tax payable.
- **Section 36 of CGST Act**: Mandates that every registered person retain books of accounts and records until the expiry of **72 months (6 years)** from the due date of furnishing the Annual Return (GSTR-9) for the relevant financial year.
- **Rule 56(1) & Rule 56(18) of CGST Rules**: Electronic records must be maintained in such manner that once entered, no entry can be deleted or overwritten without maintaining an explicit audit trail.

**Schema-Level Guarantees in `audit_events`**:
1. **Append-Only RLS & Spoof-Resistant Inserts**: Row-Level Security on `public.audit_events` defines no `UPDATE` or `DELETE` policies (implicit deny for all client roles). Per Migration `140`, `audit_events_insert` enforces `auth.role() = 'service_role'` OR `(auth.uid() IS NOT NULL AND actor_id = auth.uid() AND (is_firm_member(firm_id) OR is_platform_admin()))`, preventing authenticated callers from spoofing `actor_id` or injecting `actor_id IS NULL`.
2. **Trigger-Enforced Immutability & Automated Entity Logging (`090_audit_alerts.sql`)**:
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
   Automated entity audit triggers (`trg_audit_clients`, `trg_audit_invoices`, `trg_audit_return_drafts`, `trg_audit_reconciliation_results`) invoke `public.audit_entity_change()` (`SECURITY DEFINER`) to capture `before` and `after` JSONB snapshots alongside `actor_id` and `clock_timestamp()`. Migration `140` revokes direct `EXECUTE` on both trigger functions from `public` and `anon`.
3. **Traceability**: Captures the exact `before` and `after` JSON representations of every tracked record mutation alongside `actor_id` and timestamp, providing legal defensibility during GST department audits and summons under Section 70.

### 5.3 Rule 37 180-Day ITC Reversal Tracking

Under the second proviso to **Section 16(2) of the CGST Act** read with **Rule 37 of the CGST Rules**:
> If a recipient fails to pay the supplier the amount towards the value of supply along with the tax payable within **180 days** from the date of issue of the invoice, an amount equal to the Input Tax Credit availed must be paid by the recipient along with interest under Section 50.

**How the Data Model Solves This**:
1. `invoices.invoice_date` establishes the statutory 180-day countdown clock ($T_{due} = \text{invoice\_date} + 180\text{ days}$).
2. `invoice_payments` records all settlement transactions linked to the invoice.
3. A background compliance job executes the following query:
   $$\text{Unpaid Balance} = \text{invoices.total} - \sum(\text{invoice\_payments.amount})$$
4. If $\text{Unpaid Balance} > 0$ and current date is within 30 days of $T_{due}$ (day 150), the system automatically creates an `alerts` record with `kind = 'itc_at_risk'` and `severity = 'urgent'`.
5. If the 180-day threshold is breached without full payment, the invoice's `itc_state` is updated to `'ineligible'`, and an auto-reversal line is queued for Table 4(B)(2) of the next GSTR-3B draft.

### 5.4 Section 17(5) Blocked ITC Accounting

**Section 17(5) of the CGST Act** specifies supplies for which Input Tax Credit is legally barred, even if used in the course or furtherance of business:
- Motor vehicles and conveyances (with narrow exceptions).
- Food, beverages, outdoor catering, health services, and club memberships.
- Works contract services for construction of immovable property.
- Goods lost, stolen, destroyed, written off, or given as gifts/free samples.

**Data Model Representation**:
- Invoices or individual line items categorized under Section 17(5) have `itc_state` set to `'blocked'`.
- Blocked credits are segregated during reconciliation and routed to **Table 4(D)(1) (Ineligible ITC under Section 17(5))** in `return_drafts`, preventing illegal credit availing that could attract Interest under Section 50 and penalties under Section 122.

### 5.5 Multi-Pass Invoice Matching & Tolerance Engine

The reconciliation between Books of Accounts (`invoices`) and portal-drafted statements (`gstr2b_records`) is executed via a deterministic 4-pass pipeline (`src/lib/recon/matcher.ts`) recorded in `reconciliation_results`:

| Pass | Mechanism | Criteria | Tolerances Allowed |
|---|---|---|---|
| **Pass 1** | **Exact Match** | `supplier_gstin` + `doc_no_norm` + same FY + non-adjacent period + `taxable_value` & `tax` diff `< ₹0.01` | Exact (`< ₹0.01`) |
| **Pass 2** | **Value Tolerance Match** | `supplier_gstin` + `doc_no_norm` + same FY + non-adjacent period | Taxable/tax within rule tolerance (default `₹1.00`) -> `matched`; else `mismatch` with head-wise diffs |
| **Pass 3** | **Period Shift Detection** | `supplier_gstin` + `doc_no_norm` + same FY across adjacent tax periods | Catches vendor late filing / adjacent-period GSTR-2B reporting |
| **Pass 4** | **Fuzzy Match** | `supplier_gstin` + amounts within rule tolerance + `invoice_date` (`±7 days`) + Levenshtein distance `<= 2` | Typo / OCR character-swap recovery (`fuzzy_match`) |

**Invoice Management System (IMS) Integration**:
- Introduced by GSTN to allow recipients to formally `accept`, `reject`, or keep `pending` invoices reported by vendors before filing GSTR-3B.
- The `gstr2b_records.ims_action` column tracks taxpayer responses directly within the reconciliation workbench, ensuring full synchronization with GST portal actions.

---

*End of Data Model Specification.*
