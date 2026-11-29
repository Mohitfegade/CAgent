import { describe, it, expect, vi } from 'vitest';
import {
  classifyMatchResult,
  classifyReconciliationResults,
  calculatePendingDeadline,
} from '@/lib/recon/classifier';
import type { MatchResult } from '@/lib/recon/matcher';

// Mock getRule from rules engine
vi.mock('@/lib/rules/engine', () => ({
  getRule: vi.fn(async (key: string) => {
    if (key === 'pending_cap_periods') {
      return {
        key: 'pending_cap_periods',
        rule_id: 'rule-ims-cap-01',
        citation: 'GSTN IMS Advisory & FAQ No. 18 (Oct 2024)',
        source_ref: 'RULE-11: GSTN IMS Advisory & FAQs for Monthly filers',
        value: 1,
      };
    }
    if (key === 'pending_cap_periods_qrmp') {
      return {
        key: 'pending_cap_periods_qrmp',
        rule_id: 'rule-ims-cap-qrmp-01',
        citation: 'GSTN IMS Advisory & FAQ No. 19 (Oct 2024)',
        source_ref: 'RULE-11: GSTN IMS Advisory & FAQs for QRMP filers',
        value: 1,
      };
    }
    if (key === 'ims_deemed_acceptance_day') {
      return {
        key: 'ims_deemed_acceptance_day',
        rule_id: 'rule-ims-day-01',
        citation: 'CGST Rule 60(7) / GSTN IMS Advisory (Oct/Nov 2024)',
        source_ref: 'RULE-10: GSTN IMS Advisory & CGST Rule 60(7)',
        value: 14,
      };
    }
    if (key === 'amount_tolerance') {
      return {
        key: 'amount_tolerance',
        rule_id: 'rule-tol-01',
        citation: 'Section 170 CGST Act (Rounding off of tax) & Circular 64/38/2018-GST',
        source_ref: 'RULE-14: CBIC Circular No. 64/38/2018-GST & Section 170 CGST Act',
        value: 1.0,
      };
    }
    if (key === 'rule_37_days') {
      return {
        key: 'rule_37_days',
        rule_id: 'rule-stat-37',
        citation: 'Second Proviso to Section 16(2) CGST Act & Rule 37 CGST Rules',
        source_ref: 'RULE-06: Second proviso to Section 16(2) & Rule 37 CGST Rules',
        value: 180,
      };
    }
    throw new Error(`Unexpected rule key in test mock: ${key}`);
  }),
}));

