# Documentation, Code Markers, QA Findings & Statutory Risk Audit Report

**Audit Target:** GST Saathi (`gst-saathi` / `GST-Sathi-main`)  
**Audit Lane:** Lane J (Docs & Risks Auditor)  
**Date:** November 11, 2026 (`HEAD`: `de7acda`)  
**Baseline Reference:** Re-audit against the November 7, 2026 audit snapshot and historical `docs/qa/*` baselines, reflecting hardening commits `2b2a1e5..de7acda` and live repository inspection.  
**Audited Scope:**
1. Documentation drift audit across all 14 project documentation files (`README.md`, `AGENTS.md`, `docs/*.md`, `docs/adr/*.md`).
2. Repository-wide code markers (`TODO`, `FIXME`, `XXX`, `HACK`), unimplemented stubs, adapter skeletons, schema/Zod divergence, and disconnected endpoints.
3. Status disposition of historical `docs/qa/*` findings (`FIXED`, `PARTIALLY FIXED`, `OPEN`) plus newly identified live security, RLS, runtime, CI, and accessibility risks.
4. Statutory compliance audit of `docs/RULES_TO_VERIFY.md` (`RULE-01` through `RULE-11`).

---

## Executive Summary & Delta Scorecard

A full end-to-end audit of documentation, database migrations (`000`–`120`), Next.js App Router code, domain schemas, CI configuration, scripts, and statutory checklists shows a sharply split picture: several prominent November 7 blockers were patched in commits `2b2a1e5..de7acda`, **but multiple newly uncovered critical database/RLS flaws, silent functional breakages in document deletion, pervasive documentation hallucinations introduced during the Nov 7 doc-sync commit (`9ebefdf`), and 100% unverified GST tax rules (`0/11` `UNVERIFIED`) remain unresolved.**

### Headline Findings

1. **Zero `TODO`/`FIXME`/`XXX` Comments, But Critical Runtime Stubs & a 404 Poller Endpoint:** `src/`, `supabase/`, `scripts/`, `.github/`, and `docs/` contain **0** `TODO`/`FIXME`/`XXX` markers (`HACK` appears only inside adversarial pgTAP tests). However, `enqueueExtraction` (`src/lib/uploads/enqueue.ts:8-15`) is a no-op stub leaving confirmed uploads permanently `'queued'`, all adapters in `src/lib/adapters/*` are offline/in-memory stubs, `GSTR-2B` and `Returns` tabs render `<ComingNext />` (`src/components/clients/DetailTabs.tsx:229-245`), and `useDocumentStatus.ts:203` points to a non-existent `/api/clients/[id]/documents` route (there are **0** Route Handlers in `src/app/`).
2. **Newly Discovered Critical Database & RLS Vulnerabilities:**
   - **Soft-Deleted Access Bypass (`supabase/migrations/20261101000000_base.sql:48-145`):** All four tenant RLS helpers (`is_firm_member`, `is_firm_admin`, `has_client_access`, `is_client_owner`) omit `deleted_at is null` checks on `firm_members`, `client_access`, and `clients`, allowing soft-deleted staff or revoked owners to retain full RLS access.
   - **Unauthenticated `anon` RPC DoS & Quota Probing (`supabase/migrations/20261101000120_uploads.sql:16-73,235-238`):** `check_upload_quota(uuid, int)` and `cleanup_stale_uploads(uuid)` perform zero `auth.uid()` or tenant membership checks and are granted `TO authenticated, anon`, permitting any anonymous caller to soft-delete unconfirmed client uploads (`> 1 hr`) or enumerate hourly upload counts for arbitrary `client_id`s. Additionally, `peek_client_invite` and write RPCs in migrations `100` and `120` over-grant `EXECUTE` to `anon`, and `peek_client_invite` omits `deleted_at is null` checks on joined `clients`/`firms` rows.
   - **Silent Upload Delete Failure & Broken Storage Cleanup (`20261101000020_documents.sql:76-86,176-188` vs `src/lib/uploads/actions.ts:422,512,585-592`):** `documents_update` excludes `is_client_owner(client_id)` and `actions.ts:585-592` omits `.select()` row-count verification—so shop owners deleting a bill via `deleteDocument` silently update **0 rows** yet receive `{ ok: true, data: { deleted: true } }`. Likewise, `documents_storage_delete` requires `is_firm_admin`, causing storage `.remove()` cleanup in `confirmUpload` and `discardUpload` to fail for staff and owners.
3. **Post-Nov-7 Doc Sync Introduced New Hallucinations (`9ebefdf`):** While `DATA_MODEL.md`, `DATA_MODEL.contract.md`, `RLS.md`, and `DECISIONS.md` were partially updated to add `client_invites`, `PaginatedClients.totalPages`, `reference_no` in `DATA_MODEL.md`, and `alerts_update`, serious drift remains across **all 14 project documents**. Most critically, `DATA_MODEL.md`, `DATA_MODEL.contract.md`, and `AUTH.md` invent non-existent `client_invites` columns (`invited_email`/`email`, `invited_phone`, `role`, `invited_by`, `revoked_at`), wrong `accept_client_invite` signatures/behavior, and wrong `RLS.md` client permissions (`is_client_owner` / `has_client_access` claimed where SQL restricts access to `is_firm_admin` / `is_firm_member`), alongside 14 broken local filesystem links (`file:///c:/Users/Mohit/...`) in `DECISIONS.md` and `UPLOADS.md`.
4. **Statutory GST Rules 100% `UNVERIFIED` (`0/11` CA Sign-Offs):** Every rule **`RULE-01` through `RULE-11`** in `docs/RULES_TO_VERIFY.md` remains **UNVERIFIED** with a blank CA sign-off block (lines `471-479`), internal contradictions (`RULE-03`, `RULE-08`), product scope contradiction (`RULE-06` vs `docs/PRODUCT_BRIEF.md:19`), unverified landing-page legal figures (`src/components/sections/Problem.tsx:5`), and `verified_by_ca = false` defaults in `20261101000080_rules.sql:22,38`.

### Nov 7 → Nov 11 Audit Delta Scorecard

