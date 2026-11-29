# Document Intake & Vernacular Voice Notes Specification

This document provides the definitive architectural specification, operational protocols, security boundaries, and queue management workflows for the **Intake Associate Role** and **Multilingual Voice-Note Intake** in **GST Saathi**.

---

## 1. Executive Summary & Ground Truth Rationale

In Tier-2, Tier-3, and rural commercial hubs across India, small retail shopkeepers (kirana merchants, traders, hardware dealers) face steep operational barriers when interacting with digital tax systems:
1. **Paper bills and handwritten receipts**: Many small merchants receive crumpled, hand-written, or carbon-copy paper slips from local suppliers.
2. **Cyber cafe and scanning associates**: Rather than using modern smartphones, merchants frequently drop off folders of physical bills at local cyber cafes or scanning centers once a week.
3. **Spoken contextual nuances**: A bill might lack clear details, but the owner knows: *"I paid 4,500 rupees cash to Sharmaji for packaging boxes on Monday, balance on credit"*.

To bridge this reality without compromising statutory compliance or exposing sensitive client financial ledgers, GST Saathi introduces:
- The **Intake Associate Role (`'intake'`)**: A restricted junior staff or cafe operator persona dedicated exclusively to uploading, triaging, and quality-checking raw bills.
- **Vernacular Voice Notes Intake**: 120-second audio recordings in **Hindi (`hi`)**, **Marathi (`mr`)**, or **English (`en`)** accompanying physical document uploads.

---

## 2. Hard Statutory Boundaries & Security Invariants

### 2.1 The Untrusted Text Guarantee
> [!IMPORTANT]
> **Voice notes are notes for humans, never used for tax math.**
> 
> Under NO circumstances shall voice transcripts, speech-to-text outputs, or audio analyses be fed into:
> - Automated invoice field extraction engines (total, taxable amount, CGST, SGST, IGST, Cess).
> - GSTR-2B or IMS reconciliation algorithms.
> - Statutory outward tax liability calculations or GSTR-1/GSTR-3B filings.
> - Vendor PAN or GSTIN validation routines.

Transcripts are strictly supplemental, human-to-human communication aids. Every UI surface rendering a transcript must prominently display the amber **"Not verified"** warning badge (`role="status"`) and the statutory disclaimer notice.

### 2.2 Audio File Security & Magic-Byte Sniffing
- **Private Storage Bucket**: Audio recordings are stored in the private Supabase storage bucket `"voice"` with strict folder tenancy: `firms/<firm_id>/clients/<client_id>/<doc_id>/...`.
- **5 MB Size Limit**: Hard ceiling enforced at proxy and storage layers (`MAX_VOICE_FILE_SIZE_BYTES = 5,242,880`).
- **Binary Magic-Byte Sniffing**: Client-provided MIME types and file extensions are completely ignored. The server verifies binary header signatures:
  - `webm`: EBML container signature (`0x1A 0x45 0xDF 0xA3`)
  - `mp3`: ID3v2 header (`0x49 0x44 0x33`) or MPEG Layer-3 frame sync (`0xFF 0xFB`, `0xFF 0xFA`, `0xFF 0xF3`, `0xFF 0xF2`)
  - `m4a`: ISO Base Media File Format box structure (`ftypM4A`)
  - `wav`: RIFF container with WAVE format (`RIFF....WAVE`)
- All executable files, scripts, PDFs, and images submitted to the voice endpoint are rejected upfront.

---

## 3. Intake Associate Role Specification

### 3.1 Role Definition
- **Database Enum**: `public.firm_role` value `'intake'` (added via `ALTER TYPE public.firm_role ADD VALUE IF NOT EXISTS 'intake';`).
- **Target Persona**: Cyber cafe scanning assistant, junior clerk, or firm document ingestion trainee.
- **Home Route**: `/app/intake`.

### 3.2 Access Control Matrix & RLS Policies

