import { describe, it, expect } from 'vitest';
import {
  calculateOverallConfidence,
  CRITICAL_FLAG_PENALTY,
  WARNING_FLAG_PENALTY,
} from '../confidence';
import type { ExtractedInvoiceRaw, ValidationFlag } from '../types';

describe('Confidence Calculation (confidence.ts)', () => {
  const createPerfectInvoice = (): ExtractedInvoiceRaw => ({
    supplier_name: { value: 'Test Supplier', confidence: 1.0 },
    supplier_gstin: { value: '27AABCU9603R1ZM', confidence: 1.0 },
    invoice_no: { value: 'INV-101', confidence: 1.0 },
    invoice_date: { value: '2024-10-10', confidence: 1.0 },
    taxable_value: { value: 5000, confidence: 1.0 },
    total: { value: 5900, confidence: 1.0 },
    line_items: [
      {
        item_description: { value: 'Item A', confidence: 1.0 },
        taxable_value: { value: 5000, confidence: 1.0 },
        gst_rate: { value: 18, confidence: 1.0 },
        total_amount: { value: 5900, confidence: 1.0 },
      },
    ],
  });

  describe('High Confidence', () => {
    it('returns 1.000 when all primary fields have 1.0 confidence and no flags exist', () => {
      const invoice = createPerfectInvoice();
      const score = calculateOverallConfidence(invoice, []);
      expect(score).toBe(1.0);
    });

    it('returns exact average for uniform confidence below 1.0 without flags', () => {
      const invoice: ExtractedInvoiceRaw = {
        supplier_gstin: { value: '27AABCU9603R1ZM', confidence: 0.98 },
        invoice_no: { value: 'INV-101', confidence: 0.98 },
        invoice_date: { value: '2024-10-10', confidence: 0.98 },
        taxable_value: { value: 5000, confidence: 0.98 },
        total: { value: 5900, confidence: 0.98 },
        line_items: [
          {
            item_description: { value: 'Item A', confidence: 0.98 },
            taxable_value: { value: 5000, confidence: 0.98 },
            gst_rate: { value: 18, confidence: 0.98 },
            total_amount: { value: 5900, confidence: 0.98 },
          },
        ],
      };

      const score = calculateOverallConfidence(invoice, []);
      expect(score).toBe(0.98);
    });
  });

  describe('Penalty Deductions', () => {
    it('deducts 0.25 for a single critical flag', () => {
      const invoice = createPerfectInvoice();
      const flags: ValidationFlag[] = [
        {
          code: 'supplier_gstin_missing',
          severity: 'critical',
          message: 'Supplier GSTIN missing',
        },
      ];

      const score = calculateOverallConfidence(invoice, flags);
      expect(score).toBe(0.75);
    });

    it('deducts 0.50 for two critical flags', () => {
      const invoice = createPerfectInvoice();
      const flags: ValidationFlag[] = [
        {
          code: 'supplier_gstin_invalid',
          severity: 'critical',
          message: 'Supplier GSTIN invalid',
        },
        {
          code: 'line_math_mismatch',
          severity: 'critical',
          message: 'Line math mismatch',
        },
      ];

      const score = calculateOverallConfidence(invoice, flags);
      expect(score).toBe(0.5);
    });

    it('deducts 0.05 for a single warning flag', () => {
      const invoice = createPerfectInvoice();
      const flags: ValidationFlag[] = [
        {
          code: 'buyer_gstin_missing',
          severity: 'warning',
          message: 'Buyer GSTIN missing',
        },
      ];

      const score = calculateOverallConfidence(invoice, flags);
      expect(score).toBe(0.95);
    });

    it('deducts combined penalties for critical and warning flags', () => {
      const invoice = createPerfectInvoice();
      const flags: ValidationFlag[] = [
        {
          code: 'supplier_gstin_invalid',
          severity: 'critical',
          message: 'Critical 1',
        },
        {
          code: 'buyer_gstin_missing',
          severity: 'warning',
          message: 'Warning 1',
        },
        {
          code: 'hsn_missing',
          severity: 'warning',
          message: 'Warning 2',
        },
      ];

      // 1.000 - 0.25 - 0.05 - 0.05 = 0.650
      const score = calculateOverallConfidence(invoice, flags);
      expect(score).toBe(0.65);
    });

    it('does not deduct penalties for info flags', () => {
      const invoice = createPerfectInvoice();
      const flags: ValidationFlag[] = [
        {
          code: 'sole_proprietor_data',
          severity: 'info',
          message: 'Supplier is sole proprietor',
        },
      ];

      const score = calculateOverallConfidence(invoice, flags);
      expect(score).toBe(1.0);
    });
  });

  describe('Edge Cases', () => {
    it('scores 0 confidence for line items when array is empty', () => {
      const invoice = createPerfectInvoice();
      invoice.line_items = [];

      // 5 non-empty fields with 1.0, 1 empty field with 0.0
      // Mean = (1 + 1 + 1 + 1 + 1 + 0) / 6 = 5 / 6 = ~0.833
      const score = calculateOverallConfidence(invoice, []);
      expect(score).toBe(0.833);
    });

    it('returns 0.000 when all primary fields are completely missing/undefined', () => {
      const emptyInvoice = {} as ExtractedInvoiceRaw;
      const score = calculateOverallConfidence(emptyInvoice, []);
      expect(score).toBe(0.0);
    });

    it('averages multiple line items properly', () => {
      const invoice = createPerfectInvoice();
      invoice.line_items = [
        {
          item_description: { value: 'Item 1', confidence: 1.0 },
          taxable_value: { value: 100, confidence: 1.0 },
          gst_rate: { value: 18, confidence: 1.0 },
          total_amount: { value: 118, confidence: 1.0 },
        },
        {
          item_description: { value: 'Item 2', confidence: 0.8 },
          taxable_value: { value: 200, confidence: 0.8 },
          gst_rate: { value: 18, confidence: 0.8 },
          total_amount: { value: 236, confidence: 0.8 },
        },
      ];

      // Line item avg = (1.0 + 0.8) / 2 = 0.90
      // 5 fields at 1.0, 1 at 0.90 => (5.0 + 0.9) / 6 = 5.9 / 6 = ~0.983
      const score = calculateOverallConfidence(invoice, []);
      expect(score).toBe(0.983);
    });

    it('handles undefined flags parameter gracefully', () => {
      const invoice = createPerfectInvoice();
      const score = calculateOverallConfidence(invoice);
      expect(score).toBe(1.0);
    });
  });

  describe('Clamping & Precision', () => {
    it('clamps scores below 0 to exactly 0.000', () => {
      const invoice = createPerfectInvoice();
      // 5 critical flags = 5 * 0.25 = 1.25 penalty
      const flags: ValidationFlag[] = Array(5).fill({
        code: 'illegible',
        severity: 'critical',
        message: 'Illegible bill',
      });

      const score = calculateOverallConfidence(invoice, flags);
      expect(score).toBe(0.0);
    });

    it('clamps scores above 1 to 1.000', () => {
      const invoice = createPerfectInvoice();
      // Even if an aberrant confidence > 1 was provided
      (invoice.supplier_gstin as unknown as { confidence: number }).confidence = 1.2;
      const score = calculateOverallConfidence(invoice, []);
      expect(score).toBe(1.0);
    });

    it('formats results to exactly 3 decimal places', () => {
      // 1 component at 1.0, others at 0 => 1 / 6 = 0.16666... => rounds to 0.167
      const invoice: ExtractedInvoiceRaw = {
        supplier_gstin: { value: '27AABCU9603R1ZM', confidence: 1.0 },
        line_items: [],
      };

      const score = calculateOverallConfidence(invoice, []);
      expect(score).toBe(0.167);
    });

    it('exports penalty constants accurately', () => {
      expect(CRITICAL_FLAG_PENALTY).toBe(0.25);
      expect(WARNING_FLAG_PENALTY).toBe(0.05);
    });
  });
});
