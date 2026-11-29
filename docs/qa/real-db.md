# Database Reality Audit (Lane C)

**Audit Date:** 2026-11-12  
**Project Root:** `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main`  
**Scope:** Read-only audit of local Docker/Supabase runtime status, migrations (`supabase/migrations/`), RLS coverage, `SECURITY DEFINER` functions & privileges, and hardening migration `20261101000140_security_fixes.sql`.

---

## 1. Runtime Environment & Command Execution

### Docker & Local Supabase Status

| Check | Command | Status | Exact Output / Error |
| :--- | :--- | :--- | :--- |
| Docker daemon | `docker info` | **FAILED / UNAVAILABLE** | Exit code `1`: `docker : The term 'docker' is not recognized as the name of a cmdlet, function, script file, or operable program.` (`CommandNotFoundException`) |
| Local Supabase | `npx supabase status` | **FAILED / DOWN** | Exit code `1`: `{"linked_project":null,"_tag":"Error","error":{"code":"StatusDbInspectError","message":"failed to inspect container health: docker: command not found (podman also not found) — install Docker Desktop or Podman and ensure it is on PATH"}}` |

### Database Reset & pgTAP Execution

| Script | Underlying Command | Status | Reason / File-Only Inventory |
| :--- | :--- | :--- | :--- |
| `npm run db:reset` | `supabase db reset` | **NOT RUN** | Docker and Podman are not installed or not on `PATH` (`StatusDbInspectError: docker: command not found (podman also not found)`). Local Supabase DB container is unavailable. |
| `npm run db:test` | `supabase test db` | **NOT RUN** | Same reason: local Supabase PostgreSQL instance is not running because Docker/Podman is unavailable on this host. |

**File-only inventory (NOT EXECUTED):**
- **Migrations found:** `18` SQL files in `supabase/migrations/` (`20261101000000_base.sql` through `20261101000170_reconciliation.sql`).
- **pgTAP test suites found:** `11` SQL files in `supabase/tests/` declaring `524` total planned assertions (`plan(...)`), **0 executed**:
  - `rls_client_support.test.sql` (`plan(30)`)
  - `rls_extraction.test.sql` (`plan(53)`)
  - `rls_invites.test.sql` (`plan(54)`)
  - `rls_recon_sales_returns_alerts.test.sql` (`plan(38)`)
  - `rls_reconciliation.test.sql` (`plan(20)`)
  - `rls_review.test.sql` (`plan(44)`)
  - `rls_rules_audit_storage.test.sql` (`plan(73)`)
  - `rls_rules_import.test.sql` (`plan(24)`)
  - `rls_security_fixes.test.sql` (`plan(82)`)
  - `rls_tenancy_documents_purchases.test.sql` (`plan(60)`)
  - `rls_uploads.test.sql` (`plan(46)`)

---

## 2. Chronological Migration Inventory (`supabase/migrations/`)

All 18 migration files inspected from disk in filename order:

