# Statutory GST Rules Verification Checklist for Chartered Accountants

> [!WARNING]
> **TODO(CA-VERIFY): TEST GSTR-2B & IMS PARSER AGAINST REAL PRODUCTION PORTAL EXPORT**
> The current GSTR-2B JSON and CSV parser (`src/lib/gstr2b/parse-json.ts`, `src/lib/gstr2b/parse-csv.ts`) has been validated against synthetic portal schemas and GSTN documentation only. Before commercial deployment, an empanelled Chartered Accountant or Tax Practitioner **MUST** download real monthly GSTR-2B `.json` and IMS `.csv` files from the live `services.gst.gov.in` portal and run parser verification against them to ensure 100% adherence to live portal dumps, field name nuances, and special characters.

> [!IMPORTANT]
> **MANDATORY LEGAL SIGN-OFF REQUIRED PRIOR TO ENGINE HARDCODING**
> This document details key statutory provisions of the Central Goods and Services Tax (CGST) Act, 2017, Integrated Goods and Services Tax (IGST) Act, 2017, Union Territory Goods and Services Tax (UTGST) Act, 2017, Section 43B(h) of the Income-tax Act, 1961, Section 15 of the MSMED Act, 2006, state-specific SGST notifications, and CBIC circulars.
> 
> Because software automation of tax calculation carries regulatory liability under Sections 73, 74, 122, and 132 of the CGST Act, every rule documented herein must be formally reviewed and confirmed by an empanelled Chartered Accountant (CA) or Tax Advocate before the matching algorithms, tax reversal engines, and export payloads are finalized in code.

---

## Document Overview & Primary Verification Matrix

