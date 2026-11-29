import { addTaxHeadsPaise, getGstr3bRulesConfig, sumTaxHeadsPaise, zeroTaxHeadsPaise, zeroTaxLiabilityRowPaise } from './rules';
import {
  Gstr3bComputedSummarySchema,
  Gstr3bDiffRowSchema,
  Gstr3bPortalSummarySchema,
  Gstr3bRunRecordSchema,
  type Gstr3bBlockerFlag,
  type Gstr3bDiffRow,
  type Gstr3bEstimateSummary,
  type Gstr3bPortalSummary,
  type Gstr3bRunRecord,
  type Gstr3bSetoffPlan,
  type Gstr3bTable31,
  type Gstr3bTable32Row,
  type Gstr3bTable4,
  type Gstr3bItcAtRiskSummary,
  type SetoffAllocationRow,
  type TaxHeadsPaise,
} from './types';

export type Gstr3bTurnoverBand = 'nil' | 'upto_1_5cr' | 'upto_5cr' | 'above_5cr';

export interface Gstr3bDemoScenario {
  key:
    | 'clean_ready_to_file'
    | 'outward_mismatch'
    | 'itc_at_risk_ims'
    | 'rcm_consistency_flag'
    | 'nil_late_filing'
    | 'interstate_32_igst_cross_util';
  title: string;
  description: string;
  clientId: string;
  clientName: string;
  clientGstin: string;
  stateCode: string;
  turnoverBand: Gstr3bTurnoverBand;
  daysLate: number;
  isNilReturn: boolean;
  openingLedgerCreditPaise: TaxHeadsPaise;
  run: Gstr3bRunRecord;
  portalSummary: Gstr3bPortalSummary;
  diffs: Gstr3bDiffRow[];
}

const DEFAULT_DEMO_FIRM_ID = '11111111-1111-4111-8111-111111111111';
const DEFAULT_PERIOD = '112026';
const BASE_TIMESTAMP = '2026-11-29T06:30:00.000Z';

type TaxHeadKey = 'igst' | 'cgst' | 'sgst' | 'cess';
const HEAD_KEYS: TaxHeadKey[] = ['igst', 'cgst', 'sgst', 'cess'];

function setHead(target: Record<TaxHeadKey, bigint>, key: TaxHeadKey, value: bigint): void {
  target[key] = value;
}

function toTaxHeadsPaise(map: Record<TaxHeadKey, bigint>): TaxHeadsPaise {
  return {
    igstPaise: Number(map.igst),
    cgstPaise: Number(map.cgst),
    sgstPaise: Number(map.sgst),
    cessPaise: Number(map.cess),
  };
}

const B_0 = BigInt(0);
const B_1 = BigInt(1);
const B_2 = BigInt(2);
const B_10000 = BigInt(10000);

function zeroBigIntMap(): Record<TaxHeadKey, bigint> {
  return { igst: B_0, cgst: B_0, sgst: B_0, cess: B_0 };
}

function roundDivHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (numerator === B_0) return B_0;
  const q = numerator / denominator;
  const r = numerator % denominator;
  return r * B_2 >= denominator ? q + B_1 : q;
}

function computeEstimate(params: {
  cashTaxPayablePaise: TaxHeadsPaise;
  daysLate: number;
  isNilReturn: boolean;
  turnoverBand: Gstr3bTurnoverBand;
}): Gstr3bEstimateSummary {
  const cfg = getGstr3bRulesConfig();
  const { interest, late_fee } = cfg.rules;

  const days = BigInt(params.daysLate);
  const annualBps = BigInt(interest.annual_rate_bps);
  const daysInYear = BigInt(interest.days_in_year);
  const denom = B_10000 * daysInYear;

  const interestPaise: TaxHeadsPaise =
    params.daysLate > 0
      ? {
          igstPaise: Number(roundDivHalfUp(BigInt(params.cashTaxPayablePaise.igstPaise) * annualBps * days, denom)),
          cgstPaise: Number(roundDivHalfUp(BigInt(params.cashTaxPayablePaise.cgstPaise) * annualBps * days, denom)),
          sgstPaise: Number(roundDivHalfUp(BigInt(params.cashTaxPayablePaise.sgstPaise) * annualBps * days, denom)),
          cessPaise: Number(roundDivHalfUp(BigInt(params.cashTaxPayablePaise.cessPaise) * annualBps * days, denom)),
        }
      : zeroTaxHeadsPaise();

  let totalLateFee = B_0;
  if (params.daysLate > 0) {
    const perDay = BigInt(
      params.isNilReturn ? late_fee.nil_per_day_total_paise : late_fee.non_nil_per_day_total_paise
    );
    const capKey = params.isNilReturn ? 'nil' : params.turnoverBand;
    const cap = BigInt(late_fee.caps_paise[capKey]);
    const rawFee = perDay * days;
    totalLateFee = rawFee > cap ? cap : rawFee;
  }

  const cgstLateFee = (totalLateFee * BigInt(late_fee.cgst_share_bps)) / B_10000;
  const sgstLateFee = totalLateFee - cgstLateFee;

  const lateFeePaise: TaxHeadsPaise = {
    igstPaise: 0,
    cgstPaise: Number(cgstLateFee),
    sgstPaise: Number(sgstLateFee),
    cessPaise: 0,
  };

  return {
    isEstimated: true,
    disclaimer: `${interest.estimate_disclaimer} ${late_fee.estimate_disclaimer}`,
    daysLate: params.daysLate,
    isNilReturn: params.isNilReturn,
    interestPaise,
    lateFeePaise,
    totalEstimatedChargesPaise: sumTaxHeadsPaise(addTaxHeadsPaise(interestPaise, lateFeePaise)),
    citations: [interest.citation, late_fee.citation],
  };
}