| Audit Dimension | Nov 7 Baseline | Nov 11 Status | Risk Level | Delta Summary |
|---|---|---|---|---|
| **Code Markers (`TODO`/`FIXME`/`XXX`)** | 0 Found (+ 1 enqueue stub) | **PASS on markers / STUBS OPEN** | **HIGH** | 0 `TODO`/`FIXME`/`XXX`; `'HACK'` limited to pgTAP tests. Runtime stubs (`enqueue.ts`, `adapters/*`, `<ComingNext />`) + 404 poller fallback remain open. |
| **Packaging, Branding & Env Safety** | `mysterious-bose`, no license, `127.0.0.1` auto-mock | **FIXED** | Low | `2b2a1e5`, `7cdcd8e`, `40ace77` fixed `package.json`, `LICENSE`, `site.ts`, `.env.example`, `checkIsDemoMode()`, and `/login` preview card gating. |
| **Auth Security** | `SEC-AUTH-01`, `SEC-AUTH-02`, raw invite redirect | **PARTIALLY FIXED / NEW RISKS** | **HIGH** | `e27ef9c` fixed invite token format validation (`isValidInviteToken`). `SEC-AUTH-01` & `SEC-AUTH-02` remain **OPEN**; newly identified host-header trust (`forgot-password/actions.ts`), mutable `user_metadata` trust (`src/proxy.ts`), & unverified-invite OTP user creation (`invite/[token]/actions.ts`). |
| **Database RLS & Security** | `SEC-01/02/05` fixed; `SEC-03/04/06/07` open/partial | **CRITICAL NEW FLAWS FOUND** | **CRITICAL** | New findings: soft-deleted access bypass (`000_base.sql:48-145`), `anon` executable `cleanup_stale_uploads` / `check_upload_quota` (`120_uploads.sql`), and silent `deleteDocument` failure for owners (`020_documents.sql`). `SEC-03`/`04` partial; `SEC-06`/`07` open. |
| **Schema & Domain Completeness** | `GAP-01` through `GAP-08` flagged open | **3 SQL GAPS RESOLVED / 5+ OPEN** | **CRITICAL** | `reference_no` (`030:276`), `ims_action_at`/`ims_action_by` (`050:63-64`), and `buyer_name` (`070:94`) exist in SQL & domain schemas (still missing in docs). `GAP-01`–`04`, `GAP-08`, `ledger_mappings` (`GAP-07`), & Zod omissions remain **OPEN**. |
| **Documentation Sync (14 Docs)** | `client_invites` missing; `isDemoMode` omitted; ADR-001 stale | **SEVERE DRIFT / NEW HALLUCINATIONS** | **HIGH** | `9ebefdf` fixed `PaginatedClients.totalPages`, `alerts_update` doc note, ADR-001 role/route names, & added `client_invites`—but introduced phantom columns & wrong signatures/RLS matrix rows across `DATA_MODEL*`, `RLS.md`, `AUTH.md`, `CLIENTS.md`. |
| **Statutory GST Verification** | `0/11` signed (`PENDING REVIEW`) | **FAIL (0/11 `UNVERIFIED`)** | **CRITICAL** | All `RULE-01`–`RULE-11` remain **UNVERIFIED**. Internal contradictions found in `RULE-03`, `RULE-08`, and `RULE-06` vs `PRODUCT_BRIEF.md`. |
| **Next.js 16, CI & Accessibility** | Date trap fixed; missing skeletons/skip links; a11y advisories | **IMPROVED / GAPS REMAIN** | **MEDIUM** | Added skeletons/error boundaries (`1701e5e`), skip links & `connection()` (`app`/`portal` layouts), input ARIA on legal name/GSTIN, modal `Escape`. Layout-level `instant = false` still violates `NEXT16_DYNAMIC.md` Rule 4; CI still skips `test`, `check:schema`, `db:test`; modals still lack focus trap/restore. |

---

## Section 1: Complete 14-Document Stale Documentation Audit

Every project documentation file at the repository root and under `docs/` was audited line-by-line against `src/`, `supabase/migrations/`, `scripts/`, `.github/workflows/ci.yml`, `package.json`, and `next.config.ts`.

### 1.1 `README.md`
- **Documentation index omits 8 doc files (`README.md:52-57`):** Lists only `PRODUCT_BRIEF.md`, `PROMPT_PLAN.md`, `RULES_TO_VERIFY.md`, `DECISIONS.md`, and `AUTH.md`, omitting `CLIENTS.md`, `DATA_MODEL.md`, `DATA_MODEL.contract.md`, `NEXT16_DYNAMIC.md`, `RLS.md`, `UPLOADS.md`, `docs/adr/0001-supabase.md`, and `docs/qa/*`.
- **Scripts section omits operational scripts (`README.md:59-66`):** Omits `scripts/cleanup-uploads.mjs` (referenced in `package.json` CLI docs) and `scripts/smoke-test.mjs`, as well as fixture generators (`scripts/generate-fake-bills.mjs`, `scripts/seed-fixtures.mjs`).
- **Overstated runtime behavior (`README.md:205`):** Describes document upload as entering an active background extraction pipeline, whereas `src/lib/uploads/enqueue.ts:8-15` is a stub that leaves rows permanently in `'queued'` status.

### 1.2 `AGENTS.md`
- **Boilerplate only (`AGENTS.md:1-9`):** Contains solely the default Next.js generated notice pointing to `node_modules/next/dist/docs/` (`<!-- BEGIN:nextjs-agent-rules -->`), with zero repository architecture rules, tenant-isolation invariants, Next.js 16 constraints, Tailwind token mandates, or testing instructions.

### 1.3 `docs/AUTH.md` (Critical Drift)
- **Non-existent `client_invites` columns & wrong RPC contract (`docs/AUTH.md:369-387,467-494`):** Documents `client_invites` columns `email`, `role`, `invited_by`, and `revoked_at`, and claims `accept_client_invite(p_token_hash text)` returns `jsonb` and inserts an audit log row into `audit_events`. Actual `supabase/migrations/20261101000100_invites.sql:8-21,186-231` has `token_hash`, `created_by`, and `deleted_at` (no `email`, `role`, `invited_by`, or `revoked_at`), accepts plaintext `accept_client_invite(p_token text)`, returns `uuid`, and does **not** write to `audit_events`.
- **Hardcoded invite domain (`docs/AUTH.md:512`):** States invite URLs use `https://app.gstsaathi.in/invite/[rawToken]`, whereas `src/lib/clients/invite-actions.ts:87-88` constructs `${siteUrl}/invite/${rawToken}` from `NEXT_PUBLIC_SITE_URL` (emitting relative `/invite/...` if unset).
- **Undocumented & mischaracterized behavior (`docs/AUTH.md:552`):** Claims constant-time or randomized delay timing bounds on `/forgot-password`; `src/app/(auth)/forgot-password/actions.ts:13-62` contains no delay loop or timing equalization.
- **Entirely omits `isDemoMode` and `DEV_MOCK_SESSION`:** Gives no documentation of `checkIsDemoMode()` (`src/lib/env.ts:44-49`), `assertDemoMode()` (`src/lib/auth/dev-mock.ts`), or the bypass block in `src/proxy.ts:103-111` and `src/app/(auth)/login/page.tsx:66-92`.
- **Stale snippets & test count (`docs/AUTH.md:247,294,762`):** Code snippets contain `any` typing that fails `tsconfig`/`eslint` conventions, and line `762` cites `"40 test cases"` in `redirect.test.ts` (needs sync if tests grow; `auth` suites have expanded with `dev-mock.test.ts` and `invite.test.ts`).

### 1.4 `docs/DATA_MODEL.contract.md`
- **Phantom `client_invites` columns & omitted lifecycle columns (`docs/DATA_MODEL.contract.md:25-28`):** Lists `invited_email`, `invited_phone`, and `role` on `client_invites`—none of which exist in `20261101000100_invites.sql:8-21`—while omitting actual columns `accepted_by`, `updated_at`, and `deleted_at`.
- **Still omits `invoice_payments.reference_no` (`docs/DATA_MODEL.contract.md:39`):** Lists `invoice_payments(invoice_id,paid_on,amount,mode)` despite `reference_no` existing in `20261101000030_purchases.sql:276` and now appearing in `docs/DATA_MODEL.md:782` (meaning commit `9ebefdf` fixed `DATA_MODEL.md` but missed `DATA_MODEL.contract.md`).
- **Omits implemented SQL columns on GSTR-2B and Outward Sales:**
  - Lines `45-46` omit `gstr2b_records.ims_action_at` and `gstr2b_records.ims_action_by` (`20261101000050_gstr2b.sql:63-64`).
  - Lines `52-54` omit `sales_invoices.buyer_name` (`20261101000070_sales_returns.sql:94`).

### 1.5 `docs/DATA_MODEL.md`
- **Phantom columns in ERD & `client_invites` table (`docs/DATA_MODEL.md:247-259,626-632`):** Commit `9ebefdf` invented `invited_email`, `invited_phone`, and `role` in both the Mermaid ERD and the column table (`20261101000100_invites.sql:8-21` has none of these), and omitted `accepted_by`, `updated_at`, and `deleted_at` from the ERD block (`247-259`).
- **Omitted columns that DO exist in migrations (`20261101000050_gstr2b.sql` & `070_sales_returns.sql`):**
  - `docs/DATA_MODEL.md:833-853` omits `gstr2b_records.ims_action_at` and `ims_action_by` (`050:63-64`).
  - `docs/DATA_MODEL.md:920-941` omits `sales_invoices.buyer_name` (`070:94`).
  - Note: `invoice_payments.reference_no` WAS synced at `docs/DATA_MODEL.md:782`.