| # | Migration File | Bytes | Summary |
| :--- | :--- | ---: | :--- |
| 1 | `20261101000000_base.sql` | 5,311 | Enables `pgcrypto`; defines 24 domain enums (`firm_role`, `client_role`, `scheme`, `aato_band`, `lang`, `doc_kind`, `doc_status`, `inv_status`, `inv_source`, `itc_state`, `filing_status`, `pay_mode`, `rate_status`, `gstr2b_section`, `ims_action`, `recon_status`, `user_decision`, `sales_source`, `sales_doc_type`, `return_type`, `return_status`, `alert_kind`, `severity`, `alert_status`); creates `set_updated_at()` trigger function and 5 `SECURITY DEFINER` RLS helper functions (`is_firm_member`, `is_firm_admin`, `has_client_access`, `is_client_owner`, `is_platform_admin`). |
| 2 | `20261101000010_tenancy.sql` | 8,384 | Creates core tenancy tables (`firms`, `firm_members`, `clients`, `client_access`, `platform_admins`), active-GSTIN partial unique index `uq_clients_firm_gstin_active`, indexes, `updated_at` triggers, enables RLS on all 5 tables, and defines 17 CRUD RLS policies. |
| 3 | `20261101000020_documents.sql` | 5,827 | Creates `public.documents` with `(client_id, firm_id)` composite FK and active-sha256 partial unique index, indexes, `updated_at` trigger, enables RLS with 4 policies, inserts private `documents` bucket into `storage.buckets`, and adds 4 `storage.objects` RLS policies. |
| 4 | `20261101000030_purchases.sql` | 10,654 | Creates `suppliers`, `invoices`, `invoice_lines`, and `invoice_payments` with indexes, `updated_at` triggers, enables RLS on all 4 tables, and defines 16 CRUD RLS policies (4 per table). |
| 5 | `20261101000040_extraction.sql` | 4,876 | Creates `public.extraction_fields` (AI-extracted values, confidence, bbox, human edits), indexes, `updated_at` trigger, enables RLS, and defines 4 CRUD RLS policies scoped via parent `documents.firm_id`. |
| 6 | `20261101000050_gstr2b.sql` | 7,894 | Creates `gstr2b_imports` and `gstr2b_records` with indexes, `updated_at` triggers, enables RLS on both tables, and defines 8 CRUD RLS policies (4 per table). |
| 7 | `20261101000060_reconciliation.sql` | 9,257 | Creates `reconciliation_runs` and `reconciliation_results` with indexes, `updated_at` triggers, enables RLS on both tables, and defines 8 CRUD RLS policies (4 per table). |
| 8 | `20261101000070_sales_returns.sql` | 11,934 | Creates `sales_entries`, `sales_invoices`, `return_periods`, and `return_drafts` with indexes, `updated_at` triggers, enables RLS on all 4 tables, and defines 16 CRUD RLS policies (4 per table). |
| 9 | `20261101000080_rules.sql` | 4,423 | Creates global rules tables (`rule_snapshots`, `gst_rate_rules`, `rule_params`) with effective-date checks, indexes, `updated_at` triggers (`gst_rate_rules`, `rule_params`), enables RLS on all 3 tables, and defines 10 RLS policies (`rule_snapshots` is append-only: select/insert only). |
| 10 | `20261101000090_audit_alerts.sql` | 14,128 | Creates `audit_events` (append-only via `prevent_audit_modification()` trigger) and `alerts`, enables RLS on both, defines 2 policies on `audit_events` and 4 on `alerts`, creates `audit_entity_change()` trigger function, and attaches audit triggers to `clients`, `invoices`, `return_drafts`, and `reconciliation_results`. |
| 11 | `20261101000100_invites.sql` | 7,638 | Creates `public.client_invites` with RLS enabled and 4 policies; creates 4 `SECURITY DEFINER` RPCs (`create_firm_with_admin`, `create_client_invite`, `peek_client_invite`, `accept_client_invite`) with initial grants to `authenticated, anon`. |
| 12 | `20261101000110_client_support.sql` | 4,026 | Adds `uq_clients_firm_gstin_active` (`if not exists`) and case-insensitive search indexes on `clients`; adds `check_client_archive_permission()` `SECURITY DEFINER` trigger restricting soft-delete/restore on `clients` to firm/platform admins; tightens `client_invites_delete` and `client_invites_update` policies to require `accepted_at is null`. |
| 13 | `20261101000120_uploads.sql` | 6,532 | Adds `idx_documents_client_status_created` and 4 `SECURITY DEFINER` upload RPCs (`check_upload_quota`, `cleanup_stale_uploads`, `confirm_document_upload`, `fail_document_upload`) with initial grants to `authenticated, anon`. |
| 14 | `20261101000130_extraction.sql` | 19,197 | Adds `'draft'` to `doc_status`; adds worker lock/telemetry columns to `documents` and `flags` to `invoices`; creates `extraction_runs` (RLS enabled, select policy) and `extraction_cache` (RLS enabled, 0 policies, `GRANT SELECT` to `anon, authenticated`); creates worker-only `SECURITY DEFINER` RPCs (`claim_next_document`, `complete_extraction`, `fail_extraction`) granted exclusively to `service_role`. |
| 15 | `20261101000140_security_fixes.sql` | 14,898 | Hardens the 4 tenancy helper predicates to filter `deleted_at is null`; adds auth/tenancy checks to `check_upload_quota` and `cleanup_stale_uploads`; hardens `peek_client_invite`; locks down `EXECUTE` privileges on 8 business RPCs and 3 trigger functions; hardens `audit_events_insert`, `documents_update`, and `documents_storage_delete`; configures `storage.buckets` `'documents'` size/MIME limits. |
| 16 | `20261101000150_review.sql` | 17,313 | Adds `'approved'` and `'rejected'` to `inv_status`; adds `invoices.version`, `documents.owner_note`, drops `audit_events_action_check`, adds `audit_events.payload` and `payload_hash`; creates 3 `SECURITY DEFINER` RPCs (`approve_invoice`, `reject_invoice`, `save_invoice_edits`) granted to `authenticated, service_role`. |
| 17 | `20261101000160_rules_import.sql` | 8,708 | Extends `rule_params`, `gst_rate_rules`, `gstr2b_imports`, and `gstr2b_records`; adds `uq_gstr2b_records_dedup`; creates `SECURITY DEFINER` RPC `import_gstr2b_batch` granted to `authenticated, service_role`. |
| 18 | `20261101000170_reconciliation.sql` | 12,102 | Creates `ims_suggestion` enum; extends `reconciliation_results` and `reconciliation_runs`; adds deduplication unique indexes on `reconciliation_results` and `uq_invoices_client_supplier_inv_norm` on `invoices`; creates `SECURITY DEFINER` RPCs `run_reconciliation` and `set_user_decision` granted to `authenticated`. |

