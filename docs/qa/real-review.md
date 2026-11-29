# Lane F Reality Audit: Review Workflow (Prompt 2)

**Audit Scope:** Read-only code, SQL migration, test, and live HTTP route inspection of the accountant review workflow, optimistic concurrency RPCs, batch approval, and client-owner read-only portal.  
**Audit Date:** 2026-11-12  
**Repo Root:** `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main`  

---

## Executive Summary

| Area | Verdict | Critical Reality Gap |
|---|---|---|
| **SQL Migration & RPCs** (`20261101000150_review.sql`) | **Partial / Divergent** | `approve_invoice`, `reject_invoice`, and `save_invoice_edits` implement `SECURITY DEFINER`, `is_firm_member`, `FOR UPDATE`, `itc_state = 'pending'`, and `audit_events` SHA-256 hashing. However, `reject_invoice` lacks `p_expected_version` optimistic locking; `save_invoice_edits` ignores `status` and `supplier_*` edits; `invoices.overall_confidence` does **not** exist in SQL; and `audit_events` double-logs via `trg_audit_invoices`. |
| **pgTAP RLS Tests** (`rls_review.test.sql`) | **Unexecuted Locally** | 44 pgTAP assertions exist on disk, but local Supabase cannot run (`docker: command not found`, port `54321` closed). Note also that `rls_review.test.sql:23` grants table DML to `anon, authenticated` inside the test before assertions. |
| **Server Actions & Revalidation** (`src/lib/review/**`) | **Broken on Real DB / Mock-Only Tests** | `approveCleanBatch` selects non-existent column `invoices.overall_confidence` (`actions.ts:678`), which will fail against real Postgres; `saveEdits`/`approve`/`reject`/`approveCleanBatch` silently fall back to un-audited direct `.update()` calls on **any** non-conflict RPC error (`actions.ts:324-373, 465-507, 589-618, 740-761`); `src/lib/database.types.ts` was never regenerated after migration 150. |
| **Review UI & Routes** (`src/components/review/**`, `/app/.../bills*`, `/portal/bills`) | **Mixed (Functional Layout, Interactive Bugs)** | Semantic design tokens and 48px targets are followed, and `/portal/bills` enforces read-only metadata for owners. However, duplicate `window` keyboard listeners (`ReviewWorkspace.tsx:425` + `ApproveBar.tsx:108`) double-fire `Ctrl+Enter` approvals; line-item flag click-to-focus fails; `OwnerPhotoResendModal` discards `ownerNote` and `documentId`. |
| **Live Next.js Render (Unauthenticated)** | **Verified via `next start`** | Under production build (`next start -p 3199`, `isDemoMode === false`), all `/app/clients/[id]/bills*` and `/portal/bills` routes return `307 -> /login?next=...` (with query string stripped by `src/proxy.ts`), and `/login` returns `200`. Under `next dev` with `.env.local` (`NEXT_PUBLIC_DEMO_MODE=true`), `proxy.ts` + `session.ts` inject `DEV_MOCK_SESSION`. |

---

## 1. Automated Checks & Live Route Verification

### Commands Executed (Read-Only)

| Check | Command | Result | Notes / Proof Scope |
|---|---|---|---|
| **Review Vitest Suites** | `npx vitest run src/lib/review/__tests__ src/tests/review` | **PASS** (7 files, 63 tests) | `revalidate.test.ts` (22), `schema.test.ts` (14), `supplier-queries.test.ts` (11), `owner-denied.test.ts` (8), `review-workflow.test.ts` (4), `optimistic-lock.test.ts` (2), `batch-approve.test.ts` (2). **Caveat:** `src/tests/review/*` mock `createServerClient` and `requireFirmRole` completely in-memory; they do not hit PostgreSQL or verify real RPC SQL behavior. |
| **TypeScript Check** | `npx tsc --noEmit` | **PASS** (exit 0) | Passes only because `src/lib/review/actions.ts:24-79` declares a manual `ReviewDatabase` intersection type that includes non-existent `invoices.overall_confidence`. |
| **ESLint (Review Scope)** | `npx eslint src/lib/review src/components/review "src/app/(app)/app/clients/[id]/bills" "src/app/(portal)/portal/bills" src/components/portal/OwnerPhotoResendModal.tsx` | **PASS** (exit 0) | Zero errors/warnings in inspected review paths. |
| **Schema Sync Check** | `npm run check:schema` | **PASS** (27/27 tables, 351/351 cols) | Confirms `public.invoices` has 25 columns in migrations matching `src/lib/domain/purchases.ts` — **no `overall_confidence` column exists**. |
| **Design Token Check** | `npm run check-tokens` | **PASS** (119 files scanned) | Zero disallowed hex color patterns under `src/app` and `src/components`. |
| **Local Supabase Status** | `npx supabase status` | **OFFLINE** (exit 1) | `docker: command not found`, TCP `127.0.0.1:54321` closed. `rls_review.test.sql` could not be executed live. |

