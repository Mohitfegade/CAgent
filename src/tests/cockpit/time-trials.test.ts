import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  computeCapacitySavings,
  DEMO_TIME_TRIALS,
} from '@/lib/cockpit/queries';
import type { TimeTrialItem } from '@/lib/cockpit/types';
import {
  timeTrialInputSchema,
  calculateTrialSavings,
  calculateTrialsSummary,
  clearDemoTimeTrials,
  addDemoTimeTrial,
  type TimeTrial,
} from '@/lib/cockpit/trials';
import {
  recordTimeTrialAction,
  deleteTimeTrialAction,
} from '@/lib/cockpit/trials-actions';

// Mock Next.js server context and auth
let mockRole: 'admin' | 'staff' = 'staff';

vi.mock('next/server', () => ({
  connection: vi.fn(async () => {}),
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

vi.mock('@/lib/env', () => ({
  checkIsDemoMode: vi.fn(() => true),
  env: {
    NEXT_PUBLIC_DEMO_MODE: 'true',
    NODE_ENV: 'test',
    NEXT_PUBLIC_SUPABASE_URL: 'https://placeholder-project.supabase.co',
  },
}));

vi.mock('@/lib/auth/roles', () => ({
  requireFirmRole: vi.fn(async (role: 'admin' | 'staff') => {
    if (role === 'admin' && mockRole !== 'admin') {
      const err = new Error('NEXT_REDIRECT');
      (err as Error & { digest?: string }).digest = 'NEXT_REDIRECT;replace;/app;307';
      throw err;
    }
    return {
      user: {
        id: '00000000-0000-4000-8000-000000000001',
        email: 'ca.auditor@mock.firm.in',
      },
      firm: {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Audit & Associates CA',
        role: mockRole,
      },
    };
  }),
}));

describe('Time Trials & Empirical Capacity Claims Rule', () => {
  beforeEach(() => {
    clearDemoTimeTrials();
    mockRole = 'staff';
    vi.clearAllMocks();
  });

  // =========================================================================
  // 1. Capacity Claims Rule: Zero Claims When Trials = 0
  // =========================================================================

  describe('Capacity claims when trials = 0', () => {
    it('returns null for computeCapacitySavings when trials array is empty', () => {
      const result = computeCapacitySavings([]);
      expect(result).toBeNull();
    });

    it('returns null when trials is null or undefined (zero capacity claims)', () => {
      expect(computeCapacitySavings(null as unknown as Parameters<typeof computeCapacitySavings>[0])).toBeNull();
      expect(computeCapacitySavings(undefined as unknown as Parameters<typeof computeCapacitySavings>[0])).toBeNull();
    });

    it('calculateTrialsSummary returns zero metrics and empty banner text when trials = 0', () => {
      const summary = calculateTrialsSummary([]);
      expect(summary.totalTrials).toBe(0);
      expect(summary.totalBillsCount).toBe(0);
      expect(summary.avgManualMinutes).toBe(0);
      expect(summary.avgPlatformMinutes).toBe(0);
      expect(summary.reductionPercentage).toBe(0);
      expect(summary.formattedMetricText).toBe(
        'No time trials recorded yet. Enter a batch below to establish your practice benchmark.'
      );
      // Strictly no unmeasured benchmark numbers (never claims 75%, 99.8%, 10x, etc.)
      expect(summary.formattedMetricText).not.toContain('%');
      expect(summary.formattedMetricText).not.toContain('faster');
    });
  });

  // =========================================================================
  // 2. Capacity Claims Rule: Mathematical Precision for N = 1, 3, 10
  // =========================================================================

  describe('Capacity claims when trials = 1', () => {
    const singleTrial: TimeTrial = {
      id: 'tt-test-01',
      firmId: '11111111-1111-4111-8111-111111111111',
      userId: 'u1',
      batchLabel: 'Single Batch Pilot',
      billsCount: 50,
      manualMinutes: 120,
      platformMinutes: 30,
      createdAt: '2026-11-01T10:00:00.000Z',
    };

    it('proves exact mathematical computation for 1 trial: 75% reduction and singular label', () => {
      const result = computeCapacitySavings([singleTrial as unknown as TimeTrialItem]);

      expect(result).not.toBeNull();
      expect(result?.hasTrials).toBe(true);
      if (result && result.hasTrials) {
        expect(result.trialsCount).toBe(1);
        expect(result.totalBills).toBe(50);
        expect(result.totalManualMinutes).toBe(120);
        expect(result.totalPlatformMinutes).toBe(30);
        expect(result.savedMinutes).toBe(90);
        // (120 - 30) / 120 = 75%
        expect(result.averageReductionPercent).toBe(75);
        expect(result.label).toBe('based on 1 trial');
      }
    });

    it('calculateTrialsSummary formats singular "1 trial"', () => {
      const summary = calculateTrialsSummary([singleTrial]);
      expect(summary.totalTrials).toBe(1);
      expect(summary.reductionPercentage).toBe(75);
      expect(summary.formattedMetricText).toContain('based on 1 trial');
      expect(summary.formattedMetricText).not.toContain('1 trials');
    });
  });

  describe('Capacity claims when trials = 3', () => {
    const threeTrials: TimeTrialItem[] = [
      {
        id: 'tt-1',
        firmId: 'f1',
        billsCount: 45,
        manualMinutes: 180,
        platformMinutes: 25,
        createdAt: '2026-11-01T10:00:00Z',
      },
      {
        id: 'tt-2',
        firmId: 'f1',
        billsCount: 80,
        manualMinutes: 320,
        platformMinutes: 40,
        createdAt: '2026-11-05T14:30:00Z',
      },
      {
        id: 'tt-3',
        firmId: 'f1',
        billsCount: 30,
        manualMinutes: 120,
        platformMinutes: 18,
        createdAt: '2026-10-12T16:00:00Z',
      },
    ];

    it('proves exact mathematical computation for 3 trials and plural label', () => {
      const result = computeCapacitySavings(threeTrials);

      expect(result).not.toBeNull();
      if (result && result.hasTrials) {
        expect(result.trialsCount).toBe(3);
        expect(result.totalBills).toBe(45 + 80 + 30); // 155
        expect(result.totalManualMinutes).toBe(180 + 320 + 120); // 620
        expect(result.totalPlatformMinutes).toBe(25 + 40 + 18); // 83
        expect(result.savedMinutes).toBe(620 - 83); // 537

        // ((620 - 83) / 620) * 100 = 86.61% -> rounded to 87%
        const expectedPercent = Math.round(((620 - 83) / 620) * 100);
        expect(result.averageReductionPercent).toBe(expectedPercent);
        expect(result.averageReductionPercent).toBe(87);
        expect(result.label).toBe('based on 3 trials');
      }
    });

    it('matches DEMO_TIME_TRIALS calculations exactly', () => {
      const result = computeCapacitySavings(DEMO_TIME_TRIALS);
      expect(result).not.toBeNull();
      if (result && result.hasTrials) {
        expect(result.trialsCount).toBe(3);
        expect(result.totalBills).toBe(155);
        expect(result.label).toBe('based on 3 trials');
      }
    });
  });

  describe('Capacity claims when trials = 10', () => {
    it('proves exact arithmetic across 10 varied empirical trial batches', () => {
      const tenTrials: TimeTrialItem[] = [
        { id: '1', firmId: 'f1', billsCount: 20, manualMinutes: 60, platformMinutes: 10, createdAt: '2026-11-01' },
        { id: '2', firmId: 'f1', billsCount: 35, manualMinutes: 100, platformMinutes: 15, createdAt: '2026-11-02' },
        { id: '3', firmId: 'f1', billsCount: 50, manualMinutes: 150, platformMinutes: 20, createdAt: '2026-11-03' },
        { id: '4', firmId: 'f1', billsCount: 15, manualMinutes: 45, platformMinutes: 8, createdAt: '2026-11-04' },
        { id: '5', firmId: 'f1', billsCount: 80, manualMinutes: 240, platformMinutes: 30, createdAt: '2026-11-05' },
        { id: '6', firmId: 'f1', billsCount: 40, manualMinutes: 120, platformMinutes: 18, createdAt: '2026-11-06' },
        { id: '7', firmId: 'f1', billsCount: 65, manualMinutes: 195, platformMinutes: 25, createdAt: '2026-11-07' },
        { id: '8', firmId: 'f1', billsCount: 90, manualMinutes: 270, platformMinutes: 35, createdAt: '2026-11-08' },
        { id: '9', firmId: 'f1', billsCount: 25, manualMinutes: 75, platformMinutes: 12, createdAt: '2026-11-09' },
        { id: '10', firmId: 'f1', billsCount: 110, manualMinutes: 330, platformMinutes: 45, createdAt: '2026-11-10' },
      ];

      const expectedBills = tenTrials.reduce((s, t) => s + t.billsCount, 0); // 530
      const expectedManual = tenTrials.reduce((s, t) => s + t.manualMinutes, 0); // 1585
      const expectedPlatform = tenTrials.reduce((s, t) => s + t.platformMinutes, 0); // 218
      const expectedSaved = expectedManual - expectedPlatform; // 1367
      const expectedReduction = Math.round((expectedSaved / expectedManual) * 100); // 86%

      const result = computeCapacitySavings(tenTrials);
      expect(result).not.toBeNull();
      if (result && result.hasTrials) {
        expect(result.trialsCount).toBe(10);
        expect(result.totalBills).toBe(expectedBills);
        expect(result.totalManualMinutes).toBe(expectedManual);
        expect(result.totalPlatformMinutes).toBe(expectedPlatform);
        expect(result.savedMinutes).toBe(expectedSaved);
        expect(result.averageReductionPercent).toBe(expectedReduction);
        expect(result.label).toBe('based on 10 trials');
      }
    });

    it('handles snake_case database row columns (bills_count, manual_minutes, platform_minutes)', () => {
      const snakeTrials: TimeTrialItem[] = Array.from({ length: 10 }, (_, i) => ({
        id: `t-${i}`,
        firmId: 'f1',
        billsCount: 0,
        manualMinutes: 0,
        platformMinutes: 0,
        bills_count: 20,
        manual_minutes: 60,
        platform_minutes: 10,
        createdAt: '2026-11-01',
      }));

      const result = computeCapacitySavings(snakeTrials);
      expect(result).not.toBeNull();
      if (result && result.hasTrials) {
        expect(result.trialsCount).toBe(10);
        expect(result.totalBills).toBe(200);
        expect(result.totalManualMinutes).toBe(600);
        expect(result.totalPlatformMinutes).toBe(100);
        expect(result.label).toBe('based on 10 trials');
      }
    });
  });

  // =========================================================================
  // 3. Mathematical Edge Cases
  // =========================================================================

  describe('Capacity mathematical edge cases', () => {
    it('returns 0% reduction when manual minutes is 0 without dividing by zero', () => {
      const trial: TimeTrialItem = {
        id: 'tt-zero',
        firmId: 'f1',
        billsCount: 10,
        manualMinutes: 0,
        platformMinutes: 5,
        createdAt: '2026-11-01',
      };
      const result = computeCapacitySavings([trial]);
      expect(result).not.toBeNull();
      if (result && result.hasTrials) {
        expect(result.averageReductionPercent).toBe(0);
      }
    });

    it('calculateTrialSavings handles platform time taking longer than manual time safely', () => {
      expect(calculateTrialSavings(60, 90)).toBe(0);
      expect(calculateTrialSavings(0, 30)).toBe(0);
      expect(calculateTrialSavings(60, 30)).toBe(50);
    });
  });

  // =========================================================================
  // 4. Time Trial Validation Rules (timeTrialInputSchema)
  // =========================================================================

  describe('timeTrialInputSchema validation rules', () => {
    it('accepts valid input with all required and optional fields', () => {
      const valid = {
        batchLabel: 'November Inward Batch 1',
        billsCount: 45,
        manualMinutes: 180,
        platformMinutes: 25,
        clientId: 'c1000000-0000-4000-a000-000000000001',
        notes: 'Verified against physical vouchers',
      };
      const parsed = timeTrialInputSchema.safeParse(valid);
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.batchLabel).toBe('November Inward Batch 1');
        expect(parsed.data.billsCount).toBe(45);
        expect(parsed.data.manualMinutes).toBe(180);
        expect(parsed.data.platformMinutes).toBe(25);
        expect(parsed.data.clientId).toBe('c1000000-0000-4000-a000-000000000001');
      }
    });

    it('coerces string numbers correctly for form submission compatibility', () => {
      const input = {
        batchLabel: 'Batch Coerce Test',
        billsCount: '30',
        manualMinutes: '120.5',
        platformMinutes: '15.5',
      };
      const parsed = timeTrialInputSchema.safeParse(input);
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.billsCount).toBe(30);
        expect(parsed.data.manualMinutes).toBe(120.5);
        expect(parsed.data.platformMinutes).toBe(15.5);
      }
    });

    it('rejects empty, whitespace-only, or missing batchLabel', () => {
      expect(timeTrialInputSchema.safeParse({ billsCount: 10, manualMinutes: 10, platformMinutes: 5 }).success).toBe(false);
      expect(timeTrialInputSchema.safeParse({ batchLabel: '', billsCount: 10, manualMinutes: 10, platformMinutes: 5 }).success).toBe(false);
      expect(timeTrialInputSchema.safeParse({ batchLabel: '   ', billsCount: 10, manualMinutes: 10, platformMinutes: 5 }).success).toBe(false);
    });

    it('rejects batchLabel longer than 255 characters', () => {
      const longLabel = 'A'.repeat(256);
      const parsed = timeTrialInputSchema.safeParse({
        batchLabel: longLabel,
        billsCount: 10,
        manualMinutes: 10,
        platformMinutes: 5,
      });
      expect(parsed.success).toBe(false);
    });

    it('rejects billsCount <= 0, non-integers, and NaN', () => {
      expect(timeTrialInputSchema.safeParse({ batchLabel: 'B', billsCount: 0, manualMinutes: 10, platformMinutes: 5 }).success).toBe(false);
      expect(timeTrialInputSchema.safeParse({ batchLabel: 'B', billsCount: -5, manualMinutes: 10, platformMinutes: 5 }).success).toBe(false);
      expect(timeTrialInputSchema.safeParse({ batchLabel: 'B', billsCount: 12.5, manualMinutes: 10, platformMinutes: 5 }).success).toBe(false);
      expect(timeTrialInputSchema.safeParse({ batchLabel: 'B', billsCount: 'abc', manualMinutes: 10, platformMinutes: 5 }).success).toBe(false);
    });

    it('rejects negative manualMinutes or platformMinutes', () => {
      expect(timeTrialInputSchema.safeParse({ batchLabel: 'B', billsCount: 10, manualMinutes: -1, platformMinutes: 5 }).success).toBe(false);
      expect(timeTrialInputSchema.safeParse({ batchLabel: 'B', billsCount: 10, manualMinutes: 10, platformMinutes: -2 }).success).toBe(false);
    });

    it('validates clientId: accepts valid UUID, rejects malformed UUID, transforms empty string to undefined', () => {
      // Valid UUID
      const validUuid = timeTrialInputSchema.safeParse({
        batchLabel: 'B',
        billsCount: 10,
        manualMinutes: 10,
        platformMinutes: 5,
        clientId: 'c1000000-0000-4000-a000-000000000001',
      });
      expect(validUuid.success).toBe(true);

      // Malformed UUID
      const invalidUuid = timeTrialInputSchema.safeParse({
        batchLabel: 'B',
        billsCount: 10,
        manualMinutes: 10,
        platformMinutes: 5,
        clientId: 'not-a-uuid-1234',
      });
      expect(invalidUuid.success).toBe(false);

      // Empty string transformed to undefined
      const emptyClientId = timeTrialInputSchema.safeParse({
        batchLabel: 'B',
        billsCount: 10,
        manualMinutes: 10,
        platformMinutes: 5,
        clientId: '',
      });
      expect(emptyClientId.success).toBe(true);
      if (emptyClientId.success) {
        expect(emptyClientId.data.clientId).toBeUndefined();
      }
    });

    it('validates notes: rejects notes exceeding 1000 characters', () => {
      const longNotes = 'X'.repeat(1001);
      const parsed = timeTrialInputSchema.safeParse({
        batchLabel: 'B',
        billsCount: 10,
        manualMinutes: 10,
        platformMinutes: 5,
        notes: longNotes,
      });
      expect(parsed.success).toBe(false);
    });
  });

  // =========================================================================
  // 5. Time Trial Record Actions & Server Flow
  // =========================================================================

  describe('recordTimeTrialAction server action', () => {
    it('returns error when validation fails', async () => {
      const invalidInput = {
        batchLabel: '',
        billsCount: -1,
        manualMinutes: -10,
        platformMinutes: 5,
      };

      const result = await recordTimeTrialAction(invalidInput);
      expect(result.success).toBe(false);
      expect(result.fieldErrors).toBeDefined();
    });

    it('successfully records a trial in demo mode and returns created record', async () => {
      const validInput = {
        batchLabel: 'March 2026 Batch Record Action',
        billsCount: 60,
        manualMinutes: 200,
        platformMinutes: 25,
        clientId: 'c1000000-0000-4000-a000-000000000001',
        notes: 'Staff testing action',
      };

      const result = await recordTimeTrialAction(validInput);
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.batchLabel).toBe('March 2026 Batch Record Action');
      expect(result.data?.billsCount).toBe(60);
      expect(result.data?.manualMinutes).toBe(200);
      expect(result.data?.platformMinutes).toBe(25);
    });

    it('accepts FormData instance as input', async () => {
      const formData = new FormData();
      formData.append('batchLabel', 'FormData Batch');
      formData.append('billsCount', '25');
      formData.append('manualMinutes', '90');
      formData.append('platformMinutes', '15');

      const result = await recordTimeTrialAction(formData);
      expect(result.success).toBe(true);
      expect(result.data?.batchLabel).toBe('FormData Batch');
      expect(result.data?.billsCount).toBe(25);
    });
  });

  describe('deleteTimeTrialAction role enforcement', () => {
    it('fails/redirects when non-admin staff attempts to delete a trial', async () => {
      mockRole = 'staff';
      const trial: TimeTrial = {
        id: 'tt-to-delete',
        firmId: '11111111-1111-4111-8111-111111111111',
        userId: 'u1',
        batchLabel: 'Delete Test',
        billsCount: 10,
        manualMinutes: 30,
        platformMinutes: 5,
        createdAt: '2026-11-01',
      };
      addDemoTimeTrial(trial);

      // deleteTimeTrialAction should reject staff role
      await expect(deleteTimeTrialAction('tt-to-delete')).rejects.toThrow();
    });

    it('succeeds when firm admin deletes a trial', async () => {
      mockRole = 'admin';
      const trial: TimeTrial = {
        id: 'tt-admin-delete',
        firmId: '11111111-1111-4111-8111-111111111111',
        userId: 'u1',
        batchLabel: 'Admin Delete Test',
        billsCount: 15,
        manualMinutes: 45,
        platformMinutes: 8,
        createdAt: '2026-11-01',
      };
      addDemoTimeTrial(trial);

      const result = await deleteTimeTrialAction('tt-admin-delete');
      expect(result.success).toBe(true);
    });
  });
});