---

## 3. Tables, RLS Status, and Effective Policies (Static SQL Audit)

There are **27 tables** created in `public` across migrations `010`–`130` (plus storage policies on `storage.objects` and bucket config in `storage.buckets`). Every table in `public` has `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` executed.

### Schema: `public`

| # | Table | Created In | RLS Enabled | Effective Policies (after all migrations 000–170) |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `public.firms` | `010` | Yes (`010:102`) | `firms_select` (SELECT `authenticated`: `is_firm_member(id) OR is_platform_admin()`), `firms_insert` (INSERT `authenticated`: `auth.uid() IS NOT NULL`), `firms_update` (UPDATE `authenticated`: `is_firm_admin(id) OR is_platform_admin()`), `firms_delete` (DELETE `authenticated`: `is_firm_admin(id) OR is_platform_admin()`) |
| 2 | `public.firm_members` | `010` | Yes (`010:103`) | `firm_members_select` (SELECT `authenticated`: `is_firm_member(firm_id) OR is_platform_admin()`), `firm_members_insert` (INSERT `authenticated`: `is_firm_admin(firm_id) OR is_platform_admin()`), `firm_members_update` (UPDATE `authenticated`: `is_firm_admin(firm_id) OR is_platform_admin()`), `firm_members_delete` (DELETE `authenticated`: `is_firm_admin(firm_id) OR is_platform_admin()`) |
| 3 | `public.clients` | `010` | Yes (`010:104`) | `clients_select` (SELECT `authenticated`: `is_firm_member(firm_id) OR is_client_owner(id) OR is_platform_admin()`), `clients_insert` (INSERT `authenticated`: `is_firm_member(firm_id) OR is_platform_admin()`), `clients_update` (UPDATE `authenticated`: `is_firm_member(firm_id) OR is_platform_admin()` — plus `trg_check_client_archive_permission` restricting `deleted_at` changes to firm/platform admin), `clients_delete` (DELETE `authenticated`: `is_firm_admin(firm_id) OR is_platform_admin()`) |
| 4 | `public.client_access` | `010` | Yes (`010:105`) | `client_access_select` (SELECT `authenticated`: `is_firm_member(firm_id) OR user_id = auth.uid() OR is_platform_admin()`), `client_access_insert` (INSERT `authenticated`: `is_platform_admin() OR (is_firm_admin(firm_id) AND client belongs to firm)`), `client_access_update` (UPDATE `authenticated`: `is_platform_admin() OR (is_firm_admin(firm_id) AND client belongs to firm)`), `client_access_delete` (DELETE `authenticated`: `is_platform_admin() OR (is_firm_admin(firm_id) AND client belongs to firm)`) |
| 5 | `public.platform_admins` | `010` | Yes (`010:106`) | `platform_admins_select` (SELECT `authenticated`: `is_platform_admin()`). No INSERT/UPDATE/DELETE policies. |
| 6 | `public.documents` | `020` | Yes (`020:56`) | `documents_select` (SELECT: `is_firm_member(firm_id) OR is_client_owner(client_id) OR is_platform_admin()`), `documents_insert` (INSERT: `is_firm_member(firm_id) OR (is_client_owner(client_id) AND kind IN ('purchase_bill','sales_file')) OR is_platform_admin()`), `documents_update` (**replaced in `140:352-365`**, UPDATE: `is_firm_member(firm_id) OR is_client_owner(client_id) OR is_platform_admin()`), `documents_delete` (DELETE: `is_firm_admin(firm_id) OR is_platform_admin()`) |
| 7 | `public.suppliers` | `030` | Yes (`030:36`) | `suppliers_select` (SELECT: `is_firm_member(firm_id) OR is_client_owner(client_id) OR is_platform_admin()`), `suppliers_insert` (INSERT: `is_firm_member(firm_id) OR is_platform_admin()`), `suppliers_update` (UPDATE: `is_firm_member(firm_id) OR is_platform_admin()`), `suppliers_delete` (DELETE: `is_firm_admin(firm_id) OR is_platform_admin()`) |
| 8 | `public.invoices` | `030` | Yes (`030:119`) | `invoices_select` (SELECT: `is_firm_member(firm_id) OR is_client_owner(client_id) OR is_platform_admin()`), `invoices_insert` (INSERT: `is_firm_member(firm_id) OR is_platform_admin()`), `invoices_update` (UPDATE: `is_firm_member(firm_id) OR is_platform_admin()`), `invoices_delete` (DELETE: `is_firm_admin(firm_id) OR is_platform_admin()`) |
| 9 | `public.invoice_lines` | `030` | Yes (`030:192`) | `invoice_lines_select` (SELECT via `invoices`: `is_firm_member(inv.firm_id) OR is_client_owner(inv.client_id) OR is_platform_admin()`), `invoice_lines_insert` (INSERT via `invoices`: `is_firm_member(inv.firm_id) OR is_platform_admin()`), `invoice_lines_update` (UPDATE via `invoices`: `is_firm_member(inv.firm_id) OR is_platform_admin()`), `invoice_lines_delete` (DELETE via `invoices`: `is_firm_admin(inv.firm_id) OR is_platform_admin()`) |
| 10 | `public.invoice_payments` | `030` | Yes (`030:289`) | `invoice_payments_select` (SELECT via `invoices`: `is_firm_member(inv.firm_id) OR is_client_owner(inv.client_id) OR is_platform_admin()`), `invoice_payments_insert` (INSERT via `invoices`: `is_firm_member(inv.firm_id) OR is_platform_admin()`), `invoice_payments_update` (UPDATE via `invoices`: `is_firm_member(inv.firm_id) OR is_platform_admin()`), `invoice_payments_delete` (DELETE via `invoices`: `is_firm_admin(inv.firm_id) OR is_platform_admin()`) |
| 11 | `public.extraction_fields` | `040` | Yes (`040:56`) | `extraction_fields_select` (SELECT via `documents`: `is_firm_member(d.firm_id) OR is_platform_admin()`), `extraction_fields_insert` (INSERT via `documents`: `is_firm_member(d.firm_id) OR is_platform_admin()`), `extraction_fields_update` (UPDATE via `documents`: `is_firm_member(d.firm_id) OR is_platform_admin()`), `extraction_fields_delete` (DELETE via `documents`: `is_firm_admin(d.firm_id) OR is_platform_admin()`) |
| 12 | `public.gstr2b_imports` | `050` | Yes (`050:90`) | `gstr2b_imports_select_firm_member` (SELECT: `is_firm_member(firm_id) OR is_platform_admin()`), `gstr2b_imports_insert_firm_member` (INSERT: `is_firm_member(firm_id) OR is_platform_admin()`), `gstr2b_imports_update_firm_member` (UPDATE: `is_firm_member(firm_id) OR is_platform_admin()`), `gstr2b_imports_delete_firm_admin` (DELETE: `is_firm_admin(firm_id) OR is_platform_admin()`) |
| 13 | `public.gstr2b_records` | `050` | Yes (`050:91`) | `gstr2b_records_select_import_member` (SELECT via `gstr2b_imports`: `is_firm_member(imp.firm_id) OR is_platform_admin()`), `gstr2b_records_insert_import_member` (INSERT via `gstr2b_imports`: `is_firm_member(imp.firm_id) OR is_platform_admin()`), `gstr2b_records_update_import_member` (UPDATE via `gstr2b_imports`: `is_firm_member(imp.firm_id) OR is_platform_admin()`), `gstr2b_records_delete_import_admin` (DELETE via `gstr2b_imports`: `is_firm_admin(imp.firm_id) OR is_platform_admin()`) |
| 14 | `public.reconciliation_runs` | `060` | Yes (`060:89`) | `reconciliation_runs_select` (SELECT: `is_firm_member(firm_id) OR is_client_owner(client_id) OR is_platform_admin()`), `reconciliation_runs_insert` (INSERT: `is_firm_member(firm_id) OR is_platform_admin()`), `reconciliation_runs_update` (UPDATE: `is_firm_member(firm_id) OR is_platform_admin()`), `reconciliation_runs_delete` (DELETE: `is_firm_admin(firm_id) OR is_platform_admin()`) |
| 15 | `public.reconciliation_results` | `060` | Yes (`060:90`) | `reconciliation_results_select` (SELECT via `reconciliation_runs`: `is_firm_member(rr.firm_id) OR is_client_owner(rr.client_id) OR is_platform_admin()`), `reconciliation_results_insert` (INSERT via `reconciliation_runs`: `is_firm_member(rr.firm_id) OR is_platform_admin()`), `reconciliation_results_update` (UPDATE via `reconciliation_runs`: `is_firm_member(rr.firm_id) OR is_platform_admin()`), `reconciliation_results_delete` (DELETE via `reconciliation_runs`: `is_firm_admin(rr.firm_id) OR is_platform_admin()`) |
| 16 | `public.sales_entries` | `070` | Yes (`070:41`) | `sales_entries_select` (SELECT: `is_firm_member(firm_id) OR is_client_owner(client_id) OR is_platform_admin()`), `sales_entries_insert` (INSERT: `is_firm_member(firm_id) OR is_client_owner(client_id) OR is_platform_admin()`), `sales_entries_update` (UPDATE: `is_firm_member(firm_id) OR is_client_owner(client_id) OR is_platform_admin()`), `sales_entries_delete` (DELETE: `is_firm_admin(firm_id) OR is_platform_admin()`) |
| 17 | `public.sales_invoices` | `070` | Yes (`070:127`) | `sales_invoices_select` (SELECT: `is_firm_member(firm_id) OR is_client_owner(client_id) OR is_platform_admin()`), `sales_invoices_insert` (INSERT: `is_firm_member(firm_id) OR is_platform_admin()`), `sales_invoices_update` (UPDATE: `is_firm_member(firm_id) OR is_platform_admin()`), `sales_invoices_delete` (DELETE: `is_firm_admin(firm_id) OR is_platform_admin()`) |
| 18 | `public.return_periods` | `070` | Yes (`070:208`) | `return_periods_select` (SELECT: `is_firm_member(firm_id) OR is_client_owner(client_id) OR is_platform_admin()`), `return_periods_insert` (INSERT: `is_firm_member(firm_id) OR is_platform_admin()`), `return_periods_update` (UPDATE: `is_firm_member(firm_id) OR is_platform_admin()`), `return_periods_delete` (DELETE: `is_firm_admin(firm_id) OR is_platform_admin()`) |
| 19 | `public.return_drafts` | `070` | Yes (`070:279`) | `return_drafts_select` (SELECT via `return_periods`: `is_firm_member(rp.firm_id) OR is_client_owner(rp.client_id) OR is_platform_admin()`), `return_drafts_insert` (INSERT via `return_periods`: `is_firm_member(rp.firm_id) OR is_platform_admin()`), `return_drafts_update` (UPDATE via `return_periods`: `is_firm_member(rp.firm_id) OR is_platform_admin()`), `return_drafts_delete` (DELETE via `return_periods`: `is_firm_admin(rp.firm_id) OR is_platform_admin()`) |
| 20 | `public.rule_snapshots` | `080` | Yes (`080:74`) | `rule_snapshots_select` (SELECT: `auth.role() = 'authenticated'`), `rule_snapshots_insert` (INSERT: `is_platform_admin()`). No UPDATE/DELETE policies (append-only). |
| 21 | `public.gst_rate_rules` | `080` | Yes (`080:89`) | `gst_rate_rules_select` (SELECT: `auth.role() = 'authenticated'`), `gst_rate_rules_insert` (INSERT: `is_platform_admin()`), `gst_rate_rules_update` (UPDATE: `is_platform_admin()`), `gst_rate_rules_delete` (DELETE: `is_platform_admin()`) |
| 22 | `public.rule_params` | `080` | Yes (`080:113`) | `rule_params_select` (SELECT: `auth.role() = 'authenticated'`), `rule_params_insert` (INSERT: `is_platform_admin()`), `rule_params_update` (UPDATE: `is_platform_admin()`), `rule_params_delete` (DELETE: `is_platform_admin()`) |
| 23 | `public.audit_events` | `090` | Yes (`090:65`) | `audit_events_select` (SELECT: `is_firm_admin(firm_id) OR is_platform_admin()`), `audit_events_insert` (**replaced in `140:331-345`**, INSERT: `auth.role() = 'service_role' OR (auth.uid() IS NOT NULL AND actor_id = auth.uid() AND (is_firm_member(firm_id) OR is_platform_admin()))`). No UPDATE/DELETE policies (also blocked by `trg_audit_no_update_delete`). |
| 24 | `public.alerts` | `090` | Yes (`090:140`) | `alerts_select` (SELECT: `is_firm_member(firm_id) OR (client_id IS NOT NULL AND is_client_owner(client_id)) OR is_platform_admin()`), `alerts_insert` (INSERT: `is_firm_member(firm_id) OR is_platform_admin()`), `alerts_update` (UPDATE: `is_firm_member(firm_id) OR is_platform_admin()`), `alerts_delete` (DELETE: `is_firm_admin(firm_id) OR is_platform_admin()`) |
| 25 | `public.client_invites` | `100` | Yes (`100:49`) | `client_invites_select` (SELECT `authenticated`: `is_firm_admin(firm_id) OR is_platform_admin()`), `client_invites_insert` (INSERT `authenticated`: `is_firm_admin(firm_id) OR is_platform_admin()`), `client_invites_update` (**replaced in `110:79-91`**, UPDATE `authenticated`: `(is_firm_admin(firm_id) OR is_platform_admin()) AND accepted_at IS NULL`), `client_invites_delete` (**replaced in `110:69-77`**, DELETE `authenticated`: `(is_firm_admin(firm_id) OR is_platform_admin()) AND accepted_at IS NULL`) |
| 26 | `public.extraction_runs` | `130` | Yes (`130:63`) | `extraction_runs_select` (SELECT: `is_firm_member(firm_id)`). No INSERT/UPDATE/DELETE policies (`GRANT SELECT` to `authenticated` at `130:72`). |
| 27 | `public.extraction_cache` | `130` | Yes (`130:87`) | **0 policies defined** (deny-all for `anon`/`authenticated`; accessible only to `service_role` bypassing RLS). Note: `130:90` includes `GRANT SELECT ON public.extraction_cache TO anon, authenticated;` which grants table privilege, though RLS blocks all rows. |