### Live Next.js HTTP Route Check (`next start -p 3199` against existing `.next`)

Executed without modifying `.next` (existing build timestamp `2026-11-12 13:30:23`), then terminated immediately after curl checks:

- `/app/clients/c1000000-0000-4000-a000-000000000001/bills` -> **`307`** `-> http://127.0.0.1:3199/login?next=%2Fapp%2Fclients%2Fc1000000-0000-4000-a000-000000000001%2Fbills`
- `/app/clients/c1000000-0000-4000-a000-000000000001/bills?view=exceptions` -> **`307`** `-> http://127.0.0.1:3199/login?next=%2Fapp%2Fclients%2Fc1000000-0000-4000-a000-000000000001%2Fbills` (query params dropped by `src/proxy.ts` / `getAuthRedirect`)
- `/app/clients/c1000000-0000-4000-a000-000000000001/bills?view=all` -> **`307`** `-> http://127.0.0.1:3199/login?next=%2Fapp%2Fclients%2Fc1000000-0000-4000-a000-000000000001%2Fbills`
- `/app/clients/c1000000-0000-4000-a000-000000000001/bills/doc-1` -> **`307`** `-> http://127.0.0.1:3199/login?next=%2Fapp%2Fclients%2Fc1000000-0000-4000-a000-000000000001%2Fbills%2Fdoc-1`
- `/portal/bills` -> **`307`** `-> http://127.0.0.1:3199/login?next=%2Fportal%2Fbills`
- `/login` -> **`200`** (`LOGIN_HTML_LEN=10860`, `<title>Log in | GST Saathi</title>`)

**Auth / Demo Mode Behavior Verified in Code (`src/lib/env.ts:71-76`, `src/proxy.ts`, `src/lib/auth/session.ts:70-104`):**
- `checkIsDemoMode()` is `process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEMO_MODE === 'true'`.
- In production (`next start`), `isDemoMode` is `false`, so unauthenticated requests to `/app/*` and `/portal/*` redirect to `/login?next=<pathname>`.
- `.env.local` sets `NEXT_PUBLIC_DEMO_MODE=true`. In local `next dev` without an `sb-*-auth-token` cookie, `proxy.ts` and `getSessionContext()` inject `DEV_MOCK_SESSION` (`firm.role = 'admin'` AND `clients[0..1].role = 'owner'`). Under that mode:
  - `/app/clients/[id]/bills` renders mock client header + `0` documents (`emptyDocs` when `!hasAuthCookie` at `bills/page.tsx:203`).
  - `/app/clients/[id]/bills/[docId]` renders `getDemoMockBillDetail(clientId, docId)` (`[docId]/page.tsx:71-197, 250-252`).
  - `/portal/bills` renders `RAW_DEV_CLIENTS` switcher + empty bills list (`portal/bills/page.tsx:244`).

---

## 2. Migration `20261101000150_review.sql` & `rls_review.test.sql` Findings

