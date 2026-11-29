import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  timeTrialInputSchema,
  calculateTrialSavings,
  calculateTrialsSummary,
  clearDemoTimeTrials,
  getDemoTimeTrials,
  addDemoTimeTrial,
  type TimeTrial,
} from '../trials';
import {
  recordTimeTrialAction,
  deleteTimeTrialAction,
  listTimeTrials,
} from '../trials-actions';
import * as devMock from '@/lib/auth/dev-mock';

// Track role for role enforcement tests
let mockUserRole: 'admin' | 'staff' = 'staff';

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
  },
}));

vi.mock('@/lib/auth/roles', () => ({
  requireFirmRole: vi.fn(async (role: 'admin' | 'staff') => {
    if (role === 'admin' && mockUserRole !== 'admin') {
      const err = new Error('NEXT_REDIRECT');
      (err as Error & { digest?: string }).digest = 'NEXT_REDIRECT;replace;/app;307';
      throw err;
    }
    return {
      user: {
        id: '00000000-0000-4000-8000-000000000001',
        email: 'accountant@sharma.in',
      },
      firm: {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Sharma & Associates',
        role: mockUserRole,
      },
      clients: [],
      home: '/app',
    };
  }),
}));

describe('Time Trials Cockpit', () => {
  beforeEach(() => {
    mockUserRole = 'staff';
    clearDemoTimeTrials();
    vi.clearAllMocks();
  });

  describe('Zod Validation (timeTrialInputSchema)', () => {
    it('accepts a valid trial input with all fields', () => {
      const input = {
        batchLabel: 'April Purchase Bills Batch 1',
        billsCount: 50,
        manualMinutes: 60,
        platformMinutes: 15,
        clientId: '22222222-2222-4222-8222-222222222222',
        notes: 'Includes handwritten vendor bills',
      };
      const result = timeTrialInputSchema.safeParse(input);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.batchLabel).toBe('April Purchase Bills Batch 1');
        expect(result.data.billsCount).toBe(50);
        expect(result.data.manualMinutes).toBe(60);
        expect(result.data.platformMinutes).toBe(15);
        expect(result.data.clientId).toBe('22222222-2222-4222-8222-222222222222');
        expect(result.data.notes).toBe('Includes handwritten vendor bills');
      }
    });

    it('accepts valid input with optional fields omitted', () => {
      const input = {
        batchLabel: 'May Purchase Bills',
        billsCount: '30',
        manualMinutes: '45.5',
        platformMinutes: '10',
      };
      const result = timeTrialInputSchema.safeParse(input);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.billsCount).toBe(30);
        expect(result.data.manualMinutes).toBe(45.5);
        expect(result.data.platformMinutes).toBe(10);
        expect(result.data.clientId).toBeUndefined();
        expect(result.data.notes).toBeUndefined();
      }
    });

    it('rejects empty or whitespace-only batchLabel', () => {
      const result1 = timeTrialInputSchema.safeParse({
        batchLabel: '',
        billsCount: 10,
        manualMinutes: 20,
        platformMinutes: 5,
      });
      expect(result1.success).toBe(false);

      const result2 = timeTrialInputSchema.safeParse({
        batchLabel: '   ',
        billsCount: 10,
        manualMinutes: 20,
        platformMinutes: 5,
      });
      expect(result2.success).toBe(false);
    });

    it('rejects non-positive billsCount (zero or negative)', () => {
      const resultZero = timeTrialInputSchema.safeParse({
        batchLabel: 'Batch Zero',
        billsCount: 0,
        manualMinutes: 20,
        platformMinutes: 5,
      });
      expect(resultZero.success).toBe(false);

      const resultNeg = timeTrialInputSchema.safeParse({
        batchLabel: 'Batch Negative',
        billsCount: -5,
        manualMinutes: 20,
        platformMinutes: 5,
      });
      expect(resultNeg.success).toBe(false);
    });

    it('rejects negative manualMinutes or platformMinutes', () => {
      const resultManualNeg = timeTrialInputSchema.safeParse({
        batchLabel: 'Batch Neg Manual',
        billsCount: 10,
        manualMinutes: -1,
        platformMinutes: 5,
      });
      expect(resultManualNeg.success).toBe(false);

      const resultPlatNeg = timeTrialInputSchema.safeParse({
        batchLabel: 'Batch Neg Platform',
        billsCount: 10,
        manualMinutes: 20,
        platformMinutes: -0.5,
      });
      expect(resultPlatNeg.success).toBe(false);
    });

    it('rejects invalid clientId format if provided', () => {
      const resultInvalidUuid = timeTrialInputSchema.safeParse({
        batchLabel: 'Batch Invalid Client',
        billsCount: 10,
        manualMinutes: 20,
        platformMinutes: 5,
        clientId: 'not-a-valid-uuid',
      });
      expect(resultInvalidUuid.success).toBe(false);
    });
  });

  describe('Computation Functions', () => {
    describe('calculateTrialSavings', () => {
      it('calculates savings percentage correctly', () => {
        expect(calculateTrialSavings(60, 15)).toBe(75);
        expect(calculateTrialSavings(100, 20)).toBe(80);
        expect(calculateTrialSavings(50, 12.5)).toBe(75);
      });

      it('returns 0 when manual minutes is 0 or negative', () => {
        expect(calculateTrialSavings(0, 10)).toBe(0);
        expect(calculateTrialSavings(-10, 5)).toBe(0);
      });

      it('returns 0 when platform minutes is greater than or equal to manual minutes', () => {
        expect(calculateTrialSavings(30, 30)).toBe(0);
        expect(calculateTrialSavings(20, 25)).toBe(0);
      });
    });

    describe('calculateTrialsSummary', () => {
      it('handles 0 trials with explicit benchmark placeholder message', () => {
        const summary = calculateTrialsSummary([]);
        expect(summary.totalTrials).toBe(0);
        expect(summary.totalBillsCount).toBe(0);
        expect(summary.avgManualMinutes).toBe(0);
        expect(summary.avgPlatformMinutes).toBe(0);
        expect(summary.reductionPercentage).toBe(0);
        expect(summary.formattedMetricText).toBe(
          'No time trials recorded yet. Enter a batch below to establish your practice benchmark.'
        );
      });

      it('calculates metrics for 1 trial with singular trial wording', () => {
        const trials: TimeTrial[] = [
          {
            id: 'trial-1',
            firmId: '11111111-1111-4111-8111-111111111111',
            userId: '00000000-0000-4000-8000-000000000001',
            batchLabel: 'April Purchase Bills',
            billsCount: 50,
            manualMinutes: 60,
            platformMinutes: 15,
            createdAt: '2026-04-10T10:00:00Z',
          },
        ];

        const summary = calculateTrialsSummary(trials);
        expect(summary.totalTrials).toBe(1);
        expect(summary.totalBillsCount).toBe(50);
        expect(summary.avgManualMinutes).toBe(60);
        expect(summary.avgPlatformMinutes).toBe(15);
        expect(summary.reductionPercentage).toBe(75);
        expect(summary.formattedMetricText).toBe(
          'Average review time reduced by 75% (from 60 min to 15 min per batch) — based on 1 trial.'
        );
      });

      it('calculates metrics across multiple trials with plural trials wording', () => {
        const trials: TimeTrial[] = [
          {
            id: 'trial-1',
            firmId: '11111111-1111-4111-8111-111111111111',
            userId: '00000000-0000-4000-8000-000000000001',
            batchLabel: 'Batch 1',
            billsCount: 50,
            manualMinutes: 60,
            platformMinutes: 15,
            createdAt: '2026-04-10T10:00:00Z',
          },
          {
            id: 'trial-2',
            firmId: '11111111-1111-4111-8111-111111111111',
            userId: '00000000-0000-4000-8000-000000000001',
            batchLabel: 'Batch 2',
            billsCount: 30,
            manualMinutes: 40,
            platformMinutes: 10,
            createdAt: '2026-04-11T10:00:00Z',
          },
        ];

        const summary = calculateTrialsSummary(trials);
        expect(summary.totalTrials).toBe(2);
        expect(summary.totalBillsCount).toBe(80);
        expect(summary.avgManualMinutes).toBe(50);
        expect(summary.avgPlatformMinutes).toBe(12.5);
        expect(summary.reductionPercentage).toBe(75);
        expect(summary.formattedMetricText).toBe(
          'Average review time reduced by 75% (from 50 min to 12.5 min per batch) — based on 2 trials.'
        );
      });

      it('excludes soft-deleted trials from benchmark summary', () => {
        const trials: TimeTrial[] = [
          {
            id: 'trial-active',
            firmId: '11111111-1111-4111-8111-111111111111',
            userId: '00000000-0000-4000-8000-000000000001',
            batchLabel: 'Active Batch',
            billsCount: 40,
            manualMinutes: 60,
            platformMinutes: 20,
            createdAt: '2026-04-10T10:00:00Z',
            deletedAt: null,
          },
          {
            id: 'trial-deleted',
            firmId: '11111111-1111-4111-8111-111111111111',
            userId: '00000000-0000-4000-8000-000000000001',
            batchLabel: 'Deleted Batch',
            billsCount: 100,
            manualMinutes: 500,
            platformMinutes: 10,
            createdAt: '2026-04-09T10:00:00Z',
            deletedAt: '2026-04-11T12:00:00Z',
          },
        ];

        const summary = calculateTrialsSummary(trials);
        expect(summary.totalTrials).toBe(1);
        expect(summary.totalBillsCount).toBe(40);
        expect(summary.avgManualMinutes).toBe(60);
        expect(summary.avgPlatformMinutes).toBe(20);
        expect(summary.reductionPercentage).toBe(67);
      });
    });
  });

  describe('Server Actions & Demo Mode Persistence', () => {
    it('recordTimeTrialAction requires staff role and persists to demo store', async () => {
      mockUserRole = 'staff';
      const withDemoTimeoutSpy = vi.spyOn(devMock, 'withDemoTimeout');

      const formData = new FormData();
      formData.append('batchLabel', 'April Invoices');
      formData.append('billsCount', '45');
      formData.append('manualMinutes', '60');
      formData.append('platformMinutes', '15');
      formData.append('notes', 'Test batch note');

      const result = await recordTimeTrialAction(formData);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.batchLabel).toBe('April Invoices');
      expect(result.data?.billsCount).toBe(45);
      expect(result.data?.manualMinutes).toBe(60);
      expect(result.data?.platformMinutes).toBe(15);
      expect(result.data?.notes).toBe('Test batch note');

      // Verify bounded by withDemoTimeout with 1500ms
      expect(withDemoTimeoutSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        1500
      );

      // Verify listTimeTrials returns the newly created item
      const list = await listTimeTrials();
      expect(list.some((t) => t.batchLabel === 'April Invoices')).toBe(true);
    });

    it('recordTimeTrialAction returns validation errors for invalid input', async () => {
      const formData = new FormData();
      formData.append('batchLabel', '');
      formData.append('billsCount', '-10');
      formData.append('manualMinutes', '-5');
      formData.append('platformMinutes', '10');

      const result = await recordTimeTrialAction(formData);
      expect(result.success).toBe(false);
      expect(result.fieldErrors).toBeDefined();
      expect(result.fieldErrors?.batchLabel).toBeDefined();
      expect(result.fieldErrors?.billsCount).toBeDefined();
      expect(result.fieldErrors?.manualMinutes).toBeDefined();
    });

    it('deleteTimeTrialAction requires admin role', async () => {
      // First, create a trial as staff
      mockUserRole = 'staff';
      const created = await recordTimeTrialAction({
        batchLabel: 'Trial to delete',
        billsCount: 20,
        manualMinutes: 30,
        platformMinutes: 6,
      });
      const trialId = created.data!.id;

      // Staff user attempts to delete: should throw redirect due to requireFirmRole('admin')
      mockUserRole = 'staff';
      await expect(deleteTimeTrialAction(trialId)).rejects.toThrow('NEXT_REDIRECT');

      // Now switch to admin role: should succeed
      mockUserRole = 'admin';
      const deleteResult = await deleteTimeTrialAction(trialId);
      expect(deleteResult.success).toBe(true);

      // Verify trial is now marked deleted and excluded from active list
      const activeTrials = await listTimeTrials();
      expect(activeTrials.some((t) => t.id === trialId)).toBe(false);

      const allTrialsIncludingDeleted = getDemoTimeTrials(undefined, true);
      const deletedItem = allTrialsIncludingDeleted.find((t) => t.id === trialId);
      expect(deletedItem).toBeDefined();
      expect(deletedItem?.deletedAt).not.toBeNull();
    });
  });
});
