# Lane D Audit Report: Database, Migrations, RLS & Supabase Configuration

**Project:** GST Saathi (`mysterious-bose`)  
**Repository Root:** `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main`  
**Audit Date:** 2026-11-11  
**Audit Scope:** Read-Only Database & Migrations Audit (Lane D)  
**Target Deliverable:** [audit-db.md](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/qa/audit-db.md)

---

## 1. Executive Summary & Verification Status

### 1.1 Environment & Database Runtime Checks

Live database execution requires Docker Desktop (or Podman) and a running Supabase local stack. Verification commands run against the host environment returned the following results:

| Check / Command | Status | Observed Output / Finding |
|---|---|---|
| `docker --version` / `docker info` | **NOT INSTALLED / DOWN** | `CommandNotFoundException`: `docker` is not recognized on `PATH`; `C:\Program Files\Docker\Docker\resources\bin\docker.exe` and `%LOCALAPPDATA%\Programs\Docker` do not exist; no Docker processes running. |
| `Get-Command podman` | **NOT INSTALLED** | Returns nothing (`podman` not found). |
| `where.exe supabase` / `node_modules/.bin` | **NOT INSTALLED LOCALLY** | Neither globally installed (`npm list -g --depth=0`), nor in project dependencies ([package.json](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/package.json)), nor installed via Scoop/Chocolatey. |
| `npx --no-install supabase --version` | **CACHED CLI (`3.1.0`)** | Cached in npm `_npx` store (`3.1.0`). |
| `npx --no-install supabase status` | **FAILED (NO DOCKER)** | Emits deprecation warnings for `auth.email.enable_signup` and `auth.sms.enable_signup`, then exits with JSON error `StatusDbInspectError`: `"failed to inspect container health: docker: command not found (podman also not found) — install Docker Desktop or Podman and ensure it is on PATH"`. |
| `npm run db:reset` (`supabase db reset`) | **NOT RUN** | Blocked: Docker / Podman is not installed or running, so local Postgres/Supabase containers cannot start or reset. |
| `npm run db:test` (`supabase test db`) | **NOT RUN** | Blocked: Docker / Podman is not installed or running, so pgTAP test suites cannot execute against a live Postgres instance. |
| `node scripts/check-schema-sync.mjs` | **PASSED (`25/25`)** | Verified cleanly without DB runtime: all 25 SQL tables in `supabase/migrations/` map to corresponding domain schemas in `src/lib/domain/`. |

> **Verification Integrity:** Because Docker is not installed/running on this host, **no runtime database migration reset or pgTAP test execution was performed**. All findings below beyond [check-schema-sync.mjs](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/scripts/check-schema-sync.mjs) come from direct static inspection of the repository files.

### 1.2 Static Schema & Policy Totals

| Metric | Verified Count | Source Breakdown |
|---|---|---|
| Migration Files | **13** | Sequential timestamps `20261101000000_base.sql` through `20261101000120_uploads.sql` |
| Extensions | **1** | `pgcrypto` (enabled in `20261101000000_base.sql`) |
| Custom PostgreSQL ENUMs | **24** | All declared in `20261101000000_base.sql` |
| `public` Schema Tables | **25** | Tenancy (5), Documents (1), Purchases (4), Extraction (1), GSTR-2B (2), Reconciliation (2), Sales & Returns (4), Global Rules (3), Audit & Alerts (2), Invites (1) |
| Tables with RLS Enabled | **25 / 25 (100%)** | Every `public` table executes `enable row level security` |
| Active Table RLS Policies | **93** | 95 `create policy` statements across `public.*` tables minus 2 `drop policy` replacements in `110_client_support.sql` |
| Active Storage RLS Policies | **4** | Applied to `storage.objects` for the private `documents` bucket (`20261101000020_documents.sql`) |
| Functions (`public.*`) | **17** | 16 `SECURITY DEFINER` + 1 `SECURITY INVOKER` (`set_updated_at`); all 17 enforce `set search_path = ''` |
| Triggers | **28** | 22 `set_updated_at` triggers + 4 audit trail triggers + 1 audit immutability trigger + 1 archive-permission trigger |
| Explicit Indexes | **101 distinct** | 102 `create [unique] index` statements (`uq_clients_firm_gstin_active` created in `010` and `if not exists` in `110`), plus 25 PKs and 7 `unique` constraints |
| pgTAP Test Suites / Assertions | **6 files / 301 planned** | 301 assertions across 6 `.test.sql` files (`30 + 54 + 38 + 73 + 60 + 46`); `rls_uploads.test.sql` omits `reset role;` and `finish()` |
| Generated TypeScript Types | **25 / 25 tables** | [database.types.ts](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/database.types.ts) matches all 25 tables, 24 enums, and 13 non-trigger functions |

---

## 2. Chronological Migration History (`supabase/migrations/`)

