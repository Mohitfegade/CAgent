import { describe, expect, it } from 'vitest';
import { checkEwayApplicability } from '../applicability';

describe('checkEwayApplicability', () => {
  it('exempts services by supplyKind even when value exceeds threshold', () => {
    const result = checkEwayApplicability({
      totalValueInclTaxPaise: 25_000_000,
      fromStateCode: 27,
      toStateCode: 29,
      mainHsnCode: '7308',
      supplyKind: 'services',
    });

    expect(result.applicable).toBe(false);
    expect(result.reason).toBe('SERVICES_EXEMPT');
    expect(result.flags).toEqual([]);
  });

  it('exempts services by SAC code starting with 99', () => {
    const result = checkEwayApplicability({
      totalValueInclTaxPaise: 25_000_000,
      fromStateCode: 27,
      toStateCode: 29,
      mainHsnCode: '998314',
      supplyKind: 'goods',
    });

    expect(result.applicable).toBe(false);
    expect(result.reason).toBe('SERVICES_EXEMPT');
    expect(result.flags).toEqual([]);
  });

  it('returns ALREADY_HAS_EWB when an active EWB exists', () => {
    const generated = checkEwayApplicability({
      totalValueInclTaxPaise: 10_000_000,
      fromStateCode: 27,
      toStateCode: 29,
      mainHsnCode: '7308',
      existingEwbNumber: '123456789012',
      existingEwbStatus: 'generated',
    });

    expect(generated.applicable).toBe(false);
    expect(generated.reason).toBe('ALREADY_HAS_EWB');
  });

  it('does not treat cancelled or expired EWB as active', () => {
    for (const status of ['cancelled', 'expired'] as const) {
      const result = checkEwayApplicability({
        totalValueInclTaxPaise: 5_000_001,
        fromStateCode: 27,
        toStateCode: 29,
        mainHsnCode: '7308',
        existingEwbNumber: '123456789012',
        existingEwbStatus: status,
      });

      expect(result.applicable).toBe(true);
      expect(result.reason).toBe('EXCEEDS_THRESHOLD');
    }
  });

  describe('consignment value threshold boundaries (integer paise)', () => {
    it.each([
      {
        label: 'inter-state below Rs 50,000',
        from: 27,
        to: 29,
        paise: 4_999_999,
        expectedApplicable: false,
        expectedReason: 'BELOW_THRESHOLD',
        expectedThreshold: 5_000_000,
        expectedOverride: false,
      },
      {
        label: 'inter-state exactly Rs 50,000 (not exceeding)',
        from: 27,
        to: 29,
        paise: 5_000_000,
        expectedApplicable: false,
        expectedReason: 'BELOW_THRESHOLD',
        expectedThreshold: 5_000_000,
        expectedOverride: false,
      },
      {
        label: 'inter-state Rs 50,000.01 (exceeding)',
        from: 27,
        to: 29,
        paise: 5_000_001,
        expectedApplicable: true,
        expectedReason: 'EXCEEDS_THRESHOLD',
        expectedThreshold: 5_000_000,
        expectedOverride: false,
      },
      {
        label: 'intra-state Maharashtra (27) Rs 50,000.01 uses Rs 1,00,000 override',
        from: 27,
        to: 27,
        paise: 5_000_001,
        expectedApplicable: false,
        expectedReason: 'BELOW_THRESHOLD',
        expectedThreshold: 10_000_000,
        expectedOverride: true,
      },
      {
        label: 'intra-state Maharashtra (27) exactly Rs 1,00,000',
        from: 27,
        to: 27,
        paise: 10_000_000,
        expectedApplicable: false,
        expectedReason: 'BELOW_THRESHOLD',
        expectedThreshold: 10_000_000,
        expectedOverride: true,
      },
      {
        label: 'intra-state Maharashtra (27) Rs 1,00,000.01',
        from: 27,
        to: 27,
        paise: 10_000_001,
        expectedApplicable: true,
        expectedReason: 'EXCEEDS_THRESHOLD',
        expectedThreshold: 10_000_000,
        expectedOverride: true,
      },
      {
        label: 'intra-state Karnataka (29) uses default Rs 50,000',
        from: 29,
        to: 29,
        paise: 5_000_001,
        expectedApplicable: true,
        expectedReason: 'EXCEEDS_THRESHOLD',
        expectedThreshold: 5_000_000,
        expectedOverride: false,
      },
      {
        label: 'inter-state between two override states (27 -> 07) uses default Rs 50,000',
        from: 27,
        to: 7,
        paise: 5_000_001,
        expectedApplicable: true,
        expectedReason: 'EXCEEDS_THRESHOLD',
        expectedThreshold: 5_000_000,
        expectedOverride: false,
      },
    ])('$label', (tc) => {
      const result = checkEwayApplicability({
        totalValueInclTaxPaise: tc.paise,
        fromStateCode: tc.from,
        toStateCode: tc.to,
        mainHsnCode: '7308',
      });

      expect(result.applicable).toBe(tc.expectedApplicable);
      expect(result.reason).toBe(tc.expectedReason);
      expect(result.thresholdPaise).toBe(tc.expectedThreshold);
      expect(result.isStateOverride).toBe(tc.expectedOverride);
      expect(result.citation).toContain('Rule 138(1)');
    });
  });

  describe('blocking validation flags', () => {
    it.each([undefined, null, '', '123', '73A8'])(
      'flags MISSING_HSN for invalid HSN %p',
      (hsn) => {
        const result = checkEwayApplicability({
          totalValueInclTaxPaise: 6_000_000,
          fromStateCode: 27,
          toStateCode: 29,
          mainHsnCode: hsn,
        });

        expect(result.applicable).toBe(true);
        expect(result.flags).toHaveLength(1);
        expect(result.flags[0]).toMatchObject({
          code: 'MISSING_HSN',
          severity: 'blocking',
          field: 'mainHsnCode',
        });
      }
    );

    it('allows document age of exactly 180 days without DOC_TOO_OLD flag', () => {
      // 2026-11-29 minus 180 days = 2026-06-02
      const result = checkEwayApplicability({
        totalValueInclTaxPaise: 6_000_000,
        fromStateCode: 27,
        toStateCode: 29,
        mainHsnCode: '7308',
        docDate: '2026-06-02',
        referenceDate: '2026-11-29',
      });

      expect(result.applicable).toBe(true);
      expect(result.flags).toEqual([]);
    });

    it('flags DOC_TOO_OLD when document age is 181 days', () => {
      // 2026-11-29 minus 181 days = 2026-06-01
      const result = checkEwayApplicability({
        totalValueInclTaxPaise: 6_000_000,
        fromStateCode: 27,
        toStateCode: 29,
        mainHsnCode: '7308',
        docDate: '2026-06-01',
        referenceDate: '2026-11-29',
      });

      expect(result.applicable).toBe(true);
      expect(result.flags).toHaveLength(1);
      expect(result.flags[0]).toMatchObject({
        code: 'DOC_TOO_OLD',
        severity: 'blocking',
        field: 'docDate',
      });
    });

    it('resolves Date referenceDate in IST across UTC midnight boundary', () => {
      // 2026-11-29T18:35:00Z is 2026-11-30 00:05 IST
      // 2026-11-30 minus 181 days = 2026-06-02
      const result = checkEwayApplicability({
        totalValueInclTaxPaise: 6_000_000,
        fromStateCode: 27,
        toStateCode: 29,
        mainHsnCode: '7308',
        docDate: '2026-06-02',
        referenceDate: new Date('2026-11-29T18:35:00Z'),
      });

      expect(result.applicable).toBe(true);
      expect(result.flags.some((f) => f.code === 'DOC_TOO_OLD')).toBe(true);
    });

    it('returns both MISSING_HSN and DOC_TOO_OLD when both fail', () => {
      const result = checkEwayApplicability({
        totalValueInclTaxPaise: 6_000_000,
        fromStateCode: 27,
        toStateCode: 29,
        mainHsnCode: '12',
        docDate: '2026-01-01',
        referenceDate: '2026-11-29',
      });

      expect(result.applicable).toBe(true);
      expect(result.flags.map((f) => f.code)).toEqual([
        'MISSING_HSN',
        'DOC_TOO_OLD',
      ]);
    });
  });
});