function computeSetoffAndEstimate(params: {
  table31: Gstr3bTable31;
  table4: Gstr3bTable4;
  openingLedgerCreditPaise: TaxHeadsPaise;
  daysLate: number;
  isNilReturn: boolean;
  turnoverBand: Gstr3bTurnoverBand;
}): { setoffPlan: Gstr3bSetoffPlan; estimate: Gstr3bEstimateSummary } {
  const cfg = getGstr3bRulesConfig();
  const setoffOrder = cfg.rules.itc_setoff_order;

  const forwardCharge: Record<TaxHeadKey, bigint> = {
    igst: BigInt(params.table31.outwardTaxable31a.igstPaise) + BigInt(params.table31.zeroRated31b.igstPaise),
    cgst: BigInt(params.table31.outwardTaxable31a.cgstPaise) + BigInt(params.table31.zeroRated31b.cgstPaise),
    sgst: BigInt(params.table31.outwardTaxable31a.sgstPaise) + BigInt(params.table31.zeroRated31b.sgstPaise),
    cess: BigInt(params.table31.outwardTaxable31a.cessPaise) + BigInt(params.table31.zeroRated31b.cessPaise),
  };

  const rcmCash: Record<TaxHeadKey, bigint> = {
    igst: BigInt(params.table31.inwardRcm31d.igstPaise),
    cgst: BigInt(params.table31.inwardRcm31d.cgstPaise),
    sgst: BigInt(params.table31.inwardRcm31d.sgstPaise),
    cess: BigInt(params.table31.inwardRcm31d.cessPaise),
  };

  const openingCredit: Record<TaxHeadKey, bigint> = {
    igst: BigInt(params.openingLedgerCreditPaise.igstPaise) + BigInt(params.table4.itc4CNet.igstPaise),
    cgst: BigInt(params.openingLedgerCreditPaise.cgstPaise) + BigInt(params.table4.itc4CNet.cgstPaise),
    sgst: BigInt(params.openingLedgerCreditPaise.sgstPaise) + BigInt(params.table4.itc4CNet.sgstPaise),
    cess: BigInt(params.openingLedgerCreditPaise.cessPaise) + BigInt(params.table4.itc4CNet.cessPaise),
  };

  const remainingCredit: Record<TaxHeadKey, bigint> = { ...openingCredit };
  const remainingForward: Record<TaxHeadKey, bigint> = { ...forwardCharge };
  const utilizedCredit = zeroBigIntMap();

  const paidMatrix: Record<TaxHeadKey, Record<TaxHeadKey, bigint>> = {
    igst: zeroBigIntMap(),
    cgst: zeroBigIntMap(),
    sgst: zeroBigIntMap(),
    cess: zeroBigIntMap(),
  };

  for (const step of setoffOrder.steps) {
    const creditHead = step.credit_head;
    for (const targetHead of step.against_heads) {
      if (
        !setoffOrder.allow_cgst_sgst_cross_use &&
        ((creditHead === 'cgst' && targetHead === 'sgst') || (creditHead === 'sgst' && targetHead === 'cgst'))
      ) {
        continue;
      }
      const avail = remainingCredit[creditHead];
      const due = remainingForward[targetHead];
      if (avail <= B_0 || due <= B_0) continue;
      const used = avail < due ? avail : due;
      remainingCredit[creditHead] = avail - used;
      remainingForward[targetHead] = due - used;
      utilizedCredit[creditHead] += used;
      paidMatrix[targetHead][creditHead] += used;
    }
  }

  const cashTaxMap = zeroBigIntMap();
  const allocations: SetoffAllocationRow[] = HEAD_KEYS.map((head) => {
    const gross = forwardCharge[head] + rcmCash[head];
    const cashPayable = remainingForward[head] + rcmCash[head];
    setHead(cashTaxMap, head, cashPayable);
    return {
      liabilityHead: head,
      grossLiabilityPaise: Number(gross),
      paidViaIgstCreditPaise: Number(paidMatrix[head].igst),
      paidViaCgstCreditPaise: Number(paidMatrix[head].cgst),
      paidViaSgstCreditPaise: Number(paidMatrix[head].sgst),
      paidViaCessCreditPaise: Number(paidMatrix[head].cess),
      rcmCashLiabilityPaise: Number(rcmCash[head]),
      cashPayableTaxPaise: Number(cashPayable),
    };
  });

  const cashTaxPayablePaise = toTaxHeadsPaise(cashTaxMap);
  const estimate = computeEstimate({
    cashTaxPayablePaise,
    daysLate: params.daysLate,
    isNilReturn: params.isNilReturn,
    turnoverBand: params.turnoverBand,
  });

  const pmt06TotalPayablePaise = addTaxHeadsPaise(
    addTaxHeadsPaise(cashTaxPayablePaise, estimate.interestPaise),
    estimate.lateFeePaise
  );

  const setoffPlan: Gstr3bSetoffPlan = {
    allocations,
    openingCreditPaise: toTaxHeadsPaise(openingCredit),
    utilizedCreditPaise: toTaxHeadsPaise(utilizedCredit),
    closingCreditPaise: toTaxHeadsPaise(remainingCredit),
    cashTaxPayablePaise,
    estimatedInterestPaise: estimate.interestPaise,
    estimatedLateFeePaise: estimate.lateFeePaise,
    pmt06TotalPayablePaise,
    totalPmt06CashPaise: sumTaxHeadsPaise(pmt06TotalPayablePaise),
  };

  return { setoffPlan, estimate };
}

