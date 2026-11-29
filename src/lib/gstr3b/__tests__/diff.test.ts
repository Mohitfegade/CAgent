import { describe, expect, it } from 'vitest';
import { compareComputedVsPortal } from '../diff';
import { zeroTaxHeadsPaise, zeroTaxLiabilityRowPaise } from '../rules';
import {
  Gstr3bDiffRowSchema,
  type Gstr3bComputedSummary,
  type Gstr3bPortalSummary,
} from '../types';

function createBaseFixtures(): {
  computed: Gstr3bComputedSummary;
  portal: Gstr3bPortalSummary;
} {
  const table31 = {
    outwardTaxable31a: {
      taxableValuePaise: 10000000,
      igstPaise: 900000,
      cgstPaise: 450000,
      sgstPaise: 450000,
      cessPaise: 0,
    },
    zeroRated31b: { ...zeroTaxLiabilityRowPaise(), taxableValuePaise: 500000 },
    nilExempt31c: { ...zeroTaxLiabilityRowPaise(), taxableValuePaise: 200000 },
    inwardRcm31d: {
      taxableValuePaise: 1000000,
      igstPaise: 0,
      cgstPaise: 90000,
      sgstPaise: 90000,
      cessPaise: 0,
    },
    nonGst31e: { ...zeroTaxLiabilityRowPaise(), taxableValuePaise: 100000 },
  };

  const table32 = [
    {
      placeOfSupply: '29',
      placeOfSupplyName: 'Karnataka',
      unregisteredTaxablePaise: 3000000,
      unregisteredIgstPaise: 540000,
      compositionTaxablePaise: 0,
      compositionIgstPaise: 0,
      uinTaxablePaise: 0,
      uinIgstPaise: 0,
    },
  ];

  const table4 = {
    itc4A1ImportGoods: { igstPaise: 100000, cgstPaise: 0, sgstPaise: 0, cessPaise: 0 },
    itc4A2ImportServices: zeroTaxHeadsPaise(),
    itc4A3InwardRcm: { igstPaise: 0, cgstPaise: 90000, sgstPaise: 90000, cessPaise: 0 },
    itc4A4Isd: zeroTaxHeadsPaise(),
    itc4A5AllOther: { igstPaise: 500000, cgstPaise: 200000, sgstPaise: 200000, cessPaise: 0 },
    itc4B1Rule38_42_43: zeroTaxHeadsPaise(),
    itc4B2Others: zeroTaxHeadsPaise(),
    itc4CNet: { igstPaise: 600000, cgstPaise: 290000, sgstPaise: 290000, cessPaise: 0 },
    itc4D1Sec17_5: { igstPaise: 50000, cgstPaise: 25000, sgstPaise: 25000, cessPaise: 0 },
    itc4D2Others: zeroTaxHeadsPaise(),
  };

  const computed: Gstr3bComputedSummary = {
    period: '112026',
    clientGstin: '27AABCU9603R1ZM',
    table31: structuredClone(table31),
    table32: structuredClone(table32),
    table4: structuredClone(table4),
    itcAtRisk: {
      acceptedCount: 10,
      pendingCount: 0,
      rejectedCount: 0,
      pendingItcPaise: zeroTaxHeadsPaise(),
      rejectedItcPaise: zeroTaxHeadsPaise(),
      ineligibleItcPaise: zeroTaxHeadsPaise(),
      ruleCitations: [],
    },
    setoffPlan: {
      allocations: [],
      openingCreditPaise: zeroTaxHeadsPaise(),
      utilizedCreditPaise: zeroTaxHeadsPaise(),
      closingCreditPaise: zeroTaxHeadsPaise(),
      cashTaxPayablePaise: zeroTaxHeadsPaise(),
      estimatedInterestPaise: zeroTaxHeadsPaise(),
      estimatedLateFeePaise: zeroTaxHeadsPaise(),
      pmt06TotalPayablePaise: zeroTaxHeadsPaise(),
      totalPmt06CashPaise: 0,
    },
    estimate: {
      isEstimated: true,
      disclaimer: 'Estimate only',
      daysLate: 0,
      isNilReturn: false,
      interestPaise: zeroTaxHeadsPaise(),
      lateFeePaise: zeroTaxHeadsPaise(),
      totalEstimatedChargesPaise: 0,
      citations: [],
    },
    blockers: [],
  };

  const portal: Gstr3bPortalSummary = {
    adapterVersion: '2024.1-gstn-auto3b',
    gstin: '27AABCU9603R1ZM',
    retPeriod: '112026',
    table31: structuredClone(table31),
    table32: structuredClone(table32),
    table4: structuredClone(table4),
  };

  return { computed, portal };
}

