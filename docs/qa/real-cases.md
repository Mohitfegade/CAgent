# Reality Audit — Lane I: Cases, Chasers, Voice & Audit Traceability

**Audit Date:** 2026-11-12  
**Workspace:** `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main`  
**Target Spec:** [`docs/PROMPT_PLAN.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/PROMPT_PLAN.md) — Prompt 5 (*Case Agent & Supplier Dispute State Machine*, lines 247–284) and Prompt 8 (*Vernacular Chasers (Marathi, Hindi, English) & Voice Call Scripts*, lines 363–395)  
**Scope:** Strictly read-only inspection of actual database migrations (`supabase/migrations/20261101000000_base.sql` through `20261101000170_reconciliation.sql`), pgTAP tests (`supabase/tests/`), application source (`src/`), `scripts/`, `package.json`, and `vercel.json`.

> [!NOTE]
> Older reports under `docs/qa/` (written before `docs/PROMPT_PLAN.md` was revised to Prompts 0–10 and before migrations `130`–`170` landed) were not treated as ground truth. Every verdict below is verified directly against the current source tree and migrations.

---

## Executive Summary & Verdict Matrix

**Overall Lane I Status:** **UNBUILT (`MISSING`)** for all Supplier Dispute Case Management, Vernacular Chasers, Numeric Output Verification, Voice Scripts/Adapters, and Case/Trace UI requirements. Only the underlying `audit_events` append-only table and SHA-256 `payload_hash` pattern (`PARTIAL`) exist in adjacent invoice-review and reconciliation RPCs.

| # | Audit Item | Spec Reference | Verdict | Codebase Reality |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Cases tables (`cases`, `case_events`, `supplier_cases`) & state machine | Prompt 5 | **`MISSING`** | 0 case tables across all 18 migrations (27 tables total); 0 case states/transitions in `src/` or `supabase/`. Only `reconciliation_results.user_decision` (`'disputed'`) exists without lifecycle state. |
| 2 | Open-cases idempotency | Prompt 5 | **`MISSING`** | No case tables, partial unique open-case index, or idempotent case creation RPC/action exists. |
| 3 | Chaser templates in `en` / `hi` / `mr` | Prompt 8 | **`MISSING`** | `src/lib/chasers/` does not exist. Only `clients.language` (`en\|hi\|mr`) and a single English shop-owner portal invite link exist. |
| 4 | Text verifier / regex numeric verification for LLM/chaser outputs | Prompt 5 / 8 | **`MISSING`** | `src/lib/chasers/verifier.ts` and `src/tests/chasers/verifier.test.ts` do not exist. Only GSTIN checksum verification and extraction arithmetic validation exist. |
| 5 | Voice adapters (TTS / telephony / WhatsApp; mock vs real) | Prompt 8 & Adapters | **`MISSING`** | No TTS, telephony, or WhatsApp Business API adapters exist. Existing 5 adapters in `src/lib/adapters/` are offline/in-memory stubs; WhatsApp share is a manual `wa.me` `<a target="_blank">` link. |
| 6 | Approval `payload_hash` flow & `case_events` immutability | Prompt 5 | **`PARTIAL`** | `case_events` and `src/lib/audit/` are **`MISSING`**. However, `public.audit_events` enforces `BEFORE UPDATE OR DELETE` immutability, and invoice review/reconciliation RPCs compute SHA-256 `payload_hash` (with caveats). |
| 7 | Trace panel UI & routes (`/app/clients/[id]/cases` or similar) | Prompt 5 / 8 | **`MISSING`** | No `/cases` routes, no `src/components/cases/`, no `cases`/`audit`/`trace` tab in [`DetailTabs.tsx`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/components/clients/DetailTabs.tsx#L11-L32), and no trace panel UI. |
| 8 | Automatic or external message / call / email dispatch | Safety / Boundary | **CONFIRMED NONE** | Zero automated chaser emails, SMS, WhatsApp API sends, or voice calls exist. Only human-initiated Supabase Auth emails, manual `wa.me` / `mailto:` links, and OCR LLM API calls exist. |

---

## Detailed Findings by Audit Item

### 1. Cases Tables in Migrations & Case State Machine — `MISSING`

**Target Spec ([`docs/PROMPT_PLAN.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/PROMPT_PLAN.md#L247-L284)):**
- Tables: `supplier_cases`, `case_events` (and/or `cases`).
- Expected state machine transitions: `DETECTED -> CASE_OPENED -> CHASER_SENT -> VENDOR_ACKNOWLEDGED -> AMENDED_IN_IMS -> RESOLVED` (with `WRITTEN_OFF` terminal path and `"Action Taken - Pending 2B Generation"`).
- Expected files: `src/lib/cases/state-machine.ts`, `src/lib/cases/actions.ts`, `src/lib/cases/queries.ts`, `src/tests/cases/state-machine.test.ts`.

**Actual Codebase Findings:**
- Across all **18 migration files** ([`20261101000000_base.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000000_base.sql) through [`20261101000170_reconciliation.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql)), there are **27 tables** and **25 enums**. None are `cases`, `case_events`, or `supplier_cases`, and no case-status enum exists.
- [`src/lib/database.types.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/database.types.ts) contains zero case tables, zero case views, and zero case RPC functions.
- Searches across `src/`, `supabase/`, and `scripts/` confirm zero occurrences of `DETECTED`, `CASE_OPENED`, `CHASER_SENT`, `VENDOR_ACKNOWLEDGED`, `AMENDED_IN_IMS`, `WRITTEN_OFF`, `Action Taken - Pending 2B Generation`, or `src/lib/cases/*`.
- **Closest adjacent feature (not a case state machine):**
  - [`20261101000060_reconciliation.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000060_reconciliation.sql) + [`20261101000170_reconciliation.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql#L242-L355) define `reconciliation_results.user_decision` (`'none' | 'accepted' | 'disputed' | 'ignored'`) and `user_notes`, updated by [`set_user_decision`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql#L242-L351) and [`DecisionButtons.tsx`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/components/recon/DecisionButtons.tsx).
  - Marking a row `'disputed'` merely updates `user_decision` and `user_notes` on `reconciliation_results` — it creates no supplier case record, tracks no workflow state transitions, and enforces no state transition guard.

---

### 2. Open-Cases Idempotency — `MISSING`

**Target Spec ([`docs/PROMPT_PLAN.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/PROMPT_PLAN.md#L254-L284)):**
- Idempotent case opening per discrepancy / open case (preventing duplicate active supplier cases for the same invoice/reconciliation mismatch).

**Actual Codebase Findings:**
- Because no `cases` or `supplier_cases` table exists, there are no partial unique indexes (e.g., `WHERE status NOT IN ('RESOLVED', 'WRITTEN_OFF')`) and no idempotent `open_case` / `create_case` RPC or TypeScript service.
- By contrast, deduplication indexes *do* exist on other tables — such as `uq_recon_results_*` and `uq_invoices_client_supplier_inv_norm` in [`20261101000170_reconciliation.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql) — confirming the pattern was implemented for invoices/reconciliation but never built for cases.

---

### 3. Chaser Templates in `en` / `hi` / `mr` — `MISSING`

**Target Spec ([`docs/PROMPT_PLAN.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/PROMPT_PLAN.md#L363-L395)):**
- Files: `src/lib/chasers/templates.ts`, `src/lib/chasers/generator.ts`, `src/components/chasers/ChaserGeneratorModal.tsx`, `src/components/chasers/LanguageSelector.tsx`.
- Multi-channel (`whatsapp`, `email`, `voice_script`) supplier discrepancy chasers in English (`en`), Hindi (`hi`), and Marathi (`mr`).

**Actual Codebase Findings:**
- Neither `src/lib/chasers/` nor `src/components/chasers/` exists anywhere in the repository.
- The only `en | hi | mr` support in the codebase is for client profile metadata:
  - [`20261101000000_base.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000000_base.sql#L11) defines `create type public.lang as enum ('en', 'hi', 'mr')` on `clients.language`.
  - [`DetailTabs.tsx`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/components/clients/DetailTabs.tsx#L226-L233) renders `English`, `Hindi (हिंदी)`, or `Marathi (मराठी)` in the client overview panel.
  - [`src/lib/clients/messages.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/clients/messages.ts) contains UI language selector labels (`'हिंदी (Hindi)'`, `'मराठी (Marathi)'`) and one static **English-only** `whatsAppText` helper for sharing shop-owner onboarding links (`'Namaste! Here is your secure GST Saathi link...'`).
- Zero supplier chaser templates, zero Hindi/Marathi message copy, and zero chaser generation UI or server actions exist.

---

### 4. Text Verifier / Regex Numeric Verification for LLM/Chaser Outputs — `MISSING`

**Target Spec ([`docs/PROMPT_PLAN.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/PROMPT_PLAN.md#L369-L395)):**
- Files: `src/lib/chasers/verifier.ts`, `src/tests/chasers/verifier.test.ts`.
- Deterministic verification that generated chaser text accurately preserves ground-truth GSTINs, invoice numbers, dates, and ₹ amounts without LLM numeric hallucination.

**Actual Codebase Findings:**
- Neither `src/lib/chasers/verifier.ts` nor `src/tests/chasers/verifier.test.ts` exists.
- Searching the codebase for `verifier` returns only [`src/lib/adapters/gstin-verifier.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/adapters/gstin-verifier.ts) (an offline Luhn Mod-36 GSTIN format validator and stubbed filing-status lookup).
- The purchase-bill OCR pipeline includes [`src/lib/extraction/validate/arithmetic.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/extraction/validate/arithmetic.ts) for invoice math checks, which does not verify natural-language / chaser text outputs.

---

### 5. Voice Adapters (Mock vs Real: TTS / Telephony / WhatsApp) — `MISSING`

**Target Spec ([`docs/PROMPT_PLAN.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/PROMPT_PLAN.md#L363-L395)):**
- Files: `src/lib/chasers/voice-scripts.ts`, `src/components/chasers/VoiceScriptViewer.tsx`, plus any voice/messaging adapters.

**Actual Codebase Findings:**
- `src/lib/chasers/voice-scripts.ts` and `VoiceScriptViewer.tsx` do **not** exist.
- `package.json` contains **zero** TTS, Web Speech (`SpeechSynthesis` / `AudioContext`), telephony (Twilio, Exotel, Plivo, etc.), email (Resend, Nodemailer, SendGrid), or WhatsApp Business API dependencies.
- All 5 adapters currently present in [`src/lib/adapters/index.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/adapters/index.ts) are offline or in-memory stubs (zero voice/telephony/WhatsApp API adapters):
  1. [`InMemoryNotifierAdapter`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/adapters/notifier.ts#L33-L82): **Mock/stub** (`sendAlert` only pushes alerts into an in-memory array `alerts[]`; not wired to any production route or UI).
  2. [`OfflineGstinVerifierAdapter`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/adapters/gstin-verifier.ts): **Offline/mock** (pure regex/Mod-36 checksum + in-memory `Map` for filing status).
  3. [`LocalGstr2bFileSourceAdapter`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/adapters/gstr2b-source.ts): **Local parser** (parses local GSTR-2B JSON payloads).
  4. [`InMemoryBillSourceAdapter`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/adapters/bill-source.ts#L46-L100): **Mock/stub** (in-memory `Map` using `node:crypto`).
  5. [`InMemoryStorageAdapter`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/adapters/storage.ts#L28-L90): **Mock/stub** (in-memory `Map`).
- `supabase/config.toml` only contains default Supabase CLI commented-out placeholders for Twilio (`# [auth.sms.twilio]`) and SendGrid (`# host = "smtp.sendgrid.net"`).
- WhatsApp integration in [`OwnerAccess.tsx`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/components/clients/OwnerAccess.tsx#L183-L185) and [lines 255–263](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/components/clients/OwnerAccess.tsx#L255-L263) is strictly a manual browser `<a href="https://wa.me/?text=..." target="_blank">` link for sharing a client portal invite URL — not a server or API adapter.

---

### 6. Approval Payload Hash Flow and `case_events` Immutability — `PARTIAL`

**Target Spec ([`docs/PROMPT_PLAN.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/PROMPT_PLAN.md#L254-L284)):**
- `case_events` append-only log + `src/lib/audit/hasher.ts` (deterministic canonical JSON SHA-256) + `src/lib/audit/logger.ts`.

**What is `MISSING`:**
- `case_events` table does **not** exist in any migration.
- `src/lib/audit/hasher.ts`, `src/lib/audit/logger.ts`, and `src/tests/audit/` do **not** exist. There is no TypeScript canonical JSON hasher or audit verification UI.

**What IS Implemented (`audit_events` immutability + SQL `payload_hash` flow for Invoice Review & Reconciliation):**
1. **Append-only immutability on `public.audit_events`:**
   - [`20261101000090_audit_alerts.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000090_audit_alerts.sql#L42-L91) creates [`prevent_audit_modification()`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000090_audit_alerts.sql#L42-L51) and trigger `trg_audit_no_update_delete` (`BEFORE UPDATE OR DELETE ON public.audit_events`), raising `'audit_events is append-only: updates and deletes are prohibited'`.
   - RLS on `audit_events` defines `SELECT` and `INSERT` policies only (no `UPDATE`/`DELETE` policies). [`20261101000140_security_fixes.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000140_security_fixes.sql#L331-L345) tightens INSERT so `actor_id = auth.uid()`.
   - [`supabase/tests/rls_rules_audit_storage.test.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/tests/rls_rules_audit_storage.test.sql) includes pgTAP assertions covering `audit_events` append-only enforcement (static SQL test file; not executed in runtime without Docker/Supabase local DB).
2. **`payload` & `payload_hash` columns and SHA-256 computation in RPCs:**
   - [`20261101000150_review.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000150_review.sql#L21-L29) drops `audit_events_action_check` and adds `payload jsonb` and `payload_hash text`.
   - Invoice review RPCs compute `v_payload_hash := encode(sha256(v_payload::text::bytea), 'hex')` and insert into `audit_events`:
     - [`approve_invoice`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000150_review.sql#L91-L119) (`action = 'invoice_approved'`)
     - [`reject_invoice`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000150_review.sql#L189-L216) (`action = 'invoice_rejected'`)
     - [`save_invoice_edits`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000150_review.sql#L432-L459) (`action = 'invoice_edited'`)
   - Reconciliation RPCs in [`20261101000170_reconciliation.sql`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql) also insert into `audit_events` using `encode(digest(..., 'sha256'), 'hex')`:
     - [`run_reconciliation`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql#L197-L223) (`action = 'reconciliation_run_executed'`)
     - [`set_user_decision`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql#L310-L342) (`action = 'recon_decision_set'`)
   - [`src/lib/domain/audit.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/domain/audit.ts#L37-L38) includes `payload` and `payload_hash` fields on `AuditEvent`.

**Observed Gaps / Caveats in the Partial Hash Implementation:**
- **RPC fallback bypasses `audit_events`:** In [`src/lib/review/actions.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/review/actions.ts#L336-L360) (`saveEdits` fallback), [lines 477–504](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/review/actions.ts#L477-L504) (`approve` fallback), [lines 592–614](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/review/actions.ts#L592-L614) (`reject` fallback), and [lines 743–760](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/review/actions.ts#L743-L760) (`approveCleanBatch` fallback), if the RPC call throws, the server action updates `invoices` and `documents` directly without inserting any `audit_events` row or `payload_hash`.
- **`run_reconciliation` hash/type mismatch:** [`run_reconciliation`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/supabase/migrations/20261101000170_reconciliation.sql#L212-L222) passes `v_run_id::text` into `entity_id` (defined as `uuid` in `090_audit_alerts.sql`) and hashes only `{run_id, client_id, period_fp}` rather than the full inserted `payload` JSONB (`import_id`, `inserted_count`, `total_itc_at_risk`, `counts`). Likewise `set_user_decision` passes `p_result_id::text` into `entity_id`.
- **PostgreSQL `jsonb::text` formatting:** Hashes computed via PostgreSQL `v_payload::text` serialize JSONB with spaces (`"k": v`) and sorted key lengths/lexicographical order; without a matching TypeScript canonicalizer (`src/lib/audit/hasher.ts`), client/server verification of `payload_hash` is unimplemented.

---

### 7. Trace Panel UI and Routes — `MISSING`

**Target Spec ([`docs/PROMPT_PLAN.md`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/PROMPT_PLAN.md#L271-L284)):**
- Routes: `/app/clients/[id]/cases` and `/app/clients/[id]/cases/[caseId]`.
- Components: `src/components/cases/CaseListTable.tsx`, `CaseDetailTimeline.tsx`, `CaseActionModal.tsx`, and an audit/trace panel UI.

**Actual Codebase Findings:**
- No `/cases` or `/app/clients/[id]/cases` routes exist under `src/app/`.
- Client detail routes currently end at:
  - `/app/clients/[id]`
  - `/app/clients/[id]/bills` (and `/bills/[docId]`)
  - `/app/clients/[id]/gstr2b`
  - `/app/clients/[id]/reconciliation`
- [`DetailTabs.tsx`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/components/clients/DetailTabs.tsx#L11-L32) defines only 5 tabs: `overview`, `bills`, `gstr2b`, `reconciliation`, and `returns` (where `returns` renders [`ComingNext`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/components/clients/DetailTabs.tsx#L310-L317)). There is **no** `cases`, `audit`, or `trace` tab.
- `src/components/cases/` does not exist, and zero trace-panel components or `audit_events` viewer UI exist anywhere in `src/`.

---

### 8. Confirmation: Can Anything Send Messages, Calls, or Emails Automatically or Externally?

**Confirmed Answer:** **NO** automated or background code in this repository can send vendor/client chasers, SMS messages, WhatsApp API messages, or voice calls externally or automatically.

A complete audit of all outbound I/O across `src/`, `supabase/`, `scripts/`, `package.json`, and `vercel.json` establishes the exact boundary:

1. **Human-Triggered Supabase Auth Transactional Emails Only (No marketing/chaser/alert emails):**
   - [`src/app/(auth)/login/actions.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(auth)/login/actions.ts#L130): `supabase.auth.signInWithOtp` (user manually requests a login OTP).
   - [`src/app/(auth)/invite/[token]/actions.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(auth)/invite/[token]/actions.ts#L98): `supabase.auth.signInWithOtp` (invited shop owner manually requests OTP verification).
   - [`src/app/(auth)/forgot-password/actions.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(auth)/forgot-password/actions.ts#L63-L65): `supabase.auth.resetPasswordForEmail` (user manually requests password reset).
   - [`src/app/(auth)/signup/actions.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/(auth)/signup/actions.ts#L145-L153): `supabase.auth.signUp` (user registers an account).

2. **Server-Side OCR Vision LLM `fetch()` Calls Only (Not messaging; requires explicit trigger + API key):**
   - [`src/server/extraction/providers/gemini.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/server/extraction/providers/gemini.ts#L55): `POST` to `generativelanguage.googleapis.com` for purchase-bill extraction when `EXTRACTION_PROVIDER=gemini` and `GEMINI_API_KEY` is configured.
   - [`src/server/extraction/providers/anthropic.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/server/extraction/providers/anthropic.ts#L77): `POST` to `api.anthropic.com/v1/messages` for purchase-bill extraction when `EXTRACTION_PROVIDER=anthropic` and `ANTHROPIC_API_KEY` is configured.
   - [`src/app/api/extraction/run/route.ts`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/app/api/extraction/run/route.ts): inbound `POST` handler gated by `CRON_SECRET`; [`vercel.json`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/vercel.json) defines `{"framework": "nextjs"}` with **no** `crons` schedules configured.

3. **Manual Browser Deep-Links Only (Zero programmatic dispatch):**
   - [`OwnerAccess.tsx`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/components/clients/OwnerAccess.tsx#L183-L185): `<a href="https://wa.me/?text=..." target="_blank">` opens the user's own WhatsApp client with pre-filled portal-invite text for manual sending.
   - Static `mailto:` anchor tags exist only in the marketing footer, privacy policy, and terms pages (`Footer.tsx`, `privacy/page.tsx`, `terms/page.tsx`).

4. **Non-Dispatching Stubs:**
   - [`InMemoryNotifierAdapter.sendAlert`](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/src/lib/adapters/notifier.ts#L36-L60) stores alerts only in an in-memory JavaScript array and performs zero network, DB, email, SMS, or WhatsApp I/O.