function buildTable4(params: {
  itc4A1?: TaxHeadsPaise;
  itc4A2?: TaxHeadsPaise;
  itc4A3?: TaxHeadsPaise;
  itc4A4?: TaxHeadsPaise;
  itc4A5?: TaxHeadsPaise;
  itc4B1?: TaxHeadsPaise;
  itc4B2?: TaxHeadsPaise;
  itc4D1?: TaxHeadsPaise;
  itc4D2?: TaxHeadsPaise;
}): Gstr3bTable4 {
  const itc4A1ImportGoods = params.itc4A1 ?? zeroTaxHeadsPaise();
  const itc4A2ImportServices = params.itc4A2 ?? zeroTaxHeadsPaise();
  const itc4A3InwardRcm = params.itc4A3 ?? zeroTaxHeadsPaise();
  const itc4A4Isd = params.itc4A4 ?? zeroTaxHeadsPaise();
  const itc4A5AllOther = params.itc4A5 ?? zeroTaxHeadsPaise();
  const itc4B1Rule38_42_43 = params.itc4B1 ?? zeroTaxHeadsPaise();
  const itc4B2Others = params.itc4B2 ?? zeroTaxHeadsPaise();

  const total4A = [itc4A1ImportGoods, itc4A2ImportServices, itc4A3InwardRcm, itc4A4Isd, itc4A5AllOther].reduce(
    addTaxHeadsPaise,
    zeroTaxHeadsPaise()
  );
  const total4B = addTaxHeadsPaise(itc4B1Rule38_42_43, itc4B2Others);

  const itc4CNet: TaxHeadsPaise = {
    igstPaise: Number(BigInt(total4A.igstPaise) - BigInt(total4B.igstPaise)),
    cgstPaise: Number(BigInt(total4A.cgstPaise) - BigInt(total4B.cgstPaise)),
    sgstPaise: Number(BigInt(total4A.sgstPaise) - BigInt(total4B.sgstPaise)),
    cessPaise: Number(BigInt(total4A.cessPaise) - BigInt(total4B.cessPaise)),
  };

  return {
    itc4A1ImportGoods,
    itc4A2ImportServices,
    itc4A3InwardRcm,
    itc4A4Isd,
    itc4A5AllOther,
    itc4B1Rule38_42_43,
    itc4B2Others,
    itc4CNet,
    itc4D1Sec17_5: params.itc4D1 ?? zeroTaxHeadsPaise(),
    itc4D2Others: params.itc4D2 ?? zeroTaxHeadsPaise(),
  };
}

