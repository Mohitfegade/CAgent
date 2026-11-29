# GST Saathi — Field Research Guide & Practitioner Validation Protocol

This document provides a comprehensive, practical, and rigorous field methodology for validating GST Saathi product assumptions, data extraction pipelines, reconciliation heuristics, and workflow ergonomics with real-world tax practitioners and small business merchants in Indian commercial centers (such as Pune, Surat, Rajkot, Indore, Kanpur, Kolhapur, and Peenya).

---

## 1. Field Research Objectives & Ethical Protocol

### 1.1 Core Research Objectives
1. **Reconciliation & IMS Workflow Reality**: Validate how tax practitioners actually interact with the GST Portal's Invoice Management System (IMS), specifically testing practitioner adaptation to the statutory rule: *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."*
2. **Rule 37 Tracking & Operational Friction**: Measure how practitioners currently identify and track unpaid supplier invoices beyond 180 days under the Second Proviso to Section 16(2) and Rule 37, and how they calculate interest under Section 50.
3. **Physical Document Intake Logistics**: Document the physical condition, storage habits, and transit mechanisms of raw purchase bills (paper receipts, WhatsApp photos, carbon copies) moving between small retail merchants and accounting firms.
4. **Computer Vision Extraction Failure Modes**: Collect and catalog high-entropy physical tax invoice artifacts (thermal paper, dot-matrix printouts, handwritten bills, stamps over totals) to train and evaluate document extraction models under real-world degradation.
5. **Vernacular Communication Efficacy**: Validate the reception, tone, and resolution velocity of automated supplier dispute notifications generated in Marathi, Hindi, and Indian English.

### 1.2 Researcher Conduct & Field Etiquette
- **Do Not Disrupt Critical Tax Windows**: Never conduct interviews between the 9th and 14th (GSTR-1 and IMS deemed acceptance cycle) or between the 18th and 24th (GSTR-3B filing crunch). Schedule all field visits between the 1st and 8th or the 25th and 28th of the month.
- **Respect Client Confidentiality**: Practitioners and shopkeepers are legally and commercially sensitive regarding turnover, customer names, and trade margins. Never ask to keep unredacted originals or unanonymized records.
- **Conduct in Local Language**: Field researchers must be fluent in the local vernacular (e.g., Marathi in Pune/Kolhapur, Hindi/Gujarati in Surat, Hindi in Indore/Kanpur). Presenting questions in sterile, formal English creates conversational barriers and yields guarded answers.
- **Measure, Do Not Assume**: Capture actual measured times, counts, and rupee figures where available, but never extrapolate without noting variance. Use explicit `[MEASURE]` tags in all observational notes.

---

## 2. Practitioner Research: Chartered Accountants & Tax Professionals

### 2.1 Practitioner Persona Profiles

