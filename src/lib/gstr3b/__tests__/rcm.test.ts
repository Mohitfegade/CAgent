import { describe, it, expect } from 'vitest';
import { buildRcmTable31d, checkRcmConsistency } from '../rcm';
import {
  Gstr3bBlockerFlagSchema,
  TaxLiabilityRowPaiseSchema,
} from '../types';
import { z } from 'zod';

describe('RCM Handler (Lane C: Table 3.1(d))', () => {
  it('buildRcmTable31d sums only isRcm: true bills and subtracts credit notes in integer paise', () => {
    const table31d = buildRcmTable31d([
      {
        id: 'rcm-1',
        isRcm: true,
        taxableValuePaise: 1000000,
        cgstPaise: 90000,
        sgstPaise: 90000,
        igstPaise: 0,
        cessPaise: 0,
      },
      {
        id: 'rcm-2',
        isRcm: true,
        taxableValuePaise: 500000,
        igstPaise: 90000,
        cessPaise: 5000,
      },
      {
        id: 'rcm-cn',
        isRcm: true,
        isCreditNote: true,
        taxableValuePaise: 100000,
        cgstPaise: 9000,
        sgstPaise: 9000,
      },
      // Non-RCM bill must be ignored
      {
        id: 'regular-1',
        isRcm: false,
        taxableValuePaise: 2000000,
        igstPaise: 360000,
      },
    ]);

    expect(() => TaxLiabilityRowPaiseSchema.parse(table31d)).not.toThrow();
    expect(table31d).toEqual({
      taxableValuePaise: 1400000,
      igstPaise: 90000,
      cgstPaise: 81000,
      sgstPaise: 81000,
      cessPaise: 5000,
    });
  });

  it('checkRcmConsistency returns no flags when 3.1(d) equals 4A(3) across all tax heads', () => {
    const flags = checkRcmConsistency(
      { igstPaise: 90000, cgstPaise: 45000, sgstPaise: 45000, cessPaise: 5000 },
      { igstPaise: 90000, cgstPaise: 45000, sgstPaise: 45000, cessPaise: 5000 }
    );

    expect(flags).toEqual([]);
  });

  it('flags blocking RCM_ITC_WITHOUT_LIABILITY when 4A(3) > 3.1(d) on any tax head', () => {
    const flags = checkRcmConsistency(
      { igstPaise: 50000, cgstPaise: 45000, sgstPaise: 45000, cessPaise: 0 },
      { igstPaise: 90000, cgstPaise: 45000, sgstPaise: 45000, cessPaise: 1000 }
    );

    expect(() => z.array(Gstr3bBlockerFlagSchema).parse(flags)).not.toThrow();
    expect(flags).toHaveLength(1);
    expect(flags[0].code).toBe('RCM_ITC_WITHOUT_LIABILITY');
    expect(flags[0].severity).toBe('blocking');
    expect(flags[0].message).toContain('IGST');
    expect(flags[0].message).toContain('Cess');
  });

  it('flags warning RCM_LIABILITY_WITHOUT_ITC when 3.1(d) > 4A(3)', () => {
    const flags = checkRcmConsistency(
      { igstPaise: 0, cgstPaise: 90000, sgstPaise: 90000, cessPaise: 0 },
      { igstPaise: 0, cgstPaise: 45000, sgstPaise: 45000, cessPaise: 0 }
    );

    expect(() => z.array(Gstr3bBlockerFlagSchema).parse(flags)).not.toThrow();
    expect(flags).toHaveLength(1);
    expect(flags[0].code).toBe('RCM_LIABILITY_WITHOUT_ITC');
    expect(flags[0].severity).toBe('warning');
    expect(flags[0].message).toContain('CGST');
    expect(flags[0].message).toContain('SGST');
  });

  it('flags both blocking and warning on mixed head mismatches and supports en/hi/mr locales', () => {
    const table31d = { igstPaise: 50000, cgstPaise: 90000, sgstPaise: 90000, cessPaise: 0 };
    const table4A3 = { igstPaise: 90000, cgstPaise: 50000, sgstPaise: 90000, cessPaise: 0 };

    const enFlags = checkRcmConsistency(table31d, table4A3, 'en');
    const hiFlags = checkRcmConsistency(table31d, table4A3, 'hi');
    const mrFlags = checkRcmConsistency(table31d, table4A3, 'mr');

    expect(enFlags.map((f) => f.code)).toEqual([
      'RCM_ITC_WITHOUT_LIABILITY',
      'RCM_LIABILITY_WITHOUT_ITC',
    ]);
    expect(hiFlags[0].message).toContain('तालिका 4(A)(3)');
    expect(mrFlags[0].message).toContain('तक्ता 4(A)(3)');
  });
});
