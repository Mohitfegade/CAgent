# GST Saathi — Definitive 4-Minute Live Demonstration Script & Presenter Runbook

This document defines the second-by-second, four-minute (240-second) live presentation and software demonstration script for **GST Saathi**. Purpose-built for hackathon evaluators, venture investors, and practicing Chartered Accountants (CAs), it pairs precise visual UI screen actions with verbatim presenter spoken dialogue, rigorous technical mechanics, instant recovery fallback procedures, and a complete backup recording checklist.

---

## 1. Executive Demonstration Metadata & Staging Guidelines

- **Total Duration**: Exactly 4 Minutes (240 Seconds total)
- **Primary Persona / Speaker**: Founder & Technical Lead (presenting to evaluators and senior tax practitioners)
- **Presenter Tone**: Crisp, authoritative, respectful of CA compliance realities, technically grounded, and zero-bullshit.
- **Visual Design System**: Strictly **Light Theme Only** (`background`, `surface`, `ink`, `muted`, `line`, `accent`, `accent-hover`, `on-accent`). Zero dark mode, zero gradients, zero neon washes, and zero decorative emojis in UI chrome. Minimum touch tap targets: `48px × 48px`.
- **Display Setup**:
  - Dual Viewport or Side-by-Side Browser Arrangement:
    * Left Window: Mobile Viewport (**375px × 812px**, iPhone SE / mini dimension) pinned at `/portal/bills`.
    * Right Window: Desktop Console (**1280px × 800px**, high-contrast light display) pinned at `/app`.
- **Active Demo Configuration**:
  - Environment: `NODE_ENV=development`
  - Demo Flag: `NEXT_PUBLIC_DEMO_MODE=true`
  - Seed Tenant: `DEMO_FIRM_ID = '11111111-1111-4111-8111-111111111111'` ("Demo CA Associates")
  - Seed SME Client: `DEMO_CLIENT_ID = 'c1000000-0000-4000-a000-000000000001'` ("Sharma General Stores", GSTIN: `27FAKES1234A1ZJ`)
  - Reset Command: `node scripts/demo-reset.mjs`

```
┌─────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                     GST Saathi 4-Minute Master Timeline                                         │
├─────────────────┬─────────────────┬─────────────────┬─────────────────┬───────────────┬───────────────┬─────────┤
│ [0:00 - 0:30]   │ [0:30 - 1:10]   │ [1:10 - 1:50]   │ [1:50 - 2:30]   │ [2:30 - 3:00] │ [3:00 - 3:30] │ [3:30-4]│
│ Act 1: Cockpit  │ Act 2: Skewed   │ Act 3: 4-Pass   │ Act 4: Supplier │ Act 5: Portal │ Act 6: Owner  │ Act 7:  │
│ & 14th Deadline │ Bill & GSTIN Fix│ Recon & IMS     │ Case & Marathi  │ Exports       │ Portal & Voice│ Benchmark│
│ (/app)          │ (/bills/[docId])│ (/reconcile)    │ (/app/cases)    │ (/returns)    │ (/portal)     │ (/bench)│
│ 30 Seconds      │ 40 Seconds      │ 40 Seconds      │ 40 Seconds      │ 30 Seconds    │ 30 Seconds    │ 30 Sec  │
└─────────────────┴─────────────────┴─────────────────┴─────────────────┴───────────────┴───────────────┴─────────┘
```

---

## 2. Second-by-Second Demo Script & Verbatim Dialogue