describe('compareComputedVsPortal (Lane F)', () => {
  it('returns zero diffs when computed and portal match in exact paise', () => {
    const { computed, portal } = createBaseFixtures();

    const result = compareComputedVsPortal({
      runId: 'run-1',
      computed,
      portal,
    });

    expect(result.diffs).toEqual([]);
    expect(result.totalDiffCount).toBe(0);
    expect(result.hasUnresolvedDiffs).toBe(false);
  });

  it('enforces zero-tolerance paise comparison (even 1 paise produces a diff)', () => {
    const { computed, portal } = createBaseFixtures();
    computed.table31.outwardTaxable31a.igstPaise += 1;
    portal.table4.itc4CNet.cgstPaise += 1;

    const result = compareComputedVsPortal({
      runId: 'run-zero-tol',
      computed,
      portal,
    });

    expect(result.totalDiffCount).toBe(2);
    expect(result.hasUnresolvedDiffs).toBe(true);
    expect(result.diffs[0]).toMatchObject({
      runId: 'run-zero-tol',
      tableRef: '3.1(a).igst',
      deltaPaise: 1,
      category: 'rounding',
      explanationCode: 'ROUNDING_DIFF_UNDER_2_RS',
      resolved: false,
      resolutionNote: null,
    });
    expect(result.diffs[1]).toMatchObject({
      tableRef: '4C.cgst',
      deltaPaise: -1,
      category: 'rounding',
      explanationCode: 'ROUNDING_DIFF_UNDER_2_RS',
    });

    for (const row of result.diffs) {
      expect(() => Gstr3bDiffRowSchema.parse(row)).not.toThrow();
    }
  });

  it('classifies <= 200 paise (<= Rs 2) as rounding and 201 paise as table-specific category', () => {
    const { computed, portal } = createBaseFixtures();
    // Exactly 200 paise on 3.1(d) -> still rounding
    computed.table31.inwardRcm31d.cgstPaise += 200;
    // Exactly -200 paise on 4A(5) -> still rounding
    computed.table4.itc4A5AllOther.igstPaise -= 200;
    // 201 paise on 3.1(d).sgst -> rcm_mismatch
    computed.table31.inwardRcm31d.sgstPaise += 201;

    const result = compareComputedVsPortal({
      runId: 'run-boundary',
      computed,
      portal,
    });

    expect(result.totalDiffCount).toBe(3);

    const rcmRounding = result.diffs.find((d) => d.tableRef === '3.1(d).cgst');
    const itcRounding = result.diffs.find((d) => d.tableRef === '4A(5).igst');
    const rcmRealDiff = result.diffs.find((d) => d.tableRef === '3.1(d).sgst');

    expect(rcmRounding?.category).toBe('rounding');
    expect(rcmRounding?.explanationCode).toBe('ROUNDING_DIFF_UNDER_2_RS');

    expect(itcRounding?.category).toBe('rounding');
    expect(itcRounding?.explanationCode).toBe('ROUNDING_DIFF_UNDER_2_RS');

    expect(rcmRealDiff?.category).toBe('rcm_mismatch');
    expect(rcmRealDiff?.explanationCode).toBe('RCM_REGISTER_VS_PORTAL_DIFF');
  });

  it('classifies Table 3.1(d) and Table 4A(3) diffs (> Rs 2) as rcm_mismatch', () => {
    const { computed, portal } = createBaseFixtures();
    computed.table31.inwardRcm31d.taxableValuePaise += 50000;
    computed.table4.itc4A3InwardRcm.cgstPaise += 4500;

    const result = compareComputedVsPortal({
      runId: 'run-rcm',
      computed,
      portal,
    });

    expect(result.totalDiffCount).toBe(2);
    expect(result.byCategory.rcm_mismatch).toBe(2);
    for (const d of result.diffs) {
      expect(d.category).toBe('rcm_mismatch');
      expect(d.explanationCode).toBe('RCM_REGISTER_VS_PORTAL_DIFF');
      expect(d.explanationDetail).toBeTruthy();
    }
  });

  it('classifies Table 3.1(a)/(b)/(c)/(e) and 3.2 diffs as missing_in_gstr1 or period_shift based on context', () => {
    const { computed, portal } = createBaseFixtures();
    computed.table31.outwardTaxable31a.taxableValuePaise += 100000;
    computed.table31.zeroRated31b.taxableValuePaise += 50000;
    computed.table31.nilExempt31c.taxableValuePaise += 25000;
    computed.table31.nonGst31e.taxableValuePaise += 10000;
    computed.table32[0].unregisteredIgstPaise += 18000;
    // Also add an extra POS row present only in portal
    portal.table32.push({
      placeOfSupply: '07',
      placeOfSupplyName: 'Delhi',
      unregisteredTaxablePaise: 200000,
      unregisteredIgstPaise: 36000,
      compositionTaxablePaise: 0,
      compositionIgstPaise: 0,
      uinTaxablePaise: 0,
      uinIgstPaise: 0,
    });

    const withoutPeriodShift = compareComputedVsPortal({
      runId: 'run-outward-1',
      computed,
      portal,
    });

    expect(withoutPeriodShift.totalDiffCount).toBe(7);
    expect(withoutPeriodShift.byCategory.missing_in_gstr1).toBe(7);
    for (const d of withoutPeriodShift.diffs) {
      expect(d.category).toBe('missing_in_gstr1');
      expect(d.explanationCode).toBe('OUTWARD_GSTR1_SYNC_DIFF');
    }

    const withPeriodShift = compareComputedVsPortal({
      runId: 'run-outward-2',
      computed,
      portal,
      context: { hasPeriodShiftSales: true },
    });

    expect(withPeriodShift.totalDiffCount).toBe(7);
    expect(withPeriodShift.byCategory.period_shift).toBe(7);
    for (const d of withPeriodShift.diffs) {
      expect(d.category).toBe('period_shift');
      expect(d.explanationCode).toBe('OUTWARD_PERIOD_SHIFT_DIFF');
    }
  });

  it('classifies Table 4A(5) and 4C diffs as ims_action_differs, period_shift, or unknown deterministically', () => {
    const { computed, portal } = createBaseFixtures();
    computed.table4.itc4A5AllOther.igstPaise -= 120000;
    computed.table4.itc4CNet.igstPaise -= 120000;

    // 1. IMS Pending/Rejected count in context > 0 -> ims_action_differs
    const imsContextRes = compareComputedVsPortal({
      runId: 'run-ims-1',
      computed,
      portal,
      context: { pendingOrRejectedCount: 2 },
    });
    expect(imsContextRes.totalDiffCount).toBe(2);
    expect(imsContextRes.byCategory.ims_action_differs).toBe(2);
    expect(imsContextRes.diffs[0].explanationCode).toBe(
      'IMS_PENDING_OR_REJECTED_DIFF'
    );

    // 2. Derived from computed.itcAtRisk when context omitted
    computed.itcAtRisk.pendingCount = 1;
    const imsDerivedRes = compareComputedVsPortal({
      runId: 'run-ims-2',
      computed,
      portal,
    });
    expect(imsDerivedRes.byCategory.ims_action_differs).toBe(2);

    // 3. Explicit pendingOrRejectedCount: 0 + hasPeriodShiftItc: true -> period_shift
    const periodShiftRes = compareComputedVsPortal({
      runId: 'run-ims-3',
      computed,
      portal,
      context: { pendingOrRejectedCount: 0, hasPeriodShiftItc: true },
    });
    expect(periodShiftRes.byCategory.period_shift).toBe(2);
    expect(periodShiftRes.diffs[0].explanationCode).toBe('ITC_PERIOD_SHIFT_DIFF');

    // 4. Explicit pendingOrRejectedCount: 0 + no period shift -> unknown
    const unknownRes = compareComputedVsPortal({
      runId: 'run-ims-4',
      computed,
      portal,
      context: { pendingOrRejectedCount: 0, hasPeriodShiftItc: false },
    });
    expect(unknownRes.byCategory.unknown).toBe(2);
    expect(unknownRes.diffs[0].explanationCode).toBe(
      'ITC_PORTAL_UNEXPLAINED_DIFF'
    );
  });

  it('compares remaining Table 4 sections (4A(1), 4A(2), 4A(4), 4B(1)-(2), 4D(1)-(2))', () => {
    const { computed, portal } = createBaseFixtures();
    computed.table4.itc4A1ImportGoods.igstPaise += 10000;
    computed.table4.itc4A2ImportServices.igstPaise += 20000;
    computed.table4.itc4A4Isd.cgstPaise += 5000;
    computed.table4.itc4B1Rule38_42_43.igstPaise += 3000;
    computed.table4.itc4B2Others.sgstPaise += 4000;
    computed.table4.itc4D1Sec17_5.cessPaise += 6000;
    computed.table4.itc4D2Others.igstPaise += 7000;

    const result = compareComputedVsPortal({
      runId: 'run-t4-all',
      computed,
      portal,
    });

    expect(result.diffs.map((d) => d.tableRef)).toEqual([
      '4A(1).igst',
      '4A(2).igst',
      '4A(4).cgst',
      '4B(1).igst',
      '4B(2).sgst',
      '4D(1).cess',
      '4D(2).igst',
    ]);
  });
});
