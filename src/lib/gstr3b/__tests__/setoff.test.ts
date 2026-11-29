import { describe, it, expect } from 'vitest';
import { computeItcSetoffPlan } from '../setoff';
import {
  getGstr3bRulesConfig,
  zeroTaxHeadsPaise,
  zeroTaxLiabilityRowPaise,
} from '../rules';
import {
  Gstr3bSetoffPlanSchema,
  type Gstr3bRulesConfig,
  type Gstr3bTable31,
  type TaxHeadsPaise,
} from '../types';

function makeTable31(overrides?: {
  outward31a?: Partial<TaxHeadsPaise>;
  zeroRated31b?: Partial<TaxHeadsPaise>;
  rcm31d?: Partial<TaxHeadsPaise>;
}): Gstr3bTable31 {
  return {
    outwardTaxable31a: {
      ...zeroTaxLiabilityRowPaise(),
      ...overrides?.outward31a,
    },
    zeroRated31b: {
      ...zeroTaxLiabilityRowPaise(),
      ...overrides?.zeroRated31b,
    },
    nilExempt31c: zeroTaxLiabilityRowPaise(),
    inwardRcm31d: {
      ...zeroTaxLiabilityRowPaise(),
      ...overrides?.rcm31d,
    },
    nonGst31e: zeroTaxLiabilityRowPaise(),
  };
}

function makeHeads(overrides?: Partial<TaxHeadsPaise>): TaxHeadsPaise {
  return {
    ...zeroTaxHeadsPaise(),
    ...overrides,
  };
}

/** Deterministic Mulberry32 PRNG for reproducible property-based tests. */
function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomPaise(rand: () => number, maxPaise = 50_000_000): number {
  const bucket = rand();
  if (bucket < 0.2) return 0;
  if (bucket < 0.5) return Math.floor(rand() * 10_000);
  return Math.floor(rand() * maxPaise);
}