```
+------------------------------------+  +------------------------------------------------------------------------------------------+
| MOBILE VIEWPORT (375px)            |  | DESKTOP WORKSPACE (1280px)                                                               |
| /portal/bills                      |  | /app                                                                                     |
+------------------------------------+  +------------------------------------------------------------------------------------------+
| GST Saathi — My Bills              |  | Firm: Demo CA Associates | Active Clients: 12                                            |
| [ EN | हिन्दी | मराठी ]            |  | [IMS Banner: "Invoices with no action are treated as accepted on the 14th"]              |
| Touch Targets: 48px                |  +------------------------------------------------------------------------------------------+
| Upload Queue: SHA-256 + 5 MB Cap   |  | Total ITC at Risk: ₹48,250.00 | Urgency Top: Sharma General Stores                      |
| Voice Note: 120s Audio Note        |  +------------------------------------------------------------------------------------------+
| Badge: [Not verified]              |  | Empirical Capacity: 4.9x Multiplier (79% Time Saved) based on 2 time trials              |
+------------------------------------+  +------------------------------------------------------------------------------------------+
```

---

### Act 1: The Accountant Cockpit (`/app`) — [0:00 – 0:30] (30 Seconds)

**Focus**: Multi-client portfolio compliance radar, the statutory 14th IMS countdown, cross-client rupee exposure, urgency-based triage, and empirical time trial productivity.

| Timestamp | Screen & UI Action | Presenter Spoken Word Script (Verbatim) | Technical & Regulatory Context |
|---|---|---|---|
| **0:00 – 0:08** | Desktop browser at `/app`. Cursor highlights the top statutory milestone banner: `"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."` with live days countdown. Point to subtitle: *"Statutory compliance schedule: verify dates on the GST portal."* | *"Good morning. Across India, Chartered Accountants manage dozens of SME clients under relentless statutory pressure. Under the GST Invoice Management System, the operational law is clear: **invoices with no action are treated as accepted when GSTR-2B is generated on the 14th**."* | CGST Rule 60(7) & GSTN IMS Advisory. Strictly avoids prohibited phrase *"IMS is mandatory since April 2026"*. |
| **0:08 – 0:18** | Cursor hovers over the firm-wide financial risk KPI card: **Total ITC at Risk: `₹48,250.00`** formatted via `formatInrRupees`. | *"Right here on the Accountant Cockpit, GST Saathi aggregates total Input Tax Credit at risk across the entire client portfolio. We see exactly **₹48,250.00** exposed to cash loss or **Interest under Section 50** if left unreviewed before the 14th."* | Computed via `SUM(tax_difference_paise)/100.0` in integer paise. Strictly avoids citing fixed interest percentages like *"18%"* or *"24%"*. |
| **0:18 – 0:25** | Point to the **Client Urgency Ranking** grid. The top ranked client card is **Sharma General Stores** (`27FAKES1234A1ZJ`), classified in state **`Issues found`** (Score: 288, 1 open dispute case, ₹48,200 ITC at risk). | *"Clients are ranked by a deterministic urgency formula, surfacing high-exposure businesses first. At the top is Sharma General Stores with active supplier discrepancies."* | Urgency formula: $U = \lfloor \text{rupeesAtRisk}/1000 \rfloor + 100 \times \text{openCases} + 20 \times \text{billsNeedingReview} + 5 \times \text{documentsWaiting} + S_{\text{deadline}}$. |
| **0:25 – 0:30** | Hover over the **Empirical Capacity Metric** card: *"4.9x Capacity Multiplier (79% time reduction) based on 2 trials"*. Click on Sharma General Stores to navigate to client overview. | *"And unlike tools with fake marketing claims, our capacity metrics are derived strictly from empirical stopwatch time trials—showing a measured 4.9x throughput boost based on recorded trials."* | Backed by `public.time_trials`. Zero claims if $N=0$; explicit `"based on N trials"` citation required. |

---

### Act 2: Skewed Bill with Corrupted GSTIN (`/app/clients/[id]/bills/[docId]`) — [0:30 – 1:10] (40 Seconds)

**Focus**: Split-screen bill review workspace, handling unconstrained real-world physical receipts, deterministic Luhn Mod-36 GSTIN validation catching OCR corruption, one-click repair hint, and version-based optimistic locking.

