import { describe, it, expect } from 'vitest';
import { deriveClientStatus, calculateUrgencyScore } from '../status';
import type { StatusDerivationInput } from '../types';

describe('Cockpit Status Engine (deriveClientStatus)', () => {
  describe('Branch 1: Exported (Precedence 1)', () => {
    it('returns "Exported" when hasExportedActivePeriod is true', () => {
      const input: StatusDerivationInput = {
        hasExportedActivePeriod: true,
      };
      expect(deriveClientStatus(input)).toBe('Exported');
    });

    it('returns "Exported" even when openCases, rupeesAtRisk, and billsNeedingReview are present', () => {
      const input: StatusDerivationInput = {
        hasExportedActivePeriod: true,
        openCases: 3,
        unmatchedInvoices: 5,
        rupeesAtRisk: 75000,
        billsNeedingReview: 4,
        documentsWaiting: 2,
        hasReconciledRun: true,
      };
      expect(deriveClientStatus(input)).toBe('Exported');
    });
  });

  describe('Branch 2: Issues found (Precedence 2)', () => {
    it('returns "Issues found" when openCases > 0', () => {
      const input: StatusDerivationInput = {
        openCases: 1,
        rupeesAtRisk: 0,
        billsNeedingReview: 0,
        documentsWaiting: 0,
      };
      expect(deriveClientStatus(input)).toBe('Issues found');
    });

    it('returns "Issues found" when unmatchedInvoices > 0', () => {
      const input: StatusDerivationInput = {
        unmatchedInvoices: 2,
        openCases: 0,
        rupeesAtRisk: 0,
        billsNeedingReview: 0,
        documentsWaiting: 0,
      };
      expect(deriveClientStatus(input)).toBe('Issues found');
    });

    it('returns "Issues found" when rupeesAtRisk > 0', () => {
      const input: StatusDerivationInput = {
        rupeesAtRisk: 12500.5,
        openCases: 0,
        unmatchedInvoices: 0,
        billsNeedingReview: 0,
        documentsWaiting: 0,
      };
      expect(deriveClientStatus(input)).toBe('Issues found');
    });

    it('takes precedence over billsNeedingReview and documentsWaiting', () => {
      const input: StatusDerivationInput = {
        rupeesAtRisk: 5000,
        billsNeedingReview: 10,
        documentsWaiting: 5,
      };
      expect(deriveClientStatus(input)).toBe('Issues found');
    });

    it('takes precedence over hasReconciledRun', () => {
      const input: StatusDerivationInput = {
        openCases: 1,
        hasReconciledRun: true,
      };
      expect(deriveClientStatus(input)).toBe('Issues found');
    });
  });

  describe('Branch 3: Needs review (Precedence 3)', () => {
    it('returns "Needs review" when billsNeedingReview > 0 with no issues', () => {
      const input: StatusDerivationInput = {
        billsNeedingReview: 3,
        openCases: 0,
        unmatchedInvoices: 0,
        rupeesAtRisk: 0,
        documentsWaiting: 0,
      };
      expect(deriveClientStatus(input)).toBe('Needs review');
    });

    it('takes precedence over documentsWaiting', () => {
      const input: StatusDerivationInput = {
        billsNeedingReview: 1,
        documentsWaiting: 8,
        openCases: 0,
        rupeesAtRisk: 0,
      };
      expect(deriveClientStatus(input)).toBe('Needs review');
    });

    it('takes precedence over hasReconciledRun', () => {
      const input: StatusDerivationInput = {
        billsNeedingReview: 2,
        hasReconciledRun: true,
        openCases: 0,
        rupeesAtRisk: 0,
      };
      expect(deriveClientStatus(input)).toBe('Needs review');
    });
  });

  describe('Branch 4: Documents waiting (Precedence 4)', () => {
    it('returns "Documents waiting" when documentsWaiting > 0', () => {
      const input: StatusDerivationInput = {
        documentsWaiting: 4,
        billsNeedingReview: 0,
        openCases: 0,
        rupeesAtRisk: 0,
      };
      expect(deriveClientStatus(input)).toBe('Documents waiting');
    });

    it('takes precedence over hasReconciledRun', () => {
      const input: StatusDerivationInput = {
        documentsWaiting: 2,
        hasReconciledRun: true,
        billsNeedingReview: 0,
        openCases: 0,
        rupeesAtRisk: 0,
      };
      expect(deriveClientStatus(input)).toBe('Documents waiting');
    });
  });

  describe('Branch 5: Ready for review (Precedence 5)', () => {
    it('returns "Ready for review" when hasReconciledRun is true and all triage queues are clear', () => {
      const input: StatusDerivationInput = {
        hasReconciledRun: true,
        hasExportedActivePeriod: false,
        openCases: 0,
        unmatchedInvoices: 0,
        rupeesAtRisk: 0,
        billsNeedingReview: 0,
        documentsWaiting: 0,
      };
      expect(deriveClientStatus(input)).toBe('Ready for review');
    });
  });

  describe('Branch 6: No activity yet (Precedence 6)', () => {
    it('returns "No activity yet" for empty object', () => {
      expect(deriveClientStatus({})).toBe('No activity yet');
    });

    it('returns "No activity yet" for null or undefined input', () => {
      expect(deriveClientStatus(null)).toBe('No activity yet');
      expect(deriveClientStatus(undefined)).toBe('No activity yet');
    });

    it('returns "No activity yet" when all counts are explicitly 0', () => {
      const input: StatusDerivationInput = {
        hasExportedActivePeriod: false,
        openCases: 0,
        unmatchedInvoices: 0,
        rupeesAtRisk: 0,
        billsNeedingReview: 0,
        documentsWaiting: 0,
        hasReconciledRun: false,
        totalDocuments: 0,
        totalBills: 0,
        totalRuns: 0,
        totalCases: 0,
      };
      expect(deriveClientStatus(input)).toBe('No activity yet');
    });
  });

  describe('Strict Zero Fake Numbers Rule', () => {
    it('handles negative numbers safely without falsifying status', () => {
      const input: StatusDerivationInput = {
        openCases: -1,
        rupeesAtRisk: -500,
        billsNeedingReview: -2,
        documentsWaiting: -3,
      };
      expect(deriveClientStatus(input)).toBe('No activity yet');
    });
  });

  describe('Exhaustive Precedence State Machine Matrix', () => {
    it('verifies strict precedence ordering across all status tiers', () => {
      // Tier 1 vs Tier 2
      expect(
        deriveClientStatus({
          hasExportedActivePeriod: true,
          openCases: 1,
        })
      ).toBe('Exported');

      // Tier 2 vs Tier 3
      expect(
        deriveClientStatus({
          openCases: 1,
          billsNeedingReview: 5,
        })
      ).toBe('Issues found');

      // Tier 3 vs Tier 4
      expect(
        deriveClientStatus({
          billsNeedingReview: 2,
          documentsWaiting: 10,
        })
      ).toBe('Needs review');

      // Tier 4 vs Tier 5
      expect(
        deriveClientStatus({
          documentsWaiting: 1,
          hasReconciledRun: true,
        })
      ).toBe('Documents waiting');

      // Tier 5 vs Tier 6
      expect(
        deriveClientStatus({
          hasReconciledRun: true,
        })
      ).toBe('Ready for review');

      // Tier 6
      expect(deriveClientStatus({})).toBe('No activity yet');
    });
  });
});