| # | Migration File | Lines | Purpose & Objects Created / Modified |
|---|---|---|---|
| 1 | [20261101000000_base.sql](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000000_base.sql) | 164 | Enables `pgcrypto`; defines 24 domain ENUMs; creates `set_updated_at()` trigger helper (`SECURITY INVOKER`) and 5 `SECURITY DEFINER` RLS helper functions (`is_firm_member`, `is_firm_admin`, `has_client_access`, `is_client_owner`, `is_platform_admin`). |
| 2 | [20261101000010_tenancy.sql](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000010_tenancy.sql) | 299 | Creates 5 tenancy tables (`firms`, `firm_members`, `clients`, `client_access`, `platform_admins`), composite FK `(client_id, firm_id)` -> `clients(id, firm_id)`, partial unique index `uq_clients_firm_gstin_active`, 7 lookup indexes, 4 `updated_at` triggers, RLS enabled on all 5 tables, and 17 `to authenticated` policies. |
| 3 | [20261101000020_documents.sql](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000020_documents.sql) | 188 | Creates `documents` (with `fk_documents_client_firm`), active SHA-256 unique index per client, 6 indexes, `updated_at` trigger, RLS enabled (4 policies), private `documents` entry in `storage.buckets`, and 4 `storage.objects` policies enforcing `{firm_id}/{client_id}/...` isolation. |
| 4 | [20261101000030_purchases.sql](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000030_purchases.sql) | 361 | Creates 4 purchase-side tables (`suppliers`, `invoices`, `invoice_lines`, `invoice_payments`), composite `fk_*_client_firm` constraints on `suppliers` and `invoices`, 12 indexes (including active supplier GSTIN partial unique index), 4 `updated_at` triggers, RLS enabled on all 4, and 16 policies. |
| 5 | [20261101000040_extraction.sql](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000040_extraction.sql) | 131 | Creates `extraction_fields` for AI-extracted bounding boxes, confidences, and human corrections; adds 4 indexes, `updated_at` trigger, RLS enabled, and 4 firm-scoped policies (via `documents`). |
| 6 | [20261101000050_gstr2b.sql](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000050_gstr2b.sql) | 188 | Creates `gstr2b_imports` (`fk_gstr2b_imports_client_firm`) and `gstr2b_records` (including `ims_action_at`, `ims_action_by`); adds 11 indexes, 2 `updated_at` triggers, RLS enabled on both, and 8 firm-scoped policies. |
| 7 | [20261101000060_reconciliation.sql](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000060_reconciliation.sql) | 215 | Creates `reconciliation_runs` (`fk_recon_runs_client_firm`) and `reconciliation_results`; adds 13 indexes, 2 `updated_at` triggers, RLS enabled on both, and 8 policies (firm write/delete, client-owner read-only `SELECT`). |
| 8 | [20261101000070_sales_returns.sql](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000070_sales_returns.sql) | 351 | Creates `sales_entries`, `sales_invoices`, `return_periods`, and `return_drafts`; includes composite `fk_*_client_firm` constraints on top 3 tables, 17 indexes (including partial unique index on active `return_periods`), 4 `updated_at` triggers, RLS enabled on all 4, and 16 policies. |
| 9 | [20261101000080_rules.sql](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000080_rules.sql) | 134 | Creates global GST statutory tables `rule_snapshots`, `gst_rate_rules`, and `rule_params`; adds 8 indexes, 2 `updated_at` triggers (`gst_rate_rules`, `rule_params`), RLS enabled on all 3, and 10 policies (`authenticated` read-only; `is_platform_admin()` writes; `rule_snapshots` append-only). |
| 10 | [20261101000090_audit_alerts.sql](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000090_audit_alerts.sql) | 373 | Creates `audit_events` and `alerts`; creates `prevent_audit_modification()` trigger enforcing immutability (`before update or delete on audit_events`), `audit_entity_change()` trigger attached to `clients`, `invoices`, `return_drafts`, and `reconciliation_results`, 12 indexes, `set_alerts_updated_at`, RLS enabled on both, and 6 policies. |
| 11 | [20261101000100_invites.sql](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000100_invites.sql) | 237 | Creates `client_invites` (`fk_client_invites_client_firm`, unique `token_hash`), 5 indexes, `updated_at` trigger, RLS enabled, 4 admin-only policies (`to authenticated`), and 4 `SECURITY DEFINER` RPCs (`create_firm_with_admin`, `create_client_invite`, `peek_client_invite`, `accept_client_invite`) granted to `authenticated, anon`. |
| 12 | [20261101000110_client_support.sql](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000110_client_support.sql) | 91 | Ensures `uq_clients_firm_gstin_active` (`if not exists`), adds 3 client search indexes (`legal_name`, `trade_name`, `gstin`), adds `check_client_archive_permission()` `before update` trigger on `clients`, and drops/recreates `client_invites_delete` and `client_invites_update` adding `and accepted_at is null`. |
| 13 | [20261101000120_uploads.sql](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000120_uploads.sql) | 238 | Adds `idx_documents_client_status_created` and 4 `SECURITY DEFINER` upload functions/RPCs (`check_upload_quota`, `cleanup_stale_uploads`, `confirm_document_upload`, `fail_document_upload`), all granted execute to `authenticated, anon`. |

---

## 3. Complete Inventory of All 25 Tables

Every table created in migrations lives in the `public` schema and has **`ENABLE ROW LEVEL SECURITY`** active.

### 3.1 Summary Table (25 Tables)

| # | Table | Migration | RLS Enabled | Active Policies | Triggers | Explicit Indexes | PK / Unique Constraints |
|---|---|---|---|---|---|---|---|
| 1 | `public.firms` | `010_tenancy` | Yes | 4 | 1 (`set_updated_at`) | 1 (`idx_firms_created_by`) | PK(`id`) |
| 2 | `public.firm_members` | `010_tenancy` | Yes | 4 | 1 (`set_updated_at`) | 2 (`firm_id`, `user_id`) | PK(`id`), UQ(`firm_id, user_id`) |
| 3 | `public.clients` | `010_tenancy` | Yes | 4 | 3 (`set_updated_at`, `trg_audit_clients`, `trg_check_client_archive_permission`) | 5 (`firm_id`, `uq_clients_firm_gstin_active`, +3 search idx in `110`) | PK(`id`), UQ `uq_clients_id_firm_id`(`id, firm_id`) |
| 4 | `public.client_access` | `010_tenancy` | Yes | 4 | 1 (`set_updated_at`) | 3 (`firm_id`, `client_id`, `user_id`) | PK(`id`), UQ(`client_id, user_id`) |
| 5 | `public.platform_admins` | `010_tenancy` | Yes | 1 | 0 | 0 (PK only) | PK(`user_id`) |
| 6 | `public.documents` | `020_documents` | Yes | 4 | 1 (`set_updated_at`) | 8 (7 in `020` incl `uq_documents_client_sha256_active` + 1 in `120`) | PK(`id`) |
| 7 | `public.suppliers` | `030_purchases` | Yes | 4 | 1 (`set_updated_at`) | 3 (incl `suppliers_client_id_gstin_idx`) | PK(`id`) |
| 8 | `public.invoices` | `030_purchases` | Yes | 4 | 2 (`set_updated_at`, `trg_audit_invoices`) | 7 | PK(`id`) |
| 9 | `public.invoice_lines` | `030_purchases` | Yes | 4 | 1 (`set_updated_at`) | 1 (`invoice_id`) | PK(`id`), UQ(`invoice_id, line_no`) |
| 10 | `public.invoice_payments` | `030_purchases` | Yes | 4 | 1 (`set_updated_at`) | 1 (`invoice_id`) | PK(`id`) |
| 11 | `public.extraction_fields` | `040_extraction` | Yes | 4 | 1 (`set_updated_at`) | 4 | PK(`id`) |
| 12 | `public.gstr2b_imports` | `050_gstr2b` | Yes | 4 | 1 (`set_updated_at`) | 6 | PK(`id`) |
| 13 | `public.gstr2b_records` | `050_gstr2b` | Yes | 4 | 1 (`set_updated_at`) | 5 | PK(`id`) |
| 14 | `public.reconciliation_runs` | `060_reconciliation` | Yes | 4 | 1 (`set_updated_at`) | 6 | PK(`id`) |
| 15 | `public.reconciliation_results` | `060_reconciliation` | Yes | 4 | 2 (`set_updated_at`, `trg_audit_reconciliation_results`) | 7 | PK(`id`) |
| 16 | `public.sales_entries` | `070_sales_returns` | Yes | 4 | 1 (`set_updated_at`) | 4 | PK(`id`) |
| 17 | `public.sales_invoices` | `070_sales_returns` | Yes | 4 | 1 (`set_updated_at`) | 5 | PK(`id`) |
| 18 | `public.return_periods` | `070_sales_returns` | Yes | 4 | 1 (`set_updated_at`) | 5 (incl `return_periods_client_return_type_fp_idx`) | PK(`id`) |
| 19 | `public.return_drafts` | `070_sales_returns` | Yes | 4 | 2 (`set_updated_at`, `trg_audit_return_drafts`) | 3 | PK(`id`), UQ(`return_period_id, version`) |
| 20 | `public.rule_snapshots` | `080_rules` | Yes | 2 | 0 | 2 | PK(`id`) |
| 21 | `public.gst_rate_rules` | `080_rules` | Yes | 4 | 1 (`set_updated_at`) | 3 | PK(`id`) |
| 22 | `public.rule_params` | `080_rules` | Yes | 4 | 1 (`set_updated_at`) | 3 | PK(`id`), UQ(`key, effective_from`) |
| 23 | `public.audit_events` | `090_audit_alerts` | Yes | 2 | 1 (`trg_audit_no_update_delete`) | 5 | PK(`id`) |
| 24 | `public.alerts` | `090_audit_alerts` | Yes | 4 | 1 (`set_updated_at`) | 7 | PK(`id`) |
| 25 | `public.client_invites` | `100_invites` | Yes | 4 | 1 (`set_updated_at`) | 5 | PK(`id`), UQ(`token_hash`) |
| **Total** | **25 tables** | **13 files** | **25 / 25** | **93 table + 4 storage** | **28** | **101 distinct named** | **25 PKs + 7 UQs** |