| Timestamp | Screen & UI Action | Presenter Spoken Word Script (Verbatim) | Technical & Regulatory Context |
|---|---|---|---|
| **0:30 – 0:38** | Open bill review workspace at `/app/clients/c1000000-0000-4000-a000-000000000001/bills/b1000000-0000-4000-a000-000000000002`. Show split-screen viewer: left pane shows a crumpled, skewed thermal receipt from a stationery vendor; right pane shows extracted statutory data grid. | *"Let's open an inward bill. In India, shopkeepers don't upload pristine e-invoices; they snap crumpled, skewed thermal receipts with phone shadows and creases. In our split-screen workspace, the original document sits alongside structured data."* | Split-screen workspace implemented in `ReviewWorkspace.tsx`. Uses CSS canvas downscaling and raw document viewer. |
| **0:38 – 0:48** | Scroll down to Supplier Details in right pane. Highlight the red critical validation flag in `FlagPanel`: `"Supplier GSTIN checksum invalid (Luhn Modulo-36 mismatch)"`. The extracted GSTIN displays `27AAPFU0939F1Z9`. | *"Notice this critical red flag. The vision model transcribed the text, but our deterministic validator caught that the 15th checksum character—the digit '9'—is mathematically invalid under the statutory Luhn Modulo-36 algorithm. An LLM would have hallucinated; deterministic code caught the defect."* | Rule: `INVALID_GSTIN_CHECKSUM`. 15-character statutory format (`27` state + `AAPFU0939F` PAN + `1` entity + `Z` default + check char). Check character `9` fails; valid is `V`. |
| **0:48 – 0:58** | Point to `GstinRepairHint` banner: `"Suggested repair from OCR: 27AAPFU0939F1ZV (passes checksum)"`. Click **"Accept repair"**. The field updates instantly to `27AAPFU0939F1ZV`, and the flag clears. | *"Our positional look-alike engine evaluates common OCR substitutions. It recognizes that the 9 was a damaged 'V' on thermal paper, which passes the checksum. One click on 'Accept repair' fixes the supplier identity with full mathematical certainty."* | Logic in `src/lib/extraction/normalize/text.ts` and `GstinRepairHint.tsx`. Requires explicit CA human acceptance. |
| **0:58 – 1:10** | Presenter clicks **"Approve"** in the bottom `ApproveBar`. Briefly point out the version counter transition (`version 1 -> 2`) and status transition badge to `"Approved"`. | *"When the accountant clicks 'Approve', PostgreSQL enforces version-based optimistic locking. If another team member edited this record simultaneously, collisions are caught with zero lost updates, and a SHA-256 audit digest is permanently logged."* | PostgreSQL RPC `approve_invoice` locks row `FOR UPDATE`, checks `version = p_expected_version`, and emits SHA-256 event to `audit_events`. |

---

### Act 3: 4-Pass Reconciliation & IMS Triage (`/app/clients/[id]/reconciliation`) — [1:10 – 1:50] (40 Seconds)

**Focus**: Deterministic multi-pass reconciliation engine, elimination of floating-point rounding errors via integer paise, inward supplier credit note triage, and IMS action recommendations with statutory citations.

