import { describe, expect, it } from 'vitest';
import {
  DEMO_GSTR3B_SCENARIOS,
  getDemoGstr3bRunForClient,
  type Gstr3bTurnoverBand,
} from '@/lib/gstr3b/demo-seed';
import {
  addTaxHeadsPaise,
  getGstr3bRulesConfig,
  sumTaxHeadsPaise,
  zeroTaxHeadsPaise,
  zeroTaxLiabilityRowPaise,
} from '@/lib/gstr3b/rules';
import {
  Gstr3bDiffRowSchema,
  Gstr3bPortalSummarySchema,
  Gstr3bRunRecordSchema,
  type Gstr3bDiffCategory,
  type Gstr3bSetoffPlan,
  type Gstr3bTable31,
  type Gstr3bTable32Row,
  type Gstr3bTable4,
  type Gstr3bItcAtRiskSummary,
  type TaxHeadsPaise,
  type TaxLiabilityRowPaise,
} from '@/lib/gstr3b/types';
import { multiplyRate } from '@/lib/money';

// =============================================================================
// Deterministic Reference Evaluators (integer paise + rules.ts config only)
// =============================================================================

interface OutwardSupplyInput {
  bucket: '3.1(a)' | '3.1(b)' | '3.1(c)' | '3.1(d)' | '3.1(e)';
  isCreditNote?: boolean;
  taxableValuePaise: number;
  igstRatePercent?: number;
  cgstRatePercent?: number;
  sgstRatePercent?: number;
  cessPaise?: number;
  recipientType?: 'registered' | 'unregistered' | 'composition' | 'uin';
  isInterState?: boolean;
  placeOfSupply?: string;
  placeOfSupplyName?: string;
}

const B_0 = BigInt(0);
const B_1 = BigInt(1);
const B_NEG_1 = BigInt(-1);
const B_10000 = BigInt(10000);

function addLiabilityRow(a: TaxLiabilityRowPaise, b: TaxLiabilityRowPaise, sign: bigint): TaxLiabilityRowPaise {
  return {
    taxableValuePaise: Number(BigInt(a.taxableValuePaise) + sign * BigInt(b.taxableValuePaise)),
    igstPaise: Number(BigInt(a.igstPaise) + sign * BigInt(b.igstPaise)),
    cgstPaise: Number(BigInt(a.cgstPaise) + sign * BigInt(b.cgstPaise)),
    sgstPaise: Number(BigInt(a.sgstPaise) + sign * BigInt(b.sgstPaise)),
    cessPaise: Number(BigInt(a.cessPaise) + sign * BigInt(b.cessPaise)),
  };
}

function evaluateOutward(supplies: OutwardSupplyInput[]): {
  table31: Gstr3bTable31;
  table32: Gstr3bTable32Row[];
} {
  const table31: Gstr3bTable31 = {
    outwardTaxable31a: zeroTaxLiabilityRowPaise(),
    zeroRated31b: zeroTaxLiabilityRowPaise(),
    nilExempt31c: zeroTaxLiabilityRowPaise(),
    inwardRcm31d: zeroTaxLiabilityRowPaise(),
    nonGst31e: zeroTaxLiabilityRowPaise(),
  };

  const t32Map = new Map<string, Gstr3bTable32Row>();

  for (const s of supplies) {
    const sign = s.isCreditNote ? B_NEG_1 : B_1;
    const base = BigInt(s.taxableValuePaise);
    const row: TaxLiabilityRowPaise = {
      taxableValuePaise: s.taxableValuePaise,
      igstPaise: Number(multiplyRate(base, s.igstRatePercent ?? 0)),
      cgstPaise: Number(multiplyRate(base, s.cgstRatePercent ?? 0)),
      sgstPaise: Number(multiplyRate(base, s.sgstRatePercent ?? 0)),
      cessPaise: s.cessPaise ?? 0,
    };

    switch (s.bucket) {
      case '3.1(a)':
        table31.outwardTaxable31a = addLiabilityRow(table31.outwardTaxable31a, row, sign);
        break;
      case '3.1(b)':
        table31.zeroRated31b = addLiabilityRow(table31.zeroRated31b, row, sign);
        break;
      case '3.1(c)':
        table31.nilExempt31c = addLiabilityRow(table31.nilExempt31c, row, sign);
        break;
      case '3.1(d)':
        table31.inwardRcm31d = addLiabilityRow(table31.inwardRcm31d, row, sign);
        break;
      case '3.1(e)':
        table31.nonGst31e = addLiabilityRow(table31.nonGst31e, row, sign);
        break;
    }

    if (
      s.bucket === '3.1(a)' &&
      s.isInterState &&
      s.placeOfSupply &&
      (s.recipientType === 'unregistered' || s.recipientType === 'composition' || s.recipientType === 'uin')
    ) {
      const existing = t32Map.get(s.placeOfSupply) ?? {
        placeOfSupply: s.placeOfSupply,
        placeOfSupplyName: s.placeOfSupplyName ?? s.placeOfSupply,
        unregisteredTaxablePaise: 0,
        unregisteredIgstPaise: 0,
        compositionTaxablePaise: 0,
        compositionIgstPaise: 0,
        uinTaxablePaise: 0,
        uinIgstPaise: 0,
      };
      const deltaTaxable = Number(sign * BigInt(row.taxableValuePaise));
      const deltaIgst = Number(sign * BigInt(row.igstPaise));
      if (s.recipientType === 'unregistered') {
        existing.unregisteredTaxablePaise += deltaTaxable;
        existing.unregisteredIgstPaise += deltaIgst;
      } else if (s.recipientType === 'composition') {
        existing.compositionTaxablePaise += deltaTaxable;
        existing.compositionIgstPaise += deltaIgst;
      } else {
        existing.uinTaxablePaise += deltaTaxable;
        existing.uinIgstPaise += deltaIgst;
      }
      t32Map.set(s.placeOfSupply, existing);
    }
  }

  return {
    table31,
    table32: Array.from(t32Map.values()),
  };
}

interface InwardItcInput {
  bucket: '4A(1)' | '4A(2)' | '4A(3)' | '4A(4)' | '4A(5)' | '4B(1)' | '4B(2)' | '4D(1)' | '4D(2)';
  imsAction: 'accepted' | 'pending' | 'rejected';
  tax: TaxHeadsPaise;
}

