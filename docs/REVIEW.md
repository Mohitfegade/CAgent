# Purchase Bill Review & Exception Management Architecture

A comprehensive, accountant-first technical manual for verifying extracted purchase bills, resolving statutory exceptions, accepting GSTIN repairs, editing line items, and executing optimistic-locked approvals.

---

## 1. System Overview & Philosophy

In the Indian GST regime, claiming Input Tax Credit (ITC) under Section 16 of the CGST Act is subject to strict statutory conditions:
1. The buyer must possess a valid Tax Invoice or Debit Note issued by a registered supplier (Section 16(2)(a)).
2. The invoice must contain all mandatory particulars under Rule 46 of the CGST Rules, 2017 (serial number, date, supplier GSTIN, recipient GSTIN for B2B, Place of Supply, HSN/SAC code, taxable value, and tax rates).
3. The tax charged must be accurately categorized as intra-state (CGST + SGST) or inter-state (IGST) in accordance with Sections 7 and 8 of the IGST Act.
4. The bill must be timely—ITC on an invoice cannot be claimed beyond 30th November following the end of the financial year or the filing of the relevant Annual Return (Section 16(4)).

The **GST Saathi Review & Exception Management Workspace** bridges the gap between automated multimodal AI extraction and statutory filing compliance through four core pillars:

1. **Accountant-First Efficiency**: Built for high-volume Chartered Accountants and Tax Practitioners handling dozens of client GSTINs during deadline crunches, providing split-screen document inspection, sub-second keyboard shortcuts, and clean batch approvals.
2. **Zero-Trust Server-Side Revalidation**: The server never trusts validation flags or arithmetic sums supplied by client browsers. Every edit submission triggers an instantaneous re-run of all 22 deterministic statutory rules.
3. **Optimistic Concurrency Control**: Multi-seat CA firms frequently work across shared client document queues. Strict integer-based optimistic locking (`invoices.version`) prevents silent overwrite collisions between concurrent accountants.
4. **Asymmetric Dual-Persona Separation**: Statutory legal references and arithmetic diagnostics are presented to professional accountants, while simple, non-intimidating plain English instructions are displayed to small business shopkeepers on the client portal.

---

## 2. End-to-End Workflow Architecture

The following diagram illustrates the complete lifecycle of a purchase bill through the review and exception management engine:

```mermaid
flowchart TD
    subgraph Intake & Triage
        A["Document Extracted<br/>(status: 'needs_review' | 'draft')"] --> B{"Triage Queue<br/>/app/clients/[id]/bills"}
        B -->|"Clean (0 flags, conf >= 0.92)"| C["Clean Batch Candidate<br/>(up to 50 bills)"]
        B -->|"Flagged / Low Confidence"| D["Exceptions View<br/>(?view=exceptions)"]
        B -->|"All Bills"| E["Comprehensive Queue<br/>(?view=all)"]
    end

    subgraph Batch Operations
        C -->|"Click 'Approve Clean Batch'"| F["approve_clean_batch() RPC"]
        F --> G["Lock Rows FOR UPDATE SKIP LOCKED"]
        G --> H["Verify 0 Flags & Version"]
        H --> I["Batch Status: 'approved'<br/>ITC: 'pending'<br/>Doc: 'done'"]
    end

    subgraph Accountant Workspace ["/app/clients/[id]/bills/[docId]"]
        D -->|"Open Document"| J["Split-Screen Review Workspace"]
        J --> K["Left: High-Res Document Viewer<br/>(Zoom, Pan, Rotate, New Tab)"]
        J --> L["Right: Statutory Fields & Line Items"]
        
        L --> M{"Reviewer Action"}
        M -->|"Keyboard: Tab / Shift+Tab"| N["Fast Field Navigation"]
        M -->|"Accept Look-Alike Repair"| O["suggestGstinRepair() Applied"]
        M -->|"Modify Header / Line Items"| P["Local Form Draft State"]
        M -->|"Ctrl+Enter (Approve)"| Q["Submit Approval"]
        M -->|"Reject / Illegible"| R["Open Rejection Modal"]
        M -->|"Key 'N'"| S["Advance to Next Exception"]
    end

    subgraph Concurrency & Revalidation Loop
        P -->|"Save Draft / Auto-save"| T["save_invoice_edits() RPC"]
        Q -->|"Execute Approval"| U["approve_invoice() RPC"]
        
        T & U --> V{"Version Check<br/>expected_version == db_version?"}
        V -- "No (Version Drift)" --> W["409 Conflict: Concurrent Edit Detected"]
        W --> X["Show Diff Modal & Preserve Draft"]
        
        V -- "Yes (Matches)" --> Y["Lock Row FOR UPDATE"]
        Y --> Z["Server-Side Revalidation Engine<br/>(Pure 22 Rules Engine)"]
        
        Z --> AA{"Has Critical Flags?"}
        AA -- "Yes (Approval Blocked)" --> AB["Return Updated Flags & Version<br/>Status: 'needs_review'"]
        AA -- "No (Validation Passes)" --> AC["Increment version = version + 1<br/>Status: 'approved'<br/>ITC State: 'pending'"]
        AC --> AD["Document status: 'done'<br/>Emit Audit Event (SHA-256)"]
    end

    subgraph Owner Portal Experience ["/portal/bills"]
        R --> AE["Set doc.status = 'failed' / 'needs_rescan'<br/>Set documents.owner_note"]
        AE --> AF["Shopkeeper Portal Banner:<br/>'Please resend clearer photo'"]
        AF --> AG["Shopkeeper Reads Note &<br/>Uploads Replacement Photo"]
        AG --> AH["Triggers Re-Extraction Pipeline"]
        AD --> AI["Shopkeeper Portal View:<br/>'Approved - Tax Credit Pending'"]
    end
```

