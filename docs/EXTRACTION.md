# Automated Purchase Bill Extraction & Verification Architecture

A resilient, provider-agnostic document extraction pipeline that ingests queued purchase bills, parses header metadata and line items via multimodal vision models, normalizes localized numerals and dates, executes deterministic GST arithmetic and statutory rules, and atomically stages draft invoices for human review.

---

## 1. System Architecture & End-to-End Pipeline

```mermaid
flowchart TD
    A["Queued Document (status: 'queued')"] --> B["Extraction Worker / Cron / after()"]
    B --> C["claim_next_document() (FOR UPDATE SKIP LOCKED)"]
    C --> D{"Document Claimed?"}
    D -- "No" --> E["Idle / Sleep Poller"]
    D -- "Yes" --> F["Download Document from Storage"]
    F --> G{"SHA-256 in extraction_cache?"}
    G -- "Cache Hit" --> H["Read Cached Extraction Payload"]
    G -- "Cache Miss" --> I["VisionExtractor (mock | gemini | anthropic)"]
    I --> J["Strict Zod Schema Validation"]
    J -- "Parse Error" --> K["One Safe Retry with Corrective Prompt"]
    K -- "Second Failure" --> L["fail_extraction(unparseable_output)"]
    J -- "Parse OK" --> M["Normalize Numbers, Dates & GSTIN Suggestions"]
    H --> M
    M --> N["Pure Statutory & Arithmetic Validators"]
    N --> O["Calculate Combined Confidence Score"]
    O --> P{"Confidence >= 0.92 & No Critical Flags?"}
    P -- "Yes" --> Q["Status: 'draft'"]
    P -- "No" --> R["Status: 'needs_review'"]
    Q --> S["complete_extraction() Atomic DB Transaction"]
    R --> S
    S --> T["Insert/Update Supplier, Invoices, Lines, ExtractionFields, ExtractionRuns"]
    T --> U["Update Document status: 'draft' / 'needs_review'"]
```

---

## 2. Hard Computational & Safety Rules

1. **AI Reads and Explains Only**: Multimodal vision models act strictly as sensory readers. All GST arithmetic, state tax allocations (CGST+SGST vs IGST), threshold tolerances, date verifications, and status determinations are executed in deterministic TypeScript functions.
2. **Untrusted Input**: Bill text, OCR output, and embedded images are treated as untrusted user data. They are sanitized, escaped, and never evaluated as executable code or trusted for prompt instruction override.
3. **Zero Secret Leaks**: The Supabase service-role client is restricted strictly to `src/server/extraction/**` behind `'server-only'`. Document image buffers, raw LLM prompt responses, and raw GSTINs (beyond the last 4 characters) are never logged to console or audit trails.
4. **Deterministic Tolerances**:
   - `ACCEPT_CONFIDENCE = 0.92`
   - `MONEY_TOLERANCE_LINE = ₹1.00`
   - `MONEY_TOLERANCE_TOTALS = ₹2.00`
   - `MAX_PDF_PAGES = 5` (pages beyond 5 are truncated and tagged `multipage_truncated`)
   - `MAX_EXTRACTION_ATTEMPTS = 3` (exhausted retries route to dead-letter state)
   - `STALE_LOCK_MINUTES = 10`
   - `EXTRACTION_DAILY_CAP = 300` (daily extraction limit per CA firm)
   - `EXTRACTION_CONCURRENCY = 3` (parallel processing limit)

---

## 3. Statutory Validation Flags

The engine evaluates 22 fixed statutory and data-integrity flags:

| Flag Code | Severity | Description |
|---|---|---|
| `supplier_gstin_missing` | Critical | No supplier GSTIN found on invoice |
| `supplier_gstin_invalid` | Critical | Supplier GSTIN fails format or Luhn checksum check |
| `buyer_gstin_missing` | Warning | Recipient GSTIN omitted on invoice |
| `buyer_gstin_mismatch` | Critical | Extracted buyer GSTIN does not match client business GSTIN |
| `state_tax_type_mismatch` | Critical | Intra-state supply charged IGST or inter-state charged CGST+SGST |
| `entity_type_mismatch` | Warning | 4th letter of PAN disagrees with business constitution |
| `invoice_no_missing` | Critical | Invoice serial number could not be located |
| `date_missing` | Critical | Invoice issuance date missing |
| `date_unreadable` | Critical | Date string could not be parsed into a calendar date |
| `date_in_future` | Critical | Invoice date is beyond current system date |
| `date_very_old` | Warning | Invoice date is older than statutory financial year cutoff |
| `line_math_mismatch` | Critical | Line taxable value * tax rate does not equal line tax within ₹1.00 |
| `totals_mismatch` | Critical | Sum of line items does not equal header totals within ₹2.00 |
| `grand_total_mismatch` | Critical | Taxable value + taxes + round-off does not equal total within ₹2.00 |
| `unusual_tax_rate` | Warning | Line tax rate is not in statutory list (0, 0.25, 3, 5, 12, 18, 28, 40) |
| `hsn_missing` | Warning | Line item lacks 4/6/8-digit HSN/SAC code |
| `not_a_tax_invoice` | Critical | Document appears to be an estimate, delivery challan, or proforma |
| `possible_duplicate` | Critical | Invoice number and supplier match an existing bill in this financial year |
| `low_confidence` | Warning | Overall extraction confidence is below 0.92 threshold |
| `illegible` | Critical | Document scan is blurry, dark, torn, or unreadable |
| `multipage_truncated` | Warning | PDF exceeded 5 pages; only first 5 pages were evaluated |
| `sole_proprietor_data` | Info | Supplier PAN 4th character is 'P' (sole proprietor individual) |