```
+----------------------------------------------------------------------------------------------------+
| PERSONA 1: Solo Tax Practitioner (Tier-2/3 Retail & Kirana Focus)                                  |
+----------------------------------------------------------------------------------------------------+
| Name: CA Rajesh Patil (Fictional Composite)                                                         |
| Location: Kolhapur / Sangli, Maharashtra                                                           |
| Firm Structure: Solo practitioner, 2 junior articled assistants, 1 part-time Tally data-entry clerk  |
| Client Portfolio: ~50-60 small clients (Kirana stores, rural hardware dealers, fertilizer shops)  |
| Tech Stack: Tally Prime 3.0 / 4.0, Microsoft Excel 2016, WhatsApp Web, manual GST Portal login      |
| Billing Model: Flat monthly retainer of ₹[MEASURE: monthly CA retainer per retail client]           |
| Primary Pain: Clients dumping physical plastic bags of crumpled bills on the 8th of the month;     |
|               reconciling 2B manually against handwritten physical vouchers under tight deadlines. |
+----------------------------------------------------------------------------------------------------+

+----------------------------------------------------------------------------------------------------+
| PERSONA 2: Semi-Urban Firm Partner (Wholesale & Distribution Focus)                                |
+----------------------------------------------------------------------------------------------------+
| Name: CA Suresh Shah (Fictional Composite)                                                          |
| Location: Surat / Vapi Industrial Belt, Gujarat                                                    |
| Firm Structure: 2 Partners, 6 full-time semi-qualified accountants, 4 articled assistants          |
| Client Portfolio: ~180-220 wholesale textile traders, yarn brokers, chemicals distributors        |
| Tech Stack: Busy Accounting Software, Tally Prime, Winman GST / Computax, Excel VBA macros          |
| Billing Model: Tiered quarterly/monthly fees based on invoice volume: ₹[MEASURE: wholesale fee]    |
| Primary Pain: High-volume credit note amendments, supplier tax payment defaults under Rule 37A,   |
|               and the 14th IMS cutoff forcing manual "Recompute GSTR-2B" runs repeatedly.          |
+----------------------------------------------------------------------------------------------------+

+----------------------------------------------------------------------------------------------------+
| PERSONA 3: Manufacturing Cluster Tax Practitioner (Job-Work & MSME Focus)                          |
+----------------------------------------------------------------------------------------------------+
| Name: CA Milind Kulkarni (Fictional Composite)                                                      |
| Location: Bhosari / Pimpri-Chinchwad (PCMC), Pune, Maharashtra                                     |
| Firm Structure: 1 Partner, 4 senior tax associates, 2 audit trainees                               |
| Client Portfolio: 65 precision engineering job-workers, auto ancillaries, stamping units           |
| Tech Stack: SAP Business One (client side), Tally Prime, ClearTax GST, custom Python reconciliation|
| Billing Model: ₹[MEASURE: manufacturing monthly compliance fee] per manufacturing unit              |
| Primary Pain: Three-way matching failures: physical delivery challans vs. vendor tax invoices     |
|               vs. Section 16(2) actual receipt of goods, exacerbated by 180-day credit terms.       |
+----------------------------------------------------------------------------------------------------+

+----------------------------------------------------------------------------------------------------+
| PERSONA 4: E-Commerce & Multi-State Retail Tax Consultant                                          |
+----------------------------------------------------------------------------------------------------+
| Name: CA Ananya Sharma (Fictional Composite)                                                       |
| Location: Andheri East, Mumbai, Maharashtra                                                        |
| Firm Structure: Boutique digital tax consultancy, 5 cloud-enabled accountants, remote team         |
| Client Portfolio: 35 modern D2C consumer brands, marketplace sellers (Amazon/Flipkart), multi-hub  |
| Tech Stack: Zoho Books, Tally Prime Cloud, Google Sheets, automated Python scrapers                |
| Billing Model: Value-based pricing: ₹[MEASURE: e-commerce monthly compliance retainer]             |
| Primary Pain: Massive volume of low-value outward transactions, marketplace Section 52 TCS credit  |
|               matching, and continuous return-order credit note reconciliations in GSTR-2B.        |
+----------------------------------------------------------------------------------------------------+

+----------------------------------------------------------------------------------------------------+
| PERSONA 5: Senior Tax Advocate & Dispute Litigation Specialist                                     |
+----------------------------------------------------------------------------------------------------+
| Name: Advocate Vikram Deshmukh (Fictional Composite)                                               |
| Location: Civil Lines, Nagpur / High Court Bench, Maharashtra                                      |
| Firm Structure: Specialized litigation chamber, 3 junior advocates, 1 legal clerk                  |
| Client Portfolio: Handles GST departmental audits, Section 61 scrutiny, and DRC-01/01A appeals     |
| Tech Stack: Legal databases (SCC Online, Taxmann), PDF annotation suites, scanned notice archives  |
| Billing Model: Per-case appearance and brief drafting fees: ₹[MEASURE: notice response fee]       |
| Primary Pain: Department notices demanding interest under Section 50 on retrospective ITC         |
|               reversals, lack of immutable audit logs proving what was in 2B at filing time.       |
+----------------------------------------------------------------------------------------------------+
```

---

### 2.2 In-Depth Practitioner Interview Questions

#### Module A: Monthly Compliance Crunch & Filing Cycle Reality
1. **Cycle Breakdown**: Walk us through your firm's typical operational calendar from the 1st to the 24th of any calendar month. How many hours per day do staff work between the 9th and the 14th, and between the 18th and the 20th?
2. **Client Document Chasing**: On what date of the month do you typically receive the final batch of inward purchase documents from your slowest 25% of retail clients? How many reminders does your office dispatch per client?
3. **Overtime & Burnout**: How many total hours of overtime does your team clock during the filing window? What is the estimated labor cost of monthly overtime: ₹`[MEASURE: practitioner overtime cost per cycle]`?
4. **Triage Strategy**: When deadlines loom on the 20th at 8:00 PM and 15 clients have unverified purchase bills, what triage decisions do you make? Do you claim provisional ITC, defer credit to next month, or file nil returns and amend later?

#### Module B: Invoice Management System (IMS) Operations & 14th Deemed Acceptance
1. **Statutory Awareness**: How do your staff operationalize the statutory rule: *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th"*?
2. **Cutoff Bottleneck**: If a supplier files their GSTR-1 on the 13th at 11:30 PM, how does your firm review and take action (Accept / Reject / Pending) before the 14th generation cutoff?
3. **The Pending Dilemma**: Under what exact statutory criteria do you mark an inward invoice as **Pending** rather than **Reject**? How do you prevent pending invoices from exceeding the single-tax-period cap for credit notes and amendments?
4. **Recompute GSTR-2B Utilization**: How often do you trigger the manual "Recompute GSTR-2B" button on the GST portal between the 14th and the 20th? How long does the portal take to update the draft summary: `[MEASURE: portal recompute latency in minutes]`?
5. **Client Communication Gap**: Do your clients understand what IMS means, or does your firm bear 100% of the decision-making liability for accepting or rejecting their supplier invoices?