---

## 3. Route Map & User Navigation Specifications

### Route 1: `/app/clients/[id]/bills?view=exceptions|all` (Accountant Bills & Exceptions Queue)

The primary operational hub for tax accountants managing client document pipelines.

- **URL Structure**:
  - `/app/clients/[id]/bills` (defaults to `view=exceptions`)
  - `/app/clients/[id]/bills?view=exceptions`
  - `/app/clients/[id]/bills?view=all&status=draft&month=112026&page=1`
- **Sub-Views**:
  1. **Exceptions View (`view=exceptions`)**:
     - Filters specifically for invoices requiring manual verification (`invoices.status = 'needs_review'`).
     - Ordered by flag severity (`critical` flags prioritized over `warning` and `info`), then by document submission timestamp.
     - Displays exception badges summarizing failure reasons (e.g. `Supplier GSTIN invalid`, `Math mismatch ₹2.50`, `POS Mismatch`).
  2. **All Bills View (`view=all`)**:
     - Paginated list (20 items per page) of all client purchase bills across all statuses: `uploaded`, `queued`, `processing`, `draft`, `needs_review`, `approved`, `rejected`, `failed`.
     - Supports filter facets: Filing Period (`month=MMYYYY`), Document Status (`status=...`), and Supplier Search.
- **Header Metric Counters**:
  - Real-time counters showing total counts for: **Needs Review** (Amber), **Draft** (Blue), **Approved** (Emerald), **Rejected** (Rose), and **Processing** (Indigo).
- **Clean Batch Approval Action**:
  - Prominent primary CTA button: **"Approve Clean Batch (N)"**.
  - Enabled only when $N > 0$, where $N$ is the count of clean invoices eligible for instant approval (0 critical/warning flags, confidence $\ge 0.92$, max 50).
  - Triggers the `approve_clean_batch()` RPC with optimistic safety guards.

---

### Route 2: `/app/clients/[id]/bills/[docId]` (Interactive Accountant Review Workspace)

A dual-pane, high-productivity workbench designed for rapid data validation and correction.