function buildScenario(input: {
  key: Gstr3bDemoScenario['key'];
  title: string;
  description: string;
  runId: string;
  clientId: string;
  clientName: string;
  clientGstin: string;
  stateCode: string;
  turnoverBand: Gstr3bTurnoverBand;
  status: Gstr3bRunRecord['status'];
  table31: Gstr3bTable31;
  table32: Gstr3bTable32Row[];
  table4: Gstr3bTable4;
  itcAtRisk: Gstr3bItcAtRiskSummary;
  openingLedgerCreditPaise?: TaxHeadsPaise;
  daysLate?: number;
  isNilReturn?: boolean;
  blockers: Gstr3bBlockerFlag[];
  portalTable31?: Gstr3bTable31;
  portalTable32?: Gstr3bTable32Row[];
  portalTable4?: Gstr3bTable4;
  diffs: Gstr3bDiffRow[];
}): Gstr3bDemoScenario {
  const cfg = getGstr3bRulesConfig();
  const openingLedgerCreditPaise = input.openingLedgerCreditPaise ?? zeroTaxHeadsPaise();
  const daysLate = input.daysLate ?? 0;
  const isNilReturn = input.isNilReturn ?? false;

  const { setoffPlan, estimate } = computeSetoffAndEstimate({
    table31: input.table31,
    table4: input.table4,
    openingLedgerCreditPaise,
    daysLate,
    isNilReturn,
    turnoverBand: input.turnoverBand,
  });

  const computed = Gstr3bComputedSummarySchema.parse({
    period: DEFAULT_PERIOD,
    clientGstin: input.clientGstin,
    table31: input.table31,
    table32: input.table32,
    table4: input.table4,
    itcAtRisk: input.itcAtRisk,
    setoffPlan,
    estimate,
    blockers: input.blockers,
  });

  const run = Gstr3bRunRecordSchema.parse({
    id: input.runId,
    firmId: DEFAULT_DEMO_FIRM_ID,
    clientId: input.clientId,
    period: DEFAULT_PERIOD,
    status: input.status,
    computed,
    inputHashes: {
      outward: `sha256-outward-${input.key}`,
      inward: `sha256-inward-${input.key}`,
      portal: `sha256-portal-${input.key}`,
    },
    version: 1,
    createdAt: BASE_TIMESTAMP,
    updatedAt: BASE_TIMESTAMP,
  });

  const portalSummary = Gstr3bPortalSummarySchema.parse({
    adapterVersion: cfg.rules.portal_import_adapter.adapter_version,
    gstin: input.clientGstin,
    retPeriod: DEFAULT_PERIOD,
    table31: input.portalTable31 ?? input.table31,
    table32: input.portalTable32 ?? input.table32,
    table4: input.portalTable4 ?? input.table4,
    portalInterestPaise: estimate.interestPaise,
    portalLateFeePaise: estimate.lateFeePaise,
  });

  const diffs = input.diffs.map((d) => Gstr3bDiffRowSchema.parse(d));

  return {
    key: input.key,
    title: input.title,
    description: input.description,
    clientId: input.clientId,
    clientName: input.clientName,
    clientGstin: input.clientGstin,
    stateCode: input.stateCode,
    turnoverBand: input.turnoverBand,
    daysLate,
    isNilReturn,
    openingLedgerCreditPaise,
    run,
    portalSummary,
    diffs,
  };
}

const cfg = getGstr3bRulesConfig();

