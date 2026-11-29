# GST Saathi — Empirical Evaluation & Benchmarking Specification

This document defines the formal engineering, regulatory, and methodological specification for evaluating the **GST Saathi** extraction and deterministic reconciliation engines. It details dataset curation, legal consent protocols under Indian law, data masking rules, execution runbooks, and statistical metrics interpretation—with an uncompromising focus on eliminating **Silent Errors** for Chartered Accountants.

---

## 1. Executive Summary & Core Benchmarking Philosophy

In Indian tax compliance, software automation carries direct regulatory and pecuniary liability under Sections 73, 74, 122, and 132 of the Central Goods and Services Tax (CGST) Act, 2017. A single misextracted GSTIN or an unflagged rounding error can trigger automated scrutiny notices, reverse credit entries, or permanent loss of Input Tax Credit (ITC).

To guarantee production safety, GST Saathi enforces three fundamental benchmarking tenets:

1. **AI Reads, Deterministic Code Decides**: Multimodal vision models act strictly as sensory digitizers. All arithmetic validations, Luhn modulo-36 GSTIN checksum verifications, intra-state vs inter-state tax allocations, and routing decisions (`draft` vs `needs_review`) are executed by deterministic code.
2. **Zero Unverified Claims**: In strict compliance with Section 2.5 of [AGENT_HEADER.md](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/AGENT_HEADER.md), all published benchmark numbers, throughput latencies, and accuracy rates must originate from physical test executions recorded in `public.benchmark_runs`. When an empirical measurement has not yet been executed in a specific deployment, explicit `[MEASURE]` placeholders are displayed.
3. **Zero Tolerance for Silent Failures**: Traditional machine learning benchmarks celebrate aggregate $F_1$ or 95% accuracy. In GST accounting, an unflagged error that auto-populates a tax return is catastrophic. The benchmark framework prioritizes the **Silent-Error Rate** over all other metrics.

---

## 2. Dataset Kind Badge Rules & Provenance Isolation

To preserve complete audit honesty and prevent deceptive performance claims, GST Saathi enforces a strict dichotomy between **Synthetic** and **Real Masked** datasets.

```mermaid
flowchart TD
    subgraph DataSources["Dataset Provenance Topology"]
        direction TB
        S["Synthetic Benchmark Suite<br/><code>eval/fake/</code> (12+ Bills)"]
        R["Real Masked Cohort<br/><code>eval/private/</code> (80–100 Bills)"]
    end

    subgraph EvalEngines["Evaluation Engines"]
        EE["Extraction Eval<br/><code>scripts/eval-extraction.mjs</code>"]
        RE["Reconciliation Eval<br/><code>scripts/eval-recon.mjs</code>"]
        RT["Rule Verification<br/><code>scripts/run-rule-tests.mjs</code>"]
    end

    subgraph IsolationGate["Provenance Isolation Gate"]
        IG["No Conflation / Separate Telemetry Run"]
    end

    subgraph Storage["Immutable Storage (public.benchmark_runs)"]
        DB1["run_type: 'extraction'<br/>dataset_kind: 'synthetic'"]
        DB2["run_type: 'extraction'<br/>dataset_kind: 'real_masked'"]
    end

    subgraph UI["Cockpit & Benchmark UI Presentation"]
        B1["Badge: [SYNTHETIC DATASET]<br/>Public CI / Regression Gating"]
        B2["Badge: [REAL MASKED DATASET]<br/>Empirical Production Audit"]
    end

    S --> EE & RE & RT
    R --> EE & RE
    EE & RE & RT --> IG
    IG --> DB1 & DB2
    DB1 --> B1
    DB2 --> B2
```

### 2.1 The Two Dataset Kinds

| Dimension | Synthetic Dataset (`synthetic`) | Real Masked Dataset (`real_masked`) |
|---|---|---|
| **Storage Location** | `eval/fake/` | `eval/private/` |
| **Git Tracking** | Committed to Version Control | **STRICTLY `.gitignore`'d** (Never Committed) |
| **Entity Origin** | 100% programmatically generated mock entities | Real commercial transactions collected from trade |
| **Masking Status** | N/A (Fictitious from inception) | Anonymized under DPDP Act & ICAI Protocol |
| **Primary Use Case** | Continuous Integration, unit tests, PR regression | Production certification, firm empirical audits |
| **Default Badge** | `[SYNTHETIC DATASET]` | `[REAL MASKED DATASET]` |

### 2.2 Mandatory Badge & Reporting Rules

1. **Zero Blending / No Composite Averaging**: Synthetic benchmark scores and real masked benchmark scores must **NEVER** be merged, averaged, or presented as a single composite metric.
2. **Explicit UI Tagging**: Any screen, modal, or export summarizing benchmark performance must prominently display the active dataset badge:
   - Synthetic Run: Rendered with explicit label `SYNTHETIC DATASET` and sample size ($N$).
   - Real Masked Run: Rendered with explicit label `REAL MASKED DATASET` and sample size ($N$).
