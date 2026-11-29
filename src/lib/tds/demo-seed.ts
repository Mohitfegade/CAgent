import { findTdsNatureRule, getTdsRulesConfig } from './rules';
import {
  TdsDeductorProfileSchema,
  TdsDepositRecordSchema,
  TdsEntryRecordSchema,
  VendorRecordSchema,
  type TdsDeductorProfile,
  type TdsDepositRecord,
  type TdsEntryRecord,
  type VendorRecord,
} from './types';

const DEFAULT_DEMO_FIRM_ID = '11111111-1111-4111-8111-111111111111';
const DEFAULT_DEMO_CLIENT_ID = '33333333-3333-4333-8333-333333333333';
const BASE_TIMESTAMP = '2026-11-29T06:30:00.000Z';

const B_0 = BigInt(0);
const B_1 = BigInt(1);
const B_2 = BigInt(2);
const B_100 = BigInt(100);
const B_10000 = BigInt(10000);
const B_1800 = BigInt(1800); // 18% GST in bps

function rupeesToPaise(rupees: number): bigint {
  return BigInt(rupees) * B_100;
}

function mulBpsHalfUp(amountPaise: bigint, bps: number): bigint {
  if (amountPaise === B_0 || bps === 0) return B_0;
  const prod = amountPaise * BigInt(bps);
  const q = prod / B_10000;
  const r = prod % B_10000;
  return r * B_2 >= B_10000 ? q + B_1 : q;
}

function computeBillAmounts(params: {
  baseRupees: number;
  gstBps?: bigint;
  rateBps: number;
  cumulativeBasePaise?: bigint;
  priorTdsPaise?: bigint;
}): {
  grossPaise: number;
  gstPaise: number;
  basePaise: number;
  rateBps: number;
  tdsPaise: number;
  netPayablePaise: number;
} {
  const base = rupeesToPaise(params.baseRupees);
  const gstBps = params.gstBps ?? B_0;
  const gst = gstBps === B_0 ? B_0 : mulBpsHalfUp(base, Number(gstBps));
  const gross = base + gst;
  const taxableBaseForTds = params.cumulativeBasePaise ?? base;
  const grossTds = mulBpsHalfUp(taxableBaseForTds, params.rateBps);
  const tds = grossTds - (params.priorTdsPaise ?? B_0);
  const netPayable = gross - tds;

  return {
    grossPaise: Number(gross),
    gstPaise: Number(gst),
    basePaise: Number(base),
    rateBps: params.rateBps,
    tdsPaise: Number(tds),
    netPayablePaise: Number(netPayable),
  };
}

export interface DemoTdsSeedBundle {
  deductorProfile: TdsDeductorProfile;
  vendors: VendorRecord[];
  entries: TdsEntryRecord[];
  deposits: TdsDepositRecord[];
}

/**
 * Builds 8 realistic Income-tax TDS vendor/payment scenarios (Section 393, ITA 2025)
 * covering all 5 entry statuses (`to_deduct`, `deducted`, `deposited`, `below_threshold`,
 * `not_applicable`) and compliance edge cases (GST exclusion, cumulative 94C catch-up,
 * missing PAN 20%, unconfirmed nature suggestion, Form 121 lower deduction certificate,
 * and Challan 281 deposit). All monetary amounts use exact integer paise via BigInt.
 */