### Schema: `storage`

| Object / Table | Migrations | RLS / Policies |
| :--- | :--- | :--- |
| `storage.buckets` (`id = 'documents'`) | `020:100-102`, `140:414-426` | Managed by Supabase `storage` schema. Bucket `'documents'` is configured as `public = false`, `file_size_limit = 10485760` (10 MiB), `allowed_mime_types = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']`. |
| `storage.objects` | `020:104-188`, `140:371-408` | 4 policies scoped to `bucket_id = 'documents'`: `documents_storage_select` (SELECT: `is_platform_admin()` or 2-UUID path where `is_firm_member(folder[1])` or (`is_client_owner(folder[2])` and client belongs to firm)), `documents_storage_insert` (INSERT: same as select), `documents_storage_update` (UPDATE: `is_platform_admin()` or `is_firm_member(folder[1])`), `documents_storage_delete` (**replaced in `140:371-408`**, DELETE: `is_platform_admin()` or strict 3-UUID path `{firmId}/{clientId}/{docId}` where `is_firm_member(folder[1])` or (`is_client_owner(folder[2])` + active client in firm + `owner = auth.uid() OR owner_id = auth.uid()::text OR matching documents.uploaded_by = auth.uid()`)). |

---

## 4. `SECURITY DEFINER` Functions, `search_path`, and `REVOKE`/`GRANT` Matrix