3. **Database Provenance Enforcement**: The `public.benchmark_runs` table includes a strictly typed column:
   ```sql
   dataset_kind text not null check (dataset_kind in ('synthetic', 'real_masked'))
   ```
   Any attempt to ingest benchmark telemetry without an explicit `dataset_kind` is rejected at the database level.
4. **Transparent Sample Footnotes**: Benchmark reports must indicate the exact bill count ($N$), execution timestamp, and active AI model provider (e.g., `gemini-1.5-flash`, `claude-3-5-sonnet`, or `mock`).

---

## 3. Labeling 80–100 Real Masked Bills in `eval/private`

To evaluate GST Saathi against the authentic chaos of Indian commerce, empanelled teams maintain a private evaluation cohort of **80 to 100 real masked bills**.

### 3.1 Sampling Stratification Matrix

The 80–100 bill cohort must span the primary operational sectors, document modalities, and tax jurisdictions encountered by Indian accounting practices:

```mermaid
pie title Benchmark Cohort Sector Distribution (N=100)
    "Retail & B2C / POS (58mm/80mm Thermal, Cash Memos)" : 20
    "Services & Digital (Consulting, SaaS, Leases, Telecoms)" : 20
    "Wholesale & Distribution (Multi-line, Trade Discounts)" : 25
    "Manufacturing & Capital Goods (HSN Codes, Multi-slab)" : 25
    "Reverse Charge (RCM) & Composition Slips" : 10
```

#### Detailed Stratification Breakdown

| Segment | Target Count | Document Formats | Key Challenges & Characteristics |
|---|---|---|---|
| **Retail & Small Trade** | 18–20 bills | 58mm/80mm thermal receipts, handwritten cash memos, POS slips | Faded ink, non-standard layouts, missing buyer GSTIN, compressed line items, round-off items. |
| **Services & IT** | 18–20 bills | Digital PDF invoices, recurring utility & SaaS statements | 6-digit SAC codes (99xxxx), interstate IGST billing, SEZ zero-rated supplies, reimbursement lines. |
| **Wholesale & FMCG** | 22–25 bills | Multi-page ERP invoices (Tally, Busy, SAP), dot-matrix prints | Extensive line items (10–30 lines), trade discounts before tax (Section 15(3)(a)), freight & packaging additions. |
| **Manufacturing** | 22–25 bills | Structured tax invoices, transport copies, delivery challans | 8-digit HSN codes, multi-slab rates (5%, 12%, 18%, 28%), capital goods classification, E-way bill numbers. |
| **Specialized Regimes** | 8–10 bills | Bill of Supply (Section 10), Credit Notes (Section 34) | Composition dealer notices, sales return adjustments, zero-tax exports, RCM supply indicators. |

### 3.2 Tax Jurisdiction & State Code Coverage

The cohort must deliberately test the inter-state vs intra-state tax allocation engine:
- **Intra-State Supplies (CGST + SGST)**: 50–55 bills across primary industrial states (e.g., Maharashtra `27`, Gujarat `24`, Karnataka `29`, Tamil Nadu `33`, Delhi `07`, Uttar Pradesh `09`).
- **Inter-State Supplies (IGST)**: 35–40 bills testing cross-border consignments and Place of Supply (POS) validation.
- **Union Territories (UTGST)**: 3–5 bills testing UTGST application in Union Territories without legislatures (e.g., Chandigarh `04`, Dadra & Nagar Haveli and Daman & Diu `26`, Ladakh `38`).
- **Multi-Rate Slabs**: At least 15 bills must contain mixed tax rates (e.g., 5% food items alongside 18% consumer goods) on a single invoice to verify split tax arithmetic.

### 3.3 Physical Artifact Degradation Spectrum

Scanned documents must reflect genuine field variations rather than pristine digital exports:
1. **Pristine Digital PDFs (25%)**: Generated directly from ERPs (Tally Prime, Zoho, SAP).
2. **High-Resolution Flatbed Scans (25%)**: Clean 300 DPI multi-page color scans.
3. **Mobile Camera Captures (35%)**: Photos taken under uneven lighting, skewed perspective angles ($10^{\circ}$–$25^{\circ}$ keystone), shadows, creases, and staples.
4. **Thermally Degraded / Faded Prints (15%)**: Aged thermal paper slips with lost contrast and localized pixel noise.

### 3.4 Storage & Isolation Protocol

All private fixtures, raw images, and ground-truth JSON files reside exclusively in:
```text
eval/private/
├── bills/
│   ├── real-001-retail-thermal.json
│   ├── real-001-retail-thermal.pdf
│   ├── real-002-services-consulting.json
│   ├── real-002-services-consulting.pdf
│   └── ... (up to real-100-*.json)
├── manifest.json
└── README.md (Internal audit notes)
```