| Resource / Route | Firm Admin (`admin`) | Firm Staff (`staff`) | Intake Associate (`intake`) | Client Owner (`owner`) |
|---|---|---|---|---|
| Document Upload & Queue (`/app/intake`) | Full Access | Full Access | **Read & Triage Only** | Denied |
| Inward Purchase Bills (`/app/clients/[id]/bills`) | Full Access | Full Access | **STRICTLY DENIED** | View Own Bills Only |
| GSTR-2B Ingestion & Review (`/app/gstr2b`) | Full Access | Full Access | **STRICTLY DENIED** | Denied |
| Reconciliation Engine (`/app/reconciliation`) | Full Access | Full Access | **STRICTLY DENIED** | Denied |
| Supplier Discrepancy Cases (`/app/cases`) | Full Access | Full Access | **STRICTLY DENIED** | Denied |
| Statutory Exports (`/app/clients/[id]/returns`) | Full Access | Full Access | **STRICTLY DENIED** | Denied |
| Platform Administration (`/app/admin`) | Platform Admin Only | Denied | **STRICTLY DENIED** | Denied |

### 3.3 Database Level Enforcement
1. `public.is_firm_staff_or_admin(firm uuid)`: Security-definer helper checking `role in ('admin', 'staff')`.
2. Row-Level Security (RLS) on `public.invoices`, `public.reconciliation_runs`, `public.reconciliation_results`, `public.cases`, and `public.exports` enforces that `intake` members receive zero rows on SELECT, and are rejected on INSERT/UPDATE/DELETE.
3. Proxy layer (`src/proxy.ts` and `src/lib/auth/roles.ts`) intercepts any intake user navigating to `/app`, `/app/cases`, `/app/admin`, or `/app/clients/*` and issues a clean `307 Redirect` to `/app/intake`.

---

## 4. Intake Queue Workflows

The intake verification queue at `/app/intake` allows operators to process high volumes of paper documents rapidly:

```
[ Raw Document Intake ]
  - Cyber Cafe Scanner (batch PDF)
  - Mobile Camera Snapshot (JPEG/PNG)
  - Portal Upload + Voice Note
          │
          ▼
[ /app/intake Queue ]
  - Verify Legibility & Alignment
  - Listen to Attached Audio Note (VoiceNotePlayer)
  - Read Untrusted Transcript ("Not verified")
          │
     ┌────┴──────────────────────────────┐
     ▼                                   ▼
[ "Looks complete" ]            [ "Ask owner to resend" ]
  - Marks doc as 'queued'         - Marks doc as 'needs_review'
  - Promotes to OCR extraction    - Attaches owner_note explanation
  - Ready for auto-extraction     - Owner alerted in /portal
```

### 4.1 Queue Actions
1. **"Looks complete"**:
   - Operator confirms the receipt image or scan is legible and complete.
   - Updates `documents.status = 'queued'`, making it immediately eligible for the OCR pipeline (`src/lib/extraction/runner.ts`).
2. **"Ask owner to resend"**:
   - Operator notes a blurry image, cropped GSTIN, or missing bottom total.
   - Records an explanation in `documents.owner_note` (e.g., *"Invoice number cut off at right corner; please take flat top-down photo"*).
   - Sets `documents.status = 'needs_review'`, prompting the client owner in `/portal/bills` to submit a replacement.

---

## 5. Multilingual Owner Portal Integration

The Owner Portal (`/portal`) natively supports **English (`en`)**, **Hindi (`hi`)**, and **Marathi (`mr`)**:
- **Type-Safe Dictionary**: Defined across `src/lib/i18n/{en,hi,mr}.ts`.
- **Zero Hardcoded Strings**: All client-facing copy is loaded via message keys (`nav.*`, `uploadPanel.*`, `voiceNote.*`, `resendPrompt.*`).
- **Native Review Comment**: Regional language files start with `// NEEDS_NATIVE_REVIEW` to flag strings for periodic accountant and native translator sign-off.
- **Language Resolution Hierarchy**:
  1. Explicit user cookie preference (`gst_lang` cookie).
  2. Client entity preferred language (`clients.language` / `preferred_language`).
  3. Default fallback to Indian English (`en`).