export function getDemoTdsSeedForClient(
  clientId: string,
  options?: { firmId?: string }
): DemoTdsSeedBundle {
  const firmId = options?.firmId ?? DEFAULT_DEMO_FIRM_ID;
  const cfg = getTdsRulesConfig();

  const contractorOtherRule = findTdsNatureRule('CONTRACTOR_OTHER', cfg);
  const contractorIndHufRule = findTdsNatureRule('CONTRACTOR_IND_HUF', cfg);
  const professionalRule = findTdsNatureRule('PROFESSIONAL_FEES', cfg);
  const rentLandBldgRule = findTdsNatureRule('RENT_LAND_BLDG', cfg);
  const technicalRule = findTdsNatureRule('TECHNICAL_FEES', cfg);

  if (
    !contractorOtherRule ||
    !contractorIndHufRule ||
    !professionalRule ||
    !rentLandBldgRule ||
    !technicalRule
  ) {
    throw new Error('Missing expected TDS nature rules in src/lib/rules/tds.json');
  }

  const deductorProfile = TdsDeductorProfileSchema.parse({
    id: 'd0000001-0001-4000-8000-000000000001',
    firmId,
    clientId,
    tan: 'MUMS12345E',
    entityType: 'company',
    prevFyTurnoverPaise: Number(rupeesToPaise(45_000_000)), // Rs 4.50 Cr
    taxAuditApplicable: true,
  });

  const vendor1Id = 'd1000001-0001-4000-8000-000000000001';
  const vendor2Id = 'd1000001-0002-4000-8000-000000000002';
  const vendor3Id = 'd1000001-0003-4000-8000-000000000003';
  const vendor4Id = 'd1000001-0004-4000-8000-000000000004';
  const vendor5Id = 'd1000001-0005-4000-8000-000000000005';
  const vendor6Id = 'd1000001-0006-4000-8000-000000000006';
  const vendor7Id = 'd1000001-0007-4000-8000-000000000007';
  const vendor8Id = 'd1000001-0008-4000-8000-000000000008';

  const rawVendors: VendorRecord[] = [
    // 1. Contractor (Company, 94C, 2%)
    {
      id: vendor1Id,
      firmId,
      clientId,
      name: 'Sahyadri Precision Fabricators Pvt Ltd',
      pan: 'AABCS4512C',
      panStatus: 'valid',
      entityType: 'company',
      lowerDeductionCert: null,
      phone: '+919820100001',
      createdAt: BASE_TIMESTAMP,
      updatedAt: BASE_TIMESTAMP,
    },
    // 2. Contractor (Ind/HUF, 94C, 1% — cumulative threshold crossing)
    {
      id: vendor2Id,
      firmId,
      clientId,
      name: 'Ramesh Kulkarni Civil Works',
      pan: 'ABCPK7812L',
      panStatus: 'valid',
      entityType: 'individual',
      lowerDeductionCert: null,
      phone: '+919820100002',
      createdAt: BASE_TIMESTAMP,
      updatedAt: BASE_TIMESTAMP,
    },
    // 3. Missing PAN (20% higher TDS rate)
    {
      id: vendor3Id,
      firmId,
      clientId,
      name: 'Shree Ganesh Transport Agency',
      pan: null,
      panStatus: 'missing',
      entityType: 'firm',
      lowerDeductionCert: null,
      phone: '+919820100003',
      createdAt: BASE_TIMESTAMP,
      updatedAt: BASE_TIMESTAMP,
    },
    // 4. Unconfirmed nature suggestion
    {
      id: vendor4Id,
      firmId,
      clientId,
      name: 'Apex Digital Consultants LLP',
      pan: 'AADFA8821M',
      panStatus: 'valid',
      entityType: 'firm',
      lowerDeductionCert: null,
      phone: '+919820100004',
      createdAt: BASE_TIMESTAMP,
      updatedAt: BASE_TIMESTAMP,
    },
    // 5. Form 121 Lower Deduction Certificate (94J reduced 10% -> 2.5%)
    {
      id: vendor5Id,
      firmId,
      clientId,
      name: 'Mehta & Associates Chartered Accountants',
      pan: 'AABFM7341K',
      panStatus: 'valid',
      entityType: 'firm',
      lowerDeductionCert: {
        certificateNo: '121/2026-27/MUM/004192',
        formName: cfg.forms.lower_deduction_certificate,
        natureCode: professionalRule.nature_code,
        reducedRateBps: 250,
        validFrom: '2026-04-01',
        validTo: '2027-03-31',
        maxAggregatePaise: Number(rupeesToPaise(500_000)),
      },
      phone: '+919820100005',
      createdAt: BASE_TIMESTAMP,
      updatedAt: BASE_TIMESTAMP,
    },
    // 6. Office Rent (94I, 10%, already deposited)
    {
      id: vendor6Id,
      firmId,
      clientId,
      name: 'Kalyani Commercial Properties Pvt Ltd',
      pan: 'AAACK5120R',
      panStatus: 'valid',
      entityType: 'company',
      lowerDeductionCert: null,
      phone: '+919820100006',
      createdAt: BASE_TIMESTAMP,
      updatedAt: BASE_TIMESTAMP,
    },
    // 7. Technical Support (94J(a), below threshold)
    {
      id: vendor7Id,
      firmId,
      clientId,
      name: 'CloudBridge Tech Solutions Pvt Ltd',
      pan: 'AABCC9087Q',
      panStatus: 'valid',
      entityType: 'company',
      lowerDeductionCert: null,
      phone: '+919820100007',
      createdAt: BASE_TIMESTAMP,
      updatedAt: BASE_TIMESTAMP,
    },
    // 8. Reimbursement / Exempt (not applicable)
    {
      id: vendor8Id,
      firmId,
      clientId,
      name: 'Nitin Deshmukh',
      pan: 'ABCPD3319N',
      panStatus: 'valid',
      entityType: 'individual',
      lowerDeductionCert: null,
      phone: '+919820100008',
      createdAt: BASE_TIMESTAMP,
      updatedAt: BASE_TIMESTAMP,
    },
  ];

  const vendors = rawVendors.map((v) => VendorRecordSchema.parse(v));

  const scenario1Amounts = computeBillAmounts({
    baseRupees: 45_000,
    gstBps: B_1800,
    rateBps: contractorOtherRule.rate_bps_with_pan,
  });

  // Scenario 2: 2 prior below-threshold bills (Rs 30,000 each) + 3rd bill Rs 55,000 -> cumulative Rs 1,15,000
  const scenario2Bill1Amounts = computeBillAmounts({
    baseRupees: 30_000,
    rateBps: 0,
  });
  const scenario2Bill2Amounts = computeBillAmounts({
    baseRupees: 30_000,
    rateBps: 0,
  });
  const scenario2Bill3Amounts = computeBillAmounts({
    baseRupees: 55_000,
    rateBps: contractorIndHufRule.rate_bps_with_pan,
    cumulativeBasePaise: rupeesToPaise(115_000),
    priorTdsPaise: B_0,
  });

  const scenario3Amounts = computeBillAmounts({
    baseRupees: 40_000,
    gstBps: B_1800,
    rateBps: contractorOtherRule.rate_bps_no_pan,
  });

  const scenario4Amounts = computeBillAmounts({
    baseRupees: 60_000,
    gstBps: B_1800,
    rateBps: professionalRule.rate_bps_with_pan,
  });

  const scenario5Amounts = computeBillAmounts({
    baseRupees: 120_000,
    gstBps: B_1800,
    rateBps: 250, // Form 121 reduced rate (2.5%)
  });

  const scenario6Amounts = computeBillAmounts({
    baseRupees: 65_000,
    gstBps: B_1800,
    rateBps: rentLandBldgRule.rate_bps_with_pan,
  });

  const scenario7Amounts = computeBillAmounts({
    baseRupees: 25_000,
    gstBps: B_1800,
    rateBps: 0,
  });

  const scenario8Amounts = computeBillAmounts({
    baseRupees: 12_500,
    gstBps: B_0,
    rateBps: 0,
  });

  const rawEntries: TdsEntryRecord[] = [
    // Scenario 1: to_deduct — Contractor Company 94C (2% on Rs 45,000 excl. 18% GST)
    {
      id: 'd2000001-0001-4000-8000-000000000001',
      firmId,
      clientId,
      billId: 'b2000001-0001-4000-8000-000000000001',
      vendorId: vendor1Id,
      vendorName: vendors[0].name,
      vendorPan: vendors[0].pan,
      vendorPanStatus: vendors[0].panStatus,
      fy: '2026-27',
      period: '112026',
      natureCode: contractorOtherRule.nature_code,
      paymentCode: contractorOtherRule.payment_code,
      natureConfirmed: true,
      ...scenario1Amounts,
      creditDate: '2026-11-12',
      paymentDate: null,
      deductDate: '2026-11-12',
      dueDate: '2026-12-07',
      status: 'to_deduct',
      blockerCodes: [],
      version: 1,
      createdAt: BASE_TIMESTAMP,
      updatedAt: BASE_TIMESTAMP,
    },
    // Scenario 2 (Bill 1/3): prior below-threshold Rs 30,000
    {
      id: 'd2000001-0002-4000-8000-000000000011',
      firmId,
      clientId,
      billId: 'b2000001-0002-4000-8000-000000000011',
      vendorId: vendor2Id,
      vendorName: vendors[1].name,
      vendorPan: vendors[1].pan,
      vendorPanStatus: vendors[1].panStatus,
      fy: '2026-27',
      period: '062026',
      natureCode: contractorIndHufRule.nature_code,
      paymentCode: contractorIndHufRule.payment_code,
      natureConfirmed: true,
      ...scenario2Bill1Amounts,
      creditDate: '2026-06-12',
      paymentDate: '2026-06-15',
      deductDate: '2026-06-12',
      dueDate: '2026-07-07',
      status: 'below_threshold',
      blockerCodes: [],
      version: 1,
      createdAt: BASE_TIMESTAMP,
      updatedAt: BASE_TIMESTAMP,
    },
    // Scenario 2 (Bill 2/3): prior below-threshold Rs 30,000 (cumulative Rs 60,000 <= Rs 1,00,000)
    {
      id: 'd2000001-0002-4000-8000-000000000012',
      firmId,
      clientId,
      billId: 'b2000001-0002-4000-8000-000000000012',
      vendorId: vendor2Id,
      vendorName: vendors[1].name,
      vendorPan: vendors[1].pan,
      vendorPanStatus: vendors[1].panStatus,
      fy: '2026-27',
      period: '092026',
      natureCode: contractorIndHufRule.nature_code,
      paymentCode: contractorIndHufRule.payment_code,
      natureConfirmed: true,
      ...scenario2Bill2Amounts,
      creditDate: '2026-09-18',
      paymentDate: '2026-09-20',
      deductDate: '2026-09-18',
      dueDate: '2026-10-07',
      status: 'below_threshold',
      blockerCodes: [],
      version: 1,
      createdAt: BASE_TIMESTAMP,
      updatedAt: BASE_TIMESTAMP,
    },
    // Scenario 2 (Bill 3/3): to_deduct — 3rd bill Rs 55,000 crosses Rs 1,00,000 FY aggregate, deducting 1% on full cumulative Rs 1,15,000
    {
      id: 'd2000001-0002-4000-8000-000000000002',
      firmId,
      clientId,
      billId: 'b2000001-0002-4000-8000-000000000002',
      vendorId: vendor2Id,
      vendorName: vendors[1].name,
      vendorPan: vendors[1].pan,
      vendorPanStatus: vendors[1].panStatus,
      fy: '2026-27',
      period: '112026',
      natureCode: contractorIndHufRule.nature_code,
      paymentCode: contractorIndHufRule.payment_code,
      natureConfirmed: true,
      ...scenario2Bill3Amounts,
      creditDate: '2026-11-15',
      paymentDate: null,
      deductDate: '2026-11-15',
      dueDate: '2026-12-07',
      status: 'to_deduct',
      blockerCodes: [],
      version: 1,
      createdAt: BASE_TIMESTAMP,
      updatedAt: BASE_TIMESTAMP,
    },
    // Scenario 3: to_deduct — Missing PAN (20% higher TDS rate)
    {
      id: 'd2000001-0003-4000-8000-000000000003',
      firmId,
      clientId,
      billId: 'b2000001-0003-4000-8000-000000000003',
      vendorId: vendor3Id,
      vendorName: vendors[2].name,
      vendorPan: vendors[2].pan,
      vendorPanStatus: vendors[2].panStatus,
      fy: '2026-27',
      period: '112026',
      natureCode: contractorOtherRule.nature_code,
      paymentCode: contractorOtherRule.payment_code,
      natureConfirmed: true,
      ...scenario3Amounts,
      creditDate: '2026-11-16',
      paymentDate: null,
      deductDate: '2026-11-16',
      dueDate: '2026-12-07',
      status: 'to_deduct',
      blockerCodes: ['MISSING_PAN'],
      version: 1,
      createdAt: BASE_TIMESTAMP,
      updatedAt: BASE_TIMESTAMP,
    },
    // Scenario 4: to_deduct — Unconfirmed nature suggestion
    {
      id: 'd2000001-0004-4000-8000-000000000004',
      firmId,
      clientId,
      billId: 'b2000001-0004-4000-8000-000000000004',
      vendorId: vendor4Id,
      vendorName: vendors[3].name,
      vendorPan: vendors[3].pan,
      vendorPanStatus: vendors[3].panStatus,
      fy: '2026-27',
      period: '112026',
      natureCode: professionalRule.nature_code,
      paymentCode: professionalRule.payment_code,
      natureConfirmed: false,
      ...scenario4Amounts,
      creditDate: '2026-11-18',
      paymentDate: null,
      deductDate: '2026-11-18',
      dueDate: '2026-12-07',
      status: 'to_deduct',
      blockerCodes: ['UNCONFIRMED_NATURE'],
      version: 1,
      createdAt: BASE_TIMESTAMP,
      updatedAt: BASE_TIMESTAMP,
    },
    // Scenario 5: deducted — Form 121 Lower Deduction Certificate (94J reduced 10% -> 2.5%, awaiting deposit by 7th)
    {
      id: 'd2000001-0005-4000-8000-000000000005',
      firmId,
      clientId,
      billId: 'b2000001-0005-4000-8000-000000000005',
      vendorId: vendor5Id,
      vendorName: vendors[4].name,
      vendorPan: vendors[4].pan,
      vendorPanStatus: vendors[4].panStatus,
      fy: '2026-27',
      period: '112026',
      natureCode: professionalRule.nature_code,
      paymentCode: professionalRule.payment_code,
      natureConfirmed: true,
      ...scenario5Amounts,
      creditDate: '2026-11-18',
      paymentDate: '2026-11-20',
      deductDate: '2026-11-18',
      dueDate: '2026-12-07',
      status: 'deducted',
      blockerCodes: [],
      version: 1,
      createdAt: BASE_TIMESTAMP,
      updatedAt: BASE_TIMESTAMP,
    },
    // Scenario 6: deposited — Office Rent (94I, 10% on Rs 65,000, deposited with Challan 281 BSR)
    {
      id: 'd2000001-0006-4000-8000-000000000006',
      firmId,
      clientId,
      billId: 'b2000001-0006-4000-8000-000000000006',
      vendorId: vendor6Id,
      vendorName: vendors[5].name,
      vendorPan: vendors[5].pan,
      vendorPanStatus: vendors[5].panStatus,
      fy: '2026-27',
      period: '102026',
      natureCode: rentLandBldgRule.nature_code,
      paymentCode: rentLandBldgRule.payment_code,
      natureConfirmed: true,
      ...scenario6Amounts,
      creditDate: '2026-10-05',
      paymentDate: '2026-10-07',
      deductDate: '2026-10-05',
      dueDate: '2026-11-07',
      status: 'deposited',
      blockerCodes: [],
      version: 1,
      createdAt: BASE_TIMESTAMP,
      updatedAt: BASE_TIMESTAMP,
    },
    // Scenario 7: below_threshold — Technical Support (94J(a), Rs 25,000 < Rs 50,000 FY threshold)
    {
      id: 'd2000001-0007-4000-8000-000000000007',
      firmId,
      clientId,
      billId: 'b2000001-0007-4000-8000-000000000007',
      vendorId: vendor7Id,
      vendorName: vendors[6].name,
      vendorPan: vendors[6].pan,
      vendorPanStatus: vendors[6].panStatus,
      fy: '2026-27',
      period: '112026',
      natureCode: technicalRule.nature_code,
      paymentCode: technicalRule.payment_code,
      natureConfirmed: true,
      ...scenario7Amounts,
      creditDate: '2026-11-21',
      paymentDate: '2026-11-22',
      deductDate: '2026-11-21',
      dueDate: '2026-12-07',
      status: 'below_threshold',
      blockerCodes: [],
      version: 1,
      createdAt: BASE_TIMESTAMP,
      updatedAt: BASE_TIMESTAMP,
    },
    // Scenario 8: not_applicable — Reimbursement / Exempt supply (tdsPaise: 0)
    {
      id: 'd2000001-0008-4000-8000-000000000008',
      firmId,
      clientId,
      billId: 'b2000001-0008-4000-8000-000000000008',
      vendorId: vendor8Id,
      vendorName: vendors[7].name,
      vendorPan: vendors[7].pan,
      vendorPanStatus: vendors[7].panStatus,
      fy: '2026-27',
      period: '112026',
      natureCode: 'EXEMPT_REIMBURSEMENT',
      paymentCode: 'NONE',
      natureConfirmed: true,
      ...scenario8Amounts,
      creditDate: '2026-11-24',
      paymentDate: '2026-11-25',
      deductDate: '2026-11-24',
      dueDate: '2026-12-07',
      status: 'not_applicable',
      blockerCodes: [],
      version: 1,
      createdAt: BASE_TIMESTAMP,
      updatedAt: BASE_TIMESTAMP,
    },
  ];

  const entries = rawEntries.map((e) => TdsEntryRecordSchema.parse(e));

  const deposits: TdsDepositRecord[] = [
    TdsDepositRecordSchema.parse({
      id: 'd3000001-0001-4000-8000-000000000001',
      firmId,
      clientId,
      fy: '2026-27',
      period: '102026',
      paymentCode: rentLandBldgRule.payment_code,
      bsrCode: '0510002',
      challanRef: 'CHLN-281-20261105-00412',
      amountPaise: scenario6Amounts.tdsPaise,
      interestPaise: 0,
      lateFeePaise: 0,
      depositedOn: '2026-11-05',
      createdAt: BASE_TIMESTAMP,
    }),
  ];

  return {
    deductorProfile,
    vendors,
    entries,
    deposits,
  };
}

const defaultSeed = getDemoTdsSeedForClient(DEFAULT_DEMO_CLIENT_ID);

export const DEMO_TDS_DEDUCTOR_PROFILE: TdsDeductorProfile = defaultSeed.deductorProfile;
export const DEMO_TDS_VENDORS: VendorRecord[] = defaultSeed.vendors;
export const DEMO_TDS_ENTRIES: TdsEntryRecord[] = defaultSeed.entries;
export const DEMO_TDS_DEPOSITS: TdsDepositRecord[] = defaultSeed.deposits;