### 3.2 Key Columns, Constraints & Foreign Keys by Table

1. **`public.firms`** (`20261101000010_tenancy.sql`): `id uuid PK`, `name text not null`, `created_by uuid -> auth.users(id) on delete set null`, `created_at`, `updated_at`, `deleted_at`. Index: `idx_firms_created_by`.
2. **`public.firm_members`** (`20261101000010_tenancy.sql`): `id uuid PK`, `firm_id uuid -> firms(id) cascade`, `user_id uuid -> auth.users(id) cascade`, `role firm_role default 'staff'`, `created_at`, `updated_at`, `deleted_at`. Constraint: `unique (firm_id, user_id)`. Indexes: `idx_firm_members_firm_id`, `idx_firm_members_user_id`.
3. **`public.clients`** (`20261101000010_tenancy.sql`, `20261101000110_client_support.sql`): `id uuid PK`, `firm_id uuid -> firms(id) cascade`, `legal_name text not null`, `trade_name text`, `gstin text not null check (length(gstin) = 15 and gstin = upper(gstin))`, `state_code text not null check (length(state_code) = 2 and state_code ~ '^[0-9]{2}$')`, `scheme scheme default 'regular'`, `aato_band aato_band default 'below_40l'`, `fy_start_month smallint default 4 check (fy_start_month between 1 and 12)`, `language lang default 'en'`, `sells_exempt boolean default false`, `sells_taxable boolean default true`, `created_at`, `updated_at`, `deleted_at`. Constraint: `uq_clients_id_firm_id unique (id, firm_id)`. Indexes: `uq_clients_firm_gstin_active` (partial unique `where deleted_at is null`), `idx_clients_firm_id`, `idx_clients_firm_legal_name (firm_id, lower(legal_name))`, `idx_clients_firm_trade_name (firm_id, lower(trade_name))`, `idx_clients_firm_gstin (firm_id, gstin)`.
4. **`public.client_access`** (`20261101000010_tenancy.sql`): `id uuid PK`, `firm_id uuid -> firms(id) cascade`, `client_id uuid -> clients(id) cascade`, `user_id uuid -> auth.users(id) cascade`, `role client_role default 'staff'`, `created_at`, `updated_at`, `deleted_at`. Constraints: `unique (client_id, user_id)`, `fk_client_access_client_firm (client_id, firm_id) -> clients(id, firm_id) cascade`. Indexes: `idx_client_access_firm_id`, `idx_client_access_client_id`, `idx_client_access_user_id`.
5. **`public.platform_admins`** (`20261101000010_tenancy.sql`): `user_id uuid PK -> auth.users(id) cascade`, `created_at timestamptz not null default clock_timestamp()`.
6. **`public.documents`** (`20261101000020_documents.sql`, `20261101000120_uploads.sql`): `id uuid PK`, `firm_id -> firms(id) cascade`, `client_id -> clients(id) cascade`, `kind doc_kind`, `storage_path text not null`, `original_name text not null`, `mime_type text not null`, `size_bytes bigint check (size_bytes > 0)`, `sha256 text check (length(sha256) = 64)`, `status doc_status default 'uploaded'`, `uploaded_by uuid -> auth.users(id) set null`, `period_fp text check (period_fp is null or (length(period_fp) = 6 and period_fp ~ '^(0[1-9]|1[0-2])[0-9]{4}$'))`, `created_at`, `updated_at`, `deleted_at`. Constraint: `fk_documents_client_firm (client_id, firm_id) -> clients(id, firm_id) cascade`. Indexes: `uq_documents_client_sha256_active` (`where deleted_at is null`), `idx_documents_firm_id`, `idx_documents_client_id`, `idx_documents_period_fp`, `idx_documents_status`, `idx_documents_kind`, `idx_documents_uploaded_by`, `idx_documents_client_status_created`.
7. **`public.suppliers`** (`20261101000030_purchases.sql`): `id uuid PK`, `firm_id -> firms(id) cascade`, `client_id -> clients(id) cascade`, `gstin text check (length(gstin) = 15 and gstin = upper(gstin))`, `name text not null`, `filing_status filing_status default 'unknown'`, `last_checked_at timestamptz`, `notes text`, `created_at`, `updated_at`, `deleted_at`. Constraint: `fk_suppliers_client_firm`. Indexes: `suppliers_client_id_gstin_idx` (partial unique `where deleted_at is null`), `suppliers_firm_id_idx`, `suppliers_client_id_idx`.
8. **`public.invoices`** (`20261101000030_purchases.sql`): `id uuid PK`, `firm_id -> firms(id) cascade`, `client_id -> clients(id) cascade`, `supplier_id -> suppliers(id) set null`, `document_id -> documents(id) set null`, `invoice_no text not null`, `invoice_no_norm text not null`, `invoice_date date not null`, `place_of_supply text check (length(place_of_supply) = 2)`, `taxable_value`, `cgst`, `sgst`, `igst`, `cess`, `round_off`, `total` (all `numeric(14,2) default 0`), `status inv_status default 'draft'`, `source inv_source default 'extracted'`, `itc_state itc_state default 'eligible'`, `period_fp text check (length(period_fp) = 6 and period_fp ~ '^(0[1-9]|1[0-2])[0-9]{4}$')`, `created_at`, `updated_at`, `deleted_at`. Constraint: `fk_invoices_client_firm`. Indexes: 7 (`firm_id`, `client_id`, `supplier_id`, `document_id`, `period_fp`, `invoice_no_norm`, `(client_id, period_fp)`).
9. **`public.invoice_lines`** (`20261101000030_purchases.sql`): `id uuid PK`, `invoice_id -> invoices(id) cascade`, `line_no smallint not null`, `description text not null`, `hsn text`, `qty numeric(12,3) default 1`, `unit text default 'NOS'`, `unit_price numeric(14,2) default 0`, `taxable_value numeric(14,2) default 0`, `tax_rate numeric(5,2) default 0`, `cgst`, `sgst`, `igst`, `cess` (`numeric(14,2) default 0`), `rate_rule_id uuid` (unconstrained forward ref to `gst_rate_rules`), `rate_status rate_status default 'unknown'`, `created_at`, `updated_at`, `deleted_at`. Constraint: `unique (invoice_id, line_no)`. Index: `invoice_lines_invoice_id_idx`.
10. **`public.invoice_payments`** (`20261101000030_purchases.sql`): `id uuid PK`, `invoice_id -> invoices(id) cascade`, `paid_on date not null`, `amount numeric(14,2) check (amount > 0)`, `mode pay_mode default 'bank'`, `reference_no text`, `created_at`, `updated_at`, `deleted_at`. Index: `invoice_payments_invoice_id_idx`.
11. **`public.extraction_fields`** (`20261101000040_extraction.sql`): `id uuid PK`, `document_id -> documents(id) cascade`, `invoice_id -> invoices(id) cascade` (nullable), `field_path text not null`, `ai_initial_value text`, `confidence numeric(4,3) check (confidence >= 0 and confidence <= 1.000)`, `bbox jsonb`, `final_value text`, `modified_by uuid -> auth.users(id) set null`, `modified_at timestamptz`, `model_version text`, `rule_snapshot_id uuid` (unconstrained forward ref to `rule_snapshots`), `created_at`, `updated_at`, `deleted_at`. Indexes: 4 (`document_id`, `invoice_id`, `field_path`, `modified_by`).
12. **`public.gstr2b_imports`** (`20261101000050_gstr2b.sql`): `id uuid PK`, `firm_id -> firms(id) cascade`, `client_id -> clients(id) cascade`, `document_id -> documents(id) set null`, `return_period_fp text check (length(return_period_fp) = 6 and return_period_fp ~ '^(0[1-9]|1[0-2])[0-9]{4}$')`, `generated_on timestamptz not null`, `is_recompute boolean default false`, `imported_by uuid -> auth.users(id) set null`, `record_count integer default 0 check (record_count >= 0)`, `created_at`, `updated_at`, `deleted_at`. Constraint: `fk_gstr2b_imports_client_firm`. Indexes: 6 (`firm_id`, `client_id`, `return_period_fp`, `(client_id, return_period_fp)`, `document_id`, `imported_by`).
13. **`public.gstr2b_records`** (`20261101000050_gstr2b.sql`): `id uuid PK`, `import_id -> gstr2b_imports(id) cascade`, `section gstr2b_section default 'b2b'`, `supplier_gstin text check (length(supplier_gstin) = 15 and supplier_gstin = upper(supplier_gstin))`, `supplier_name text`, `doc_no text not null`, `doc_no_norm text not null`, `doc_date date not null`, `doc_type text default 'INV'`, `taxable_value`, `cgst`, `sgst`, `igst`, `cess` (`numeric(14,2) default 0`), `itc_available boolean default true`, `itc_reason text`, `ims_action ims_action default 'none'`, `ims_action_at timestamptz`, `ims_action_by uuid -> auth.users(id) set null`, `created_at`, `updated_at`, `deleted_at`. Indexes: 5 (`import_id`, `section`, `supplier_gstin`, `doc_no_norm`, `(supplier_gstin, doc_no_norm)`).
14. **`public.reconciliation_runs`** (`20261101000060_reconciliation.sql`): `id uuid PK`, `firm_id -> firms(id) cascade`, `client_id -> clients(id) cascade`, `period_fp text check (length(period_fp) = 6 and period_fp ~ '^(0[1-9]|1[0-2])[0-9]{4}$')`, `import_id -> gstr2b_imports(id) set null`, `status text default 'started'`, `started_at timestamptz default clock_timestamp()`, `finished_at timestamptz`, `summary jsonb`, `rule_snapshot_id uuid` (unconstrained forward ref to `rule_snapshots`), `created_at`, `updated_at`, `deleted_at`. Constraint: `fk_recon_runs_client_firm`. Indexes: 6 (`firm_id`, `client_id`, `period_fp`, `(client_id, period_fp)`, `status`, `import_id`).
15. **`public.reconciliation_results`** (`20261101000060_reconciliation.sql`): `id uuid PK`, `run_id -> reconciliation_runs(id) cascade`, `invoice_id -> invoices(id) cascade`, `gstr2b_record_id -> gstr2b_records(id) cascade`, `status recon_status not null`, `match_pass smallint default 1`, `diff_taxable`, `diff_tax`, `itc_at_risk` (`numeric(14,2) default 0`), `user_decision user_decision default 'none'`, `decided_by uuid -> auth.users(id) set null`, `decided_at timestamptz`, `created_at`, `updated_at`, `deleted_at`. Indexes: 7 (`run_id`, `invoice_id`, `gstr2b_record_id`, `status`, `(run_id, status)`, `user_decision`, `decided_by`).
16. **`public.sales_entries`** (`20261101000070_sales_returns.sql`): `id uuid PK`, `firm_id -> firms(id) cascade`, `client_id -> clients(id) cascade`, `entry_date date not null`, `cash_total`, `upi_total`, `taxable_sales`, `exempt_sales` (`numeric(14,2) default 0`), `source sales_source default 'manual'`, `document_id -> documents(id) set null`, `created_at`, `updated_at`, `deleted_at`. Constraint: `fk_sales_entries_client_firm`. Indexes: 4 (`firm_id`, `client_id`, `entry_date`, `document_id`).
17. **`public.sales_invoices`** (`20261101000070_sales_returns.sql`): `id uuid PK`, `firm_id -> firms(id) cascade`, `client_id -> clients(id) cascade`, `invoice_no text not null`, `invoice_date date not null`, `buyer_gstin text check (buyer_gstin is null or (length(buyer_gstin) = 15 and buyer_gstin = upper(buyer_gstin)))`, `buyer_name text`, `place_of_supply text check (length(place_of_supply) = 2)`, `taxable_value`, `cgst`, `sgst`, `igst`, `cess`, `total` (`numeric(14,2) default 0`), `doc_type sales_doc_type default 'tax_invoice'`, `status inv_status default 'draft'`, `created_at`, `updated_at`, `deleted_at`. Constraint: `fk_sales_invoices_client_firm`. Indexes: 5 (`firm_id`, `client_id`, `invoice_no`, `invoice_date`, `buyer_gstin`).
18. **`public.return_periods`** (`20261101000070_sales_returns.sql`): `id uuid PK`, `firm_id -> firms(id) cascade`, `client_id -> clients(id) cascade`, `return_type return_type not null`, `fp text check (length(fp) = 6 and fp ~ '^(0[1-9]|1[0-2])[0-9]{4}$')`, `due_date date not null`, `status return_status default 'not_started'`, `filed_on timestamptz`, `ack_ref text`, `created_at`, `updated_at`, `deleted_at`. Constraint: `fk_return_periods_client_firm`. Indexes: 5 (partial unique `return_periods_client_return_type_fp_idx (client_id, return_type, fp) where deleted_at is null`, `firm_id`, `client_id`, `fp`, `status`).
19. **`public.return_drafts`** (`20261101000070_sales_returns.sql`): `id uuid PK`, `return_period_id -> return_periods(id) cascade`, `version integer default 1`, `payload jsonb default '{}'`, `rule_snapshot_id uuid` (unconstrained forward ref to `rule_snapshots`), `created_by -> auth.users(id) set null`, `approved_by -> auth.users(id) set null`, `created_at`, `updated_at`, `deleted_at`. Constraint: `return_drafts_period_version_key unique (return_period_id, version)`. Indexes: 3 (`return_period_id`, `created_by`, `approved_by`).
20. **`public.rule_snapshots`** (`20261101000080_rules.sql`): `id uuid PK`, `label text not null`, `checksum text not null`, `created_at timestamptz default clock_timestamp()`. Indexes: 2 (`checksum`, `created_at desc`). Global table (no `firm_id`, no `deleted_at`, no `updated_at`).
21. **`public.gst_rate_rules`** (`20261101000080_rules.sql`): `id uuid PK`, `hsn_prefix text not null`, `description_pattern text`, `rate numeric(5,2) check (rate >= 0 and rate <= 100)`, `effective_from date not null`, `effective_to date`, `source_ref text not null`, `verified_by_ca boolean default false`, `notes text`, `created_at`, `updated_at`, `deleted_at`. Constraint: `chk_gst_rate_rules_effective_range check (effective_to is null or effective_to >= effective_from)`. Indexes: 3 (`hsn_prefix`, `effective_from`, `effective_to`).
22. **`public.rule_params`** (`20261101000080_rules.sql`): `id uuid PK`, `key text not null`, `value jsonb not null`, `effective_from date not null`, `effective_to date`, `source_ref text not null`, `verified_by_ca boolean default false`, `created_at`, `updated_at`, `deleted_at`. Constraints: `unique (key, effective_from)`, `chk_rule_params_effective_range`. Indexes: 3 (`key`, `effective_from`, `effective_to`).
23. **`public.audit_events`** (`20261101000090_audit_alerts.sql`): `id uuid PK`, `firm_id -> firms(id) cascade`, `client_id -> clients(id) cascade` (nullable), `actor_id -> auth.users(id) set null`, `action text check (action in ('INSERT', 'UPDATE', 'DELETE'))`, `entity text not null`, `entity_id uuid not null`, `before jsonb`, `after jsonb`, `created_at timestamptz default clock_timestamp()`. Indexes: 5 (`(firm_id, created_at desc)`, partial `(client_id, created_at desc) where client_id is not null`, `(entity, entity_id)`, `actor_id`, `created_at desc`). Append-only (no `updated_at`, no `deleted_at`).
24. **`public.alerts`** (`20261101000090_audit_alerts.sql`): `id uuid PK`, `firm_id -> firms(id) cascade`, `client_id -> clients(id) cascade` (nullable), `kind alert_kind not null`, `severity severity default 'info'`, `title text not null`, `body text not null`, `due_date date`, `status alert_status default 'open'`, `created_at`, `updated_at`, `deleted_at`. Constraint: `fk_alerts_client_firm`. Indexes: 7 (`firm_id`, `client_id`, `status`, `due_date`, partial `(firm_id, status)`, partial `(client_id, status)`, partial `due_date where status = 'open' and deleted_at is null`).
25. **`public.client_invites`** (`20261101000100_invites.sql`): `id uuid PK`, `firm_id -> firms(id) cascade`, `client_id -> clients(id) cascade`, `token_hash text not null unique`, `expires_at timestamptz default (clock_timestamp() + interval '7 days')`, `accepted_by -> auth.users(id) set null`, `accepted_at timestamptz`, `created_by -> auth.users(id) set null`, `created_at`, `updated_at`, `deleted_at`. Constraint: `fk_client_invites_client_firm`. Indexes: 5 (`firm_id`, `client_id`, `token_hash`, `expires_at`, `accepted_at`).