#### Module C: Rule 37 Tracking (180-Day Payment Delays) & Statutory Interest
1. **Current Tracking Method**: How does your firm currently identify inward purchase invoices that have crossed 180 days without full payment to the supplier under the Second Proviso to Section 16(2) and Rule 37?
2. **Ledger Disconnect**: In Tally or Busy, does your client maintain clean, reconciled Sundry Creditor balances, or are payments lumped as on-account transfers without invoice-level bill-knocking?
3. **GSTR-3B Table 4(B)(2) Reporting**: How often do you actively report reversals in Table 4(B)(2) (Others)? When credit is subsequently paid, how do you track re-availment in Table 4(A)(5) and Table 4(D)(1) without tripping Section 16(4) time-bar flags?
4. **Statutory Interest Calculation**: When reversing ITC under Rule 37, how do you calculate interest under Section 50? Do you verify whether the client maintained an adequate unutilized cash/credit ledger balance pursuant to Circular 192/04/2023?
5. **Section 43B(h) Synergy**: How do you coordinate the 180-day GST Rule 37 timeline with the 15-day / 45-day MSME payment disallowance rule under Section 43B(h) of the Income Tax Act?

#### Module D: Supplier Reconciliation & Dispute Communications
1. **Multi-Pass Matching Expectations**: When matching purchase books against GSTR-2B, what percentage of invoices fail the initial exact match?
   - What percentage require fuzzy invoice number normalization (e.g., stripping `INV/`, leading zeroes, or financial year suffixes)?
   - What percentage represent period shifts (invoice issued in August, reported in October GSTR-2B)?
   - What percentage have value mismatches due to round-off or freight/TCS line items?
2. **Quantifying ITC at Risk**: How do you currently present the exact rupee value of ITC at risk (`₹XX,XXX.XX`) to clients when their suppliers default?
3. **Communication Friction**: When an invoice is missing in GSTR-2B, what is the exact communication workflow? Does your staff call the client, or call the supplier directly?
4. **Vernacular Notification Response**: In your experience, do local suppliers respond faster to formal English dispute letters, or to short, structured WhatsApp/SMS reminders in Marathi or Hindi quoting the specific invoice number, date, and tax amount?

#### Module E: Accounting Software Workflows & Export Expectations
1. **Software Portability**: What exact software versions do you use to import and export GST data (e.g., Tally Prime Release 4.1, Busy 21, Computax, ClearTax offline tool)?
2. **Export Preference**: When GST Saathi generates return data, do you require direct Tally XML import vouchers, or do you prefer portal-ready offline JSON payloads and formatted Excel verification sheets?
3. **Error Handling**: What is your reaction when an offline JSON tool throws schema validation errors on the government portal? What level of validation logging do you expect before downloading an export file?
4. **Immutable Audit Need**: Have you ever faced a dispute with a client claiming: *"You accepted the wrong invoice on IMS and lost my money"*? Would a cryptographically verified, SHA-256 hashed audit log of every human approval protect your firm from professional liability?

#### Module F: Practice Economics & Billing Rates
1. **Billing Structure**: What is your fee schedule for GST compliance across different client tiers?
   - Retail / Kirana (Turnover < ₹1.5 Cr): ₹`[MEASURE: retail monthly fee]` per month.
   - Wholesale / Trader (Turnover ₹1.5 Cr – ₹5 Cr): ₹`[MEASURE: wholesale monthly fee]` per month.
   - Manufacturing / Engineering (Turnover > ₹5 Cr): ₹`[MEASURE: manufacturing monthly fee]` per month.
2. **Margin Compression**: What percentage of your gross firm revenue is consumed by manual data-entry staff salaries and overtime during filing crunches: `[MEASURE: percent staff cost]`%?
3. **Willingness to Pay**: If a specialized platform reduced monthly reconciliation and IMS triage time from `[MEASURE: baseline hours]` to `[MEASURE: target minutes]` per client, what monthly fee per client would represent positive ROI for your practice: ₹`[MEASURE: acceptable software fee]`?

---

## 3. Merchant Research: Small Shop Owners & Retailers

### 3.1 Merchant Persona Profiles