### Verified Implemented Mechanics
- **Schema extensions (`20261101000150_review.sql:7-26`):** Adds `'approved'`, `'rejected'` to `public.inv_status`; adds `invoices.version integer NOT NULL DEFAULT 1`; adds `documents.owner_note text`; drops `audit_events_action_check`; adds `audit_events.payload jsonb` and `audit_events.payload_hash text`.
- **`approve_invoice(p_invoice_id uuid, p_expected_version integer)` (`lines 34-129`):** `SECURITY DEFINER`, `SET search_path = ''`. Locks row `FOR UPDATE`, checks `public.is_firm_member(v_inv.firm_id)` (raises SQLSTATE `42501`), checks `v_inv.version <> p_expected_version` (raises `'OPTIMISTIC_LOCK_CONFLICT'`), updates `status = 'approved'`, `itc_state = 'pending'`, increments `version`, marks linked `documents.status = 'done'` and clears `extract_error`, writes `audit_events` with `action = 'invoice_approved'` and `encode(sha256(v_payload::text::bytea), 'hex')`.
- **`reject_invoice(p_invoice_id uuid, p_reason text)` (`lines 137-225`):** `SECURITY DEFINER`, `SET search_path = ''`, checks `is_firm_member`, sets `invoices.status = 'rejected'`, increments `version`, sets linked `documents.status = 'failed'`, `extract_error = p_reason`, `owner_note = p_reason`, writes `invoice_rejected` audit event with SHA-256 `payload_hash`.
- **`save_invoice_edits(p_invoice_id uuid, p_patch jsonb, p_expected_version integer)` (`lines 233-468`):** `SECURITY DEFINER`, `SET search_path = ''`, checks `is_firm_member`, checks `v_inv.version <> p_expected_version` (`OPTIMISTIC_LOCK_CONFLICT`), updates header fields + `flags`, deletes & re-inserts `invoice_lines` (supporting both `lines` and `line_items` keys and `hsn_code`/`quantity`/`gst_rate`/`*_amount` aliases), updates `extraction_fields.final_value` + `modified_by`/`modified_at`, increments `version`, writes `invoice_edited` audit event with `payload_hash`.
- **Privilege hardening (`lines 476-483`):** Revokes `EXECUTE` on all three RPCs from `public, anon` and grants to `authenticated, service_role`.
- **Owner read-only enforcement:** Base RLS (`20261101000030_purchases.sql`) allows `is_client_owner` `SELECT` only on `invoices`, `invoice_lines`, and `suppliers` (`INSERT`/`UPDATE`/`DELETE` require `is_firm_member` or `is_platform_admin`). All 3 review RPCs reject owners with `42501` via `is_firm_member()`. (`documents_update` in `20261101000140_security_fixes.sql:352` allows `is_client_owner` on `documents` for upload/soft-delete flows, not `invoices`.)

### Defects & Gaps Found in Migration / SQL

1. **CRITICAL — `save_invoice_edits` never updates `invoices.status` (`20261101000150_review.sql:278-306` vs `src/lib/review/actions.ts:293-298`):**
   `saveEdits` computes `newStatus` (`'draft' | 'needs_review'`) and passes `status: newStatus` inside `p_patch`, but `save_invoice_edits`'s `UPDATE public.invoices` statement has **no `status` assignment**. An invoice in `'needs_review'` stays `'needs_review'` in Postgres even after all flags are resolved via `saveEdits`! (The unit test mock in `src/tests/review/review-workflow.test.ts:277` hides this bug by manually simulating `if (patch.status) inv.status = patch.status`.)
2. **HIGH — `reject_invoice` has NO optimistic locking (`20261101000150_review.sql:137-225`):**
   Unlike `approve_invoice` and `save_invoice_edits`, `reject_invoice(p_invoice_id, p_reason)` accepts no `p_expected_version` parameter and performs no version check, allowing stale tabs to silently overwrite concurrent edits or an already-approved invoice into `'rejected'`.
3. **MEDIUM — `approve_invoice` does not check current status or critical flags in SQL (`20261101000150_review.sql:48-78`):**
   Any active firm member calling `approve_invoice` directly (or via stale UI) can approve a `'rejected'` invoice or an invoice with unresolved `critical` flags as long as `p_expected_version` matches.