> [!CAUTION]
> The path `eval/private/` is permanently blacklisted in `.gitignore`. Under no circumstances may any file within `eval/private/` be staged, committed, or pushed to any repository branch or remote.

---

## 4. Consent & Masking Protocol (Legal & Regulatory Compliance)

The processing of real commercial tax invoices requires rigorous compliance with Indian privacy statutes and professional accounting ethical standards.

### 4.1 Statutory Legal Framework

#### 1. Digital Personal Data Protection Act, 2023 (DPDP Act)
Under the DPDP Act, tax invoices containing individual proprietor names, personal PANs, residential addresses, phone numbers, or email addresses constitute **Personal Data**:
- **Section 4 & 6 (Lawful Processing & Notice)**: Personal data may only be processed for specific lawful purposes with prior notice and explicit consent from the Data Principal (the merchant or individual).
- **Section 7 (Legitimate Uses)**: Anonymization and synthetic transformation render data outside the operational scope of personal data, provided re-identification is impossible.
- **Section 8 (Data Fiduciary Obligations)**: The platform must implement technical and organizational measures to prevent personal data breaches during machine processing.

#### 2. ICAI Code of Ethics & Chartered Accountants Act, 1949
Under Clause (1) of Part I of the Second Schedule to the Chartered Accountants Act, 1949:
> *"A Chartered Accountant in practice shall be deemed to be guilty of professional misconduct if he discloses information acquired in the course of his professional engagement to any person other than his client, without the consent of his client, or otherwise than required by any law for the time being in force."*

Maintaining client confidentiality is an inviolable professional duty. Uploading unmasked client documents to cloud APIs or public repositories constitutes immediate professional misconduct.

### 4.2 Mandatory Masking & Redaction Rules

Before any real commercial invoice is indexed into `eval/private/`, it must undergo four-stage irreversible redaction:

```mermaid
flowchart LR
    A["Raw Client Invoice (Physical/PDF)"] --> B["Stage 1: PII Redaction<br/>(Names, Phones, Accounts)"]
    B --> C["Stage 2: GSTIN Transformation<br/>(State Preserved, Luhn Mod-36)"]
    C --> D["Stage 3: Catalog Sanitization<br/>(Generic Names, Rates Intact)"]
    D --> E["Stage 4: Cryptographic Verification<br/>(Ground Truth JSON Schema)"]
    E --> F["Safe Fixture in eval/private/"]
```

#### Rule 1: Entity Name Replacement
- **Supplier & Buyer Trade Names**: Replaced with synthetic mock equivalents (e.g., *"Shree Laxmi Traders"* $\rightarrow$ *"Shree Ganesh Enterprises (Synthetic)"*).
- **Proprietor / Signatory Names**: Fully masked or replaced with standard fictional names (e.g., *"Rajesh Kumar"* $\rightarrow$ *"A. Sharma (Mock)"*).

#### Rule 2: Complete PII & Financial Redaction
- **Permanent Account Number (PAN)**: 4th to 10th characters replaced with synthetic sequences.
- **Aadhaar Numbers**: 100% struck out and permanently unreadable.
- **Phone Numbers & Mobile Digits**: Replaced with dummy numbers (e.g., `+91 98000 00000`).
- **Bank Account Details**: Account numbers, IFSC codes, bank branch names, and UPI Virtual Payment Addresses (VPAs) must be completely whited out.
- **Physical Signatures & Rubber Stamps**: Digitally blurred or pixelated.

#### Rule 3: Valid Formatted Synthetic GSTINs
A naive random replacement of GSTINs breaks downstream tax logic. GSTIN masking must satisfy three mathematical constraints:
1. **Preserve State Code (Digits 1–2)**: If the original invoice originated in Maharashtra (`27`), the synthetic GSTIN **must** begin with `27`. This preserves the integrity of intra-state vs inter-state tax logic.
2. **Preserve Entity Constitution (Digit 6)**: The 4th character of PAN (6th character of GSTIN) indicates entity type (`C` for Company, `P` for Individual, `F` for Partnership, etc.). This must be preserved to evaluate entity-type consistency rules.
3. **Valid Modulo-36 Luhn Checksum (Digit 15)**: The 15th check digit must be recomputed using the statutory GSTN algorithm:

$$\text{Checksum} = \text{LuhnMod36}(\text{GSTIN}[0..13])$$

```typescript
// Statutory GSTIN Checksum Generator for Masked Data
export function generateSyntheticGstin(stateCode: string, entityType: string = 'C'): string {
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  // 1. Two-digit state code
  let gstin = stateCode.padStart(2, '0');
  // 2. Synthetic 5-letter PAN prefix with preserved entity type
  gstin += 'AAP' + entityType + 'M';
  // 3. 4-digit numeric sequence + 1 check letter
  gstin += '1001A';
  // 4. Default entity count code (usually 1) + standard 'Z'
  gstin += '1Z';
  
  // 5. Compute Luhn Modulo-36 check digit
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    let val = chars.indexOf(gstin[i]);
    let factor = (i % 2 === 0) ? 1 : 2;
    let prod = val * factor;
    sum += Math.floor(prod / 36) + (prod % 36);
  }
  const rem = sum % 36;
  const checkChar = chars[(36 - rem) % 36];
  return gstin + checkChar;
}
```