```
+----------------------------------------------------------------------------------------------------+
| PERSONA 1: Kirana & Provision Store Owner                                                          |
+----------------------------------------------------------------------------------------------------+
| Name: Rameshwar Kaka (Fictional Composite)                                                         |
| Location: Kasba Peth, Pune, Maharashtra                                                            |
| Business Entity: Sole Proprietorship, Regular Scheme, Turnover ~₹[MEASURE: Kirana annual turnover] |
| Operating Style: Single counter cash/UPI, 150 inward purchase bills/month from 18 FMCG distributors|
| Tech Literacy: Uses smartphone for WhatsApp, UPI (PhonePe/Paytm), never touches a desktop computer|
| Document Storage: Metal drawer under the counter; paper bills stuffed into a plastic oil-bag        |
| Language: Marathi (fluent), Hindi (spoken), English (limited to numbers and brand names)           |
+----------------------------------------------------------------------------------------------------+

+----------------------------------------------------------------------------------------------------+
| PERSONA 2: Hardware & Building Supplies Merchant                                                   |
+----------------------------------------------------------------------------------------------------+
| Name: Jagdishbhai Patel (Fictional Composite)                                                      |
| Location: Ring Road Industrial Area, Surat, Gujarat                                                |
| Business Entity: Partnership, Regular Scheme, Turnover ~₹[MEASURE: Hardware turnover]              |
| Operating Style: B2B credit sales to contractors, 300 inward purchase bills/month (cement, pipes)  |
| Tech Literacy: Has a billing PC running older local software; relies on WhatsApp for order bills   |
| Document Storage: Accordion plastic folder with 12 monthly slots; physical bills often dust-covered|
| Language: Gujarati (native), Hindi (business fluent), English (basic commercial terms)             |
+----------------------------------------------------------------------------------------------------+

+----------------------------------------------------------------------------------------------------+
| PERSONA 3: Stationery, Paper & School Supplies Dealer                                              |
+----------------------------------------------------------------------------------------------------+
| Name: Manoj Gupta (Fictional Composite)                                                            |
| Location: University Road, Kanpur, Uttar Pradesh                                                   |
| Business Entity: Sole Proprietorship, Regular Scheme, Turnover ~₹[MEASURE: Stationery turnover]    |
| Operating Style: Mixed supplies: exempt printed books (HSN 4901 0%) and taxable paper (HSN 4820)   |
| Tech Literacy: Uses basic smartphone; writes manual physical kachha/pakka estimation slips         |
| Document Storage: Cardboard shoebox on top of bookshelf; invoices mixed with freight receipts      |
| Language: Hindi (fluent), English (functional reading of school book invoices)                     |
+----------------------------------------------------------------------------------------------------+

+----------------------------------------------------------------------------------------------------+
| PERSONA 4: Garment & Textile Retail Merchant                                                       |
+----------------------------------------------------------------------------------------------------+
| Name: Balasaheb Shinde (Fictional Composite)                                                       |
| Location: Raviwar Peth, Pune, Maharashtra                                                          |
| Business Entity: Sole Proprietorship, Regular Scheme, Turnover ~₹[MEASURE: Garment turnover]       |
| Operating Style: Seasonal wholesale purchases from Surat and Mumbai; high return rates             |
| Tech Literacy: Active smartphone user; receives 80% of distributor bills as WhatsApp photos/PDFs   |
| Document Storage: Bills stay on phone memory; forwarded in bulk to CA's office on the 10th        |
| Language: Marathi (primary), Hindi (conversational)                                                |
+----------------------------------------------------------------------------------------------------+

+----------------------------------------------------------------------------------------------------+
| PERSONA 5: Auto Spare Parts & Service Workshop                                                     |
+----------------------------------------------------------------------------------------------------+
| Name: Harish Verma (Fictional Composite)                                                           |
| Location: Transport Nagar, Indore, Madhya Pradesh                                                  |
| Business Entity: Sole Proprietorship, Regular Scheme, Turnover ~₹[MEASURE: Auto workshop turnover] |
| Operating Style: High-velocity purchase of mechanical spares (28% GST items), frequent cash pickups|
| Tech Literacy: Smartphone user; garage environment makes phone screen greasy/smudged               |
| Document Storage: Wooden pigeonhole behind counter; bills frequently creased, folded, oil-stained  |
| Language: Hindi (fluent), Malwi (local dialect)                                                    |
+----------------------------------------------------------------------------------------------------+
```

---

### 3.2 In-Depth Merchant Interview Questions

#### Module A: Physical Document Collection & Daily Storage
1. **Daily Counter Habits**: When a distributor's delivery van drops boxes at your shop and hands you a printed paper bill, what exact physical action do you take with that piece of paper? Where does it rest during the day?
2. **Storage Receptacle**: Do you use a specific folder, accordion file, drawer, spike file, or plastic bag to hold purchase invoices? How often do bills get misplaced or mixed with personal household receipts?
3. **Digital vs. Physical Ratio**: What percentage of your suppliers hand you physical paper bills versus sending PDFs or photos on WhatsApp: `[MEASURE: physical vs digital bill percentage]`%?
4. **Distressed Condition**: How often do bills get stained with tea, cooking oil, grease, or torn along the bottom fold where total amounts and GST breakdowns are printed?

#### Module B: The End-of-Month Scramble & Time Drain
1. **The Handover Ritual**: How many hours do you spend searching for, organizing, and tallying your purchase and sales bills at the beginning of each month: `[MEASURE: merchant monthly prep hours]` hours?
2. **Physical Visit vs. Courier**: Do you physically travel on a scooter to your CA's office to hand over the papers, send an assistant, or courier them? How much business time does this travel consume?
3. **Chasing Missing Bills**: How often does your CA call you between the 10th and 18th saying: *"Uncle, you paid ₹50,000 to ABC Distributors via UPI, but where is their tax invoice?"* How long does it take you to retrieve duplicate copies from suppliers?

