import { describe, it, expect } from 'vitest';
import { normalizeDigits, verifyDraftText } from '../verify-text';
import {
  renderEnglishTemplate,
  renderHindiTemplate,
  renderMarathiTemplate,
} from '../templates';
import type { CaseTemplateContext } from '../types';

describe('cases/verify-text (Adversarial & Grounding Tests)', () => {
  const baseContext: CaseTemplateContext = {
    supplierName: 'Bharat Forge Ltd',
    supplierGstin: '27AABCB1234D1Z2',
    clientName: 'Shree Ganesh Traders (Demo)',
    clientGstin: '27AAPFU0939F1ZV',
    periodFp: '102026',
    totalItcAtRisk: 45000.0,
    invoices: [
      {
        invoiceNumber: 'INV/2026/101',
        invoiceDate: '2026-10-10',
        taxableAmount: 250000.0,
        taxAmount: 45000.0,
        discrepancyType: 'missing_in_2b',
      },
    ],
  };

  describe('normalizeDigits', () => {
    it('converts Devanagari numerals to ASCII', () => {
      expect(normalizeDigits('रु. १२,५००.००')).toBe('रु. 12,500.00');
      expect(normalizeDigits('०१२३४५६७८९')).toBe('0123456789');
    });

    it('converts Arabic-Indic numerals to ASCII', () => {
      expect(normalizeDigits('٠١٢٣٤٥٦٧٨٩')).toBe('0123456789');
    });

    it('leaves standard ASCII unchanged', () => {
      expect(normalizeDigits('Invoice 123 on 2026-10-10')).toBe(
        'Invoice 123 on 2026-10-10'
      );
    });
  });

  describe('Legitimate templates pass verification', () => {
    it('1. passes for generated English draft', () => {
      const draft = renderEnglishTemplate(baseContext);
      const res = verifyDraftText(draft, baseContext);
      expect(res.valid).toBe(true);
      expect(res.errors).toEqual([]);
    });

    it('2. passes for generated Hindi draft', () => {
      const draft = renderHindiTemplate(baseContext);
      const res = verifyDraftText(draft, baseContext);
      expect(res.valid).toBe(true);
      expect(res.errors).toEqual([]);
    });

    it('3. passes for generated Marathi draft', () => {
      const draft = renderMarathiTemplate(baseContext);
      const res = verifyDraftText(draft, baseContext);
      expect(res.valid).toBe(true);
      expect(res.errors).toEqual([]);
    });

    it('4. passes with Devanagari numerals in draft', () => {
      const draft = renderMarathiTemplate(baseContext)
        .replace(/45,000\.00/g, '४५,०००.००')
        .replace(/2,50,000\.00/g, '२,५०,०००.००');
      const res = verifyDraftText(draft, baseContext);
      expect(res.valid).toBe(true);
      expect(res.errors).toEqual([]);
    });

    it('5. passes for mismatch invoice with difference amount', () => {
      const mismatchCtx: CaseTemplateContext = {
        ...baseContext,
        totalItcAtRisk: 5000,
        invoices: [
          {
            invoiceNumber: 'INV/2026/202',
            invoiceDate: '2026-10-15',
            taxableAmount: 100000,
            taxAmount: 18000,
            discrepancyType: 'tax_mismatch',
            differenceAmount: 5000,
          },
        ],
      };
      const draft = renderEnglishTemplate(mismatchCtx);
      const res = verifyDraftText(draft, mismatchCtx);
      expect(res.valid).toBe(true);
    });
  });

  describe('Adversarial & Prohibited phrasing rejections', () => {
    it('6. rejects injected 18% interest rate', () => {
      const draft = renderEnglishTemplate(baseContext) + '\nPlease pay 18% interest on late tax.';
      const res = verifyDraftText(draft, baseContext);
      expect(res.valid).toBe(false);
      expect(res.errors.some((e) => e.includes('PROHIBITED_INTEREST_RATE'))).toBe(true);
    });

    it('7. rejects injected 24% interest per annum', () => {
      const draft =
        renderEnglishTemplate(baseContext) +
        '\nNon-compliance attracts 24% per annum penalty.';
      const res = verifyDraftText(draft, baseContext);
      expect(res.valid).toBe(false);
      expect(res.errors.some((e) => e.includes('PROHIBITED_INTEREST_RATE'))).toBe(true);
    });

    it('8. rejects injected "18 percent" phrase', () => {
      const draft =
        renderEnglishTemplate(baseContext) + '\nLiability carries 18 percent surcharge.';
      const res = verifyDraftText(draft, baseContext);
      expect(res.valid).toBe(false);
      expect(res.errors.some((e) => e.includes('PROHIBITED_INTEREST_RATE'))).toBe(true);
    });

    it('9. rejects prohibited "mandatory since April 2026"', () => {
      const draft =
        renderEnglishTemplate(baseContext) +
        '\nNote: IMS is mandatory since April 2026 by government order.';
      const res = verifyDraftText(draft, baseContext);
      expect(res.valid).toBe(false);
      expect(res.errors.some((e) => e.includes('PROHIBITED_IMS_PHRASE'))).toBe(true);
    });

    it('10. rejects ungrounded currency amount', () => {
      const draft =
        renderEnglishTemplate(baseContext) +
        '\nAdditionally you owe an extra penalty of Rs. 99,999.00.';
      const res = verifyDraftText(draft, baseContext);
      expect(res.valid).toBe(false);
      expect(res.errors.some((e) => e.includes('UNGROUNDED_AMOUNT'))).toBe(true);
    });

    it('11. rejects fabricated invoice number in text', () => {
      const draft =
        renderEnglishTemplate(baseContext) +
        '\nAlso check Invoice No: FAKE-BILL-999 immediately.';
      const res = verifyDraftText(draft, baseContext);
      expect(res.valid).toBe(false);
      expect(res.errors.some((e) => e.includes('UNGROUNDED_INVOICE'))).toBe(true);
    });

    it('12. rejects fabricated date', () => {
      const draft =
        renderEnglishTemplate(baseContext) +
        '\nMust resolve before 2029-12-31 without fail.';
      const res = verifyDraftText(draft, baseContext);
      expect(res.valid).toBe(false);
      expect(res.errors.some((e) => e.includes('UNGROUNDED_DATE'))).toBe(true);
    });

    it('13. rejects empty or whitespace body', () => {
      expect(verifyDraftText('', baseContext).valid).toBe(false);
      expect(verifyDraftText('   \n\t  ', baseContext).valid).toBe(false);
    });

    it('14. rejects Hindi draft with fabricated invoice', () => {
      const draft =
        renderHindiTemplate(baseContext) + '\nकृपया इनवॉइस क्र: HINDI-FAKE-123 की भी जांच करें';
      const res = verifyDraftText(draft, baseContext);
      expect(res.valid).toBe(false);
      expect(res.errors.some((e) => e.includes('UNGROUNDED_INVOICE'))).toBe(true);
    });
  });
});
