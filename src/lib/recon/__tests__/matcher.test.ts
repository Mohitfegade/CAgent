import { describe, it, expect } from 'vitest';
import {
  matchInvoices,
  type BooksInvoice,
  type Gstr2bInwardRecord,
} from '../matcher';

function makeInvoice(overrides: Partial<BooksInvoice> = {}): BooksInvoice {
  return {
    id: 'inv-1',
    invoice_no: 'INV-2026-001',
    supplier_id: 'sup-1',
    supplier_gstin: '27AAPFU0939F1ZV',
    invoice_date: '2026-04-15',
    taxable_value: 10000,
    cgst: 900,
    sgst: 900,
    igst: 0,
    cess: 0,
    total: 11800,
    ...overrides,
  };
}

function makeRecord(overrides: Partial<Gstr2bInwardRecord> = {}): Gstr2bInwardRecord {
  return {
    id: 'rec-1',
    doc_no: 'INV-2026-001',
    supplier_gstin: '27AAPFU0939F1ZV',
    doc_date: '2026-04-15',
    taxable_value: 10000,
    cgst: 900,
    sgst: 900,
    igst: 0,
    cess: 0,
    total: 11800,
    is_credit_note: false,
    section: 'b2b',
    return_period_fp: '042026',
    ...overrides,
  };
}

describe('Matcher - Default Tolerances & Period Shift Guards', () => {
  describe('Default Tolerance Alignment (rules/tolerances.json = 1.0)', () => {
    it('matches tax difference within default 1.0 rupee tolerance', () => {
      const inv = makeInvoice({ cgst: 900.5, sgst: 900.5, total: 11801 });
      const rec = makeRecord({ cgst: 900, sgst: 900, total: 11800 });

      const results = matchInvoices([inv], [rec]);
      expect(results).toHaveLength(1);
      expect(results[0].status).toBe('matched');
      expect(results[0].match_pass).toBe(2);
      expect(results[0].diff_tax).toBe(1);
    });

    it('flags mismatch when tax difference exceeds default 1.0 rupee tolerance (e.g. 1.50)', () => {
      const inv = makeInvoice({ cgst: 900.75, sgst: 900.75, total: 11801.5 });
      const rec = makeRecord({ cgst: 900, sgst: 900, total: 11800 });

      const results = matchInvoices([inv], [rec]);
      expect(results).toHaveLength(1);
      expect(results[0].status).toBe('mismatch');
      expect(results[0].match_pass).toBe(2);
      expect(results[0].diff_tax).toBe(1.5);
    });

    it('respects explicit options.taxTolerance passed from rules table', () => {
      const inv = makeInvoice({ cgst: 900.75, sgst: 900.75, total: 11801.5 });
      const rec = makeRecord({ cgst: 900, sgst: 900, total: 11800 });

      const results = matchInvoices([inv], [rec], {
        taxableTolerance: 1.0,
        taxTolerance: 2.0,
      });
      expect(results).toHaveLength(1);
      expect(results[0].status).toBe('matched');
      expect(results[0].match_pass).toBe(2);
    });
  });

  describe('Pass 3 (period_shift) FY & Tolerance Checks', () => {
    it('matches period_shift when same FY, adjacent period, and within tolerance', () => {
      const inv = makeInvoice({
        invoice_no: 'INV-2026-099',
        invoice_date: '2026-04-28', // FY 2026-2027
        taxable_value: 8000.5,
        cgst: 720,
        sgst: 720,
        total: 9440.5,
      });
      const rec = makeRecord({
        doc_no: 'INV-2026-099',
        doc_date: '2026-04-28', // FY 2026-2027
        return_period_fp: '052026', // Adjacent period
        taxable_value: 8000,
        cgst: 720,
        sgst: 720,
        total: 9440,
      });

      const results = matchInvoices([inv], [rec]);
      expect(results).toHaveLength(1);
      expect(results[0].status).toBe('period_shift');
      expect(results[0].match_pass).toBe(3);
      expect(results[0].diff_taxable).toBe(0.5);
    });

    it('does NOT match period_shift across different Indian Financial Years', () => {
      const inv = makeInvoice({
        invoice_no: 'INV-001',
        invoice_date: '2026-03-15', // FY 2025-2026
      });
      const rec = makeRecord({
        doc_no: 'INV-001',
        doc_date: '2026-04-05', // FY 2026-2027 (>7 days apart so Pass 4 also skips)
        return_period_fp: '042026', // Adjacent month to March 2026
      });

      const results = matchInvoices([inv], [rec]);
      expect(results).toHaveLength(2);
      expect(results.some((r) => r.status === 'period_shift')).toBe(false);
      expect(results.some((r) => r.status === 'missing_in_2b')).toBe(true);
      expect(results.some((r) => r.status === 'missing_in_books')).toBe(true);
    });

    it('does NOT match period_shift when amounts exceed statutory tolerance', () => {
      const inv = makeInvoice({
        invoice_no: 'INV-2026-150',
        invoice_date: '2026-04-28', // FY 2026-2027
        taxable_value: 18000, // Rs 10,000 discrepancy
        cgst: 1620,
        sgst: 1620,
        total: 21240,
      });
      const rec = makeRecord({
        doc_no: 'INV-2026-150',
        doc_date: '2026-04-28', // FY 2026-2027
        return_period_fp: '052026', // Adjacent period
        taxable_value: 8000,
        cgst: 720,
        sgst: 720,
        total: 9440,
      });

      const results = matchInvoices([inv], [rec]);
      expect(results).toHaveLength(2);
      expect(results.some((r) => r.status === 'period_shift')).toBe(false);
      expect(results.some((r) => r.status === 'missing_in_2b')).toBe(true);
      expect(results.some((r) => r.status === 'missing_in_books')).toBe(true);
    });
  });
});
