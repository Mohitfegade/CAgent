import { describe, it, expect } from 'vitest';
import { buildEwayWhatsAppDraft } from '../whatsapp';
import type { CaseLanguage } from '@/lib/cases/types';

const BASE_INPUT = {
  invoiceNo: 'INV-2026-042',
  invoiceDate: '2026-11-29',
  docTotalPaise: 1250050, // Rs. 12,500.50
  clientName: 'Shree Ganesh Enterprises',
  clientGstin: '27ABCDE1234F1Z5',
  ewbNumber: '123456789012',
  validUntilIst: '29/11/2026 23:59 IST',
  portalUrl: 'https://ewaybillgst.gov.in',
};

describe('buildEwayWhatsAppDraft', () => {
  const languages: CaseLanguage[] = ['en', 'hi', 'mr'];

  it.each(languages)(
    'builds grounded missing_part_b draft in %s passing verifyDraftText',
    (lang) => {
      const draft = buildEwayWhatsAppDraft({
        ...BASE_INPUT,
        kind: 'missing_part_b',
        lang,
        phone: '9876543210',
      });

      expect(draft.verification.valid).toBe(true);
      expect(draft.verification.errors).toEqual([]);
      expect(draft.message).toContain('INV-2026-042');
      expect(draft.message).toContain('2026-11-29');
      expect(draft.message).toContain('12,500.50');
      expect(draft.message).toContain('27ABCDE1234F1Z5');
      expect(draft.whatsappUrl.startsWith('https://wa.me/919876543210?text=')).toBe(true);

      const url = new URL(draft.whatsappUrl);
      expect(url.searchParams.get('text')).toBe(draft.message);
    }
  );

  it.each(languages)(
    'builds grounded expiring_soon draft in %s passing verifyDraftText',
    (lang) => {
      const draft = buildEwayWhatsAppDraft({
        ...BASE_INPUT,
        kind: 'expiring_soon',
        lang,
        phone: '+91 98765 43210',
      });

      expect(draft.verification.valid).toBe(true);
      expect(draft.verification.errors).toEqual([]);
      expect(draft.message).toContain('123456789012');
      expect(draft.message).toContain('29/11/2026 23:59 IST');
      expect(draft.whatsappUrl.startsWith('https://wa.me/919876543210?text=')).toBe(true);
    }
  );

  it('builds a wa.me/?text= link when phone is omitted', () => {
    const draft = buildEwayWhatsAppDraft({
      ...BASE_INPUT,
      kind: 'missing_part_b',
      lang: 'en',
    });

    expect(draft.whatsappUrl.startsWith('https://wa.me/?text=')).toBe(true);
    const url = new URL(draft.whatsappUrl);
    expect(url.searchParams.get('text')).toBe(draft.message);
  });

  it('rejects non-integer paise amounts', () => {
    expect(() =>
      buildEwayWhatsAppDraft({
        ...BASE_INPUT,
        kind: 'missing_part_b',
        lang: 'en',
        docTotalPaise: 1250.5,
      })
    ).toThrow(/integer/i);
  });

  it('blocks prohibited statutory phrases via verifyDraftText', () => {
    expect(() =>
      buildEwayWhatsAppDraft({
        ...BASE_INPUT,
        kind: 'missing_part_b',
        lang: 'en',
        clientName: 'Test 18% interest',
      })
    ).toThrow(/verification/i);
  });
});