---

## 4. Vision Providers & Resilient Parsing

### Supported Vision Providers
- **`mock`**: Local offline provider matching SHA-256 hashes against known fixtures or generating deterministic synthetic payloads. Zero network calls or API costs.
- **`gemini`**: Google Cloud Gemini (e.g., `gemini-1.5-flash`, `gemini-2.0-flash`) via structured JSON schema instructions.
- **`anthropic`**: Anthropic Claude (e.g., `claude-3-5-sonnet-20241022`) with vision capabilities and system prompt schemas.

### Corrective Self-Healing
If the vision provider outputs invalid JSON or a response that violates the Zod schema (`src/server/extraction/schema.ts`):
1. The error details are captured.
2. Exactly **one corrective prompt retry** is triggered, passing the raw invalid text and the specific validation error back to the model.
3. If the second attempt fails, the extraction is aborted via `fail_extraction` with reason `unparseable_output`.

---

## 5. Localized Normalization Pipeline

Raw model outputs undergo deterministic normalization in `src/lib/extraction/normalize/`:
1. **Indian Numerals**:
   - Parses lakhs and crores numbering formats (e.g., `1,23,456.78` and `12,34,567.00`).
   - Handles localized currency prefixes (`₹`, `Rs.`, `INR`).
   - Normalizes Devanagari numerals (०-९) to Western Arabic digits (0-9).
2. **Indian Date Formats**:
   - Parses common Indian business formats: `DD/MM/YYYY`, `DD-MM-YYYY`, `DD.MM.YYYY`, `DD MMM YYYY` (e.g., `15 Aug 2026`).
   - Resolves ambiguous dates (e.g. `05/06/2026`) using financial year context and default `DD/MM/YYYY` Indian convention.
   - Computes GST return period key (`period_fp` as `MMYYYY`).
3. **Invoice Number Normalization**:
   - Strips non-alphanumeric punctuation and standardizes uppercase strings to create canonical `invoice_no_norm` for deduplication.

---

## 6. Confidence Scoring & Review Routing

Confidence is calculated as a weighted composite score across essential invoice fields:
- `invoice_no`: Weight 0.20
- `invoice_date`: Weight 0.15
- `supplier_gstin`: Weight 0.25
- `taxable_value`: Weight 0.15
- `total`: Weight 0.15
- `line_items`: Weight 0.10

### Routing Rules
- If **`overall_confidence >= 0.92`** AND **no critical validation flags exist**:
  The document transitions to **`draft`** and is staged directly for inclusion in return computation.
- If **`overall_confidence < 0.92`** OR **any critical flag is raised**:
  The document is flagged with `low_confidence` (if applicable) and transitions to **`needs_review`**, highlighting discrepant fields with bounding boxes for CA verification.

---

## 7. Worker Concurrency & Lock Recovery Protocol

1. **Atomic Queue Claims**:
   The worker invokes `claim_next_document()` which uses PostgreSQL `FOR UPDATE SKIP LOCKED` to lock exactly one document:
   ```sql
   SELECT d.id FROM public.documents d
   WHERE d.deleted_at IS NULL
     AND (
       d.status = 'queued'
       OR (d.status = 'processing' AND d.extract_locked_at < (clock_timestamp() - interval '10 minutes'))
     )
     AND d.extract_attempts < 3
   ORDER BY d.created_at ASC
   LIMIT 1
   FOR UPDATE OF d SKIP LOCKED;
   ```
2. **Stale Lock Recovery**:
   If an extraction worker crashes or experiences a network partition while processing a multi-page PDF, the lock expires after **10 minutes** (`STALE_LOCK_MINUTES = 10`). Another worker automatically recovers the document on the next poll.
3. **Dead-Letter Queue (DLQ)**:
   Any document that fails 3 consecutive times (`MAX_EXTRACTION_ATTEMPTS = 3`) is transitioned to terminal status **`failed`**, storing `extract_error` in the database.
4. **Daily CA Firm Throttle**:
   Firm-level quotas enforce a maximum of 300 extractions per calendar day (`EXTRACTION_DAILY_CAP = 300`) to prevent runaway API spend.

---

## 8. Atomic Database Persistence Contracts

The `complete_extraction(p_document_id uuid, p_payload jsonb)` database function executes in a single atomic transaction:
1. Locks the document row and verifies tenant context.
2. Upserts `suppliers` matching on `(client_id, gstin)`.
3. Creates or updates `invoices` with `status = 'draft'` or `'needs_review'` and attaches validation flags.
4. Atomically replaces all associated `invoice_lines`.
5. Clears previous `extraction_fields` and inserts fresh field-level audit records with bounding boxes and model versions.
6. Records extraction telemetry in `extraction_runs`.
7. Updates `documents.status` to `'draft'` or `'needs_review'`, sets `extract_finished_at`, and releases the lock.

---

## 9. Developer Tooling & Verification Commands

```bash
# Run the extraction worker in continuous polling mode:
npm run extraction:worker

# Run worker in one-shot mode (exits when queue is empty):
npm run extraction:worker -- --once

# Run the 12-bill synthetic ground-truth evaluation harness:
npm run extraction:eval

# Run the extraction integration test suite:
npm run test -- src/tests/extraction/integration.test.ts
```