### 3.3 Custom PostgreSQL ENUM Types (24 in `20261101000000_base.sql`)

`firm_role` (`admin`, `staff`), `client_role` (`owner`, `staff`), `scheme` (`regular`, `qrmp`, `composition`, `unregistered`), `aato_band` (`below_40l`, `40l_to_1_5cr`, `1_5cr_to_5cr`, `above_5cr`), `lang` (`en`, `hi`, `mr`), `doc_kind` (`purchase_bill`, `gstr2b_file`, `sales_file`, `bank_file`, `other`), `doc_status` (`uploaded`, `queued`, `processing`, `needs_review`, `done`, `failed`), `inv_status` (`draft`, `needs_review`, `approved`, `rejected`), `inv_source` (`extracted`, `manual`, `imported`), `itc_state` (`eligible`, `ineligible`, `blocked`, `pending`), `filing_status` (`unknown`, `filed`, `not_filed`, `cancelled`), `pay_mode` (`cash`, `upi`, `bank`, `other`), `rate_status` (`ok`, `mismatch`, `unknown`), `gstr2b_section` (`b2b`, `b2ba`, `cdnr`, `cdnra`), `ims_action` (`none`, `accepted`, `rejected`, `pending`), `recon_status` (`matched`, `fuzzy_match`, `period_shift`, `missing_in_2b`, `missing_in_books`, `mismatch`), `user_decision` (`none`, `accepted`, `disputed`, `ignored`), `sales_source` (`manual`, `csv`, `upi_statement`), `sales_doc_type` (`tax_invoice`, `bill_of_supply`, `invoice_cum_bos`, `credit_note`, `debit_note`), `return_type` (`gstr1`, `gstr3b`, `cmp08`, `gstr4`), `return_status` (`not_started`, `draft`, `in_review`, `approved`, `filed`), `alert_kind` (`deadline`, `itc_at_risk`, `threshold`, `missing_docs`, `rule_change`, `late_fee`), `severity` (`info`, `warn`, `urgent`), `alert_status` (`open`, `dismissed`, `done`).