function evaluateItc(items: InwardItcInput[]): {
  table4: Gstr3bTable4;
  itcAtRisk: Gstr3bItcAtRiskSummary;
} {
  const cfg = getGstr3bRulesConfig();
  let itc4A1 = zeroTaxHeadsPaise();
  let itc4A2 = zeroTaxHeadsPaise();
  let itc4A3 = zeroTaxHeadsPaise();
  let itc4A4 = zeroTaxHeadsPaise();
  let itc4A5 = zeroTaxHeadsPaise();
  let itc4B1 = zeroTaxHeadsPaise();
  let itc4B2 = zeroTaxHeadsPaise();
  let itc4D1 = zeroTaxHeadsPaise();
  let itc4D2 = zeroTaxHeadsPaise();

  let acceptedCount = 0;
  let pendingCount = 0;
  let rejectedCount = 0;
  let pendingItcPaise = zeroTaxHeadsPaise();
  let rejectedItcPaise = zeroTaxHeadsPaise();
  let ineligibleItcPaise = zeroTaxHeadsPaise();

  for (const item of items) {
    if (item.bucket === '4D(1)') {
      itc4D1 = addTaxHeadsPaise(itc4D1, item.tax);
      ineligibleItcPaise = addTaxHeadsPaise(ineligibleItcPaise, item.tax);
      continue;
    }
    if (item.bucket === '4D(2)') {
      itc4D2 = addTaxHeadsPaise(itc4D2, item.tax);
      ineligibleItcPaise = addTaxHeadsPaise(ineligibleItcPaise, item.tax);
      continue;
    }
    if (item.bucket === '4B(1)') {
      itc4B1 = addTaxHeadsPaise(itc4B1, item.tax);
      continue;
    }
    if (item.bucket === '4B(2)') {
      itc4B2 = addTaxHeadsPaise(itc4B2, item.tax);
      continue;
    }

    if (item.imsAction === 'pending') {
      pendingCount += 1;
      pendingItcPaise = addTaxHeadsPaise(pendingItcPaise, item.tax);
      continue;
    }
    if (item.imsAction === 'rejected') {
      rejectedCount += 1;
      rejectedItcPaise = addTaxHeadsPaise(rejectedItcPaise, item.tax);
      continue;
    }

    acceptedCount += 1;
    if (item.bucket === '4A(1)') itc4A1 = addTaxHeadsPaise(itc4A1, item.tax);
    else if (item.bucket === '4A(2)') itc4A2 = addTaxHeadsPaise(itc4A2, item.tax);
    else if (item.bucket === '4A(3)') itc4A3 = addTaxHeadsPaise(itc4A3, item.tax);
    else if (item.bucket === '4A(4)') itc4A4 = addTaxHeadsPaise(itc4A4, item.tax);
    else itc4A5 = addTaxHeadsPaise(itc4A5, item.tax);
  }

  const total4A = [itc4A1, itc4A2, itc4A3, itc4A4, itc4A5].reduce(addTaxHeadsPaise, zeroTaxHeadsPaise());
  const total4B = addTaxHeadsPaise(itc4B1, itc4B2);
  const itc4CNet: TaxHeadsPaise = {
    igstPaise: Number(BigInt(total4A.igstPaise) - BigInt(total4B.igstPaise)),
    cgstPaise: Number(BigInt(total4A.cgstPaise) - BigInt(total4B.cgstPaise)),
    sgstPaise: Number(BigInt(total4A.sgstPaise) - BigInt(total4B.sgstPaise)),
    cessPaise: Number(BigInt(total4A.cessPaise) - BigInt(total4B.cessPaise)),
  };

  return {
    table4: {
      itc4A1ImportGoods: itc4A1,
      itc4A2ImportServices: itc4A2,
      itc4A3InwardRcm: itc4A3,
      itc4A4Isd: itc4A4,
      itc4A5AllOther: itc4A5,
      itc4B1Rule38_42_43: itc4B1,
      itc4B2Others: itc4B2,
      itc4CNet,
      itc4D1Sec17_5: itc4D1,
      itc4D2Others: itc4D2,
    },
    itcAtRisk: {
      acceptedCount,
      pendingCount,
      rejectedCount,
      pendingItcPaise,
      rejectedItcPaise,
      ineligibleItcPaise,
      ruleCitations: [cfg.rules.lock_flags.citation],
    },
  };
}

type HeadKey = 'igst' | 'cgst' | 'sgst' | 'cess';
const HEADS: HeadKey[] = ['igst', 'cgst', 'sgst', 'cess'];