- **Wrong column nullability, defaults & constraints:**
  - `docs/DATA_MODEL.md:939` specifies `sales_invoices.status` default `'approved'`, whereas `20261101000070_sales_returns.sql:103` defaults to `'draft'` (mirroring a mismatch also present in `src/lib/domain/sales.ts:79`).
  - `docs/DATA_MODEL.md:681,824,978` mark `documents.uploaded_by`, `gstr2b_imports.imported_by`, and `return_drafts.created_by` as `not null`, whereas `020_documents.sql:19`, `050_gstr2b.sql:15`, and `070_sales_returns.sql:257` allow `null` with `on delete set null`.
- **Non-existent unique indexes & wrong trigger/rule claims:**
  - `docs/DATA_MODEL.md:739,828,854,943,1323-1333` document composite unique constraints/indexes on `invoices`, `gstr2b_imports`, `gstr2b_records`, `sales_invoices`, and a non-partial unique index on `return_periods` that **do not exist** in migrations `030`, `050`, or `070` (`070:191-193` is partial `where deleted_at is null`, and `invoices`/`sales_invoices` lack composite unique indexes entirely — see `GAP-08`).
  - `docs/DATA_MODEL.md:104-113` claims `invoices` RLS uses `has_client_access` and database triggers auto-populate `firm_id`; actual SQL (`030:124`) uses `is_client_owner(client_id)` and enforces firm integrity via composite foreign keys (`fk_*_client_firm`), not triggers.
  - `docs/DATA_MODEL.md:1379-1385` shows PostgreSQL `CREATE RULE` statements for `audit_events` immutability instead of the actual `BEFORE UPDATE OR DELETE` trigger `trg_audit_no_update_delete` (`090_audit_alerts.sql:55-59`).

### 1.6 `docs/RLS.md`
Although commit `9ebefdf` added `client_invites` to the matrix and clarified the `alerts_update` restriction (`docs/RLS.md:213,233`), `docs/RLS.md` still disagrees with actual SQL migrations in **8 substantive areas**:
- **`client_access` INSERT/UPDATE (`docs/RLS.md:212`):** Claims `is_firm_admin(firm_id) OR is_client_owner(client_id)` can insert/update grants; `20261101000010_tenancy.sql:233-274` restricts both strictly to `is_firm_admin(firm_id)` or `is_platform_admin()`.
- **`client_invites` notes vs policy (`docs/RLS.md:213`):** Notes say *"Firm members select/delete pending invites"*, contradicting the policy expression in the same row (`is_firm_admin(firm_id)`) and `100_invites.sql:51-84` / `110_client_support.sql:69-91`, where staff (`role = 'staff'`) are excluded.
- **`has_client_access` vs `is_client_owner` (`docs/RLS.md:215-228`):** Claims `has_client_access(client_id)` grants read (and sometimes write) access across `documents`, `suppliers`, `invoices`, `invoice_lines`, `invoice_payments`, `reconciliation_*`, `sales_*`, and `return_*`. Actual SQL (`020`, `030`, `060`, `070`) uses `is_client_owner(client_id)`—excluding `client_role = 'staff'`—and `050_gstr2b.sql:99,139` restricts `gstr2b_imports` and `gstr2b_records` **exclusively** to `is_firm_member`/`is_platform_admin` (zero client access).
- **Overstated client write permissions (`docs/RLS.md:216,217,219,225,226`):** Claims clients can INSERT/UPDATE `suppliers`, `invoices`, `invoice_payments`, and `sales_invoices`; actual migrations restrict INSERT and UPDATE on all four tables strictly to `is_firm_member`/`is_platform_admin` (`030:51,134,316`, `070:142`). (Clients only have UPDATE/DELETE on `sales_entries` if `is_client_owner`.)
- **`audit_events` INSERT (`docs/RLS.md:232,277`):** Claims `audit_events_insert` requires `actor_id = auth.uid()`; `090_audit_alerts.sql:77-89` also requires `is_firm_member(firm_id) or is_platform_admin()` and permits `actor_id is null` for system triggers.
- **Wrong trigger name (`docs/RLS.md:285-299`):** Names `trg_audit_events_immutable` and an incorrect trigger function name instead of `trg_audit_no_update_delete` / `prevent_audit_modification()` (`090_audit_alerts.sql:55-59`).
- **Storage path depth & upload role mismatch (`docs/RLS.md:311,351-373`):** Documents a 4-segment path `{firm_id}/{client_id}/{document_id}/{filename}`, `has_client_access`, and `AND is_firm_member` on storage INSERT; actual bucket paths use **3 segments** (`{firmId}/{clientId}/{documentId}` in `src/lib/uploads/paths.ts:48`), storage SQL regex checks only **2 UUIDs** on SELECT/INSERT (`020_documents.sql:112,136`) and **1 UUID** on UPDATE/DELETE (`020:160,184`), and INSERT permits `is_client_owner` (`020:140-146`).
- **Invalid pgTAP assertions (`docs/RLS.md:441-466`):** Example `throws_ok` calls use invalid 2-argument text signatures.

### 1.7 `docs/CLIENTS.md`
- **Non-existent component names (`docs/CLIENTS.md:15-16`):** References `OwnerAccessCard`, `InviteModal`, `ShareWhatsAppButton` (implemented as `src/components/clients/OwnerAccess.tsx`) and `ArchiveConfirmationDialog` / `RestoreConfirmationDialog` (implemented inside `src/components/clients/EditClientActions.tsx`).
- **Invite URL, RPC & revoke drift (`docs/CLIENTS.md:201,204-205,207`):** Hardcodes `https://app.gstsaathi.in/invite/[rawToken]`, cites wrong `accept_client_invite(p_token_hash)` + audit event logging, and claims revoking deletes the invite row whereas `revokeClientInviteAction` (`src/lib/clients/invite-actions.ts:146-150`) soft-deletes via `deleted_at`. (`PaginatedClients.totalPages` WAS synced at `docs/CLIENTS.md:101`.)

### 1.8 `docs/DECISIONS.md` & `docs/adr/0001-supabase.md`
- **`DECISIONS.md` TOC incomplete (`docs/DECISIONS.md:19-25`):** Table of contents stops at `ADR-0007` and omits `ADR-0008` (`docs/DECISIONS.md:713-833`). Notice that commit `9ebefdf` updated ADR-001 role/route names, fixing that earlier discrepancy.
- **ADR-0003 & ADR-0005 inaccuracies (`docs/DECISIONS.md:338,446,490,496,517`):** ADR-0003 (`338`) claims `clients` has `phone text UNIQUE` (absent from `010_tenancy.sql:27-44`); ADR-0005 repeats the `app.gstsaathi.in`, `p_token_hash`, and `audit_events` misstatements.
- **7 broken developer-machine links (`docs/DECISIONS.md:826-832`):** Hardcodes `file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/...` links inside ADR-0008.
- **`docs/adr/` missing ADR files:** Only `docs/adr/0001-supabase.md` exists; `ADR-0002` through `ADR-0008` have no standalone files.
- **`docs/adr/0001-supabase.md` inaccuracies (`57,66,68,97-99`):** Claims access helper functions are marked `STABLE` (none in `000_base.sql:48-164` specify `STABLE`); cites the 4-segment storage path and `has_client_access`; claims `firm_id` is enforced by an INSERT/UPDATE trigger rather than composite FKs; and claims a mandatory pgTAP CI gate whereas `.github/workflows/ci.yml:1-41` runs neither `db:test` nor `test` nor `check:schema`.

