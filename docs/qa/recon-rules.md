# Statutory Rules & Legal Wording Compliance QA Audit
## Prompt 4: IMS Classification, Statutory Citations & Legal Guardrails

**Audit Scope:** IMS suggestion classifier (`src/lib/recon/classifier.ts`), statutory citations, pending deadline computation, legal wording guardrails, and compliance with `docs/RULES_TO_VERIFY.md`.  
**Reviewer:** Reviewer R2 (Tax Regulatory & Legal Compliance Specialist)  
**Target Repository:** `GST-Sathi-main`  
**Date of Audit:** November 12, 2026  
**Status:** **PASS** (Zero Legal Overclaims, 100% Statutory Citation & Wording Invariant Adherence)

---

## 1. Executive Summary

This audit assesses the regulatory accuracy and legal compliance of the GST Saathi reconciliation and suggestion engine. Under Indian tax laws, AI or software assistants cannot provide binding legal advice or make automated tax return commitments.

The system was audited against statutory requirements from the CGST Act, 2017, the CGST Rules, 2017, the GSTN Invoice Management System (IMS) guidelines, and the strict wording invariants documented in `docs/AGENT_HEADER.md`.

---

## 2. Statutory Wording Invariants Audit

| Invariant Requirement | Required System Phrasing | Forbidden Phrases | Audit Status | Code Evidence |
| :--- | :--- | :--- | :---: | :--- |
| **IMS Cutoff Representation** | *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."* | "IMS is mandatory since April 2026", "mandatory filing" | **PASS** | Verified in `ImsCountdownBanner.tsx`, `classifier.ts`, `RECONCILIATION.md`. |
| **Interest Representation** | *"Interest under Section 50."* | "18% interest", "24% interest", "statutory interest rate of..." | **PASS** | Verified across all suggestion reasons in `classifier.ts` and `itc-risk.ts`. |
| **Human Authority Guardrail** | System generates **suggestions only**; CA firm humans approve and decide. | "Automated return acceptance", "Auto-filed returns", "System approved" | **PASS** | UI clearly labels buttons "Accept Mismatch", "Dispute", "Ignore". Action updates `user_decision` with human actor UID. |

---

## 3. Statutory Classification Rules Audit

### 3.1 Accept Suggestions
- **Exact Match**:
  - Suggestion: `accept`
  - Statutory Citation: `Section 16(2)(aa) CGST Act, 2017`
  - Legal Basis: Furnishing of details in GSTR-1/IFF by supplier and communication in GSTR-2B is a mandatory condition for credit availment.
  - Finding: Verified compliant.
- **Period Shift**:
  - Suggestion: `accept`
  - Statutory Citation: `Section 16(2)(aa) & Rule 36(4) CGST Rules`
  - Legal Basis: Invoices reported in adjacent return periods reflect permissible timing differences.
  - Finding: Verified compliant.

### 3.2 Pending Suggestions & Statutory Deadlines
- **Missing in Purchase Books**:
  - Suggestion: `pending`
  - Rationale: *"Invoice reported by supplier on IMS/2B but not found in your books. Confirm receipt of goods or services under Section 16(2)(b) before accepting."*
  - Statutory Citation: `Section 16(2)(b) CGST Act, 2017 & IMS Guidelines`
  - Finding: Verified compliant. Protects buyers from availing credit on fictitious or undelivered goods.
- **Amount Mismatch Beyond Tolerance**:
  - Suggestion: `pending`
  - Rationale: Displays exact difference breakdown in rupees. Directs user to verify physical copy or request Form GSTR-1A supplier amendment.
  - Statutory Citation: `Section 16(2) CGST Act, 2017 & Circular 64/38/2018-GST`
  - Finding: Verified compliant.
- **Credit Notes (CDNR) & Statutory Deadlines**:
  - Suggestion: `pending`
  - Statutory Citation: `GSTN IMS Advisory & CGST Rule 60(7)`
  - Statutory Cap:
    - Regular monthly taxpayers: 1 tax period cap (e.g. 042026 $\rightarrow$ 2026-05-31).
    - QRMP taxpayers: 1 quarter cap (e.g. 042026 $\rightarrow$ 2026-07-31).
  - Finding: Verified compliant. Tested in `src/tests/recon/ims-classification.test.ts`.

### 3.3 Reject Suggestions (Duplicate Prevention)
- **Probable Duplicate in Books**:
  - Suggestion: `reject`
  - Rationale: *"Probable duplicate invoice detected in purchase books for same supplier and invoice number. Reject duplicate to prevent double credit availment."*
  - Statutory Citation: `Section 16(2) CGST Act & Section 50`
  - Finding: Verified compliant. Prevents double-claiming of ITC and subsequent interest exposure.

---

## 4. Data-Driven Rules Invariant

All tax parameters (tolerances, deadlines, rates) reside in data fixtures (`rules/*.json`) seeded to `public.rule_params` via `scripts/seed-rules.mjs`.

- No statutory thresholds are hardcoded in application logic.
- Lookups use `getRule<T>(key, onDate)` supporting date-effective lookups with half-open intervals (`[effective_from, effective_to]`).
- Every rule row tracks `verified_by_ca: boolean` and citation references.