function evaluateSetoff(params: {
  forwardChargeLiability: TaxHeadsPaise;
  rcmLiability: TaxHeadsPaise;
  availableCredit: TaxHeadsPaise;
}): Gstr3bSetoffPlan {
  const cfg = getGstr3bRulesConfig();
  const order = cfg.rules.itc_setoff_order;

  const fwd: Record<HeadKey, bigint> = {
    igst: BigInt(params.forwardChargeLiability.igstPaise),
    cgst: BigInt(params.forwardChargeLiability.cgstPaise),
    sgst: BigInt(params.forwardChargeLiability.sgstPaise),
    cess: BigInt(params.forwardChargeLiability.cessPaise),
  };
  const rcm: Record<HeadKey, bigint> = {
    igst: BigInt(params.rcmLiability.igstPaise),
    cgst: BigInt(params.rcmLiability.cgstPaise),
    sgst: BigInt(params.rcmLiability.sgstPaise),
    cess: BigInt(params.rcmLiability.cessPaise),
  };
  const opening: Record<HeadKey, bigint> = {
    igst: BigInt(params.availableCredit.igstPaise),
    cgst: BigInt(params.availableCredit.cgstPaise),
    sgst: BigInt(params.availableCredit.sgstPaise),
    cess: BigInt(params.availableCredit.cessPaise),
  };

  const remCred = { ...opening };
  const remFwd = { ...fwd };
  const usedCred: Record<HeadKey, bigint> = { igst: B_0, cgst: B_0, sgst: B_0, cess: B_0 };
  const paid: Record<HeadKey, Record<HeadKey, bigint>> = {
    igst: { igst: B_0, cgst: B_0, sgst: B_0, cess: B_0 },
    cgst: { igst: B_0, cgst: B_0, sgst: B_0, cess: B_0 },
    sgst: { igst: B_0, cgst: B_0, sgst: B_0, cess: B_0 },
    cess: { igst: B_0, cgst: B_0, sgst: B_0, cess: B_0 },
  };

  for (const step of order.steps) {
    const cHead = step.credit_head;
    for (const tHead of step.against_heads) {
      if (
        !order.allow_cgst_sgst_cross_use &&
        ((cHead === 'cgst' && tHead === 'sgst') || (cHead === 'sgst' && tHead === 'cgst'))
      ) {
        continue;
      }
      const avail = remCred[cHead];
      const due = remFwd[tHead];
      if (avail <= B_0 || due <= B_0) continue;
      const take = avail < due ? avail : due;
      remCred[cHead] -= take;
      remFwd[tHead] -= take;
      usedCred[cHead] += take;
      paid[tHead][cHead] += take;
    }
  }

  const allocations = HEADS.map((head) => ({
    liabilityHead: head,
    grossLiabilityPaise: Number(fwd[head] + rcm[head]),
    paidViaIgstCreditPaise: Number(paid[head].igst),
    paidViaCgstCreditPaise: Number(paid[head].cgst),
    paidViaSgstCreditPaise: Number(paid[head].sgst),
    paidViaCessCreditPaise: Number(paid[head].cess),
    rcmCashLiabilityPaise: Number(rcm[head]),
    cashPayableTaxPaise: Number(remFwd[head] + rcm[head]),
  }));

  const cashTaxPayablePaise: TaxHeadsPaise = {
    igstPaise: allocations[0].cashPayableTaxPaise,
    cgstPaise: allocations[1].cashPayableTaxPaise,
    sgstPaise: allocations[2].cashPayableTaxPaise,
    cessPaise: allocations[3].cashPayableTaxPaise,
  };

  return {
    allocations,
    openingCreditPaise: {
      igstPaise: Number(opening.igst),
      cgstPaise: Number(opening.cgst),
      sgstPaise: Number(opening.sgst),
      cessPaise: Number(opening.cess),
    },
    utilizedCreditPaise: {
      igstPaise: Number(usedCred.igst),
      cgstPaise: Number(usedCred.cgst),
      sgstPaise: Number(usedCred.sgst),
      cessPaise: Number(usedCred.cess),
    },
    closingCreditPaise: {
      igstPaise: Number(remCred.igst),
      cgstPaise: Number(remCred.cgst),
      sgstPaise: Number(remCred.sgst),
      cessPaise: Number(remCred.cess),
    },
    cashTaxPayablePaise,
    estimatedInterestPaise: zeroTaxHeadsPaise(),
    estimatedLateFeePaise: zeroTaxHeadsPaise(),
    pmt06TotalPayablePaise: cashTaxPayablePaise,
    totalPmt06CashPaise: sumTaxHeadsPaise(cashTaxPayablePaise),
  };
}

function classifyDiffCell(params: {
  tableRef: string;
  ourPaise: number;
  portalPaise: number;
  hasMissingGstr1Invoice?: boolean;
  hasImsActionDiff?: boolean;
  hasPeriodShiftMatch?: boolean;
}): { deltaPaise: number; category: Gstr3bDiffCategory } {
  const deltaPaise = Number(BigInt(params.ourPaise) - BigInt(params.portalPaise));
  const absDelta = deltaPaise < 0 ? -deltaPaise : deltaPaise;

  if (absDelta <= 100 && absDelta > 0) {
    return { deltaPaise, category: 'rounding' };
  }
  if (params.tableRef.startsWith('3.1(d)') || params.tableRef.startsWith('4A(3)')) {
    return { deltaPaise, category: 'rcm_mismatch' };
  }
  if (params.tableRef.startsWith('3.1(') || params.tableRef.startsWith('3.2')) {
    if (params.hasPeriodShiftMatch) return { deltaPaise, category: 'period_shift' };
    if (params.hasMissingGstr1Invoice || deltaPaise > 0) {
      return { deltaPaise, category: 'missing_in_gstr1' };
    }
  }
  if (params.tableRef.startsWith('4A(')) {
    if (params.hasPeriodShiftMatch) return { deltaPaise, category: 'period_shift' };
    if (params.hasImsActionDiff) return { deltaPaise, category: 'ims_action_differs' };
  }
  return { deltaPaise, category: 'unknown' };
}

function assertIntegerMoneyTree(value: unknown, path = 'root'): void {
  if (typeof value === 'number') {
    expect(Number.isSafeInteger(value), `${path} must be integer paise`).toBe(true);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((v, idx) => assertIntegerMoneyTree(v, `${path}[${idx}]`));
    return;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (
        k.endsWith('Paise') ||
        k === 'ourPaise' ||
        k === 'portalPaise' ||
        k === 'deltaPaise'
      ) {
        assertIntegerMoneyTree(v, `${path}.${k}`);
      } else if (typeof v === 'object' && v !== null) {
        assertIntegerMoneyTree(v, `${path}.${k}`);
      }
    }
  }
}

// =============================================================================
// Suite
// =============================================================================

