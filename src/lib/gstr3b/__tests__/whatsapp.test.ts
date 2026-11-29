import { describe, it, expect } from 'vitest';
import { buildGstr3bPaymentReminderDraft } from '../whatsapp';
import { evaluateGstr3bCockpitState } from '../cockpit-alerts';
import { DEMO_GSTR3B_SCENARIOS } from '../demo-seed';
import type { CaseLanguage } from '@/lib/cases/types';

const BASE_WHATSAPP_INPUT = {
  clientName: 'Shree Ganesh Stationery',
  clientGstin: '27AABCS1429B1Z5',
  period: '112026',
  cashPayablePaise: 1_250_050, // Rs. 12,500.50
  dueDateLabel: '20 Dec 2026',
};

describe('buildGstr3bPaymentReminderDraft (Lane K)', () => {
  const languages: CaseLanguage[] = ['en', 'hi', 'mr'];

  it.each(languages)(
    'builds verified zero-jargon payment reminder draft in %s with wa.me link',
    (lang) => {
      const draft = buildGstr3bPaymentReminderDraft({
        ...BASE_WHATSAPP_INPUT,
        lang,
        phone: '9876543210',
      });

      expect(draft.valid).toBe(true);
      expect(draft.errors).toEqual([]);
      expect(draft.body).toContain('Shree Ganesh Stationery');
      expect(draft.body).toContain('27AABCS1429B1Z5');
      expect(draft.body).toContain('12,500.50');
      expect(draft.body).toContain('20 Dec 2026');
      expect(draft.body).not.toMatch(/18\s*%|24\s*%/);
      expect(draft.whatsappUrl.startsWith('https://wa.me/919876543210?text=')).toBe(true);

      const url = new URL(draft.whatsappUrl);
      expect(url.searchParams.get('text')).toBe(draft.body);
    }
  );

  it('grounds numeric DD/MM/YYYY dates inside dueDateLabel', () => {
    const draft = buildGstr3bPaymentReminderDraft({
      ...BASE_WHATSAPP_INPUT,
      lang: 'en',
      dueDateLabel: '20/12/2026',
      phone: '+91 98765 43210',
    });

    expect(draft.valid).toBe(true);
    expect(draft.errors).toEqual([]);
    expect(draft.body).toContain('20/12/2026');
    expect(draft.whatsappUrl.startsWith('https://wa.me/919876543210?text=')).toBe(true);
  });

  it('builds a generic wa.me/?text= link when phone is omitted', () => {
    const draft = buildGstr3bPaymentReminderDraft({
      ...BASE_WHATSAPP_INPUT,
      lang: 'en',
    });

    expect(draft.valid).toBe(true);
    expect(draft.whatsappUrl.startsWith('https://wa.me/?text=')).toBe(true);
  });

  it('handles zero cash payable cleanly', () => {
    const draft = buildGstr3bPaymentReminderDraft({
      ...BASE_WHATSAPP_INPUT,
      lang: 'hi',
      cashPayablePaise: 0,
    });

    expect(draft.valid).toBe(true);
    expect(draft.body).toContain('0.00');
  });

  it('rejects non-integer or negative paise amounts', () => {
    expect(() =>
      buildGstr3bPaymentReminderDraft({
        ...BASE_WHATSAPP_INPUT,
        lang: 'en',
        cashPayablePaise: 125.5,
      })
    ).toThrow(/integer/i);

    expect(() =>
      buildGstr3bPaymentReminderDraft({
        ...BASE_WHATSAPP_INPUT,
        lang: 'en',
        cashPayablePaise: -100,
      })
    ).toThrow(/integer/i);
  });

  it('flags prohibited statutory wording via verifyDraftText', () => {
    const draft = buildGstr3bPaymentReminderDraft({
      ...BASE_WHATSAPP_INPUT,
      lang: 'en',
      clientName: 'Test 18% interest Trader',
    });

    expect(draft.valid).toBe(false);
    expect(draft.errors.length).toBeGreaterThan(0);
    expect(draft.whatsappUrl).toBe('');
  });
});

describe('evaluateGstr3bCockpitState (Lane K)', () => {
  it('computes 20th countdown from rules config, paymentPendingWarning, and ready_to_file gating', () => {
    const clean = DEMO_GSTR3B_SCENARIOS.find((s) => s.key === 'clean_ready_to_file')!;
    const state = evaluateGstr3bCockpitState(clean.run, '2026-12-15', {
      diffs: clean.diffs,
    });

    expect(state.dueDay).toBe(20);
    expect(state.dueDateIso).toBe('2026-12-20');
    expect(state.daysToDueDate).toBe(5);
    expect(state.countdownDays).toBe(5);
    expect(state.isDueSoon).toBe(true);
    expect(state.paymentPendingWarning).toBe(true);
    expect(state.unresolvedBlockingDiffs).toBe(0);
    expect(state.blockingFlags).toHaveLength(0);
    expect(state.canMarkReadyToFile).toBe(true);
  });

  it('blocks ready_to_file when unresolved diffs or blocking flags exist', () => {
    const mismatch = DEMO_GSTR3B_SCENARIOS.find((s) => s.key === 'outward_mismatch')!;
    const state = evaluateGstr3bCockpitState(mismatch.run, '2026-12-10', {
      diffs: mismatch.diffs,
    });

    expect(state.unresolvedBlockingDiffs).toBeGreaterThan(0);
    expect(state.blockingFlags.length).toBeGreaterThan(0);
    expect(state.canMarkReadyToFile).toBe(false);
    expect(state.alertLevel).toBe('critical');
  });

  it('clears paymentPendingWarning once run is marked filed_manually', () => {
    const clean = DEMO_GSTR3B_SCENARIOS.find((s) => s.key === 'clean_ready_to_file')!;
    const filedRun = { ...clean.run, status: 'filed_manually' as const };
    const state = evaluateGstr3bCockpitState(filedRun, '2026-12-15', {
      diffs: [],
    });

    expect(state.paymentPendingWarning).toBe(false);
    expect(state.alertLevel).toBe('filed');
  });
});