describe('Statutory IMS Suggestion Classifier', () => {
  describe('calculatePendingDeadline', () => {
    it('calculates 1 tax period deadline for regular monthly taxpayer', async () => {
      // Period: April 2026 (042026) -> 1 period -> May 2026 -> 2026-05-31
      const deadline = await calculatePendingDeadline('042026', false);
      expect(deadline).toBe('2026-05-31');
    });

    it('calculates 1 quarter deadline for QRMP taxpayer', async () => {
      // Period: April 2026 (042026) -> +3 months -> July 2026 -> 2026-07-31
      const deadline = await calculatePendingDeadline('042026', true);
      expect(deadline).toBe('2026-07-31');
    });

    it('handles year rollover correctly', async () => {
      // Period: December 2026 (122026) -> 1 period -> January 2027 -> 2027-01-31
      const deadline = await calculatePendingDeadline('122026', false);
      expect(deadline).toBe('2027-01-31');
    });
  });

  describe('IMS Suggestions & Statutory Citations', () => {
    it('suggests "accept" for exact matched invoices with Section 16(2)(aa) citation', async () => {
      const match: MatchResult = {
        invoice_id: 'inv-1',
        gstr2b_record_id: 'rec-1',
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

      const result = await classifyMatchResult(match);
      expect(result.suggestion).toBe('accept');
      expect(result.reason).toContain('Section 16(2)');
      expect(result.citation).toContain('Circular 64/38/2018-GST');
      expect(result.deadline).toBeNull();
    });

    it('suggests "accept" for period shifted invoices with Rule 60(7) citation', async () => {
      const match: MatchResult = {
        invoice_id: 'inv-1',
        gstr2b_record_id: 'rec-1',
        status: 'period_shift',
        match_pass: 3,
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

      const result = await classifyMatchResult(match);
      expect(result.suggestion).toBe('accept');
      expect(result.citation).toContain('CGST Rule 60(7)');
    });

    it('suggests "pending" for missing in books with Section 16(2)(b) goods received citation', async () => {
      const match: MatchResult = {
        invoice_id: null,
        gstr2b_record_id: 'rec-1',
        status: 'missing_in_books',
        match_pass: null,
        diff_taxable: -5000,
        diff_tax: -900,
        diffs: {
          taxable_diff: -5000,
          cgst_diff: -450,
          sgst_diff: -450,
          igst_diff: 0,
          cess_diff: 0,
          total_tax_diff: -900,
          total_diff: -5900,
        },
      };

      const result = await classifyMatchResult(match);
      expect(result.suggestion).toBe('pending');
      expect(result.reason.toLowerCase()).toContain('confirm receipt of goods');
      expect(result.reason).toContain('Section 16(2)(b)');
      expect(result.citation).toContain('CGST Rule 60(7)');
    });

    it('suggests "pending" for value mismatch with difference breakdown', async () => {
      const match: MatchResult = {
        invoice_id: 'inv-1',
        gstr2b_record_id: 'rec-1',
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
      };

      const result = await classifyMatchResult(match);
      expect(result.suggestion).toBe('pending');
      expect(result.reason).toContain('₹500.00 taxable');
      expect(result.citation).toContain('Circular 64/38/2018-GST');
    });

    it('suggests "pending" with statutory deadline for credit notes', async () => {
      const match: MatchResult = {
        invoice_id: 'inv-cn-1',
        gstr2b_record_id: 'rec-cn-1',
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
        record: {
          id: 'rec-cn-1',
          doc_no: 'CN-2026-001',
          supplier_gstin: '27AAPFU9391F1ZF',
          doc_date: '2026-04-10',
          taxable_value: 1000,
          cgst: 90,
          sgst: 90,
          igst: 0,
          cess: 0,
          total: 1180,
          is_credit_note: true,
          section: 'CDNR',
          return_period_fp: '042026',
        },
      };

      const result = await classifyMatchResult(match);
      expect(result.suggestion).toBe('pending');
      expect(result.citation).toContain('GSTN IMS Advisory');
      expect(result.deadline).toBe('2026-05-31');
    });

    it('suggests "reject" for probable duplicate invoices in books with Section 50 interest warning', async () => {
      const match: MatchResult = {
        invoice_id: 'inv-dup-1',
        gstr2b_record_id: null,
        status: 'missing_in_2b',
        match_pass: null,
        diff_taxable: 1000,
        diff_tax: 180,
        diffs: {
          taxable_diff: 1000,
          cgst_diff: 90,
          sgst_diff: 90,
          igst_diff: 0,
          cess_diff: 0,
          total_tax_diff: 180,
          total_diff: 1180,
        },
      };

      const result = await classifyMatchResult(match, { isDuplicateInBooks: true });
      expect(result.suggestion).toBe('reject');
      expect(result.reason).toContain('Probable duplicate invoice detected in purchase books');
      // Invariant: Always state "interest under Section 50", never a fixed percentage
      expect(result.citation).toContain('Section 50');
      expect(result.citation).not.toContain('%');
    });

    it('assigns suggestion "none" for purchase invoices missing in GSTR-2B', async () => {
      const match: MatchResult = {
        invoice_id: 'inv-unreported',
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
      };

      const result = await classifyMatchResult(match);
      expect(result.suggestion).toBe('none');
      expect(result.reason).toContain('Supplier has not reported');
      expect(result.citation).toContain('Section 16(2)(aa)');
    });
  });

  describe('classifyReconciliationResults batch classification', () => {
    it('automatically flags duplicate invoice numbers within purchase register', async () => {
      const invA = {
        id: 'inv-a',
        invoice_no: 'INV-100',
        invoice_no_norm: 'INV100',
        supplier_id: 'sup-1',
        supplier_gstin: '27AAPFU9391F1ZF',
        invoice_date: '2026-04-10',
        taxable_value: 1000,
        cgst: 90,
        sgst: 90,
        igst: 0,
        cess: 0,
        total: 1180,
      };

      const invB = { ...invA, id: 'inv-b' }; // Duplicate invoice in books

      const matches: MatchResult[] = [
        {
          invoice_id: 'inv-a',
          gstr2b_record_id: 'rec-1',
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
          invoice: invA,
        },
        {
          invoice_id: 'inv-b',
          gstr2b_record_id: null,
          status: 'missing_in_2b',
          match_pass: null,
          diff_taxable: 1000,
          diff_tax: 180,
          diffs: {
            taxable_diff: 1000,
            cgst_diff: 90,
            sgst_diff: 90,
            igst_diff: 0,
            cess_diff: 0,
            total_tax_diff: 180,
            total_diff: 1180,
          },
          invoice: invB,
        },
      ];

      const classified = await classifyReconciliationResults(matches);
      expect(classified).toHaveLength(2);
      expect(classified[0].suggestion).toBe('accept');
      // Duplicate invoice is flagged reject
      expect(classified[1].suggestion).toBe('reject');
      expect(classified[1].reason).toContain('duplicate');
    });
  });
});