Across all 18 migrations, there are **25 `SECURITY DEFINER` functions** (`5` RLS helpers, `3` trigger functions, and `17` business/worker RPCs). Every single one explicitly sets `set search_path = ''`. (Note: `public.set_updated_at()` in `000:33-42` also sets `set search_path = ''`, and is `SECURITY INVOKER`.)

| # | Function Signature | Defined / Replaced In | `search_path` | `REVOKE` / `GRANT` Summary (`public`, `anon`, `authenticated`, `service_role`) |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `public.is_firm_member(firm uuid)` | `000:48`, `140:14` | `''` | No `REVOKE`/`GRANT` in migrations (PostgreSQL default grants `EXECUTE` to `PUBLIC`, retained intentionally per `140:280-291` for RLS policies without `TO authenticated`; returns `false` when `auth.uid() IS NULL`). |
| 2 | `public.is_firm_admin(firm uuid)` | `000:68`, `140:38` | `''` | Same as above (default `PUBLIC` execute retained per `140:280-291`). |
| 3 | `public.has_client_access(client uuid)` | `000:92`, `140:63` | `''` | Same as above (default `PUBLIC` execute retained per `140:280-291`). |
| 4 | `public.is_client_owner(client uuid)` | `000:126`, `140:105` | `''` | Same as above (default `PUBLIC` execute retained per `140:280-291`). |
| 5 | `public.is_platform_admin()` | `000:148` | `''` | Same as above (default `PUBLIC` execute retained per `140:280-291`). |
| 6 | `public.prevent_audit_modification()` | `090:42` | `''` | `140:321`: `revoke all ... from public, anon;` (trigger function). |
| 7 | `public.audit_entity_change()` | `090:187` | `''` | `140:322`: `revoke all ... from public, anon;` (trigger function). |
| 8 | `public.check_client_archive_permission()` | `110:37` | `''` | `140:323`: `revoke all ... from public, anon;` (trigger function). |
| 9 | `public.create_firm_with_admin(firm_name text)` | `100:91` | `''` | `100:234` granted `authenticated, anon`; **`140:296-297`** revokes all from `public, anon, authenticated, service_role`, grants `EXECUTE` to `authenticated` only. |
| 10 | `public.create_client_invite(p_client_id uuid)` | `100:116` | `''` | `100:235` granted `authenticated, anon`; **`140:299-300`** revokes all from `public, anon, authenticated, service_role`, grants `EXECUTE` to `authenticated` only. |
| 11 | `public.peek_client_invite(p_token text)` | `100:150`, `140:240` | `''` | `100:236` granted `authenticated, anon`; **`140:302-303`** revokes all from `public, anon, authenticated, service_role`, grants `EXECUTE` to `authenticated, service_role`. |
| 12 | `public.accept_client_invite(p_token text)` | `100:186` | `''` | `100:237` granted `authenticated, anon`; **`140:305-306`** revokes all from `public, anon, authenticated, service_role`, grants `EXECUTE` to `authenticated` only. |
| 13 | `public.check_upload_quota(client_id_param uuid, n integer default 1)` | `120:16`, `140:135` | `''` | `120:235` granted `authenticated, anon`; **`140:308-309`** revokes all from `public, anon, authenticated, service_role`, grants `EXECUTE` to `authenticated` only. |
| 14 | `public.cleanup_stale_uploads(client_id_param uuid)` | `120:50`, `140:193` | `''` | `120:236` granted `authenticated, anon`; **`140:311-312`** revokes all from `public, anon, authenticated, service_role`, grants `EXECUTE` to `authenticated, service_role`. |
| 15 | `public.confirm_document_upload(document_id_param uuid)` | `120:82` | `''` | `120:237` granted `authenticated, anon`; **`140:314-315`** revokes all from `public, anon, authenticated, service_role`, grants `EXECUTE` to `authenticated` only. |
| 16 | `public.fail_document_upload(document_id_param uuid, reason text default '')` | `120:168` | `''` | `120:238` granted `authenticated, anon`; **`140:317-318`** revokes all from `public, anon, authenticated, service_role`, grants `EXECUTE` to `authenticated` only. |
| 17 | `public.claim_next_document()` | `130:95` | `''` | `130:524,528`: `REVOKE EXECUTE ... FROM public, anon, authenticated; GRANT EXECUTE ... TO service_role;`. |
| 18 | `public.complete_extraction(p_document_id uuid, p_payload jsonb)` | `130:155` | `''` | `130:525,529`: `REVOKE EXECUTE ... FROM public, anon, authenticated; GRANT EXECUTE ... TO service_role;`. |
| 19 | `public.fail_extraction(p_document_id uuid, p_reason text, p_retryable boolean DEFAULT false)` | `130:473` | `''` | `130:526,530`: `REVOKE EXECUTE ... FROM public, anon, authenticated; GRANT EXECUTE ... TO service_role;`. |
| 20 | `public.approve_invoice(p_invoice_id uuid, p_expected_version integer)` | `150:34` | `''` | `150:476-477`: `REVOKE EXECUTE ... FROM public, anon; GRANT EXECUTE ... TO authenticated, service_role;`. |
| 21 | `public.reject_invoice(p_invoice_id uuid, p_reason text)` | `150:137` | `''` | `150:479-480`: `REVOKE EXECUTE ... FROM public, anon; GRANT EXECUTE ... TO authenticated, service_role;`. |
| 22 | `public.save_invoice_edits(p_invoice_id uuid, p_patch jsonb, p_expected_version integer)` | `150:233` | `''` | `150:482-483`: `REVOKE EXECUTE ... FROM public, anon; GRANT EXECUTE ... TO authenticated, service_role;`. |
| 23 | `public.import_gstr2b_batch(p_client_id uuid, p_return_period_fp text, p_file_hash text, p_generated_on timestamptz, p_records jsonb, p_document_id uuid default null)` | `160:71` | `''` | `160:235-236`: `revoke all ... from public, anon; grant execute ... to authenticated, service_role;`. |
| 24 | `public.run_reconciliation(p_client_id uuid, p_period_fp text, p_import_id uuid default null, p_results jsonb default '[]'::jsonb, p_counts jsonb default '{}'::jsonb, p_total_itc_at_risk numeric default 0)` | `170:68` | `''` | `170:236-237`: `revoke execute on function public.run_reconciliation from public, anon; grant execute on function public.run_reconciliation to authenticated;` (`service_role` not explicitly granted). |
| 25 | `public.set_user_decision(p_result_id uuid, p_decision public.user_decision, p_notes text default null)` | `170:242` | `''` | `170:354-355`: `revoke execute on function public.set_user_decision from public, anon; grant execute on function public.set_user_decision to authenticated;` (`service_role` not explicitly granted). |