4. **MEDIUM — `invoice_no_norm` normalization diverges across extraction, review, and GSTR-2B reconciliation:**
   - `complete_extraction` (`20261101000130_extraction.sql:246`): `lower(regexp_replace(..., '[^a-zA-Z0-9]', '', 'g'))` (lowercase, keeps leading zeros).
   - `save_invoice_edits` (`20261101000150_review.sql:283`): `upper(regexp_replace(..., '[^a-zA-Z0-9]', '', 'g'))` (uppercase, keeps leading zeros).
   - `normalizeInvoiceNo` (`src/lib/gstr2b/normalize.ts:19-35`, used for `gstr2b_records.doc_no_norm` and `matcher.ts:204`): uppercases **and** strips leading zeros per segment. Because `matcher.ts:204` uses `inv.invoice_no_norm || normalizeInvoiceNo(inv.invoice_no)`, non-empty `invoice_no_norm` values written by SQL are compared verbatim against `doc_no_norm`, breaking Pass 1–3 exact matching for lowercase or zero-padded invoice numbers (`INV/0045`).
5. **LOW/MEDIUM — Double `audit_events` rows per review mutation:**
   `20261101000090_audit_alerts.sql:355` defines trigger `trg_audit_invoices` (`AFTER INSERT OR UPDATE OR DELETE ON public.invoices`) writing `action = 'UPDATE'`, and each review RPC also inserts `'invoice_approved'`/`'invoice_rejected'`/`'invoice_edited'`.
6. **MEDIUM — Stale `src/lib/database.types.ts`:**
   `src/lib/database.types.ts` does not reflect migration 150 (`invoices.version`, `documents.owner_note`, `audit_events.payload`/`payload_hash`, `approve_invoice`, `reject_invoice`, `save_invoice_edits` are all missing).

---

## 3. `src/lib/review/**` & `approveCleanBatch` Findings

### Critical Defects

1. **CRITICAL — `approveCleanBatch` queries non-existent column `overall_confidence` (`src/lib/review/actions.ts:676-692`):**
   Line 678 executes:
   ```ts
   .select('id, firm_id, client_id, document_id, version, status, flags, overall_confidence, created_at')
   ```
   Neither `20261101000030_purchases.sql`, `20261101000130_extraction.sql`, nor `20261101000150_review.sql` defines `overall_confidence` on `public.invoices` (confirmed by `npm run check:schema` showing 25/25 columns and `src/lib/database.types.ts:373-375`). PostgREST will return `fetchErr` (`column invoices.overall_confidence does not exist`), causing `approveCleanBatch` to return `{ success: false, count: 0, approvedIds: [], error: ... }` on every live DB call.
2. **HIGH — `resolveConfidence()` ignores `extraction_fields` (`actions.ts:126-137`):**
   If `overall_confidence` were absent from the `SELECT`, `resolveConfidence()` falls back to hardcoded constants: `0.95` for `status === 'draft'` (even if individual `extraction_fields.confidence` values are `< 0.92`) and `0.88` for `status === 'needs_review'` (blocking every `needs_review` bill even if flags are cleared and field confidences are `>= 0.92`). It never queries `extraction_fields`.
3. **HIGH — `approveCleanBatch` UI vs Server criteria mismatch (`bills/page.tsx:307-315` vs `actions.ts:709-719`):**
   `bills/page.tsx` computes `cleanBillsCount` across **all months** (ignoring `filterMonth`) and checks only `status in ('draft', 'needs_review')` + 0 critical/warning flags — it does **not** check confidence `>= 0.92`. Thus the header badge (`Approve Clean Bills (N)`) and `BatchApproveModal` can display a count that disagrees with `approveCleanBatch`, and `BatchApproveModal.tsx:73` hardcodes `approveCleanBatch(clientId, 50)` without passing selected `invoiceIds` (despite `batchApproveInputSchema.invoiceIds` in `schema.ts:75`).
4. **HIGH — Silent RPC fallback to direct table `.update()` (`actions.ts:324-373, 465-507, 589-618, 740-761`):**
   Every action catches **any** error from `supabase.rpc(...)` other than `OPTIMISTIC_LOCK_CONFLICT` or `NEXT_REDIRECT` (including SQL constraint failures, missing rows, RLS `42501`, or permission errors) and silently runs direct `.from('invoices').update(...)` / `.from('documents').update(...)`:
   - Bypasses atomic `FOR UPDATE` locking (check-then-act race condition on `version`).
   - Skips `invoice_lines` and `extraction_fields` updates (`saveEdits` fallback at lines 348-366 drops `line_items`).
   - Skips `audit_events` (`payload_hash`) writes.
   - In `approveCleanBatch` lines 744-760, it does **not** even inspect the `.update()` error return and unconditionally executes `approved = true; approvedIds.push(inv.id)`.