#### Module C: Lost Input Tax Credit (ITC) & Supplier Defaults
1. **Experience with Missing ITC**: Has your accountant ever told you that you could not claim GST credit because your distributor failed to upload the bill or pay their taxes? How much money did you lose in the last year: ₹`[MEASURE: merchant lost ITC in past 12 months]`?
2. **Supplier Confrontation**: When you find out a supplier didn't upload your bill, what happens when you call them? What excuses do they offer (e.g., *"Next quarter mein daal denge"*, *"Accountant chutti pe tha"*)?
3. **Payment Leverage**: Do you withhold GST payments until you see the bill reflected in your portal records, or do suppliers demand immediate full payment before unloading goods?

#### Module D: Logistics, Bilty & E-Way Bill Delays
1. **Goods vs. Bill Mismatch**: How often do consignments arrive at your shop with a lorry receipt (bilty) or delivery challan, while the statutory tax invoice arrives weeks later by post or WhatsApp?
2. **E-Way Bill Reality**: Have your shipments ever been stopped or delayed by GST mobile enforcement squads due to missing or expired E-Way bills? What fine was paid: ₹`[MEASURE: penalty paid on transport]`?
3. **Inter-State Confusion**: For goods arriving from other states (e.g., Surat to Pune or Kanpur), do you understand the difference between IGST and CGST+SGST, or do you rely entirely on your CA to catch errors?

#### Module E: Vernacular Communication & Mobile Counter Ergonomics
1. **Language Comfort**: Can you comfortably read English tax notifications, or do you prefer clear, short WhatsApp summaries in Marathi or Hindi?
2. **Counter Usability**: If you had a simple mobile web button to snap a photo of a bill right at your counter in 5 seconds and send it directly to your CA's dashboard, would you use it daily?
3. **Device Constraints**: What model of smartphone do you use? Is your shop's mobile data connection (4G/5G) fast and stable, or do you frequently experience connectivity drops inside the shop?

#### Module F: Departmental Notices & Tax Anxiety
1. **Notice Anxiety**: Have you ever received a formal GST notice (DRC-01A, ASMT-10, or SMS intimation) from the tax department? What emotional reaction did it trigger?
2. **Fear of Penalties**: Do you worry about tax authorities inspecting your physical shop stock or freezing your current bank account?
3. **Statutory Interest Shock**: Did your CA explain that if tax is paid late or credit is claimed improperly, interest under Section 50 accumulates until resolved?

---

## 4. Informed Consent Protocol & Wording

Field researchers must obtain explicit consent before initiating interviews, inspecting client books, or capturing photographic test artifacts.

### 4.1 Verbal Briefing Script (To be read aloud in local language)

> *"Namaskar / Pranam. My name is [Researcher Name], and I am part of the research team evaluating workflow challenges in GST compliance for small businesses and tax professionals.*
>
> *We are conducting a voluntary research study to understand how invoices are collected, how tax credits are reconciled, and how software can simplify communication between shop owners and their Chartered Accountants.*
>
> *Here is our strict commitment to you:*
> 1. *Your participation is completely voluntary. You may pause, skip any question, or stop the interview at any time without any negative consequences.*
> 2. *We will never collect, record, or disclose your permanent account numbers (PAN), Aadhaar numbers, private bank account details, personal phone numbers, or proprietary profit margins.*
> 3. *Any invoice photograph or document sample we inspect will have all identifying personal data blacked out or masked immediately. Real GSTIN numbers will be converted to synthetic test codes.*
> 4. *All information gathered will be used solely for engineering research, interface usability improvements, and machine-learning model evaluation. We are not associated with any tax authority, government enforcement agency, or credit bureau.*
>
> *Do you have any questions for us? Do you agree to participate in this interview?"*

---

### 4.2 Written Informed Consent Form Template

