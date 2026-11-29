import { describe, it, expect } from 'vitest';
import {
  renderCaseReminderDraft,
  renderEnglishTemplate,
  renderHindiTemplate,
  renderMarathiTemplate,
} from '../templates';
import { formatPeriodFp, formatRupeesPlain, type CaseTemplateContext } from '../types';

describe('cases/templates', () => {
  const mockContext: CaseTemplateContext = {
    supplierName: 'Omkar Steels Pvt Ltd',
    supplierGstin: '27AABCO1234F1Z5',
    clientName: 'Shree Ganesh Traders (Demo)',
    clientGstin: '27AAPFU0939F1ZV',
    periodFp: '102026',
    totalItcAtRisk: 34500.5,
    invoices: [
      {
        invoiceNumber: 'INV/2026/089',
        invoiceDate: '2026-10-15',
        taxableAmount: 150000.0,
        taxAmount: 27000.0,
        discrepancyType: 'missing_in_2b',
      },
      {
        invoiceNumber: 'INV/2026/094',
        invoiceDate: '2026-10-22',
        taxableAmount: 41669.44,
        taxAmount: 7500.5,
        discrepancyType: 'tax_mismatch',
        differenceAmount: 7500.5,
      },
    ],
  };

  describe('format helpers', () => {
    it('formats period_fp to Month Year', () => {
      expect(formatPeriodFp('102026')).toBe('October 2026');
      expect(formatPeriodFp('042026')).toBe('April 2026');
      expect(formatPeriodFp('')).toBe('');
      expect(formatPeriodFp('invalid')).toBe('invalid');
    });

    it('formats rupees with Indian commas and 2 decimals', () => {
      expect(formatRupeesPlain(100)).toBe('100.00');
      expect(formatRupeesPlain(12500)).toBe('12,500.00');
      expect(formatRupeesPlain(1234567.89)).toBe('12,34,567.89');
      expect(formatRupeesPlain(0)).toBe('0.00');
    });
  });

  describe('English template', () => {
    it('renders all required data and statutory wording', () => {
      const text = renderEnglishTemplate(mockContext);

      expect(text).toContain('Omkar Steels Pvt Ltd');
      expect(text).toContain('INV/2026/089');
      expect(text).toContain('2026-10-15');
      expect(text).toContain('1,50,000.00');
      expect(text).toContain('27,000.00');
      expect(text).toContain('34,500.50');

      // Statutory rules
      expect(text).toContain('Interest under Section 50');
      expect(text).toContain(
        'Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.'
      );
      expect(text).not.toContain('18%');
      expect(text).not.toContain('mandatory since April 2026');
    });
  });

  describe('Hindi template', () => {
    it('renders with statutory wording and numbers intact', () => {
      const text = renderHindiTemplate(mockContext);

      expect(text).toContain('Omkar Steels Pvt Ltd');
      expect(text).toContain('INV/2026/089');
      expect(text).toContain('34,500.50');
      expect(text).toContain('Interest under Section 50');
      expect(text).toContain(
        'Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.'
      );
      expect(text).not.toContain('18%');
      expect(text).not.toContain('mandatory since April 2026');
    });
  });

  describe('Marathi template', () => {
    it('renders with statutory wording and numbers intact', () => {
      const text = renderMarathiTemplate(mockContext);

      expect(text).toContain('Omkar Steels Pvt Ltd');
      expect(text).toContain('INV/2026/089');
      expect(text).toContain('34,500.50');
      expect(text).toContain('Interest under Section 50');
      expect(text).toContain(
        'Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.'
      );
      expect(text).not.toContain('18%');
      expect(text).not.toContain('mandatory since April 2026');
    });
  });

  describe('renderCaseReminderDraft dispatcher', () => {
    it('routes correctly per language', () => {
      const en = renderCaseReminderDraft('en', mockContext);
      const hi = renderCaseReminderDraft('hi', mockContext);
      const mr = renderCaseReminderDraft('mr', mockContext);

      expect(en).toContain('Dear Omkar Steels');
      expect(hi).toContain('प्रिय Omkar Steels');
      expect(mr).toContain('सस्नेह नमस्कार Omkar Steels');
    });

    it('throws for unsupported language', () => {
      // @ts-expect-error testing invalid language code
      expect(() => renderCaseReminderDraft('fr', mockContext)).toThrowError(
        /UNSUPPORTED_LANGUAGE/
      );
    });
  });
});
