# R1 Security & Statutory Integrity Review: Supplier Case Agent

> **Audit Date**: 2026-11-12  
> **Target**: Minimal Case Agent (Migration 181, RPCs, State Machine, Templates, Verifier, Actions)  
> **Status**: **VERIFIED & SECURED**

---

## 1. Statutory Wording & Grounding Rules Compliance

| Rule Requirement | Implementation Proof | Status |
|---|---|---|
| **Zero Fixed Interest Percentage** | `verifyDraftText` in `src/lib/cases/verify-text.ts` explicitly scans for and rejects `\b(?:18\|24)\s*%`, `18 percent`, and `\d+\s*%\s*interest`. All templates cite exclusively `"Interest under Section 50"`. Verified via 4 adversarial unit tests in `src/lib/cases/__tests__/verify-text.test.ts`. | **PASS** |
| **Prohibited IMS Claim Elimination** | `verifyDraftText` explicitly rejects `/mandatory\s+(?:since\|from)\s+April\s+2026/i`. All templates cite the mandatory statutory rule: *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."* Tested and verified in adversarial suite. | **PASS** |
| **Section 16(2) & 16(4) Citations** | All generated drafts cite Section 16(2) for credit eligibility conditions and Rule 37A for ITC reversal risks. | **PASS** |
| **Mathematical Grounding & Anti-Hallucination** | Every monetary amount, invoice number, and date string in the draft body must match tokens from the `CaseTemplateContext` or whitelisted statutory section constants. Devanagari numerals (`०-९`) and Arabic numerals (`٠-٩`) are normalized before grounding verification. | **PASS** |

---

## 2. Multi-Tenant RLS & Tenancy Isolation

| Security Boundary | Mechanism | Verification Proof |
|---|---|---|
| **Firm Staff Only Access** | RLS policies on `cases`, `case_items`, `case_events`, `draft_actions` verify `public.is_firm_member(firm_id)` with active role (`admin` or `staff`). | Tested in `supabase/tests/rls_cases.test.sql` (Tests 17-18). |
| **Client Owner Read-Only Denied** | SME client owners have **zero access** to internal dispute cases and draft actions. | Verified in `supabase/tests/rls_cases.test.sql` (Test 19: `select count(*)` yields 0 for client owner). |
| **Cross-Firm Isolation** | Staff of Firm B cannot view, query, or mutate cases of Firm A. | Verified in `supabase/tests/rls_cases.test.sql` (Test 18). |
| **Anonymous Access Revocation** | All table access revoked for `anon`. RPC execution revoked from `public, anon`. | Verified in `supabase/tests/rls_cases.test.sql` (Test 20). |

---

## 3. Cryptographic Hashes & Stored Procedures (`search_path = ''`)

| Procedure | Hardening Mechanism | Audit Guarantee |
|---|---|---|
| `public.open_cases_from_run` | `SECURITY DEFINER set search_path = ''`. Schema-qualified calls (`extensions.digest`, `public.*`). Idempotent grouping by `(client_id, supplier_id, period_fp)`. | Logs code event in `case_events` and audit log in `audit_events`. |
| `public.approve_draft` | Recomputes canonical `sha256(case_id:language:body)` in PostgreSQL and enforces `p_expected_hash = v_draft.payload_hash = v_recomputed_hash`. Rejects mismatch with `HASH_MISMATCH`. | Enforces human approval gate; logs actor ID, draft ID, and timestamp in immutable ledger. |
| `public.mark_sent` | Verifies draft status is `'approved'` before allowing `'sent_marked'`. Sets `next_action_at = clock_timestamp() + interval '3 days'` on parent case. | Enforces human-initiated sending. Prevents premature sending transitions. |
| `public.close_case` | Transitions open or awaiting case to `'resolved'`. Clears `next_action_at`. | Captures optional resolution note and records immutable audit event. |

---

## 4. Append-Only Immutability on `case_events`

- A `BEFORE UPDATE OR DELETE` database trigger `trg_case_events_prevent_tamper` immediately throws `IMMUTABLE_EVENT: Modifications to case_events are prohibited.` if any modification or deletion is attempted.
- Tested and verified via pgTAP `throws_ok` in `supabase/tests/rls_cases.test.sql` (Tests 21-22).
- Zero `UPDATE` or `DELETE` policies exist on `case_events`.

---

## 5. Non-Goals Honored

- **No auto-sending**: There are no background cron jobs, WhatsApp Business API endpoints, or automated SMS webhooks sending messages without human intervention.
- **No voice synthesis**: No telephony or voice AI components exist in the codebase.
- **No live GSTN/GSP calls**: All imports and reconciliation runs operate on files or synthetic test fixtures.