```text
================================================================================
                    GST SAATHI — FIELD RESEARCH CONSENT FORM
================================================================================

Participant ID: [REP-________]                 Date: [DD / MM / YYYY]
Location / City: ________________________      Interview Type: [ ] CA / Tax Pro
                                                               [ ] Shop Owner

1. PURPOSE OF THE STUDY
   The participant understands that the purpose of this field research is to
   study business workflows, manual reconciliation bottlenecks, and document
   extraction challenges in goods and services tax (GST) administration.

2. VOLUNTARY PARTICIPATION & RIGHT TO WITHDRAW
   Participation is entirely voluntary. The participant may refuse to answer any
   specific question, decline to provide document samples, or terminate the
   session at any point without penalty or prejudice.

3. CONFIDENTIALITY & COMPLETE ANONYMIZATION
   - All commercial and personal data collected will be strictly anonymized.
   - No personally identifiable information (Aadhaar, PAN, personal mobile
     numbers, residential addresses, or bank account numbers) will be stored.
   - Any physical or digital bill photographed will be subjected to the mandatory
     Masking & Redaction Protocol before being transferred to engineering teams.
   - Trade entity names will be replaced with synthetic aliases (e.g.,
     "Shree Ganesh Traders (Demo)"). Real 15-digit GSTINs will be transformed
     into synthetic test identifiers preserving only state codes and valid checksums.

4. RECORDING & ARTIFACT USAGE
   The participant authorizes the research team to:
   [ ] Take handwritten or typed observational notes.
   [ ] Record audio of the conversation for transcription (to be deleted after research).
   [ ] Photograph redacted sample invoices and physical document storage arrangements.

5. INTELLECTUAL PROPERTY & REMUNERATION
   The participant acknowledges that insights provided during this research may
   inform software product development. The participant waives any proprietary
   claim to software features developed from these aggregate findings.

--------------------------------------------------------------------------------
PARTICIPANT ACKNOWLEDGMENT:
I have read (or have had read to me) this consent form, understand its contents,
and freely consent to participate in this research study under the terms stated.

Participant Name: ______________________________________________________________
Business Category: _____________________________________________________________
Signature / Mark: _____________________________   Date: ________________________

RESEARCHER ATTESTATION:
I certify that I have explained the voluntary nature, confidentiality provisions,
and redaction protocol to the participant in their preferred language.

Researcher Name: _______________________________________________________________
Researcher Signature: __________________________   Date: ________________________
================================================================================
```

---

## 5. Mandatory Document Masking & Redaction Protocol

Before any invoice, voucher, screen, or ledger is photographed, scanned, or recorded, researchers must execute the following non-negotiable redaction protocol.

```mermaid
flowchart TD
    RawDoc["Raw Physical / Digital Bill"] --> Step1["Step 1: PII Identification"]
    Step1 --> CheckPAN{"Contains PAN / Aadhaar / Bank / Phone?"}
    CheckPAN -->|"Yes"| RedactPII["Physical Blackout Tape or Opaque Grease Marker"]
    CheckPAN -->|"No"| Step2["Step 2: Commercial Privacy Check"]
    RedactPII --> Step2
    Step2 --> CheckMargin{"Contains Trade Margins / Client Lists / Custom Discounts?"}
    CheckMargin -->|"Yes"| MaskCommercial["Mask Trade Margins & Net Unit Cost Rates"]
    CheckMargin -->|"No"| Step3["Step 3: GSTIN Anonymization"]
    MaskCommercial --> Step3
    Step3 --> TransformGSTIN["Convert Real GSTIN to Synthetic Format (Preserve State Code + Checksum)"]
    TransformGSTIN --> Step4["Step 4: Cryptographic SHA-256 Digesting & Local Staging"]
    Step4 --> StagedArtifact["Safe Anonymized Model Evaluation Artifact"]
```

### 5.1 Mandatory Redaction Checklist
Prior to triggering the camera shutter or saving any digital capture:

- [ ] **Aadhaar Numbers**: Fully obliterate any 12-digit UIDAI Aadhaar number or VID.
- [ ] **Permanent Account Numbers (PAN)**: Black out personal PAN numbers (characters 3-10 of composite IDs).
- [ ] **Private Contact Numbers**: Black out 10-digit personal mobile numbers of owners, partners, and individual truck drivers. Only public landlines or commercial trade support numbers may remain if non-sensitive.
- [ ] **Residential Addresses**: Black out personal home addresses of sole proprietors and partners. Retain only the registered commercial premise address.
- [ ] **Bank Account & Payment Credentials**:
  - Mask all bank account numbers (reveal at most last 4 digits if needed for voucher matching).
  - Mask bank branch IFSC codes, UPI VPA handles containing personal phone numbers (e.g., `98220XXXXX@ybl`), and QR codes pointing to personal accounts.
- [ ] **Proprietary Commercial Margins**:
  - If requested by the merchant, mask confidential distributor trade discounts (e.g., *"Special Cash Discount 4.5% - Confidential"*).
  - Mask distributor purchase cost if printed on dual-column retail slips.
- [ ] **Signature & Rubber Stamp Redaction Option**: If a signature contains the owner's full personal cursive name, place an opaque masking strip across the middle while preserving stamp border ink overlapping tax tables.

### 5.2 GSTIN Anonymization Convention
Real taxpayer GSTINs must never enter training corpora or test fixtures. Use the following deterministic synthetic transformation protocol:

1. **Preserve State Code**: Keep the first 2 numeric digits representing the statutory state code (e.g., `27` for Maharashtra, `24` for Gujarat, `09` for Uttar Pradesh, `23` for Madhya Pradesh).
2. **Inject Synthetic Entity Class**: Replace positions 3 to 10 with designated synthetic test patterns:
   - Corporate / LLP: `AAPFU0939F`
   - Sole Proprietor: `BAPFS1234K`
   - Partnership: `AAAFP5678M`