### 1.9 `docs/UPLOADS.md`
- **7 broken developer-machine links (`docs/UPLOADS.md:115,202,295,358,493,570,661`):** Points to `file:///c:/Users/Mohit/Documents/antigravity/mysterious-bose/...`.
- **Stale camera input attribute (`docs/UPLOADS.md:284,549`):** Documents `<input capture="environment">`; `src/components/uploads/UploadButton.tsx:28,82-93` intentionally omits `capture` so mobile OS users can choose gallery, files, or camera.
- **Outdated server action signatures (`docs/UPLOADS.md:614-639`):** Documents raw un-wrapped returns and `getDocumentPreviewUrl`; actual actions (`prepareUploads`, `confirmUpload`, `deleteDocument` in `src/lib/uploads/actions.ts`) return `ActionResult<T>`, and the preview URL generator is `createPreviewUrl` in `src/lib/uploads/queries.ts:180-218`.

### 1.10 `docs/NEXT16_DYNAMIC.md`
- **Config matches, architecture guidance violated (`docs/NEXT16_DYNAMIC.md:51,214` vs layouts):** `next.config.ts:5-6` matches `cacheComponents: true` and `partialPrefetching: true`. However:
  - `src/app/(app)/app/layout.tsx:8,20` and `src/app/(portal)/portal/layout.tsx:8,22` place `export const instant = false` and `await connection()` at the **root authenticated layout level**, blocking static shell prerendering across all child workspace/portal routes and violating Rule 4 (*"Push Dynamic Access Down"*, `docs/NEXT16_DYNAMIC.md:51`).
  - Line `214` documents `src/app/api/...` Route Handlers, which do not exist anywhere in `src/app/`.

### 1.11 `docs/PRODUCT_BRIEF.md`
- **E-Way bill scope contradiction (`docs/PRODUCT_BRIEF.md:19` vs `docs/RULES_TO_VERIFY.md:20,201-215`):** `PRODUCT_BRIEF.md` explicitly excludes E-Way bill generation from MVP scope, yet `RULES_TO_VERIFY.md` treats `RULE-06` (E-Way Bill thresholds) as an active statutory engine assumption requiring CA ratification.
- **Minimum viewport spec outdated (`docs/PRODUCT_BRIEF.md:27`):** Specifies `375px` minimum mobile width, while current responsive & accessibility baselines target `320px`.

### 1.12 `docs/PROMPT_PLAN.md`
- **Execution gap (Prompts `08–20` unbuilt):** `GSTR-2B` and `Returns` client tabs still render `<ComingNext />` (`src/components/clients/DetailTabs.tsx:229-245`), and no OCR, matching, Rule 37, or export workers exist.
- **Stale file paths & upload limit (`docs/PROMPT_PLAN.md`):** Planned path conventions (`src/types/gst.ts`, `Navbar.tsx`, `25 MB` upload limit at line `205`) diverge from actual `src/lib/domain/*`, `Header.tsx`, and the implemented **10 MB** limit (`src/lib/uploads/limits.ts:6`).

### 1.13 `docs/RULES_TO_VERIFY.md`
- **100% Pending Review (`docs/RULES_TO_VERIFY.md:15-25,471-479`):** All 11 rules remain `PENDING REVIEW` with a completely blank CA sign-off block.
- **Internal contradictions:**
  - `RULE-03` summary (`17`) states *"4820 exercise books vs account registers (18% vs 12%)"* (inverted), contradicting lines `117-118` (*Exercise books: 12%/18%; Registers/notebooks: 18%*).
  - `RULE-08` summary (`22`) states *"37 official 2-digit codes (01-38, 97, 99)"*, whereas the master table (`271-312`) and `src/lib/gst/state-codes.ts:11-52` contain **40** codes (`01`–`38`, `97`, `99`).

---

## Section 2: Code Markers (`TODO`/`FIXME`/`XXX`), Runtime Stubs & Incomplete Subsystems

### 2.1 Exact Marker Scan (`src/`, `supabase/`, `scripts/`, `.github/`, `docs/`)
- **`TODO` / `FIXME` / `XXX` Matches:** **0 files, 0 occurrences.**
- **Benign Substring False Positives:** `ToDo` inside `mapRowToDocumentListItem` (`src/lib/uploads/queries.ts`) case-insensitively matches `todo`.
- **`HACK` Matches:** **4 occurrences across 2 pgTAP SQL test files only** (`supabase/tests/rls_tenancy_documents_purchases.test.sql:476` `'HACK-01'` and `supabase/tests/rls_rules_audit_storage.test.sql:537,577,584` `'.../doc_hack/hack.pdf'`), all benign adversarial security test fixtures.

### 2.2 Incomplete Runtime Stubs, Adapter Skeletons & Disconnected Endpoints

| Component / Artifact | Location | Current Reality & Operational Risk |
|---|---|---|
| **Extraction Queue Enqueue Stub** | `src/lib/uploads/enqueue.ts:8-15` | Returns `{ queued: true, documentId }` immediately without enqueuing any background worker, Edge Function, or cron job. Confirmed bills remain stuck in `'queued'` indefinitely. |
| **Non-Existent Document Polling API Endpoint** | `src/lib/uploads/client/useDocumentStatus.ts:194-215` + `src/components/uploads/DocumentList.tsx:168-170` | `DocumentList` passes `refreshAction: () => router.refresh()`, causing a full Next.js RSC refresh every **5 seconds** (`POLLING_INTERVAL_MS = 5000`) forever while any uploaded doc stays `'uploaded'`/`'queued'`. Worse, `useDocumentStatus`'s default `fetch` path (`203`) calls `GET /api/clients/${clientId}/documents`, which **404s** because **zero** Route Handlers (`route.ts`) exist under `src/app/`. |
| **Offline Adapter Skeletons (5 Modules)** | `src/lib/adapters/{index.ts, bill-source.ts, gstin-verifier.ts, gstr2b-source.ts, notifier.ts, storage.ts}` | All 5 production integration adapters are unimplemented or local/in-memory stubs (`OfflineGstinVerifierAdapter.checkFilingStatus` always returns `'unknown'`; GSTN, WhatsApp/Email notifier, and storage adapters have no live providers). |
| **Accountant Detail Coming-Soon Tabs** | `src/components/clients/DetailTabs.tsx:229-245` | `GSTR-2B` (`tabpanel-gstr2b`) and `Returns` (`tabpanel-returns`) render static `<ComingNext />` placeholders. |
| **Zod Domain Schema Drift Masked by `check:schema`** | `src/lib/domain/{sales.ts, returns.ts, audit.ts, documents.ts, extraction.ts}` vs `scripts/check-schema-sync.mjs:152-186` | `scripts/check-schema-sync.mjs` checks **table names only**, masking real column/default mismatches:<br>• `salesInvoiceSchema` (`sales.ts:79`) defaults `status` to `'approved'`, while `070_sales_returns.sql:103` defaults to `'draft'`; both `salesEntrySchema` & `salesInvoiceSchema` omit `deleted_at`.<br>• `returnPeriodSchema` & `returnDraftSchema` (`returns.ts:24-36,57-66`) omit `deleted_at` (`returnDraftSchema` also omits `updated_at`) and require non-null `created_by` (`070:257` is nullable `on delete set null`).<br>• `alertSchema` (`audit.ts:54-66`) omits `deleted_at`.<br>• `documentSchema` (`documents.ts:81`) requires non-null `uploaded_by` (`020:19` is nullable).<br>• `extractionFieldSchema` (`extraction.ts:44-58`) requires non-null `model_version` (`040:20` is nullable) and omits `updated_at`/`deleted_at`. |
| **Direct TS Import from ESM Script + Embedded Demo Key Fallbacks** | `scripts/cleanup-uploads.mjs:19`; `src/lib/uploads/cleanup.ts:47-55`; `scripts/{smoke-test,dev-invite,dev-upload,seed-clients}.mjs` | `cleanup-uploads.mjs` directly imports `../src/lib/uploads/cleanup.ts` from a `.mjs` file (fails in standard Node ESM without a TS loader). Developer scripts and `cleanup.ts` embed the local Supabase `supabase-demo` JWT service-role fallback (`eyJ...`); while harmless for local Docker, relying on a hardcoded fallback in `src/lib/uploads/cleanup.ts` creates operational danger if ever executed without `SUPABASE_SERVICE_ROLE_KEY`. |
| **Silent Relative Invite URL Fallback** | `src/lib/clients/invite-actions.ts:87-88` | Uses `(process.env.NEXT_PUBLIC_SITE_URL \|\| '').replace(...)` without falling back to `siteConfig.url`, producing unusable relative `/invite/...` links for WhatsApp sharing if `NEXT_PUBLIC_SITE_URL` is unset. |

