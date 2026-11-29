# Minimal Supplier Case Agent Specification (Cases & Draft Reminders)

> **Migration**: [`supabase/migrations/20261101000181_cases.sql`](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000181_cases.sql)  
> *(Note: `20261101000180` was already occupied by `20261101000180_packa_step4_fixes.sql`, so the Cases migration uses the immediate next sequential timestamp `20261101000181_cases.sql` to preserve migration history integrity.)*

---

## 1. Purpose & Strict Scope Boundaries

The Supplier Case Agent groups unresolved inward reconciliation exceptions (`missing_in_2b` and `mismatch`) by **supplier** and **return period** into a single trackable dispute/follow-up case, drafts deterministic reminder messages in **English (`en`)**, **Hindi (`hi`)**, and **Marathi (`mr`)**, and records every automated and human step in an append-only timeline (`case_events`) plus `audit_events`.

### Hard Guardrails
- **Human-in-the-loop required**: `"A person approves every message"`. Code opens cases and renders deterministic drafts into `draft_requires_approval`; a human must explicitly approve (verified by SHA-256 `expected_hash`) and manually send (`Open WhatsApp` `wa.me` prefilled link or Copy + `Mark as sent`).
- **No auto-sending, no voice calls, no exports**: No background WhatsApp/SMS/email API calls, no voice synthesis, no file exports.
- **Zero LLM math & zero invented numbers**: Templates are 100% deterministic. `verifyDraftText(body, context)` scans every number, invoice number, and date in the rendered draft (including Devanagari digits) and rejects any token not present in the verified input context.
- **Statutory wording**: Follow `docs/AGENT_HEADER.md` — never say `"IMS is mandatory since April 2026"`, and never quote a hardcoded Section 50 interest percentage (`"Interest under Section 50"`).

---

## 2. Route Map (App Router / Next.js 16 Dynamic)

| Route | Purpose | Role Access | Source |
|---|---|---|---|
| `/app/cases` | Firm-wide case queue sorted by `next_action_at` ascending (nulls last), grouped/filterable by state | Firm staff & admin (via `requireFirmRole('staff')`) | `src/app/(app)/app/cases/page.tsx` |
| `/app/clients/[id]/cases` | Client-scoped supplier cases list for a specific SME business | Firm staff & admin | `src/app/(app)/app/clients/[id]/cases/page.tsx` |
| `/app/clients/[id]/cases/[caseId]` | Single supplier case detail: grouped invoices, `AgentTrace` timeline, `en`/`hi`/`mr` language tabs, reminder text preview, Copy, `Open WhatsApp` (`wa.me`), Approve (`expected_hash`), Mark as sent (+3d `next_action_at`), Add Note, Close Case | Firm staff & admin | `src/app/(app)/app/clients/[id]/cases/[caseId]/page.tsx` |
| `/app/clients/[id]/reconciliation` | Existing reconciliation workspace enhanced with **Create cases** CTA (`CreateCasesButton`) when a run exists | Firm staff & admin | `src/app/(app)/app/clients/[id]/reconciliation/page.tsx` |

All routes must start dynamic rendering cleanly under Next.js 16 (`await connection()`, wrap data components in `<Suspense>`, provide `loading.tsx`, enforce `48px` tap targets, and use strictly light-theme tokens).

---

## 3. Database Schema Contract (Migration 181 + Domain Zod)

### 3.1 Enums
- `public.case_state`: `'open' | 'awaiting_supplier' | 'resolved' | 'abandoned'`
- `public.case_actor_kind`: `'code' | 'human'`
- `public.draft_action_status`: `'draft_requires_approval' | 'approved' | 'rejected' | 'sent_marked'`
- `public.lang` (existing from `000_base.sql`): `'en' | 'hi' | 'mr'`

### 3.2 Tables (Synchronized with `src/lib/domain/cases.ts`)
1. **`public.cases`** (`caseSchema`)
   - `id uuid primary key default gen_random_uuid()`
   - `firm_id uuid not null references public.firms(id) on delete cascade`
   - `client_id uuid not null references public.clients(id) on delete cascade`
   - `supplier_id uuid not null references public.suppliers(id) on delete cascade`
   - `period_fp text not null` (`MMYYYY` regex check)
   - `state public.case_state not null default 'open'`
   - `total_itc_at_risk numeric(14,2) not null default 0`
   - `next_action_at timestamptz`
   - `created_by uuid references auth.users(id) on delete set null`
   - `closed_at timestamptz`
   - `close_note text`
   - `deleted_at timestamptz`
   - `created_at timestamptz not null default clock_timestamp()`
   - `updated_at timestamptz not null default clock_timestamp()`
   - **Unique Index**: `uq_cases_client_supplier_period_active` on `(client_id, supplier_id, period_fp) WHERE deleted_at IS NULL`

2. **`public.case_items`** (`caseItemSchema`)
   - `id uuid primary key default gen_random_uuid()`
   - `case_id uuid not null references public.cases(id) on delete cascade`
   - `invoice_id uuid references public.invoices(id) on delete cascade`
   - `result_id uuid references public.reconciliation_results(id) on delete cascade`
   - `created_at timestamptz not null default clock_timestamp()`
   - **Unique Indexes**: `(case_id, invoice_id) WHERE invoice_id IS NOT NULL` and `(case_id, result_id) WHERE result_id IS NOT NULL` for idempotent grouping.

