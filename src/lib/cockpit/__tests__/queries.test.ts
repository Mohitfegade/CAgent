import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  computeCapacitySavings,
  calculateDeadlineCountdowns,
  getFirmCockpitOverview,
  getTimeTrials,
  DEMO_TIME_TRIALS,
} from '../queries';
import { DEMO_FIRM_ID, withDemoTimeout } from '@/lib/auth/dev-mock';
import type { TimeTrialItem } from '../types';

describe('Cockpit Queries & Capacity Metrics Engine', () => {
  const originalEnv = { ...process.env };

  function setEnv(key: string, value?: string) {
    const envRecord = process.env as Record<string, string | undefined>;
    if (value === undefined) {
      delete envRecord[key];
    } else {
      envRecord[key] = value;
    }
  }

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv };
    setEnv('NODE_ENV', 'development');
    setEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.resetModules();
  });

  describe('Capacity Savings Math (computeCapacitySavings)', () => {
    it('proves null when trials=0 (zero fictitious benchmarks rule)', () => {
      expect(computeCapacitySavings([])).toBeNull();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect(computeCapacitySavings(null as any)).toBeNull();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect(computeCapacitySavings(undefined as any)).toBeNull();
    });

    it('computes exact math for a single trial with singular label', () => {
      const trials: TimeTrialItem[] = [
        {
          id: 'tt-1',
          firmId: 'f1',
          billsCount: 50,
          manualMinutes: 200,
          platformMinutes: 30,
          createdAt: '2026-11-01T00:00:00.000Z',
        },
      ];

      const result = computeCapacitySavings(trials);
      expect(result).not.toBeNull();
      expect(result).toEqual({
        hasTrials: true,
        trialsCount: 1,
        totalBills: 50,
        totalManualMinutes: 200,
        totalPlatformMinutes: 30,
        savedMinutes: 170,
        averageReductionPercent: 85, // ((200 - 30) / 200) * 100 = 85%
        label: 'based on 1 trial',
      });
    });

    it('computes exact math for multiple trials with plural label', () => {
      const result = computeCapacitySavings(DEMO_TIME_TRIALS);
      expect(result).not.toBeNull();

      // DEMO_TIME_TRIALS:
      // Trial 1: bills=45, manual=180, platform=25
      // Trial 2: bills=80, manual=320, platform=40
      // Trial 3: bills=30, manual=120, platform=18
      // Sums: bills=155, manual=620, platform=83
      // Saved: 620 - 83 = 537
      // Reduction: round((537 / 620) * 100) = round(86.61) = 87%
      expect(result?.totalBills).toBe(155);
      expect(result?.totalManualMinutes).toBe(620);
      expect(result?.totalPlatformMinutes).toBe(83);
      expect(result?.savedMinutes).toBe(537);
      expect(result?.averageReductionPercent).toBe(87);
      expect(result?.trialsCount).toBe(3);
      expect(result?.label).toBe('based on 3 trials');
    });

    it('handles direct DB snake_case columns seamlessly', () => {
      const trials: TimeTrialItem[] = [
        {
          id: 'tt-db-1',
          firmId: 'f1',
          billsCount: 0,
          manualMinutes: 0,
          platformMinutes: 0,
          bills_count: 40,
          manual_minutes: 100,
          platform_minutes: 20,
          createdAt: '2026-11-01T00:00:00.000Z',
        },
      ];

      const result = computeCapacitySavings(trials);
      expect(result?.totalBills).toBe(40);
      expect(result?.totalManualMinutes).toBe(100);
      expect(result?.totalPlatformMinutes).toBe(20);
      expect(result?.savedMinutes).toBe(80);
      expect(result?.averageReductionPercent).toBe(80);
    });

    it('prevents division by zero when totalManualMinutes is 0', () => {
      const trials: TimeTrialItem[] = [
        {
          id: 'tt-zero',
          firmId: 'f1',
          billsCount: 10,
          manualMinutes: 0,
          platformMinutes: 0,
          createdAt: '2026-11-01T00:00:00.000Z',
        },
      ];

      const result = computeCapacitySavings(trials);
      expect(result?.averageReductionPercent).toBe(0);
      expect(result?.savedMinutes).toBe(0);
    });
  });

  describe('Deadline Countdown Calculations (calculateDeadlineCountdowns)', () => {
    it('computes days before 14th (GSTR-2B) and before 20th (GSTR-3B)', () => {
      // 10 Nov 2026
      const { daysToNextGstr2b, daysToNextGstr3b } =
        calculateDeadlineCountdowns('2026-11-10T10:00:00.000Z');

      expect(daysToNextGstr2b).toBe(4);  // Nov 10 to Nov 14
      expect(daysToNextGstr3b).toBe(10); // Nov 10 to Nov 20
    });

    it('identifies GSTR-2B due today on the 14th', () => {
      // 14 Nov 2026
      const { daysToNextGstr2b, daysToNextGstr3b } =
        calculateDeadlineCountdowns('2026-11-14T08:00:00.000Z');

      expect(daysToNextGstr2b).toBe(0); // Due today!
      expect(daysToNextGstr3b).toBe(6); // Nov 14 to Nov 20
    });

    it('rolls GSTR-2B to next month after the 14th', () => {
      // 17 Nov 2026
      const { daysToNextGstr2b, daysToNextGstr3b } =
        calculateDeadlineCountdowns('2026-11-17T09:00:00.000Z');

      // Nov 17 to Dec 14: 13 days left in Nov + 14 days in Dec = 27 days
      expect(daysToNextGstr2b).toBe(27);
      // Nov 17 to Nov 20: 3 days
      expect(daysToNextGstr3b).toBe(3);
    });

    it('identifies GSTR-3B due today on the 20th', () => {
      // 20 Nov 2026
      const { daysToNextGstr2b, daysToNextGstr3b } =
        calculateDeadlineCountdowns('2026-11-20T12:00:00.000Z');

      expect(daysToNextGstr3b).toBe(0); // Due today!
      expect(daysToNextGstr2b).toBe(24); // Nov 20 to Dec 14: 10 + 14 = 24
    });

    it('rolls GSTR-3B to next month after the 20th', () => {
      // 21 Nov 2026
      const { daysToNextGstr2b, daysToNextGstr3b } =
        calculateDeadlineCountdowns('2026-11-21T15:00:00.000Z');

      // Nov 21 to Dec 20: 9 days left in Nov + 20 days in Dec = 29 days
      expect(daysToNextGstr3b).toBe(29);
      expect(daysToNextGstr2b).toBe(23);
    });
  });

  describe('Demo Mode Timeout Bounds (withDemoTimeout)', () => {
    it('returns fast resolving promise without triggering timeout', async () => {
      const fastPromise = new Promise<string>((resolve) => {
        setTimeout(() => resolve('fast-success'), 20);
      });

      const res = await withDemoTimeout(fastPromise, 'fallback', 500);
      expect(res).toBe('fast-success');
    });

    it('returns fallback when operation exceeds timeout bound', async () => {
      const hangingPromise = new Promise<string>(() => {
        // Stalls indefinitely
      });

      const res = await withDemoTimeout(hangingPromise, 'fallback-triggered', 50);
      expect(res).toBe('fallback-triggered');
    });

    it('throws error when demo mode is not enabled', async () => {
      setEnv('NEXT_PUBLIC_DEMO_MODE', 'false');

      const fastPromise = Promise.resolve('data');
      await expect(withDemoTimeout(fastPromise, 'fallback', 100)).rejects.toThrow(
        /Demo mode is not enabled/
      );
    });
  });

  describe('getFirmCockpitOverview in Demo Mode', () => {
    it('returns 12 clients, all with valid statutory statuses and proven metrics', async () => {
      const overview = await getFirmCockpitOverview(
        DEMO_FIRM_ID,
        undefined,
        '2026-11-17T00:00:00.000Z'
      );

      expect(overview).toBeDefined();
      expect(overview.clients).toHaveLength(12);

      // Verify all statuses are valid ClientCockpitStatus values
      const validStatuses = new Set([
        'No activity yet',
        'Documents waiting',
        'Needs review',
        'Issues found',
        'Ready for review',
        'Exported',
      ]);

      for (const client of overview.clients) {
        expect(validStatuses.has(client.status)).toBe(true);
        expect(client.urgencyScore).toBeGreaterThanOrEqual(0);
      }

      // Prove Zero Fake Numbers:
      // Summary totals must match exact row aggregates
      const expectedRupeesAtRisk = overview.clients.reduce(
        (sum, c) => sum + c.rupeesAtRisk,
        0
      );
      const expectedBillsAwaitingReview = overview.clients.reduce(
        (sum, c) => sum + c.billsNeedingReview,
        0
      );

      expect(overview.summary.totalRupeesAtRisk).toBe(expectedRupeesAtRisk);
      expect(overview.summary.billsAwaitingReview).toBe(expectedBillsAwaitingReview);
      expect(overview.summary.activeClientsCount).toBe(12);
      expect(overview.summary.daysToNextGstr2b).toBe(27);
      expect(overview.summary.daysToNextGstr3b).toBe(3);

      // Verify sorting: highest urgency score first
      for (let i = 0; i < overview.clients.length - 1; i++) {
        expect(overview.clients[i].urgencyScore).toBeGreaterThanOrEqual(
          overview.clients[i + 1].urgencyScore
        );
      }

      // Capacity savings match DEMO_TIME_TRIALS
      expect(overview.capacitySavings).not.toBeNull();
      expect(overview.capacitySavings?.trialsCount).toBe(3);
      expect(overview.capacitySavings?.savedMinutes).toBe(537);
    });
  });

  describe('getTimeTrials in Demo Mode', () => {
    it('returns demo time trials for DEMO_FIRM_ID', async () => {
      const trials = await getTimeTrials(DEMO_FIRM_ID);
      expect(trials).toHaveLength(3);
      expect(trials[0].id).toBe('tt-demo-001');
      expect(trials[0].billsCount).toBe(45);
    });

    it('returns empty array for an unknown firm ID', async () => {
      const trials = await getTimeTrials('unknown-firm-0000');
      expect(trials).toEqual([]);
    });
  });
});