describe('Cockpit Urgency Scoring (calculateUrgencyScore)', () => {
  const refDate = '2026-11-17T00:00:00.000Z';

  it('returns 0 for empty item', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(calculateUrgencyScore(null as any)).toBe(0);
    expect(calculateUrgencyScore({})).toBe(0);
  });

  it('weights rupeesAtRisk proportionally (1 point per ₹1,000)', () => {
    const lowRisk = calculateUrgencyScore({ rupeesAtRisk: 10000 });
    const highRisk = calculateUrgencyScore({ rupeesAtRisk: 50000 });

    expect(lowRisk).toBe(10);
    expect(highRisk).toBe(50);
    expect(highRisk).toBeGreaterThan(lowRisk);
  });

  it('weights openCases heavily (100 points per case)', () => {
    const score = calculateUrgencyScore({ openCases: 2 });
    expect(score).toBe(200);
  });

  it('weights billsNeedingReview (20 points per bill)', () => {
    const score = calculateUrgencyScore({ billsNeedingReview: 3 });
    expect(score).toBe(60);
  });

  it('weights documentsWaiting (5 points per document)', () => {
    const score = calculateUrgencyScore({ documentsWaiting: 4 });
    expect(score).toBe(20);
  });

  describe('Deadline countdown weighting', () => {
    it('assigns emergency score for overdue deadlines', () => {
      // 2 days overdue (Nov 15 vs Nov 17 ref)
      const overdueScore = calculateUrgencyScore({
        nextDeadline: '2026-11-15',
        referenceDate: refDate,
      });
      // 300 base + 2 * 20 = 340
      expect(overdueScore).toBe(340);
    });

    it('assigns high score for deadlines due today', () => {
      const todayScore = calculateUrgencyScore({
        nextDeadline: '2026-11-17',
        referenceDate: refDate,
      });
      expect(todayScore).toBe(250);
    });

    it('assigns tiered scores as deadline approaches', () => {
      const dueIn2Days = calculateUrgencyScore({
        nextDeadline: '2026-11-19',
        referenceDate: refDate,
      });
      const dueIn4Days = calculateUrgencyScore({
        nextDeadline: '2026-11-21',
        referenceDate: refDate,
      });
      const dueIn9Days = calculateUrgencyScore({
        nextDeadline: '2026-11-26',
        referenceDate: refDate,
      });
      const dueIn14Days = calculateUrgencyScore({
        nextDeadline: '2026-12-01',
        referenceDate: refDate,
      });
      const dueIn25Days = calculateUrgencyScore({
        nextDeadline: '2026-12-12',
        referenceDate: refDate,
      });

      expect(dueIn2Days).toBe(150);
      expect(dueIn4Days).toBe(100);
      expect(dueIn9Days).toBe(50);
      expect(dueIn14Days).toBe(20);
      expect(dueIn25Days).toBe(0);

      expect(dueIn2Days).toBeGreaterThan(dueIn4Days);
      expect(dueIn4Days).toBeGreaterThan(dueIn9Days);
      expect(dueIn9Days).toBeGreaterThan(dueIn14Days);
      expect(dueIn14Days).toBeGreaterThan(dueIn25Days);
    });
  });

  it('correctly ranks clients so practitioners see critical action items first', () => {
    const criticalClient = {
      rupeesAtRisk: 34500.5, // 34 pts
      openCases: 2,          // 200 pts
      billsNeedingReview: 1, // 20 pts
      nextDeadline: '2026-11-20', // due in 3 days -> 100 pts
      referenceDate: refDate,
    }; // Total: 354 pts

    const moderateClient = {
      rupeesAtRisk: 0,
      openCases: 0,
      billsNeedingReview: 4, // 80 pts
      nextDeadline: '2026-11-20', // 100 pts
      referenceDate: refDate,
    }; // Total: 180 pts

    const idleClient = {
      rupeesAtRisk: 0,
      openCases: 0,
      billsNeedingReview: 0,
      nextDeadline: '2026-12-20', // > 15 days -> 0 pts
      referenceDate: refDate,
    }; // Total: 0 pts

    const scoreCritical = calculateUrgencyScore(criticalClient);
    const scoreModerate = calculateUrgencyScore(moderateClient);
    const scoreIdle = calculateUrgencyScore(idleClient);

    expect(scoreCritical).toBeGreaterThan(scoreModerate);
    expect(scoreModerate).toBeGreaterThan(scoreIdle);
  });
});
