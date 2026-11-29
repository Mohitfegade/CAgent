import { describe, it, expect } from 'vitest';
import { buildInwardTables } from '../inward';
import {
  Gstr3bItcAtRiskSummarySchema,
  Gstr3bTable4Schema,
} from '../types';

describe('buildInwardTables (Lane B)', () => {
  it('enforces strict IMS rule: only accepted and explicitly deemed-accepted items enter 4A', () => {
    const result = buildInwardTables([
      // Accepted all_other -> 4A(5)
      {
        id: 'b1',
        imsAction: 'accepted',
        itcCategory: 'all_other',
        cgstPaise: 90000,
        sgstPaise: 90000,
      },
      // Deemed-accepted no_action -> 4A(5)
      {
        id: 'b2',
        imsAction: 'no_action',
        isDeemedAccepted: true,
        itcCategory: 'all_other',
        igstPaise: 180000,
      },
      // Unacted no_action WITHOUT isDeemedAccepted -> strictly excluded from 4A/4C
      {
        id: 'b3',
        imsAction: 'no_action',
        isDeemedAccepted: false,
        itcCategory: 'all_other',
        igstPaise: 50000,
      },
      // Pending -> excluded from 4A/4C, tracked in itcAtRisk
      {
        id: 'b4',
        imsAction: 'pending',
        itcCategory: 'all_other',
        cgstPaise: 45000,
        sgstPaise: 45000,
      },
      // Rejected -> excluded from 4A/4C, tracked in itcAtRisk
      {
        id: 'b5',
        imsAction: 'rejected',
        itcCategory: 'all_other',
        igstPaise: 72000,
      },
    ]);

    expect(() => Gstr3bTable4Schema.parse(result.table4)).not.toThrow();
    expect(() => Gstr3bItcAtRiskSummarySchema.parse(result.itcAtRisk)).not.toThrow();

    expect(result.table4.itc4A5AllOther).toEqual({
      igstPaise: 180000,
      cgstPaise: 90000,
      sgstPaise: 90000,
      cessPaise: 0,
    });
    expect(result.table4.itc4CNet).toEqual({
      igstPaise: 180000,
      cgstPaise: 90000,
      sgstPaise: 90000,
      cessPaise: 0,
    });

    expect(result.itcAtRisk.acceptedCount).toBe(2);
    expect(result.itcAtRisk.pendingCount).toBe(1);
    expect(result.itcAtRisk.rejectedCount).toBe(1);
    expect(result.itcAtRisk.pendingItcPaise).toEqual({
      igstPaise: 0,
      cgstPaise: 45000,
      sgstPaise: 45000,
      cessPaise: 0,
    });
    expect(result.itcAtRisk.rejectedItcPaise).toEqual({
      igstPaise: 72000,
      cgstPaise: 0,
      sgstPaise: 0,
      cessPaise: 0,
    });

    expect(result.itcAtRisk.ruleCitations).toEqual(
      expect.arrayContaining(['Sec 16(2)', 'Rule 36(4)', 'CGST Rule 60(7)'])
    );
  });

  it('routes all 4A, 4B, 4D categories and computes 4C = 4A - 4B in exact BigInt paise', () => {
    const result = buildInwardTables([
      {
        imsAction: 'accepted',
        itcCategory: 'import_goods',
        igstPaise: 500000,
        cessPaise: 25000,
      },
      {
        imsAction: 'accepted',
        itcCategory: 'import_services',
        igstPaise: 300000,
      },
      {
        imsAction: 'accepted',
        itcCategory: 'rcm',
        cgstPaise: 90000,
        sgstPaise: 90000,
      },
      {
        imsAction: 'accepted',
        itcCategory: 'isd',
        igstPaise: 100000,
        cgstPaise: 50000,
        sgstPaise: 50000,
      },
      {
        imsAction: 'accepted',
        itcCategory: 'all_other',
        cgstPaise: 200000,
        sgstPaise: 200000,
      },
      // Credit note in 4A(5) reduces available ITC
      {
        imsAction: 'accepted',
        itcCategory: 'all_other',
        isCreditNote: true,
        cgstPaise: 20000,
        sgstPaise: 20000,
      },
      // Reversals 4B(1) & 4B(2)
      {
        itcCategory: 'rule_38_42_43',
        igstPaise: 40000,
        cgstPaise: 15000,
        sgstPaise: 15000,
      },
      {
        itcCategory: 'other_reversal',
        igstPaise: 10000,
        cessPaise: 5000,
      },
      // Ineligible 4D(1) & 4D(2)
      {
        imsAction: 'accepted',
        itcCategory: 'sec_17_5',
        cgstPaise: 30000,
        sgstPaise: 30000,
      },
      {
        imsAction: 'accepted',
        itcCategory: 'other_ineligible',
        igstPaise: 60000,
      },
    ]);

    expect(result.table4.itc4A1ImportGoods).toEqual({
      igstPaise: 500000,
      cgstPaise: 0,
      sgstPaise: 0,
      cessPaise: 25000,
    });
    expect(result.table4.itc4A2ImportServices.igstPaise).toBe(300000);
    expect(result.table4.itc4A3InwardRcm).toEqual({
      igstPaise: 0,
      cgstPaise: 90000,
      sgstPaise: 90000,
      cessPaise: 0,
    });
    expect(result.table4.itc4A4Isd).toEqual({
      igstPaise: 100000,
      cgstPaise: 50000,
      sgstPaise: 50000,
      cessPaise: 0,
    });
    expect(result.table4.itc4A5AllOther).toEqual({
      igstPaise: 0,
      cgstPaise: 180000,
      sgstPaise: 180000,
      cessPaise: 0,
    });

    // 4B
    expect(result.table4.itc4B1Rule38_42_43).toEqual({
      igstPaise: 40000,
      cgstPaise: 15000,
      sgstPaise: 15000,
      cessPaise: 0,
    });
    expect(result.table4.itc4B2Others).toEqual({
      igstPaise: 10000,
      cgstPaise: 0,
      sgstPaise: 0,
      cessPaise: 5000,
    });

    // 4C = 4A total - 4B total
    // 4A IGST = 500000 + 300000 + 100000 = 900000; 4B IGST = 50000 => 850000
    // 4A CGST = 90000 + 50000 + 180000 = 320000; 4B CGST = 15000 => 305000
    // 4A SGST = 90000 + 50000 + 180000 = 320000; 4B SGST = 15000 => 305000
    // 4A Cess = 25000; 4B Cess = 5000 => 20000
    expect(result.table4.itc4CNet).toEqual({
      igstPaise: 850000,
      cgstPaise: 305000,
      sgstPaise: 305000,
      cessPaise: 20000,
    });

    // 4D & ineligible summary
    expect(result.table4.itc4D1Sec17_5).toEqual({
      igstPaise: 0,
      cgstPaise: 30000,
      sgstPaise: 30000,
      cessPaise: 0,
    });
    expect(result.table4.itc4D2Others).toEqual({
      igstPaise: 60000,
      cgstPaise: 0,
      sgstPaise: 0,
      cessPaise: 0,
    });
    expect(result.itcAtRisk.ineligibleItcPaise).toEqual({
      igstPaise: 60000,
      cgstPaise: 30000,
      sgstPaise: 30000,
      cessPaise: 0,
    });

    // Citations include statutory rules from registry
    expect(result.itcAtRisk.ruleCitations).toEqual(
      expect.arrayContaining([
        'Sec 16(2)',
        'Sec 16(4)',
        'Rule 36(4)',
        'Rule 37A',
        'Sec 17(5)',
        'Rule 38/42/43',
      ])
    );
  });

  it('allows negative 4C when reversals exceed 4A available ITC', () => {
    const result = buildInwardTables([
      {
        imsAction: 'accepted',
        itcCategory: 'all_other',
        igstPaise: 10000,
      },
      {
        itcCategory: 'other_reversal',
        igstPaise: 25000,
      },
    ]);

    expect(result.table4.itc4CNet.igstPaise).toBe(-15000);
    expect(() => Gstr3bTable4Schema.parse(result.table4)).not.toThrow();
  });
});
