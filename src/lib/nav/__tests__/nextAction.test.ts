import { describe, it, expect } from 'vitest';
import { FEATURE_REGISTRY } from '../registry';
import {
  getOwnerPrimaryNextAction,
  getStatutoryCountdowns,
  rankNextActions,
  type NextActionClientSnapshot,
} from '../nextAction';
import { buildOnboardingChecklist } from '../checklist';

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('NextAction Engine & Onboarding Checklist', () => {
  it('computes IST statutory countdowns for 11th, 14th, and 20th', () => {
    // 2026-11-10T10:00:00Z -> 15:30 IST on 10 Nov
    const countdown = getStatutoryCountdowns(new Date('2026-11-10T10:00:00Z'));
    expect(countdown.daysToGstr1).toBe(1);
    expect(countdown.daysToGstr2b).toBe(4);
    expect(countdown.daysToGstr3b).toBe(10);
  });

  it('ranks expiring E-Way bills above routine bill review and documents waiting', () => {
    const actions = rankNextActions([
      {
        clientId: 'c1',
        clientName: 'Alpha Traders',
        billsToReview: 2,
        documentsWaiting: 4,
        unreconciledPeriods: 1,
        openCases: 0,
        rupeesAtRisk: 0,
      },
      {
        clientId: 'c2',
        clientName: 'Beta Logistics',
        billsToReview: 0,
        documentsWaiting: 0,
        unreconciledPeriods: 0,
        openCases: 0,
        rupeesAtRisk: 0,
        expiringEwayCount: 1,
      },
    ]);

    expect(actions[0].clientId).toBe('c2');
    expect(actions[0].featureId).toBe('eway-bill-prep');
    expect(actions[0].urgency).toBe('critical');
  });

  it('property-based: always produces strictly non-increasing scores and valid registry featureIds across 200 scenarios', () => {
    const rand = mulberry32(42);
    const validIds = new Set(FEATURE_REGISTRY.map((f) => f.id));

    for (let trial = 0; trial < 200; trial++) {
      const clientCount = 1 + Math.floor(rand() * 5);
      const snapshots: NextActionClientSnapshot[] = Array.from(
        { length: clientCount },
        (_, idx) => ({
          clientId: `client-${idx}`,
          clientName: `Client ${idx}`,
          billsToReview: Math.floor(rand() * 10),
          documentsWaiting: Math.floor(rand() * 6),
          unreconciledPeriods: Math.floor(rand() * 2),
          openCases: Math.floor(rand() * 4),
          rupeesAtRisk: Math.floor(rand() * 100000),
          expiringEwayCount: Math.floor(rand() * 3),
          expiredExtensibleEwayCount: Math.floor(rand() * 2),
          ewayMissingPartBCount: Math.floor(rand() * 3),
          gstr3bBlockersCount: Math.floor(rand() * 4),
          gstr3bPaymentPending: rand() > 0.5,
          gstr2bImported: rand() > 0.5,
        })
      );

      const ranked = rankNextActions(snapshots);
      for (let i = 0; i < ranked.length; i++) {
        expect(validIds.has(ranked[i].featureId)).toBe(true);
        expect(ranked[i].href.startsWith('/app')).toBe(true);
        if (i > 0) {
          expect(ranked[i - 1].score).toBeGreaterThanOrEqual(ranked[i].score);
        }
      }
    }
  });

  it('selects owner primary action in priority order: transport > tax due > upload', () => {
    const transportAction = getOwnerPrimaryNextAction({
      clientId: 'c1',
      pendingEwayPartBCount: 2,
      taxPayablePaise: 500000,
      daysToGstr3b: 2,
      unapprovedBillsCount: 3,
    });
    expect(transportAction.featureId).toBe('portal-eway');

    const taxAction = getOwnerPrimaryNextAction({
      clientId: 'c1',
      pendingEwayPartBCount: 0,
      taxPayablePaise: 500000,
      daysToGstr3b: 4,
      unapprovedBillsCount: 3,
    });
    expect(taxAction.featureId).toBe('portal-tax-summary');

    const uploadAction = getOwnerPrimaryNextAction({
      clientId: 'c1',
      pendingEwayPartBCount: 0,
      taxPayablePaise: 0,
      daysToGstr3b: 15,
      unapprovedBillsCount: 1,
    });
    expect(uploadAction.featureId).toBe('portal-bills');
  });

  it('derives onboarding checklist progress strictly from real data counts', () => {
    const partial = buildOnboardingChecklist({
      clientsCount: 2,
      invitedOwnersCount: 1,
      billsUploadedCount: 5,
      billsReviewedCount: 3,
      gstr2bImportedCount: 0,
      reconRunsCount: 0,
      exportsOr3bCount: 0,
      supplierCasesCount: 0,
      activeClientId: 'c1',
    });

    expect(partial.completedCount).toBe(4);
    expect(partial.totalCount).toBe(8);
    expect(partial.percentComplete).toBe(50);
    expect(partial.steps[4].completed).toBe(false);
    expect(partial.steps[4].href).toBe('/app/clients/c1/gstr2b');
  });
});
