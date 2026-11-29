import { describe, it, expect } from 'vitest';
import {
  estimateInterestAndLateFee,
  mapAatoBandToTurnoverSlab,
} from '../estimate';
import { getGstr3bRulesConfig, zeroTaxHeadsPaise } from '../rules';
import {
  Gstr3bEstimateSummarySchema,
  type Gstr3bRulesConfig,
} from '../types';

describe('estimateInterestAndLateFee', () => {
  it('returns zero charges when daysLate is 0 while retaining estimated metadata', () => {
    const result = estimateInterestAndLateFee({
      netCashTaxLiabilityPaise: {
        igstPaise: 500_000,
        cgstPaise: 250_000,
        sgstPaise: 250_000,
        cessPaise: 100_000,
      },
      daysLate: 0,
      isNilReturn: false,
      turnoverSlab: 'upto_1_5cr',
    });

    expect(() => Gstr3bEstimateSummarySchema.parse(result)).not.toThrow();
    expect(result.isEstimated).toBe(true);
    expect(result.disclaimer).toContain('Estimate only');
    expect(result.disclaimer).toContain('portal');
    expect(result.disclaimer).toContain('final');
    expect(result.interestPaise).toEqual(zeroTaxHeadsPaise());
    expect(result.lateFeePaise).toEqual(zeroTaxHeadsPaise());
    expect(result.totalEstimatedChargesPaise).toBe(0);
    expect(result.citations.length).toBeGreaterThanOrEqual(2);
  });

  it('computes exact 18% p.a. interest per head over 365 days', () => {
    const result = estimateInterestAndLateFee({
      netCashTaxLiabilityPaise: {
        igstPaise: 100_000, // Rs 1,000 -> Rs 180 for 365 days
        cgstPaise: 200_000, // Rs 2,000 -> Rs 360 for 365 days
        sgstPaise: 300_000, // Rs 3,000 -> Rs 540 for 365 days
        cessPaise: 50_000, // Rs 500 -> Rs 90 for 365 days
      },
      daysLate: 365,
      isNilReturn: false,
      turnoverSlab: 'above_5cr',
    });

    expect(result.interestPaise).toEqual({
      igstPaise: 18_000,
      cgstPaise: 36_000,
      sgstPaise: 54_000,
      cessPaise: 9_000,
    });
  });

  it('applies exact half-up rounding for fractional paise in BigInt arithmetic', () => {
    // numerator = cash * 1800 * days; denominator = 10000 * 365 = 3,650,000
    // Let days = 1, cash = 1014 -> 1014 * 1800 = 1,825,200 (1,825,200 * 2 = 3,650,400 >= 3,650,000) -> rounds up to 1 paise
    // Let days = 1, cash = 1013 -> 1013 * 1800 = 1,823,400 (1,823,400 * 2 = 3,646,800 < 3,650,000) -> rounds down to 0 paise
    const result = estimateInterestAndLateFee({
      netCashTaxLiabilityPaise: {
        igstPaise: 1014,
        cgstPaise: 1013,
        sgstPaise: 3042, // 3042 * 1800 = 5,475,600 -> 1.50016 -> rounds to 2
        cessPaise: 3041, // 3041 * 1800 = 5,473,800 -> 1.49967 -> rounds to 1
      },
      daysLate: 1,
      isNilReturn: false,
      turnoverSlab: 'upto_1_5cr',
    });

    expect(result.interestPaise).toEqual({
      igstPaise: 1,
      cgstPaise: 0,
      sgstPaise: 2,
      cessPaise: 1,
    });
  });

  it('handles very large paise values without IEEE-754 float precision loss', () => {
    // Rs 1,000 crore = 10^12 paise; intermediate product 10^12 * 1800 * 100 = 1.8 * 10^17 (> MAX_SAFE_INTEGER)
    const bigCash = 1_000_000_000_000;
    const result = estimateInterestAndLateFee({
      netCashTaxLiabilityPaise: {
        igstPaise: bigCash,
        cgstPaise: 0,
        sgstPaise: 0,
        cessPaise: 0,
      },
      daysLate: 365,
      isNilReturn: false,
      turnoverSlab: 'above_5cr',
    });

    // Exact 18% of 10^12 = 180,000,000,000
    expect(result.interestPaise.igstPaise).toBe(180_000_000_000);
  });

  it('computes non-nil late fee at Rs 50/day (2500 CGST + 2500 SGST) and respects turnover caps', () => {
    // 10 days late, non-nil -> 50,000 paise (25,000 CGST + 25,000 SGST)
    const uncapped = estimateInterestAndLateFee({
      netCashTaxLiabilityPaise: zeroTaxHeadsPaise(),
      daysLate: 10,
      isNilReturn: false,
      turnoverSlab: 'upto_1_5cr',
    });
    expect(uncapped.lateFeePaise).toEqual({
      igstPaise: 0,
      cgstPaise: 25_000,
      sgstPaise: 25_000,
      cessPaise: 0,
    });
    expect(uncapped.totalEstimatedChargesPaise).toBe(50_000);

    // 100 days late, upto_1_5cr -> uncapped 500,000, capped at 200,000 (100k + 100k)
    const capped15 = estimateInterestAndLateFee({
      netCashTaxLiabilityPaise: zeroTaxHeadsPaise(),
      daysLate: 100,
      isNilReturn: false,
      turnoverSlab: 'upto_1_5cr',
    });
    expect(capped15.lateFeePaise).toEqual({
      igstPaise: 0,
      cgstPaise: 100_000,
      sgstPaise: 100_000,
      cessPaise: 0,
    });

    // 150 days late, upto_5cr -> uncapped 750,000, capped at 500,000 (250k + 250k)
    const capped5 = estimateInterestAndLateFee({
      netCashTaxLiabilityPaise: zeroTaxHeadsPaise(),
      daysLate: 150,
      isNilReturn: false,
      turnoverSlab: 'upto_5cr',
    });
    expect(capped5.lateFeePaise).toEqual({
      igstPaise: 0,
      cgstPaise: 250_000,
      sgstPaise: 250_000,
      cessPaise: 0,
    });

    // 300 days late, above_5cr -> uncapped 1,500,000, capped at 1,000,000 (500k + 500k)
    const cappedAbove5 = estimateInterestAndLateFee({
      netCashTaxLiabilityPaise: zeroTaxHeadsPaise(),
      daysLate: 300,
      isNilReturn: false,
      turnoverSlab: 'above_5cr',
    });
    expect(cappedAbove5.lateFeePaise).toEqual({
      igstPaise: 0,
      cgstPaise: 500_000,
      sgstPaise: 500_000,
      cessPaise: 0,
    });
  });

  it('computes nil return late fee at Rs 20/day (1000 CGST + 1000 SGST) capped at Rs 500', () => {
    const uncappedNil = estimateInterestAndLateFee({
      netCashTaxLiabilityPaise: zeroTaxHeadsPaise(),
      daysLate: 10,
      isNilReturn: true,
    });
    expect(uncappedNil.lateFeePaise).toEqual({
      igstPaise: 0,
      cgstPaise: 10_000,
      sgstPaise: 10_000,
      cessPaise: 0,
    });

    const cappedNil = estimateInterestAndLateFee({
      netCashTaxLiabilityPaise: zeroTaxHeadsPaise(),
      daysLate: 40,
      isNilReturn: true,
    });
    expect(cappedNil.lateFeePaise).toEqual({
      igstPaise: 0,
      cgstPaise: 25_000,
      sgstPaise: 25_000,
      cessPaise: 0,
    });
  });

  it('reads rates, caps, and disclaimer from passed config rather than hardcoding', () => {
    const base = getGstr3bRulesConfig();
    const customConfig: Gstr3bRulesConfig = {
      ...base,
      rules: {
        ...base.rules,
        interest: {
          ...base.rules.interest,
          annual_rate_bps: 2400,
          days_in_year: 360,
          estimate_disclaimer: 'Custom interest disclaimer',
        },
        late_fee: {
          ...base.rules.late_fee,
          non_nil_per_day_total_paise: 10_000,
          caps_paise: {
            ...base.rules.late_fee.caps_paise,
            upto_1_5cr: 30_000,
          },
          estimate_disclaimer: 'Custom late fee disclaimer',
        },
      },
    };

    const result = estimateInterestAndLateFee({
      netCashTaxLiabilityPaise: {
        igstPaise: 100_000,
        cgstPaise: 0,
        sgstPaise: 0,
        cessPaise: 0,
      },
      daysLate: 180,
      isNilReturn: false,
      turnoverSlab: 'upto_1_5cr',
      config: customConfig,
    });

    // 24% * 180/360 = 12% of 100,000 = 12,000
    expect(result.interestPaise.igstPaise).toBe(12_000);
    // 180 * 10,000 capped at 30,000 -> 15,000 + 15,000
    expect(result.lateFeePaise).toEqual({
      igstPaise: 0,
      cgstPaise: 15_000,
      sgstPaise: 15_000,
      cessPaise: 0,
    });
    expect(result.totalEstimatedChargesPaise).toBe(42_000);
    expect(result.disclaimer).toBe(
      'Custom interest disclaimer Custom late fee disclaimer'
    );
  });

  it('maps AATO bands to turnover slabs accurately', () => {
    expect(mapAatoBandToTurnoverSlab('below_40l')).toBe('upto_1_5cr');
    expect(mapAatoBandToTurnoverSlab('40l_to_1_5cr')).toBe('upto_1_5cr');
    expect(mapAatoBandToTurnoverSlab('1_5cr_to_5cr')).toBe('upto_5cr');
    expect(mapAatoBandToTurnoverSlab('above_5cr')).toBe('above_5cr');
  });

  it('rejects negative or non-integer daysLate and float paise inputs', () => {
    expect(() =>
      estimateInterestAndLateFee({
        netCashTaxLiabilityPaise: zeroTaxHeadsPaise(),
        daysLate: -1,
        isNilReturn: false,
      })
    ).toThrow(RangeError);

    expect(() =>
      estimateInterestAndLateFee({
        netCashTaxLiabilityPaise: zeroTaxHeadsPaise(),
        daysLate: 1.5,
        isNilReturn: false,
      })
    ).toThrow(RangeError);

    expect(() =>
      estimateInterestAndLateFee({
        netCashTaxLiabilityPaise: {
          igstPaise: 10.5,
          cgstPaise: 0,
          sgstPaise: 0,
          cessPaise: 0,
        },
        daysLate: 5,
        isNilReturn: false,
      })
    ).toThrow(TypeError);
  });
});
