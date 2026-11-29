import { describe, it, expect } from 'vitest';
import {
  toPaise,
  toRupees,
  formatRupees,
  calculateItemItcAtRisk,
  calculateItcAtRiskReport,
} from '@/lib/recon/itc-risk';
import type { MatchResult } from '@/lib/recon/matcher';

describe('ITC at Risk Engine & Integer Money Helpers', () => {
  describe('Integer Paise Conversions', () => {
    it('converts rupees float to integer paise accurately', () => {
      expect(toPaise(100.5)).toBe(10050);
      expect(toPaise(0.1 + 0.2)).toBe(30); // Eliminates floating point 0.30000000000000004
      expect(toPaise(1250000.75)).toBe(125000075);
      expect(toPaise(0)).toBe(0);
    });

    it('converts integer paise back to two-decimal rupees', () => {
      expect(toRupees(10050)).toBe(100.5);
      expect(toRupees(30)).toBe(0.3);
      expect(toRupees(125000075)).toBe(1250000.75);
    });

    it('formats rupees with Indian currency notation (Lakhs & Crores)', () => {
      const formatted = formatRupees(1234567.89);
      // Expected Indian grouping: ₹12,34,567.89
      expect(formatted).toContain('12,34,567.89');
    });
  });

  describe('Item-level ITC at Risk calculation', () => {
    it('calculates full tax as risk for approved invoice missing in 2B', () => {
      const match: MatchResult = {
        invoice_id: 'inv-101',
        gstr2b_record_id: null,
        status: 'missing_in_2b',
        match_pass: null,
        diff_taxable: 10000,
        diff_tax: 1800,
        diffs: {
          taxable_diff: 10000,
          cgst_diff: 900,
          sgst_diff: 900,
          igst_diff: 0,
          cess_diff: 0,
          total_tax_diff: 1800,
          total_diff: 11800,
        },
        invoice: {
          id: 'inv-101',
          invoice_no: 'INV-101',
          supplier_id: 'sup-1',
          supplier_gstin: '27AAPFU9391F1ZF',
          invoice_date: '2026-04-10',
          taxable_value: 10000,
          cgst: 900,
          sgst: 900,
          igst: 0,
          cess: 0,
          total: 11800,
        },
      };

      const risk = calculateItemItcAtRisk(match);
      expect(risk.riskRupees).toBe(1800);
      expect(risk.riskPaise).toBe(180000);
      expect(risk.invoiceId).toBe('inv-101');
    });

    it('calculates tax difference as risk when books tax > 2B tax', () => {
      const match: MatchResult = {
        invoice_id: 'inv-102',
        gstr2b_record_id: 'rec-102',
        status: 'mismatch',
        match_pass: 2,
        diff_taxable: 1000,
        diff_tax: 180, // Books tax was 180 higher than 2B
        diffs: {
          taxable_diff: 1000,
          cgst_diff: 90,
          sgst_diff: 90,
          igst_diff: 0,
          cess_diff: 0,
          total_tax_diff: 180,
          total_diff: 1180,
        },
        invoice: {
          id: 'inv-102',
          invoice_no: 'INV-102',
          supplier_id: 'sup-1',
          supplier_gstin: '27AAPFU9391F1ZF',
          invoice_date: '2026-04-10',
          taxable_value: 5000,
          cgst: 450,
          sgst: 450,
          igst: 0,
          cess: 0,
          total: 5900,
        },
      };

      const risk = calculateItemItcAtRisk(match);
      expect(risk.riskRupees).toBe(180);
      expect(risk.riskPaise).toBe(18000);
      expect(risk.invoiceId).toBe('inv-102');
    });

    it('calculates zero risk when 2B tax is greater than or equal to books tax', () => {
      const match: MatchResult = {
        invoice_id: 'inv-103',
        gstr2b_record_id: 'rec-103',
        status: 'mismatch',
        match_pass: 2,
        diff_taxable: -500,
        diff_tax: -90, // 2B tax was higher than books
        diffs: {
          taxable_diff: -500,
          cgst_diff: -45,
          sgst_diff: -45,
          igst_diff: 0,
          cess_diff: 0,
          total_tax_diff: -90,
          total_diff: -590,
        },
        invoice: {
          id: 'inv-103',
          invoice_no: 'INV-103',
          supplier_id: 'sup-1',
          supplier_gstin: '27AAPFU9391F1ZF',
          invoice_date: '2026-04-10',
          taxable_value: 2000,
          cgst: 180,
          sgst: 180,
          igst: 0,
          cess: 0,
          total: 2360,
        },
      };

      const risk = calculateItemItcAtRisk(match);
      expect(risk.riskRupees).toBe(0);
      expect(risk.riskPaise).toBe(0);
    });

    it('calculates zero risk for matched or missing in books records', () => {
      const matched: MatchResult = {
        invoice_id: 'inv-104',
        gstr2b_record_id: 'rec-104',
        status: 'matched',
        match_pass: 1,
        diff_taxable: 0,
        diff_tax: 0,
        diffs: {
          taxable_diff: 0,
          cgst_diff: 0,
          sgst_diff: 0,
          igst_diff: 0,
          cess_diff: 0,
          total_tax_diff: 0,
          total_diff: 0,
        },
      };

      const missingBooks: MatchResult = {
        invoice_id: null,
        gstr2b_record_id: 'rec-105',
        status: 'missing_in_books',
        match_pass: null,
        diff_taxable: -2000,
        diff_tax: -360,
        diffs: {
          taxable_diff: -2000,
          cgst_diff: -180,
          sgst_diff: -180,
          igst_diff: 0,
          cess_diff: 0,
          total_tax_diff: -360,
          total_diff: -2360,
        },
      };

      expect(calculateItemItcAtRisk(matched).riskRupees).toBe(0);
      expect(calculateItemItcAtRisk(missingBooks).riskRupees).toBe(0);
    });
  });

  describe('calculateItcAtRiskReport aggregation', () => {
    it('aggregates total ITC at risk and links every rupee to underlying invoice IDs', () => {
      const matches: MatchResult[] = [
        // 1. Missing in 2B (Rs 1,800 risk)
        {
          invoice_id: 'inv-a',
          gstr2b_record_id: null,
          status: 'missing_in_2b',
          match_pass: null,
          diff_taxable: 10000,
          diff_tax: 1800,
          diffs: {
            taxable_diff: 10000,
            cgst_diff: 900,
            sgst_diff: 900,
            igst_diff: 0,
            cess_diff: 0,
            total_tax_diff: 1800,
            total_diff: 11800,
          },
          invoice: {
            id: 'inv-a',
            invoice_no: 'INV-A',
            supplier_id: 'sup-1',
            supplier_gstin: '27AAPFU9391F1ZF',
            supplier_name: 'National Paper Mills Ltd',
            invoice_date: '2026-04-10',
            taxable_value: 10000,
            cgst: 900,
            sgst: 900,
            igst: 0,
            cess: 0,
            total: 11800,
          },
        },
        // 2. Mismatch where books > 2B (Rs 90 risk)
        {
          invoice_id: 'inv-b',
          gstr2b_record_id: 'rec-b',
          status: 'mismatch',
          match_pass: 2,
          diff_taxable: 500,
          diff_tax: 90,
          diffs: {
            taxable_diff: 500,
            cgst_diff: 45,
            sgst_diff: 45,
            igst_diff: 0,
            cess_diff: 0,
            total_tax_diff: 90,
            total_diff: 590,
          },
          invoice: {
            id: 'inv-b',
            invoice_no: 'INV-B',
            supplier_id: 'sup-1',
            supplier_gstin: '27AAPFU9391F1ZF',
            supplier_name: 'National Paper Mills Ltd',
            invoice_date: '2026-04-12',
            taxable_value: 5000,
            cgst: 450,
            sgst: 450,
            igst: 0,
            cess: 0,
            total: 5900,
          },
        },
        // 3. Matched invoice (Rs 0 risk)
        {
          invoice_id: 'inv-c',
          gstr2b_record_id: 'rec-c',
          status: 'matched',
          match_pass: 1,
          diff_taxable: 0,
          diff_tax: 0,
          diffs: {
            taxable_diff: 0,
            cgst_diff: 0,
            sgst_diff: 0,
            igst_diff: 0,
            cess_diff: 0,
            total_tax_diff: 0,
            total_diff: 0,
          },
        },
      ];

      const report = calculateItcAtRiskReport(matches);

      expect(report.total_itc_at_risk).toBe(1890); // 1800 + 90
      expect(report.missing_in_2b_risk).toBe(1800);
      expect(report.mismatch_risk).toBe(90);
      expect(report.total_invoices_at_risk).toBe(2);
      expect(report.invoice_ids).toEqual(['inv-a', 'inv-b']);

      // Supplier breakdown
      expect(report.by_supplier['27AAPFU9391F1ZF']).toBeDefined();
      expect(report.by_supplier['27AAPFU9391F1ZF'].total_itc_at_risk).toBe(1890);
      expect(report.by_supplier['27AAPFU9391F1ZF'].total_invoices_at_risk).toBe(2);
      expect(report.by_supplier['27AAPFU9391F1ZF'].invoice_ids).toEqual(['inv-a', 'inv-b']);
    });
  });
});
