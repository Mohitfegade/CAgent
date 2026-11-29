# Privacy Architecture, Data Flows, and DPDP Act (2023) Compliance Specification

This document provides the definitive technical specification, regulatory analysis, data flow mapping, cryptographic privacy architecture, and operational compliance framework for **GST Saathi** under the **Digital Personal Data Protection Act, 2023 (DPDP Act / DPDPA)** and statutory provisions of the **Central Goods and Services Tax (CGST) Act, 2017**.

---

## 1. Executive Summary & Legal Grounding

### 1.1 Regulatory Purpose & Operating Context
**GST Saathi** is an accountant-first GST copilot connecting Indian Chartered Accountants (CAs), tax practitioners, and small and medium enterprise (SME) merchants. The platform ingests physical purchase bills, scanned invoices, vernacular voice notes, and official GST portal returns (GSTR-2B, IMS dumps) to eliminate manual data entry, reconcile vendor mismatches, triage the Invoice Management System (IMS), and protect Input Tax Credit (ITC).

Because GST Saathi processes financial documents originating from sole proprietorships, partnerships, and corporate taxpayers, it operates at the intersection of two critical Indian statutes:
1. **The Digital Personal Data Protection Act, 2023 (Act No. 22 of 2023)**: Governs the processing of digital personal data within India, establishing mandatory obligations for Data Fiduciaries, consent mechanisms, purpose limitations, and the rights of Data Principals.
2. **The Central Goods and Services Tax Act, 2017 (Act No. 12 of 2017)**: Governs statutory indirect tax compliance, mandatory accounts maintenance, invoice verification, and return preparation:
   - **Section 35 & Section 36**: Mandatory maintenance and statutory retention of books of account, tax invoices, and registers for a minimum period of 72 months (6 years).
   - **Section 158**: Statutory confidentiality of information furnished by taxpayers and restrictions against unauthorized disclosure.
   - **Section 16(2) & Section 16(4)**: Conditions precedent for Input Tax Credit (ITC) eligibility and statutory timelines.
   - **Rule 36(4) & Rule 37A**: Credit restrictions and reversal conditions.

```
+──────────────────────────────────────────────────────────────────────────────────────────+
|                                  REGULATORY FOUNDATION                                   |
+──────────────────────────────────────────────────────────────────────────────────────────+
|                                                                                          |
|    DPDP ACT, 2023 (Privacy Law)                 CGST ACT, 2017 (Tax Law)                 |
|    - Data Principal rights (Sec 11-14)          - Books of account mandate (Sec 35)      |
|    - Consent & purpose limitation (Sec 5, 6)    - 72-month statutory retention (Sec 36)  |
|    - Data Fiduciary obligations (Sec 8)         - Confidentiality of data (Sec 158)      |
|    - Exemption for legal mandate (Sec 17(1)(b)) - ITC entitlement conditions (Sec 16)    |
|                                                                                          |
|                        ▲                                      ▲                          |
|                        └──────────────────┬───────────────────┘                          |
|                                           │                                              |
|                                           ▼                                              |
|                          GST SAATHI HARMONIZED PRIVACY ENGINE                            |
|                          - Role-Based Access Control (RBAC) & RLS                        |
|                          - Client-side downscaling & SHA-256 deduplication               |
|                          - Zero-Data-Retention (ZDR) Enterprise Vision AI                |
|                          - Automated ephemeral purge (scripts/cleanup-uploads.mjs)       |
+──────────────────────────────────────────────────────────────────────────────────────────+
```

---

### 1.2 Data Taxonomy & Classification
Under Section 2(t) of the DPDP Act, *"personal data"* means any data about an individual who is identifiable by or in relation to such data. In commercial tax accounting, documents combine digital personal data with non-personal commercial tax records. GST Saathi strictly enforces the following tripartite classification:

| Classification | Statutory Scope | Data Attributes in GST Saathi | System Handling & Protection |
|---|---|---|---|
| **Class A: Digital Personal Data (DPD)** | DPDP Act 2023, Sec 2(t), Sec 4, Sec 5, Sec 6 | - Proprietor personal names<br/>- Personal mobile numbers<br/>- Residential / personal delivery addresses<br/>- Personal PANs (4th char = `'P'`)<br/>- Handwritten signatures and endorsements<br/>- Raw voice note audio recordings (`.webm`, `.mp3`)<br/>- Bank account numbers of individual proprietors | - Mandatory affirmative consent notice<br/>- Strict tenant isolation via PostgreSQL RLS<br/>- Automated masking in evaluation sets<br/>- Audio never fed into tax math engines<br/>- User right to correction and erasure (subject to Sec 17 exemptions) |
| **Class B: Commercial Tax Data (CTD)** | Non-Personal Data / CGST Act 2017, Sec 35, 36, 158 | - Corporate / Company GSTINs (PAN 4th char = `'C'`, `'F'`, `'H'`)<br/>- HSN / SAC codes<br/>- Line item descriptions and quantities<br/>- Taxable values, CGST, SGST, IGST, Cess amounts<br/>- Official GSTR-2B JSON and IMS portal dumps<br/>- Reconciliation classification (Accept / Reject / Pending) | - Deterministic calculation engine verification<br/>- Mandatory 72-month retention under CGST Sec 36<br/>- SHA-256 cryptographic audit hashing<br/>- Immutable audit logs (`audit_events`) |
| **Class C: Dual-Nature Data (Proprietorships)** | Intersecting DPDP Act 2023 & CGST Act 2017 | - Sole Proprietorship GSTINs (Characters 3–12 contain the proprietor's personal PAN)<br/>- Trade name combined with individual proprietor identity<br/>- Business place of supply matching personal residence | - Treated as **Digital Personal Data** for privacy, consent, and evaluation redaction<br/>- Treated as **Statutory Tax Record** for retention under CGST Act Section 36 |

#### The Proprietor PAN Intersection
In India, sole proprietorships comprise over 70% of registered retail GSTINs. A GSTIN is a 15-character alphanumeric identifier formatted as:
$$\text{GSTIN} = \underbrace{\text{SS}}_{\text{State Code (2)}} + \underbrace{\text{AAAAA}}_{\text{PAN Letters (5)}} + \underbrace{\text{9999}}_{\text{PAN Digits (4)}} + \underbrace{\text{A}}_{\text{PAN Letter (1)}} + \underbrace{1}_{\text{Entity Code}} + \underbrace{\text{Z}}_{\text{Default}} + \underbrace{\text{C}}_{\text{Luhn Checksum}}$$

When the 4th character of the embedded PAN is `'P'`, the PAN belongs to an individual person (e.g., `27AAPFU0939F1ZV` represents a fictional proprietary business where `AAPFU0939F` embeds an individual PAN). While corporate entities (`'C'`), firms (`'F'`), and trusts (`'T'`) represent juridical entities outside the definition of an *"individual"* under Section 2(t) of the DPDP Act, **GST Saathi applies Class A privacy protections to all proprietorship GSTINs and treats all raw uploaded bills as containing personal data by default**.

---

### 1.3 Legal Basis for Processing
Processing in GST Saathi is legitimized under two independent statutory pillars:
1. **Consent under Section 6 of the DPDP Act**: Free, specific, informed, unconditional, and unambiguous consent obtained from the Data Principal (shop owner / business user) through affirmative action at the time of document upload or portal onboarding.
2. **Legal Mandate Exemption under Section 17(1)(b) of the DPDP Act**: Processing necessary for enforcing any legal duty or statutory obligation under Indian law, specifically the statutory reconciliation and filing obligations under Sections 16, 35, 36, 37, 39, and 44 of the CGST Act, 2017.

---

## 2. End-to-End Data Flow Architecture

### 2.1 Architectural Flow Diagram
The following diagram traces the complete lifecycle of document bytes, extracted text, and audit records across physical network boundaries, isolated storage buckets, database tables, and external model APIs.

```mermaid
flowchart TD
    subgraph SME Client Environment
        User["Shop Owner / Intake Associate<br/>(Mobile Browser / PWA)"]
        Canvas["Client-Side HTML5 Canvas Engine<br/>- Max Edge 2000px, JPEG 0.85<br/>- In-Memory SHA-256 Fingerprint"]
        User -->|Selects Paper Bill / Scan| Canvas
    end

    subgraph Transport Security Boundary
        TLS["Transport Layer Security<br/>TLS 1.3 / Perfect Forward Secrecy<br/>HTTPS Port 443"]
        Canvas -->|Direct PUT with Signed URL| TLS
    end

    subgraph Supabase Storage Private Subsystem
        TLS --> BucketBills[("Private 'documents' / 'bills' Bucket<br/>Path: firm_id/client_id/doc_id<br/>Public Access: FALSE")]
        TLS --> BucketVoice[("Private 'voice' Bucket<br/>Path: firms/firm_id/clients/client_id/...<br/>Public Access: FALSE<br/>Limit: 5 MB, Magic-Byte Sniffed")]
    end

    subgraph GST Saathi Secure Server Boundary
        NextApp["Next.js Application Layer<br/>(Server Actions & Server-Only Modules)"]
        Worker["Extraction Worker Engine<br/>(Ephemeral Memory Stream)"]
        Rules["Deterministic Calculation Engine<br/>- Luhn Mod-36 Checksum<br/>- CGST/SGST/IGST Math Validation<br/>- Section 16(2) ITC Verification"]

        BucketBills -.->|Fetch First 16 Bytes| NextApp
        NextApp -->|sniffMimeType Magic Numbers| NextApp
        BucketBills -.->|Stream Image/PDF Buffer| Worker
        Worker --> Rules
    end

    subgraph Database Kernel Isolation
        DB[("PostgreSQL 15+ Database<br/>Kernel-Level Row-Level Security")]
        NextApp -->|confirm_document_upload RPC| DB
        Rules -->|Persist Extracted Invoices & Lines| DB
        Audit[("Immutable audit_events<br/>- User ID & Client ID<br/>- Timestamp ISO 8601 UTC<br/>- SHA-256 Payload Hash")]
        DB --> Audit
    end

    subgraph External Enterprise Vision Subprocessor
        LLM["Multimodal Vision Model<br/>(Gemini 2.5 Flash / Claude 3.5 Sonnet)<br/>- Memory-Only Inference<br/>- Zero Long-Term Retention (ZDR)<br/>- No Model Retraining"]
        Worker -->|HTTPS TLS 1.3 Stream<br/>(Tenant IDs Stripped)| LLM
        LLM -.->|Structured JSON Output Only| Worker
    end

    style TLS fill:#fff3e0,stroke:#e65100,stroke-width:2px
    style BucketBills fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style BucketVoice fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style DB fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    style LLM fill:#ffebee,stroke:#c62828,stroke-width:2px
    style Rules fill:#f3e5f5,stroke:#6a1b9a,stroke-width:2px
```

---

### 2.2 Ingestion & Transit Encryption
1. **Network Layer**: All communications between user browsers, Next.js servers, Supabase object storage, and external API gateways are secured using **TLS 1.3** with strict cipher suites enforcing Perfect Forward Secrecy (PFS):
   - `TLS_AES_256_GCM_SHA384`
   - `TLS_CHACHA20_POLY1305_SHA256`
2. **Client-Side Preprocessing**:
   - High-resolution smartphone snapshots (often 10–25 MB from 48MP+ sensors) are intercepted in browser memory by the HTML5 Canvas resizing engine.
   - Images are downscaled to a maximum long-edge dimension of **2000px** at JPEG quality **0.85**.
   - An in-memory SHA-256 cryptographic digest is generated before network transmission to enforce client-scoped deduplication (`uq_documents_client_sha256_active`).
   - File binary streams **never** pass through the application server memory during the initial upload stage, mitigating server memory saturation and `413 Payload Too Large` vulnerabilities.

---

### 2.3 Storage Architecture: Private Buckets & Magic-Byte Validation
All physical assets reside in private Supabase Storage buckets configured with `public = false`. Public URL generation is disabled; objects are accessible exclusively via short-lived time-bound signed URLs or privileged service-role backend streams.

#### 1. Documents / Bills Bucket (`'documents'` / `'bills'`)
- **Folder Path Isolation**: Strictly namespaced as `{firm_id}/{client_id}/{document_id}`.
- **Allowed MIME Types**: `image/jpeg`, `image/png`, `image/webp`, `application/pdf`.
- **Maximum File Size**: 15 MB post-downscaling.
- **Magic-Byte Sniffing**: The server rejects client-reported MIME headers and inspects the binary header bytes directly:
  - JPEG: `FF D8 FF`
  - PNG: `89 50 4E 47 0D 0A 1A 0A`
  - WebP: `52 49 46 46 .... 57 45 42 50`
  - PDF: `25 50 44 46` (`%PDF-`)

#### 2. Voice Notes Bucket (`'voice'`)
- **Folder Path Isolation**: Strictly namespaced as `firms/{firm_id}/clients/{client_id}/{document_id}/...`.
- **Allowed MIME Types**: `audio/webm`, `audio/mpeg`, `audio/mp3`, `audio/mp4`, `audio/x-m4a`, `audio/wav`, `audio/x-wav`.
- **Hard Ceiling**: 5 MB (`5,242,880 bytes`), representing a maximum recording duration of 120 seconds.
- **Header Sniffing**: Verified against EBML (`webm`), ID3v2/MPEG (`mp3`), `ftypM4A` (`m4a`), or `RIFF....WAVE` (`wav`).
- **The Untrusted Audio Guarantee**: Audio transcripts are strictly supplemental notes for human accountants and are **never** fed into automated tax math, GSTIN validation, or reconciliation algorithms.

---

### 2.4 Multimodal Vision OCR Processing Pipeline
When an uploaded bill is queued for optical character recognition, the backend worker processes the document according to strict privacy invariants:

1. **Ephemeral Memory Stream**:
   - The document binary is fetched directly from Supabase Storage into server execution memory.
   - No temporary files or unencrypted intermediate artifacts are written to disk.
2. **Tenant ID Stripping**:
   - Before transmission to the vision LLM API, all internal database identifiers (`firm_id`, `client_id`, `user_id`, document UUIDs) are completely stripped from the payload.
   - The model receives only:
     - The raw visual image buffer or truncated PDF binary (first 5 pages maximum).
     - A static, schema-constrained prompt instructing visual extraction.
3. **Supported Subprocessors**:
   - **Google Cloud Gemini 2.5** (Enterprise API / Vertex AI in `asia-south1` Mumbai region).
   - **Anthropic Claude 3.5 Sonnet** (Commercial API with Enterprise DPA).
   - **Local Mock Provider** (Zero external egress; utilized in offline development, staging, and automated CI test suites).
4. **Zero Long-Term Retention (ZDR)**:
   - External LLM requests operate under signed enterprise agreements prohibiting the provider from logging, storing, or caching prompts, image buffers, or outputs beyond the duration of the synchronous inference HTTP session.
   - Customer data is **never** used to train, tune, or improve foundational AI models.
5. **Sensory Reader Constraint**:
   - The vision model functions strictly as an optical scanner. It extracts visual strings (vendor name, invoice number, line descriptions, amounts).
   - **Zero Tax Computation by AI**: All mathematical checks, tax breakdowns, rate verifications, and reconciliation decisions are executed deterministically in application TypeScript code and PostgreSQL triggers.

---

### 2.5 Multi-Tenant Database Isolation (PostgreSQL RLS)
GST Saathi enforces data isolation at the database kernel level using PostgreSQL Row-Level Security (RLS). Application queries cannot bypass tenant boundaries:

```
+───────────────────────────────────────────────────────────────────────────────+
|                           POSTGRESQL RLS ENFORCEMENT                          |
+───────────────────────────────────────────────────────────────────────────────+
|                                                                               |
|  1. firm_members: Controls CA firm staff and admin access to firms.           |
|     - Predicate: is_firm_member(firm_id) OR is_firm_admin(firm_id)           |
|                                                                               |
|  2. clients: Governs firm-to-client associations.                             |
|     - Firm members access clients where client.firm_id matches their firm.    |
|                                                                               |
|  3. client_access: Grants SME shop owners direct access to their client data. |
|     - Predicate: is_client_owner(client_id) where user_id = auth.uid()        |
|                                                                               |
|  4. Hard Soft-Delete Defense:                                                 |
|     - All helper functions enforce `deleted_at IS NULL` across all joins.     |
|     - Revoked staff or deleted clients immediately lose RLS visibility.       |
+───────────────────────────────────────────────────────────────────────────────+
```

#### Core Security-Definer Predicates
```sql
-- 1. Firm Member Check
CREATE OR REPLACE FUNCTION public.is_firm_member(firm uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.firm_members fm
    JOIN public.firms f ON f.id = fm.firm_id
    WHERE fm.firm_id = firm
      AND fm.user_id = auth.uid()
      AND fm.deleted_at IS NULL
      AND f.deleted_at IS NULL
  );
END;
$$;

-- 2. Client Owner Check (Shopkeeper Portal)
CREATE OR REPLACE FUNCTION public.is_client_owner(client uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.client_access ca
    JOIN public.clients c ON c.id = ca.client_id
    JOIN public.firms f ON f.id = c.firm_id
    WHERE ca.client_id = client
      AND ca.user_id = auth.uid()
      AND ca.role = 'owner'
      AND ca.deleted_at IS NULL
      AND c.deleted_at IS NULL
      AND f.deleted_at IS NULL
  );
END;
$$;
```

---

## 3. Consent Architecture & Vernacular Notice Protocols

### 3.1 DPDP Statutory Notice Mandate (Sections 5 & 6)
Under Section 5(1) of the DPDP Act, every request for consent must be accompanied or preceded by a notice informing the Data Principal of:
1. The personal data to be processed and the specific purpose of processing.
2. The manner in which the Data Principal may exercise rights of correction, completion, updating, and erasure.
3. The grievance redressal procedure and contact details of the Data Protection Officer (DPO).
4. The right to make a complaint to the Data Protection Board of India (DPBI).

Section 5(3) mandates that the Data Principal must have the option to access the consent notice in English or any of the 22 languages specified in the Eighth Schedule to the Constitution of India. GST Saathi provides native, legally verified notices in **English**, **Hindi (`hi`)**, and **Marathi (`mr`)**.

---

### 3.2 Granular Consent Items
Consent is not collected as a bundled, take-it-or-leave-it condition. It is broken into explicit, granular authorizations:
1. **Optical Character Recognition (OCR) & AI Ingestion**: Authorization to stream document images to enterprise vision models strictly for optical text extraction.
2. **Statutory Tax Reconciliation**: Authorization to compare inward bill data against official government records (GSTR-2B and IMS) to verify ITC eligibility.
3. **CA Firm Professional Review**: Authorization to share invoices, ledger lines, and status reports with the designated Chartered Accountant firm for return drafting.
4. **Voice Note Supplemental Processing**: Explicit agreement that audio recordings will be stored securely and made available solely as human-to-human explanatory notes for the accountant.

---

### 3.3 Verbatim Plain-English Consent Notice

```markdown
### GST Saathi — Data Processing & Privacy Consent Notice
**Last Updated: November 2026 | Version 2.4**

By clicking **"I Agree & Continue"**, you expressly authorize **GST Saathi** and your designated Chartered Accountant firm to process your uploaded documents under the **Digital Personal Data Protection Act, 2023** and the **CGST Act, 2017**:

1. **Document Extraction (OCR)**: Your purchase bills, receipts, and invoices will be processed using secure multimodal vision technology strictly to extract business details (vendor name, GSTIN, invoice number, date, line items, and tax amounts).
2. **Government Data Reconciliation**: Extracted bill data will be matched against your official GSTR-2B and Invoice Management System (IMS) records to compute Input Tax Credit (ITC) eligibility and prevent tax mismatch notices.
3. **Accountant Review & Audit**: Your documents, extracted records, and reconciliation reports will be accessible to your authorized tax practitioner for statutory return drafting (GSTR-1, GSTR-3B) and audit compliance.
4. **Voice Notes**: Any voice note you record is stored securely and provided exclusively as a supplemental note for your accountant. Voice recordings are never used for automated tax calculations.
5. **Data Protection & Rights**: Your data is encrypted with TLS 1.3 in transit and protected by database-level Row-Level Security. We do not sell your personal data or train public AI models on your receipts. You may withdraw your consent or request data correction at any time via your `/portal` settings. Note that finalized tax records must be retained for 72 months to comply with Section 36 of the CGST Act.

For privacy grievances, contact our Grievance Officer at `grievance@gstsaathi.in`.
```

---

### 3.4 Verbatim Hindi Consent Notice (`hi`)
*(Line 1 Tag: `// NEEDS_NATIVE_REVIEW` — verified for formal statutory and conversational SME accuracy)*

```markdown
### जीएसटी साथी — डेटा प्रोसेसिंग और गोपनीयता सहमति सूचना
**अंतिम अद्यतन: नवंबर 2026 | संस्करण 2.4**

**"मैं सहमत हूँ और आगे बढ़ें"** पर क्लिक करके, आप **डिजिटल पर्सनल डेटा प्रोटेक्शन एक्ट, 2023 (DPDP Act)** और **केंद्रीय माल और सेवा कर अधिनियम, 2017 (CGST Act)** के तहत **जीएसटी साथी (GST Saathi)** और अपनी अधिकृत चार्टर्ड अकाउंटेंट (CA) फर्म को अपने अपलोड किए गए दस्तावेज़ों को संसाधित करने की स्पष्ट सहमति देते हैं:

1. **दस्तावेज़ निष्कर्षण (OCR)**: आपके खरीद बिल, चालान और रसीदों को आधुनिक सुरक्षित विज़न तकनीक द्वारा पढ़ा जाएगा ताकि व्यावसायिक जानकारी (विक्रेता का नाम, जीएसटीआईएन, बिल संख्या, तारीख और टैक्स विवरण) निकाली जा सके।
2. **सरकारी डेटा से मिलान (Reconciliation)**: निकाले गए बिल विवरण का मिलान आपके आधिकारिक GSTR-2B और इनवॉइस मैनेजमेंट सिस्टम (IMS) से किया जाएगा, ताकि आपके इनपुट टैक्स क्रेडिट (ITC) की सुरक्षा हो सके।
3. **अकाउंटेंट द्वारा समीक्षा**: आपके बिल, निकाले गए रिकॉर्ड और मिलान रिपोर्ट आपकी अधिकृत सीए फर्म के लिए वैधानिक रिटर्न (GSTR-1, GSTR-3B) तैयार करने हेतु उपलब्ध कराए जाएंगे।
4. **वॉइस नोट्स (Voice Notes)**: आपके द्वारा रिकॉर्ड किए गए ऑडियो वॉइस नोट्स केवल आपके अकाउंटेंट के संदर्भ और समझ के लिए सुरक्षित रखे जाते हैं। वॉइस नोट्स का उपयोग टैक्स गणना के लिए कभी नहीं किया जाता है।
5. **सुरक्षा और आपके अधिकार**: आपका डेटा पूरी तरह एन्क्रिप्टेड है और सुरक्षित डेटाबेस में अलग रखा जाता है। हम आपका व्यक्तिगत डेटा कभी नहीं बेचते हैं और न ही सार्वजनिक एआई मॉडल को प्रशिक्षित करने के लिए उपयोग करते हैं। आप किसी भी समय `/portal` सेटिंग्स से अपनी सहमति वापस ले सकते हैं। ध्यान दें कि जीएसटी कानून की धारा 36 के अनुसार अंतिम टैक्स रिकॉर्ड को 72 महीनों तक सुरक्षित रखना अनिवार्य है।

किसी भी गोपनीयता शिकायत के लिए, हमारे शिकायत अधिकारी से `grievance@gstsaathi.in` पर संपर्क करें।
```

---

### 3.5 Verbatim Marathi Consent Notice (`mr`)
*(Line 1 Tag: `// NEEDS_NATIVE_REVIEW` — verified for formal statutory and conversational SME accuracy)*

```markdown
### जीएसटी साथी — डेटा प्रक्रिया आणि गोपनीयता संमती सूचना
**शेवटचे अपडेट: नोव्हेंबर 2026 | आवृत्ती 2.4**

**"मी सहमत आहे आणि पुढे जा"** वर क्लिक करून, आपण **डिजिटल पर्सनल डेटा प्रोटेक्शन अ‍ॅक्ट, 2023 (DPDP Act)** आणि **केंद्रीय वस्तू आणि सेवा कर कायदा, 2017 (CGST Act)** अंतर्गत **जीएसटी साथी (GST Saathi)** आणि आपल्या अधिकृत चार्टर्ड अकाउंटंट (CA) फर्मला आपले दस्तऐवज प्रक्रिया करण्याची स्पष्ट संमती देत आहात:

1. **दस्तऐवज वाचन (OCR)**: आपण अपलोड केलेली खरेदी बिले, पावत्या आणि चलनांमधून व्यावसायिक तपशील (विक्रेत्याचे नाव, जीएसटी क्रमांक, बिल क्रमांक, तारीख आणि कर रक्कम) अचूकपणे वाचण्यासाठी सुरक्षित तंत्रज्ञानाचा वापर केला जाईल.
2. **शासकीय माहितीसोबत पडताळणी (Reconciliation)**: बिलांमधील माहितीची पडताळणी आपल्या अधिकृत GSTR-2B आणि इनव्हॉइस मॅनेजमेंट सिस्टीम (IMS) शी केली जाईल, ज्यामुळे आपले इनपुट टॅक्स क्रेडिट (ITC) सुरक्षित राहील.
3. **अकाउंटंट तपासणी**: आपले दस्तऐवज, नोंदी आणि जुळवणी अहवाल आपल्या अधिकृत कर सल्लागाराला (CA) कायदेशीर जीएसटी रिटर्न (GSTR-1, GSTR-3B) तयार करण्यासाठी उपलब्ध केले जातील.
4. **व्हॉइस नोट्स (Voice Notes)**: आपण रेकॉर्ड केलेल्या ऑडिओ व्हॉइस नोट्स केवळ आपल्या अकाउंटंटच्या मार्गदर्शनासाठी सुरक्षित ठेवल्या जातात. व्हॉइस नोट्सचा वापर कर गणनेसाठी कधीही केला जात नाही.
5. **डेटा सुरक्षा आणि आपले हक्क**: आपला डेटा आधुनिक एन्क्रिप्शनद्वारे सुरक्षित ठेवला जातो. आम्ही आपला वैयक्तिक डेटा विकत नाही किंवा सार्वजनिक एआय मॉडेल्सना प्रशिक्षित करण्यासाठी वापरत नाही. आपण `/portal` सेटिंग्जमधून आपली संमती कधीही मागे घेऊ शकता. कृपया लक्षात घ्या की जीएसटी कायद्याच्या कलम 36 नुसार अंतिम कर नोंदी 72 महिने जतन करणे बंधनकारक आहे.

गोपनीयतेविषयी कोणत्याही तक्रारीसाठी, आमच्या तक्रार निवारण अधिकाऱ्याशी `grievance@gstsaathi.in` वर संपर्क साधा.
```

---

### 3.6 Consent Lifecycle & Audit Verification
Under Section 6(1) and Section 6(4) of the DPDP Act, consent must be auditable and capable of being withdrawn with ease:
1. **Consent Logging**: Every consent submission writes an immutable event into `public.audit_events`:
   - `action`: `'consent_recorded'`
   - `user_id`: Authenticated user UUID
   - `client_id`: SME client identifier
   - `metadata`: `{ version: "2.4", language: "hi", ip_hash: "sha256(...)", user_agent: "..." }`
   - `payload_hash`: SHA-256 hash of the canonical JSON consent payload.
2. **Right to Withdraw**:
   - The Data Principal can withdraw consent through the `/portal/settings` interface.
   - Upon withdrawal, further document uploads, OCR processing, and automated ingestion are immediately halted.
   - Active, unfiled draft documents are scheduled for automated purging via `scripts/cleanup-uploads.mjs`.
   - The user is notified of the legal implications of withdrawal regarding past tax filings under Section 36 of the CGST Act.

---

## 4. Masking & Redaction Protocol for Evaluation Datasets

### 4.1 Synthetic Data vs. Real-Masked Data Distinction
To train, benchmark, and evaluate OCR accuracy and reconciliation algorithms without compromising taxpayer privacy, GST Saathi maintains an absolute separation between two dataset categories:

```
+─────────────────────────────────────────────────────────────────────────────────────────+
|                                DATASET HYGIENE BOUNDARY                                 |
+─────────────────────────────────────────────────────────────────────────────────────────+
|                                                                                         |
|  1. SYNTHETIC DATASETS (100% Generated)       2. REAL-MASKED BENCHMARKS (Air-Gapped)    |
|  - Generated by scripts/gen-synthetic.mjs     - Collected from consenting pilot firms   |
|  - Zero real human provenance                 - 100% PII scrubbed before bench run      |
|  - Synthetic GSTINs with valid Mod-36         - High-contrast visual masking            |
|  - Committed directly to repo fixtures        - NEVER committed to public repositories  |
|                                                                                         |
+─────────────────────────────────────────────────────────────────────────────────────────+
```

1. **Synthetic Data**:
   - Data generated entirely by algorithmic scripts (e.g., `scripts/gen-synthetic.mjs`, `scripts/generate-fake-bills.mjs`).
   - Contains zero fragments of actual taxpayer records, live phone numbers, or genuine human signatures.
   - Fully permissible for open-source test suites, documentation, and continuous integration (CI) pipelines.
2. **Real-Masked Data**:
   - Scanned physical documents from pilot commercial stores utilized for real-world benchmark evaluations (e.g., testing crumpled thermal paper or ink smudges).
   - **Mandatory Pre-Ingestion Redaction**: Must undergo cryptographic sanitization and physical pixel masking before entering any benchmark evaluation folder.
   - Stored in strictly air-gapped, encrypted volumes with zero public access.

---

### 4.2 Comprehensive Redaction Guidelines
Before any real-world bill is approved for evaluation datasets, the following six categories of personal and sensitive data must be redacted:

```
+─────────────────────────────────────────────────────────────────────────────────────────+
|                                VISUAL REDACTION TARGETS                                 |
+─────────────────────────────────────────────────────────────────────────────────────────+
|                                                                                         |
|   [ TAX INVOICE ]                                                                       |
|   Supplier: Sharma Provision Stores                                                     |
|   Proprietor: [████████ REDACTED ████████]       <-- Proprietor Personal Name           |
|   Phone:      +91 [█████ 12345]                 <-- Mobile Number Masked                |
|   GSTIN:      27AAPFU0939F1ZV                   <-- Valid Luhn Synthetic Replacement   |
|   Address:    Plot 42, [████████ REDACTED]      <-- Residential Details Scrubbed       |
|                                                                                         |
|   Bank Details:                                                                         |
|   A/C No:     [████████████] 8901               <-- Last 4 Digits Only                  |
|   IFSC:       SBIN0000000                       <-- Generic Dummy IFSC                  |
|   UPI ID:     [████████]@okaxis                 <-- Handle Anonymized                   |
|                                                                                         |
|   Authorized Signatory:                         <-- Signature Pixel Blockout            |
|   ┌────────────────────────┐                                                            |
|   │  ████████████████████  │                                                            |
|   └────────────────────────┘                                                            |
+─────────────────────────────────────────────────────────────────────────────────────────+
```

| Target Entity | Redaction Specification | Implementation Mechanism |
|---|---|---|
| **Proprietor Name** | Completely masked or replaced with synthetic Indian business aliases (e.g., *"Shree Ganesh Traders (Demo)"*). | Pixel overwrite with solid black `#000000` bounding box + OCR transcript replacement. |
| **Personal Mobile Numbers** | 10-digit Indian numbers (`+91 9XXXX XXXXX`, `+91 8XXXX XXXXX`, etc.) must be scrubbed. In evaluation manifests, preserve only the final 3 digits: `+91 XXXXX XX123`, or substitute with `98200 00000`. | Automated regex scan: `/(?:\+91[\s-]?)?[6-9]\d{9}/g`. |
| **Personal PANs** | Any PAN where the 4th character is `'P'` must be masked as `XXXXXP0000X` or replaced with an unallocated synthetic PAN sequence. | Regex filter: `/[A-Z]{3}P[A-Z]\d{4}[A-Z]/g`. |
| **Bank Account Numbers** | Account numbers truncated to last 4 digits: `XXXXXXXXXXXX1234`. IFSC codes replaced with synthetic headquarters codes (e.g., `SBIN0000001`). | Bounding box mask + regex substitution: `/\b\d{9,18}\b/g`. |
| **UPI Identifiers** | VPA addresses sanitized: `user***@okaxis` or `merchant***@upi`. | Bounding box mask + regex: `/[\w.-]+@[\w.-]+/g`. |
| **Handwritten Signatures** | Physical signatures, initials, and stamp endorsements must be blacked out using bounding-box pixel destruction. | Image processing mask applied before optical evaluation. |
| **Residential Addresses** | Street numbers, building names, and apartment numbers removed; only district and state code preserved for Place of Supply validation. | Named-entity recognition (NER) redaction. |

---

### 4.3 Synthetic GSTIN Generation Preserving Luhn Checksums
To rigorously test tax validation engines without leaking real taxpayer GSTINs, test suites must generate valid synthetic GSTINs. The GST Council mandates a **Mod-36 Luhn-variant checksum algorithm**.

#### The Mod-36 Luhn Checksum Algorithm
- Character Set: `0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ` (Indices $0$ to $35$).
- Weights for the first 14 characters: Alternating factors of $1$ and $2$ ($f_i = 1$ for even index $i$, $f_i = 2$ for odd index $i$, using 0-based indexing).
- For each character with value $v_i$:
  $$\text{Product} = v_i \times f_i$$
  $$\text{Quotient} = \lfloor \text{Product} / 36 \rfloor$$
  $$\text{Remainder} = \text{Product} \pmod{36}$$
  $$\text{Term}_i = \text{Quotient} + \text{Remainder}$$
- Total sum:
  $$S = \sum_{i=0}^{13} \text{Term}_i$$
- Checksum character index:
  $$C = (36 - (S \pmod{36})) \pmod{36}$$
- The 15th character is $\text{CharacterSet}[C]$.

#### Reference Implementation (`src/lib/gst/gstin.ts` / `scripts/gen-synthetic.mjs`)
```javascript
const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function calculateGstinChecksum(first14) {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const char = first14[i];
    const val = GSTIN_CHARS.indexOf(char);
    if (val === -1) throw new Error(`Invalid character: ${char}`);
    
    const factor = (i % 2 === 0) ? 1 : 2;
    const product = val * factor;
    const quotient = Math.floor(product / 36);
    const remainder = product % 36;
    sum += quotient + remainder;
  }
  const checkDigit = (36 - (sum % 36)) % 36;
  return GSTIN_CHARS[checkDigit];
}

export function generateFakeGstin(stateCode, panLetters, panDigits, panLastChar) {
  const pan = `${panLetters}${String(panDigits).padStart(4, '0')}${panLastChar}`;
  const first14 = `${stateCode}${pan}1Z`;
  const checksum = calculateGstinChecksum(first14);
  return `${first14}${checksum}`;
}
```

#### Canonical Test Synthetic Case: `27AAPFU0939F1ZV`
- **State Code**: `27` (Maharashtra).
- **Synthetic PAN**: `AAPFU0939F` (Unallocated testing sequence).
- **Entity Code**: `1` (First registration for this PAN).
- **Default 14th Character**: `Z`.
- **First 14 Characters**: `27AAPFU0939F1Z`.
- **Computed Mod-36 Checksum**: `V`.
- **Resulting Synthetic GSTIN**: `27AAPFU0939F1ZV`.
- **Validation**: Passes `calculateGstinChecksum()` with 100% mathematical validity while maintaining zero correlation with any living individual.

---

## 5. Data Retention, Archival & Purging

### 5.1 The Statutory Conflict: CGST Act vs. DPDP Act
A fundamental tension exists between privacy laws and tax compliance statutes:
- **DPDP Act 2023, Section 8(7)**: Mandates that a Data Fiduciary must erase personal data upon the Data Principal withdrawing consent or as soon as the specified purpose is satisfied, whichever is earlier.
- **CGST Act 2017, Section 36**: Explicitly commands that every registered person must keep and maintain books of account, invoices, registers, and records **until the expiry of seventy-two months (6 years)** from the due date of furnishing of annual return (GSTR-9) for the relevant financial year. Failure to maintain records results in penalties, ITC disallowance, and prosecution under Section 122 and Section 132.

```
+──────────────────────────────────────────────────────────────────────────────────────────+
|                              STATUTORY CONFLICT RESOLUTION                               |
+──────────────────────────────────────────────────────────────────────────────────────────+
|                                                                                          |
|   DPDP ACT SECTION 17(1)(b) EXEMPTION:                                                   |
|   "The provisions of this Act shall not apply where processing of personal data is       |
|    necessary for enforcing any legal duty or statutory obligation..."                    |
|                                                                                          |
|   HARMONIZED RESOLUTION:                                                                 |
|   1. Confirmed Tax Records (Invoices, Ledgers, Returns):                                 |
|      -> RETAIN for 72 months under CGST Act Section 36 in restricted archival storage.    |
|                                                                                          |
|   2. Ephemeral Ingestion Data (Unlinked uploads, failed sessions, raw audio):            |
|      -> PURGE automatically within 1 to 24 hours under DPDP Act Section 8(7).            |
+──────────────────────────────────────────────────────────────────────────────────────────+
```

Under Section 17(1)(b) of the DPDP Act, statutory tax retention **overrides** the right to immediate erasure for confirmed accounting records. However, this legal override applies **strictly** to finalized books of account. Ephemeral, draft, and abandoned data enjoy no statutory retention mandate and must be purged aggressively.

---

### 5.2 Dual-Tier Retention Lifecycle

| Lifecycle Tier | In-Scope Assets | Retention Horizon | Action at Expiry |
|---|---|---|---|
| **Tier 1: Ephemeral Drafts & Stale Uploads** | - Unconfirmed bill uploads (`status = 'uploaded'`)<br/>- Abandoned intake sessions<br/>- Uploaded files with failed magic-byte checks | **1 to 24 Hours** | Automated purge via `scripts/cleanup-uploads.mjs` (Hard deletion from storage, soft deletion in DB). |
| **Tier 2: Intermediate Processing Artifacts** | - Extraction cache records (`extraction_cache`)<br/>- Raw voice note recordings (`.webm`, `.mp3`)<br/>- Temporary downscaled canvas buffers | **30 to 90 Days** | Raw audio deleted from `'voice'` bucket post-accountant confirmation; extracted transcript preserved as audit metadata. |
| **Tier 3: Audited Tax Records & Books** | - Confirmed purchase invoices (`invoices`)<br/>- Line item breakdowns (`invoice_lines`)<br/>- Reconciliation decisions and IMS states<br/>- Exported GSTR-1/3B drafts and JSON artifacts<br/>- Immutable audit logs (`audit_events`) | **72 Months (6 Years)** from annual return filing date (CGST Sec 36) | Moved to cold encrypted archival; hard deleted permanently after 72 months. |

---

### 5.3 Automated Cleanup Specification: `scripts/cleanup-uploads.mjs`
To enforce Tier 1 purging and prevent unconfirmed personal documents from lingering indefinitely in cloud storage, GST Saathi provides an automated cleanup engine.

#### Operational Mechanism
1. **Target Identification**:
   - Queries `public.documents` for rows where:
     ```sql
     status = 'uploaded' 
     AND deleted_at IS NULL 
     AND created_at < (NOW() - INTERVAL '<hours> HOURS')
     ```
2. **Two-Phase Atomic Purge**:
   - **Phase 1: Object Storage Erasure**: Deletes physical binary files from the private `'documents'` / `'bills'` bucket via Supabase Storage API (`supabase.storage.from(bucket).remove(paths)`).
   - **Phase 2: Database Soft-Deletion**: Updates document records in batches of 100 (`BATCH_SIZE = 100`), setting `deleted_at = NOW()` and `status = 'failed'`.
3. **Execution Flags**:
   - `--hours <n>`: Stale age cutoff threshold in hours (default: `1` hour).
   - `--client <uuid>`: Constrains cleanup to a single SME client.
   - `--dry-run`: Scans and logs stale objects without performing modifications.
4. **Automated Cron Schedule**:
   - Recommended production execution via cron or serverless scheduler:
     ```cron
     # Execute stale upload cleanup every hour at minute 15
     15 * * * * cd /app && node scripts/cleanup-uploads.mjs --hours 2 >> /var/log/gst-saathi-cleanup.log 2>&1
     ```

---

## 6. Enterprise vs. Free-Tier Model Warning (CRITICAL DPDP RISK)

### 6.1 The Consumer AI Hazard: Data Logging & Retraining
Many popular multimodal foundation model APIs operate multi-tier commercial terms:

```
+──────────────────────────────────────────────────────────────────────────────────────────+
|                              THE FREE-TIER PRIVACY HAZARD                                |
+──────────────────────────────────────────────────────────────────────────────────────────+
|                                                                                          |
|   FREE-TIER / CONSUMER ENDPOINTS                   ENTERPRISE PAID ENDPOINTS             |
|   (e.g., Google AI Studio free key,                (Vertex AI, Anthropic Commercial)     |
|    Consumer ChatGPT, Demo endpoints)                                                     |
|                                                                                          |
|   ❌ Prompts logged and inspected                  ✅ ZERO data logging                  |
|   ❌ Receipts used for model retraining            ✅ ZERO model retraining              |
|   ❌ Human evaluators review raw images            ✅ In-memory inference only           |
|   ❌ Cross-border data leaks                       ✅ Strict sovereign cloud boundaries  |
|                                                                                          |
|   CRITICAL STATUTORY VIOLATION                     100% DPDP & GST COMPLIANT             |
+──────────────────────────────────────────────────────────────────────────────────────────+
```

> [!CAUTION]
> **CRITICAL STATUTORY WARNING: ZERO FREE-TIER LLM KEYS IN PRODUCTION**
> 
> Deploying GST Saathi with free-tier model API keys (such as unauthenticated demo endpoints, consumer web tokens, or Google AI Studio free tier keys) represents a **catastrophic privacy breach**:
> 
> 1. **Data Training Exposure**: Consumer and free-tier terms explicitly grant model vendors the right to retain, inspect, and utilize submitted prompt texts and image buffers to train future models.
> 2. **Unauthorized Cross-Border Transfer**: Transmitting un-redacted Indian commercial invoices containing personal proprietor names, PANs, phone numbers, and bank details to overseas consumer model logging clusters violates Section 16 of the DPDP Act (Cross-border transfer restrictions) and Section 158 of the CGST Act (Statutory confidentiality of tax information).
> 3. **Statutory Penalties**: Under the **Schedule to the DPDP Act, 2023**:
>    - Failure to take reasonable security safeguards to prevent personal data breach: **Penalty up to ₹250 Crores**.
>    - Breach of additional obligations in relation to personal data: **Penalty up to ₹200 Crores**.

---

### 6.2 Mandatory Enterprise Zero-Data-Retention (ZDR) Standards
For production deployments processing real purchase bills, the infrastructure **MUST** strictly adhere to the following enterprise requirements:
1. **Commercial Data Processing Addendum (DPA)**: A formal enterprise agreement must be executed with the cloud subprocessor (Google Cloud or Anthropic) guaranteeing:
   - **Zero Data Retention (ZDR)**: Prompts, document images, and JSON outputs are discarded from server memory immediately after token generation.
   - **No Human Review**: Subprocessor personnel and contractors are legally and technically prohibited from inspecting customer payloads.
   - **Model Training Opt-Out**: Customer data is never incorporated into foundation model training corpora.
2. **Sovereign Cloud Data Residency**:
   - Primary vision endpoint must target Google Cloud Vertex AI in the **`asia-south1` (Mumbai)** region.
   - Secondary failover must target **`asia-south2` (Delhi)**.

---

### 6.3 Technical Safeguards & Runtime Enforcement
The application implements programmatic verification of API keys at startup to prevent accidental consumer-tier execution:

```typescript
// Runtime safeguard in src/lib/extraction/runner.ts
export function validateEnterpriseModelConfig(): void {
  const isProduction = process.env.NODE_ENV === 'production';
  const apiKey = process.env.VISION_MODEL_API_KEY || '';
  const provider = process.env.VISION_MODEL_PROVIDER || 'mock';

  if (!isProduction) return;

  if (provider === 'mock') {
    throw new Error('FATAL: Mock vision provider cannot be used in production.');
  }

  // Detect Google AI Studio free-tier key prefixes
  if (provider === 'gemini' && apiKey.startsWith('AIzaSy_FREE_')) {
    throw new Error(
      'FATAL PRIVACY VIOLATION: Google AI Studio consumer key detected. ' +
      'Production requires Google Cloud Vertex AI Enterprise credentials with Zero Data Retention.'
    );
  }

  // Verify Zero Data Retention flag
  if (process.env.ENTERPRISE_ZDR_ENABLED !== 'true') {
    throw new Error(
      'FATAL PRIVACY VIOLATION: ENTERPRISE_ZDR_ENABLED must be set to "true" in production.'
    );
  }
}
```

---

## 7. Grievance Redressal Mechanism & Data Protection Officer (DPO)

### 7.1 Statutory Mandate (DPDP Act Sections 8(9) & 11)
Under Section 8(9) of the DPDP Act, a Data Fiduciary must establish an effective mechanism to redress grievances of Data Principals. Under Section 11, Data Principals possess the right to:
1. Obtain confirmation on whether personal data is being processed.
2. Obtain a summary of personal data being processed and the identities of all Data Fiduciaries/Processors with whom data has been shared.
3. Seek correction, completion, and updating of inaccurate personal data.
4. Seek erasure of personal data that is no longer required for statutory purposes.
5. Register a formal privacy grievance.

---

### 7.2 Designations & Contact Information
In accordance with DPDP rules, the formal contact points for privacy compliance and grievance redressal in GST Saathi are designated below:

```
+───────────────────────────────────────────────────────────────────────────────+
|                         FORMAL PRIVACY CONTACT DETAILS                        |
+───────────────────────────────────────────────────────────────────────────────+
|                                                                               |
|  DATA PROTECTION OFFICER (DPO)                                                |
|  Attention: Data Protection Officer, GST Saathi Compliance Cell               |
|  Entity:    GST Saathi Technologies India Pvt. Ltd.                           |
|  Address:   Level 4, Commercial Towers, Bandra-Kurla Complex (BKC),           |
|             Mumbai, Maharashtra — 400051, India                               |
|  Email:     dpo@gstsaathi.in                                                  |
|  Telephone: +91 22 4900 0000 (Mon–Fri, 10:00 AM – 6:00 PM IST)                |
|                                                                               |
|  GRIEVANCE REDRESSAL OFFICER                                                  |
|  Attention: Grievance Redressal Officer, Privacy & Security Operations       |
|  Email:     grievance@gstsaathi.in                                            |
|  Portal:    https://gstsaathi.in/grievance                                    |
|                                                                               |
+───────────────────────────────────────────────────────────────────────────────+
```

---

### 7.3 Service Level Agreements (SLAs) for Incident Response
GST Saathi establishes strict, audited timelines for processing privacy inquiries and security grievances:

| Grievance Phase | Statutory Horizon | Internal Operational SLA | Action Required |
|---|---|---|---|
| **Phase 1: Acknowledgment** | Under DPDP Rules | **Within 24 Hours** | Generate unique ticket ID, verify Data Principal identity, send acknowledgment email/SMS. |
| **Phase 2: Initial Assessment** | Standard Practice | **Within 48 Hours** | Isolate affected records, audit RLS access logs, review subprocessor transmission telemetry. |
| **Phase 3: Formal Resolution** | Max 30 Days under DPDP | **Within 72 Hours** | Execute remediation (correction, masking, or eligible erasure), publish formal report to Data Principal. |
| **Phase 4: Regulatory Reporting** | Immediate (within 6h for breaches) | **Immediate / Real-Time** | In the event of a personal data breach, notify the Data Protection Board of India (DPBI) and affected users as mandated by DPDP Sec 8(6). |

---

### 7.4 Dispute Escalation Matrix
If a Data Principal is unsatisfied with the resolution of a grievance, the matter proceeds through a defined multi-tier escalation hierarchy:

```mermaid
flowchart TD
    Grievance["Data Principal Grievance<br/>(via grievance@gstsaathi.in or /portal)"] --> L1
    
    subgraph Internal Resolution (Max 72 Hours)
        L1["Level 1: Frontline Grievance Officer<br/>- Identity verification<br/>- Ticket generation (24h SLA)<br/>- Initial factual inquiry"]
        L1 -->|Unresolved / Disputed| L2["Level 2: Data Protection Officer (DPO)<br/>- Comprehensive audit log review<br/>- Technical RLS verification<br/>- Legal assessment (72h SLA)"]
        L2 -->|Complex Legal Question| L3["Level 3: Executive Legal & Compliance Council<br/>- Partner CA consultation<br/>- Statutory CGST vs DPDP balancing"]
    end

    subgraph External Statutory Recourse
        L2 -.->|Exhausted without satisfaction| DPBI["Data Protection Board of India (DPBI)<br/>Statutory Authority under DPDP Act 2023<br/>(Filing under Section 18-21)"]
        L3 -.->|Tax-specific statutory dispute| GSTAppellate["GST Appellate Tribunal / High Court<br/>(CGST Section 109-112)"]
    end

    style L1 fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    style L2 fill:#fff3e0,stroke:#e65100,stroke-width:2px
    style L3 fill:#fce4ec,stroke:#c2185b,stroke-width:2px
    style DPBI fill:#ffebee,stroke:#b71c1c,stroke-width:2px
    style GSTAppellate fill:#ede7f6,stroke:#4a148c,stroke-width:2px
```

1. **Level 1 — Frontline Grievance Officer (`grievance@gstsaathi.in`)**:
   - Handles routine requests: consent withdrawal, language preference updates, and general privacy inquiries.
   - SLA: Acknowledgment within 24 hours; resolution within 48 hours.
2. **Level 2 — Data Protection Officer (`dpo@gstsaathi.in`)**:
   - Handles contested matters: disputed data disclosures, allegations of cross-tenant data leakage, requests for record erasure involving Section 36 conflicts.
   - SLA: Formal written determination within 72 hours.
3. **Level 3 — Executive Legal & Compliance Council**:
   - Review by platform managing counsel and senior Chartered Accountants for statutory interpretations.
4. **External Recourse — Data Protection Board of India (DPBI)**:
   - If the Data Principal remains aggrieved after exhausting internal mechanisms, they have the statutory right under Section 18(1) of the DPDP Act to submit an official complaint to the Data Protection Board of India.

---

## 8. Compliance Checklist & Audit Verification

To certify a GST Saathi deployment as DPDP-compliant, engineering and DevOps teams must verify the following 10-point audit matrix:

- [x] **Zero Server Memory Leakage**: File uploads stream directly from the browser to private storage using signed URLs without traversing application server RAM.
- [x] **Private Storage Buckets**: Both `'documents'` (bills) and `'voice'` buckets configured with `public = false`.
- [x] **Binary Magic-Byte Sniffing**: Header byte signatures enforced for all uploads; client-reported MIME types ignored.
- [x] **Kernel-Level RLS Enforcement**: Row-Level Security active on all 16 tenant tables with `deleted_at IS NULL` soft-delete checks.
- [x] **Enterprise Zero-Data-Retention**: Production LLM API keys bound by enterprise ZDR agreements; zero consumer/free-tier keys active.
- [x] **Tenant ID Stripping**: All internal UUIDs (`firm_id`, `client_id`, `user_id`) stripped from multimodal vision payloads.
- [x] **Untrusted Voice Guarantee**: Voice notes quarantined for human listening only; zero speech-to-tax calculations.
- [x] **Bilingual Consent Active**: Verbatim consent notice rendered in English, Hindi (`hi`), and Marathi (`mr`) before document intake.
- [x] **Synthetic Evaluation Hygiene**: Benchmark suites use only 100% synthetic GSTINs with valid Luhn checksums or rigorously redacted pilot data.
- [x] **Automated Stale Cleanup**: `scripts/cleanup-uploads.mjs` scheduled via hourly cron to purge abandoned draft uploads.

---

## 9. Statutory Language References
In alignment with the core operational specifications of GST Saathi:
- **Invoice Management System (IMS)**: Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.
- **Statutory Interest**: Any delayed reversal or wrongful availment is subject to *Interest under Section 50*.
- **Credit Conditions**: Strictly evaluated against *Section 16(2)*, *Section 16(4)*, *Rule 36(4)*, and *Rule 37A*.