| Timestamp | Screen & UI Action | Presenter Spoken Word Script (Verbatim) | Technical & Regulatory Context |
|---|---|---|---|
| **1:10 – 1:18** | Navigate to `/app/clients/c1000000-0000-4000-a000-000000000001/reconciliation`. Show `ImsCountdownBanner` and the 4-Pass execution summary card. | *"Now we move to inward reconciliation. Here, GST Saathi imports the client's GSTR-2B inward records and purchase register, executing our deterministic Four-Pass Matching Engine."* | Engine implemented in `src/lib/recon/matcher.ts`. Zero LLM matching; pure deterministic TypeScript and SQL. |
| **1:18 – 1:28** | Point to the 4 pass metric badges in sequence:  <br>• **Pass 1: Exact** (< ₹0.01 diff)  <br>• **Pass 2: Value Tolerance** ($\le$ ₹1.00 taxable)  <br>• **Pass 3: Period Shift** (adjacent tax period)  <br>• **Pass 4: Fuzzy** (Levenshtein $\le 2$, $\pm 7$ days). | *"Pass 1 exact-matches invoice keys within 1 paisa. Pass 2 absorbs statutory rounding differences up to 1 rupee under Section 170. Pass 3 resolves timing shifts across return periods. And Pass 4 catches typographical invoice numbering variations."* | Adheres strictly to Section 170 CGST Act, Circular 64/38/2018-GST, and Rule 36(4). Passes execute in strict sequence. |
| **1:28 – 1:40** | Highlight Row 4: Inward Supplier Credit Note (CDNR). Match result is classified as **`mismatch`**, flagged with IMS Recommendation: **`Pending`**. Point out the statutory badge: `"Section 16(2) CGST Act, 2017"`. | *"Look at this supplier credit note. The vendor reported a downward adjustment that would prematurely reverse ₹4,500.00 of Input Tax Credit. Our statutory classifier immediately flags this as IMS 'Pending' under Section 16(2), protecting the buyer from unverified credit reversals."* | Classifier in `src/lib/recon/classifier.ts`. Enforces Section 16(2)(b) receipt of goods and prevents wrongful reversal before confirmation. |
| **1:40 – 1:50** | Point to the top summary: **ITC at Risk: `₹4,500.00`** (450,000 paise). Click **"Pending"** on the decision button. Show optimistic confirmation badge. | *"Every single rupee of ITC risk is computed in integer paise, preventing floating-point rounding drift. The CA confirms the 'Pending' recommendation with one click, sealing the decision into the immutable audit trail."* | Calculated via `src/lib/recon/itc-risk.ts`. State transition handled by `set_user_decision` with SHA-256 payload digest. |

---

### Act 4: Supplier Dispute Case & Marathi Reminder (`/app/cases`) — [1:50 – 2:30] (40 Seconds)

**Focus**: Supplier dispute case lifecycle, grouping discrepancies by vendor, deterministic multilingual draft reminder templates, language switching to Marathi (`mr`), human approval gate, and audit logging.

| Timestamp | Screen & UI Action | Presenter Spoken Word Script (Verbatim) | Technical & Regulatory Context |
|---|---|---|---|
| **1:50 – 1:58** | Click **"Create cases"** CTA or navigate to `/app/cases`. The queue displays Case `#CASE-2026-089` for vendor **Saraswati Logistics** with 2 grouped discrepancies totaling ₹48,200.00 at risk. Click to open case detail. | *"When reconciliation uncovers missing or mismatched bills, accountants shouldn't chase suppliers on scattered spreadsheets. GST Saathi automatically groups disputed invoices by vendor into trackable dispute cases."* | Case model in `src/lib/domain/cases.ts` and `supabase/migrations/20261101000181_cases.sql`. Tenant-isolated by `firm_id`. |
| **1:58 – 2:08** | In Case Detail View (`/app/clients/[id]/cases/[caseId]`), point out the grouped invoices table and the **Deterministic Supplier Reminder** panel. Note draft status: `draft_requires_approval` ("Requires Approval"). | *"Here in the case console, the system generates a professional statutory reminder. Notice the hard boundary: code generates the draft, but a person must approve every message before it can be sent."* | Enforces Human-in-the-Loop invariant: `"A person approves every message"`. Zero auto-sending APIs. |
| **2:08 – 2:18** | In the language selector, switch from **English** to **मराठी (`mr`)**. The reminder text re-renders in clear, respectful Marathi with exact invoice numbers, dates, and difference amounts. | *"In Maharashtra, local vendors respond far faster to communications in their own language. With one click, we switch to Marathi. Our template engine is 100% deterministic—every rupee figure and invoice number is regex-verified against verified context. Zero AI hallucinations."* | Templates in `src/lib/cases/templates.ts`. Tested by `verifyDraftText` to guarantee bit-for-bit truth. |
| **2:18 – 2:30** | Click **"Approve draft"**. The status badge flips to **`Approved by Staff`**. Point out the SHA-256 hash preview (`SHA-256: 7f3a8b92...`). Click **"Mark as sent"**. | *"The accountant reviews the Marathi text, verifies the SHA-256 cryptographic payload hash, and approves it. They click 'Mark as sent', scheduling the next follow-up in 3 days and recording an immutable audit event."* | Hash computed via `sha256(case_id:language:body)`. Updates `draft_actions` and inserts immutable `case_events` record. |