export const DEMO_GSTR3B_SCENARIOS: Gstr3bDemoScenario[] = [
  // 1. Clean Ready-to-File (Shree Ganesh Stationery — zero diffs, cash payable computed)
  (() => {
    const runId = '3b000001-0001-4000-8000-000000000001';
    const table31: Gstr3bTable31 = {
      outwardTaxable31a: {
        taxableValuePaise: 45_000_000,
        igstPaise: 2_700_000,
        cgstPaise: 2_700_000,
        sgstPaise: 2_700_000,
        cessPaise: 0,
      },
      zeroRated31b: zeroTaxLiabilityRowPaise(),
      nilExempt31c: {
        taxableValuePaise: 5_000_000,
        igstPaise: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        cessPaise: 0,
      },
      inwardRcm31d: zeroTaxLiabilityRowPaise(),
      nonGst31e: zeroTaxLiabilityRowPaise(),
    };
    const table4 = buildTable4({
      itc4A5: { igstPaise: 900_000, cgstPaise: 1_800_000, sgstPaise: 1_800_000, cessPaise: 0 },
    });

    return buildScenario({
      key: 'clean_ready_to_file',
      title: 'Clean Ready-to-File',
      description: 'Zero portal diffs across Tables 3.1, 3.2, and 4; net cash tax payable computed in integer paise.',
      runId,
      clientId: 'd3000001-0001-4000-8000-000000000001',
      clientName: 'Shree Ganesh Stationery',
      clientGstin: '27AABCS1429B1Z5',
      stateCode: '27',
      turnoverBand: 'upto_1_5cr',
      status: 'ready_to_file',
      table31,
      table32: [],
      table4,
      itcAtRisk: {
        acceptedCount: 14,
        pendingCount: 0,
        rejectedCount: 0,
        pendingItcPaise: zeroTaxHeadsPaise(),
        rejectedItcPaise: zeroTaxHeadsPaise(),
        ineligibleItcPaise: zeroTaxHeadsPaise(),
        ruleCitations: [cfg.rules.lock_flags.citation],
      },
      blockers: [],
      diffs: [],
    });
  })(),

  // 2. Outward Mismatch (missing invoice in GSTR-1 -> diff in Table 3.1(a))
  (() => {
    const runId = '3b000001-0002-4000-8000-000000000002';
    const table31: Gstr3bTable31 = {
      outwardTaxable31a: {
        taxableValuePaise: 60_000_000,
        igstPaise: 1_800_000,
        cgstPaise: 4_500_000,
        sgstPaise: 4_500_000,
        cessPaise: 0,
      },
      zeroRated31b: zeroTaxLiabilityRowPaise(),
      nilExempt31c: zeroTaxLiabilityRowPaise(),
      inwardRcm31d: zeroTaxLiabilityRowPaise(),
      nonGst31e: zeroTaxLiabilityRowPaise(),
    };
    const portalTable31: Gstr3bTable31 = {
      ...table31,
      outwardTaxable31a: {
        taxableValuePaise: 50_000_000,
        igstPaise: 1_800_000,
        cgstPaise: 3_600_000,
        sgstPaise: 3_600_000,
        cessPaise: 0,
      },
    };
    const table4 = buildTable4({
      itc4A5: { igstPaise: 1_000_000, cgstPaise: 2_200_000, sgstPaise: 2_200_000, cessPaise: 0 },
    });

    return buildScenario({
      key: 'outward_mismatch',
      title: 'Outward Mismatch (Missing in GSTR-1)',
      description: 'Sales invoice KE/26-27/418 (₹1,00,000 + 18% GST) recorded in books is missing from GSTR-1 auto-population in Table 3.1(a).',
      runId,
      clientId: 'd3000001-0002-4000-8000-000000000002',
      clientName: 'Kaveri Electricals & Hardware',
      clientGstin: '29AAACK8812D1Z9',
      stateCode: '29',
      turnoverBand: 'upto_5cr',
      status: 'diff_review',
      table31,
      table32: [],
      table4,
      portalTable31,
      itcAtRisk: {
        acceptedCount: 18,
        pendingCount: 0,
        rejectedCount: 0,
        pendingItcPaise: zeroTaxHeadsPaise(),
        rejectedItcPaise: zeroTaxHeadsPaise(),
        ineligibleItcPaise: zeroTaxHeadsPaise(),
        ruleCitations: [cfg.rules.lock_flags.citation],
      },
      blockers: [
        {
          code: 'OUTWARD_MISMATCH_GSTR1A_REQUIRED',
          severity: 'blocking',
          tableRef: '3.1(a)',
          message: 'Table 3.1(a) is locked from GSTR-1. File GSTR-1A to include missing invoice KE/26-27/418 before filing GSTR-3B.',
          citation: cfg.rules.lock_flags.citation,
        },
      ],
      diffs: [
        {
          id: '3d000002-0001-4000-8000-000000000001',
          runId,
          tableRef: '3.1(a).taxable',
          ourPaise: 60_000_000,
          portalPaise: 50_000_000,
          deltaPaise: 10_000_000,
          category: 'missing_in_gstr1',
          explanationCode: 'OUTWARD_INV_MISSING_IN_GSTR1',
          explanationDetail: 'Invoice KE/26-27/418 (taxable ₹1,00,000.00) present in sales register but absent from GSTR-1.',
          resolved: false,
          resolutionNote: null,
        },
        {
          id: '3d000002-0002-4000-8000-000000000002',
          runId,
          tableRef: '3.1(a).cgst',
          ourPaise: 4_500_000,
          portalPaise: 3_600_000,
          deltaPaise: 900_000,
          category: 'missing_in_gstr1',
          explanationCode: 'OUTWARD_INV_MISSING_IN_GSTR1',
          explanationDetail: 'CGST 9% on missing invoice KE/26-27/418.',
          resolved: false,
          resolutionNote: null,
        },
        {
          id: '3d000002-0003-4000-8000-000000000003',
          runId,
          tableRef: '3.1(a).sgst',
          ourPaise: 4_500_000,
          portalPaise: 3_600_000,
          deltaPaise: 900_000,
          category: 'missing_in_gstr1',
          explanationCode: 'OUTWARD_INV_MISSING_IN_GSTR1',
          explanationDetail: 'SGST 9% on missing invoice KE/26-27/418.',
          resolved: false,
          resolutionNote: null,
        },
      ],
    });
  })(),

  // 3. ITC at Risk (IMS Pending/Rejected)
  (() => {
    const runId = '3b000001-0003-4000-8000-000000000003';
    const table31: Gstr3bTable31 = {
      outwardTaxable31a: {
        taxableValuePaise: 52_000_000,
        igstPaise: 1_440_000,
        cgstPaise: 3_960_000,
        sgstPaise: 3_960_000,
        cessPaise: 0,
      },
      zeroRated31b: zeroTaxLiabilityRowPaise(),
      nilExempt31c: zeroTaxLiabilityRowPaise(),
      inwardRcm31d: zeroTaxLiabilityRowPaise(),
      nonGst31e: zeroTaxLiabilityRowPaise(),
    };
    const pendingItcPaise: TaxHeadsPaise = {
      igstPaise: 540_000,
      cgstPaise: 450_000,
      sgstPaise: 450_000,
      cessPaise: 0,
    };
    const rejectedItcPaise: TaxHeadsPaise = {
      igstPaise: 0,
      cgstPaise: 270_000,
      sgstPaise: 270_000,
      cessPaise: 0,
    };
    const ineligibleItcPaise: TaxHeadsPaise = {
      igstPaise: 0,
      cgstPaise: 180_000,
      sgstPaise: 180_000,
      cessPaise: 0,
    };
    const accepted4A5: TaxHeadsPaise = {
      igstPaise: 720_000,
      cgstPaise: 2_160_000,
      sgstPaise: 2_160_000,
      cessPaise: 0,
    };
    const table4 = buildTable4({
      itc4A5: accepted4A5,
      itc4D1: ineligibleItcPaise,
    });
    const portalTable4 = buildTable4({
      itc4A5: addTaxHeadsPaise(accepted4A5, pendingItcPaise),
      itc4D1: ineligibleItcPaise,
    });

    return buildScenario({
      key: 'itc_at_risk_ims',
      title: 'ITC at Risk (IMS Pending & Rejected)',
      description: '2 purchase invoices marked Pending in IMS and 1 Rejected are strictly excluded from Table 4(A)(5), creating a Table 4(A)(5) portal diff.',
      runId,
      clientId: 'd3000001-0003-4000-8000-000000000003',
      clientName: 'Narmada Agro Traders',
      clientGstin: '27AAACN5541E1Z1',
      stateCode: '27',
      turnoverBand: 'upto_5cr',
      status: 'diff_review',
      table31,
      table32: [],
      table4,
      portalTable4,
      itcAtRisk: {
        acceptedCount: 11,
        pendingCount: 2,
        rejectedCount: 1,
        pendingItcPaise,
        rejectedItcPaise,
        ineligibleItcPaise,
        ruleCitations: [cfg.rules.lock_flags.citation],
      },
      blockers: [
        {
          code: 'IMS_ACTION_DIFFERS',
          severity: 'blocking',
          tableRef: '4A(5)',
          message: 'Portal Table 4(A)(5) includes 2 IMS-pending invoices excluded from our eligible ITC computation.',
          citation: cfg.rules.lock_flags.citation,
        },
        {
          code: 'IMS_PENDING_INVOICES',
          severity: 'warning',
          tableRef: '4A(5)',
          message: '2 supplier invoices remain Pending in IMS; take Accept/Reject action on GST portal before filing.',
          citation: cfg.rules.lock_flags.citation,
        },
      ],
      diffs: [
        {
          id: '3d000003-0001-4000-8000-000000000001',
          runId,
          tableRef: '4A(5).igst',
          ourPaise: 720_000,
          portalPaise: 1_260_000,
          deltaPaise: -540_000,
          category: 'ims_action_differs',
          explanationCode: 'IMS_PENDING_EXCLUDED',
          explanationDetail: '1 IMS-pending IGST invoice (₹5,400.00) excluded from 4A(5) until accepted.',
          resolved: false,
          resolutionNote: null,
        },
        {
          id: '3d000003-0002-4000-8000-000000000002',
          runId,
          tableRef: '4A(5).cgst',
          ourPaise: 2_160_000,
          portalPaise: 2_610_000,
          deltaPaise: -450_000,
          category: 'ims_action_differs',
          explanationCode: 'IMS_PENDING_EXCLUDED',
          explanationDetail: '1 IMS-pending CGST invoice (₹4,500.00) excluded from 4A(5) until accepted.',
          resolved: false,
          resolutionNote: null,
        },
        {
          id: '3d000003-0003-4000-8000-000000000003',
          runId,
          tableRef: '4A(5).sgst',
          ourPaise: 2_160_000,
          portalPaise: 2_610_000,
          deltaPaise: -450_000,
          category: 'ims_action_differs',
          explanationCode: 'IMS_PENDING_EXCLUDED',
          explanationDetail: '1 IMS-pending SGST invoice (₹4,500.00) excluded from 4A(5) until accepted.',
          resolved: false,
          resolutionNote: null,
        },
      ],
    });
  })(),

  // 4. RCM Liability & Consistency Flag
  (() => {
    const runId = '3b000001-0004-4000-8000-000000000004';
    const rcmRow = {
      taxableValuePaise: 6_000_000,
      igstPaise: 100_000,
      cgstPaise: 100_000,
      sgstPaise: 100_000,
      cessPaise: 0,
    };
    const table31: Gstr3bTable31 = {
      outwardTaxable31a: {
        taxableValuePaise: 80_000_000,
        igstPaise: 3_600_000,
        cgstPaise: 5_400_000,
        sgstPaise: 5_400_000,
        cessPaise: 0,
      },
      zeroRated31b: zeroTaxLiabilityRowPaise(),
      nilExempt31c: zeroTaxLiabilityRowPaise(),
      inwardRcm31d: rcmRow,
      nonGst31e: zeroTaxLiabilityRowPaise(),
    };
    const portalTable31: Gstr3bTable31 = {
      ...table31,
      inwardRcm31d: zeroTaxLiabilityRowPaise(),
    };
    const table4 = buildTable4({
      itc4A3: { igstPaise: 100_000, cgstPaise: 100_000, sgstPaise: 100_000, cessPaise: 0 },
      itc4A5: { igstPaise: 2_000_000, cgstPaise: 3_000_000, sgstPaise: 3_000_000, cessPaise: 0 },
    });
    const portalTable4 = buildTable4({
      itc4A3: zeroTaxHeadsPaise(),
      itc4A5: { igstPaise: 2_000_000, cgstPaise: 3_000_000, sgstPaise: 3_000_000, cessPaise: 0 },
    });

    return buildScenario({
      key: 'rcm_consistency_flag',
      title: 'RCM Liability & Consistency Flag',
      description: 'Inward GTA transport RCM in Table 3.1(d) requires mandatory cash payment and triggers RCM mismatch against portal auto-population.',
      runId,
      clientId: 'd3000001-0004-4000-8000-000000000004',
      clientName: 'Deccan Metal Works',
      clientGstin: '27AAACD7731K1Z8',
      stateCode: '27',
      turnoverBand: 'above_5cr',
      status: 'diff_review',
      table31,
      table32: [],
      table4,
      portalTable31,
      portalTable4,
      itcAtRisk: {
        acceptedCount: 22,
        pendingCount: 0,
        rejectedCount: 0,
        pendingItcPaise: zeroTaxHeadsPaise(),
        rejectedItcPaise: zeroTaxHeadsPaise(),
        ineligibleItcPaise: zeroTaxHeadsPaise(),
        ruleCitations: [cfg.rules.itc_setoff_order.citation],
      },
      blockers: [
        {
          code: 'RCM_CONSISTENCY_MISMATCH',
          severity: 'blocking',
          tableRef: '3.1(d)',
          message: 'Unregistered GTA inward RCM liability (₹3,000.00 tax) is missing from portal Table 3.1(d) and 4(A)(3). Declare RCM and pay via cash ledger.',
          citation: cfg.rules.itc_setoff_order.citation,
        },
      ],
      diffs: [
        {
          id: '3d000004-0001-4000-8000-000000000001',
          runId,
          tableRef: '3.1(d).taxable',
          ourPaise: 6_000_000,
          portalPaise: 0,
          deltaPaise: 6_000_000,
          category: 'rcm_mismatch',
          explanationCode: 'RCM_UNREGISTERED_GTA_NOT_POPULATED',
          explanationDetail: 'GTA freight from unregistered transporter requires manual RCM declaration in 3.1(d).',
          resolved: false,
          resolutionNote: null,
        },
        {
          id: '3d000004-0002-4000-8000-000000000002',
          runId,
          tableRef: '3.1(d).igst',
          ourPaise: 100_000,
          portalPaise: 0,
          deltaPaise: 100_000,
          category: 'rcm_mismatch',
          explanationCode: 'RCM_UNREGISTERED_GTA_NOT_POPULATED',
          explanationDetail: 'IGST RCM cash liability ₹1,000.00.',
          resolved: false,
          resolutionNote: null,
        },
        {
          id: '3d000004-0003-4000-8000-000000000003',
          runId,
          tableRef: '3.1(d).cgst',
          ourPaise: 100_000,
          portalPaise: 0,
          deltaPaise: 100_000,
          category: 'rcm_mismatch',
          explanationCode: 'RCM_UNREGISTERED_GTA_NOT_POPULATED',
          explanationDetail: 'CGST RCM cash liability ₹1,000.00.',
          resolved: false,
          resolutionNote: null,
        },
        {
          id: '3d000004-0004-4000-8000-000000000004',
          runId,
          tableRef: '3.1(d).sgst',
          ourPaise: 100_000,
          portalPaise: 0,
          deltaPaise: 100_000,
          category: 'rcm_mismatch',
          explanationCode: 'RCM_UNREGISTERED_GTA_NOT_POPULATED',
          explanationDetail: 'SGST RCM cash liability ₹1,000.00.',
          resolved: false,
          resolutionNote: null,
        },
      ],
    });
  })(),

  // 5. Nil Return / Late Filing Estimate
  (() => {
    const runId = '3b000001-0005-4000-8000-000000000005';
    const table31: Gstr3bTable31 = {
      outwardTaxable31a: zeroTaxLiabilityRowPaise(),
      zeroRated31b: zeroTaxLiabilityRowPaise(),
      nilExempt31c: zeroTaxLiabilityRowPaise(),
      inwardRcm31d: zeroTaxLiabilityRowPaise(),
      nonGst31e: zeroTaxLiabilityRowPaise(),
    };
    const table4 = buildTable4({});

    return buildScenario({
      key: 'nil_late_filing',
      title: 'Nil Return / Late Filing Estimate',
      description: 'Zero outward and inward supplies filed 10 days past due date; late fee estimated at ₹20/day (₹10 CGST + ₹10 SGST).',
      runId,
      clientId: 'd3000001-0005-4000-8000-000000000005',
      clientName: 'Vindhya Consulting Services',
      clientGstin: '24AAACV9012M1Z3',
      stateCode: '24',
      turnoverBand: 'nil',
      daysLate: 10,
      isNilReturn: true,
      status: 'ready_to_file',
      table31,
      table32: [],
      table4,
      itcAtRisk: {
        acceptedCount: 0,
        pendingCount: 0,
        rejectedCount: 0,
        pendingItcPaise: zeroTaxHeadsPaise(),
        rejectedItcPaise: zeroTaxHeadsPaise(),
        ineligibleItcPaise: zeroTaxHeadsPaise(),
        ruleCitations: [cfg.rules.late_fee.citation],
      },
      blockers: [
        {
          code: 'LATE_FILING_ESTIMATE',
          severity: 'warning',
          message: 'Return is 10 days past the monthly due date; estimated Nil late fee of ₹200.00 applies (portal value is final).',
          citation: cfg.rules.late_fee.citation,
        },
      ],
      diffs: [],
    });
  })(),

  // 6. High-Volume Inter-State Table 3.2 + IGST Cross-Utilization
  (() => {
    const runId = '3b000001-0006-4000-8000-000000000006';
    const table31: Gstr3bTable31 = {
      outwardTaxable31a: {
        taxableValuePaise: 220_000_000,
        igstPaise: 18_000_000,
        cgstPaise: 10_800_000,
        sgstPaise: 10_800_000,
        cessPaise: 0,
      },
      zeroRated31b: zeroTaxLiabilityRowPaise(),
      nilExempt31c: zeroTaxLiabilityRowPaise(),
      inwardRcm31d: zeroTaxLiabilityRowPaise(),
      nonGst31e: zeroTaxLiabilityRowPaise(),
    };
    const table32: Gstr3bTable32Row[] = [
      {
        placeOfSupply: '29',
        placeOfSupplyName: 'Karnataka',
        unregisteredTaxablePaise: 35_000_000,
        unregisteredIgstPaise: 6_300_000,
        compositionTaxablePaise: 10_000_000,
        compositionIgstPaise: 1_800_000,
        uinTaxablePaise: 0,
        uinIgstPaise: 0,
      },
      {
        placeOfSupply: '24',
        placeOfSupplyName: 'Gujarat',
        unregisteredTaxablePaise: 25_000_000,
        unregisteredIgstPaise: 4_500_000,
        compositionTaxablePaise: 5_000_000,
        compositionIgstPaise: 900_000,
        uinTaxablePaise: 0,
        uinIgstPaise: 0,
      },
      {
        placeOfSupply: '33',
        placeOfSupplyName: 'Tamil Nadu',
        unregisteredTaxablePaise: 15_000_000,
        unregisteredIgstPaise: 2_700_000,
        compositionTaxablePaise: 0,
        compositionIgstPaise: 0,
        uinTaxablePaise: 2_000_000,
        uinIgstPaise: 360_000,
      },
    ];
    const table4 = buildTable4({
      itc4A5: {
        igstPaise: 32_000_000,
        cgstPaise: 4_000_000,
        sgstPaise: 4_000_000,
        cessPaise: 0,
      },
    });

    return buildScenario({
      key: 'interstate_32_igst_cross_util',
      title: 'High-Volume Inter-State Table 3.2 + IGST Cross-Utilization',
      description: 'Multi-state Table 3.2 supplies with surplus IGST ITC paying IGST, CGST, and SGST sequentially while CGST credit remains unutilized against SGST.',
      runId,
      clientId: 'd3000001-0006-4000-8000-000000000006',
      clientName: 'Sahyadri Auto Components',
      clientGstin: '27AAACS6621R1Z4',
      stateCode: '27',
      turnoverBand: 'above_5cr',
      status: 'ready_to_file',
      table31,
      table32,
      table4,
      itcAtRisk: {
        acceptedCount: 46,
        pendingCount: 0,
        rejectedCount: 0,
        pendingItcPaise: zeroTaxHeadsPaise(),
        rejectedItcPaise: zeroTaxHeadsPaise(),
        ineligibleItcPaise: zeroTaxHeadsPaise(),
        ruleCitations: [cfg.rules.itc_setoff_order.citation],
      },
      blockers: [],
      diffs: [],
    });
  })(),
];