---

## Section 3: Historical `docs/qa/*` Disposition & Newly Discovered Live Risks

### 3.1 Disposition of Historical `docs/qa/*` Findings

| Historical ID / Source | Summary of Historical Finding | Nov 11 Status | Verification Evidence |
|---|---|---|---|
| **Prod Demo Trap & `/login` Preview Card** (`hardening-security.md`, Nov 7 baseline) | `127.0.0.1` auto-enabled `isDemoMode`; `/login` exposed "Dev UI/UX Preview" unconditionally. | **FIXED** | Commit `40ace77`: `src/lib/env.ts:44-49` requires `NODE_ENV !== 'production' && NEXT_PUBLIC_DEMO_MODE === 'true'`; `src/app/(auth)/login/page.tsx:66-92` gates preview card on `env.isDemoMode`. |
| **Invite Token Injection / Open Redirect** (`AUDIT_SUMMARY.md` #4) | Raw `formData.get('token')` interpolated directly into `redirect()`. | **FIXED** | Commit `e27ef9c`: `src/lib/auth/invite-token.ts` + `src/app/(auth)/invite/[token]/actions.ts:17,59,100,127` enforce `isValidInviteToken(token)` (`/^[0-9a-f]{64}$/i`). |
| **Branding, Legal Links, License, Error/Loading UX** (`AUDIT_SUMMARY.md`) | `mysterious-bose` pkg name, no `LICENSE`, `hello@example.com`, missing `/app`/`/portal` `loading.tsx`/`error.tsx`/skip links. | **FIXED** | Commits `2b2a1e5`, `7cdcd8e`, `1701e5e`: MIT `LICENSE`, `"gst-saathi"`, `support@gstsaathi.in`, loading/error boundaries, skip links in `(app)/app/layout.tsx:32-37` & `(portal)/portal/layout.tsx:32-37`. |
| **SEC-AUTH-01** (`auth-security.md`) | Account enumeration on `/signup`: forwards raw `authError.message` (`"User already registered"`) and `rpcError.message`. | **OPEN** | `src/app/(auth)/signup/actions.ts:155-160,210-213` still return `authError.message` and `rpcError.message` verbatim to the client. |
| **SEC-AUTH-02** (`auth-security.md`) | Duplicate `getValidRedirect` in `login/actions.ts` lacks `[\r\n\0]` control-char regex from `@/lib/auth/redirect.ts` (and `resolveDestination` falls back to `/app` even for unmapped users). | **OPEN** | `src/app/(auth)/login/actions.ts:19-39,86` still defines local `getValidRedirect` and returns `'/app'` as default fallback. |
| **SEC-01, SEC-02, SEC-05** (`db-security.md`) | Cross-firm `client_access` insert, `audit_events` cross-firm insert spoofing, and admin `rule_snapshots` mutation. | **FIXED** | Enforced in `010_tenancy.sql:62,233-290` (`fk_client_access_client_firm`), `090_audit_alerts.sql:77-89`, and `080_rules.sql:86` (strictly append-only). |
| **SEC-03** (`db-security.md`) | Missing composite FKs `(client_id, firm_id)` on denormalized tables. | **PARTIALLY FIXED** | Added on `firm_members`, `client_access`, `documents`, `suppliers`, `invoices`, `gstr2b_imports`, `reconciliation_runs`, `sales_entries`, `sales_invoices`, `return_periods`, `alerts`, `client_invites`. Child tables without `firm_id` (`invoice_lines`, `invoice_payments`, `extraction_fields`, `gstr2b_records`, `reconciliation_results`, `return_drafts`) inherit via parent FK. |
| **SEC-04** (`db-security.md`) | Storage path regex omits `{document_id}` segment and lacks full path validation. | **PARTIALLY FIXED** | `020_documents.sql:112,136` SELECT/INSERT validate 2 UUIDs + `c.firm_id`, still omitting the 3rd UUID (`document_id`); `020:160,184` UPDATE/DELETE only check 1 UUID (`firm_id` prefix). |
| **SEC-06** (`db-security.md`) | `alerts_update` blocks client owners from dismissing/updating alerts. | **OPEN (Behavior) / DOC SYNCED** | `090_audit_alerts.sql:161-172` still restricts `alerts_update` to `is_firm_member`/`is_platform_admin`. Commit `9ebefdf` updated `RLS.md:233` to match SQL, leaving owner dismissal UX unimplemented. |
| **SEC-07** (`db-security.md`) | `firms_insert` allows orphaned firm insert without `firm_members` trigger. | **OPEN** | `010_tenancy.sql:115-121` allows direct insert by any authenticated user; app works around it via `create_firm_with_admin` RPC (`100_invites.sql:91-113`). |
| **GAP-01, GAP-02, GAP-03, GAP-04, GAP-08** (`db-completeness.md`) | No `sales_invoice_lines` (GSTR-1 Table 12 blocker); no Rule 42/43 credit categories; no `pmt06`/`iff` in `return_type`; no `reversed`/`reclaimed` in `itc_state`; no composite unique index on `(client_id, invoice_no_norm, period_fp)` or `sales_invoices`. | **OPEN** | Unchanged in `000_base.sql:16,26`, `030_purchases.sql`, `070_sales_returns.sql`. |
| **GAP-05** (`db-completeness.md`) | `invoice_payments.reference_no` missing from SQL / contract. | **PARTIALLY FIXED** | **Present in SQL (`030_purchases.sql:276`), domain (`purchases.ts`), and `DATA_MODEL.md:782`; STILL MISSING in `docs/DATA_MODEL.contract.md:39`.** |
| **GAP-06** (`db-completeness.md`) | `gstr2b_records.ims_action_at` & `ims_action_by` missing. | **FIXED IN SQL & DOMAIN** | **Present in `050_gstr2b.sql:63-64` and `domain/gstr2b.ts`; still undocumented in `DATA_MODEL.md:833-853` & `DATA_MODEL.contract.md:45-46`.** |
| **GAP-07** (`db-completeness.md`) | Missing `sales_invoices.buyer_name` & `ledger_mappings` table. | **PARTIALLY FIXED** | **`buyer_name` IS present in `070_sales_returns.sql:94` & `domain/sales.ts:70`** (undocumented in `DATA_MODEL*`); **`ledger_mappings` table remains OPEN (missing).** |
| **Database Hygiene & pgTAP Flaws** (`db-hygiene.md`, `db-tests-review.md`) | Missing `IF NOT EXISTS`/drop guards in migrations `010`–`080`; 10 redundant B-tree indexes & 7 unindexed actor FKs; vacuous joined assertions (Tests 14 & 16); untested `rule_snapshots` immutability. | **OPEN** | Migrations `010`–`080` and pgTAP test files unchanged (`db:test` not executable in local Windows environment without Docker). |
| **Upload Reliability Infrastructure** (`uploads-reliability.md`) | `cleanup_stale_uploads` has no scheduled cron; soft-delete retains files in `storage.objects` with no retention purge worker. | **OPEN** | No scheduler/cron route exists in `src/app/` or Supabase cron SQL; physical storage pruning unimplemented. |
| **Modal `Escape` & Input `aria-*`** (`clients-a11y.md`, `uploads-a11y.md`) | Advisories recommending `aria-invalid`/`aria-describedby` on client form inputs and `Escape` close on modals. | **MOSTLY FIXED** | Verified fixed in `ClientFormFields.tsx:197-198,237-238` (`legal_name`, `gstin`), `EditClientActions.tsx:25-34`, and `DocumentList.tsx:143-153`. Residual modal/mobile advisories tracked in Section 3.3 below. |

---

### 3.2 Newly Discovered Live Security, RLS, Authorization & Runtime Risks

These vulnerabilities were **not flagged** in the Nov 7 `audit-risks.md` or earlier Oct/Nov QA reviews (including `uploads-security.md`, which previously rated uploads "Exemplary"):

1. **[CRITICAL] Soft-Deleted Memberships & Clients Bypass RLS Helpers (`supabase/migrations/20261101000000_base.sql:48-145`)**
   - `is_firm_member`, `is_firm_admin`, `has_client_access`, and `is_client_owner` query `public.firm_members`, `public.client_access`, and `public.clients` **without `deleted_at is null` filters**.
   - **Impact:** A removed CA staff member (`firm_members.deleted_at IS NOT NULL`) or a revoked SME client owner (`client_access.deleted_at IS NOT NULL`) continues to pass PostgreSQL RLS checks on all tenant tables and storage buckets until the row is hard-deleted. Access to soft-deleted `clients` also stays open to stale grants.

2. **[CRITICAL] Unauthenticated `anon` RPC Execution: Cross-Tenant Upload Deletion & Quota Probing (`supabase/migrations/20261101000120_uploads.sql:16-73,235-238`)**
   - Both `public.check_upload_quota(uuid, int)` (`security definer`) and `public.cleanup_stale_uploads(uuid)` (`security definer`) have **no `auth.uid()` check and no firm/client authorization check**, yet lines `235-236` execute `grant execute ... to authenticated, anon;`.
   - **Impact:** Any unauthenticated PostgREST client (`anon` key, exposed in browser JS) or unrelated tenant user can:
     1. Repeatedly invoke `cleanup_stale_uploads(target_client_uuid)` to soft-delete legitimate in-flight `'uploaded'` rows older than 1 hour across every tenant (**cross-tenant data integrity / DoS attack**).
     2. Probe `check_upload_quota(target_client_uuid, n)` with varying `n` to extract any client's exact hourly bill upload activity (**multi-tenant side-channel enumeration**).
   - **Over-broad `anon` Grants (`100_invites.sql:150-183,234-237` & `120_uploads.sql:237-238`):** Authenticated-only RPCs (`create_firm_with_admin`, `create_client_invite`, `accept_client_invite`, `confirm_document_upload`, `fail_document_upload`) are also unnecessarily granted to `anon`. Additionally, `peek_client_invite` (`100_invites.sql:173-179`) does not filter `c.deleted_at is null and f.deleted_at is null`, exposing firm/client names for archived or deleted tenants when a pending invite token exists.

3. **[HIGH] Shop Owner `deleteDocument` Fails Silently & Returns Fake Success; Storage Cleanup Fails for Staff/Owners (`supabase/migrations/20261101000020_documents.sql:76-86,176-188` vs `src/lib/uploads/actions.ts:422,512,523-529,585-592`)**
   - `documents_update` RLS (`020_documents.sql:76-86`) permits updates only for `is_firm_member(firm_id) or is_platform_admin()`—**excluding `is_client_owner(client_id)`**.
   - Yet `deleteDocument` (`src/lib/uploads/actions.ts:578-599`) explicitly permits `isClientOwner`, runs `.update({ deleted_at: ... }).eq('id', cleanDocId)` without `.select('id').single()`, and checks only `if (updateError)`. In PostgreSQL RLS, updating 0 permitted rows succeeds with `error = null`, so the client owner receives `{ ok: true, data: { deleted: true } }`, the UI hides/thinks it succeeded, and the database row **remains undeleted**.
   - Similarly, `documents_storage_delete` (`020_documents.sql:176-188`) requires `is_firm_admin`, causing best-effort `supabase.storage.from(STORAGE_BUCKET).remove([doc.storage_path])` calls inside `confirmUpload` (`actions.ts:422` when magic bytes fail) and `discardUpload` (`actions.ts:512`) to fail silently for firm staff and client owners, leaving invalid/orphaned binaries in private Storage. Moreover, `discardUpload` (`actions.ts:524-529`) only attempts DB soft-deletion `if (isFirmMember)`.

4. **[MEDIUM-HIGH] Auth & Edge Proxy Trust Weaknesses**
   - **Mutable `user_metadata` Trusted in Edge Proxy (`src/proxy.ts:72-99`):** Reads `user.app_metadata?.firm || user.user_metadata?.firm`, `.clients`, and `.home` directly to construct `session` without calling `getSessionContext(supabase)`. If `user_metadata` contains firm/client claims (modifiable via Supabase Auth user update APIs unless locked down), proxy routing trusts attacker-writable metadata for SSR page routing (`getSessionContext` and RLS protect DB reads, but stale/forged proxy UI routing can misroute or leak shell metadata).
   - **Host/`origin` Header Injection in Password Reset Email Link (`src/app/(auth)/forgot-password/actions.ts:32-39,48-50`):** Constructs `redirectTo` directly from untrusted HTTP `origin`, `host`, or `x-forwarded-host` headers without allowlist validation against `NEXT_PUBLIC_SITE_URL` / `siteConfig.url`, enabling poisoned password-reset links if Supabase redirect URL allowlists are overly permissive.
   - **Unverified Invite Token Triggers `shouldCreateUser: true` + Raw Auth Error Leakage (`src/app/(auth)/invite/[token]/actions.ts:17-38,72-87`):** `sendInviteOtp` only validates that `token` is 64 hex chars (`isValidInviteToken`)—it never checks `peek_client_invite` first—allowing anyone to supply an arbitrary 64-char hex URL (`/invite/aaaa...`) and call `signInWithOtp(..., { shouldCreateUser: true })` to create junk accounts / spam OTP emails. Additionally, `sendInviteOtp` and `verifyAndAcceptInvite` return raw `error.message` / `otpError.message` / `rpcError.message`.

5. **[MEDIUM] Runtime Reliability, Build & CI Gaps**
   - **Unhandled DB Error / Missing Demo Fallback in `ClientBillsPage` (`src/app/(app)/app/clients/[id]/bills/page.tsx:52-58`):** Directly queries `supabase.from('clients').select('*')` without `isDemoMode` branching or `try/catch`, unlike `ClientDetailPage` (`src/app/(app)/app/clients/[id]/page.tsx:42-60`).
   - **CI Workflow Misses Critical Verification Gates (`.github/workflows/ci.yml:31-41`):** Runs `lint`, `typecheck`, `check-tokens`, and `build`, but **does not run** `npm test` (Vitest), `npm run check:schema`, or `npm run db:test` (pgTAP), allowing test, schema-sync, and RLS regressions to merge cleanly.
   - **Layout-Level Dynamic Bailout (`src/app/(app)/app/layout.tsx:8,20` & `src/app/(portal)/portal/layout.tsx:8,22`):** Forces `instant = false` and `await connection()` at layout boundaries rather than leaf dynamic components, bypassing PPR shell caching on workspace routes.

---

### 3.3 Remaining Accessibility & UX Advisories (Verified Against Live Code)

| Surface | Verified File & Line | Status & Defect Detail |
|---|---|---|
| **Modal Focus Management & Backdrop Close** | `src/components/uploads/DocumentList.tsx:586-643`<br>`src/components/clients/EditClientActions.tsx:121-157` | Both dialogs **now handle `Escape`** (`DocumentList.tsx:143-153`, `EditClientActions.tsx:25-34`), resolving the prior Nov baseline advisory. However, **neither dialog** moves initial focus into the modal on open, traps `Tab`/`Shift+Tab` inside the modal, restores focus to the trigger button on close, or closes on backdrop click. |
| **Checkbox Group Error Programmatic Association** | `src/components/clients/ClientFormFields.tsx:336-376` | `legal_name` (`197-198`) and `gstin` (`237-238`) **now bind `aria-invalid` and `aria-describedby`**. However, the required *"Supply types"* checkbox group error (`fieldErrors.sells` at lines `373-375`) is plain `<p>` text without an `id` or `aria-describedby` / `role="alert"`. |
| **Mobile Card Heading Level Skip** | `src/components/uploads/DocumentList.tsx:517-522` | Mobile document cards render document filenames inside `<h4>` while parent section is `<h2>` (`100_bills` / `DocumentList` without intervening `<h3>`), violating strict sequential heading hierarchy. |
| **Filter Chip Counts Ignore Selected Month** | `src/components/uploads/DocumentList.tsx:328-330` | Status filter pill counts display all-month totals (`liveStatusCounts` / `initialStatusCounts`), confusing users when filtering by a specific `selectedMonth`. |
| **Skip Navigation Missing on Public/Auth Routes** | `src/app/(auth)/**`, `src/app/privacy/page.tsx`, `src/app/terms/page.tsx` | Authenticated `/app` and `/portal` layouts now include skip links (`#main-content`, `#portal-main`), and landing page `/` has one, but `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/invite/[token]`, `/no-access`, `/terms`, and `/privacy` lack skip links. |

---

## Section 4: Statutory GST Rules Verification Audit (`docs/RULES_TO_VERIFY.md`)

**Overall Statutory Verdict:** **CRITICAL FAIL — 0 of 11 Rules Verified (`100%` `UNVERIFIED`)**.

No Chartered Accountant or Tax Advocate has reviewed, amended, or signed `docs/RULES_TO_VERIFY.md`. Lines `15-25` mark every rule `PENDING REVIEW`, and the formal Legal Sign-Off Table (`docs/RULES_TO_VERIFY.md:471-479`) is entirely blank. Unverified rule figures (`₹50 a day`, `18% a year`, `14th`) are already displayed publicly on the landing page (`src/components/sections/Problem.tsx:5-19`), flagged by an inline warning comment:
> `// Figures to be re-verified (see docs/RULES_TO_VERIFY.md)` (`src/components/sections/Problem.tsx:5`)

In PostgreSQL, `gst_rate_rules.verified_by_ca` and `rule_params.verified_by_ca` default to `false` (`20261101000080_rules.sql:22,38`), and zero verified rules are seeded.

### 4.1 Per-Rule Statutory Verification Matrix (`RULE-01` through `RULE-11`)

| Rule ID | Domain & Statutory Basis | Verification Verdict | Current Documented / Code Assumption | Critical Unresolved Legal & Spec Defects |
|---|---|:---:|---|---|
| **RULE-01** | GST Registration Thresholds (Sec 22 & 24 CGST Act; Notif. 10/2019-CT) | **UNVERIFIED** | ₹40L exclusive goods; ₹20L mixed/services; ₹10L/₹20L special category states | Unconfirmed whether minor auxiliary shop services (photocopying, spiral binding) forfeit ₹40L threshold, how exempt bank/FD interest enters aggregate turnover, and Section 24 e-commerce operator triggers. |
| **RULE-02** | Late-Fee Caps & Interest (Sec 47 & 50 CGST Act; Notif. 19/2021 & 20/2021-CT) | **UNVERIFIED** | Tiered caps (₹500 / ₹2,000 / ₹5,000 / ₹10,000); 18% p.a. on net cash liability | No CA sign-off on Table 5.1 late-fee automation vs manual override, zero/nil return late-fee waivers, or strict Table 6.1 net-cash-only Section 50 proviso enforcement. Also displayed unverified in `Problem.tsx:8-13`. |
| **RULE-03** | Stationery, Books & Paper Tax Rates (HSN 4901, 4820, 9608, 9609; Notif. 01/2017-CT) | **UNVERIFIED** | 4901 Nil; 4820 exercise books vs registers; pens 18%; pencils 12% | **Direct Internal Contradiction:** Summary matrix (`17`) lists exercise books vs registers as `18% vs 12%`, whereas body text (`117-118`) lists exercise books `12% / 18%` and registers `18%`. Unresolved OCR ambiguity between 4820 20 00 vs 4820 10 00 and bundled "Student Kits" composite/mixed supply rules (Sec 8). |
| **RULE-04** | QRMP Scheme & Composition Due Dates (Sec 10 & 39; Rule 61A; PMT-06, CMP-08) | **UNVERIFIED** | PMT-06 by 25th; quarterly GSTR-1 by 13th; GSTR-3B 22nd/24th; CMP-08 18th | **Schema Blocker (`GAP-03`):** `return_type` enum lacks `'pmt06'` and `'iff'`. No CA confirmation on Fixed Sum (35%) vs Self-Assessment guidance or holiday due-date extensions. |
| **RULE-05** | 180-Day ITC Reversal (2nd Proviso Sec 16(2); Rule 37 CGST) | **UNVERIFIED** | Reverse unpaid supplier bills after 180 days from invoice date in Table 4(B)(2) + 18% interest | **Schema Blocker (`GAP-04`):** `itc_state` lacks `'reversed'` / `'reclaimed'`. Unconfirmed clock origin (`invoice_date` vs `goods_received_date`) and partial-payment / retention-money / credit-note proportional rules. |
| **RULE-06** | E-Way Bill Consignment Thresholds (Sec 68; Rule 138; State SGST Notifications) | **UNVERIFIED** | ₹50,000 inter-state; ₹1,00,000 Maharashtra intra-state; city rules | **Scope Contradiction:** `docs/PRODUCT_BRIEF.md:19` explicitly places E-Way bills **out of MVP scope**, yet `RULE-06` tracks state-specific thresholds without scope reconciliation or CA verification. |
| **RULE-07** | IMS & GSTR-2B Recompute Cycle (GSTN IMS Advisory Oct/Nov 2024; Rule 60(7)) | **UNVERIFIED** | Actions <= 13th auto-flow to 14th GSTR-2B; actions >= 14th require manual recompute | Unverified recompute warning workflow, deemed-acceptance cutoff handling, and outdated GSTR-2B JSON staleness detection (even though SQL `050:63-64` now stores `ims_action_at`). |
| **RULE-08** | Official GSTN State Codes & Staggering (Sec 25; Rule 8; Notif. 82/2020-CT) | **UNVERIFIED** | Staggered Category 1 (22nd) vs Category 2 (24th); legacy codes `25`/`28` | **Internal Count Contradiction:** Summary row (`22`) states *"37 official 2-digit codes"*, while the master table (`271-312`) and `src/lib/gst/state-codes.ts:11-52` define **40** codes (`01`–`38`, `97`, `99`). Unverified reconciliation rules for Code `25`->`26` invoices and Category assignment validation. |
| **RULE-09** | AATO Bands & Thresholds (Sec 10, 22, 44; Notif. 10/2019 & 78/2020-CT) | **UNVERIFIED** | Bands `<40L`, `40L–1.5Cr`, `1.5Cr–5Cr`, `>5Cr`; e-invoicing & 6-digit HSN >₹5Cr | Unconfirmed scheme lockout when selecting `above_5cr` (Composition/QRMP ineligibility) and 4-digit vs 6-digit HSN enforcement rules on GSTR-1 Table 12 (**blocked by `GAP-01`**). |
| **RULE-10** | Statutory GST Schemes (Regular, QRMP, Composition) (Sec 10, 39; Circular 143/13/2020) | **UNVERIFIED** | Regular monthly vs QRMP vs Composition (1% turnover tax, zero ITC) | Unconfirmed hard-block validation when a Composition client records inter-state outward sales, and expense-costing treatment of purchase GST for Composition taxpayers. |
| **RULE-11** | Place of Supply & Supply Classification (Sec 7, 8, 10 IGST Act; UTGST Act) | **UNVERIFIED** | GSTIN state prefix -> intra-state (CGST+SGST/UTGST) vs inter-state (IGST) | Unconfirmed exception handling for Section 10/12 Place of Supply overrides (bill-to/ship-to, immovable property), UTGST (`tax_type: 'utgst'` vs `"state_ut_tax"` export mapping), and over-the-counter B2C cash sales. |

### 4.2 Statutory & Regulatory Liability Exposure
- **CGST Act Sections 73, 74 & 50:** Erroneous HSN classifications (`RULE-03`) or missing Rule 42/37 reversals (`GAP-02`, `GAP-04`, `RULE-05`) trigger back-tax demands with **18% p.a.** interest and **10%–100%** penalties.
- **CGST Act Section 77 / IGST Act Section 19:** Misclassifying Intra- vs Inter-state supplies (`RULE-11`) forces taxpayers to pay the correct tax head in cash first and lock working capital in multi-month refund claims.
- **CGST Act Section 122 & Section 132:** Automated wrongful ITC claims exceeding statutory thresholds or missed Section 22/24 registration triggers (`RULE-01`) carry monetary penalties (₹10,000 or 100% tax) and, above ₹500 Lakhs, cognizable prosecution risk under Section 132.
- **ICAI Professional Liability:** Chartered Accountants filing GSTR-1/3B drafts generated without GSTR-1 Table 12 HSN summaries (`GAP-01`) or CA-signed rule parameters risk professional misconduct proceedings under the Chartered Accountants Act, 1949.

---

## Section 5: Prioritized Remediation Roadmap

### Priority 1 — Immediate Critical Database, RLS & Security Fixes (Migration 130 + Actions)
1. **Fix Soft-Delete Bypass in RLS Helpers (`000_base.sql:48-145`):** Update `is_firm_member`, `is_firm_admin`, `has_client_access`, and `is_client_owner` in a new migration to add `deleted_at is null` checks on `firm_members`, `client_access`, and `clients`.
2. **Lock Down `anon` RPC Grants & Authorize Upload RPCs (`120_uploads.sql`, `100_invites.sql`):**
   - `REVOKE EXECUTE ... FROM anon` on `create_firm_with_admin`, `create_client_invite`, `accept_client_invite`, `confirm_document_upload`, `fail_document_upload`, `check_upload_quota`, and `cleanup_stale_uploads`.
   - Enforce `auth.uid() is not null` and `(is_firm_member(...) or is_client_owner(...) or is_platform_admin())` inside `check_upload_quota` and restrict `cleanup_stale_uploads` to firm admins / `service_role`.
   - Filter `c.deleted_at is null and f.deleted_at is null` inside `peek_client_invite`.
3. **Fix Owner `deleteDocument` & Storage Cleanup Permissions (`020_documents.sql` + `src/lib/uploads/actions.ts`):**
   - Update `documents_update` (or add a dedicated security-definer `soft_delete_document` RPC) so active `is_client_owner(client_id)` can soft-delete their own client's bills, and make `deleteDocument` use `.select('id')` / fail closed if 0 rows changed.
   - Allow `is_firm_member` (and `is_client_owner` for unconfirmed `'uploaded'`/`'failed'` objects they uploaded) on `documents_storage_delete`, and validate the 3rd UUID `{document_id}` segment across storage policies (`SEC-04`).
4. **Harden Auth & Proxy Flows:**
   - Stop trusting mutable `user.user_metadata` in `src/proxy.ts:72-99` (restrict to `app_metadata` or always query `getSessionContext`).
   - Stop trusting raw `origin`/`host`/`x-forwarded-host` headers in `src/app/(auth)/forgot-password/actions.ts:32-39` (derive exclusively from validated `NEXT_PUBLIC_SITE_URL` / `siteConfig.url`).
   - Check `peek_client_invite` validity before invoking `signInWithOtp(..., { shouldCreateUser: true })` in `src/app/(auth)/invite/[token]/actions.ts`, and normalize returned error messages.
   - Fix `SEC-AUTH-01` (`signup/actions.ts`) and `SEC-AUTH-02` (`login/actions.ts` importing `validateRedirectUrl`).

### Priority 2 — Statutory Schema Blockers & CA Sign-Off
1. **Formal CA Review & Sign-Off (`docs/RULES_TO_VERIFY.md`):** Resolve internal contradictions (`RULE-03` 12%/18%, `RULE-08` 37 vs 40 codes, `RULE-06` scope), obtain written CA ratification (`471-479`), and re-verify `src/components/sections/Problem.tsx:5-19`.
2. **Schema Completeness Migration (`GAP-01`–`GAP-04`, `GAP-07`, `GAP-08`, `SEC-07`):**
   - Add `sales_invoice_lines` (`GAP-01` Table 12 blocker), Rule 42/43 credit categories (`GAP-02`), `'pmt06'`/`'iff'` to `return_type` (`GAP-03`), `'reversed'`/`'reclaimed'` + re-availment metadata for `itc_state` (`GAP-04`), `ledger_mappings` (`GAP-07`), composite unique partial indexes on `invoices` and `sales_invoices` (`GAP-08`), and firm-creator trigger (`SEC-07`).

### Priority 3 — Broken Poller, Extraction Worker & Code Resilience
1. **Eliminate Infinite 5s `router.refresh()` & 404 Poller Route:** Gate polling cleanly or provide an actual authenticated `GET /api/clients/[id]/documents` route handler, and implement `enqueueExtraction` + OCR extraction pipeline (Prompts `08`–`10`).
2. **Harden `ClientBillsPage` & `invite-actions.ts`:** Add `isDemoMode` and `try/catch` handling to `src/app/(app)/app/clients/[id]/bills/page.tsx:52-58`; default `inviteUrl` base to `siteConfig.url` when `NEXT_PUBLIC_SITE_URL` is unset.
3. **Sync Domain Zod Schemas & Upgrade `check:schema`:** Align defaults/nullability/soft-delete fields in `sales.ts`, `returns.ts`, `audit.ts`, `documents.ts`, and `extraction.ts`; upgrade `scripts/check-schema-sync.mjs` to validate columns, nullability, and defaults rather than table names alone.
4. **Upgrade CI (`.github/workflows/ci.yml`):** Add `npm test`, `npm run check:schema`, and containerized pgTAP (`npm run db:test`) gates.

### Priority 4 — Documentation Synchronization & A11y Polish
1. Strip phantom columns (`invited_email`, `invited_phone`, `role`, `revoked_at`, `invited_by`) and non-existent unique indexes/triggers from `DATA_MODEL.md`, `DATA_MODEL.contract.md`, and `AUTH.md`; add `reference_no` to `DATA_MODEL.contract.md:39` and `ims_action_at`/`ims_action_by`/`buyer_name` to both docs.
2. Rewrite `docs/RLS.md` matrix & storage sections to reflect `is_firm_admin` vs `is_firm_member` vs `is_client_owner`, 3-segment storage paths, and trigger `trg_audit_no_update_delete`.
3. Replace all 14 `file:///c:/Users/Mohit/...` links in `docs/DECISIONS.md` and `docs/UPLOADS.md`, sync `docs/CLIENTS.md` component/RPC names, populate `AGENTS.md`, reconcile `docs/UPLOADS.md` (`capture` removal & `ActionResult` signatures), and address residual modal focus trap / mobile `<h3>` / checkbox `aria-describedby` / month-aware chip counts in `DocumentList.tsx`, `EditClientActions.tsx`, and `ClientFormFields.tsx`.