---

## 4. Row Level Security (RLS) Policy Summary

Every `public` table is deny-by-default (`ENABLE ROW LEVEL SECURITY`). Migrations declare **99 `CREATE POLICY`** and **2 `DROP POLICY`** statements, resulting in **97 active policies** (**93** on `public` tables + **4** on `storage.objects`).

### 4.1 Role Clause Pattern Across Migrations
- **Explicit `TO authenticated`:** Applied on all policies in `010_tenancy.sql`, `100_invites.sql`, and `110_client_support.sql` (`firms`, `firm_members`, `clients`, `client_access`, `platform_admins`, `client_invites`).
- **Default `TO public` (predicates reject `anon`):** Migrations `020`–`090` omit `TO authenticated`, defaulting to `public`, with expressions gated by `is_firm_member()`, `is_firm_admin()`, `is_client_owner()`, `is_platform_admin()`, `auth.role() = 'authenticated'`, or `auth.role() = 'service_role'`. Because all `is_*` helpers check `auth.uid() is null` first, unauthenticated `anon` calls evaluate to `false`.

### 4.2 Access Control Matrix (Active Policies)

| Table(s) | `SELECT` | `INSERT` | `UPDATE` | `DELETE` | Role Target |
|---|---|---|---|---|---|
| `firms` | `is_firm_member(id)` or platform admin | `auth.uid() is not null` | `is_firm_admin(id)` or platform admin | `is_firm_admin(id)` or platform admin | `authenticated` |
| `firm_members` | `is_firm_member(firm_id)` or platform admin | `is_firm_admin(firm_id)` or platform admin | `is_firm_admin(firm_id)` or platform admin | `is_firm_admin(firm_id)` or platform admin | `authenticated` |
| `clients` | `is_firm_member(firm_id)`, `is_client_owner(id)`, or platform admin | `is_firm_member(firm_id)` or platform admin | `is_firm_member(firm_id)` or platform admin *(archive/restore restricted by trigger)* | `is_firm_admin(firm_id)` or platform admin | `authenticated` |
| `client_access` | `is_firm_member(firm_id)`, `user_id = auth.uid()`, or platform admin | `is_platform_admin()` or (`is_firm_admin(firm_id)` + client belongs to firm) | Same as `INSERT` (`using` & `with check`) | `is_platform_admin()` or (`is_firm_admin(firm_id)` + client belongs to firm) | `authenticated` |
| `platform_admins` | `is_platform_admin()` | *(No policy — denied)* | *(No policy — denied)* | *(No policy — denied)* | `authenticated` |
| `documents` | `is_firm_member(firm_id)`, `is_client_owner(client_id)`, or platform admin | `is_firm_member(firm_id)`, `(is_client_owner(client_id) and kind in ('purchase_bill','sales_file'))`, or platform admin | `is_firm_member(firm_id)` or platform admin | `is_firm_admin(firm_id)` or platform admin | `public` |
| `suppliers`, `invoices`, `sales_invoices`, `return_periods` | `is_firm_member(firm_id)`, `is_client_owner(client_id)`, or platform admin | `is_firm_member(firm_id)` or platform admin | `is_firm_member(firm_id)` or platform admin | `is_firm_admin(firm_id)` or platform admin | `public` |
| `invoice_lines`, `invoice_payments` | Parent `invoices` check (`is_firm_member`, `is_client_owner`, or platform admin) | Parent `invoices` check (`is_firm_member` or platform admin) | Parent `invoices` check (`is_firm_member` or platform admin) | Parent `invoices` check (`is_firm_admin` or platform admin) | `public` |
| `extraction_fields` | Parent `documents` check (`is_firm_member` or platform admin; **no client owner**) | Same as `SELECT` | Same as `SELECT` | Parent `documents` check (`is_firm_admin` or platform admin) | `public` |
| `gstr2b_imports`, `gstr2b_records` | `is_firm_member(firm_id)` (direct or via `gstr2b_imports`) or platform admin; **no client owner** | Same as `SELECT` | Same as `SELECT` | `is_firm_admin` (direct or via import) or platform admin | `public` |
| `reconciliation_runs`, `reconciliation_results` | `is_firm_member`, `is_client_owner`, or platform admin (direct or via `run_id`) | `is_firm_member` or platform admin | `is_firm_member` or platform admin | `is_firm_admin` or platform admin | `public` |
| `sales_entries` | `is_firm_member(firm_id)`, `is_client_owner(client_id)`, or platform admin | `is_firm_member(firm_id)`, `is_client_owner(client_id)`, or platform admin | `is_firm_member(firm_id)`, `is_client_owner(client_id)`, or platform admin | `is_firm_admin(firm_id)` or platform admin | `public` |
| `return_drafts` | Parent `return_periods` (`is_firm_member`, `is_client_owner`, or platform admin) | Parent `return_periods` (`is_firm_member` or platform admin) | Parent `return_periods` (`is_firm_member` or platform admin) | Parent `return_periods` (`is_firm_admin` or platform admin) | `public` |
| `rule_snapshots` | `auth.role() = 'authenticated'` | `is_platform_admin()` | *(No policy — append-only)* | *(No policy — append-only)* | `public` |
| `gst_rate_rules`, `rule_params` | `auth.role() = 'authenticated'` | `is_platform_admin()` | `is_platform_admin()` | `is_platform_admin()` | `public` |
| `audit_events` | `is_firm_admin(firm_id)` or platform admin | `service_role`, authenticated member matching `actor_id`, `is_firm_admin`, or platform admin | *(No policy + trigger blocked)* | *(No policy + trigger blocked)* | `public` |
| `alerts` | `is_firm_member(firm_id)`, `(client_id is not null and is_client_owner(client_id))`, or platform admin | `is_firm_member(firm_id)` or platform admin | `is_firm_member(firm_id)` or platform admin | `is_firm_admin(firm_id)` or platform admin | `public` |
| `client_invites` | `is_firm_admin(firm_id)` or platform admin | `is_firm_admin(firm_id)` or platform admin | `(is_firm_admin(firm_id) or is_platform_admin()) and accepted_at is null` *(updated in `110`)* | `(is_firm_admin(firm_id) or is_platform_admin()) and accepted_at is null` *(updated in `110`)* | `authenticated` |

