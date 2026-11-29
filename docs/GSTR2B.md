# Form GSTR-2B & Invoice Management System (IMS) Inward Record Architecture

> [!NOTE]
> **Validated Against Synthetic Portal Schemas Only**
> As documented in [RULES_TO_VERIFY.md](file:///docs/RULES_TO_VERIFY.md), parser logic is structured according to the official GSTN GSTR-2B API specification and synthetic portal dumps. Live portal JSON/CSV validation by an empanelled Chartered Accountant is scheduled prior to final deployment.

---

## 1. Executive Summary

Under Section 16(2)(aa) of the Central Goods and Services Tax (CGST) Act, 2017, a registered recipient is entitled to claim Input Tax Credit (ITC) only if the details of the invoice or debit note have been furnished by the supplier in their Form GSTR-1/IFF and communicated to the recipient in Form GSTR-2B.

With the rollout of the **Invoice Management System (IMS)**, taxpayers can review inward supplies, mark them as **Accept**, **Reject**, or leave them **Pending** (subject to statutory limits for credit notes), and recompute their GSTR-2B prior to filing GSTR-3B.

GST-Sathi provides an end-to-end inward record import pipeline that ingests portal JSON exports and IMS CSV dumps, normalizes document numbers, enforces strict multi-tenant boundaries, and persists structured records for deterministic matching.

---

## 2. Ingestion Pipeline Architecture

```
                    ┌─────────────────────────┐
                    │ Client Document Upload  │
                    │  (Portal JSON or CSV)   │
                    └───────────┬─────────────┘
                                │
                                ▼
                    ┌─────────────────────────┐
                    │ Storage (Private Bucket)│
                    │   & SHA-256 Checksum    │
                    └───────────┬─────────────┘
                                │
                                ▼
       ┌────────────────────────┴────────────────────────┐
       │                                                 │
  (JSON Format)                                     (CSV Format)
       │                                                 │
       ▼                                                 ▼
┌─────────────────────────┐                       ┌─────────────────────────┐
│  parseGstr2bJson()      │                       │  parseGstr2bCsv()       │
│  - Zod validation       │                       │  - Header auto-detect   │
│  - B2B, B2BA, CDNR      │                       │  - Column mapping       │
│  - Credit note inversion│                       │  - Date parsing         │
└──────────────┬──────────┘                       └───────────┬─────────────┘
               │                                              │
               └──────────────────────┬───────────────────────┘
                                      │
                                      ▼
                        ┌───────────────────────────┐
                        │ Recipient GSTIN Check     │
                        │ - Mismatch Barrier        │
                        │ - User Confirmation Gate  │
                        └─────────────┬─────────────┘
                                      │
                                      ▼
                        ┌───────────────────────────┐
                        │ Duplicate File Hash Check │
                        │ - Reject duplicate import │
                        └─────────────┬─────────────┘
                                      │
                                      ▼
                        ┌───────────────────────────┐
                        │ Atomic RPC                │
                        │ import_gstr2b_batch()     │
                        │ - Replace period records  │
                        │ - Set is_recompute flag   │
                        │ - Dedup record insertion  │
                        └───────────────────────────┘
```

---

## 3. Database Schema Mapping (Migration 160)

### 3.1 `gstr2b_imports`
Tracks each imported batch per client and return period.

| Column | Type | Description |
|---|---|---|
| `id` | `uuid` | Primary Key |
| `firm_id` | `uuid` | Tenancy: Firm identifier |
| `client_id` | `uuid` | Tenancy: Client business identifier |
| `return_period_fp` | `text` | Return period in `MMYYYY` format (e.g. `042026`) |
| `file_hash` | `text` | SHA-256 digest of original document for deduplication |
| `status` | `text` | Import status (`pending`, `completed`, `failed`) |
| `record_count` | `integer` | Count of successfully imported inward records |
| `error` | `text` | Error details if import failed |
| `created_at` | `timestamptz` | Import creation timestamp |

### 3.2 `gstr2b_records`
Stores itemized inward supply records from GSTR-2B tables (B2B, B2BA, CDNR, CDNRA).

| Column | Type | Description |
|---|---|---|
| `id` | `uuid` | Primary Key |
| `import_id` | `uuid` | FK to `gstr2b_imports.id` |
| `firm_id` | `uuid` | Tenancy: Firm identifier |
| `client_id` | `uuid` | Tenancy: Client business identifier |
| `section` | `text` | Portal table: `b2b`, `b2ba`, `cdnr`, `cdnra`, `isd`, `impg` |
| `supplier_gstin` | `text` | 15-character uppercase GSTIN of supplier |
| `supplier_name` | `text` | Trade or legal name from portal |
| `recipient_gstin` | `text` | Recipient GSTIN from portal header |
| `doc_no` | `text` | Original invoice or credit note number |
| `doc_no_norm` | `text` | Normalized invoice number for fuzzy/exact matching |
| `doc_date` | `date` | Statutory document date (`YYYY-MM-DD`) |
| `supplier_filing_date`| `date` | Date supplier filed GSTR-1/IFF |
| `doc_type` | `text` | `INV` (Invoice), `CRN` (Credit Note), `DBN` (Debit Note) |
| `is_credit_note` | `boolean` | `true` if document reduces recipient liability |
| `taxable_value` | `numeric(12,2)`| Taxable value (inverted negative for credit notes) |
| `cgst` | `numeric(12,2)`| Central Tax amount (negative for credit notes) |
| `sgst` | `numeric(12,2)`| State/UT Tax amount (negative for credit notes) |
| `igst` | `numeric(12,2)`| Integrated Tax amount (negative for credit notes) |
| `cess` | `numeric(12,2)`| Cess amount (negative for credit notes) |
| `itc_available` | `boolean` | `true` if portal marks ITC available |
| `itc_reason` | `text` | Ineligibility reason code if `itc_available` is false |
| `ims_action` | `text` | `accept`, `reject`, `pending`, `no_action` |
| `source_format` | `text` | `json` or `csv` |

**Deduplication Constraint:**
```sql
ALTER TABLE gstr2b_records
  ADD CONSTRAINT uq_gstr2b_records_dedup
  UNIQUE (import_id, section, supplier_gstin, doc_no_norm);
```

---

## 4. Normalization Rules (`normalizeInvoiceNo`)

Portal exports and ERP purchase bills often differ in separator punctuation, whitespace, and leading zeros:
- Portal: `25-26/089`
- Purchase Register: `2526/89`
- Physical Bill: `INV - 00089`

### Algorithm
```typescript
export function normalizeInvoiceNo(raw: string): string {
  if (!raw) return '';
  const upper = raw.toUpperCase().trim();
  const segments = upper.split(/[^A-Z0-9]+/);
  const normalizedSegments = segments
    .filter((s) => s.length > 0)
    .map((s) => (/^\d+$/.test(s) ? s.replace(/^0+/, '') || '0' : s));
  return normalizedSegments.join('');
}
```

### Examples
| Raw Input | Normalized Output |
|---|---|
| `INV-2026-00089` | `INV202689` |
| `25-26/089` | `252689` |
| `2526/89` | `252689` |
| `BILL / 001` | `BILL1` |
| `0000` | `0` |

---

## 5. Credit Note & Debit Note Inversion

In Form GSTR-2B, credit notes (`section = 'cdnr' | 'cdnra'`) reduce the recipient's eligible input tax credit:
1. `is_credit_note` is set to `true`.
2. `taxable_value`, `cgst`, `sgst`, `igst`, and `cess` are stored with **negative signs** (`-Math.abs(val)`).
3. Debit notes remain positive since they augment tax liability and credit eligibility.

---

## 6. Duplicate Detection & Recompute Cycle

1. **Duplicate File Hash:**
   If a user re-uploads an identical file (matched via `file_hash = SHA256(content)`), the action blocks execution with:
   > *"This file was already imported on DD/MM/YYYY for period MMYYYY."*

2. **Recompute Import (Amended Period Data):**
   If a client uploads a revised GSTR-2B or updated IMS export for a period that already has completed imports:
   - The RPC marks `is_recompute = true`.
   - Previous inward records for that return period are purged or archived.
   - New records are inserted within the same atomic transaction.
   - Cache keys and route views (`/app/clients/[id]/gstr2b`, `/app/clients/[id]/bills`) are revalidated.

---

## 7. Security, Tenancy & Permissions

- **Firm Staff Restriction:** Only users with `role IN ('staff', 'admin')` in the active firm can trigger imports or modify rules.
- **Client Owner Access:** Client portal owners (`role = 'owner'`) have read-only access to imported GSTR-2B summaries and cannot execute imports or RPCs.
- **RPC Privileges:** `import_gstr2b_batch` revokes `EXECUTE` from `PUBLIC` and `anon`; granted exclusively to `authenticated`. Inside the function, `search_path = ''` prevents search path hijacking, and firm tenancy checks verify `clients.firm_id = auth_firm_id()`.