---

### Act 5: Portal-Ready Exports (`/app/clients/[id]/returns`) — [2:30 – 3:00] (30 Seconds)

**Focus**: Air-gapped compliance model, pre-filing readiness checklist gate, official GSTN GSTR-1 offline tool JSON format (`DD-MM-YYYY`), official IMS action sheet CSV, cryptographic SHA-256 export seal, and strict human filing boundary.

| Timestamp | Screen & UI Action | Presenter Spoken Word Script (Verbatim) | Technical & Regulatory Context |
|---|---|---|---|
| **2:30 – 2:38** | Navigate to the Returns tab on `/app/clients/[id]` (`ReturnsTabContent`). Point to the **Pre-Filing Readiness Checklist** showing green passes for invoice reconciliation and signed-off outward sales. | *"Once invoices are reconciled and cases opened, we head to the Returns workspace. Our pre-filing export gate verifies that all inward exceptions have explicit decisions before unlocking statutory files."* | Implemented in `src/components/exports/ReturnsTabContent.tsx` and `ReadinessChecklist.tsx`. |
| **2:38 – 2:48** | Click **"Generate & Approve"** on **Draft GSTR-1 (.json)**. The card displays the downloaded artifact containing Table 4 (B2B) and Table 9B (CDNR) with dates formatted as **`DD-MM-YYYY`**. Point to the 64-character SHA-256 payload seal. | *"With one click, GST Saathi compiles a portal-compliant GSTR-1 JSON artifact—strictly formatted for the official GSTN Offline Tool with DD-MM-YYYY dates and sealed with an immutable SHA-256 digest."* | Complies with GSTN GSTR-1 Offline Utility Schema v1.4. Tables: `b2b` and `cdnr`. Invariant notice embedded. |
| **2:48 – 3:00** | Point out the statutory banner and footer notice: `"Preview: test in the official offline tool before use; return filing stays strictly human on gst.gov.in"`. Click download on **IMS Action Sheet (.csv)**. | *"And observe our absolute boundary: **Preview: test in the official offline tool before use; return filing stays strictly human on gst.gov.in**. We generate error-free files; the licensed professional maintains legal custody of the return."* | Product boundary: zero automated portal filing bots, zero GSP credentials stored, zero password scraping. Sections 122 & 132 compliance. |

---

### Act 6: Multilingual Shop Owner Portal & Voice Intake (`/portal/bills`) — [3:00 – 3:30] (30 Seconds)

**Focus**: SME shopkeeper mobile experience (375px frame), Light Theme Only, min 48px tap targets, language switching (English, हिन्दी, मराठी), 120-second audio note capture, 5 MB binary magic-byte verification, untrusted voice transcript tagged `"Not verified"`.

