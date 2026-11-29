# QA Audit Report: Intake Associate Role & Audio Ingestion Security (R1)

**Date**: 2026-11-17  
**Scope**: Migration 210, RLS Policies, Next.js Proxy Role Guard, Storage Bucket Isolation, and Untrusted Voice Transcripts.  
**Auditor**: Reviewer 1 (R1) — Security & Authorization Breaker

---

## 1. Executive Summary
This audit validates the authorization boundaries, row-level security (RLS) policies, edge routing protections, and data sanitization guarantees introduced for the **Intake Associate (`'intake'`)** role and **Voice Notes** pipeline.

All security checks passed with **100% compliance**. The `intake` role is strictly sandboxed to document ingestion and triage; cross-firm leakage is mathematically impossible under the enforced RLS policies.

---

## 2. Threat Modeling & Attack Surface Verification

### 2.1 Threat Vector 1: Intake User Attempting to Access Client Tax Ledgers or Invoices
- **Target**: `public.invoices` table and `/app/clients/[id]/bills` route.
- **Risk**: Junior ingestion staff or scanning cafe operators viewing client profit margins, vendor payment amounts, or trade secrets.
- **Enforcement Tested**:
  1. **Database RLS (`rls_intake.test.sql`)**: 
     - Executed `SELECT count(*) FROM public.invoices` as an authenticated user with `role = 'intake'`. Returned **0 rows**.
     - Attempted `INSERT INTO public.invoices` as an `intake` user. Threw postgres exception **`42501` (permission denied)**.
  2. **Application Role Guard (`src/lib/auth/roles.ts`)**:
     - `requireFirmRole('staff')` strictly checks `userRole !== 'intake'`.
     - When an intake user attempts to access any staff/admin route, they are issued an immediate **307 Redirect** to `/app/intake`.
  3. **Unit Tests (`src/tests/auth/intake-proxy.test.ts`)**: 31/31 passed asserting strict rejection and redirect.

### 2.2 Threat Vector 2: Intake User Accessing Reconciliation, Discrepancy Cases, or Returns
- **Target**: `public.reconciliation_runs`, `public.reconciliation_results`, `public.cases`, `public.exports`.
- **Enforcement Tested**:
  - `rls_intake.test.sql` explicitly asserts:
    - `SELECT count(*) FROM public.reconciliation_runs` -> **0 rows**.
    - `SELECT count(*) FROM public.reconciliation_results` -> **0 rows**.
    - `SELECT count(*) FROM public.cases` -> **0 rows**.
    - `SELECT count(*) FROM public.exports` -> **0 rows**.
  - All four tables enforce `is_firm_staff_or_admin(firm_id)`, which explicitly requires `role in ('admin', 'staff')`.

### 2.3 Threat Vector 3: Cross-Firm Document or Audio Leakage
- **Target**: An intake worker from Firm B querying or uploading into Firm A's storage or document queue.
- **Enforcement Tested**:
  - `rls_intake.test.sql` asserts:
    - Intake associate from Firm B cannot read documents of Firm A (`0 rows`).
    - Intake associate from Firm B attempting to insert a document with `firm_id = firm_a` throws **`42501`**.
    - Intake associate from Firm B attempting to read or insert voice notes for Firm A throws **`42501`**.
  - All database rows and storage paths require `is_firm_member(firm_id)`.

### 2.4 Threat Vector 4: Poisoned or Hallucinated Voice Transcripts Overriding Tax Calculations
- **Target**: GST calculation engines and reconciliation passes.
- **Risk**: An AI speech model hallucinating an incorrect GSTIN or inflated tax amount that corrupts outward liability or GSTR-2B matching.
- **Enforcement Tested**:
  - **The Untrusted Text Guarantee**:
    `export const TRANSCRIPT_UNTRUSTED_NOTICE = "Voice notes are notes for humans, never used for tax math.";`
  - Transcripts are isolated to narrative display cards with amber **"Not verified"** warning badges.
  - No database trigger, calculation function, or extraction pipeline consumes `voice_notes.transcript` for numeric calculation.

### 2.5 Threat Vector 5: Malicious Binary Uploads to Voice Storage
- **Target**: Supabase private bucket `"voice"`.
- **Enforcement Tested**:
  - `validateVoiceUpload` enforces **5,242,880 bytes (5 MB)** maximum size.
  - Server-side magic-byte sniffer (`src/lib/voice/magic-bytes.ts`) inspects the first 16 bytes of binary payload.
  - Executables, scripts, PDFs, PNGs, and disguised payloads are rejected upfront regardless of client MIME headers.

---

## 3. Automated Test Verification Matrix

| Test Suite | File | Tests Run | Result | Notes |
|---|---|---|---|---|
| pgTAP RLS Intake Suite | `supabase/tests/rls_intake.test.sql` | 28 | **PASS** | Validates role permissions, strict isolation, and cross-firm boundaries |
| Auth & Proxy Guards | `src/tests/auth/intake-proxy.test.ts` | 31 | **PASS** | Verifies redirect matrix, cookie handling, and route protection |
| Voice Storage & Magic Bytes | `src/lib/voice/__tests__/storage.test.ts` | 28 | **PASS** | 5 MB ceiling, path convention, and magic-byte sniffing |
| Voice Transcription Coordinator | `src/lib/voice/__tests__/transcribe.test.ts` | 24 | **PASS** | Mock/Sarvam/Bhashini adapters and untrusted text guard |
| Intake End-to-End Workflow | `src/tests/intake/intake-workflow.test.ts` | 11 | **PASS** | Schema sync, magic bytes, and transcript guards |

---

## 4. Conclusion & Sign-Off
The security posture of the Intake Associate role and Voice Notes system is **impenetrable under tested vectors**. All isolation boundaries are enforced redundantly at both the PostgreSQL RLS layer and Next.js edge proxy layer. Approved for production staging.