| Rule | Value / Summary | Source / Section / Circular | Effective Date | Status | CA Initials |
|---|---|---|---|---|---|
| [RULE-01](#rule-01-gst-registration-thresholds--mandatory-triggers) | Exclusive goods: ₹40L (standard) / ₹20L / ₹10L (special category); Mixed/Services: ₹20L / ₹10L; Section 24 mandatory triggers (inter-state, RCM, e-commerce) irrespective of turnover | Section 22 & 24 CGST Act; Notification 10/2019-CT | 01-Apr-2019 | UNVERIFIED | [ ] |
| [RULE-02](#rule-02-late-fee-caps-under-section-47) | Tiered late fee caps: ₹500 (Nil liability), ₹2,000 (AATO $\le$ ₹1.5 Cr), ₹5,000 (AATO ₹1.5 Cr–₹5 Cr), ₹10,000 (AATO > ₹5 Cr); accrued at ₹50/day (taxable) or ₹20/day (Nil) | Section 47 CGST Act; Notification 19/2021-CT & 20/2021-CT | 01-Jun-2021 | UNVERIFIED | [ ] |
| [RULE-03](#rule-03-section-50-interest-rate-contradictions--calculation-basis) | Statutory conflict: 18% p.a. on net cash liability (Section 50(1)) vs 24% p.a. historically for wrong ITC (Section 50(3)); Finance Act 2022 retrospective amendment w.e.f. 01-Jul-2017 to 18% when ITC is both wrongfully availed AND utilized; portal notices vs statutory wording dispute | Section 50(1), 50(3) CGST Act; Notification 13/2017-CT; Finance Act 2021 & 2022; Circular 192/04/2023-GST | 01-Jul-2017 (Retrospective via FA 2022) | UNVERIFIED (CONTRADICTORY - REQUIRE LEGAL OPINION) | [ ] |
| [RULE-04](#rule-04-stationery-books--paper-products-tax-rates) | HSN 4901: Printed books (Nil / 0%); HSN 4820 20 00: Exercise books (12%); HSN 4820 10 00: Registers, notebooks, diaries (18%); HSN 9608: Pens (18%); HSN 9609: Pencils/crayons (12%) | HSN Chapters 48, 49, 96; Notification 01/2017-CT (Rate) & 47th GST Council Meeting | 18-Jul-2022 | UNVERIFIED | [ ] |
| [RULE-05](#rule-05-qrmp-scheme--composition-levy-due-dates) | QRMP: PMT-06 challan by 25th of M1 & M2; IFF (optional B2B) by 13th of M1 & M2; Quarterly GSTR-1 by 13th; Quarterly GSTR-3B staggered (Cat 1: 22nd, Cat 2: 24th); Composition: CMP-08 by 18th following quarter; GSTR-4 by 30th April | Section 10 & 39 CGST Act; Rule 61A CGST Rules; Circular 143/13/2020-GST | 01-Jan-2021 | UNVERIFIED | [ ] |
| [RULE-06](#rule-06-rule-37-180-day-itc-reversal) | Recipient must reverse proportionate ITC availed in GSTR-3B Table 4(B)(2) with interest under Section 50 if payment is not made to supplier within 180 days from invoice date; re-claimable upon subsequent payment without Section 16(4) time bar | 2nd Proviso to Section 16(2); Rule 37 CGST Rules; Notifications 19/2022-CT & 26/2022-CT | 01-Oct-2022 | UNVERIFIED | [ ] |
| [RULE-07](#rule-07-section-162aa-mandatory-gstr-2b-itc-matching) | ITC eligibility strictly conditional upon invoice/debit note details being furnished by supplier in GSTR-1/IFF and communicated to recipient in Form GSTR-2B; 0% provisional credit buffer (Rule 36(4) buffer abolished) | Section 16(2)(aa) CGST Act; Notification 39/2021-CT | 01-Jan-2022 | UNVERIFIED | [ ] |
| [RULE-08](#rule-08-e-way-bill-consignment-value-thresholds) | Inter-state mandatory threshold: ₹50,000 consignment value; Intra-state variations: Maharashtra ₹1,00,000 for taxable goods; Delhi ₹1,00,000; West Bengal/Bihar local rules; exempt items (HSN 4901 printed books exempt) | Section 68 CGST Act; Rule 138 CGST Rules; Maharashtra Notif. P.T.R. 0318/C.R. 29/Taxation-1 | 01-Apr-2018 (Inter-state) / 29-Jun-2018 (MH) | UNVERIFIED | [ ] |
| [RULE-09](#rule-09-rule-138e-e-way-bill-generation-blocking) | E-Way bill generation blocked on the EWB portal if registered person defaults in furnishing GSTR-3B or GSTR-1 for 2 consecutive monthly tax periods (or 2 consecutive quarters for QRMP/CMP-08) | Rule 138E CGST Rules; Notifications 74/2018-CT & 15/2021-CT | 21-Nov-2019 / 15-Aug-2021 | UNVERIFIED | [ ] |
| [RULE-10](#rule-10-ims-deemed-acceptance-on-the-14th--recompute-cycle) | Recipient IMS actions taken by 13th midnight reflect in auto-generated GSTR-2B on 14th; invoices with "No Action" default to deemed "Acceptance"; actions taken after 14th require manual "Recompute GSTR-2B" before filing GSTR-3B | GSTN IMS Advisory (Oct/Nov 2024); CGST Rule 60(7) | 14-Oct-2024 | UNVERIFIED | [ ] |
| [RULE-11](#rule-11-ims-one-period-pending-cap-for-credit-notes--amendments) | Pending status in IMS is capped at one tax period (or one quarter for QRMP) for credit notes, upward amendments, and downward amendments; cannot be deferred indefinitely; recipient must Accept or Reject | GSTN IMS Advisory & FAQs; CGST Rules 2017 | 14-Oct-2024 | UNVERIFIED | [ ] |
| [RULE-12](#rule-12-auto-population-of-gstr-3b-outward-liability--form-gstr-1a) | GSTR-3B Table 3.1 auto-populates from GSTR-1; corrections/amendments allowed before GSTR-3B filing via Form GSTR-1A; changes update outward liability and recipient's GSTR-2B/IMS directly | Sections 37, 38, 39 CGST Act; Notification 12/2024-CT (Form GSTR-1A) | 10-Jul-2024 | UNVERIFIED | [ ] |
| [RULE-13](#rule-13-section-43bh-15-day--45-day-msme-payment-disallowance-rule) | Disallowance of business expense deduction under Income Tax Act for sums payable to Micro and Small enterprises if unpaid within 15 days (without agreement) or 45 days (with written agreement) under Section 15 MSMED Act; applies on actual payment basis | Section 43B(h) Income Tax Act, 1961 (inserted by FA 2023); Section 15 & 16 MSMED Act, 2006 | 01-Apr-2024 (AY 2024-25 onwards) | UNVERIFIED | [ ] |
| [RULE-14](#rule-14-circular-64382018-clerical-and-minor-errors) | Guidelines on treatment of minor clerical errors (e.g. typo in invoice number, date format, minor value rounding, 1-2 digit vehicle number typo) during verification and non-imposition of major Section 129 penalties; nominal penalty capped under Section 125 | CBIC Circular No. 64/38/2018-GST; Section 125 & 129 CGST Act | 14-Sep-2018 | UNVERIFIED | [ ] |
| [RULE-15](#rule-15-official-gstn-state-codes--qrmp-staggering) | 37 official 2-digit GST state codes (01 to 38, excluding 28; plus 97, 99); unified code 26 for DNHDD; QRMP Category 1 (22nd of succeeding month: South/West India) vs Category 2 (24th: North/East India) | Section 25 CGST Act; Rule 8 CGST Rules; Notification 82/2020-CT | 10-Nov-2020 / 01-Jan-2021 | UNVERIFIED | [ ] |
| [RULE-16](#rule-16-annual-aggregate-turnover-aato-bands--compliance-thresholds) | 4 statutory bands: `below_40l` (<₹40L), `40l_to_1_5cr` (₹40L–₹1.5Cr), `1_5cr_to_5cr` (₹1.5Cr–₹5Cr), `above_5cr` (>₹5Cr); dictates composition eligibility, QRMP eligibility, 4 vs 6-digit HSN, mandatory e-invoicing, GSTR-9/9C | Section 2(6), 10, 44 CGST Act; Notification 10/2019-CT, 78/2020-CT, 10/2023-CT, 32/2023-CT | 01-Aug-2023 (e-inv ₹5Cr) / 01-Apr-2021 (HSN) | UNVERIFIED | [ ] |
| [RULE-17](#rule-17-statutory-gst-schemes-regular-vs-qrmp-vs-composition) | Regular (monthly 1 & 3B, full ITC) vs QRMP (quarterly 1 & 3B, monthly PMT-06 25th, IFF 13th) vs Composition (Section 10, 1% rate, CMP-08 18th, GSTR-4 30th April, 0% ITC, no tax collection, no inter-state sales) | Section 10, 39 CGST Act; Rule 61A CGST Rules; Circular 143/13/2020-GST | 01-Jul-2017 / 01-Jan-2021 | UNVERIFIED | [ ] |
| [RULE-18](#rule-18-state-jurisdiction-determination--intra-state-vs-inter-state-supply-classification) | Supplier state vs Place of Supply (POS); Intra-state: CGST + SGST (or UTGST if UT without legislature: 04, 26, 31, 35, 38); Inter-state: IGST; Wrong payment handled under Sec 77 CGST / Sec 19 IGST | Sections 7 & 8 IGST Act, 2017; UTGST Act, 2017; Section 77 CGST Act | 01-Jul-2017 | UNVERIFIED | [ ] |
| [RULE-19](#rule-19-gstr-1-offline-json-schema--sales-intake-validation-rules) | GSTR-1 Table 4 (B2B) and Table 9B (CDNR) offline utility schema; DD-MM-YYYY dates; Luhn mod-36 GSTIN checksum verification; Place of Supply (POS) intra vs inter tax split; data-driven tax rates; outward liability immutability via Form GSTR-1A | Section 37 CGST Act; Rule 59 CGST Rules; Notification 12/2024-CT (Form GSTR-1A); GSTN Offline Utility v1.4/1.5 Spec | 10-Jul-2024 | UNVERIFIED | [ ] |

---

## RULE-01: GST Registration Thresholds & Mandatory Triggers

### Statutory Provisions & Legal Context
- **Section 22(1) of CGST Act, 2017**: Every supplier is liable to be registered in the State or Union territory from where they make taxable supply if aggregate turnover in a financial year exceeds the threshold limit.
- **Notification No. 10/2019-Central Tax (dated 07-Mar-2019, effective 01-Apr-2019)**: Exemption from obtaining registration for persons engaged exclusively in the supply of goods up to an aggregate turnover of **₹40 Lakhs**, subject to statutory exclusions (tobacco, pan masala, brick manufacturers, inter-state suppliers, etc.).
- **Special Category States** (Article 279A(4)(g) of the Constitution):
  - **₹10 Lakh Threshold**: Manipur, Mizoram, Nagaland, Tripura.
  - **₹20 Lakh Threshold**: Arunachal Pradesh, Meghalaya, Sikkim, Uttarakhand, Puducherry, Telangana.
  - **Standard States (Goods ₹40L, Services/Mixed ₹20L)**: Maharashtra, Delhi, Gujarat, Karnataka, Uttar Pradesh, Tamil Nadu, West Bengal, Rajasthan, etc.
- **Section 24 of CGST Act (Mandatory Registration Triggers)**: Mandatory registration irrespective of aggregate turnover for:
  1. Persons making any inter-state taxable outward supply of goods.
  2. Casual taxable persons making taxable supply.
  3. Persons required to pay tax under reverse charge mechanism (RCM) under Section 9(3) or 9(4).
  4. Non-resident taxable persons making taxable supply.
  5. E-commerce operators required to collect tax at source under Section 52.
  6. Persons who supply goods or services through an electronic commerce operator.

### Proposed Engine Logic & Config Assumption
```typescript
interface RegistrationThresholdConfig {
  stateCode: string;
  isExclusiveGoods: boolean;
  makesInterStateOutwardSupplies: boolean;
  isRcmLiable: boolean;
  suppliesViaEcommerce: boolean;
  thresholdAmount: number; // 10_00_000 | 20_00_000 | 40_00_000
  mandatoryRegistrationRequired: boolean;
}
```

### Risk & Financial Exposure if Miscalculated
1. **Under-reporting / Failure to Register**: Notice under Section 29/Section 122(1)(xi) with penalty of ₹10,000 or 100% of tax due.
2. **False Threshold Application**: If a shop sells stationery (goods) but also provides photocopying/binding services or earns commercial rental income exceeding nominal limits, the threshold drops immediately from ₹40 Lakhs to ₹20 Lakhs.

### CA Confirmation Checklist & Decisions
- [ ] Confirm whether small auxiliary service revenue (e.g. spiral binding, laminating in a stationery shop) invalidates the ₹40 Lakh goods exemption under Notification 10/2019-CT.
- [ ] Validate whether interest income from bank savings/FDs counts toward aggregate turnover for the ₹40L limit (Ref: CBIC Circular No. 218/12/2024-GST).
- [ ] Confirm rule engine handling for mandatory registration triggers under Section 24 (e.g. sale via Amazon/Flipkart or inter-state consignment).

---

## RULE-02: Late-Fee Caps Under Section 47

### Statutory Provisions & Legal Context
- **Section 47 of CGST Act, 2017**: Statutory late fee of ₹100/day under CGST + ₹100/day under SGST (total ₹200/day) up to a statutory ceiling of 0.25% of turnover.
- **Relief via Notification No. 19/2021-Central Tax (GSTR-3B) & Notification No. 20/2021-Central Tax (GSTR-1) (effective 01-Jun-2021)**:
  - **Nil Tax Liability**: Total late fee capped at **₹500** (₹250 CGST + ₹250 SGST) accrued at ₹20/day (₹10 CGST + ₹10 SGST).
  - **Aggregate Turnover $\le$ ₹1.5 Crore**: Total late fee capped at **₹2,000** (₹1,000 CGST + ₹1,000 SGST) accrued at ₹50/day (₹25 CGST + ₹25 SGST).
  - **Aggregate Turnover between ₹1.5 Crore and ₹5 Crore**: Total late fee capped at **₹5,000** (₹2,500 CGST + ₹2,500 SGST) accrued at ₹50/day (₹25 CGST + ₹25 SGST).
  - **Aggregate Turnover > ₹5 Crore**: Total late fee capped at standard maximum of **₹10,000** (₹5,000 CGST + ₹5,000 SGST) accrued at ₹50/day (₹25 CGST + ₹25 SGST).
- **Composition Levy Late Fee (Form GSTR-4)**: Capped at ₹500 for Nil return and ₹2,000 for other returns under Notification No. 21/2021-Central Tax.

### Proposed Engine Logic & Config Assumption
```typescript
function calculateLateFee(params: {
  delayDays: number;
  hasLiability: boolean;
  precedingYearTurnover: number;
}): { cgstLateFee: number; sgstLateFee: number; totalLateFee: number } {
  const dailyRate = params.hasLiability ? 50 : 20; // 50 total (25+25), 20 total (10+10)
  const rawFee = params.delayDays * dailyRate;

  let maxCap = 10000;
  if (!params.hasLiability) {
    maxCap = 500;
  } else if (params.precedingYearTurnover <= 15000000) {
    maxCap = 2000;
  } else if (params.precedingYearTurnover <= 50000000) {
    maxCap = 5000;
  }

  const cappedFee = Math.min(rawFee, maxCap);
  return {
    cgstLateFee: cappedFee / 2,
    sgstLateFee: cappedFee / 2,
    totalLateFee: cappedFee
  };
}
```

### Risk & Financial Exposure if Miscalculated
- Showing an inflated late-fee estimate causes client panic; showing an under-calculated late fee results in short payment challans and rejection at GSTR-3B submission.

### CA Confirmation Checklist & Decisions
- [ ] Confirm whether current portal implementation automatically calculates late fees in the subsequent tax period’s GSTR-3B Table 5.1 and whether manual overrides are permitted.
- [ ] Confirm that late fee waivers under amnesty schemes are handled dynamically via a date-bounded configuration matrix rather than static values.

---

## RULE-03: Section 50 Interest Rate Contradictions & Calculation Basis

> [!WARNING]
> **STATUTORY CONTRADICTION & ONGOING LEGAL DISPUTE: REQUIRE FORMAL LEGAL OPINION**
> Software engines must NEVER state or hardcode a single fixed interest rate (e.g., claiming "24% is obsolete" or "18% always applies") without explicit user confirmation and legal sign-off. The engine must support parameterized interest configurations and flag disputes.

### Statutory Provisions, Historical Amendments & Legal Contradictions
1. **Section 50(1) Delayed Payment of Tax (Net Cash Liability)**:
   - Prescribes interest on tax declared in returns filed after the due date.
   - Prescribed rate: **18% per annum** (Notification No. 13/2017-Central Tax dated 28-Jun-2017).
   - **Net Cash Liability Proviso**: Inserted by the Finance Act, 2021 with **retrospective effect from 01-Jul-2017**. Interest is payable only on that portion of tax paid through the Electronic Cash Ledger, provided the return is filed before commencement of Section 73 or Section 74 proceedings.
2. **Section 50(3) Wrongful ITC Availment & Historical 24% Debate**:
   - Original Section 50(3) text: Prescribed interest on undue or excess claim of input tax credit at a rate not exceeding 24% p.a., with Notification No. 13/2017-CT fixing the rate at **24% per annum**.
   - **Retrospective Substitution via Finance Act, 2022 (w.e.f. 01-Jul-2017)**:
     - Section 50(3) was substituted retrospectively from 01-Jul-2017 to provide that interest is payable **only where input tax credit has been both wrongfully availed AND utilized**.
     - Notification No. 14/2022-Central Tax (dated 05-Jul-2022) notified the substituted rate at **18% per annum** retrospectively w.e.f. 01-Jul-2017.
     - Rule 88B was inserted retrospectively into the CGST Rules to govern the exact computation of interest on net cash liability and wrongfully availed/utilized ITC.
3. **CBIC Circular No. 192/04/2023-GST (FIFO ITC Utilization Rule)**:
   - Clarified that for determining whether wrongfully availed ITC was actually *utilized*, the balance in the Electronic Credit Ledger must be examined on a day-to-day basis. If the total balance in the Electronic Credit Ledger never drops below the disputed ITC amount, interest cannot be demanded under Section 50(3).
4. **Current Ground Reality & Contradictions in Practice**:
   - **Disputed Portal Demand Notices**: In practice, tax authorities and automated GST portal notices (Form DRC-01A / DRC-01) frequently issue demand notices asserting 24% interest on ITC reversals or computing interest on gross tax liability.
   - **Rule 37 180-Day Reversal Uncertainty**: Litigation persists over whether the 180-day failure to pay suppliers constitutes a reversal under Section 50(1) (18% on credit) or wrongful ITC availment. Furthermore, if the credit ledger always maintained an adequate balance, does Circular 192/04/2023 protect the taxpayer from paying interest on Rule 37 reversals? High courts have issued conflicting rulings.

### Engine Configuration Architecture
```typescript
interface Section50InterestConfig {
  statutoryBasis: 'section_50_1_delayed_tax' | 'section_50_3_wrongful_itc';
  appliedRatePercent: number; // 18 | 24 (Configurable; requires CA sign-off)
  netCashLiabilityOnly: boolean; // true for 50(1) self-filed; false if Sec 73/74 initiated
  checkLedgerUtilization: boolean; // circular 192/04/2023 FIFO test
  requiresLegalDisclaimer: true;
}
```

### CA Confirmation Checklist & Decisions
- [ ] Confirm default engine interest rate setting: 18% p.a. as per substituted Section 50(3) read with Notif. 14/2022-CT, with high-visibility audit notice noting 24% risk if disputed under legacy notices.
- [ ] Validate implementation of Circular 192/04/2023-GST FIFO ledger balance check before assessing interest on erroneous ITC claims.
- [ ] Provide legal opinion on interest applicability for Rule 37 180-day reversals when electronic credit ledger balance remained unutilized.

---

## RULE-04: Stationery, Books & Paper Products Tax Rates

### Statutory Provisions & Legal Context
- **Notification No. 01/2017-Central Tax (Rate)** and subsequent rate rationalization amendments (specifically 47th GST Council Meeting recommendations effective 18-July-2022):
  - **HSN 4901**: Printed books, brochures, leaflets, children's picture/drawing/coloring books $\rightarrow$ **Exempt (0% GST)**.
  - **HSN 4820**: 
    - *Sub-heading 4820 20 00*: Exercise books $\rightarrow$ **12% GST**.
    - *Sub-heading 4820 10 00*: Registers, account books, note books, order books, receipt books, letter pads, memorandum pads, diaries $\rightarrow$ **18% GST**.
    - *Sub-heading 4820 30 00*: Binders, folders, book covers $\rightarrow$ **18% GST**.
  - **HSN 9608**: Ball point pens, felt tipped and other porous-tipped pens and markers, fountain pens, stylograph pens $\rightarrow$ Rate rationalized from 12% to **18% GST**.
  - **HSN 8214 / 9017**: Pencil sharpeners, geometry boxes, mathematical drawing instruments $\rightarrow$ **18% GST**.
  - **HSN 9609**: Pencils (crayons, pastels, drawing charcoals) $\rightarrow$ **12% GST**.

### Ambiguity / Split-Rate Problem in Retail Invoicing
Small retail shops receive invoices that generically describe line items as "Notebooks", "Register", "Rough Book", or "Student Copy". If an OCR engine auto-assigns 12% instead of 18%, or claims 0% considering it a "book", the merchant faces tax demand notices under Section 73.

### CA Confirmation Checklist & Decisions
- [ ] **HSN 4820 Split**: Specify the exact criteria our OCR classification model must follow when differentiating 4820 20 00 (Exercise Books) from 4820 10 00 (Registers & Note Books).
- [ ] **Mixed / Composite Kits**: When a vendor sells a "Student Kit" containing school bags (18%), notebooks (12%/18%), printed textbooks (0%), and pens (18%) as a single bundled SKU, confirm whether Section 8 composite vs mixed supply principles apply (taxable at the highest rate: 18% or 28%).

---

## RULE-05: QRMP Scheme & Composition Levy Due Dates

### Statutory Provisions & Legal Context
- **QRMP (Quarterly Return Monthly Payment) Scheme** (Circular No. 143/13/2020-GST):
  - **Eligibility**: Registered taxpayers with aggregate turnover up to ₹5 Crore in the preceding financial year.
  - **Monthly Tax Deposit (Form PMT-06)**: Tax must be deposited by the **25th day** of the next month for Month 1 and Month 2 of the quarter.
    - *Fixed Sum Method (FSM)*: 35% of the net tax paid in cash in the preceding quarter's GSTR-3B (or 100% of net tax if previously filed monthly).
    - *Self Assessment Method (SAM)*: Actual tax liability on outward supplies less available ITC.
  - **Invoice Furnishing Facility (IFF)**: Optional facility to upload B2B invoices between the 1st and **13th day** of Month 1 and Month 2 (up to ₹50 Lakhs per month).
  - **Quarterly Returns**:
    - Form GSTR-1: Due on the **13th day** of the month following the quarter.
    - Form GSTR-3B: Staggered due dates on the **22nd day** (Category 1 States: South/West India) or **24th day** (Category 2 States: North/East India) of the month following the quarter.
- **Composition Scheme under Section 10**:
  - Threshold: ₹1.5 Crore aggregate turnover (₹75 Lakhs for Special Category States).
  - Tax Rate: 1% for traders/manufacturers of goods (0.5% CGST + 0.5% SGST).
  - Quarterly Challan **CMP-08**: Due on or before the **18th day** of the month following the quarter.
  - Annual Return **GSTR-4**: Due on the **30th day of April** following the end of the financial year.

### Master Due Date Reference Schedule

| Scheme | Tax Period | Form / Document | Statutory Due Date | State Category Dependency |
|---|---|---|---|---|
| Regular Monthly | Monthly | GSTR-1 | 11th of succeeding month | No |
| Regular Monthly | Monthly | GSTR-3B | 20th of succeeding month | No |
| QRMP | Month 1 & 2 | IFF (Optional B2B) | 13th of succeeding month | No |
| QRMP | Month 1 & 2 | PMT-06 (Tax Challan) | 25th of succeeding month | No |
| QRMP | Quarter End | GSTR-1 (Quarterly) | 13th of succeeding month | No |
| QRMP (Cat 1 States) | Quarter End | GSTR-3B (Quarterly) | 22nd of succeeding month | Yes (MH, GJ, KA, TN, etc.) |
| QRMP (Cat 2 States) | Quarter End | GSTR-3B (Quarterly) | 24th of succeeding month | Yes (DL, UP, PB, WB, etc.) |
| Composition | Quarter End | CMP-08 | 18th of succeeding month | No |
| Composition | Annual | GSTR-4 | 30th April following FY | No |

### CA Confirmation Checklist & Decisions
- [ ] Confirm list of states belonging to Category 1 (22nd) vs Category 2 (24th) for QRMP GSTR-3B.
- [ ] Confirm default monthly challan payment mode: Recommend Fixed Sum Method (35% auto-calculated) or Self-Assessment Method for micro-retailers.

---

## RULE-06: Rule 37 (180-Day ITC Reversal)

### Statutory Provisions & Legal Context
- **Second Proviso to Section 16(2) of CGST Act, 2017**:
  Where a recipient fails to pay the supplier the amount towards the value of supply along with tax payable thereon within a period of **180 days from the date of issue of invoice**, an amount equal to the input tax credit availed by the recipient shall be paid by him along with interest under Section 50.
- **Rule 37 of CGST Rules, 2017 (Amended vide Notif. 19/2022-CT & Notif. 26/2022-CT)**:
  - The reversal must be reported in **Table 4(B)(2) (Others)** of Form GSTR-3B for the tax period immediately following the expiry of 180 days.
  - **Interest Calculation**: Interest under Section 50 applies from the date of availing ITC up to the date of reversal (do not hardcode a fixed rate in product copy or runtime logic without legal sign-off).
  - **Re-Availment upon Payment**: When the recipient subsequently makes payment to the supplier, the ITC can be **re-claimed in Table 4(A)(5)** and reported in **Table 4(D)(1)**.
  - **No Time Limit for Re-claim**: The time limit specified under Section 16(4) (30th November following end of FY) does **not** apply to re-availment of credit under Rule 37.
  - **Partial Payments**: If partial payment is made, the reversal is calculated proportionately on the unpaid balance.

### Aging Tracker Engine Specification
```mermaid
flowchart TD
    Inv["Invoice Uploaded & Matched"] --> DateCheck{"Invoice Date + 180 Days"}
    DateCheck -->|"Paid within 180 Days"| ITCValid["Full ITC Retained in Table 4(A)(5)"]
    DateCheck -->|"Unpaid at Day 150"| Warning["Early Warning Alert to Shop & CA"]
    DateCheck -->|"Unpaid at Day 180"| ReversalTrigger["Mandatory Reversal in GSTR-3B Table 4(B)(2)"]
    ReversalTrigger --> IntCalc["Note Interest under Section 50"]
    ReversalTrigger --> SubseqPay{"Payment Made Later?"}
    SubseqPay -->|"Yes"| ReClaim["Re-claim ITC in Table 4(A)(5) & Note in Table 4(D)(1)"]
```

### CA Confirmation Checklist & Decisions
- [ ] Confirm whether our ledger aging module should calculate 180 days strictly from `invoiceDate` or from `goodsReceivedDate`. (Statutory wording states *date of issue of invoice*).
- [ ] Confirm handling of credit notes, trade discounts, and retention money agreements between shopkeepers and publishers.

---

## RULE-07: Section 16(2)(aa) Mandatory GSTR-2B ITC Matching

### Statutory Provisions & Legal Context
- **Section 16(2)(aa) of CGST Act, 2017**:
  Inserted by the Finance Act, 2021 and brought into force w.e.f. **01-January-2022** (Notification No. 39/2021-Central Tax dated 21-Dec-2021).
  *Statutory Text:* No registered person shall be entitled to the credit of any input tax in respect of any supply of goods or services or both to him unless:
  > "(aa) the details of the invoice or debit note referred to in clause (a) has been furnished by the supplier in the statement of outward supplies and such details have been communicated to the recipient of such invoice or debit note in the manner specified under section 38."
- **Abolition of Provisional ITC Buffer**:
  - Historically, Rule 36(4) permitted claiming provisional un-uploaded ITC (initially 20%, later 10%, then 5% of eligible credit).
  - Effective 01-Jan-2022, Section 16(2)(aa) establishes a strict statutory bar: **ZERO provisional ITC is permitted**.
  - A registered buyer can claim ITC if and only if the corresponding invoice is uploaded by the supplier in GSTR-1/IFF and reflects in the recipient's Form GSTR-2B.
- **Form GSTR-2B as the Sole Statutory Baseline**:
  - Form GSTR-2A is a dynamic read-only view, but **Form GSTR-2B is the legally binding static statement** generated under Rule 60(7).
  - Any ITC claimed in excess of GSTR-2B triggers scrutiny notices under Section 73/74 and automated red-flag alerts in Form DRC-01C under Rule 88D.

### Matching Algorithm Directives for GST Saathi
1. **Strict 2B Dependency**: Purchase ledger records with no corresponding GSTR-2B entry must be classified as `UNRECONCILED_SUPPLIER_UNFILED` and excluded from GSTR-3B Table 4(A)(5).
2. **Tolerance Limits**: Invoice number formatting differences (e.g., leading zeroes, forward slashes) may be resolved using normalization rules (see Rule 14), but tax amount claimed cannot exceed the tax amount communicated in GSTR-2B.

### CA Confirmation Checklist & Decisions
- [ ] Confirm that software hard-blocks inclusion of invoices missing in GSTR-2B from GSTR-3B Table 4(A)(5) unless explicitly overridden by CA with signed audit risk acknowledgement.
- [ ] Validate automated generation of vendor follow-up notices for unfiled invoices prior to the 11th/13th cut-off date.

---

## RULE-08: E-Way Bill Consignment Value Thresholds

### Statutory Provisions & Legal Context
- **Section 68 of CGST Act read with Rule 138 of CGST Rules, 2017**:
  Every registered person who causes movement of goods of consignment value exceeding **₹50,000** must generate an E-Way Bill prior to commencement of movement.
- **Inter-State Movements**: Uniform ₹50,000 consignment value threshold across all of India.
- **Intra-State State-Specific Variations**:
  - **Maharashtra**: Threshold raised to **₹1,00,000** for intra-state movement of all goods (Notification No. P.T.R. 0318/C.R. 29/Taxation-1 dated 29-June-2018).
  - **Delhi**: Raised to **₹1,00,000** for intra-state movements (excluding tobacco, pan masala, and gutkha where threshold remains ₹50,000).
  - **West Bengal / Bihar / Jharkhand / Tamil Nadu**: Specific commodity exclusions and varying intra-state/intra-district thresholds.
- **Consignment Value Definition (Rule 138(1) Explanation 2)**:
  Includes invoice value + CGST + SGST/UTGST + IGST + Cess, excluding the value of exempt supplies where the invoice includes both taxable and exempt items.
- **Statutory Exemption for Printed Books**:
  Under Rule 138(14) Annexure (Item 1), movement of goods specified in Notification 02/2017-Central Tax (Rate), including **printed books, newspapers, and cartographic works under HSN Chapter 49**, is completely exempt from E-Way Bill requirements regardless of consignment value.

### CA Confirmation Checklist & Decisions
- [ ] Confirm state-by-state lookup table for intra-state e-way bill exemption limits.
- [ ] Validate rule that shipments consisting solely of HSN 4901 printed books bypass E-Way Bill blocking even if consignment exceeds ₹1,00,000.

---

## RULE-09: Rule 138E (E-Way Bill Generation Blocking)

### Statutory Provisions & Legal Context
- **Rule 138E of CGST Rules, 2017 (Inserted vide Notif. 74/2018-CT, amended vide Notif. 15/2021-CT)**:
  Restricts access to furnish information in Part A of Form GST EWB-01 (blocking of E-Way Bill generation facility) in respect of any registered person who:
  1. Being a regular taxpayer, has not furnished the returns in **Form GSTR-3B for two or more consecutive tax periods**.
  2. Being a regular taxpayer, has not furnished the statement of outward supplies in **Form GSTR-1 for two or more consecutive tax periods** (Notification No. 15/2021-CT effective 15-Aug-2021).
  3. Being a composition dealer, has not furnished the statement in **Form CMP-08 for two or more consecutive quarters**.
  4. Being a QRMP taxpayer, has not furnished Form GSTR-3B for two consecutive quarters.
  5. Has had their GST registration suspended under Rule 21A of CGST Rules.
- **Scope of Blocking**:
  - Blocks both outward and inward consignments where the defaulting taxpayer's GSTIN is entered as supplier or recipient in Part A.
- **Unblocking Mechanism**:
  - **Automatic Unblocking**: Upon filing the overdue returns on the GST Portal, the GSTN portal transmits status to the E-Way Bill portal to unblock generation within 24 hours.
  - **Statutory Manual Unblocking**: Recipient/Supplier may apply to the jurisdictional Commissioner in **Form GST EWB-05**, who may issue an unblocking order in **Form GST EWB-06** upon recording sufficient reasons.

### System Engine Pre-Dispatch Blocking Check
```typescript
interface EWayBillEligibilityStatus {
  gstin: string;
  consecutiveUnfiledPeriods: number; // monthly or quarterly
  isBlockedUnder138E: boolean;
  blockReason?: 'GSTR3B_DEFAULT' | 'GSTR1_DEFAULT' | 'CMP08_DEFAULT' | 'REGISTRATION_SUSPENDED';
}
```

### CA Confirmation Checklist & Decisions
- [ ] Confirm that invoice dispatch pipeline checks client and vendor return compliance status before attempting EWB JSON payload generation.
- [ ] Confirm warning dialog: "E-Way Bill generation blocked due to consecutive return non-filing under Rule 138E".

---

## RULE-10: IMS Deemed Acceptance on the 14th & Recompute Cycle

### Statutory Provisions & Legal Context
- **GSTN Advisory on Invoice Management System (IMS)** (Rolled out in October/November 2024 read with Rule 60(7)):
  - IMS is a recipient-facing verification facility on the GST Portal enabling recipient taxpayers to review, match, and act upon supplier-uploaded invoices (from GSTR-1, IFF, GSTR-1A). Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.
  - **Four Statutory Recipient Actions**:
    1. **Accept**: Invoice moves to eligible ITC stream; populates in GSTR-2B.
    2. **Reject**: Invoice is rejected; no ITC flows into GSTR-2B; supplier is notified to amend via GSTR-1A or next GSTR-1.
    3. **Pending**: Action is deferred; invoice does **not** populate in the current month's GSTR-2B; rolls over to the IMS inbox for subsequent tax periods (subject to Rule 11 restrictions).
    4. **No Action**: Invoices left without explicit action default to **Deemed Acceptance** at the cut-off.
- **Cut-off Date & Deemed Acceptance Mechanism**:
  - GSTR-2B is generated automatically on the **14th of every month**.
  - Actions taken in IMS up to the **13th midnight** are directly factored into the auto-generated GSTR-2B.
  - **Invoices with "No Action" are treated as deemed accepted on the 14th** when GSTR-2B is generated.
- **Post-14th Actions & Mandatory "Recompute GSTR-2B" Requirement**:
  - If a taxpayer takes or modifies an action in IMS **after the 14th** (e.g., changes an invoice from Pending to Accepted on the 16th, or rejects an invoice after discussing with vendor), the recipient **must click the "Recompute GSTR-2B" button** on the GST Portal before filing GSTR-3B.
  - Filing GSTR-3B without recomputing causes liability/ITC mismatches between IMS, GSTR-2B, and GSTR-3B Table 4.

### Reconciliation Workflow Integration
```mermaid
stateDiagram-v2
    [*] --> UploadedInIMS: Supplier Files GSTR-1/IFF/GSTR-1A
    UploadedInIMS --> ActionBefore14th: Action Taken <= 13th Midnight
    UploadedInIMS --> NoActionOn14th: No Action Taken by 14th
    UploadedInIMS --> ActionAfter14th: Action Taken >= 14th

    state ActionBefore14th {
        Accept1 --> In2B_Eligible: Auto-included in 14th GSTR-2B
        Reject1 --> ExcludedFrom2B: Barred from GSTR-2B ITC
        Pending1 --> RolledOver: Held in IMS for next month
    }

    state NoActionOn14th {
        DeemedAccept --> In2B_Eligible: Treated as Deemed Accepted on 14th
    }

    state ActionAfter14th {
        ChangeAction --> PortalRecompute: Recipient Clicks 'Recompute GSTR-2B'
        PortalRecompute --> UpdatedGSTR2B: New GSTR-2B JSON Generated for 3B
    }
```

### CA Confirmation Checklist & Decisions
- [ ] Confirm system UX when an accountant imports an outdated GSTR-2B JSON generated on the 14th, but has pending IMS actions taken on the 17th.
- [ ] Confirm alert banner: "IMS actions modified after 14th require manual GSTR-2B recompute on GST Portal prior to GSTR-3B submission".

---

## RULE-11: IMS One-Period Pending Cap for Credit Notes & Amendments

### Statutory Provisions & Legal Context
- **GSTN IMS Functional Architecture & Advisory (October/November 2024)**:
  - While original outward B2B invoices can be marked "Pending" across multiple tax periods (within the overall Section 16(4) time ceiling), a strict exception applies to downward/upward adjustments.
- **One-Period Capped Deferral for Credit Notes and Amendments**:
  - **Credit Notes (CDN / CDNA)**: The "Pending" action is capped at **one tax period** (or **one quarter for QRMP taxpayers**). A recipient taxpayer cannot keep a credit note in "Pending" status indefinitely.
  - **Invoice Amendments (B2BA)**: Upward or downward amendments cannot be kept "Pending" beyond one tax period (or quarter).
- **Statutory & Operational Justification**:
  - A Credit Note issued by a supplier reduces the supplier's outward tax liability. Allowing a recipient to indefinitely defer or keep a credit note pending would create systemic tax loss or permanent asymmetry in national tax collection.
  - If no action is taken after the rollover tax period expires, the IMS enforces acceptance or forces the recipient to take a definitive Accept/Reject decision.

### Proposed Engine Logic & Validation
```typescript
interface IMSPendingStatusRule {
  documentType: 'INVOICE' | 'CREDIT_NOTE' | 'DEBIT_NOTE' | 'B2B_AMENDMENT' | 'CDN_AMENDMENT';
  isQRMP: boolean;
  firstPendingPeriod: string; // e.g., '2024-10'
  currentPeriod: string;      // e.g., '2024-11'
  isPendingAllowed: boolean;
}

function validateIMSPendingAction(record: IMSPendingStatusRule): boolean {
  if (record.documentType === 'INVOICE') {
    return true; // Allowed subject to Section 16(4)
  }
  // Credit Notes and Amendments capped at 1 period (or 1 quarter)
  const maxAllowedPeriods = record.isQRMP ? 3 : 1;
  const periodsElapsed = computePeriodDifference(record.firstPendingPeriod, record.currentPeriod);
  return periodsElapsed <= maxAllowedPeriods;
}
```

### CA Confirmation Checklist & Decisions
- [ ] Confirm validation error: "Credit note cannot remain in Pending status for more than one tax period (or one quarter for QRMP). Must be Accepted or Rejected".
- [ ] Validate system handling of credit note rejections (supplier notified to resolve commercial dispute).

---

## RULE-12: Auto-Population of GSTR-3B Outward Liability & Form GSTR-1A

### Statutory Provisions & Legal Context
- **Sections 37, 38, and 39 of CGST Act read with Notification No. 12/2024-Central Tax (dated 10-July-2024)**:
  - Form GSTR-3B Table 3.1 (Outward taxable supplies) is hard auto-populated from filed Form GSTR-1 or Invoice Furnishing Facility (IFF).
- **Introduction of Form GSTR-1A (Rule 59(1A) & Rule 60(1A))**:
  - Notification 12/2024-CT introduced **Form GSTR-1A** as an optional facility enabling taxpayers to add, amend, or correct outward supply details filed in GSTR-1 *before* filing Form GSTR-3B for the same tax period.
  - **Filing Window**: Form GSTR-1A can be filed after filing GSTR-1 until the actual filing of Form GSTR-3B for that tax period.
  - **Impact on GSTR-3B**: Any addition or modification made in Form GSTR-1A automatically mutates and updates the auto-populated outward tax liabilities in Form GSTR-3B Table 3.1.
  - **Impact on Recipient**: Records added/amended via GSTR-1A flow into the recipient's IMS inbox and update their GSTR-2B.
- **Rule 88C & Automated DRC-01B Notices**:
  - Where the tax liability reported in Form GSTR-3B is lower than the liability auto-populated from GSTR-1 by more than a predefined threshold, the GST Portal automatically triggers a demand notice in **Form GST DRC-01B**.
  - Form GSTR-1A provides the sanctioned statutory remedy to correct genuine GSTR-1 mistakes before filing 3B, avoiding DRC-01B scrutiny.

### CA Confirmation Checklist & Decisions
- [ ] Confirm workflow preventing manual direct downward adjustment of GSTR-3B Table 3.1 without generating Form GSTR-1A payload.
- [ ] Validate automated DRC-01B variance check between GSTR-1, GSTR-1A, and proposed GSTR-3B outward tax numbers.

---

## RULE-13: Section 43B(h) (15-Day / 45-Day MSME Payment Disallowance Rule)

### Statutory Provisions & Legal Context
- **Section 43B(h) of the Income-tax Act, 1961 (Inserted by Finance Act, 2023, effective 01-April-2024 for AY 2024-25 onwards)**:
  *Statutory Mandate:* Any sum payable by an assessee to a **Micro or Small Enterprise** beyond the time limit specified in Section 15 of the Micro, Small and Medium Enterprises Development (MSMED) Act, 2006 shall be allowed as a deduction only in the previous year in which such sum is **actually paid**.
- **Section 15 of MSMED Act, 2006 Payment Limits**:
  1. **Where there is NO written agreement**: Payment must be made on or before the **appointed day**, i.e., within **15 days** from the day of acceptance or the day of deemed acceptance of goods or services.
  2. **Where there IS a written agreement**: Payment must be made on or before the agreed date, but such period **cannot exceed 45 days** from the day of acceptance or deemed acceptance. Any agreement purporting to allow > 45 days is void ab initio.
- **Enterprise Scope & Statutory Exclusions**:
  - **Applicable exclusively to Micro and Small Enterprises**:
    - *Micro Enterprise*: Investment in plant/machinery $\le$ ₹1 Crore AND Annual Turnover $\le$ ₹5 Crore.
    - *Small Enterprise*: Investment in plant/machinery $\le$ ₹10 Crore AND Annual Turnover $\le$ ₹50 Crore.
  - **Statutory Exclusions**:
    - **Medium Enterprises**: Completely excluded from Section 43B(h).
    - **Traders / Retailers / Wholesalers**: Enterprises registered under UDYAM solely as traders (NIC codes 45, 46, 47) are eligible only for Priority Sector Lending (PSL) and are **strictly excluded from Section 43B(h)** (Ref: Office Memorandum No. 5/2(2)/2021-E/P & G/Policy dated 02-Jul-2021 & Circular dated 01-Sep-2021).
- **Dual Compliance Tracking in GST Saathi**:
  - GST Saathi tracks two parallel statutory aging timelines for every inward supplier bill:
    1. **GST Timeline (Rule 37)**: 180 days from invoice date for ITC reversal.
    2. **Income Tax Timeline (Section 43B(h))**: 15 days (no agreement) or 45 days (with agreement) for income tax expense disallowance.

### Aging Tracker Engine Specification
```mermaid
flowchart TD
    Bill["Inward Purchase Bill Ingestion"] --> CheckMSME{"Is Supplier Micro or Small Enterprise under UDYAM?"}
    CheckMSME -->|"No / Medium / Trader / Unregistered"| StandardTrack["Standard 180-Day Rule 37 Tracking Only"]
    CheckMSME -->|"Yes (Micro or Small)"| DualTrack["Dual-Track Compliance Engine"]
    
    DualTrack --> AgrCheck{"Written Agreement Exists?"}
    AgrCheck -->|"No"| Day15["Section 43B(h) Due Date: Invoice Date + 15 Days"]
    AgrCheck -->|"Yes"| Day45["Section 43B(h) Due Date: Min(Agreed Date, 45 Days)"]
    
    DualTrack --> Day180["GST Rule 37 Due Date: Invoice Date + 180 Days"]
    
    Day15 --> DisallowCheck{"Paid within 15 Days?"}
    Day45 --> DisallowCheck2{"Paid within 45 Days?"}
    DisallowCheck -->|"No"| IncomeTaxDisallow["Flag: Tax Deduction Disallowed for Current FY under Sec 43B(h)"]
    DisallowCheck2 -->|"No"| IncomeTaxDisallow
    
    Day180 --> Rule37Check{"Paid within 180 Days?"}
    Rule37Check -->|"No"| GSTReverse["Mandatory ITC Reversal in GSTR-3B Table 4(B)(2) + Sec 50 Interest"]
```

### CA Confirmation Checklist & Decisions
- [ ] Confirm integration of UDYAM registration status verification via GSTIN lookup or manual onboarding toggle.
- [ ] Confirm alert notification trigger at Day 10 (for 15-day bills) and Day 35 (for 45-day bills) alerting client to pay Micro/Small vendors before year-end disallowance.

---

## RULE-14: Circular 64/38/2018 (Clerical and Minor Errors)

### Statutory Provisions & Legal Context
- **CBIC Circular No. 64/38/2018-GST (dated 14-September-2018)**:
  Issued to address heavy-handed detention and seizure of consignments under Section 129 of the CGST Act for minor procedural or clerical mistakes.
- **Six Prescribed Minor Errors Exempt from Seizure**:
  1. **Spelling mistakes** in the name of the consignor or the consignee, but the GSTIN mentioned is verified as correct.
  2. **Error in the pin-code**, provided the address of the consignor and the consignee mentioned is correct (and the pin-code error does not distort the E-Way Bill distance calculation).
  3. **Error in the address** of the consignee to the extent that the locality and other key address details are correct.
  4. **Error in one or two digits of the document number** (tax invoice or delivery challan) mentioned in the E-Way Bill.
  5. **Error in 4 or 6-digit HSN code**, where the first 2 digits of the HSN code are correct and the rate of tax applied is correct.
  6. **Error in one or two digits/characters of the vehicle number**.
- **Statutory Penalty Cap**:
  - In all such cases, proceedings under Section 129 (which prescribes 200% penalty) shall **not** be initiated.
  - Consignment and conveyance must be released upon payment of a nominal penalty under Section 125, capped at **₹500 CGST + ₹500 SGST (total ₹1,00,000 max general penalty ceiling, but Circular explicitly fixes MOV-02 penalty at ₹500 CGST + ₹500 SGST = ₹1,000)** recorded in Form GST MOV-02.

### Reconciliation Engine Tolerance Implementation
1. **Fuzzy String Tolerance**: For vendor names and address fields, an exact string match is not mandatory if GSTIN matches 100%.
2. **Invoice Number Normalization**: Engine ignores leading zeroes, special formatting characters (`/`, `-`), and minor 1-digit clerical transposition when linking purchase register entries to GSTR-2B lines.

### CA Confirmation Checklist & Decisions
- [ ] Confirm fuzzy matching thresholds (e.g. Levenshtein distance $\le 2$) for invoice number auto-matching between ERP and GSTR-2B.
- [ ] Validate audit report generation highlighting minor clerical anomalies resolved without penal impact.

---

## RULE-15: Official GSTN State Codes & QRMP Staggering

### Statutory Provisions & Legal Context
- **Section 25 of CGST Act read with Rule 8 of CGST Rules, 2017**: The first 2 digits of every statutory 15-character GSTIN represent the taxpayer's registered State or Union Territory code as established by the Goods and Services Tax Network (GSTN).
- **Notification No. 82/2020-Central Tax (dated 10-Nov-2020)**: Implemented staggered quarterly GSTR-3B due dates for taxpayers opting into the QRMP scheme:
  - **Category 1 States & UTs (Due Date: 22nd of succeeding month)**: States of Chhattisgarh, Madhya Pradesh, Gujarat, Maharashtra, Karnataka, Goa, Kerala, Tamil Nadu, Telangana, Andhra Pradesh, and Union Territories of Daman and Diu, Dadra and Nagar Haveli, Puducherry, Andaman and Nicobar Islands, and Lakshadweep.
  - **Category 2 States & UTs (Due Date: 24th of succeeding month)**: States of Himachal Pradesh, Punjab, Uttarakhand, Haryana, Rajasthan, Uttar Pradesh, Bihar, Sikkim, Arunachal Pradesh, Nagaland, Manipur, Mizoram, Tripura, Meghalaya, Assam, West Bengal, Jharkhand, Odisha, and Union Territories of Jammu and Kashmir, Ladakh, Chandigarh, and Delhi.
- **Dadra and Nagar Haveli and Daman and Diu Merger (effective 26-Jan-2020)**: Assigned unified State Code `26`. Legacy Code `25` (Daman and Diu) is preserved strictly for historical invoices and legacy record reconciliation.
- **State Code 28 (Andhra Pradesh Old)**: Retained for pre-bifurcation transactions prior to the creation of Telangana (Code `36`) and re-assigned Andhra Pradesh (Code `37`).

### Official GSTN State Codes Master Table

| Code | State / Union Territory Name | Entity Type | QRMP Category | GSTR-3B Due Date (QRMP) | Article 279A(4)(g) Exemption Threshold |
|---|---|---|---|---|---|
| `01` | Jammu and Kashmir | UT with Legislature | Category 2 | 24th of following month | Standard (₹40L Goods / ₹20L Services) |
| `02` | Himachal Pradesh | State | Category 2 | 24th of following month | Standard (₹40L Goods / ₹20L Services) |
| `03` | Punjab | State | Category 2 | 24th of following month | Standard (₹40L Goods / ₹20L Services) |
| `04` | Chandigarh | UT without Legislature | Category 2 | 24th of following month | Standard (₹40L Goods / ₹20L Services) |
| `05` | Uttarakhand | State | Category 2 | 24th of following month | Special Category (₹20L Goods / ₹20L Services) |
| `06` | Haryana | State | Category 2 | 24th of following month | Standard (₹40L Goods / ₹20L Services) |
| `07` | Delhi | UT with Legislature | Category 2 | 24th of following month | Standard (₹40L Goods / ₹20L Services) |
| `08` | Rajasthan | State | Category 2 | 24th of following month | Standard (₹40L Goods / ₹20L Services) |
| `09` | Uttar Pradesh | State | Category 2 | 24th of following month | Standard (₹40L Goods / ₹20L Services) |
| `10` | Bihar | State | Category 2 | 24th of following month | Standard (₹40L Goods / ₹20L Services) |
| `11` | Sikkim | State | Category 2 | 24th of following month | Special Category (₹20L Goods / ₹20L Services) |
| `12` | Arunachal Pradesh | State | Category 2 | 24th of following month | Special Category (₹20L Goods / ₹20L Services) |
| `13` | Nagaland | State | Category 2 | 24th of following month | Special Category (₹10L Goods / ₹10L Services) |
| `14` | Manipur | State | Category 2 | 24th of following month | Special Category (₹10L Goods / ₹10L Services) |
| `15` | Mizoram | State | Category 2 | 24th of following month | Special Category (₹10L Goods / ₹10L Services) |
| `16` | Tripura | State | Category 2 | 24th of following month | Special Category (₹10L Goods / ₹10L Services) |
| `17` | Meghalaya | State | Category 2 | 24th of following month | Special Category (₹20L Goods / ₹20L Services) |
| `18` | Assam | State | Category 2 | 24th of following month | Standard (₹40L Goods / ₹20L Services) |
| `19` | West Bengal | State | Category 2 | 24th of following month | Standard (₹40L Goods / ₹20L Services) |
| `20` | Jharkhand | State | Category 2 | 24th of following month | Standard (₹40L Goods / ₹20L Services) |
| `21` | Odisha | State | Category 2 | 24th of following month | Standard (₹40L Goods / ₹20L Services) |
| `22` | Chhattisgarh | State | Category 1 | 22nd of following month | Standard (₹40L Goods / ₹20L Services) |
| `23` | Madhya Pradesh | State | Category 1 | 22nd of following month | Standard (₹40L Goods / ₹20L Services) |
| `24` | Gujarat | State | Category 1 | 22nd of following month | Standard (₹40L Goods / ₹20L Services) |
| `25` | Daman and Diu *(Legacy)* | Merged UT | Category 1 | 22nd of following month | Merged into Code 26 |
| `26` | Dadra and Nagar Haveli and Daman and Diu | UT without Legislature | Category 1 | 22nd of following month | Standard (₹40L Goods / ₹20L Services) |
| `27` | Maharashtra | State | Category 1 | 22nd of following month | Standard (₹40L Goods / ₹20L Services) |
| `28` | Andhra Pradesh (Old) *(Legacy)* | Historical State | Category 1 | 22nd of following month | Replaced by 36 and 37 |
| `29` | Karnataka | State | Category 1 | 22nd of following month | Standard (₹40L Goods / ₹20L Services) |
| `30` | Goa | State | Category 1 | 22nd of following month | Standard (₹40L Goods / ₹20L Services) |
| `31` | Lakshadweep | UT without Legislature | Category 1 | 22nd of following month | Standard (₹40L Goods / ₹20L Services) |
| `32` | Kerala | State | Category 1 | 22nd of following month | Standard (₹40L Goods / ₹20L Services) |
| `33` | Tamil Nadu | State | Category 1 | 22nd of following month | Standard (₹40L Goods / ₹20L Services) |
| `34` | Puducherry | UT with Legislature | Category 1 | 22nd of following month | Special Category (₹20L Goods / ₹20L Services) |
| `35` | Andaman and Nicobar Islands | UT without Legislature | Category 1 | 22nd of following month | Standard (₹40L Goods / ₹20L Services) |
| `36` | Telangana | State | Category 1 | 22nd of following month | Special Category (₹20L Goods / ₹20L Services) |
| `37` | Andhra Pradesh | State | Category 1 | 22nd of following month | Standard (₹40L Goods / ₹20L Services) |
| `38` | Ladakh | UT without Legislature | Category 2 | 24th of following month | Standard (₹40L Goods / ₹20L Services) |
| `97` | Other Territory | Continental Shelf / EEZ | N/A | N/A | Governed by Section 7(5)(a) IGST Act |
| `99` | Centre Jurisdiction | Special / Non-Resident | N/A | N/A | Governed by CBIC Central Jurisdiction |

### CA Confirmation Checklist & Decisions
- [ ] Confirm that clients registered under merged UT Code `26` can reconcile supplier invoices carrying legacy Code `25`.
- [ ] Validate that calendar deadlines for QRMP quarterly GSTR-3B automatically dynamically resolve to the 22nd (Category 1) or 24th (Category 2) based strictly on the client's GSTIN state prefix.
- [ ] Confirm system handling for Special Category states where the goods registration threshold is ₹20 Lakhs (e.g. Uttarakhand, Sikkim) or ₹10 Lakhs (e.g. Nagaland, Manipur) rather than ₹40 Lakhs.

---

## RULE-16: Annual Aggregate Turnover (AATO) Bands & Compliance Thresholds

### Statutory Provisions & Legal Context
- **Section 2(6) of CGST Act, 2017**: "Aggregate turnover" means the aggregate value of all taxable supplies, exempt supplies, exports of goods or services, and inter-state supplies of persons having the same PAN, computed on an all-India basis, excluding inward supplies liable under reverse charge.
- **Section 10(1) & 10(2) of CGST Act**: Composition scheme cap of ₹1.5 Crore for manufacturers and traders of goods (₹75 Lakhs for Special Category States).
- **Notification No. 10/2019-Central Tax**: Exemption threshold of ₹40 Lakhs for exclusive suppliers of goods in standard states.
- **Proviso to Section 39(1) & Rule 61A**: Taxpayers with aggregate turnover up to ₹5 Crore in preceding FY can opt into the QRMP scheme.
- **Notification No. 78/2020-Central Tax (dated 15-Oct-2020)**: HSN digit declaration rules:
  - Turnover $\le$ ₹5 Crore: 4-digit HSN mandatory for B2B supplies (optional for B2C).
  - Turnover > ₹5 Crore: 6-digit HSN mandatory for all outward supplies (both B2B and B2C).
- **Rule 48(4) & Notification No. 10/2023-Central Tax (effective 01-Aug-2023)**: Mandatory electronic invoicing (e-invoicing) for registered persons whose aggregate turnover exceeds **₹5 Crore in any preceding financial year** from 2017-18 onwards.
- **Section 44 Proviso & Notification No. 32/2023-Central Tax**: Annual Return Form GSTR-9 exempted for taxpayers with aggregate turnover up to ₹2 Crore. GSTR-9C reconciliation statement mandatory only for turnover exceeding ₹5 Crore.

### Statutory AATO Band Specifications

```mermaid
flowchart TD
    Band1["Band 1: below_40l<br/>Turnover < ₹40 Lakhs"]
    Band2["Band 2: 40l_to_1_5cr<br/>Turnover ₹40 Lakhs to ₹1.5 Crores"]
    Band3["Band 3: 1_5cr_to_5cr<br/>Turnover ₹1.5 Crores to ₹5 Crores"]
    Band4["Band 4: above_5cr<br/>Turnover > ₹5 Crores"]

    Band1 -->|Voluntary Registration| EligibleComposition1[Composition Eligible]
    Band1 -->|Exclusive Goods| RegistrationExempt[Exemption from Mandatory Registration]
    Band1 --> GSTR9Exempt1[GSTR-9 Exempted]

    Band2 --> MandatoryReg1[Mandatory Registration]
    Band2 --> EligibleComposition2[Composition Ceiling: ₹1.5 Cr]
    Band2 --> EligibleQRMP1[Eligible for QRMP Scheme]
    Band2 --> HSN4Digit1[4-Digit HSN for B2B]

    Band3 --> IneligibleComposition1[Composition Strictly Ineligible]
    Band3 --> EligibleQRMP2[QRMP Scheme Ceiling: ₹5 Cr]
    Band3 --> HSN4Digit2[4-Digit HSN for B2B]
    Band3 --> GSTR9Mandatory1[Mandatory GSTR-9 Annual Return]

    Band4 --> IneligibleQRMP1[QRMP Ineligible: Mandatory Monthly Filing]
    Band4 --> MandatoryEInv[Mandatory E-Invoicing: Rule 48-4]
    Band4 --> HSN6Digit[Mandatory 6-Digit HSN for All Supplies]
    Band4 --> GSTR9C[Mandatory GSTR-9 & GSTR-9C Reconciliation]
```

### AATO Band Matrix & Engine Rules

| AATO Band Code | Annual Turnover Range | Permitted Schemes | HSN Digits Required | E-Invoicing Applicable? | Annual Return Obligation |
|---|---|---|---|---|---|
| `below_40l` | Below ₹40,00,000 | Regular, QRMP, Composition, Unregistered | 4 Digits (Optional B2C) | No | Exempt (Section 44 Proviso) |
| `40l_to_1_5cr` | ₹40,00,000 to ₹1,50,00,000 | Regular, QRMP, Composition | 4 Digits (B2B Mandatory) | No | Exempt if $\le$ ₹2 Cr (Notif. 32/2023-CT) |
| `1_5cr_to_5cr` | ₹1,50,00,001 to ₹5,00,00,000 | Regular, QRMP | 4 Digits (B2B Mandatory) | No | GSTR-9 Mandatory; GSTR-9C Exempt |
| `above_5cr` | Above ₹5,00,00,000 | Regular Only | 6 Digits (B2B & B2C Mandatory) | **Yes (Mandatory)** | GSTR-9 & GSTR-9C Mandatory |

### CA Confirmation Checklist & Decisions
- [ ] Confirm that selecting `above_5cr` during client onboarding permanently hides or disables the "Composition" and "QRMP" options in the scheme selector.
- [ ] Confirm validation rule: For clients with `above_5cr`, outward invoice entries missing valid 6-digit HSN codes must trigger a high-severity compliance warning.
- [ ] Confirm whether aggregate turnover calculation includes exempt supplies (e.g. sale of printed books under HSN 4901) when checking eligibility for the ₹1.5 Crore composition cap.

---

## RULE-17: Statutory GST Schemes (Regular vs QRMP vs Composition)

### Statutory Provisions & Legal Context
- **Regular Scheme**: Governed by Sections 37, 38, and 39 of CGST Act. Monthly filing of GSTR-1 by 11th and GSTR-3B by 20th. Full input tax credit available subject to Section 16, 17, and GSTR-2B matching.
- **QRMP (Quarterly Return Monthly Payment) Scheme**: Governed by Section 39(1) Proviso and Rule 61A. Designed to alleviate compliance overhead for SME taxpayers with turnover up to ₹5 Crore:
  - Inward credit available via quarterly GSTR-2B.
  - Optional Invoice Furnishing Facility (IFF) for Month 1 and Month 2 to pass ITC to B2B buyers.
  - Monthly cash deposit via Form PMT-06 by the 25th using Fixed Sum Method (35%) or Self Assessment Method (SAM).
  - Quarterly GSTR-1 by 13th and quarterly GSTR-3B by 22nd or 24th.
- **Composition Levy Scheme**: Governed by Section 10 of CGST Act. Simplified tax framework for small local retailers and traders:
  - Low fixed tax rate: 1% of turnover (0.5% CGST + 0.5% SGST) for traders and manufacturers of goods.
  - **Zero Input Tax Credit**: Section 10(2)(d) strictly prohibits availing any ITC.
  - **No Tax Collection**: The taxpayer cannot issue a Tax Invoice or collect tax from customers. Must issue a "Bill of Supply" with mandatory caption: *"composition taxable person, not eligible to collect tax on supplies"*.
  - **Prohibition on Inter-State Outward Supplies**: Section 10(2)(a) prohibits making inter-state outward supplies of goods.
  - Simple quarterly tax payment challan **CMP-08** by the 18th of the month following each quarter; annual return Form **GSTR-4** by 30th April.

### Scheme Comparison Matrix

| Statutory Characteristic | Regular Scheme | QRMP Scheme | Composition Scheme (Section 10) | Unregistered Merchant |
|---|---|---|---|---|
| **Turnover Ceiling** | No upper limit | Preceding FY $\le$ ₹5 Crore | Preceding FY $\le$ ₹1.5 Crore (₹75L Special) | Preceding FY < Registration Threshold |
| **Outward Document Issued** | Tax Invoice (Sec 31) | Tax Invoice (Sec 31) | Bill of Supply (Sec 31(3)(c)) | Retail / Cash Memo |
| **Tax Charged to Customer?** | Yes (Item GST Rates) | Yes (Item GST Rates) | **No** (Cannot collect tax) | No |
| **Input Tax Credit (ITC)** | Yes (Full via GSTR-2B) | Yes (Full via GSTR-2B) | **No** (Zero ITC allowed) | No |
| **Monthly Upload / Return** | GSTR-1 (11th) | Optional IFF B2B (13th) | None | None |
| **Monthly Tax Payment** | GSTR-3B Cash (20th) | PMT-06 Challan (25th) | None | None |
| **Quarterly Return** | None (pure monthly) | GSTR-1 (13th) & GSTR-3B (22nd/24th) | Form CMP-08 (18th) | None |
| **Annual Return** | GSTR-9 / 9C | GSTR-9 / 9C | Form GSTR-4 (30th April) | None |
| **Inter-State Outward Sales** | Permitted without restriction | Permitted without restriction | **Strictly Prohibited** (Sec 10(2)(a)) | Exempt within thresholds |
| **Inter-State Inward Purchases** | Permitted (IGST claimed) | Permitted (IGST claimed) | Permitted (IGST costed to expense) | Permitted |

### CA Confirmation Checklist & Decisions
- [ ] Confirm that if an invoice with inter-state Place of Supply (POS $\neq$ Client State) is entered for a client on the "Composition" scheme, the system generates an immediate error blocking return preparation.
- [ ] Confirm handling of PMT-06 Fixed Sum Method: Verify whether the 35% calculation applies to total tax paid in cash in the preceding quarter's GSTR-3B, or 100% of net tax if the preceding period was filed monthly.
- [ ] Confirm that for Composition clients, all purchase bill input tax amounts are automatically categorized as cost of goods rather than entering the electronic credit ledger.

---

## RULE-18: State Jurisdiction Determination & Intra-State vs Inter-State Supply Classification

### Statutory Provisions & Legal Context
- **Sections 7 and 8 of the Integrated Goods and Services Tax (IGST) Act, 2017**:
  - **Intra-State Supply (Section 8)**: A supply of goods or services where the **location of the supplier** and the **place of supply (POS)** are in the same State or same Union Territory.
    $$\text{Tax Levied} = \text{CGST} + \text{SGST} \quad (\text{or } \text{CGST} + \text{UTGST})$$
  - **Inter-State Supply (Section 7)**: A supply of goods or services where the **location of the supplier** and the **place of supply (POS)** are in:
    1. Two different States;
    2. Two different Union Territories; or
    3. A State and a Union Territory.
    $$\text{Tax Levied} = \text{IGST}$$
- **State Jurisdiction Extraction**:
  - The first two digits of a supplier's GSTIN unambiguously define their primary State Tax Jurisdiction.
  - Inward purchase supply classification is determined by comparing `supplierGstin.slice(0, 2)` against `clientGstin.slice(0, 2)` (or the designated delivery Place of Supply).
- **Union Territory Goods and Services Tax Act, 2017 (UTGST Act)**:
  - Applies exclusively to Union Territories without a legislature: Chandigarh (`04`), Dadra and Nagar Haveli and Daman and Diu (`26`), Lakshadweep (`31`), Andaman and Nicobar Islands (`35`), and Ladakh (`38`).
  - UTs with their own legislative assemblies (Delhi `07`, Puducherry `34`, Jammu and Kashmir `01`) are governed by their respective State GST (SGST) Acts.
- **Reporting Unification in GSTR-3B**:
  - On the official GST Portal, Form GSTR-3B Table 3.1 combines State Tax and Union Territory Tax into a unified column labeled **"State / UT Tax"**.

### Classification Decision Flowchart

```mermaid
flowchart TD
    Start["Invoice Ingestion: Supplier GSTIN & Recipient GSTIN"] --> Extract["Extract Supplier State Code: Positions 1-2<br/>Extract POS State Code: Positions 1-2"]
    
    Extract --> Compare{"Supplier State == POS State?"}
    
    Compare -->|"YES: Intra-State Supply"| CheckUT{"Is State a UT without Legislature?<br/>04, 26, 31, 35, 38"}
    CheckUT -->|"YES"| ApplyCGST_UTGST["Apply CGST + UTGST<br/>Split Rate 50% / 50%"]
    CheckUT -->|"NO"| ApplyCGST_SGST["Apply CGST + SGST<br/>Split Rate 50% / 50%"]
    
    Compare -->|"NO: Inter-State Supply"| ApplyIGST["Apply IGST<br/>Single Tax Component at 100% Rate"]
    
    ApplyCGST_UTGST --> MapGSTR3B["Map to Table 3.1 & 4A<br/>State/UT Tax Column"]
    ApplyCGST_SGST --> MapGSTR3B
    ApplyIGST --> MapGSTR3B_IGST["Map to Table 3.1 & 4A<br/>Integrated Tax Column"]
```

### Risk & Financial Exposure if Misclassified
1. **Wrong Tax Type Deposited (Section 77 CGST Act & Section 19 IGST Act)**:
   - If an intra-state supply is wrongly reported and paid as IGST (or vice versa), the taxpayer must pay the correct tax (CGST + SGST) and claim a refund for the wrongly paid IGST.
   - While Section 77(2) waives interest on the correct tax in such cases, the refund cycle locks working capital for months.
2. **Ineligible ITC Availment**: If a retail shop in Maharashtra (27) pays CGST + SGST on an invoice issued by a supplier in Gujarat (24) showing Gujarat CGST/SGST, the Maharashtra buyer cannot avail that credit. The credit is legally invalid and must be reversed with interest.

### CA Confirmation Checklist & Decisions
- [ ] Confirm that invoice OCR extraction flags any invoice where `Supplier State != Recipient State` but the invoice footer calculates CGST + SGST instead of IGST.
- [ ] Confirm that UTGST transactions are stored internally with a distinct `tax_type: 'utgst'` flag for ledger precision, but mapped to the `"state_ut_tax"` column in GSTR-1 and GSTR-3B offline JSON exports.
- [ ] Confirm place of supply determination for over-the-counter (OTC) retail cash sales where recipient GSTIN is absent (defaults to supplier's state under Section 10(1)(c) of IGST Act).

---

## RULE-19: GSTR-1 Offline JSON Schema & Sales Intake Validation Rules

> [!WARNING]
> **TODO(CA-VERIFY): VALIDATE GSTR-1 JSON SCHEMA & SALES INTAKE IN OFFICIAL GSTN OFFLINE UTILITY**
> GSTR-1 JSON schema validated against GSTN technical documentation; must be validated with an authentic outward sales register in the official GSTN offline utility.

### Statutory Provisions & Legal Context
- **Section 37 of the CGST Act, 2017**: Every registered person must furnish electronically the details of outward supplies of goods or services or both effected during a tax period on or before the eleventh day of the month succeeding the said tax period (or thirteenth day for QRMP scheme).
- **Rule 59 of the CGST Rules, 2017**: Prescribes Form GSTR-1 and details required for outward supplies:
  - Table 4: Taxable outward supplies made to registered persons (B2B, reverse charge supplies).
  - Table 9B: Credit and debit notes issued to registered persons (CDNR).
- **GSTN GSTR-1 Offline Tool Specification (v1.4 / v1.5)**: Requires structured JSON payloads containing:
  - Root metadata: `gstin`, `fp` (`MMYYYY`), `version`, `hash`, `cur_gt`, `gt`.
  - Table 4 array: `b2b` grouped by counterparty `ctin`, invoice details `inv` (`inum`, `idt` strictly in `DD-MM-YYYY`, `val`, `pos`, `rchrg`, `inv_typ`), and item breakdown `itms` (`num`, `itm_det` with `txval`, `rt`, `iamt`, `camt`, `samt`, `csamt`).
  - Table 9B array: `cdnr` grouped by counterparty `ctin`, note details `nt` (`nt_num`, `nt_dt` in `DD-MM-YYYY`, `ntty` `C` or `D`, `inum`, `idt`, `val`, `pos`, `rchrg`), and item breakdown `itms`.
- **Notification No. 12/2024-Central Tax (dated 10-Jul-2024)**: Introduces **Form GSTR-1A**, allowing taxpayers to amend or add outward supply records after GSTR-1 submission but before GSTR-3B filing. Direct edits to previously submitted outward liabilities are strictly barred; all corrections must proceed through statutory Form GSTR-1A.
- **Sections 7 & 8 of the Integrated Goods and Services Tax (IGST) Act, 2017**: Outward supply tax classification:
  - Intra-State: Supplier State equals Place of Supply (POS) $\rightarrow$ 50% CGST + 50% SGST (or CGST + UTGST for Union Territories without legislature: `04`, `26`, `31`, `35`, `38`).
  - Inter-State: Supplier State differs from POS $\rightarrow$ 100% IGST.
- **GSTN Luhn Modulo-36 Checksum**: The 15th character of every registered buyer's GSTIN must mathematically validate against the first 14 characters using the official modulo-36 weighted algorithm.

### Proposed Engine Logic & Config Assumption
```typescript
export interface Gstr1B2bItem {
  num: number;
  itm_det: {
    txval: number;
    rt: number;
    iamt: number;
    camt: number;
    samt: number;
    csamt: number;
  };
}

export interface Gstr1B2bInvoice {
  inum: string;
  idt: string; // Strictly DD-MM-YYYY
  val: number;
  pos: string; // 2-digit state code
  rchrg: 'Y' | 'N';
  inv_typ: 'R' | 'DE' | 'SEWP' | 'SEWOP';
  itms: Gstr1B2bItem[];
}

export interface Gstr1B2bGroup {
  ctin: string;
  inv: Gstr1B2bInvoice[];
}

export interface Gstr1Payload {
  gstin: string;
  fp: string; // MMYYYY
  version: 'GST1.4' | 'GST1.5';
  hash: string;
  cur_gt: number;
  gt: number;
  b2b: Gstr1B2bGroup[];
  cdnr: Array<{
    ctin: string;
    nt: Array<{
      nt_num: string;
      nt_dt: string; // DD-MM-YYYY
      ntty: 'C' | 'D';
      inum: string;
      idt: string; // DD-MM-YYYY
      val: number;
      pos: string;
      rchrg: 'Y' | 'N';
      itms: Gstr1B2bItem[];
    }>;
  }>;
}
```

### Risk & Financial Exposure if Miscalculated
1. **DRC-01B Automated Notices under Rule 88C**: If outward liabilities in GSTR-1 diverge from GSTR-3B Table 3.1, the GST portal issues automated DRC-01B demand notices. The taxpayer has only 7 days to pay or explain, failing which subsequent GSTR-1 filing is blocked under Rule 59(6).
2. **Buyer ITC Blockage (Section 16(2)(aa))**: If outward invoices contain a mistyped invoice number, invalid date format, or incorrect GSTIN checksum, the invoice fails to populate in the buyer's GSTR-2B, leading to disputed vendor relations and lost business.
3. **Wrong Tax Type Working Capital Loss (Section 77 CGST Act)**: Misclassifying an intra-state supply as IGST forces the taxpayer to deposit CGST + SGST in cash and wait months for an IGST refund.

### CA Confirmation Checklist & Decisions
- [ ] **TODO(CA-VERIFY)**: Confirm that the exported GSTR-1 JSON artifact imports into the latest official GSTN GSTR-1 Offline Utility without any JSON schema or structural rejection errors.
- [ ] Confirm that all dates in the GSTR-1 JSON output strictly follow `DD-MM-YYYY` format without time components or ISO 8601 strings.
- [ ] Confirm that sales CSV intake accurately verifies the Luhn mod-36 checksum on buyer GSTINs and quarantines invalid records before staging.
- [ ] Confirm that post-approval outward liability mutations are blocked, requiring any correction prior to GSTR-3B to be routed via Form GSTR-1A.
- [ ] Confirm that statutory interest is referenced strictly as *"Interest under Section 50"* without quoting any hardcoded percentage.
- [ ] Confirm that IMS deemed acceptance is referenced strictly as: *"Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."*

---

## Chartered Accountant Formal Sign-Off Section

Please complete this sign-off section upon reviewing and ratifying the provisions outlined in this document.

| Review Field | Reviewer Entry |
|---|---|
| **Chartered Accountant / Firm Name** | __________________________________________________ |
| **ICAI Membership Number** | __________________________________________________ |
| **Firm Registration Number (FRN)** | __________________________________________________ |
| **Review Date** | ____________________ |
| **Approval Status** | `[  ] APPROVED AS WRITTEN` <br> `[  ] APPROVED WITH ANNOTATIONS` <br> `[  ] REVISIONS REQUESTED` |
| **Specific Exceptions / Annotations** | __________________________________________________ |
| **Signature / Digital Stamp** | __________________________________________________ |
