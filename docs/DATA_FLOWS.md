# Data Privacy & Environmental Boundaries Specification

This document details the data privacy boundaries, data transmission flows, external subprocessors, and regulatory compliance safeguards for the **GST Saathi Automated Invoice Extraction Pipeline**.

---

## 1. High-Level System Architecture & Privacy Boundaries

```mermaid
flowchart TD
    subgraph SME Client Environment
        User["Shop Owner / Business User"] -->|Browser HTTPS / TLS 1.3| DirectPut["Supabase Private Storage Bucket<br/>(firm_id/client_id/document_id)"]
    end

    subgraph GST Saathi Customer Boundary
        Worker["Extraction Worker / Pipeline<br/>('server-only' Service-Role)"]
        DirectPut -.->|Stream Encrypted Object| Worker
        Worker --> Cache{"SHA-256 in<br/>extraction_cache?"}
        DB[("PostgreSQL Database<br/>RLS Multi-Tenant Store")]
        Worker -->|complete_extraction RPC| DB
        Rules["Deterministic Logic & Calculations<br/>- GSTIN Mod-36 Checksums<br/>- Line & Total Arithmetic<br/>- CGST/SGST vs IGST Consistency<br/>- Rule 37 & ITC Eligibility"]
        Worker --> Rules
    end

    subgraph External Vision Subprocessor (Enterprise HTTPS)
        Cache -- "Cache Miss (Zero PII Prompt)" --> VisionAI["Multimodal Vision Model<br/>(Google Gemini / Anthropic Claude)"]
        VisionAI -.->|Structured JSON Output Only| Worker
    end

    style VisionAI fill:#ffebee,stroke:#c62828,stroke-width:2px
    style Rules fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style DB fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
```

---

## 2. What Leaves the Customer Environment

During automated purchase bill extraction, **only the minimum raw document data required for sensory extraction** leaves the application boundary:

| Transmitted Asset | Format | Protocol | Destination | Retention at Subprocessor |
|---|---|---|---|---|
| Document Image Buffer | JPEG, PNG, WebP (downscaled to max 2000px) | HTTPS / TLS 1.3 | Google Cloud Gemini or Anthropic Claude API | **Zero (0 days)** on enterprise tiers |
| First 5 PDF Pages | Truncated PDF binary stream | HTTPS / TLS 1.3 | Google Cloud Gemini or Anthropic Claude API | **Zero (0 days)** on enterprise tiers |
| System Prompt & Schema | Static plain-text JSON schema instructions | HTTPS / TLS 1.3 | Google Cloud Gemini or Anthropic Claude API | **Zero (0 days)** on enterprise tiers |

### Explicit Exclusions (What NEVER Leaves)
- **Zero Tenant Identifiers**: The CA firm UUID (`firm_id`), client UUID (`client_id`), and user UUID are completely stripped and never passed to the external vision provider.
- **Zero Database Records**: Historical ledger data, past returns, bank account numbers, reconciliation statuses, and vendor lists remain strictly within the database.
- **Zero Authentication Secrets**: Supabase JWT tokens, session cookies, database connection strings, and client API keys are never included in API payloads.

---

## 3. External Subprocessors & Enterprise Endpoints

The pipeline supports two multimodal vision processors alongside the default local mock provider:

1. **Google Cloud Gemini**
   - Supported models: `gemini-1.5-flash`, `gemini-1.5-pro`, `gemini-2.0-flash`
   - Endpoint: Google Cloud Vertex AI or Google AI Enterprise
   - Processing region: Configurable to regional cloud zones (e.g., `asia-south1` Mumbai).
2. **Anthropic Claude**
   - Supported models: `claude-3-5-sonnet-20241022`, `claude-3-haiku`
   - Endpoint: Anthropic Commercial API (`api.anthropic.com`)

---

## 4. Mandatory Statutory Warning & Production Compliance

> [!CAUTION]
> **STATUTORY WARNING: MANDATORY USE OF ENTERPRISE PAID APIS**
>
> 1. **Data Training Opt-Out Required**: Users and deployers **MUST** configure paid enterprise API tiers with data logging and model retraining explicitly opted out before processing real customer invoices.
> 2. **Never Use Consumer or Free Tiers**: Consumer-facing web interfaces, Google AI Studio free-tier API keys, and unauthenticated demo endpoints reserve rights to log and train on submitted data. **Using free tiers with real commercial invoices violates statutory client privacy**.
> 3. **Confidentiality Regulations**: Under **Section 158 of the Central Goods and Services Tax (CGST) Act, 2017** and the **Digital Personal Data Protection Act (DPDPA), 2023**, business transactional records and personal proprietor PANs/GSTINs constitute protected commercial and personal data. Deployments must ensure compliant subprocessor agreements (Data Processing Addendums - DPA) are executed with Google Cloud or Anthropic.

---

## 5. What Stays Strictly In-System

The multimodal vision model acts exclusively as a **sensory visual reader**. All computational, legal, and statutory logic is executed natively inside the customer environment using deterministic TypeScript functions and PostgreSQL Row Level Security:

1. **Deterministic Tax & Mathematical Computations**:
   - Line-item math validation: $\text{Taxable Value} \times \text{Tax Rate} = \text{Tax Amount} \pm ₹1.00$.
   - Header totals verification: $\sum(\text{Line Taxable}) = \text{Invoice Taxable} \pm ₹2.00$.
   - Grand total balancing: $\text{Taxable} + \text{CGST} + \text{SGST} + \text{IGST} + \text{Cess} + \text{Round-off} = \text{Total} \pm ₹2.00$.
2. **Statutory GST Validation**:
   - GSTIN format syntax and 15-character Mod-36 Luhn-variant checksum algorithm (`src/lib/gst/gstin.ts`).
   - State code mapping and Place of Supply cross-referencing (`src/lib/gst/state-codes.ts`).
   - Inter-state vs. Intra-state statutory rule enforcement:
     - Intra-state (Supplier State == Place of Supply): CGST > 0 and SGST > 0; IGST must equal ₹0.00.
     - Inter-state (Supplier State != Place of Supply): IGST > 0; CGST and SGST must equal ₹0.00.
3. **Reconciliation & Deduplication**:
   - Client-scoped SHA-256 hash checks ensuring duplicate bills are flagged before redundant compute.
   - Financial year invoice number uniqueness checks (`possible_duplicate`).
   - Comparison with GSTR-2B portal data for Input Tax Credit (ITC) eligibility under Section 16(2)(aa).
4. **Data Isolation & Row-Level Security**:
   - Multi-tenant isolation enforced at the PostgreSQL kernel level using PostgreSQL RLS (`supabase/migrations/20261101000040_extraction.sql` and `20261101000130_extraction.sql`).
   - CA firms and client owners can only query documents matching their authenticated session claims (`firm_id` / `client_id`).