describe('computeItcSetoffPlan', () => {
  it('handles nil/zero liabilities and zero ITC cleanly', () => {
    const plan = computeItcSetoffPlan({
      table31: makeTable31(),
      netItc4C: zeroTaxHeadsPaise(),
    });

    expect(() => Gstr3bSetoffPlanSchema.parse(plan)).not.toThrow();
    expect(plan.allocations).toHaveLength(4);
    expect(plan.totalPmt06CashPaise).toBe(0);
    expect(plan.utilizedCreditPaise).toEqual(zeroTaxHeadsPaise());
    expect(plan.closingCreditPaise).toEqual(zeroTaxHeadsPaise());
    expect(plan.cashTaxPayablePaise).toEqual(zeroTaxHeadsPaise());
  });

  it('exhausts IGST credit across IGST -> CGST -> SGST before using CGST/SGST credit', () => {
    const plan = computeItcSetoffPlan({
      table31: makeTable31({
        outward31a: {
          igstPaise: 100_000,
          cgstPaise: 50_000,
          sgstPaise: 50_000,
          cessPaise: 10_000,
        },
      }),
      netItc4C: makeHeads({
        igstPaise: 140_000,
        cgstPaise: 30_000,
        sgstPaise: 30_000,
        cessPaise: 6_000,
      }),
    });

    const byHead = Object.fromEntries(
      plan.allocations.map((row) => [row.liabilityHead, row])
    );

    // IGST credit (140k) pays IGST (100k) + CGST (40k) -> IGST credit exhausted
    expect(byHead.igst.paidViaIgstCreditPaise).toBe(100_000);
    expect(byHead.igst.cashPayableTaxPaise).toBe(0);

    // CGST receives 40k from IGST credit + 10k from CGST credit
    expect(byHead.cgst.paidViaIgstCreditPaise).toBe(40_000);
    expect(byHead.cgst.paidViaCgstCreditPaise).toBe(10_000);
    expect(byHead.cgst.cashPayableTaxPaise).toBe(0);

    // SGST receives 30k from SGST credit, 20k shortfall in cash (CGST remaining 20k cannot pay SGST!)
    expect(byHead.sgst.paidViaSgstCreditPaise).toBe(30_000);
    expect(byHead.sgst.paidViaCgstCreditPaise).toBe(0);
    expect(byHead.sgst.cashPayableTaxPaise).toBe(20_000);

    // Cess pays Cess only
    expect(byHead.cess.paidViaCessCreditPaise).toBe(6_000);
    expect(byHead.cess.cashPayableTaxPaise).toBe(4_000);

    expect(plan.utilizedCreditPaise).toEqual({
      igstPaise: 140_000,
      cgstPaise: 10_000,
      sgstPaise: 30_000,
      cessPaise: 6_000,
    });
    expect(plan.closingCreditPaise).toEqual({
      igstPaise: 0,
      cgstPaise: 20_000,
      sgstPaise: 0,
      cessPaise: 0,
    });
    expect(plan.cashTaxPayablePaise).toEqual({
      igstPaise: 0,
      cgstPaise: 0,
      sgstPaise: 20_000,
      cessPaise: 4_000,
    });
    expect(plan.totalPmt06CashPaise).toBe(24_000);
  });

  it('allows CGST and SGST credits to spill over to IGST liability after paying own head', () => {
    const plan = computeItcSetoffPlan({
      table31: makeTable31({
        outward31a: {
          igstPaise: 200_000,
          cgstPaise: 20_000,
          sgstPaise: 30_000,
        },
      }),
      netItc4C: makeHeads({
        igstPaise: 50_000,
        cgstPaise: 80_000,
        sgstPaise: 70_000,
      }),
    });

    const byHead = Object.fromEntries(
      plan.allocations.map((row) => [row.liabilityHead, row])
    );

    // IGST: 50k IGST credit + 60k CGST credit + 40k SGST credit = 150k ITC, 50k cash
    expect(byHead.igst.paidViaIgstCreditPaise).toBe(50_000);
    expect(byHead.igst.paidViaCgstCreditPaise).toBe(60_000);
    expect(byHead.igst.paidViaSgstCreditPaise).toBe(40_000);
    expect(byHead.igst.cashPayableTaxPaise).toBe(50_000);

    expect(byHead.cgst.paidViaCgstCreditPaise).toBe(20_000);
    expect(byHead.sgst.paidViaSgstCreditPaise).toBe(30_000);
    expect(plan.closingCreditPaise).toEqual(zeroTaxHeadsPaise());
  });

  it('never uses ITC to pay 3.1(d) RCM liability even when excess ITC exists', () => {
    const plan = computeItcSetoffPlan({
      table31: makeTable31({
        outward31a: { igstPaise: 20_000, cgstPaise: 10_000, sgstPaise: 10_000 },
        rcm31d: { igstPaise: 15_000, cgstPaise: 25_000, sgstPaise: 25_000, cessPaise: 5_000 },
      }),
      netItc4C: makeHeads({
        igstPaise: 500_000,
        cgstPaise: 500_000,
        sgstPaise: 500_000,
        cessPaise: 500_000,
      }),
    });

    expect(plan.cashTaxPayablePaise).toEqual({
      igstPaise: 15_000,
      cgstPaise: 25_000,
      sgstPaise: 25_000,
      cessPaise: 5_000,
    });
    expect(plan.totalPmt06CashPaise).toBe(70_000);
    expect(plan.utilizedCreditPaise).toEqual({
      igstPaise: 40_000,
      cgstPaise: 0,
      sgstPaise: 0,
      cessPaise: 0,
    });
  });

  it('includes Table 3.1(b) zero-rated forward-charge liability and opening credit ledger', () => {
    const plan = computeItcSetoffPlan({
      table31: makeTable31({
        outward31a: { cgstPaise: 10_000, sgstPaise: 10_000 },
        zeroRated31b: { igstPaise: 90_000 },
      }),
      netItc4C: makeHeads({ igstPaise: 40_000 }),
      openingCreditLedger: makeHeads({ igstPaise: 50_000 }),
      estimatedInterest: makeHeads({ igstPaise: 1_500 }),
      estimatedLateFee: makeHeads({ cgstPaise: 2_500, sgstPaise: 2_500 }),
    });

    expect(plan.openingCreditPaise).toEqual({
      igstPaise: 50_000,
      cgstPaise: 0,
      sgstPaise: 0,
      cessPaise: 0,
    });
    expect(plan.utilizedCreditPaise.igstPaise).toBe(90_000);
    expect(plan.closingCreditPaise.igstPaise).toBe(0);
    expect(plan.cashTaxPayablePaise).toEqual({
      igstPaise: 0,
      cgstPaise: 10_000,
      sgstPaise: 10_000,
      cessPaise: 0,
    });
    expect(plan.pmt06TotalPayablePaise).toEqual({
      igstPaise: 1_500,
      cgstPaise: 12_500,
      sgstPaise: 12_500,
      cessPaise: 0,
    });
    expect(plan.totalPmt06CashPaise).toBe(26_500);
  });

  it('reads set-off order from config rather than hardcoding it', () => {
    const base = getGstr3bRulesConfig();
    const customConfig: Gstr3bRulesConfig = {
      ...base,
      rules: {
        ...base.rules,
        itc_setoff_order: {
          ...base.rules.itc_setoff_order,
          // Custom order: IGST pays IGST -> SGST -> CGST
          steps: [
            { credit_head: 'igst', against_heads: ['igst', 'sgst', 'cgst'] },
            { credit_head: 'cgst', against_heads: ['cgst', 'igst'] },
            { credit_head: 'sgst', against_heads: ['sgst', 'igst'] },
            { credit_head: 'cess', against_heads: ['cess'] },
          ],
        },
      },
    };

    const plan = computeItcSetoffPlan({
      table31: makeTable31({
        outward31a: { igstPaise: 50_000, cgstPaise: 50_000, sgstPaise: 50_000 },
      }),
      netItc4C: makeHeads({ igstPaise: 100_000 }),
      config: customConfig,
    });

    const byHead = Object.fromEntries(
      plan.allocations.map((row) => [row.liabilityHead, row])
    );

    // Under custom order, SGST receives the remaining 50k IGST credit and CGST is paid in cash
    expect(byHead.sgst.paidViaIgstCreditPaise).toBe(50_000);
    expect(byHead.sgst.cashPayableTaxPaise).toBe(0);
    expect(byHead.cgst.paidViaIgstCreditPaise).toBe(0);
    expect(byHead.cgst.cashPayableTaxPaise).toBe(50_000);
  });

  it('enforces allow_cgst_sgst_cross_use = false even if config steps mistakenly list cross-use', () => {
    const base = getGstr3bRulesConfig();
    const badStepsConfig: Gstr3bRulesConfig = {
      ...base,
      rules: {
        ...base.rules,
        itc_setoff_order: {
          ...base.rules.itc_setoff_order,
          allow_cgst_sgst_cross_use: false,
          steps: [
            { credit_head: 'igst', against_heads: ['igst', 'cgst', 'sgst'] },
            { credit_head: 'cgst', against_heads: ['cgst', 'sgst', 'igst'] },
            { credit_head: 'sgst', against_heads: ['sgst', 'cgst', 'igst'] },
            { credit_head: 'cess', against_heads: ['cess'] },
          ],
        },
      },
    };

    const plan = computeItcSetoffPlan({
      table31: makeTable31({
        outward31a: { cgstPaise: 10_000, sgstPaise: 50_000 },
      }),
      netItc4C: makeHeads({ cgstPaise: 100_000 }),
      config: badStepsConfig,
    });

    const byHead = Object.fromEntries(
      plan.allocations.map((row) => [row.liabilityHead, row])
    );
    expect(byHead.sgst.paidViaCgstCreditPaise).toBe(0);
    expect(byHead.sgst.cashPayableTaxPaise).toBe(50_000);
  });

  it('rejects non-integer (float) paise inputs', () => {
    expect(() =>
      computeItcSetoffPlan({
        table31: makeTable31({ outward31a: { igstPaise: 100.5 } }),
        netItc4C: zeroTaxHeadsPaise(),
      })
    ).toThrow(TypeError);
  });

  it('satisfies all 5 statutory invariants across 300 pseudo-random scenarios', () => {
    const rand = createPrng(20261129);
    const SCENARIOS = 300;

    for (let i = 0; i < SCENARIOS; i++) {
      const table31 = makeTable31({
        outward31a: {
          igstPaise: randomPaise(rand),
          cgstPaise: randomPaise(rand),
          sgstPaise: randomPaise(rand),
          cessPaise: randomPaise(rand, 5_000_000),
        },
        zeroRated31b: {
          igstPaise: randomPaise(rand, 10_000_000),
          cessPaise: randomPaise(rand, 1_000_000),
        },
        rcm31d: {
          igstPaise: randomPaise(rand, 5_000_000),
          cgstPaise: randomPaise(rand, 5_000_000),
          sgstPaise: randomPaise(rand, 5_000_000),
          cessPaise: randomPaise(rand, 1_000_000),
        },
      });

      const netItc4C = makeHeads({
        igstPaise: randomPaise(rand),
        cgstPaise: randomPaise(rand),
        sgstPaise: randomPaise(rand),
        cessPaise: randomPaise(rand, 5_000_000),
      });

      const openingCreditLedger = makeHeads({
        igstPaise: randomPaise(rand, 10_000_000),
        cgstPaise: randomPaise(rand, 10_000_000),
        sgstPaise: randomPaise(rand, 10_000_000),
        cessPaise: randomPaise(rand, 2_000_000),
      });

      const estimatedInterest = makeHeads({
        igstPaise: randomPaise(rand, 100_000),
        cgstPaise: randomPaise(rand, 100_000),
        sgstPaise: randomPaise(rand, 100_000),
        cessPaise: randomPaise(rand, 50_000),
      });

      const estimatedLateFee = makeHeads({
        cgstPaise: randomPaise(rand, 500_000),
        sgstPaise: randomPaise(rand, 500_000),
      });

      const plan = computeItcSetoffPlan({
        table31,
        netItc4C,
        openingCreditLedger,
        estimatedInterest,
        estimatedLateFee,
      });

      // Validate against Zod schema
      expect(() => Gstr3bSetoffPlanSchema.parse(plan)).not.toThrow();

      // (a) Total credit conserved per head & in aggregate: opening + new == utilized + closing
      const heads: Array<keyof TaxHeadsPaise> = [
        'igstPaise',
        'cgstPaise',
        'sgstPaise',
        'cessPaise',
      ];
      for (const h of heads) {
        expect(plan.openingCreditPaise[h] + netItc4C[h]).toBe(
          plan.utilizedCreditPaise[h] + plan.closingCreditPaise[h]
        );
      }

      // (b) No credit, cash, or liability ever negative
      for (const h of heads) {
        expect(plan.openingCreditPaise[h]).toBeGreaterThanOrEqual(0);
        expect(plan.utilizedCreditPaise[h]).toBeGreaterThanOrEqual(0);
        expect(plan.closingCreditPaise[h]).toBeGreaterThanOrEqual(0);
        expect(plan.cashTaxPayablePaise[h]).toBeGreaterThanOrEqual(0);
        expect(plan.pmt06TotalPayablePaise[h]).toBeGreaterThanOrEqual(0);
      }
      expect(plan.totalPmt06CashPaise).toBeGreaterThanOrEqual(0);

      // (c) Zero CGST <-> SGST cross-use (and Cess isolation)
      const byHead = Object.fromEntries(
        plan.allocations.map((row) => [row.liabilityHead, row])
      );
      expect(byHead.cgst.paidViaSgstCreditPaise).toBe(0);
      expect(byHead.sgst.paidViaCgstCreditPaise).toBe(0);
      expect(byHead.igst.paidViaCessCreditPaise).toBe(0);
      expect(byHead.cgst.paidViaCessCreditPaise).toBe(0);
      expect(byHead.sgst.paidViaCessCreditPaise).toBe(0);
      expect(byHead.cess.paidViaIgstCreditPaise).toBe(0);
      expect(byHead.cess.paidViaCgstCreditPaise).toBe(0);
      expect(byHead.cess.paidViaSgstCreditPaise).toBe(0);

      // (d) IGST credit exhausted completely before CGST or SGST credit is used
      if (
        plan.utilizedCreditPaise.cgstPaise > 0 ||
        plan.utilizedCreditPaise.sgstPaise > 0
      ) {
        expect(plan.closingCreditPaise.igstPaise).toBe(0);
      }

      // (e) RCM always paid in cash (never via ITC)
      const rcmByHead = {
        igst: table31.inwardRcm31d.igstPaise,
        cgst: table31.inwardRcm31d.cgstPaise,
        sgst: table31.inwardRcm31d.sgstPaise,
        cess: table31.inwardRcm31d.cessPaise,
      };
      for (const row of plan.allocations) {
        const itcPaid =
          row.paidViaIgstCreditPaise +
          row.paidViaCgstCreditPaise +
          row.paidViaSgstCreditPaise +
          row.paidViaCessCreditPaise;

        expect(row.grossLiabilityPaise).toBeGreaterThanOrEqual(0);
        expect(row.cashPayableTaxPaise).toBeGreaterThanOrEqual(0);
        expect(row.rcmCashLiabilityPaise).toBe(rcmByHead[row.liabilityHead]);
        expect(row.cashPayableTaxPaise).toBeGreaterThanOrEqual(
          row.rcmCashLiabilityPaise
        );
        expect(itcPaid).toBeLessThanOrEqual(
          row.grossLiabilityPaise - row.rcmCashLiabilityPaise
        );
        expect(row.grossLiabilityPaise).toBe(itcPaid + row.cashPayableTaxPaise);
      }
    }
  });
});