#### Rule 4: Line Item Pricing & Statutory Rates
- **Descriptions**: Trade-secret or brand-specific product names are converted to generic commodity titles (e.g., *"Custom Chemical Catalyst X-14"* $\rightarrow$ *"Industrial Solvent Grade B"*).
- **Statutory GST Rates Preserved**: The applicable statutory GST rate (0%, 0.25%, 3%, 5%, 12%, 18%, 28%) must remain identical to the original bill.
- **Arithmetic Integrity**: Line math ($\text{Quantity} \times \text{Rate} - \text{Discount} = \text{Taxable Value}$) and tax computations ($\text{Taxable Value} \times \text{Rate} = \text{Tax}$) must balance within ₹0.01.

---

## 5. Strictly Forbidding Real Bills in Git

Committing raw, unmasked client financial documents to a version-controlled repository creates immediate legal liability, violates client non-disclosure agreements, and permanently contaminates git commit history.

### 5.1 The Zero Real Data Boundary

```mermaid
flowchart TD
    subgraph ProhibitedZone["STRICTLY PROHIBITED FROM GIT COMMIT"]
        F1["Raw Client Invoices (PDF/JPG/PNG)"]
        F2["Unmasked Customer PII or Banking Records"]
        F3["Live Secret Keys / Service Role Tokens"]
        F4["eval/private/* Directory Contents"]
        F5["eval/results/* Evaluation Dumps"]
    end

    subgraph DefenseRings["Multi-Layer Defense System"]
        R1["Layer 1: Global & Local .gitignore"]
        R2["Layer 2: Local Git Pre-Commit Hook"]
        R3["Layer 3: Secret & PAN Scanner in CI/CD"]
        R4["Layer 4: Pre-Push Audit Verification"]
    end

    subgraph SafeRepo["Clean Repository on GitHub"]
        SR["Approved Synthetic Fixtures (eval/fake/)<br/>Documented Architecture Specs (docs/)<br/>Deterministic Engine Source (src/)"]
    end

    ProhibitedZone -- "BLOCKED BY" --> DefenseRings
    DefenseRings -- "PERMITS ONLY" --> SafeRepo
```

### 5.2 Defense-in-Depth Verification Layers

#### Layer 1: Repository `.gitignore`
The repository root `.gitignore` explicitly blacklists all private evaluation folders:
```gitignore
# Evaluation private fixtures & outputs
eval/private/
eval/results/
*.pem
.env*
!.env.example
```

#### Layer 2: Pre-Commit Inspection Hook
Developers and agents must ensure `.husky/pre-commit` or `.git/hooks/pre-commit` verifies no staged files violate confidentiality rules:

```bash
#!/usr/bin/env bash
set -e

# 1. Block any files staged within eval/private or eval/results
if git diff --cached --name-only | grep -E '^eval/(private|results)/'; then
  echo "ERROR: Attempting to commit files from eval/private/ or eval/results/!"
  echo "Confidential test fixtures must NEVER enter version control."
  exit 1
fi

# 2. Block unmasked Indian PAN patterns in staged markdown/code files
STAGED_FILES=$(git diff --cached --name-only | grep -E '\.(ts|tsx|js|mjs|json|md)$' || true)
if [ -n "$STAGED_FILES" ]; then
  # Regex for real PAN: 5 letters, 4 digits, 1 letter (excluding synthetic AAP patterns)
  if git diff --cached -S"[A-Z]{5}[0-9]{4}[A-Z]" -- $STAGED_FILES | grep -v 'AAP' | grep -E '^\+[ ]*[A-Z]{5}[0-9]{4}[A-Z]'; then
    echo "WARNING: Possible real PAN detected in staged diff. Verify masking protocol."
    exit 1
  fi
fi
```

#### Layer 3: Incident Response & History Scrubbing Procedure
If an unmasked client document or credential is accidentally committed locally:
1. **Do NOT push to remote**.
2. Immediately rewind the commit:
   ```bash
   git reset --soft HEAD~1
   git restore --staged eval/private/
   ```
3. If an unmasked file was accidentally pushed to a remote branch, treat it as a critical security incident:
   - Immediately notify the repository administrator.
   - Use `git-filter-repo` or BFG Repo-Cleaner to permanently excise the file blob from all git trees:
     ```bash
     git filter-repo --path eval/private --invert-paths --force
     ```
   - Force-push updated history to remote.
   - Invalidate all credentials associated with the affected client.

---

## 6. How to Run Each Evaluation Script