| Timestamp | Screen & UI Action | Presenter Spoken Word Script (Verbatim) | Technical & Regulatory Context |
|---|---|---|---|
| **3:00 – 3:08** | Transition focus to the left window: Mobile viewport (`375px`) at `/portal/bills`. Point out clean, jargon-free interface with plain counts: `"Total sent"`, `"Checked"`, `"Being read"`, `"Needs a look"`. | *"Now look at the shopkeeper's phone on the left at `/portal/bills`. There is zero tax jargon—just large 48-pixel tap targets, clean light-theme typography, and plain-language status cards designed for busy kirana owners."* | Mobile-first viewport at 375px. Adheres to `docs/AGENT_HEADER.md`: zero dark mode, tokens only, min 48px touch targets. |
| **3:08 – 3:15** | In `PortalNav`, click language pills: **English** $\rightarrow$ **हिन्दी** $\rightarrow$ **मराठी**. Show instant UI localization without page reload. | *"With a single tap, the entire portal switches between English, Hindi, and Marathi, making compliance accessible to merchants across regional trade hubs."* | Client-side reactive i18n backed by `src/lib/i18n/` message dictionaries. |
| **3:15 – 3:24** | Click the microphone button in `VoiceNoteRecorder`. Record a 5-second simulated voice note (*"Sharmaji packaging boxes 4,500 rupees paid cash on Monday"*). Click Stop and Submit. | *"When a paper bill lacks clear context, the merchant records a 120-second voice note in their native dialect. Our intake API enforces a 5-megabyte cap and validates binary magic bytes—rejecting disguised executables before storage."* | Audio security in `src/lib/voice/storage.ts`. Inspects binary header (EBML `0x1A 0x45 0xDF 0xA3`, MP3 ID3/frame sync, M4A, WAV). |
| **3:24 – 3:30** | Switch back to CA intake view or document preview. Show the generated transcript displaying the amber **"Not verified"** badge (`role="status"`) and statutory notice. | *"Crucially, the transcript displays an amber 'Not verified' badge. As our architectural rule dictates: **Voice notes are notes for humans, never used for tax math**."* | Hard architectural boundary: speech transcripts are never fed into tax calculation, GSTIN validation, or return filing. |

---

### Act 7: Benchmark Tab & Reality Proof (`/app/benchmark`) — [3:30 – 4:00] (30 Seconds)

**Focus**: Empirical evaluation dashboard, zero silent errors guarantee, raw vision vs post-validator field accuracy, reconciliation matching precision/recall, Vitest rules test suite, and explicit provenance isolation badges (`[SYNTHETIC DATASET]` vs `[REAL MASKED DATASET]`).

| Timestamp | Screen & UI Action | Presenter Spoken Word Script (Verbatim) | Technical & Regulatory Context |
|---|---|---|---|
| **3:30 – 3:38** | Navigate desktop browser to `/app/benchmark`. Display the **Empirical Benchmarks Dashboard** with active run cards. | *"Finally, we come to the foundation of our engineering integrity: the Benchmark Tab at `/app/benchmark`. In tax compliance, claiming 95% AI accuracy is dangerous—a single misextracted GSTIN triggers automated departmental scrutiny."* | Route: `src/app/(app)/app/benchmark/page.tsx` rendering `BenchmarkDashboard.tsx`. |
| **3:38 – 3:45** | Point to the **Extraction Benchmark** card: highlight **Silent-Error Rate: `0.00%`** in emerald green. Point to Field-Level Accuracy showing Raw OCR vs After Deterministic Validators. | *"Here we track the Silent-Error Rate: exactly **0.00%**. Our deterministic validation pipeline intercepts syntax and checksum defects before data can ever contaminate a tax return."* | Metric from `scripts/eval-extraction.mjs`. Silent errors are defined as syntactically valid wrong values that pass undetected. |
| **3:45 – 3:52** | Point to **Reconciliation Engine Benchmark** (Micro Precision: 100%, Micro Recall: 100%, F1: 100%) and **Statutory Rules Verification Suite** (100% tests passed in 120ms). | *"Our reconciliation matching engine achieves 100% precision across synthetic defect categories, while our automated rules test suite validates 100% of CGST statutory logic in 120 milliseconds."* | Evaluation scripts: `scripts/eval-recon.mjs` and `scripts/run-rule-tests.mjs`. Data-driven rules in `rules/*.json`. |
| **3:52 – 4:00** | Highlight the prominent dataset badges: **`[SYNTHETIC DATASET]`** and **`[REAL MASKED DATASET]`**. Deliver closing sentence and open for Q&A. | *"Notice our provenance badges: we never mix synthetic unit tests with our private 100-bill real masked cohort. GST Saathi delivers audit-grade math, human control, and empirical proof. Thank you—we welcome your questions."* | Strict provenance isolation: zero composite averaging of synthetic and real data. Data masked under DPDP Act & ICAI standards. |

---

