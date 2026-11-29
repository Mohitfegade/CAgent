import { describe, it, expect } from 'vitest';
import {
  matchInvoices,
  calculateDiffs,
  getFinancialYear,
  levenshteinDistance,
  isWithinDays,
  isAdjacentPeriod,
  type BooksInvoice,
  type Gstr2bInwardRecord,
} from '@/lib/recon/matcher';

describe('Reconciliation Matcher - Multi-Pass Deterministic Matching', () => {
  describe('Helper Functions', () => {
    it('computes financial year correctly for Indian tax calendar', () => {
      expect(getFinancialYear('2026-04-01')).toBe('2026-2027');
      expect(getFinancialYear('2026-03-31')).toBe('2025-2026');
      expect(getFinancialYear('2026-12-15')).toBe('2026-2027');
      expect(getFinancialYear('2027-01-10')).toBe('2026-2027');
      expect(getFinancialYear('')).toBe('');
    });

    it('calculates Levenshtein distance correctly', () => {
      expect(levenshteinDistance('INV1001', 'INV1001')).toBe(0);
      expect(levenshteinDistance('INV1001', 'INV1002')).toBe(1);
      expect(levenshteinDistance('INV0800', 'INVO800')).toBe(1);
      expect(levenshteinDistance('INV-100', 'INV-102')).toBe(1);
      expect(levenshteinDistance('ABC', 'XYZ')).toBe(3);
    });

    it('checks date proximity within window', () => {
      expect(isWithinDays('2026-04-10', '2026-04-12', 7)).toBe(true);
      expect(isWithinDays('2026-04-10', '2026-04-17', 7)).toBe(true);
      expect(isWithinDays('2026-04-10', '2026-04-18', 7)).toBe(false);
      expect(isWithinDays('invalid', '2026-04-10', 7)).toBe(false);
    });

    it('checks adjacent periods correctly', () => {
      expect(isAdjacentPeriod('042026', '052026')).toBe(true);
      expect(isAdjacentPeriod('052026', '042026')).toBe(true);
      expect(isAdjacentPeriod('122026', '012027')).toBe(true);
      expect(isAdjacentPeriod('042026', '062026')).toBe(false);
      expect(isAdjacentPeriod('2026-04-15', '052026')).toBe(true);
    });
  });

  describe('Pass 1: Exact Match', () => {
    it('matches identical invoice numbers, GSTINs, and exact amounts', () => {
      const books: BooksInvoice[] = [
        {
          id: 'inv-1',
          invoice_no: 'INV-2026-001',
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
      ];

      const records: Gstr2bInwardRecord[] = [
        {
          id: 'rec-1',
          doc_no: 'INV-2026-001',
          supplier_gstin: '27AAPFU9391F1ZF',
          doc_date: '2026-04-10',
          taxable_value: 10000,
          cgst: 900,
          sgst: 900,
          igst: 0,
          cess: 0,
          total: 11800,
          is_credit_note: false,
          section: 'B2B',
          return_period_fp: '042026',
        },
      ];

      const results = matchInvoices(books, records);
      expect(results).toHaveLength(1);
      expect(results[0].status).toBe('matched');
      expect(results[0].match_pass).toBe(1);
      expect(results[0].diff_taxable).toBe(0);
      expect(results[0].diff_tax).toBe(0);
    });

    it('matches normalized invoice numbers with formatting differences (Pass 1)', () => {
      const books: BooksInvoice[] = [
        {
          id: 'inv-1',
          invoice_no: '25-26/0045',
          supplier_id: 'sup-1',
          supplier_gstin: '27AAPFU9391F1ZF',
          invoice_date: '2026-04-12',
          taxable_value: 5000,
          cgst: 450,
          sgst: 450,
          igst: 0,
          cess: 0,
          total: 5900,
        },
      ];

      const records: Gstr2bInwardRecord[] = [
        {
          id: 'rec-1',
          doc_no: '2526/45',
          supplier_gstin: '27AAPFU9391F1ZF',
          doc_date: '2026-04-12',
          taxable_value: 5000,
          cgst: 450,
          sgst: 450,
          igst: 0,
          cess: 0,
          total: 5900,
          is_credit_note: false,
          section: 'B2B',
          return_period_fp: '042026',
        },
      ];

      const results = matchInvoices(books, records);
      expect(results).toHaveLength(1);
      expect(results[0].status).toBe('matched');
      expect(results[0].match_pass).toBe(1);
    });
  });

  describe('Pass 2: Value Tolerance Match', () => {
    it('matches invoices with rounding differences within statutory tolerance', () => {
      const books: BooksInvoice[] = [
        {
          id: 'inv-1',
          invoice_no: 'INV-RND-01',
          supplier_id: 'sup-1',
          supplier_gstin: '27AAPFU9391F1ZF',
          invoice_date: '2026-04-15',
          taxable_value: 2000.75, // +0.75 rounding diff
          cgst: 180,
          sgst: 180,
          igst: 0,
          cess: 0,
          total: 2360.75,
        },
      ];

      const records: Gstr2bInwardRecord[] = [
        {
          id: 'rec-1',
          doc_no: 'INV-RND-01',
          supplier_gstin: '27AAPFU9391F1ZF',
          doc_date: '2026-04-15',
          taxable_value: 2000,
          cgst: 180,
          sgst: 180,
          igst: 0,
          cess: 0,
          total: 2360,
          is_credit_note: false,
          section: 'B2B',
          return_period_fp: '042026',
        },
      ];

      const results = matchInvoices(books, records, { taxableTolerance: 1.0, taxTolerance: 2.0 });
      expect(results).toHaveLength(1);
      expect(results[0].status).toBe('matched');
      expect(results[0].match_pass).toBe(2);
      expect(results[0].diff_taxable).toBe(0.75);
    });

    it('flags mismatch when difference exceeds statutory tolerance', () => {
      const books: BooksInvoice[] = [
        {
          id: 'inv-1',
          invoice_no: 'INV-DIFF-01',
          supplier_id: 'sup-1',
          supplier_gstin: '27AAPFU9391F1ZF',
          invoice_date: '2026-04-15',
          taxable_value: 5000,
          cgst: 450,
          sgst: 450,
          igst: 0,
          cess: 0,
          total: 5900,
        },
      ];

      const records: Gstr2bInwardRecord[] = [
        {
          id: 'rec-1',
          doc_no: 'INV-DIFF-01',
          supplier_gstin: '27AAPFU9391F1ZF',
          doc_date: '2026-04-15',
          taxable_value: 4500, // Rs 500 difference
          cgst: 405,
          sgst: 405,
          igst: 0,
          cess: 0,
          total: 5310,
          is_credit_note: false,
          section: 'B2B',
          return_period_fp: '042026',
        },
      ];

      const results = matchInvoices(books, records);
      expect(results).toHaveLength(1);
      expect(results[0].status).toBe('mismatch');
      expect(results[0].match_pass).toBe(2);
      expect(results[0].diff_taxable).toBe(500);
      expect(results[0].diff_tax).toBe(90);
    });
  });

  describe('Pass 3: Period Shift', () => {
    it('detects invoice reported in adjacent return period', () => {
      const books: BooksInvoice[] = [
        {
          id: 'inv-1',
          invoice_no: 'INV-APR-099',
          supplier_id: 'sup-1',
          supplier_gstin: '27AAPFU9391F1ZF',
          invoice_date: '2026-04-28', // Late April
          taxable_value: 8000,
          cgst: 720,
          sgst: 720,
          igst: 0,
          cess: 0,
          total: 9440,
        },
      ];

      // Supplier reported it in May 2026 GSTR-2B
      const records: Gstr2bInwardRecord[] = [
        {
          id: 'rec-1',
          doc_no: 'INV-APR-099',
          supplier_gstin: '27AAPFU9391F1ZF',
          doc_date: '2026-04-28',
          taxable_value: 8000,
          cgst: 720,
          sgst: 720,
          igst: 0,
          cess: 0,
          total: 9440,
          is_credit_note: false,
          section: 'B2B',
          return_period_fp: '052026', // Adjacent period
        },
      ];

      const results = matchInvoices(books, records);
      expect(results).toHaveLength(1);
      expect(results[0].status).toBe('period_shift');
      expect(results[0].match_pass).toBe(3);
    });
  });

  describe('Pass 4: Fuzzy Match', () => {
    it('matches typographical character swap (O vs 0) within edit distance 2', () => {
      const books: BooksInvoice[] = [
        {
          id: 'inv-1',
          invoice_no: 'INVO850', // Typo: 'O' instead of '0'
          supplier_id: 'sup-1',
          supplier_gstin: '27AAPFU9391F1ZF',
          invoice_date: '2026-04-10',
          taxable_value: 3000,
          cgst: 270,
          sgst: 270,
          igst: 0,
          cess: 0,
          total: 3540,
        },
      ];

      const records: Gstr2bInwardRecord[] = [
        {
          id: 'rec-1',
          doc_no: 'INV0850', // Correct: '0'
          supplier_gstin: '27AAPFU9391F1ZF',
          doc_date: '2026-04-12', // 2 days difference (<= 7 days)
          taxable_value: 3000,
          cgst: 270,
          sgst: 270,
          igst: 0,
          cess: 0,
          total: 3540,
          is_credit_note: false,
          section: 'B2B',
          return_period_fp: '042026',
        },
      ];

      const results = matchInvoices(books, records);
      expect(results).toHaveLength(1);
      expect(results[0].status).toBe('fuzzy_match');
      expect(results[0].match_pass).toBe(4);
    });

    it('rejects fuzzy match if edit distance exceeds 2', () => {
      const books: BooksInvoice[] = [
        {
          id: 'inv-1',
          invoice_no: 'INV-123456',
          supplier_id: 'sup-1',
          supplier_gstin: '27AAPFU9391F1ZF',
          invoice_date: '2026-04-10',
          taxable_value: 3000,
          cgst: 270,
          sgst: 270,
          igst: 0,
          cess: 0,
          total: 3540,
        },
      ];

      const records: Gstr2bInwardRecord[] = [
        {
          id: 'rec-1',
          doc_no: 'INV-999999', // Dist = 6
          supplier_gstin: '27AAPFU9391F1ZF',
          doc_date: '2026-04-10',
          taxable_value: 3000,
          cgst: 270,
          sgst: 270,
          igst: 0,
          cess: 0,
          total: 3540,
          is_credit_note: false,
          section: 'B2B',
          return_period_fp: '042026',
        },
      ];

      const results = matchInvoices(books, records);
      // Both should fall through to missing
      expect(results).toHaveLength(2);
      expect(results.some((r) => r.status === 'missing_in_2b')).toBe(true);
      expect(results.some((r) => r.status === 'missing_in_books')).toBe(true);
    });
  });

  describe('Credit Notes & Sign Inversion', () => {
    it('correctly matches credit note in books with CDNR in GSTR-2B', () => {
      const books: BooksInvoice[] = [
        {
          id: 'cn-1',
          invoice_no: 'CN-2026-501',
          supplier_id: 'sup-1',
          supplier_gstin: '27AAPFU9391F1ZF',
          invoice_date: '2026-04-15',
          taxable_value: -1000, // Negative in books
          cgst: -90,
          sgst: -90,
          igst: 0,
          cess: 0,
          total: -1180,
          is_credit_note: true,
        },
      ];

      const records: Gstr2bInwardRecord[] = [
        {
          id: 'rec-cn-1',
          doc_no: 'CN-2026-501',
          supplier_gstin: '27AAPFU9391F1ZF',
          doc_date: '2026-04-15',
          taxable_value: 1000, // Positive in 2B portal format
          cgst: 90,
          sgst: 90,
          igst: 0,
          cess: 0,
          total: 1180,
          is_credit_note: true,
          section: 'CDNR',
          return_period_fp: '042026',
        },
      ];

      const diffs = calculateDiffs(books[0], records[0]);
      expect(diffs.taxable_diff).toBe(0);
      expect(diffs.total_tax_diff).toBe(0);

      const results = matchInvoices(books, records);
      expect(results).toHaveLength(1);
      expect(results[0].status).toBe('matched');
      expect(results[0].match_pass).toBe(1);
    });
  });

  describe('Missing in 2B and Missing in Books', () => {
    it('classifies unfiled purchase invoice as missing_in_2b', () => {
      const books: BooksInvoice[] = [
        {
          id: 'inv-unfiled',
          invoice_no: 'INV-UNFILED-01',
          supplier_id: 'sup-1',
          supplier_gstin: '27AAPFU9391F1ZF',
          invoice_date: '2026-04-20',
          taxable_value: 4000,
          cgst: 360,
          sgst: 360,
          igst: 0,
          cess: 0,
          total: 4720,
        },
      ];

      const results = matchInvoices(books, []);
      expect(results).toHaveLength(1);
      expect(results[0].status).toBe('missing_in_2b');
      expect(results[0].diff_tax).toBe(720);
      expect(results[0].gstr2b_record_id).toBeNull();
    });

    it('classifies unrecorded 2B record as missing_in_books', () => {
      const records: Gstr2bInwardRecord[] = [
        {
          id: 'rec-unrecorded',
          doc_no: 'INV-2B-ONLY-01',
          supplier_gstin: '27AAPFU9391F1ZF',
          doc_date: '2026-04-20',
          taxable_value: 5000,
          cgst: 450,
          sgst: 450,
          igst: 0,
          cess: 0,
          total: 5900,
          is_credit_note: false,
          section: 'B2B',
          return_period_fp: '042026',
        },
      ];

      const results = matchInvoices([], records);
      expect(results).toHaveLength(1);
      expect(results[0].status).toBe('missing_in_books');
      expect(results[0].diff_tax).toBe(-900);
      expect(results[0].invoice_id).toBeNull();
    });
  });
});