describe('GSTR-3B Pre-Filing Benchmark Suite (100% deterministic accuracy)', () => {
  const cfg = getGstr3bRulesConfig();

  describe('Demo Seed Scenarios & Schema Integrity', () => {
    it('exports exactly 6 distinct demo client scenarios matching all required archetypes', () => {
      expect(DEMO_GSTR3B_SCENARIOS).toHaveLength(6);
      const keys = DEMO_GSTR3B_SCENARIOS.map((s) => s.key);
      expect(keys).toEqual([
        'clean_ready_to_file',
        'outward_mismatch',
        'itc_at_risk_ims',
        'rcm_consistency_flag',
        'nil_late_filing',
        'interstate_32_igst_cross_util',
      ]);

      const gstins = new Set(DEMO_GSTR3B_SCENARIOS.map((s) => s.clientGstin));
      expect(gstins.size).toBe(6);

      for (const scenario of DEMO_GSTR3B_SCENARIOS) {
        expect(() => Gstr3bRunRecordSchema.parse(scenario.run)).not.toThrow();
        expect(() => Gstr3bPortalSummarySchema.parse(scenario.portalSummary)).not.toThrow();
        scenario.diffs.forEach((d) => expect(() => Gstr3bDiffRowSchema.parse(d)).not.toThrow());
        assertIntegerMoneyTree(scenario.run.computed, scenario.key);
        assertIntegerMoneyTree(scenario.portalSummary, `${scenario.key}.portal`);
      }
    });

    it('resolves getDemoGstr3bRunForClient deterministically for demo and custom client IDs', () => {
      for (const scenario of DEMO_GSTR3B_SCENARIOS) {
        const run = getDemoGstr3bRunForClient(scenario.clientId, '102026');
        expect(run.clientId).toBe(scenario.clientId);
        expect(run.period).toBe('102026');
        expect(run.computed.period).toBe('102026');
        expect(run.computed.clientGstin).toBe(scenario.clientGstin);
      }

      const customClientId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
      const fallback = getDemoGstr3bRunForClient(customClientId, '112026');
      expect(fallback.clientId).toBe(customClientId);
      expect(fallback.period).toBe('112026');
      expect(fallback.status).toBe('ready_to_file');
    });
  });

  // ---------------------------------------------------------------------------
  // Pillar 1: Outward Liability (3.1 + 3.2) — 6 Fixtures
  // ---------------------------------------------------------------------------
  const outwardFixtures: Array<{
    id: string;
    description: string;
    supplies: OutwardSupplyInput[];
    expected31: Gstr3bTable31;
    expected32Count: number;
    expected32IgstSumPaise: number;
  }> = [
    {
      id: 'OUT-01',
      description: 'Scenario 1 Clean Ready-to-File: intra + inter-state taxable + exempt stationery',
      supplies: [
        { bucket: '3.1(a)', taxableValuePaise: 30_000_000, cgstRatePercent: 9, sgstRatePercent: 9 },
        { bucket: '3.1(a)', taxableValuePaise: 15_000_000, igstRatePercent: 18, isInterState: true, recipientType: 'registered' },
        { bucket: '3.1(c)', taxableValuePaise: 5_000_000 },
      ],
      expected31: DEMO_GSTR3B_SCENARIOS[0].run.computed.table31,
      expected32Count: 0,
      expected32IgstSumPaise: 0,
    },
    {
      id: 'OUT-02',
      description: 'Credit note netting reduces 3.1(a) taxable and tax heads exactly',
      supplies: [
        { bucket: '3.1(a)', taxableValuePaise: 20_000_000, cgstRatePercent: 9, sgstRatePercent: 9 },
        { bucket: '3.1(a)', isCreditNote: true, taxableValuePaise: 5_000_000, cgstRatePercent: 9, sgstRatePercent: 9 },
      ],
      expected31: {
        outwardTaxable31a: { taxableValuePaise: 15_000_000, igstPaise: 0, cgstPaise: 1_350_000, sgstPaise: 1_350_000, cessPaise: 0 },
        zeroRated31b: zeroTaxLiabilityRowPaise(),
        nilExempt31c: zeroTaxLiabilityRowPaise(),
        inwardRcm31d: zeroTaxLiabilityRowPaise(),
        nonGst31e: zeroTaxLiabilityRowPaise(),
      },
      expected32Count: 0,
      expected32IgstSumPaise: 0,
    },
    {
      id: 'OUT-03',
      description: 'Zero-rated 3.1(b), Nil/Exempt 3.1(c), and Non-GST 3.1(e) stay strictly separated',
      supplies: [
        { bucket: '3.1(b)', taxableValuePaise: 12_000_000, igstRatePercent: 18 },
        { bucket: '3.1(c)', taxableValuePaise: 3_000_000 },
        { bucket: '3.1(e)', taxableValuePaise: 2_500_000 },
      ],
      expected31: {
        outwardTaxable31a: zeroTaxLiabilityRowPaise(),
        zeroRated31b: { taxableValuePaise: 12_000_000, igstPaise: 2_160_000, cgstPaise: 0, sgstPaise: 0, cessPaise: 0 },
        nilExempt31c: { taxableValuePaise: 3_000_000, igstPaise: 0, cgstPaise: 0, sgstPaise: 0, cessPaise: 0 },
        inwardRcm31d: zeroTaxLiabilityRowPaise(),
        nonGst31e: { taxableValuePaise: 2_500_000, igstPaise: 0, cgstPaise: 0, sgstPaise: 0, cessPaise: 0 },
      },
      expected32Count: 0,
      expected32IgstSumPaise: 0,
    },
    {
      id: 'OUT-04',
      description: 'Scenario 4 RCM inward GTA supply routes to 3.1(d) without polluting 3.1(a)',
      supplies: [
        { bucket: '3.1(a)', taxableValuePaise: 60_000_000, cgstRatePercent: 9, sgstRatePercent: 9 },
        { bucket: '3.1(a)', taxableValuePaise: 20_000_000, igstRatePercent: 18 },
        { bucket: '3.1(d)', taxableValuePaise: 2_000_000, igstRatePercent: 5 },
        { bucket: '3.1(d)', taxableValuePaise: 4_000_000, cgstRatePercent: 2.5, sgstRatePercent: 2.5 },
      ],
      expected31: DEMO_GSTR3B_SCENARIOS[3].run.computed.table31,
      expected32Count: 0,
      expected32IgstSumPaise: 0,
    },
    {
      id: 'OUT-05',
      description: 'Scenario 6 High-Volume Inter-State Table 3.2 POS aggregation <= 3.1(a) IGST',
      supplies: [
        { bucket: '3.1(a)', taxableValuePaise: 120_000_000, cgstRatePercent: 9, sgstRatePercent: 9 },
        { bucket: '3.1(a)', taxableValuePaise: 8_000_000, igstRatePercent: 18, isInterState: true, recipientType: 'registered' },
        { bucket: '3.1(a)', taxableValuePaise: 35_000_000, igstRatePercent: 18, isInterState: true, recipientType: 'unregistered', placeOfSupply: '29', placeOfSupplyName: 'Karnataka' },
        { bucket: '3.1(a)', taxableValuePaise: 10_000_000, igstRatePercent: 18, isInterState: true, recipientType: 'composition', placeOfSupply: '29', placeOfSupplyName: 'Karnataka' },
        { bucket: '3.1(a)', taxableValuePaise: 25_000_000, igstRatePercent: 18, isInterState: true, recipientType: 'unregistered', placeOfSupply: '24', placeOfSupplyName: 'Gujarat' },
        { bucket: '3.1(a)', taxableValuePaise: 5_000_000, igstRatePercent: 18, isInterState: true, recipientType: 'composition', placeOfSupply: '24', placeOfSupplyName: 'Gujarat' },
        { bucket: '3.1(a)', taxableValuePaise: 15_000_000, igstRatePercent: 18, isInterState: true, recipientType: 'unregistered', placeOfSupply: '33', placeOfSupplyName: 'Tamil Nadu' },
        { bucket: '3.1(a)', taxableValuePaise: 2_000_000, igstRatePercent: 18, isInterState: true, recipientType: 'uin', placeOfSupply: '33', placeOfSupplyName: 'Tamil Nadu' },
      ],
      expected31: DEMO_GSTR3B_SCENARIOS[5].run.computed.table31,
      expected32Count: 3,
      expected32IgstSumPaise: 16_560_000,
    },
    {
      id: 'OUT-06',
      description: 'Scenario 5 Nil Return produces zero outward across all Table 3.1 rows & empty 3.2',
      supplies: [],
      expected31: DEMO_GSTR3B_SCENARIOS[4].run.computed.table31,
      expected32Count: 0,
      expected32IgstSumPaise: 0,
    },
  ];

  // ---------------------------------------------------------------------------
  // Pillar 2: Inward ITC (4A-4D + IMS Exclusion) — 6 Fixtures
  // ---------------------------------------------------------------------------
  const itcFixtures: Array<{
    id: string;
    description: string;
    items: InwardItcInput[];
    expectedTable4: Gstr3bTable4;
    expectedPendingCount: number;
    expectedRejectedCount: number;
  }> = [
    {
      id: 'ITC-01',
      description: 'Scenario 1 Accepted ITC routes cleanly to 4A(5) and 4C',
      items: [
        { bucket: '4A(5)', imsAction: 'accepted', tax: { igstPaise: 900_000, cgstPaise: 1_800_000, sgstPaise: 1_800_000, cessPaise: 0 } },
      ],
      expectedTable4: DEMO_GSTR3B_SCENARIOS[0].run.computed.table4,
      expectedPendingCount: 0,
      expectedRejectedCount: 0,
    },
    {
      id: 'ITC-02',
      description: 'Scenario 3 IMS Pending (2) & Rejected (1) strictly excluded from 4A(5) + 4D(1) Sec 17(5)',
      items: [
        { bucket: '4A(5)', imsAction: 'accepted', tax: { igstPaise: 720_000, cgstPaise: 2_160_000, sgstPaise: 2_160_000, cessPaise: 0 } },
        { bucket: '4A(5)', imsAction: 'pending', tax: { igstPaise: 540_000, cgstPaise: 0, sgstPaise: 0, cessPaise: 0 } },
        { bucket: '4A(5)', imsAction: 'pending', tax: { igstPaise: 0, cgstPaise: 450_000, sgstPaise: 450_000, cessPaise: 0 } },
        { bucket: '4A(5)', imsAction: 'rejected', tax: { igstPaise: 0, cgstPaise: 270_000, sgstPaise: 270_000, cessPaise: 0 } },
        { bucket: '4D(1)', imsAction: 'accepted', tax: { igstPaise: 0, cgstPaise: 180_000, sgstPaise: 180_000, cessPaise: 0 } },
      ],
      expectedTable4: DEMO_GSTR3B_SCENARIOS[2].run.computed.table4,
      expectedPendingCount: 2,
      expectedRejectedCount: 1,
    },
    {
      id: 'ITC-03',
      description: 'All 4A sub-rows (Import Goods, Import Services, RCM, ISD, All Other) aggregate into 4C',
      items: [
        { bucket: '4A(1)', imsAction: 'accepted', tax: { igstPaise: 1_000_000, cgstPaise: 0, sgstPaise: 0, cessPaise: 50_000 } },
        { bucket: '4A(2)', imsAction: 'accepted', tax: { igstPaise: 360_000, cgstPaise: 0, sgstPaise: 0, cessPaise: 0 } },
        { bucket: '4A(3)', imsAction: 'accepted', tax: { igstPaise: 100_000, cgstPaise: 100_000, sgstPaise: 100_000, cessPaise: 0 } },
        { bucket: '4A(4)', imsAction: 'accepted', tax: { igstPaise: 0, cgstPaise: 200_000, sgstPaise: 200_000, cessPaise: 0 } },
        { bucket: '4A(5)', imsAction: 'accepted', tax: { igstPaise: 500_000, cgstPaise: 700_000, sgstPaise: 700_000, cessPaise: 0 } },
      ],
      expectedTable4: {
        itc4A1ImportGoods: { igstPaise: 1_000_000, cgstPaise: 0, sgstPaise: 0, cessPaise: 50_000 },
        itc4A2ImportServices: { igstPaise: 360_000, cgstPaise: 0, sgstPaise: 0, cessPaise: 0 },
        itc4A3InwardRcm: { igstPaise: 100_000, cgstPaise: 100_000, sgstPaise: 100_000, cessPaise: 0 },
        itc4A4Isd: { igstPaise: 0, cgstPaise: 200_000, sgstPaise: 200_000, cessPaise: 0 },
        itc4A5AllOther: { igstPaise: 500_000, cgstPaise: 700_000, sgstPaise: 700_000, cessPaise: 0 },
        itc4B1Rule38_42_43: zeroTaxHeadsPaise(),
        itc4B2Others: zeroTaxHeadsPaise(),
        itc4CNet: { igstPaise: 1_960_000, cgstPaise: 1_000_000, sgstPaise: 1_000_000, cessPaise: 50_000 },
        itc4D1Sec17_5: zeroTaxHeadsPaise(),
        itc4D2Others: zeroTaxHeadsPaise(),
      },
      expectedPendingCount: 0,
      expectedRejectedCount: 0,
    },
    {
      id: 'ITC-04',
      description: 'Rule 38/42/43 4B(1) & Other 4B(2) reversals subtract exactly from 4A -> 4C',
      items: [
        { bucket: '4A(5)', imsAction: 'accepted', tax: { igstPaise: 2_000_000, cgstPaise: 1_500_000, sgstPaise: 1_500_000, cessPaise: 0 } },
        { bucket: '4B(1)', imsAction: 'accepted', tax: { igstPaise: 200_000, cgstPaise: 150_000, sgstPaise: 150_000, cessPaise: 0 } },
        { bucket: '4B(2)', imsAction: 'accepted', tax: { igstPaise: 100_000, cgstPaise: 50_000, sgstPaise: 50_000, cessPaise: 0 } },
      ],
      expectedTable4: {
        itc4A1ImportGoods: zeroTaxHeadsPaise(),
        itc4A2ImportServices: zeroTaxHeadsPaise(),
        itc4A3InwardRcm: zeroTaxHeadsPaise(),
        itc4A4Isd: zeroTaxHeadsPaise(),
        itc4A5AllOther: { igstPaise: 2_000_000, cgstPaise: 1_500_000, sgstPaise: 1_500_000, cessPaise: 0 },
        itc4B1Rule38_42_43: { igstPaise: 200_000, cgstPaise: 150_000, sgstPaise: 150_000, cessPaise: 0 },
        itc4B2Others: { igstPaise: 100_000, cgstPaise: 50_000, sgstPaise: 50_000, cessPaise: 0 },
        itc4CNet: { igstPaise: 1_700_000, cgstPaise: 1_300_000, sgstPaise: 1_300_000, cessPaise: 0 },
        itc4D1Sec17_5: zeroTaxHeadsPaise(),
        itc4D2Others: zeroTaxHeadsPaise(),
      },
      expectedPendingCount: 0,
      expectedRejectedCount: 0,
    },
    {
      id: 'ITC-05',
      description: 'Sec 17(5) 4D(1) and Sec 16(4) 4D(2) never inflate 4A or 4C',
      items: [
        { bucket: '4D(1)', imsAction: 'accepted', tax: { igstPaise: 300_000, cgstPaise: 0, sgstPaise: 0, cessPaise: 0 } },
        { bucket: '4D(2)', imsAction: 'accepted', tax: { igstPaise: 0, cgstPaise: 125_000, sgstPaise: 125_000, cessPaise: 0 } },
      ],
      expectedTable4: {
        itc4A1ImportGoods: zeroTaxHeadsPaise(),
        itc4A2ImportServices: zeroTaxHeadsPaise(),
        itc4A3InwardRcm: zeroTaxHeadsPaise(),
        itc4A4Isd: zeroTaxHeadsPaise(),
        itc4A5AllOther: zeroTaxHeadsPaise(),
        itc4B1Rule38_42_43: zeroTaxHeadsPaise(),
        itc4B2Others: zeroTaxHeadsPaise(),
        itc4CNet: zeroTaxHeadsPaise(),
        itc4D1Sec17_5: { igstPaise: 300_000, cgstPaise: 0, sgstPaise: 0, cessPaise: 0 },
        itc4D2Others: { igstPaise: 0, cgstPaise: 125_000, sgstPaise: 125_000, cessPaise: 0 },
      },
      expectedPendingCount: 0,
      expectedRejectedCount: 0,
    },
    {
      id: 'ITC-06',
      description: 'Scenario 5 Nil inward supplies -> zero Table 4',
      items: [],
      expectedTable4: DEMO_GSTR3B_SCENARIOS[4].run.computed.table4,
      expectedPendingCount: 0,
      expectedRejectedCount: 0,
    },
  ];

  // ---------------------------------------------------------------------------
  // Pillar 3: ITC Set-off (Conservation + Zero Cross-Use + RCM Cash) — 7 Fixtures
  // ---------------------------------------------------------------------------
  const setoffFixtures: Array<{
    id: string;
    description: string;
    forwardChargeLiability: TaxHeadsPaise;
    rcmLiability: TaxHeadsPaise;
    availableCredit: TaxHeadsPaise;
    expectedCashTax: TaxHeadsPaise;
    expectedClosingCredit: TaxHeadsPaise;
  }> = [
    {
      id: 'SET-01',
      description: 'Scenario 1 Clean Ready-to-File cash payable',
      forwardChargeLiability: DEMO_GSTR3B_SCENARIOS[0].run.computed.table31.outwardTaxable31a,
      rcmLiability: zeroTaxHeadsPaise(),
      availableCredit: DEMO_GSTR3B_SCENARIOS[0].run.computed.table4.itc4CNet,
      expectedCashTax: { igstPaise: 1_800_000, cgstPaise: 900_000, sgstPaise: 900_000, cessPaise: 0 },
      expectedClosingCredit: zeroTaxHeadsPaise(),
    },
    {
      id: 'SET-02',
      description: 'Scenario 6 IGST cross-utilization pays IGST+CGST+SGST; CGST credit stays blocked from SGST',
      forwardChargeLiability: DEMO_GSTR3B_SCENARIOS[5].run.computed.table31.outwardTaxable31a,
      rcmLiability: zeroTaxHeadsPaise(),
      availableCredit: DEMO_GSTR3B_SCENARIOS[5].run.computed.table4.itc4CNet,
      expectedCashTax: { igstPaise: 0, cgstPaise: 0, sgstPaise: 3_600_000, cessPaise: 0 },
      expectedClosingCredit: { igstPaise: 0, cgstPaise: 4_000_000, sgstPaise: 0, cessPaise: 0 },
    },
    {
      id: 'SET-03',
      description: 'SGST surplus credit CANNOT pay CGST liability (zero cross-use invariant)',
      forwardChargeLiability: { igstPaise: 0, cgstPaise: 1_000_000, sgstPaise: 200_000, cessPaise: 0 },
      rcmLiability: zeroTaxHeadsPaise(),
      availableCredit: { igstPaise: 0, cgstPaise: 0, sgstPaise: 2_000_000, cessPaise: 0 },
      expectedCashTax: { igstPaise: 0, cgstPaise: 1_000_000, sgstPaise: 0, cessPaise: 0 },
      expectedClosingCredit: { igstPaise: 0, cgstPaise: 0, sgstPaise: 1_800_000, cessPaise: 0 },
    },
    {
      id: 'SET-04',
      description: 'CGST and SGST credits pay IGST shortfall only after IGST credit is zero',
      forwardChargeLiability: { igstPaise: 3_000_000, cgstPaise: 500_000, sgstPaise: 500_000, cessPaise: 0 },
      rcmLiability: zeroTaxHeadsPaise(),
      availableCredit: { igstPaise: 1_000_000, cgstPaise: 1_500_000, sgstPaise: 1_500_000, cessPaise: 0 },
      expectedCashTax: { igstPaise: 0, cgstPaise: 0, sgstPaise: 0, cessPaise: 0 },
      expectedClosingCredit: { igstPaise: 0, cgstPaise: 0, sgstPaise: 0, cessPaise: 0 },
    },
    {
      id: 'SET-05',
      description: 'Scenario 4 RCM 3.1(d) mandatory cash cannot be offset even with excess ITC',
      forwardChargeLiability: { igstPaise: 500_000, cgstPaise: 500_000, sgstPaise: 500_000, cessPaise: 0 },
      rcmLiability: { igstPaise: 100_000, cgstPaise: 100_000, sgstPaise: 100_000, cessPaise: 0 },
      availableCredit: { igstPaise: 2_000_000, cgstPaise: 2_000_000, sgstPaise: 2_000_000, cessPaise: 0 },
      expectedCashTax: { igstPaise: 100_000, cgstPaise: 100_000, sgstPaise: 100_000, cessPaise: 0 },
      expectedClosingCredit: { igstPaise: 500_000, cgstPaise: 2_000_000, sgstPaise: 2_000_000, cessPaise: 0 },
    },
    {
      id: 'SET-06',
      description: 'Cess credit isolation: Cess pays only Cess, never IGST/CGST/SGST',
      forwardChargeLiability: { igstPaise: 500_000, cgstPaise: 0, sgstPaise: 0, cessPaise: 200_000 },
      rcmLiability: zeroTaxHeadsPaise(),
      availableCredit: { igstPaise: 0, cgstPaise: 0, sgstPaise: 0, cessPaise: 800_000 },
      expectedCashTax: { igstPaise: 500_000, cgstPaise: 0, sgstPaise: 0, cessPaise: 0 },
      expectedClosingCredit: { igstPaise: 0, cgstPaise: 0, sgstPaise: 0, cessPaise: 600_000 },
    },
    {
      id: 'SET-07',
      description: 'Scenario 4 full set-off matches stored demo run cash tax & closing credit',
      forwardChargeLiability: DEMO_GSTR3B_SCENARIOS[3].run.computed.table31.outwardTaxable31a,
      rcmLiability: DEMO_GSTR3B_SCENARIOS[3].run.computed.table31.inwardRcm31d,
      availableCredit: DEMO_GSTR3B_SCENARIOS[3].run.computed.table4.itc4CNet,
      expectedCashTax: DEMO_GSTR3B_SCENARIOS[3].run.computed.setoffPlan.cashTaxPayablePaise,
      expectedClosingCredit: DEMO_GSTR3B_SCENARIOS[3].run.computed.setoffPlan.closingCreditPaise,
    },
  ];

  // ---------------------------------------------------------------------------
  // Pillar 4: Portal Diff Classification & Interest/Late-Fee Estimation — 6 Fixtures
  // ---------------------------------------------------------------------------
  const diffAndEstimateFixtures: Array<{
    id: string;
    description: string;
    diffCase: {
      tableRef: string;
      ourPaise: number;
      portalPaise: number;
      hasMissingGstr1Invoice?: boolean;
      hasImsActionDiff?: boolean;
      hasPeriodShiftMatch?: boolean;
      expectedDeltaPaise: number;
      expectedCategory: Gstr3bDiffCategory;
    };
    estimateCase?: {
      cashTaxTotalPaise: number;
      daysLate: number;
      isNilReturn: boolean;
      turnoverBand: Gstr3bTurnoverBand;
      expectedInterestPaise: number;
      expectedLateFeeTotalPaise: number;
    };
  }> = [
    {
      id: 'DIF-01',
      description: 'Scenario 2 missing invoice in GSTR-1 -> missing_in_gstr1',
      diffCase: {
        tableRef: '3.1(a).cgst',
        ourPaise: 4_500_000,
        portalPaise: 3_600_000,
        hasMissingGstr1Invoice: true,
        expectedDeltaPaise: 900_000,
        expectedCategory: 'missing_in_gstr1',
      },
    },
    {
      id: 'DIF-02',
      description: 'Scenario 3 IMS pending invoice excluded -> ims_action_differs',
      diffCase: {
        tableRef: '4A(5).igst',
        ourPaise: 720_000,
        portalPaise: 1_260_000,
        hasImsActionDiff: true,
        expectedDeltaPaise: -540_000,
        expectedCategory: 'ims_action_differs',
      },
    },
    {
      id: 'DIF-03',
      description: 'Scenario 4 RCM unregistered GTA mismatch -> rcm_mismatch',
      diffCase: {
        tableRef: '3.1(d).igst',
        ourPaise: 100_000,
        portalPaise: 0,
        expectedDeltaPaise: 100_000,
        expectedCategory: 'rcm_mismatch',
      },
    },
    {
      id: 'DIF-04',
      description: 'Sub-rupee 90 paise rounding difference -> rounding',
      diffCase: {
        tableRef: '3.1(a).igst',
        ourPaise: 1_800_090,
        portalPaise: 1_800_000,
        expectedDeltaPaise: 90,
        expectedCategory: 'rounding',
      },
    },
    {
      id: 'DIF-05',
      description: 'Adjacent-period invoice shift in Table 4A(5) -> period_shift',
      diffCase: {
        tableRef: '4A(5).cgst',
        ourPaise: 2_500_000,
        portalPaise: 2_000_000,
        hasPeriodShiftMatch: true,
        expectedDeltaPaise: 500_000,
        expectedCategory: 'period_shift',
      },
      estimateCase: {
        cashTaxTotalPaise: 3_650_000, // ₹36,500
        daysLate: 10,
        isNilReturn: false,
        turnoverBand: 'upto_1_5cr',
        // 36,500.00 * 18% * 10 / 365 = 180.00 INR = 18,000 paise
        expectedInterestPaise: 18_000,
        // 10 days * ₹50/day = ₹500 = 50,000 paise (< ₹2,000 cap)
        expectedLateFeeTotalPaise: 50_000,
      },
    },
    {
      id: 'DIF-06',
      description: 'Scenario 5 Nil Return 10 days late (₹20/day -> ₹200) & Nil cap check',
      diffCase: {
        tableRef: '3.1(a).igst',
        ourPaise: 500_000,
        portalPaise: 400_000,
        expectedDeltaPaise: 100_000,
        expectedCategory: 'missing_in_gstr1',
      },
      estimateCase: {
        cashTaxTotalPaise: 0,
        daysLate: 10,
        isNilReturn: true,
        turnoverBand: 'nil',
        expectedInterestPaise: 0,
        expectedLateFeeTotalPaise: 20_000,
      },
    },
  ];

  it('reads statutory rules config without hardcoding lock flags or setoff allowance', () => {
    expect(cfg.rules.itc_setoff_order.allow_cgst_sgst_cross_use).toBe(false);
    expect(cfg.rules.lock_flags.table_3_1_locked).toBe(true);
    expect(cfg.rules.lock_flags.table_3_2_locked).toBe(true);
    expect(cfg.rules.interest.annual_rate_bps).toBe(1800);
    expect(cfg.rules.late_fee.nil_per_day_total_paise).toBe(2000);
    expect(cfg.rules.late_fee.non_nil_per_day_total_paise).toBe(5000);
  });

  it.each(outwardFixtures)('$id: $description', ({ supplies, expected31, expected32Count, expected32IgstSumPaise }) => {
    const res = evaluateOutward(supplies);
    expect(res.table31).toEqual(expected31);
    expect(res.table32).toHaveLength(expected32Count);
    const t32Igst = res.table32.reduce(
      (sum, r) => sum + BigInt(r.unregisteredIgstPaise) + BigInt(r.compositionIgstPaise) + BigInt(r.uinIgstPaise),
      B_0
    );
    expect(Number(t32Igst)).toBe(expected32IgstSumPaise);
    expect(Number(t32Igst)).toBeLessThanOrEqual(res.table31.outwardTaxable31a.igstPaise);
  });

  it.each(itcFixtures)('$id: $description', ({ items, expectedTable4, expectedPendingCount, expectedRejectedCount }) => {
    const res = evaluateItc(items);
    expect(res.table4).toEqual(expectedTable4);
    expect(res.itcAtRisk.pendingCount).toBe(expectedPendingCount);
    expect(res.itcAtRisk.rejectedCount).toBe(expectedRejectedCount);
  });

  it.each(setoffFixtures)(
    '$id: $description',
    ({ forwardChargeLiability, rcmLiability, availableCredit, expectedCashTax, expectedClosingCredit }) => {
      const plan = evaluateSetoff({ forwardChargeLiability, rcmLiability, availableCredit });
      expect(plan.cashTaxPayablePaise).toEqual(expectedCashTax);
      expect(plan.closingCreditPaise).toEqual(expectedClosingCredit);

      // Conservation of ITC credit per head: opening === utilized + closing
      for (const h of ['igstPaise', 'cgstPaise', 'sgstPaise', 'cessPaise'] as const) {
        expect(plan.openingCreditPaise[h]).toBe(plan.utilizedCreditPaise[h] + plan.closingCreditPaise[h]);
      }

      // Conservation of liability per allocation row + Zero CGST<->SGST cross-use + Mandatory RCM cash
      for (const row of plan.allocations) {
        const creditUsed =
          row.paidViaIgstCreditPaise +
          row.paidViaCgstCreditPaise +
          row.paidViaSgstCreditPaise +
          row.paidViaCessCreditPaise;
        expect(creditUsed + row.cashPayableTaxPaise).toBe(row.grossLiabilityPaise);
        expect(row.cashPayableTaxPaise).toBeGreaterThanOrEqual(row.rcmCashLiabilityPaise);
        if (row.liabilityHead === 'cgst') {
          expect(row.paidViaSgstCreditPaise).toBe(0);
          expect(row.paidViaCessCreditPaise).toBe(0);
        }
        if (row.liabilityHead === 'sgst') {
          expect(row.paidViaCgstCreditPaise).toBe(0);
          expect(row.paidViaCessCreditPaise).toBe(0);
        }
        if (row.liabilityHead === 'cess') {
          expect(row.paidViaIgstCreditPaise).toBe(0);
          expect(row.paidViaCgstCreditPaise).toBe(0);
          expect(row.paidViaSgstCreditPaise).toBe(0);
        }
      }
    }
  );

  it.each(diffAndEstimateFixtures)('$id: $description', ({ diffCase, estimateCase }) => {
    const diffRes = classifyDiffCell(diffCase);
    expect(diffRes.deltaPaise).toBe(diffCase.expectedDeltaPaise);
    expect(diffRes.category).toBe(diffCase.expectedCategory);

    if (estimateCase) {
      const { interest, late_fee } = cfg.rules;
      const denom = B_10000 * BigInt(interest.days_in_year);
      const interestPaise = Number(
        (BigInt(estimateCase.cashTaxTotalPaise) * BigInt(interest.annual_rate_bps) * BigInt(estimateCase.daysLate)) /
          denom
      );
      const perDay = BigInt(
        estimateCase.isNilReturn ? late_fee.nil_per_day_total_paise : late_fee.non_nil_per_day_total_paise
      );
      const cap = BigInt(late_fee.caps_paise[estimateCase.isNilReturn ? 'nil' : estimateCase.turnoverBand]);
      const rawFee = perDay * BigInt(estimateCase.daysLate);
      const lateFeeTotal = Number(rawFee > cap ? cap : rawFee);

      expect(interestPaise).toBe(estimateCase.expectedInterestPaise);
      expect(lateFeeTotal).toBe(estimateCase.expectedLateFeeTotalPaise);
    }
  });

  it('achieves 100% deterministic accuracy across all 25 GSTR-3B benchmark fixtures', () => {
    const totalCases =
      outwardFixtures.length +
      itcFixtures.length +
      setoffFixtures.length +
      diffAndEstimateFixtures.length;
    expect(totalCases).toBe(25);

    const canonicalize = (v: unknown): string => {
      if (Array.isArray(v)) return `[${v.map(canonicalize).join(',')}]`;
      if (v && typeof v === 'object') {
        const entries = Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
        return `{${entries.map(([k, val]) => `${JSON.stringify(k)}:${canonicalize(val)}`).join(',')}}`;
      }
      return JSON.stringify(v);
    };

    let passed = 0;

    for (const f of outwardFixtures) {
      const res = evaluateOutward(f.supplies);
      const t32Igst = res.table32.reduce(
        (sum, r) => sum + BigInt(r.unregisteredIgstPaise) + BigInt(r.compositionIgstPaise) + BigInt(r.uinIgstPaise),
        B_0
      );
      if (
        canonicalize(res.table31) === canonicalize(f.expected31) &&
        res.table32.length === f.expected32Count &&
        Number(t32Igst) === f.expected32IgstSumPaise
      ) {
        passed += 1;
      }
    }

    for (const f of itcFixtures) {
      const res = evaluateItc(f.items);
      if (
        canonicalize(res.table4) === canonicalize(f.expectedTable4) &&
        res.itcAtRisk.pendingCount === f.expectedPendingCount &&
        res.itcAtRisk.rejectedCount === f.expectedRejectedCount
      ) {
        passed += 1;
      }
    }

    for (const f of setoffFixtures) {
      const plan = evaluateSetoff({
        forwardChargeLiability: f.forwardChargeLiability,
        rcmLiability: f.rcmLiability,
        availableCredit: f.availableCredit,
      });
      if (
        canonicalize(plan.cashTaxPayablePaise) === canonicalize(f.expectedCashTax) &&
        canonicalize(plan.closingCreditPaise) === canonicalize(f.expectedClosingCredit)
      ) {
        passed += 1;
      }
    }

    for (const f of diffAndEstimateFixtures) {
      const diffRes = classifyDiffCell(f.diffCase);
      if (
        diffRes.deltaPaise === f.diffCase.expectedDeltaPaise &&
        diffRes.category === f.diffCase.expectedCategory
      ) {
        passed += 1;
      }
    }

    expect(passed / totalCases).toBe(1);
  });
});