---

## 5. Verification of `20261101000140_security_fixes.sql`

`supabase/migrations/20261101000140_security_fixes.sql` (426 lines, 14,898 bytes) exists and implements 7 hardening sections. Verified in SQL (static inspection; runtime pgTAP execution **NOT RUN**):

1. **Helper Predicates Soft-Delete Enforcement (`140:14-129`):**
   - `public.is_firm_member(firm uuid)`: joins `public.firm_members fm` to `public.firms f`, enforcing `fm.deleted_at is null and f.deleted_at is null`.
   - `public.is_firm_admin(firm uuid)`: same, plus `fm.role = 'admin'`.
   - `public.has_client_access(client uuid)`: checks both `client_access` (requiring `ca.deleted_at is null and c.deleted_at is null and f.deleted_at is null`) and `firm_members` via `clients`+`firms` (requiring `c.deleted_at is null and f.deleted_at is null and fm.deleted_at is null`).
   - `public.is_client_owner(client uuid)`: checks `client_access` with `ca.role = 'owner'` and `ca.deleted_at is null and c.deleted_at is null and f.deleted_at is null`.
2. **Upload Quota & Stale Cleanup Authorization (`140:135-234`):**
   - `public.check_upload_quota(client_id_param uuid, n integer default 1)`: checks `auth.uid() is not null and (public.has_client_access(client_id_param) or public.is_platform_admin())`, raising SQLSTATE `42501` (`Access denied`) otherwise; returns `false` when `coalesce(n, 0) <= 0` or client/firm is missing or soft-deleted; enforces `<= 100` uploads per hour.
   - `public.cleanup_stale_uploads(client_id_param uuid)`: restricts execution to `auth.role() = 'service_role'`, `public.is_platform_admin()`, or an authenticated user with `client_id_param is not null and public.has_client_access(client_id_param)`, raising SQLSTATE `42501` otherwise (prevents `NULL` cross-tenant sweeps).