5. **HIGH — Supplier edits are silently dropped & partial `saveEdits` falsely triggers `supplier_gstin_missing`:**
   - `ReviewWorkspace.tsx:198-200` sends `supplier_name`, `supplier_gstin`, and `supplier_id`, while `save_invoice_edits` (`20261101000150_review.sql:278-306`) and `saveEdits` (`actions.ts:348-366`) never update `public.suppliers` or create/link a supplier when `supplier_gstin`/`supplier_name` changes.
   - `saveEdits` (`actions.ts:268`) sets `supplier_gstin: validPatch.supplier_gstin !== undefined ? validPatch.supplier_gstin : null` without reading `suppliers.gstin` for `existingInv.supplier_id`. Any partial patch omitting `supplier_gstin` triggers `supplier_gstin_missing` (critical) during server revalidation!
6. **MEDIUM — Line-item `unit` is stripped on save:**
   `LineItemsEditor.tsx` exposes a `unit` `<input>` (`LineItemsEditor.tsx:333`), but `lineItemEditSchema` (`schema.ts:10-25`) and `ReviewWorkspace.tsx:211-225` (`buildPatch()`) omit `unit`, causing `save_invoice_edits` (`20261101000150_review.sql:339`) to overwrite every line's `unit` back to `'NOS'`.
7. **MEDIUM — `supplier-queries.ts` masks DB errors as mock history (`src/lib/review/supplier-queries.ts:141-143`):**
   Even when `isDemoMode === false`, if the `suppliers` query errors, `getSupplierHistory` returns `getDeterministicMockHistory(...)` instead of `null`/error.
8. **LOW — Cache revalidation scope (`actions.ts:376-381, 510-515, 621-626, 769`):**
   Server actions call `revalidatePath` on `/app/clients/${clientId}/bills` and `/app/clients/${clientId}/bills/${docId}`, but never `/portal/bills` (mitigated on `/portal/bills` by `await connection()`).

---

## 4. UI Components & Routes Findings

### Route-by-Route Assessment

1. **`/app/clients/[id]/bills` (`src/app/(app)/app/clients/[id]/bills/page.tsx`)**
   - Protected by `requireFirmRole('staff')` (`line 127`).
   - Supports `?view=exceptions` and `?view=all`, defaulting to `'exceptions'` when `statusCounts.needsReview > 0` (`lines 334-340`).
   - **Pitfalls:**
     - `listDocuments` uses `pageSize: 100` (`line 216`) with **no pagination UI** in either Exceptions or All Bills view, and `exceptionsDocs` is derived from that 100-row slice (`lines 344-367`), while `ExceptionsQueueHeader` displays `statusCounts.needsReview` (all months/pages).
     - `statusBreakdown.draft` counts `invoices` rows (`status === 'draft'`), while `approved`/`rejected`/`needsReview` come from `documents` counts (`done`/`failed`/`needs_review`), mixing tables.