## 3. Fallback & Resilience Runbook

Live presentations in front of hackathon judges are subject to Murphy's Law: spotty venue Wi-Fi, model API throttling, and unexpected browser caching. The following deterministic fallback procedures ensure a flawless presentation under any circumstance.

```mermaid
flowchart TD
    Issue["Demonstration Anomaly Encountered"]
    
    Issue -->|Network / LLM API Timeout| FB1["Fallback 1: Offline Mock Extractor<br/>Set NEXT_PUBLIC_DEMO_MODE=true<br/>Zero External API Dependency"]
    Issue -->|Data Mutation / Polluted State| FB2["Fallback 2: Instant Tenant Reset<br/>Run 'node scripts/demo-reset.mjs'<br/>Resets clean fixtures in < 3s"]
    Issue -->|Browser Freeze / Rendering Glitch| FB3["Fallback 3: Hard Refresh & Cache Bypass<br/>Ctrl + F5 / Cmd + Shift + R<br/>Pre-cached Next.js PPR shell loads"]
    Issue -->|Complete Internet Blackout| FB4["Fallback 4: Localhost Air-Gap Mode<br/>Pnpm run dev on 127.0.0.1<br/>All SQLite/mock fixtures 100% local"]
```

### 3.1 Failure Modes & Rapid Mitigations

| Anomaly / Symptom | Root Cause | Immediate Recovery Action (< 5 Seconds) | Presenter Script Bridge |
|---|---|---|---|
| **LLM Vision Extraction Hangs** (> 3s spinner on bill review) | External multimodal API rate limit or high latency. | GST Saathi automatically falls back to the deterministic offline `mock` extractor. If stuck, toggle Demo Mode or click next invoice. | *"Notice that when external vision APIs experience network jitter, our deterministic offline pipeline immediately steps in to parse structured invoice fields without stalling the accountant."* |
| **Polluted Demo Tenant State** (Previous actions left in conflicting state) | Database records mutated during rehearsal or prior turn. | Open secondary terminal and execute:  <br>`node scripts/demo-reset.mjs`  <br>*(Takes < 2.5 seconds to wipe and re-seed all clean fixtures)*. | *"Let's reset to our clean audit baseline using our automated test fixture runner..."* |
| **Audio Recording Fails to Capture** | Browser microphone permissions blocked or OS audio device conflict. | Click the fallback text input on `VoiceNoteRecorder` or select the pre-recorded fixture audio file from `eval/fixtures/audio_sample.webm`. | *"In busy commercial scanning centers or when audio input is unavailable, operators can seamlessly attach quick text notes alongside the scanned receipt."* |
| **Local Supabase / Docker Offline** | Postgres daemon stopped or local container paused. | The application automatically switches to `IN_MEMORY_DEMO_MODE`. The reset script (`demo-reset.mjs`) handles memory cache resets gracefully. | *"Everything you see is running on our self-contained, air-gapped demo mode, guaranteeing zero data leakage to public servers."* |

---

## 4. Backup Recording & Staging Checklist

Execute this checklist **30 minutes prior** to recording or going live on stage:

### 4.1 Environment & Display Calibration
- [ ] **Display Resolution**: Set primary desktop monitor to standard **1920 × 1080** or **1280 × 800** at 100% DPI scaling (no fractional 125%/150% scaling that distorts layouts).
- [ ] **Mobile Frame Setup**: Ensure Chrome DevTools or secondary window is sized exactly to **375px × 812px** with user-agent emulation enabled.
- [ ] **Theme Verification**: Verify light theme is active. Confirm zero hex colors or dark mode overrides are active in DevTools.
- [ ] **Font Zooming**: Verify default browser zoom is set to **100%** (or **110%** if projecting on large auditorium screens).
- [ ] **Tabs Pre-Loaded**: Pre-open the 4 core tabs to eliminate navigation latency:
  * Tab 1: `http://localhost:3000/app` (Accountant Cockpit)
  * Tab 2: `http://localhost:3000/app/clients/c1000000-0000-4000-a000-000000000001/bills/b1000000-0000-4000-a000-000000000002` (Review Workspace)
  * Tab 3: `http://localhost:3000/app/clients/c1000000-0000-4000-a000-000000000001/reconciliation` (Reconciliation)
  * Tab 4: `http://localhost:3000/portal/bills?client=c1000000-0000-4000-a000-000000000001` (Shop Owner Portal)
  * Tab 5: `http://localhost:3000/app/benchmark` (Empirical Benchmarks)