3. **Invite Lookup Hardening (`140:240-275`):**
   - `public.peek_client_invite(p_token text)`: returns `null` if `p_token is null or p_token = ''`, hashes `lower(p_token)` via `extensions.digest(..., 'sha256')`, joins `clients` (`c.firm_id = ci.firm_id`) and `firms`, and filters `ci.expires_at > clock_timestamp()`, `ci.accepted_at is null`, `ci.deleted_at is null`, `c.deleted_at is null`, and `f.deleted_at is null`.
4. **RPC & Trigger Execution Privilege Hardening (`140:295-324`):**
   - Revokes `ALL` from `public, anon, authenticated, service_role` on all 8 business RPCs from `100` and `120`.
   - Grants `EXECUTE` strictly to `authenticated` on `create_firm_with_admin`, `create_client_invite`, `accept_client_invite`, `check_upload_quota`, `confirm_document_upload`, and `fail_document_upload`.
   - Grants `EXECUTE` strictly to `authenticated, service_role` on `peek_client_invite` and `cleanup_stale_uploads`.
   - Revokes `ALL` from `public, anon` on trigger functions `prevent_audit_modification()`, `audit_entity_change()`, and `check_client_archive_permission()`.
   - Explicitly preserves `public` execution on the 5 RLS helper functions so `anon` queries against RLS policies return 0 rows rather than `42501`.