The GST Saathi evaluation suite comprises five specialized operational scripts. Each script serves a distinct purpose in the testing and certification lifecycle.

```mermaid
flowchart TD
    subgraph Runbook["Evaluation Execution Sequence"]
        S1["1. Rules Engine Evaluation<br/><code>node scripts/run-rule-tests.mjs</code><br/>Outputs: <code>eval/results/rules.json</code>"]
        S2["2. Extraction Pipeline Evaluation<br/><code>node scripts/eval-extraction.mjs</code><br/>Outputs: <code>eval/results/eval-extraction.json</code>"]
        S3["3. Reconciliation Pipeline Evaluation<br/><code>node scripts/eval-recon.mjs</code><br/>Outputs: <code>eval/results/eval-recon.json</code>"]
        S4["4. Ingest Telemetry to Database<br/><code>node scripts/import-eval-results.mjs</code><br/>Writes to: <code>public.benchmark_runs</code>"]
        S5["5. Sandbox Demo Re-Seeding<br/><code>node scripts/demo-reset.mjs</code><br/>Re-seeds clean demo tenant"]
    end

    S1 --> S4
    S2 --> S4
    S3 --> S4
    S4 --> S5
```

### 6.1 `node scripts/run-rule-tests.mjs`
- **Purpose**: Executes the statutory rules test suite across the 19 verified GST rules documented in [RULES_TO_VERIFY.md](file:///C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main/docs/RULES_TO_VERIFY.md) (e.g., Section 16(2) conditions, Section 16(4) cutoffs, Rule 37 180-day reversal, Luhn modulo-36 checks, and IMS deemed acceptance logic).
- **Execution Command**:
  ```bash
  node scripts/run-rule-tests.mjs
  ```
- **Output Artifact**: Generates `eval/results/rules.json` detailing individual rule test results, statutory citations, execution latencies, and pass/fail statuses.

### 6.2 `node scripts/eval-extraction.mjs`
- **Purpose**: Evaluates invoice header extraction, line item parsing, OCR error tolerance, localized numeral normalization (Devanagari $\rightarrow$ Arabic), and status routing (`draft` vs `needs_review`).
- **Execution Commands**:
  ```bash
  # 1. Fast deterministic evaluation against synthetic fixtures using mock extractor
  node scripts/eval-extraction.mjs --provider mock

  # 2. Verbose mode showing detailed statutory validation flags
  node scripts/eval-extraction.mjs --provider mock --verbose

  # 3. Live multimodal evaluation using Gemini 1.5 Flash
  node scripts/eval-extraction.mjs --provider gemini

  # 4. Evaluation against private masked cohort (N=80-100)
  node scripts/eval-extraction.mjs --fixtures eval/private/bills --out eval/results/eval-extraction-private.json
  ```
- **CLI Flags**:
  - `--provider <mock|gemini|anthropic>`: Multimodal extraction model provider (default: `mock`).
  - `--fixtures <directory>`: Path to directory containing target JSON fixtures (default: `eval/fake`).
  - `--out <filepath>`: Destination path for telemetry output (default: `eval/results/eval-extraction.json`).
  - `--verbose`: Prints per-bill field comparisons, raised flags, and token counts.

### 6.3 `node scripts/eval-recon.mjs`
- **Purpose**: Evaluates the multi-pass reconciliation engine matching inward purchase bills against counterpart GSTR-2B / IMS records. Tests exact matching, fuzzy invoice number normalization (stripping leading zeros, slashes, and prefixes), tax tolerance thresholds ($\pm ₹1.00$ to $\pm ₹2.00$), and ITC risk classification.
- **Execution Commands**:
  ```bash
  # Standard reconciliation benchmark
  node scripts/eval-recon.mjs

  # Verbose reconciliation audit
  node scripts/eval-recon.mjs --verbose --out eval/results/eval-recon.json
  ```
- **Output Artifact**: Generates `eval/results/eval-recon.json` and renders an ASCII breakdown of match rates, partial matches, missing supplier invoices, and total ITC at risk.

### 6.4 `node scripts/import-eval-results.mjs`
- **Purpose**: Reads generated benchmark summary JSON files (`rules.json`, `eval-extraction.json`, `eval-recon.json`), verifies their cryptographic integrity, and imports the structured telemetry into `public.benchmark_runs`.
- **Execution Command**:
  ```bash
  # Ingest synthetic benchmark runs
  node scripts/import-eval-results.mjs --source eval/results/eval-extraction.json --kind synthetic

  # Ingest private masked benchmark runs
  node scripts/import-eval-results.mjs --source eval/results/eval-extraction-private.json --kind real_masked
  ```
- **Validation**: Enforces dataset kind tagging, verifies provider credentials, and prevents overwriting existing immutable run logs.

### 6.5 `node scripts/demo-reset.mjs`
- **Purpose**: Resets the local development and demo tenant sandboxes to a pristine, deterministic state. Re-seeds demo CA clients, sample purchase documents, synthetic GSTR-2B payloads, and dispute cases.
- **Execution Command**:
  ```bash
  node scripts/demo-reset.mjs
  ```
- **Safety**: Strictly restricted to local development environments; halts with an error if invoked against a production Supabase instance.

---

## 7. Interpreting Silent-Error Rate: The Cardinal Metric for Tax Practitioners

In consumer software, a 95% accuracy rate is considered excellent. In statutory tax accounting, an error rate of 5% is a commercial disaster. More specifically, the **nature** of the failure determines its danger.

```mermaid
flowchart TD
    A["Raw Purchase Bill Uploaded"] --> B["Multimodal Vision Extractor"]
    B --> C["Extracted JSON Payload"]
    C --> D{"Deterministic Validation Rules<br/>(22 Statutory Integrity Flags)"}
    
    D -- "Flag Raised / Discrepancy Found" --> E["Status: 'needs_review'"]
    E --> F["Human Accountant Reviews in UI<br/>(Safe Failure Mode: Costs 20 Seconds)"]
    
    D -- "Zero Flags Raised" --> G{"Is Extracted Data 100% Correct?"}
    G -- "Yes" --> H["Status: 'draft' (Auto-Approved)"]
    G -- "NO (Data is WRONG but Unflagged)" --> I["CRITICAL FAILURE: SILENT ERROR"]
    
    I --> J["Fictitious / Wrong Data Filed in GSTR-3B"]
    J --> K["Statutory Notice under Section 73 / 74"]
    J --> L["Mandatory Interest under Section 50"]
    J --> M["Permanent ITC Loss under Section 16(2)(c)"]
```

### 7.1 Formal Definition of Silent Error

A **Silent Error** is defined as any extraction failure where:
1. One or more extracted statutory fields (`supplier_gstin`, `invoice_no`, `invoice_date`, `taxable_value`, `total`) deviate from ground truth; **AND**
2. The engine raises **zero validation flags** for that error; **AND**
3. The invoice is erroneously routed to `'draft'` (auto-approved) status rather than `'needs_review'`.

$$\text{Silent-Error Rate} = \frac{\sum \text{Invoices with Unflagged Deviations in 'draft'}}{\text{Total Evaluated Invoices}} \times 100\%$$

### 7.2 Why Silent Errors Are Lethal for Chartered Accountants

When an invoice fails noisily (routes to `'needs_review'`), the software has performed its intended role: it alerted the human accountant that optical ambiguity exists. The accountant reviews the physical scan, makes the correction in 20 seconds, and approves the bill.

When an invoice suffers a **Silent Error**, the accountant trusts the green checkmark. The erroneous data flows silently into the purchase register, gets reconciled against GSTR-2B, and is claimed on Form GSTR-3B. The consequences are severe:

#### 1. ITC Disallowance under Section 16(2)(c)
Under Section 16(2)(c) of the CGST Act, Input Tax Credit can only be claimed if the tax charged in respect of such supply has been actually paid to the Government by the supplier. If the AI extractor misreads a single digit of the supplier GSTIN into another valid GSTIN, the invoice will not match the supplier's GSTR-1 return in GSTR-2B. The credit is disallowed, and the client loses hard cash.

#### 2. Statutory Interest under Section 50
If an incorrect taxable value causes wrongful availment and utilization of ITC, the taxpayer is liable to pay mandatory interest under Section 50 of the CGST Act from the date of availment until the date of reversal. Under GST audit rules, interest cannot be waived by tax authorities.

#### 3. Penalties & Demand Notices under Section 73 & Section 74
- **Section 73 (Determination of tax not paid or short paid without intent)**: Incurs tax recovery with interest under Section 50 plus penalties up to 10% of tax amount.
- **Section 74 (Determination of tax with fraud or willful misstatement)**: If repetitive discrepancies appear across multiple quarters, tax authorities initiate Section 74 proceedings, carrying 100% penalty and potential bank account attachments under Section 83.

#### 4. Section 16(4) Statutory Time Bar
If an unflagged invoice number typo causes an invoice to remain unmatched past the statutory deadline (the 30th day of November following the end of the financial year), the ITC is **permanently time-barred**. No revised return or rectification can reclaim it.

### 7.3 Acceptable Thresholds & Production Gate

| Metric | Target | Warning Threshold | Blocking Failure Threshold |
|---|---|---|---|
| **Silent-Error Rate** | **0.00%** | $> 0.00\%$ | **$> 0.00\%$ (Zero Tolerance)** |
| **Status Routing Accuracy** | $\ge 98.0\%$ | $< 95.0\%$ | $< 90.0\%$ |
| **Normalized Field Match Rate** | $\ge 96.0\%$ | $< 92.0\%$ | $< 88.0\%$ |
| **Review Routing Rate** | $40\%–50\%$ | $< 30\%$ or $> 65\%$ | $< 20\%$ or $> 80\%$ |

> [!IMPORTANT]
> A silent-error rate greater than `0.00%` is an immediate, non-negotiable **release blocker**. No feature branch or extraction model update may be merged to `main` if any silent failure is detected in either the synthetic or real masked benchmark suite.

### 7.4 How Two-Way Verification Eliminates Silent Errors

GST Saathi prevents silent errors by implementing a multi-layered verification barrier:

1. **Syntactic & Format Verification**: Regex format checks and Luhn modulo-36 checksum calculation on all GSTINs.
2. **Deterministic Arithmetic Balancing**:
   - Line items must sum to header taxable value ($\pm ₹2.00$ tolerance).
   - Taxable value plus taxes plus round-off must equal grand total ($\pm ₹2.00$ tolerance).
   - Intra-state supplies must charge CGST + SGST in exact 1:1 proportion; inter-state supplies must charge IGST exclusively.
3. **Cross-System Two-Way Reconciliation**: Even if an extracted bill passes internal arithmetic checks, it is reconciled against official counterpart GSTR-2B data furnished by the supplier. Any discrepancy in invoice number, date, or tax amount immediately strips the `'draft'` status and opens a dedicated review case.
4. **Conservative Confidence Thresholds**: An invoice is only auto-routed to `'draft'` if the composite extraction confidence meets or exceeds `0.92` AND zero validation flags of any severity are raised.

---

## 8. Ground Truth Schema Specification

Every benchmark fixture in `eval/fake/` and `eval/private/bills/` follows a standardized JSON schema designed for deterministic evaluation.

### 8.1 Benchmark Fixture Schema

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "GSTSaathiBenchmarkFixture",
  "type": "object",
  "required": ["id", "title", "category", "raw_input", "ground_truth"],
  "properties": {
    "id": {
      "type": "string",
      "description": "Unique identifier (e.g. bill-01-standard-tax-invoice or real-042-wholesale-fmcg)"
    },
    "title": {
      "type": "string",
      "description": "Human-readable scenario title"
    },
    "description": {
      "type": "string",
      "description": "Detailed explanation of document characteristics and tested edge cases"
    },
    "category": {
      "type": "string",
      "enum": [
        "intra_state_standard",
        "inter_state_igst",
        "ocr_corruption",
        "pos_thermal",
        "composition",
        "credit_note",
        "multilingual",
        "adversarial_injection",
        "trade_discount",
        "multi_tax_rate",
        "b2c_missing_buyer",
        "degraded_torn",
        "handwritten_memo",
        "capital_goods"
      ]
    },
    "raw_input": {
      "type": "object",
      "required": ["document_type"],
      "properties": {
        "document_type": { "type": "string", "enum": ["application/pdf", "image/jpeg", "image/png", "text/plain"] },
        "ocr_text": { "type": "string", "description": "Raw extracted OCR text stream" },
        "asset_path": { "type": "string", "description": "Relative path to local document artifact (private fixtures only)" }
      }
    },
    "raw_extracted": {
      "type": "object",
      "description": "Optional simulated sensory extractor output for deterministic offline testing",
      "properties": {
        "supplier_gstin": { "$ref": "#/definitions/ExtractedField" },
        "invoice_no": { "$ref": "#/definitions/ExtractedField" },
        "invoice_date": { "$ref": "#/definitions/ExtractedField" },
        "taxable_value": { "$ref": "#/definitions/ExtractedField" },
        "total": { "$ref": "#/definitions/ExtractedField" },
        "line_items": { "type": "array" }
      }
    },
    "ground_truth": {
      "type": "object",
      "required": ["supplier_gstin", "invoice_no", "invoice_date", "taxable_value", "total", "expected_status"],
      "properties": {
        "supplier_gstin": { "type": ["string", "null"] },
        "buyer_gstin": { "type": ["string", "null"] },
        "invoice_no": { "type": ["string", "null"] },
        "invoice_date": { "type": ["string", "null"], "pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
        "place_of_supply": { "type": ["string", "null"], "pattern": "^[0-9]{2}$" },
        "taxable_value": { "type": ["number", "null"] },
        "cgst": { "type": ["number", "null"] },
        "sgst": { "type": ["number", "null"] },
        "igst": { "type": ["number", "null"] },
        "cess": { "type": ["number", "null"] },
        "total": { "type": ["number", "null"] },
        "expected_flags": {
          "type": "array",
          "items": { "type": "string" },
          "description": "Statutory validation flags that MUST be triggered by this document"
        },
        "expected_status": {
          "type": "string",
          "enum": ["draft", "needs_review"],
          "description": "Expected routing state after deterministic validation"
        },
        "routing_reason": {
          "type": "string",
          "description": "Statutory justification for expected routing"
        }
      }
    }
  },
  "definitions": {
    "ExtractedField": {
      "type": "object",
      "properties": {
        "value": {},
        "confidence": { "type": "number", "minimum": 0, "maximum": 1 }
      }
    }
  }
}
```

### 8.2 Field Matching & Tolerance Rules

| Target Field | Matching Rule | Tolerance / Normalization |
|---|---|---|
| `supplier_gstin` | Exact Match | Uppercase, whitespace stripped, 15 characters |
| `invoice_no` | Normalized Match | Strips non-alphanumeric separators (`/`, `-`, space), ignores leading zeros |
| `invoice_date` | Exact Calendar Match | Normalized to standard ISO 8601 string (`YYYY-MM-DD`) |
| `taxable_value` | Numeric Tolerance | Match within $\pm ₹0.01$ |
| `total` | Numeric Tolerance | Match within $\pm ₹0.01$ |
| `expected_flags` | Subset Match | All expected statutory flags must be present in actual flags raised |
| `expected_status`| Exact Match | Must equal `'draft'` or `'needs_review'` |

---

## 9. Telemetry & Database Schema: `public.benchmark_runs`

All evaluation executions import their telemetry into the Postgres database to power the Cockpit Benchmark page, empirical capacity banners, and audit reports.

### 9.1 Database Schema Definition (Migration 220)

As codified in `supabase/migrations/20261101000220_benchmark.sql`, benchmark telemetry is stored in the multi-tenant `public.benchmark_runs` table:

```sql
-- Enums for benchmark subsystem and dataset provenance
create type public.benchmark_kind as enum ('extraction', 'recon', 'rules');
create type public.benchmark_dataset_kind as enum ('synthetic', 'real_masked');

create table if not exists public.benchmark_runs (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  kind public.benchmark_kind not null,
  label text not null,
  dataset_kind public.benchmark_dataset_kind not null,
  dataset_description text,
  metrics jsonb not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz
);

-- Row-Level Security: strictly scoped by firm membership
alter table public.benchmark_runs enable row level security;
```

### 9.2 Structure of the `metrics` JSONB Payload

The `metrics` column captures deterministic measurement telemetry for each evaluated subsystem:

```typescript
export interface BenchmarkMetricsPayload {
  // Common run metadata
  provider: 'mock' | 'gemini' | 'anthropic' | 'deterministic';
  model_name?: string;
  total_bills: number;
  processing_time_ms: number;
  
  // Quality & Accuracy Telemetry
  normalized_match_rate: number; // 0.00 to 100.00%
  routing_accuracy: number;      // 0.00 to 100.00%
  review_routing_rate: number;   // 0.00 to 100.00%
  silent_error_rate: number;     // 0.00% TARGET (Release Gate)
  
  // Economics & Throughput
  total_cost_inr?: number;
  avg_cost_per_bill_inr?: number;
  bills_per_minute?: number;

  // Breakdown & Audit Integrity
  summary_counts: {
    passed: number;
    failed: number;
    needs_review: number;
    silent_errors: number;
  };
  payload_hash: string; // SHA-256 cryptographic digest of canonical execution summary
}
```

### 9.3 Cryptographic Integrity & Tamper Prevention

To ensure benchmark results are immutable and audit-verifiable:
1. Every evaluation execution serializes its metric summary into canonical, deterministically sorted JSON.
2. A **SHA-256 cryptographic digest** is computed:
   $$\text{payload\_hash} = \text{sha256}(\text{canonicalJson}(\text{metrics}))$$
3. The hash is persisted within the `metrics` JSON payload. Any subsequent modification of metrics invalidates the cryptographic signature.

---

## 10. Summary Checklist for CI/CD & Production Certification

Before any production release of GST Saathi, the following certification pipeline must be executed:

- [ ] **Step 1**: Execute statutory rules suite (`node scripts/run-rule-tests.mjs`). Confirm 100% pass across all 19 statutory rules.
- [ ] **Step 2**: Execute synthetic extraction evaluation (`node scripts/eval-extraction.mjs --provider mock`). Confirm:
  - Silent-Error Rate $= 0.00\%$.
  - Routing Accuracy $\ge 98.0\%$.
  - Field Match Rate $\ge 96.0\%$.
- [ ] **Step 3**: Execute reconciliation benchmark (`node scripts/eval-recon.mjs`). Confirm multi-pass fuzzy matching resolves normalizable invoice numbers without false rejections.
- [ ] **Step 4**: Import synthetic evaluation run into database (`node scripts/import-eval-results.mjs --kind synthetic`). Confirm telemetry renders with `[SYNTHETIC DATASET]` badge.
- [ ] **Step 5**: Execute private masked evaluation on empanelled cohort (`eval/private/`). Confirm:
  - Zero unmasked files in git staging (`git status --porcelain`).
  - Silent-Error Rate $= 0.00\%$ on real bills.
- [ ] **Step 6**: Verify UI presentation in Cockpit Benchmark view. Verify zero conflation between synthetic and real masked numbers.