- **Split-Screen Ergonomics**:
  - **Left Pane (50% / 60% responsive)**: High-resolution document viewer rendering the original scanned PDF, JPEG, or PNG from Supabase Storage via signed preview URLs.
    - Zoom controls: Zoom In (`+`), Zoom Out (`-`), Reset (`100%`), and Fit to Width.
    - Rotation: 90-degree clockwise rotation for sideways mobile camera uploads.
    - Open in New Tab: Direct link for multi-monitor setups.
  - **Right Pane (50% / 40% responsive)**: Structured statutory data editor with collapsible sections:
    1. **Document Status & Validation Alert Banner**: Summarizes active critical or warning flags with legal citations.
    2. **Supplier Verification Panel**: Displays matched vendor profile, GSTIN checksum indicator, and historical invoice context.
    3. **Invoice Header Metadata**: Editable fields for Invoice Number, Invoice Date, Place of Supply, and Reverse Charge indicator.
    4. **Line Items Grid**: Dynamic spreadsheet-like table supporting row addition, deletion, HSN editing, quantity, rate, taxable value, and tax rate overrides.
    5. **Tax Summary & Grand Totals**: Tax breakdown (CGST, SGST, IGST, Cess, Round-off, Total) with real-time arithmetic variance indicator.
    6. **Action Bar**: Fixed bottom footer with Reject, Save Draft, and Approve buttons alongside keyboard shortcut badges.

---

### Route 3: `/portal/bills` (Client Owner Experience)

The mobile-optimized view tailored for small business owners and retail shopkeepers.

- **Role Guard**: Enforces `client_role = 'owner'` or `client_role = 'manager'`.
- **Zero-Mutation Boundary**:
  - Shopkeepers cannot alter taxable values, tax amounts, HSN codes, or approval states.
  - Form input elements for statutory fields are omitted entirely.
- **Plain English Status Badges**:
  - Internal `needs_review` $\rightarrow$ Displayed as *"Under CA Review"* (Blue badge).
  - Internal `approved` $\rightarrow$ Displayed as *"Approved for GST Return"* (Green badge).
  - Internal `rejected` with `illegible` $\rightarrow$ Displayed as *"Please Send Clearer Photo"* (Amber warning card).
- **Photo Replacement Interaction**:
  - When a bill is rejected due to illegibility, the client portal surfaces an action card displaying the accountant's plain English note (e.g., *"Bill corner is torn and total amount is cut off. Please retake photo."*).
  - A one-click **"Upload Replacement Bill"** button opens the mobile camera to capture a replacement photo, associating the new file with the existing document record.

---

## 4. Optimistic Locking Protocol & Concurrency Architecture

### Concurrency Problem Statement