---

## 5. Functions, RPCs & Database Triggers

### 5.1 PL/pgSQL Functions & RPCs (`17` Total)

All 17 functions declare `set search_path = ''`. Sixteen run with `SECURITY DEFINER`; `set_updated_at()` runs with default `SECURITY INVOKER`.

| Function | Migration | Security | Return Type | Purpose / Notes & Explicit Grants |
|---|---|---|---|---|
| `set_updated_at()` | `000_base` | INVOKER | `trigger` | Sets `new.updated_at = clock_timestamp()`. |
| `is_firm_member(firm uuid)` | `000_base` | DEFINER | `boolean` | False if `auth.uid() is null`; checks `public.firm_members`. |
| `is_firm_admin(firm uuid)` | `000_base` | DEFINER | `boolean` | False if `auth.uid() is null`; checks `public.firm_members` where `role = 'admin'`. |
| `has_client_access(client uuid)` | `000_base` | DEFINER | `boolean` | Checks `client_access` joined with `clients` on `(client_id, firm_id)` OR `firm_members` via `clients.firm_id`. |
| `is_client_owner(client uuid)` | `000_base` | DEFINER | `boolean` | Checks `client_access` (`role = 'owner'`) joined with `clients` on `(client_id, firm_id)`. |
| `is_platform_admin()` | `000_base` | DEFINER | `boolean` | Checks `public.platform_admins` for `auth.uid()`. |
| `prevent_audit_modification()` | `090_audit_alerts` | DEFINER | `trigger` | Raises exception `'audit_events is append-only: updates and deletes are prohibited'`. |
| `audit_entity_change()` | `090_audit_alerts` | DEFINER | `trigger` | Captures `INSERT`/`UPDATE`/`DELETE` JSONB diffs into `public.audit_events` with parent lookups & FK cascade guards. |
| `create_firm_with_admin(firm_name text)` | `100_invites` | DEFINER | `uuid` | Requires `auth.uid()`; creates `firms` row + `firm_members` `'admin'` row. Granted to `authenticated, anon`. |
| `create_client_invite(p_client_id uuid)` | `100_invites` | DEFINER | `text` | Requires `is_firm_admin(firm_id)` or platform admin; returns raw 32-byte hex token, stores SHA-256 hash. Granted to `authenticated, anon`. |
| `peek_client_invite(p_token text)` | `100_invites` | DEFINER | `jsonb` | Pre-auth preview by token hash (checks expiry, `accepted_at is null`, `deleted_at is null`). Granted to `authenticated, anon`. |
| `accept_client_invite(p_token text)` | `100_invites` | DEFINER | `uuid` | Requires `auth.uid()`; row-locks invite `for update`, upserts `client_access` (`owner`), marks `accepted_at`/`accepted_by`. Granted to `authenticated, anon`. |
| `check_client_archive_permission()` | `110_client_support` | DEFINER | `trigger` | Blocks changes to `clients.deleted_at` unless `is_firm_admin(new.firm_id)` or `is_platform_admin()`. |
| `check_upload_quota(client_id_param uuid, n int default 1)` | `120_uploads` | DEFINER | `boolean` | Checks active documents in past 1 hr + `n <= 100`. Granted to `authenticated, anon`. **(See Section 9.1 security finding)** |
| `cleanup_stale_uploads(client_id_param uuid)` | `120_uploads` | DEFINER | `integer` | Soft-deletes `uploaded` docs older than 1 hr for `client_id_param`. Granted to `authenticated, anon`. **(See Section 9.1 security finding)** |
| `confirm_document_upload(document_id_param uuid)` | `120_uploads` | DEFINER | `jsonb` | Verifies `auth.uid()`, client access, uploader/firm membership, and `storage.objects` presence; advances `uploaded` -> `queued` (idempotent on `queued`). Granted to `authenticated, anon`. |
| `fail_document_upload(document_id_param uuid, reason text default '')` | `120_uploads` | DEFINER | `jsonb` | Verifies `auth.uid()`, client access, uploader/firm membership; sets `status = 'failed'`. Granted to `authenticated, anon`. |