3. **`public.case_events`** (`caseEventSchema`, **append-only**)
   - `id uuid primary key default gen_random_uuid()`
   - `case_id uuid not null references public.cases(id) on delete cascade`
   - `actor_kind public.case_actor_kind not null` (`'code' | 'human'`)
   - `actor_id uuid references auth.users(id) on delete set null`
   - `action text not null`
   - `detail jsonb not null default '{}'::jsonb`
   - `created_at timestamptz not null default clock_timestamp()`
   - **Immutability**: `BEFORE UPDATE OR DELETE` trigger rejects modifications. Zero `UPDATE`/`DELETE` policies and revoked table privileges for `public`, `anon`, `authenticated`.

4. **`public.draft_actions`** (`draftActionSchema`)
   - `id uuid primary key default gen_random_uuid()`
   - `case_id uuid not null references public.cases(id) on delete cascade`
   - `language public.lang not null default 'en'`
   - `body text not null`
   - `payload_hash text not null`
   - `status public.draft_action_status not null default 'draft_requires_approval'`
   - `created_by uuid references auth.users(id) on delete set null`
   - `approved_by uuid references auth.users(id) on delete set null`
   - `approved_at timestamptz`
   - `created_at timestamptz not null default clock_timestamp()`
   - `updated_at timestamptz not null default clock_timestamp()`

### 3.3 RLS & RPC Security Rules
- **Firm Staff Only**: Policies on `cases`, `case_items`, `case_events`, and `draft_actions` verify firm staff (`public.is_firm_member(firm_id)` with `deleted_at is null` / active membership or `public.is_platform_admin()`). Client owners (`is_client_owner`) and `anon` have **no access**.
- **`search_path = ''`**: All `SECURITY DEFINER` RPCs set `search_path = ''`, qualify `extensions.digest` and `public.*`, verify caller tenancy, and `REVOKE EXECUTE ... FROM public, anon; GRANT EXECUTE ... TO authenticated;`.

### 3.4 Shared Cryptographic Hash Formula
To guarantee bit-for-bit equality between PostgreSQL `extensions.digest` and Node.js `crypto.createHash('sha256')`:
- Canonical input string: `<case_id>:<language>:<body>` (UTF-8 encoded)
- Postgres: `encode(extensions.digest(convert_to(p_case_id::text || ':' || p_language::text || ':' || p_body, 'UTF8'), 'sha256'), 'hex')`
- Node/TS: `createHash('sha256').update(`${caseId}:${language}:${body}`, 'utf8').digest('hex')`

### 3.5 Stored Procedures (RPCs)
1. `public.open_cases_from_run(p_run_id uuid) returns jsonb`:
   - Groups `missing_in_2b` and `mismatch` results (joining `invoices` with `supplier_id`) per `(client_id, supplier_id, period_fp)`.
   - Idempotently creates or links into the active case; computes `total_itc_at_risk` from grouped items; logs `case_events` (`actor_kind = 'code'`, `'case_opened_from_run'`) and `audit_events`.
2. `public.approve_draft(p_draft_id uuid, p_expected_hash text) returns jsonb`:
   - Locks draft + parent case `FOR UPDATE`. Verifies firm staff + `v_draft.status = 'draft_requires_approval'`.
   - Recomputes SHA-256 hash server-side and rejects (`HASH_MISMATCH`) unless `p_expected_hash = v_draft.payload_hash = v_recomputed_hash`.
   - Sets `status = 'approved'`, `approved_by = auth.uid()`, `approved_at = clock_timestamp()`.
   - Writes `case_events` (`actor_kind = 'human'`, `'draft_approved'`) and `audit_events`.
3. `public.mark_sent(p_draft_id uuid) returns jsonb`:
   - Requires draft status `'approved'` (rejects unapproved drafts).
   - Transitions draft `'approved' -> 'sent_marked'`; transitions case `'open' -> 'awaiting_supplier'` and sets `next_action_at = clock_timestamp() + interval '3 days'`.
   - Writes `case_events` (`actor_kind = 'human'`, `'draft_marked_sent'`) and `audit_events`.
4. `public.close_case(p_case_id uuid, p_note text default null) returns jsonb`:
   - Closes `'open'` or `'awaiting_supplier'` case to `'resolved'`, sets `closed_at = clock_timestamp()`, `close_note = p_note`, `next_action_at = null`.
   - Writes `case_events` (`actor_kind = 'human'`, `'case_closed'`) and `audit_events`.
5. `public.abandon_case(p_case_id uuid, p_note text default null) returns jsonb` (optional companion RPC matching state machine `'abandoned'` transition).

---

## 4. State Machine & Domain Contracts

- Allowed case states: `'open'`, `'awaiting_supplier'`, `'resolved'`, `'abandoned'`.
- Transitions (`src/lib/cases/state-machine.ts`):
  - `open` + `OPEN_FROM_RUN` -> `open`
  - `open` + `MARK_SENT` -> `awaiting_supplier` (`next_action_at = now + 3 days`)
  - `awaiting_supplier` + `MARK_SENT` -> `awaiting_supplier` (`next_action_at = now + 3 days`)
  - `open | awaiting_supplier` + `CLOSE_RESOLVED` -> `resolved` (`closed_at = now`, `next_action_at = null`)
  - `open | awaiting_supplier` + `ABANDON` -> `abandoned` (`closed_at = now`, `next_action_at = null`)
- `resolved` and `abandoned` are terminal (reject further state transitions).