/**
 * Returns the deterministic demo GSTR-3B scenario matching `clientId`, or falls back
 * to Scenario 1 ("Clean Ready-to-File") with `clientId` and `period` applied.
 */
export function getDemoGstr3bScenarioForClient(
  clientId: string,
  period: string = DEFAULT_PERIOD
): Gstr3bDemoScenario {
  const matched = DEMO_GSTR3B_SCENARIOS.find((s) => s.clientId === clientId) ?? DEMO_GSTR3B_SCENARIOS[0];
  const normalizedPeriod = /^(0[1-9]|1[0-2])20[0-9]{2}$/.test(period) ? period : DEFAULT_PERIOD;

  return {
    ...matched,
    clientId,
    run: Gstr3bRunRecordSchema.parse({
      ...matched.run,
      clientId,
      period: normalizedPeriod,
      computed: {
        ...matched.run.computed,
        period: normalizedPeriod,
      },
    }),
    portalSummary: Gstr3bPortalSummarySchema.parse({
      ...matched.portalSummary,
      retPeriod: normalizedPeriod,
    }),
  };
}

/**
 * Returns the deterministic demo GSTR-3B run record for `clientId` and `period`.
 */
export function getDemoGstr3bRunForClient(
  clientId: string,
  period: string = DEFAULT_PERIOD
): Gstr3bRunRecord {
  return getDemoGstr3bScenarioForClient(clientId, period).run;
}