### 5.2 Database Triggers (`28` Total)

- **Automated `updated_at` (`22` `BEFORE UPDATE` triggers calling `public.set_updated_at()`):** Attached to `firms`, `firm_members`, `clients`, `client_access` (`010`); `documents` (`020`); `suppliers`, `invoices`, `invoice_lines`, `invoice_payments` (`030`); `extraction_fields` (`040`); `gstr2b_imports`, `gstr2b_records` (`050`); `reconciliation_runs`, `reconciliation_results` (`060`); `sales_entries`, `sales_invoices`, `return_periods`, `return_drafts` (`070`); `gst_rate_rules`, `rule_params` (`080`); `alerts` (`090`); and `client_invites` (`100`). *(Tables without `updated_at`: `platform_admins`, `rule_snapshots`, `audit_events`.)*
- **Audit Logging (`4` `AFTER INSERT OR UPDATE OR DELETE` triggers calling `public.audit_entity_change()`):** `trg_audit_clients` (`clients`), `trg_audit_invoices` (`invoices`), `trg_audit_return_drafts` (`return_drafts`), and `trg_audit_reconciliation_results` (`reconciliation_results`), all in `20261101000090_audit_alerts.sql`.
- **Audit Immutability (`1` `BEFORE UPDATE OR DELETE` trigger):** `trg_audit_no_update_delete` on `public.audit_events` calling `prevent_audit_modification()` (`20261101000090_audit_alerts.sql`).
- **Archive/Restore Authorization (`1` `BEFORE UPDATE` trigger):** `trg_check_client_archive_permission` on `public.clients` calling `check_client_archive_permission()` (`20261101000110_client_support.sql`).

---

## 6. Storage Buckets & Storage Policies

Defined in [20261101000020_documents.sql](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000020_documents.sql) lines 100–188:

- **Bucket:** `storage.buckets` entry `'documents'` (`public = false`, `on conflict (id) do nothing`).
- **4 `storage.objects` Policies:**
  1. `documents_storage_select` (`SELECT`): Allows `is_platform_admin()` or paths matching `^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/` where folder 1 passes `is_firm_member(folder1::uuid)` OR folder 2 passes `is_client_owner(folder2::uuid)` AND `public.clients` confirms `c.id = folder2::uuid and c.firm_id = folder1::uuid`.
  2. `documents_storage_insert` (`INSERT`): Identical path regex, `is_firm_member`, and `is_client_owner` + `clients(id, firm_id)` pairing validation.
  3. `documents_storage_update` (`UPDATE`): Allows `is_platform_admin()` or `^[0-9a-fA-F-]{36}/` where `is_firm_member(folder1::uuid)` (excludes client owners).
  4. `documents_storage_delete` (`DELETE`): Allows `is_platform_admin()` or `^[0-9a-fA-F-]{36}/` where `is_firm_admin(folder1::uuid)`.

---

## 7. `supabase/tests/` pgTAP Suite Review

Six pgTAP test files exist under `supabase/tests/`, totaling **301 planned assertions** (matching the 301 test assertion calls verified statically across the files):

| Test File | `plan(N)` | Assertion Calls Found | `reset role;` + `finish()` | Coverage Summary |
|---|---|---|---|---|
| [rls_client_support.test.sql](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/tests/rls_client_support.test.sql) | `30` | `30` | Yes (`L475-477`) | Same-firm active GSTIN uniqueness, cross-firm reuse, archived GSTIN reuse, staff vs admin archive trigger, cross-firm & accepted invite protection. |
| [rls_invites.test.sql](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/tests/rls_invites.test.sql) | `54` | `54` | Yes (`L596-597`) | `create_firm_with_admin`, `create_client_invite` SHA-256 token hashing, `peek_client_invite`, single-use `accept_client_invite`, table-level RLS denials, cross-firm isolation. |
| [rls_recon_sales_returns_alerts.test.sql](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/tests/rls_recon_sales_returns_alerts.test.sql) | `38` | `38` | Yes (`L445-447`) | Firm staff isolation, client owner `sales_entries` R/W vs read-only on recon/returns/sales_invoices, alert scoping (client vs other client vs firm-wide `client_id is null`). |
| [rls_rules_audit_storage.test.sql](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/tests/rls_rules_audit_storage.test.sql) | `73` | `73` | Yes (`L773-775`) | Global rules read/admin-write, `rule_snapshots` append-only immutability, `audit_events` actor spoofing & trigger immutability, storage path pairing & lifecycle isolation. |
| [rls_tenancy_documents_purchases.test.sql](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/tests/rls_tenancy_documents_purchases.test.sql) | `60` | `60` | Yes (`L550-552`) | Multi-firm & client-owner isolation on `firms`, `firm_members`, `clients`, `client_access`, `documents`, `suppliers`, `invoices`, `platform_admins`; role escalation & anon checks. |
| [rls_uploads.test.sql](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/tests/rls_uploads.test.sql) | `46` | `46` | **No** (`L582` `rollback;` only) | Function signatures, `check_upload_quota` (100/hr), `cleanup_stale_uploads`, `confirm_document_upload`, `fail_document_upload`, and `documents` RLS. |
| **Total** | **301** | **301** | **5 / 6 complete** | **Execution status: `NOT RUN` (Docker unavailable)** |