5. **`audit_events` INSERT Policy Hardening (`140:331-345`):**
   - Drops and recreates `"audit_events_insert"` to permit only `auth.role() = 'service_role'` OR `(auth.uid() is not null and actor_id = auth.uid() and (public.is_firm_member(firm_id) or public.is_platform_admin()))`, blocking `actor_id is null` or spoofed `actor_id` inserts from client sessions.
6. **Documents & Storage Delete Policy Updates (`140:352-408`):**
   - Drops and recreates `"documents_update"` on `public.documents` to allow `is_firm_member(firm_id) or is_client_owner(client_id) or is_platform_admin()`.
   - Drops and recreates `"documents_storage_delete"` on `storage.objects` requiring `bucket_id = 'documents'` and either `is_platform_admin()` or a strict 3-UUID `{firmId}/{clientId}/{docId}` path matching firm membership or active client ownership + uploader ownership (`owner = auth.uid()`, `owner_id = auth.uid()::text`, or matching `public.documents.uploaded_by = auth.uid()`).
7. **Storage Bucket Upload Limits & MIME Allowlist (`140:414-426`):**
   - Upserts `storage.buckets` (`id = 'documents'`) with `public = false`, `file_size_limit = 10485760` (10 MiB), and `allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']`.

---

## 6. Static SQL Observations Found During Inspection

Because `db:reset` and `db:test` were **NOT RUN**, the following SQL anomalies observed in files could not be tested against live PostgreSQL:

1. **`20261101000170_reconciliation.sql` (`run_reconciliation` & `set_user_decision`):**
   - Lines `212` and `339` insert `v_run_id::text` / `p_result_id::text` into `public.audit_events.entity_id`, which was defined as `uuid not null` in `20261101000090_audit_alerts.sql:15`. PostgreSQL does not provide an implicit assignment cast from `text` to `uuid`.
   - Lines `222` and `321` invoke `digest(..., 'sha256')` unqualified inside `SECURITY DEFINER` functions with `set search_path = ''` (unlike `extensions.digest(...)` in `100`/`140` or `sha256(...)` in `150`).
2. **`20261101000130_extraction.sql` (`extraction_cache`):**
   - Line `90` executes `GRANT SELECT ON public.extraction_cache TO anon, authenticated;` even though line `88` states the table should be inaccessible to `anon`/`authenticated` (RLS is enabled with 0 policies, so rows remain inaccessible via RLS, though table-level `SELECT` privilege is granted).
3. **`supabase/tests/rls_reconciliation.test.sql`:**
   - Line `75` fixture `INSERT INTO public.clients (id, firm_id, name, ...)` references a `name` column that does not exist on `public.clients` (`legal_name` and `trade_name` exist).