In CA firms handling heavy compliance volumes, multiple staff accountants or articles frequently review invoices simultaneously. Without concurrency controls:
1. Accountant A and Accountant B open the same invoice (`INV-2026-0042`) concurrently.
2. Accountant A corrects the Supplier GSTIN and saves.
3. Accountant B (unaware of A's save) edits a line item price and clicks Save 5 seconds later.
4. Accountant B's write silently overwrites Accountant A's GSTIN correction with the old corrupt value (Lost Update anomaly).

### Integer Version Counter Architecture

GST Saathi enforces strict optimistic concurrency control via a dedicated integer column:
```sql
ALTER TABLE public.invoices ADD COLUMN version integer NOT NULL DEFAULT 1;
```

Every review query returns `invoice.version`. When the client submits an edit or approval action, it must supply `p_expected_version`.

```mermaid
sequenceDiagram
    autonumber
    actor A as Accountant A
    actor B as Accountant B
    participant API as Next.js Server Action
    participant DB as Postgres (RPC)

    Note over A,B: Both fetch Invoice #101 at version = 1
    A->>API: save_invoice_edits(id=101, expected_version=1, patch={...})
    API->>DB: SELECT FOR UPDATE WHERE id=101
    Note over DB: Current DB version is 1. Matches expected_version!
    DB->>DB: Apply edits, recalculate rules, SET version = 2
    DB-->>API: Status 200 OK (new_version = 2)
    API-->>A: Update UI (version = 2)

    Note over B: Accountant B tries to submit edits or approve
    B->>API: save_invoice_edits(id=101, expected_version=1, patch={...})
    API->>DB: SELECT FOR UPDATE WHERE id=101
    Note over DB: Current DB version is 2. Does NOT match expected_version=1!
    DB-->>API: RAISE EXCEPTION 'VERSION_CONFLICT' (HTTP 409)
    API-->>B: Error 409 Conflict: Record Modified by Another User
    Note over B: UI shows Conflict Modal without losing B's local input
```

### Collision Handling & Recovery Protocol

When an optimistic locking conflict (`VERSION_CONFLICT`) occurs:
1. **Never Discard User Input**: The reviewer's unsaved form modifications are retained in browser memory.
2. **Fetch Fresh State**: The client automatically requests the latest server record (`invoices`, `invoice_lines`, `version`).
3. **Field-by-Field Diff Visualizer**:
   - The UI presents a side-by-side modal:
     - **Col 1 (Current Database State)**: Values saved by the other user.
     - **Col 2 (Your Unsaved Edits)**: Conflicting fields entered by the current reviewer.
4. **Resolution Choices**:
   - **"Overwrite with My Changes"**: Re-submits the patch with the newly fetched `version`.
   - **"Discard My Changes & Reload"**: Abandons local edits and updates the form to the latest database version.
   - **"Merge Selectively"**: Allows the user to toggle which field values to apply before saving.

---

## 5. Server-Side Revalidation Engine & Zero-Trust Policy

### Threat Model & Zero-Trust Architecture

In web applications, client-side validation logic can be bypassed via modified network payloads, browser developer tools, or stale frontend state.
- **Rule**: Client-side validation is strictly an ergonomic feature for instantaneous user feedback.
- **Enforcement**: The database RPC and server action layer **never accept validation flags or status transitions from the client**.

### Revalidation Execution Pipeline

Whenever `save_invoice_edits` or `approve_invoice` is invoked, the server executes the pure deterministic validation suite (`validateGstFields` and `validateArithmetic`):

```mermaid
flowchart LR
    A["Raw Client Payload<br/>(Fields & Line Items)"] --> B["Sanitize & Cast Types"]
    B --> C["Fetch Client Master Context<br/>(Business GSTIN, State)"]
    C --> D["Execute Pure Statutory Validators"]
    
    subgraph Engine ["Deterministic Validation (22 Rules)"]
        D --> E["Luhn Mod-36 Checksum"]
        D --> F["POS vs State Consistency"]
        D --> G["Line Tax = Taxable * Rate (+/- ₹1.00)"]
        D --> H["Sum Lines = Header Totals (+/- ₹2.00)"]
        D --> I["Grand Total Math (+/- ₹2.00)"]
        D --> J["Section 16(4) FY Cutoff Check"]
    end
    
    Engine --> K{"Any Critical Flags?"}
    K -- "Yes" --> L["Status forced to 'needs_review'<br/>Approval BLOCKED"]
    K -- "No" --> M["Recalculate Confidence Score"]
    M --> N["Status allowed: 'draft' or 'approved'"]
```

### Mathematical & Statutory Tolerances

1. **Line-Level Arithmetic**:
   $$\left| (\text{taxable\_value} \times \text{tax\_rate}) - (\text{cgst} + \text{sgst} + \text{igst}) \right| \le 1.00$$
   *Tolerates fractional rounding nuances across legacy ERP printing systems.*
2. **Document-Level Totals**:
   $$\left| \sum_{i=1}^n \text{taxable\_value}_i - \text{invoice.taxable\_value} \right| \le 2.00$$
   $$\left| \sum_{i=1}^n \text{tax}_i - (\text{cgst} + \text{sgst} + \text{igst}) \right| \le 2.00$$
3. **Grand Total Consistency**:
   $$\left| (\text{taxable\_value} + \text{cgst} + \text{sgst} + \text{igst} + \text{cess} + \text{round\_off}) - \text{total} \right| \le 2.00$$
4. **Place of Supply Tax Allocation**:
   - If $\text{supplier\_state} = \text{place\_of\_supply}$:
     $$\text{cgst} \ge 0, \quad \text{sgst} \ge 0, \quad \text{igst} = 0$$
   - If $\text{supplier\_state} \ne \text{place\_of\_supply}$:
     $$\text{igst} \ge 0, \quad \text{cgst} = 0, \quad \text{sgst} = 0$$

---

## 6. Dual-Persona Copy Guidelines

To prevent user confusion and maintain professional standards, validation messages are rendered using an asymmetric dual-persona strategy:

- **Accountants**: Receive explicit statutory sections, rule numbers, notifications, and arithmetic variances to substantiate audit decisions.
- **Client Owners**: Receive clear, non-jargon, conversational instructions indicating what needs to be fixed.

### Comprehensive Flag Mapping Table

| Flag Code | Severity | Accountant Copy (Statutory Citation) | Client Owner Copy (Plain English) |
|---|---|---|---|
| `supplier_gstin_missing` | Critical | Supplier GSTIN missing from tax invoice (Section 31(1) of CGST Act requires supplier GSTIN). | Supplier GST number is missing. |
| `supplier_gstin_invalid` | Critical | Supplier GSTIN fails format or Luhn Mod-36 checksum verification. | Supplier GST number looks invalid or has a typo. |
| `buyer_gstin_missing` | Warning | Recipient GSTIN omitted on invoice (Section 31(1)(b) CGST Rules; required for B2B ITC claim). | Your GST number is missing on this purchase bill. |
| `buyer_gstin_mismatch` | Critical | Extracted recipient GSTIN does not match client business GSTIN (Section 16(2)). | The GST number on this bill does not match your business. |
| `state_tax_type_mismatch` | Critical | Tax type mismatch against Place of Supply: intra-state supply charged IGST or inter-state charged CGST+SGST (Sections 7 & 8 of IGST Act). | Tax type (CGST/SGST vs IGST) does not match the supplier state. |
| `entity_type_mismatch` | Warning | Supplier PAN 4th character disagrees with business constitution on record. | Supplier business type does not match their GST number. |
| `invoice_no_missing` | Critical | Invoice serial number could not be located (mandatory under Rule 46(b) of CGST Rules). | Bill or invoice number is missing. |
| `date_missing` | Critical | Invoice issuance date missing (mandatory under Rule 46(c) of CGST Rules). | Invoice date is missing from the bill. |
| `date_unreadable` | Critical | Date string could not be parsed into a calendar date. | Could not read date clearly. |
| `date_in_future` | Critical | Invoice date is beyond current system date (future-dated invoice invalid under Section 31). | The invoice date is in the future. |
| `date_very_old` | Warning | Invoice date is older than statutory financial year cutoff (Section 16(4) ITC deadline). | This bill is very old and tax credit (ITC) may have expired. |
| `line_math_mismatch` | Critical | Line taxable value multiplied by tax rate does not equal line tax within ₹1.00 tolerance. | Check line items: line tax calculation does not add up. |
| `totals_mismatch` | Critical | Sum of line items does not equal header totals within ₹2.00 tolerance. | Check line items: sum of items does not match bill totals. |
| `grand_total_mismatch` | Critical | Taxable value + taxes + round-off does not equal invoice grand total. | The grand total on the bill does not match the sum of items and taxes. |
| `unusual_tax_rate` | Warning | Line tax rate is not in statutory schedule (0, 0.25, 3, 5, 12, 18, 28, 40%). | Unusual GST tax rate found on one or more items. |
| `hsn_missing` | Warning | Line item lacks 4/6/8-digit HSN/SAC code (Notification No. 78/2020 - Central Tax). | HSN code is missing for an item. |
| `not_a_tax_invoice` | Critical | Document appears to be an estimate, delivery challan, or proforma (ineligible for ITC under Rule 36). | This document is not a tax invoice (looks like an estimate, quotation, or delivery challan). |
| `possible_duplicate` | Critical | Invoice number and supplier match an existing bill in this financial year. | A bill with this invoice number and supplier was already uploaded. |
| `low_confidence` | Warning | Overall extraction confidence is below 0.92 acceptance threshold; manual review required. | Some details could not be read clearly; please check before confirming. |
| `illegible` | Critical | Document scan is blurry, dark, torn, or unreadable; statutory fields unverifiable. | The bill image is blurry, dark, or hard to read. |
| `multipage_truncated` | Warning | PDF exceeded 5 pages; trailing pages omitted from extraction. | Bill had more than 5 pages; only the first 5 pages were scanned. |
| `sole_proprietor_data` | Info | Supplier PAN 4th character is 'P' (sole proprietor individual on record). | Supplier is a sole proprietorship business. |

---

## 7. Power-User Keyboard Navigation Specification

During peak tax filing dates (11th and 20th of each month), accountants process hundreds of purchase invoices daily. The workspace implements a zero-mouse keyboard workflow.

### Shortcut Key Reference

| Key Combination | Scope | Action | Behavior & Edge Cases |
|---|---|---|---|
| `Tab` | Form | Next editable field | Advances focus sequentially through header fields, then line item cells. |
| `Shift + Tab` | Form | Previous editable field | Steps backward through fields. |
| `Ctrl + Enter` / `Cmd + Enter` | Workspace | **Approve Bill** | Submits `approve_invoice()`. Disabled if any `critical` flag is unresolved. |
| `N` / `Shift + N` | Workspace | **Next Exception** | Advances immediately to the next bill in the client's `needs_review` queue. |
| `P` | Workspace | Previous Bill | Navigates to the preceding invoice in queue. |
| `Ctrl + S` / `Cmd + S` | Form | Save Draft | Triggers `save_invoice_edits()` with `status = 'draft'`. |
| `R` | Workspace | Reject / Request Rescan | Opens the Rejection & Owner Note modal with auto-focused text area. |
| `Z` | Viewer | Toggle Zoom | Cycles document zoom between Fit Width, 100%, and 150%. |
| `Esc` | Modal / Drawer | Dismiss / Cancel | Closes active modal (Diff visualizer, Rejection dialog) and returns focus to workspace. |

### Focus Management & Accessibility Standards
- When opening an exception, focus automatically lands on the first invalid field (e.g. invalid GSTIN or unreadable date).
- Modals implement strict focus trapping; pressing `Tab` cycles only within modal elements.
- ARIA live regions (`aria-live="polite"`) announce saving status, revalidation results, and error notifications to assistive technologies.

---

## 8. Clean Batch Approval Engine

Reviewing clean, high-confidence invoices one by one imposes unnecessary administrative overhead on tax practitioners. GST Saathi provides a clean batch approval engine.

### Strict Qualification Criteria

An invoice qualifies for Clean Batch Approval **only** if all the following conditions are simultaneously met:
1. **Zero Critical Flags**: `critical_flags_count == 0`.
2. **Zero Warning Flags**: `warning_flags_count == 0`.
3. **High Confidence Metric**: Composite extraction confidence score $\ge 0.92$.
4. **Current Status**: Invoice status must be `draft` or `needs_review`.
5. **Batch Size Limit**: At most **50 invoices** may be approved in a single execution (`MAX_BATCH_SIZE = 50`).

### Database RPC Execution (`approve_clean_batch`)

The batch approval process runs inside an atomic PostgreSQL transaction:
```sql
CREATE OR REPLACE FUNCTION public.approve_clean_batch(
  p_client_id uuid,
  p_max_count integer DEFAULT 50
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
...
```
1. **Lock Candidate Rows**:
   Executes `SELECT id, version FROM public.invoices WHERE client_id = p_client_id AND status IN ('draft', 'needs_review') AND critical_flags_count = 0 AND warning_flags_count = 0 LIMIT p_max_count FOR UPDATE SKIP LOCKED`.
   - `SKIP LOCKED` ensures that if another accountant is actively editing an invoice, it is skipped without blocking the batch.
2. **Atomic Transition**:
   - Updates `invoices.status = 'approved'`, `invoices.itc_state = 'pending'`, and increments `version = version + 1`.
   - Updates corresponding `documents.status = 'done'`.
3. **Audit Trail**:
   - Emits a structured `batch_approved` audit log event with the list of approved IDs and SHA-256 batch manifest hash.

---

## 9. Supplier Verification & Look-Alike GSTIN Repair

### Supplier Verification Panel

Extracted supplier information is cross-referenced in real-time against the firm's `suppliers` registry:
- **Verified Supplier Badge**: Displayed when the extracted GSTIN exactly matches an active supplier with prior approved bills.
- **Historical Context Metrics**:
  - Total historical bills processed for this supplier.
  - Date of last approved invoice.
  - Standard Place of Supply and tax rate historically applied.
- **New Supplier Alert**: Displayed in neutral blue when the GSTIN is legally valid but has never been seen before for this client.

### Positional Look-Alike OCR Repair Engine

Camera-captured paper invoices frequently suffer from OCR misreads between visually identical characters. The `suggestGstinRepair()` engine performs positional substitutions:

```mermaid
flowchart TD
    Raw["Raw Extracted GSTIN<br/>(e.g., '27AABCAI234F1ZO')"] --> Clean["Clean Whitespace & Hyphens"]
    Clean --> LenCheck{"Length == 15?"}
    LenCheck -- "No" --> Reject["No Repair Suggested"]
    LenCheck -- "Yes" --> ValidCheck{"Already Valid Luhn<br/>Mod-36 Checksum?"}
    ValidCheck -- "Yes" --> Valid["Return As-Is (No Repair Needed)"]
    ValidCheck -- "No" --> Positional["Apply Positional Look-Alike Table"]
    
    subgraph Positional Heuristics
        Positional --> P1["Pos 1-2 (State Code):<br/>O->0, I->1, B->8, S->5, Z->2"]
        Positional --> P2["Pos 3-7 (PAN Alpha):<br/>0->O, 1->I, 8->B, 5->S, 2->Z, 6->G"]
        Positional --> P3["Pos 8-11 (PAN Numeric):<br/>O->0, I->1, B->8, S->5, Z->2"]
        Positional --> P4["Pos 12 (PAN Alpha):<br/>Lookalike to Alpha"]
        Positional --> P5["Pos 14 (Statutory 'Z'):<br/>Force 'Z' if 2/7/s"]
    end
    
    P5 --> Mod36{"Candidate Passes<br/>Luhn Mod-36 Checksum?"}
    Mod36 -- "No" --> Unrepairable["Repair Rejected (Invalid Candidate)"]
    Mod36 -- "Yes" --> MatchSuppliers{"Known Suppliers<br/>Supplied?"}
    MatchSuppliers -- "Yes, but no match" --> Unrepairable
    MatchSuppliers -- "Matches Known or No List" --> Suggest["Offer Repair Suggestion<br/>'27AABCA1234F1Z0' -> '27AABCA1234F1Z0'"]
```

### Reviewer Confirmation UI
- When a repair is suggested, the workspace does **not** auto-apply it silently.
- An amber repair callout appears directly beneath the input field:
  $$\text{"Suggested OCR Repair: "} \mathbf{27AABCA1234F1Z5} \text{ (Converted 'I' to '1' and 'O' to '0')}$$
- Clicking **"Accept Repair"** immediately patches the field, triggers server-side revalidation, clears the `supplier_gstin_invalid` flag, and refreshes the Supplier Verification Panel.

---

## 10. Owner Interaction & Rescan Workflow

When physical purchase bills are badly crumpled, grease-stained, or truncated, automated extraction cannot legally verify tax particulars.

```mermaid
sequenceDiagram
    autonumber
    actor CA as Accountant (Review Workspace)
    participant API as Next.js Server Action
    participant DB as Postgres
    actor Owner as Shopkeeper (Portal)

    CA->>API: reject_invoice(docId, reason='illegible', owner_note='Amount cut off at fold')
    API->>DB: UPDATE invoices SET status = 'rejected'
    API->>DB: UPDATE documents SET status = 'failed', owner_note = 'Amount cut off at fold'
    DB-->>API: 200 OK
    API-->>CA: Advance to Next Exception

    Note over Owner: Shopkeeper opens /portal/bills
    Owner->>API: Fetch Bills List
    API->>DB: SELECT * FROM documents WHERE client_id = client.id
    DB-->>API: Document with status='failed' and owner_note
    API-->>Owner: Render Rescan Banner: "Please retake photo - Amount cut off at fold"
    
    Owner->>API: Upload replacement photo (camera capture)
    API->>DB: Re-enqueue document (status = 'queued')
    Note over DB: Worker triggers re-extraction pipeline
```

### Owner Safety Invariants
1. **Zero Access to Statutory Fields**: The owner portal provides zero affordances to edit tax rates, CGST/SGST/IGST values, or HSN codes.
2. **Encapsulated Notes**: The `owner_note` field on `documents` contains client-safe plain text; internal CA audit comments are stored separately in `invoice_audits` and never exposed across the portal boundary.

---

## 11. Database & Security Definer RPC Contracts

The review workflow is powered by migration `supabase/migrations/20261101000150_review.sql`.

### Core Schema Definitions
```sql
-- Concurrency control version counter
ALTER TABLE public.invoices 
ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;

-- Client-facing rescan communication
ALTER TABLE public.documents 
ADD COLUMN IF NOT EXISTS owner_note text;

-- Index for exception queues
CREATE INDEX IF NOT EXISTS idx_invoices_needs_review 
ON public.invoices (client_id, status, critical_flags_count DESC, created_at ASC)
WHERE status = 'needs_review';
```

### Security Definer RPCs

All RPCs execute with `SECURITY DEFINER` and hardened `SET search_path = ''` to prevent search-path hijacking.

#### 1. `approve_invoice(p_invoice_id uuid, p_expected_version integer)`
- **Authorization**: Verifies `is_firm_member(auth.uid(), v_firm_id, 'staff')`.
- **Locking**: Row-level lock `SELECT version FROM public.invoices WHERE id = p_invoice_id FOR UPDATE`.
- **Concurrency Check**: If `version != p_expected_version`, raises exception `VERSION_CONFLICT (409)`.
- **Validation Guard**: Verifies `critical_flags_count = 0`. If critical flags remain, raises `UNRESOLVED_CRITICAL_FLAGS`.
- **State Transition**:
  - `invoices.status = 'approved'`
  - `invoices.itc_state = 'pending'`
  - `invoices.version = version + 1`
  - `documents.status = 'done'`
- **Audit**: Writes record to `invoice_audits` with SHA-256 hash of invoice state.

#### 2. `save_invoice_edits(p_invoice_id uuid, p_expected_version integer, p_patch jsonb)`
- **Authorization**: Enforces staff firm role.
- **Concurrency Check**: Locks row `FOR UPDATE` and verifies version match.
- **Updates**: Applies updates to header fields, line items, and updates `extraction_fields` (`final_value`, `modified_by`, `modified_at`).
- **Revalidation**: Recomputes totals and sets `invoices.version = version + 1`.

#### 3. `reject_invoice(p_invoice_id uuid, p_reason text, p_owner_note text)`
- **Authorization**: Enforces staff firm role.
- **State Transition**: Sets `invoices.status = 'rejected'`, `documents.status = 'failed'`, and records `documents.owner_note = p_owner_note`.
- **Audit**: Emits `invoice_rejected` audit event.

#### 4. `approve_clean_batch(p_client_id uuid, p_max_count integer DEFAULT 50)`
- **Authorization**: Enforces staff firm role for client's firm.
- **Selection**: Selects up to 50 rows matching `status IN ('draft', 'needs_review') AND critical_flags_count = 0 AND warning_flags_count = 0 FOR UPDATE SKIP LOCKED`.
- **Batch Update**: Sets all matched invoices to `status = 'approved'`, `itc_state = 'pending'`, and corresponding documents to `status = 'done'`.

---

## 12. Audit Trail & Statutory Non-Repudiation

Under Rule 56 of the CGST Rules, 2017, registered businesses and their authorized representatives must maintain true and correct accounts of all goods or services supplied or received.

Every approval, edit, or rejection in the Review Workspace generates an immutable audit entry in `public.invoice_audits`:
- `audit_id`: UUID primary key.
- `invoice_id`: Target invoice reference.
- `action`: `invoice_approved`, `invoice_edited`, `invoice_rejected`, or `batch_approved`.
- `performed_by`: Supabase Auth UUID of the accountant.
- `timestamp`: UTC microsecond timestamp.
- `payload_sha256`: Cryptographic SHA-256 digest of the invoice header, line items, and statutory allocations at the moment of the action.
- `version`: Version integer at time of audit record.

This ensures full non-repudiation during tax authority assessments, enabling CA firms to prove exactly who verified each bill and that no alterations occurred post-approval.