3. **Preserve Valid Checksum**: Recalculate position 15 using the standard GSTIN Luhn Modulo-36 checksum algorithm so extraction validators and schema checkers do not fail.
4. **Example Transformation**:
   - *Real Bill GSTIN*: `27AAECR1234M1ZD` (Real Maharashtra entity)
   - *Anonymized Artifact*: `27AAPFU0939F1ZV` (Synthetic test GSTIN carrying valid Mod-36 checksum)

---

## 6. Photographic Test Artifact Capture Specification

To benchmark and train document understanding models, optical character recognition (OCR) engines, and layout parsers, researchers must collect physical artifacts representing the full spectrum of Indian retail degradation.

### 6.1 Target Artifact Typologies

```
+----------------------------------------------------------------------------------------------------+
| ARTIFACT TYPE 1: Thermal POS Paper Receipts                                                        |
+----------------------------------------------------------------------------------------------------+
| Visual Profile: 2-inch to 3.5-inch narrow receipts, blue or black fading dye on thermal paper     |
| Typical Origin: Modern wholesale cash-and-carry, retail pharmacy, FMCG depot counters              |
| Common Degradations: Chemical fading from sunlight or heat; faint print-head vertical white lines; |
|                      wrinkled paper; truncated right margins where tax breakdowns wrap awkwardly.  |
| Key Extraction Target: Vendor GSTIN, Invoice No, Total Taxable Value, CGST/SGST breakdown.         |
+----------------------------------------------------------------------------------------------------+

+----------------------------------------------------------------------------------------------------+
| ARTIFACT TYPE 2: Handwritten Carbon-Copy Duplicate / Triplicate Invoices                           |
+----------------------------------------------------------------------------------------------------+
| Visual Profile: Pre-printed offset boundary lines filled with blue/purple carbon transfer or pen  |
| Typical Origin: Mandi wholesale merchants, local timber and building supply yards, small kirana    |
| Common Degradations: Illegible cursive handwriting; faint carbon transfer on 3rd sheet; local      |
|                      vernacular item names (e.g., "Tuar Dal Super", "Chana Besan"); skewed lines.  |
| Key Extraction Target: Grand total written in words vs. numerals; date format variations.          |
+----------------------------------------------------------------------------------------------------+

+----------------------------------------------------------------------------------------------------+
| ARTIFACT TYPE 3: Dot-Matrix Printed Continuous Tractor-Feed Invoices                               |
+----------------------------------------------------------------------------------------------------+
| Visual Profile: Fanfold perforated computer stationery, 9-pin or 24-pin impact printer dots        |
| Typical Origin: Traditional electrical distributors, pharmaceutical stockists, auto spare parts   |
| Common Degradations: Worn-out printer ribbons causing low-contrast faint gray characters; decimal  |
|                      points printed faintly or missing; character overlap on tractor feed jitter.  |
| Key Extraction Target: HSN code tables, multi-rate tax summaries (0%, 5%, 12%, 18%, 28%).          |
+----------------------------------------------------------------------------------------------------+

+----------------------------------------------------------------------------------------------------+
| ARTIFACT TYPE 4: Overlapping Physical Rubber Stamps & Ink Signatures                               |
+----------------------------------------------------------------------------------------------------+
| Visual Profile: Red, purple, or green oily stamp ink stamped directly over numeric summary fields |
| Typical Origin: "PAID & RECEIVED", "GOODS DISPATCHED BY TRUCK", "E-WAY BILL VERIFIED" stamps       |
| Common Degradations: Stamp ink obscuring taxable amounts, CGST/SGST values, or invoice numbers;    |
|                      heavy ink bleeding through thin 50 GSM duplicate paper.                       |
| Key Extraction Target: Robust OCR bounding box segmentation separating text from stamp glyphs.     |
+----------------------------------------------------------------------------------------------------+

+----------------------------------------------------------------------------------------------------+
| ARTIFACT TYPE 5: Distressed, Folded, Creased, & Oil-Stained Invoices                               |
+----------------------------------------------------------------------------------------------------+
| Visual Profile: Creased along horizontal quad-folds; vegetable oil, tea, or grease blotches        |
| Typical Origin: Kirana store counter bills, garage auto repair bills, restaurant provisions        |
| Common Degradations: Deep creases cutting through invoice numbers; translucent oily spots causing  |
|                      glare; stapler pin punctures; tears on perforation lines.                      |
| Key Extraction Target: Reconstruction of partially obscured numbers across fold fractures.         |
+----------------------------------------------------------------------------------------------------+

+----------------------------------------------------------------------------------------------------+
| ARTIFACT TYPE 6: Mobile WhatsApp Photo Grabs & Screen Captures                                     |
+----------------------------------------------------------------------------------------------------+
| Visual Profile: JPEG images captured by shopkeeper on low-cost smartphone, sent via messaging      |
| Typical Origin: Remote distributor sharing invoice photo directly from driver's phone             |
| Common Degradations: Perspective skew (trapezoid distortion); harsh ambient shadow from fingers/   |
|                      smartphone; ceiling tube-light reflection; heavy JPEG compression artifacts.   |
| Key Extraction Target: Geometric de-warping, perspective correction, and contrast recovery.       |
+----------------------------------------------------------------------------------------------------+
```