2. **`/app/clients/[id]/bills/[docId]` (`src/app/(app)/app/clients/[id]/bills/[docId]/page.tsx` & `ReviewWorkspace.tsx`)**
   - Protected by `requireFirmRole('staff')` (`line 216`) plus multi-tenant check (`document.clientId !== clientId || document.firmId !== session.firm.id` -> `notFound()`, `lines 259-264`).
   - Renders sticky `BillImage`, `ConfidenceMark`, `SupplierHistoryPanel`, `GstinRepairHint`, `EditableField`s, `LineItemsEditor`, `FlagPanel`, and sticky `ApproveBar` (`v{version}`).
   - **Interactive Bugs Found:**
     - **Duplicate `window` keydown listeners (`ReviewWorkspace.tsx:425-452` AND `ApproveBar.tsx:108-161`):** Both attach global `keydown` handlers for `Ctrl+Enter` and `N`:
       - Pressing `Ctrl+Enter` fires `handleApprove()` **twice concurrently** (React `setIsApproving(true)` in the first listener does not block the second listener in the same event tick), which can send two simultaneous `approve` RPC calls and trigger an `OPTIMISTIC_LOCK_CONFLICT` on the second call — and `ReviewWorkspace`'s listener also lacks `canApprove` and `showRejectModal` guards (`ReviewWorkspace.tsx:428-434`), allowing `Ctrl+Enter` inside the Reject modal or when critical flags exist!
       - Pressing `N` inside a `<select>` (e.g. `GST Rate` in `LineItemsEditor`) is not ignored by `ReviewWorkspace.tsx:439-442` (only checks `input`/`textarea`), navigating away unexpectedly; and when `nextDocId` is `null`, `ApproveBar` disables `Next Exception` while `ReviewWorkspace` navigates to `?view=exceptions`.
     - **Line-item flag click-to-focus fails (`FlagPanel.tsx:95-113` & `ReviewWorkspace.tsx:455-461`):** Validation flags on lines emit `field: 'line_items[0].hsn_code'` (`gst-fields.ts:289`) or `'line_items[0]'` (`arithmetic.ts:107`), but `LineItemsEditor` only sets `id="field-line_items"` on the wrapper (`LineItemsEditor.tsx:148`) and no `name="line_items[0].hsn_code"` attributes. Clicking those flags does not focus or scroll.
     - **Numeric `EditableField` typing coercion (`ReviewWorkspace.tsx:661-762`):** `onChange={(val) => setTotal(Number(val) || 0)}` coerces empty/partial input (`""`, `"-"`) immediately to `0` while typing.
     - **`handleSaveDraft` does not call `router.refresh()`** (`ReviewWorkspace.tsx:245-283`), nor does `handleApprove` when `nextDocId` is `null` (`lines 340-344`).

3. **`/portal/bills` (`src/app/(portal)/portal/bills/page.tsx` & `OwnerPhotoResendModal.tsx`)**
   - Protected by `requireClientAccess(requestedClientId)` (`line 99`).
   - **Owner read-only enforcement verified:** Renders only file metadata (`originalName`, `periodFp`, `sizeBytes`, `createdAt`, `previewUrl`), plain-English statuses (`"Under review"`, `"Ready for filing"`, `"Needs clearer photo"`, `"Rejected"`), and accountant `owner_note`/`extract_error`. **No** invoice tax fields, supplier GSTINs, line items, edit forms, or approve/reject actions are exposed.
   - **Bugs Found in `OwnerPhotoResendModal.tsx`:**
     - `ownerNote` textarea (`lines 56, 301-309`) is **never transmitted** in `handleSubmit` (`lines 145-190`) — `prepareUploads` and `confirmUpload` accept no note parameter, so owner messages are silently discarded.
     - `documentId` prop (`line 15`) is **not destructured or used** in `OwnerPhotoResendModalContent` (`lines 47-54`), so resending uploads a disconnected new document without replacing/soft-deleting the rejected document.
     - `OwnerResendButton` on `portal/bills/page.tsx:691-697` passes no `onSuccess` callback to refresh the server list after upload.

---

## 5. Summary of Actionable Priorities

1. **Fix `approveCleanBatch` + `save_invoice_edits` schema alignment:** Remove non-existent `overall_confidence` select from `actions.ts:678` (compute from `extraction_fields` or store `overall_confidence` in SQL), make `save_invoice_edits` persist `status` and `supplier_gstin`/`supplier_name` updates + `unit`, and regenerate `src/lib/database.types.ts`.
2. **Close concurrency & fallback loopholes:** Add `p_expected_version` to `reject_invoice`, remove or tightly gate (`isDemoMode` only) the un-audited `.update()` fallbacks in `actions.ts`, and align `invoice_no_norm` with `normalizeInvoiceNo()` (`gstr2b/normalize.ts`).
3. **Fix duplicate `keydown` listeners & portal resend wiring:** Consolidate `Ctrl+Enter` / `N` handling into `ApproveBar` (respecting `canApprove`, `showRejectModal`, `<select>` focus), and wire `documentId` replacement + `ownerNote` persistence + `router.refresh()` in `OwnerPhotoResendModal`.