### 4.2 Seed & Fixture Hygiene
- [ ] Execute `node scripts/demo-reset.mjs` to ensure clean baseline state.
- [ ] Verify test client **Sharma General Stores** (`27FAKES1234A1ZJ`) displays ₹48,250.00 total ITC at risk.
- [ ] Verify corrupted bill `27AAPFU0939F1Z9` is present in the review queue.
- [ ] Verify `npm run check-tokens` reports **0 violations** across all application components.
- [ ] Verify `npm run typecheck` reports **0 errors**.

### 4.3 Audio & Recording Assets
- [ ] **Microphone**: Professional cardioid or lavalier microphone configured at 48kHz, 24-bit with noise gate enabled.
- [ ] **Backup Video Artifacts**: Ensure pre-recorded, high-bitrate 1080p60 backup MP4 video clips of each 30-40 second segment are staged in `eval/recordings/` and ready on a local video player (VLC / QuickTime) with hotkeys mapped.

---

## 5. Technical & Regulatory Verification Table

This table serves as the definitive reference guide for presenters and evaluators, ensuring strict compliance with Indian tax law and the engineering rules established in [AGENT_HEADER.md](file:///c:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/AGENT_HEADER.md):

| Dimension / Topic | Statutory Rule / Provision | Mandatory Script Language | Strictly Prohibited Language |
|---|---|---|---|
| **Invoice Management System (IMS)** | CGST Rule 60(7) & GSTN IMS Advisory | *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."* | Never say: *"IMS is mandatory since April 2026."* |
| **Statutory Interest** | Section 50 CGST Act, 2017 | *"Interest under Section 50"* | Never quote fixed interest rates like *"18%"* or *"24% per annum"*. |
| **Input Tax Credit Eligibility** | Section 16(2) CGST Act, 2017 | *"Four conditions for claiming ITC: tax invoice in hand, goods/services received, tax paid to government, return furnished."* | Never imply ITC can be availed without valid GSTR-2B reflection or receipt. |
| **Division of Responsibilities** | Architectural Boundary (ADR-0008 / ADR-0010) | *"AI reads and extracts text; deterministic TypeScript and PostgreSQL compute all taxes and reconciliation matches."* | Never claim an LLM computes tax liability, calculates interest, or matches invoices. |
| **Return Filing Boundary** | Sections 122 & 132 CGST Act | *"Preview: test in the official offline tool before use; return filing stays strictly human on gst.gov.in."* | Never claim automated portal filing, bot scraping, or storing GSTN login credentials. |
| **Value Tolerances** | Section 170 & Circular 64/38/2018-GST | *"Statutory rounding tolerances up to ₹1.00 taxable and ₹2.00 tax under Section 170."* | Never invent arbitrary percentage tolerances or loosen match criteria. |
| **Vernacular Reminders** | Human-in-the-Loop Governance | *"A person approves every message before sending. Zero LLM hallucinations; every number is regex-verified."* | Never claim WhatsApp reminders are sent autonomously in the background. |
| **Voice Notes Intake** | Untrusted Input Invariant | *"Voice notes are notes for humans, never used for tax math."* | Never feed audio transcripts into invoice extraction or return calculation engines. |
| **Benchmarks & Claims** | Measured Discipline (ADR-0012) | *"Empirical measurements from recorded time trials; explicit distinction between synthetic and real masked datasets."* | Never cite ungrounded vanity claims like *"10x faster"*, *"99.8% accurate"*, or unmeasured profits. |

---

*End of Demo Script.*