---

### 6.2 Capture Protocol & Equipment Standards

```
                     +---------------------------------------+
                     | 0-Degree Planar Overhead Alignment    |
                     | Lens parallel to document surface     |
                     +---------------------------------------+
                                        |
                                        v
                 [ Camera Lens ] (Minimum 12 MP / 300 DPI equiv.)
                        |
            ~45-degree  |  ~45-degree
           Diffused     |  Diffused
           Light In     |  Light In
                 \      |      /
                  \     |     /
                   \    |    /
+-------------------------------------------------------------------------+
| [Reference Scale: 50mm Ruler]                                           |
|                                                                         |
|   +-----------------------------------------------------------------+   |
|   |                  TAX INVOICE (Anonymized)                       |   |
|   |  Supplier: FAKE - Saraswati Traders     GSTIN: 27AAPFU0939F1ZV  |   |
|   |  Invoice: ST/24-25/0892                 Date: 12-Oct-2024       |   |
|   |                                                                 |   |
|   |  Total Taxable: ₹42,500.00   IGST: ₹0.00   CGST: ₹3,825.00      |   |
|   |                                            SGST: ₹3,825.00      |   |
|   +-----------------------------------------------------------------+   |
|                                                                         |
| Non-Reflective Matte Dark Backing Board (Zero document edge clipping)   |
+-------------------------------------------------------------------------+
```

1. **Camera Specifications & Resolution**:
   - Minimum capture sensor: 12.0 Megapixels.
   - Sensor resolution must yield at least **300 DPI equivalent** on the physical document surface.
   - Native uncompressed format (RAW / DNG or maximum quality JPEG with zero aggressive AI beautification filters).
2. **Framing & Margins**:
   - Maintain a minimum **10% frame margin** around all four edges of the document.
   - Never crop any border or corner of the physical paper; document corners are critical for perspective transformation algorithms.
3. **Lighting & Angle**:
   - Camera axis must be strictly **perpendicular (90 degrees / 0-degree tilt)** to the document plane. Use a bubble level or overhead copy stand.
   - Use balanced, diffused lighting from two opposing 45-degree angles to eliminate specular reflection and glare on glossy paper or plastic tape.
   - Never fire direct on-camera flash against thermal or coated paper.
4. **Reference Measurement Scale**:
   - Place a standardized physical measurement scale (e.g., an engineer's 50 mm / 2-inch stainless steel ruler or a standardized 25 mm calibration target) on the backing board adjacent to the bill, without obscuring any invoice text.
   - This provides ground-truth metric calibration for model resolution and document dimensions.
5. **Backing Surface**:
   - Place documents flat against a non-reflective, neutral matte dark background (e.g., a dark gray or black cutting mat) to maximize contrast with white or off-white paper boundaries.
6. **Data Storage & Pipeline Ingestion**:
   - Immediately calculate and record the **SHA-256 cryptographic checksum** of every captured image file upon offload from the camera:
     `sha256(rawCaptureImage)`
   - Tag each image with structured EXIF metadata: `Artifact_Type`, `Lighting_Condition`, `Substrate_Paper`, and `Degradation_Flags`.
   - Store images strictly on encrypted, local research storage until sanitized and verified against the redaction checklist.

---

## 7. Field Research Execution Checklist

Before deploying researchers into wholesale markets or CA chambers, verify this operational checklist:

| Phase | Milestone / Action Item | Owner | Verification Criterion |
|---|---|---|---|
| **Pre-Field** | Researcher vernacular language briefing | Lead Researcher | Fluency in Marathi / Hindi / Gujarati verified |
| **Pre-Field** | Non-disruptive calendar window confirmed | Field Coordinator | Dates booked outside 9th–14th and 18th–24th crunches |
| **Pre-Field** | Blank consent forms and masking supplies packed | Operations | Black grease markers, opaque tape, calibration rulers in kit |
| **In-Field** | Verbal script delivered and consent form signed | Interviewer | Signed form archived with unique Participant ID |
| **In-Field** | PII and commercial confidentiality redactions executed | Interviewer | Zero PAN, Aadhaar, bank numbers, or margins exposed |
| **In-Field** | Standard photographic capture completed | Technical Lead | 300 DPI, 90° angle, 10% margins, reference scale included |
| **Post-Field** | SHA-256 fingerprint generated and verified | Data Engineer | Cryptographic hash recorded in research index ledger |
| **Post-Field** | Real GSTIN transformed to synthetic test fixture | Compliance | Synthetic GSTIN carries valid Mod-36 checksum |
| **Post-Field** | Audio recordings transcribed and raw audio deleted | Privacy Officer | Confidentiality protocol closed within 72 hours |

---

*End of Field Research Guide.*
