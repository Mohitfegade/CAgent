import { describe, it, expect } from 'vitest';
import {
  buildGstr3bWorkingsCsv,
  buildGstr3bWorkingsHtml,
  buildPmt06AmountsSheet,
  GSTR3B_STATUTORY_FOOTER,
  GSTR3B_WORKINGS_NOTICE,
} from '../exports';
import { DEMO_GSTR3B_SCENARIOS } from '../demo-seed';
import type { Gstr3bComputedSummary } from '../types';

const INTERSTATE_SCENARIO = DEMO_GSTR3B_SCENARIOS.find(
  (s) => s.key === 'interstate_32_igst_cross_util'
)!;
const MISMATCH_SCENARIO = DEMO_GSTR3B_SCENARIOS.find(
  (s) => s.key === 'outward_mismatch'
)!;
const NIL_LATE_SCENARIO = DEMO_GSTR3B_SCENARIOS.find(
  (s) => s.key === 'nil_late_filing'
)!;

describe('GSTR-3B Pre-Filing Exports (Lane J)', () => {
  describe('buildGstr3bWorkingsCsv', () => {
    it('includes mandatory pre-filing notice, statutory footer, and zero fileable JSON', () => {
      const csv = buildGstr3bWorkingsCsv(
        INTERSTATE_SCENARIO.run.computed,
        INTERSTATE_SCENARIO.diffs,
        INTERSTATE_SCENARIO.clientName,
        INTERSTATE_SCENARIO.clientGstin
      );

      expect(csv).toContain(GSTR3B_WORKINGS_NOTICE);
      expect(csv).toContain(GSTR3B_STATUTORY_FOOTER);
      expect(csv).toContain('TABLE 3.1');
      expect(csv).toContain('TABLE 3.2');
      expect(csv).toContain('TABLE 4');
      expect(csv).toContain('ITC SET-OFF PLAN');
      expect(csv).toContain('PMT-06 CHALLAN AMOUNTS SUMMARY');
      expect(csv).toContain('Karnataka');
      expect(csv).toContain('2200000.00');
      expect(csv).toContain('36000.00');

      // Must NEVER be a fileable GSTR-3B JSON
      expect(() => JSON.parse(csv)).toThrow();
      expect(csv).not.toContain('"sup_details"');
      expect(csv).not.toContain('"itc_elg"');
    });

    it('includes diffs and blocking flags when present', () => {
      const csv = buildGstr3bWorkingsCsv(
        MISMATCH_SCENARIO.run.computed,
        MISMATCH_SCENARIO.diffs,
        MISMATCH_SCENARIO.clientName,
        MISMATCH_SCENARIO.clientGstin
      );

      expect(csv).toContain('3.1(a).taxable');
      expect(csv).toContain('missing_in_gstr1');
      expect(csv).toContain('100000.00');
      expect(csv).toContain('OUTWARD_MISMATCH_GSTR1A_REQUIRED');
    });

    it('neutralizes CSV formula injection in clientName and diff notes', () => {
      const csv = buildGstr3bWorkingsCsv(
        MISMATCH_SCENARIO.run.computed,
        MISMATCH_SCENARIO.diffs.map((d) => ({
          ...d,
          resolutionNote: '=CMD("calc")',
        })),
        '=HYPERLINK("http://evil")',
        MISMATCH_SCENARIO.clientGstin
      );

      expect(csv).toContain("'=HYPERLINK");
      expect(csv).toContain("'=CMD");
    });

    it('rejects non-integer paise inputs', () => {
      const badComputed: Gstr3bComputedSummary = {
        ...INTERSTATE_SCENARIO.run.computed,
        setoffPlan: {
          ...INTERSTATE_SCENARIO.run.computed.setoffPlan,
          cashTaxPayablePaise: {
            ...INTERSTATE_SCENARIO.run.computed.setoffPlan.cashTaxPayablePaise,
            cgstPaise: 100.5,
          },
        },
      };

      expect(() =>
        buildGstr3bWorkingsCsv(
          badComputed,
          [],
          INTERSTATE_SCENARIO.clientName,
          INTERSTATE_SCENARIO.clientGstin
        )
      ).toThrow(/integer paise/i);
    });
  });

  describe('buildGstr3bWorkingsHtml', () => {
    it('generates printable light-theme HTML clearly marked Pre-Filing Workings Only', () => {
      const html = buildGstr3bWorkingsHtml(
        MISMATCH_SCENARIO.run.computed,
        MISMATCH_SCENARIO.diffs,
        MISMATCH_SCENARIO.clientName,
        MISMATCH_SCENARIO.clientGstin
      );

      expect(html).toContain('<!DOCTYPE html>');
      expect(html).toContain('color-scheme: light');
      expect(html).toContain(GSTR3B_WORKINGS_NOTICE);
      expect(html).toContain(GSTR3B_STATUTORY_FOOTER);
      expect(html).toContain('PMT-06 Challan Payment Summary');
      expect(html).toContain('OUTWARD_MISMATCH_GSTR1A_REQUIRED');
      expect(html).toContain('3.1(a).taxable');
      expect(html).toContain('@media print');
    });

    it('escapes HTML/XSS in untrusted clientName and diff details', () => {
      const html = buildGstr3bWorkingsHtml(
        MISMATCH_SCENARIO.run.computed,
        MISMATCH_SCENARIO.diffs.map((d) => ({
          ...d,
          explanationDetail: '<img src=x onerror=alert(1)>',
        })),
        '<script>alert("xss")</script>',
        MISMATCH_SCENARIO.clientGstin
      );

      expect(html).not.toContain('<script>alert');
      expect(html).not.toContain('<img src=x');
      expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
      expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    });
  });

  describe('buildPmt06AmountsSheet', () => {
    it('returns structured PMT-06 breakdown in integer paise, INR strings, and CSV', () => {
      const sheet = buildPmt06AmountsSheet(
        NIL_LATE_SCENARIO.run.computed,
        NIL_LATE_SCENARIO.clientName,
        NIL_LATE_SCENARIO.clientGstin
      );

      expect(sheet.notice).toBe(GSTR3B_WORKINGS_NOTICE);
      expect(sheet.rows).toHaveLength(4);
      expect(sheet.rows.map((r) => r.head)).toEqual(['IGST', 'CGST', 'SGST', 'Cess']);

      const cgst = sheet.rows.find((r) => r.head === 'CGST')!;
      const sgst = sheet.rows.find((r) => r.head === 'SGST')!;
      // 10 days late Nil return: Rs 10/day CGST + Rs 10/day SGST = 10000 paise each
      expect(cgst.estimatedLateFeePaise).toBe(10_000);
      expect(sgst.estimatedLateFeePaise).toBe(10_000);
      expect(cgst.totalCashFormatted).toBe('₹100.00');
      expect(sheet.totals.estimatedLateFeePaise).toBe(20_000);
      expect(sheet.totalCashPaise).toBe(20_000);
      expect(sheet.totalCashFormatted).toBe('₹200.00');
      expect(sheet.csv).toContain('CGST,0.00,0.00,100.00,100.00');
      expect(sheet.payloadHash).toMatch(/^[a-f0-9]{64}$/);
    });
  });
});