**Test Suite Observations:**
1. **`rls_uploads.test.sql` missing `reset role;` and `select * from finish();`:** Lines 578–582 execute `rollback;` immediately after running assertion 46 while role is still `authenticated`. The other 5 suites explicitly call `reset role;` and `select * from finish();` prior to `rollback;`.
2. **Resolved previous test QA finding:** Tests 14 and 16 in `rls_recon_sales_returns_alerts.test.sql` (`L244-260`) already query `return_drafts` and `reconciliation_results` directly by primary key (`where id = ...`) rather than via inner joins.

---

## 8. `supabase/config.toml` & Fixtures Review

Static inspection of [config.toml](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/config.toml) (416 lines) and `supabase/fixtures/`:

- **Project & Engine:** `project_id = "mysterious-bose"`, PostgreSQL `major_version = 17` (`port = 54322`, `shadow_port = 54320`, `health_timeout = "2m"`), connection pooler disabled (`port = 54329`), `experimental.pgdelta.enabled = true`.
- **API & Studio:** API enabled on port `54321`, schemas `["public", "graphql_public"]`, `extra_search_path = ["public", "extensions"]`, `max_rows = 1000`, TLS disabled. Studio on `54323`, local SMTP web UI on `54324`, Postgres analytics on `54327`, Realtime enabled, Edge runtime enabled (`deno_version = 2`, `policy = "per_worker"`).
- **Storage:** Enabled with `file_size_limit = "50MiB"`, `s3_protocol.enabled = true`, `vector.enabled = true`, `analytics.enabled = false`.
- **Auth:** `site_url = "http://localhost:3000"`, redirects `["http://localhost:3000/**", "http://127.0.0.1:3000/**"]`, `jwt_expiry = 3600`, `enable_refresh_token_rotation = true`, `enable_signup = true`, `enable_anonymous_sign_ins = false`, `minimum_password_length = 6`, `auth.email.enable_confirmations = false`, `auth.sms.enable_signup = false`, MFA TOTP/Phone disabled.
- **Seed Config Mismatch:** `[db.seed]` has `enabled = true` and `sql_paths = ["./seed.sql"]` (`L67-72`), whereas **`supabase/seed.sql` does not exist** (`Test-Path "supabase\seed.sql"` = `False`). Instead, the repository contains `supabase/fixtures/` (`clients.fake.json`, `fake-dev-users.json`, `fake-tenants.json`, and `bills/fake_invoice_1.png`, `fake_invoice_2.jpg`, `fake_invoice_3.pdf`) plus the Node script `"db:seed:clients": "node scripts/seed-clients.mjs"`.
- **CLI Deprecation Warnings:** Running `npx --no-install supabase status` against `config.toml` reports two Supabase CLI v3 warnings: `auth.email.enable_signup` (`L222`) and `auth.sms.enable_signup` (`L260`) are deprecated in favor of `auth.email.enabled` / `auth.sms.enabled`.

---

## 9. Findings Summary (Verified Static & Security Observations)

### 9.1 Security & Authorization Observations
1. **Unauthenticated / Unscoped Caller Exposure on Two Upload RPCs (`20261101000120_uploads.sql`):**  
   Unlike `confirm_document_upload` and `fail_document_upload` (which verify `auth.uid() is not null`, tenant access, and uploader identity), `check_upload_quota(client_id_param uuid, n int)` (`L16-41`) and `cleanup_stale_uploads(client_id_param uuid)` (`L50-73`) are `SECURITY DEFINER` **without** internal caller checks and are granted `EXECUTE` to `authenticated, anon` (`L235-236`). Any caller possessing a `client_id` UUID can query hourly quota usage (`check_upload_quota`) or soft-delete `uploaded` documents older than 1 hour for any tenant (`cleanup_stale_uploads`).
2. **`audit_events_insert` Admin Spoofing Branch (`20261101000090_audit_alerts.sql`):**  
   Lines `77-89` check `auth.role() = 'service_role' or (... and (actor_id is null or actor_id = auth.uid()) ...) or public.is_firm_admin(firm_id) or public.is_platform_admin()`. While firm staff cannot forge `actor_id` (verified by test in `rls_rules_audit_storage.test.sql`), the trailing `or public.is_firm_admin(firm_id)` / `or public.is_platform_admin()` branches permit firm/platform admins to insert manual `audit_events` rows with an arbitrary `actor_id`.

### 9.2 Schema, Config & Test Hygiene Observations
1. **Live DB Checks Blocked (`NOT RUN`):** `npm run db:reset` and `npm run db:test` could not run because Docker / Podman is absent on the host.
2. **Missing `supabase/seed.sql` Referenced by `config.toml`:** `[db.seed] sql_paths = ["./seed.sql"]` points to a non-existent file.
3. **Missing `finish()` / `reset role;` in `rls_uploads.test.sql`:** Lines `578-582` go straight to `rollback;`.
4. **Unconstrained Forward `uuid` References:** `invoice_lines.rate_rule_id`, `extraction_fields.rule_snapshot_id`, `reconciliation_runs.rule_snapshot_id`, and `return_drafts.rule_snapshot_id` lack foreign key constraints because `gst_rate_rules` and `rule_snapshots` are created later in `20261101000080_rules.sql`.
5. **Domain Schema Notes:** `sales_invoices` has no companion `sales_invoice_lines` table for HSN-level outward breakdowns (unlike purchase `invoice_lines`), and `return_type` includes `gstr1`, `gstr3b`, `cmp08`, `gstr4` without `iff` or `pmt06` (which may require future migrations if QRMP IFF/PMT-06 tracking is added).
6. **Prior Cross-Tenant Hardening Verified Present:** Composite tenant foreign keys (`fk_*_client_firm` referencing `clients(id, firm_id)`), firm-matching checks inside `has_client_access`/`is_client_owner`, `invoice_payments.reference_no`, `gstr2b_records.ims_action_at`/`ims_action_by`, `sales_invoices.buyer_name`, `clients` active-GSTIN partial uniqueness, and client archive permission triggers are all present in the current 13 migrations.
