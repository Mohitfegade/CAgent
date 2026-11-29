import { z } from 'zod';
import { DEMO_FIRM_ID } from '@/lib/auth/dev-mock';

export interface TimeTrial {
  id: string;
  firmId: string;
  clientId?: string | null;
  userId: string;
  batchLabel: string;
  billsCount: number;
  manualMinutes: number;
  platformMinutes: number;
  notes?: string | null;
  createdAt: string;
  deletedAt?: string | null;
}

export interface TimeTrialSummary {
  totalTrials: number;
  totalBillsCount: number;
  avgManualMinutes: number;
  avgPlatformMinutes: number;
  reductionPercentage: number;
  formattedMetricText: string;
}

export interface TimeTrialActionResult<T = TimeTrial> {
  success: boolean;
  data?: T;
  error?: string;
  fieldErrors?: Record<string, string[]>;
}

/**
 * Validation schema for recording a time trial.
 */
export const timeTrialInputSchema = z.object({
  batchLabel: z
    .string()
    .trim()
    .min(1, 'Batch label cannot be empty')
    .max(255, 'Batch label is too long'),
  billsCount: z.coerce
    .number()
    .int('Bills count must be a whole number')
    .positive('Bills count must be greater than 0'),
  manualMinutes: z.coerce
    .number()
    .min(0, 'Manual minutes must be at least 0'),
  platformMinutes: z.coerce
    .number()
    .min(0, 'Platform minutes must be at least 0'),
  clientId: z
    .string()
    .uuid('Invalid client ID format')
    .optional()
    .nullable()
    .or(z.literal(''))
    .transform((val) => (val && val.length > 0 ? val : undefined)),
  notes: z
    .string()
    .trim()
    .max(1000, 'Notes cannot exceed 1000 characters')
    .optional()
    .nullable()
    .or(z.literal(''))
    .transform((val) => (val && val.length > 0 ? val : undefined)),
});

export type TimeTrialInput = z.infer<typeof timeTrialInputSchema>;

/**
 * Computes individual trial savings percentage.
 */
export function calculateTrialSavings(manualMinutes: number, platformMinutes: number): number {
  if (manualMinutes <= 0) return 0;
  if (platformMinutes >= manualMinutes) return 0;
  const reduction = ((manualMinutes - platformMinutes) / manualMinutes) * 100;
  return Math.round(reduction * 10) / 10;
}

/**
 * Computes aggregated practice benchmark metrics across trials.
 */
export function calculateTrialsSummary(trials: TimeTrial[]): TimeTrialSummary {
  const activeTrials = trials.filter((t) => !t.deletedAt);
  const totalTrials = activeTrials.length;

  if (totalTrials === 0) {
    return {
      totalTrials: 0,
      totalBillsCount: 0,
      avgManualMinutes: 0,
      avgPlatformMinutes: 0,
      reductionPercentage: 0,
      formattedMetricText:
        'No time trials recorded yet. Enter a batch below to establish your practice benchmark.',
    };
  }

  const totalBillsCount = activeTrials.reduce((sum, t) => sum + t.billsCount, 0);
  const totalManualMinutes = activeTrials.reduce((sum, t) => sum + t.manualMinutes, 0);
  const totalPlatformMinutes = activeTrials.reduce((sum, t) => sum + t.platformMinutes, 0);

  const rawAvgManual = totalManualMinutes / totalTrials;
  const rawAvgPlatform = totalPlatformMinutes / totalTrials;

  const avgManualMinutes = Math.round(rawAvgManual * 10) / 10;
  const avgPlatformMinutes = Math.round(rawAvgPlatform * 10) / 10;

  let reductionPercentage = 0;
  if (rawAvgManual > 0) {
    const rawReduction = ((rawAvgManual - rawAvgPlatform) / rawAvgManual) * 100;
    reductionPercentage = Math.max(0, Math.round(rawReduction));
  }

  const trialWord = totalTrials === 1 ? 'trial' : 'trials';
  const formattedMetricText = `Average review time reduced by ${reductionPercentage}% (from ${avgManualMinutes} min to ${avgPlatformMinutes} min per batch) — based on ${totalTrials} ${trialWord}.`;

  return {
    totalTrials,
    totalBillsCount,
    avgManualMinutes,
    avgPlatformMinutes,
    reductionPercentage,
    formattedMetricText,
  };
}

// In-memory demo store for time trials during demo/development
const demoTrialsStore = new Map<string, TimeTrial[]>();

export function getDemoTimeTrials(firmId = DEMO_FIRM_ID, includeDeleted = false): TimeTrial[] {
  const list = demoTrialsStore.get(firmId) || [];
  if (includeDeleted) return list;
  return list.filter((t) => !t.deletedAt);
}

export function addDemoTimeTrial(trial: TimeTrial): void {
  const firmId = trial.firmId || DEMO_FIRM_ID;
  const current = demoTrialsStore.get(firmId) || [];
  demoTrialsStore.set(firmId, [trial, ...current]);
}

export function deleteDemoTimeTrial(trialId: string, firmId = DEMO_FIRM_ID): boolean {
  const list = demoTrialsStore.get(firmId);
  if (!list) return false;
  const item = list.find((t) => t.id === trialId);
  if (!item) return false;
  item.deletedAt = new Date().toISOString();
  return true;
}

export function clearDemoTimeTrials(firmId?: string): void {
  if (firmId) {
    demoTrialsStore.delete(firmId);
  } else {
    demoTrialsStore.clear();
  }
}

/**
 * Maps a raw Supabase time_trials row to the typed TimeTrial model.
 */
export function mapRowToTrial(row: Record<string, unknown>): TimeTrial {
  return {
    id: String(row.id || ''),
    firmId: String(row.firm_id || ''),
    clientId: (row.client_id as string | null) ?? null,
    userId: ((row.measured_by || row.user_id) as string) || '',
    batchLabel: String(row.batch_label || ''),
    billsCount: Number(row.bills_count || 0),
    manualMinutes: Number(row.manual_minutes || 0),
    platformMinutes: Number(row.platform_minutes || 0),
    notes: (row.notes as string | null) ?? null,
    createdAt: String(row.created_at || new Date().toISOString()),
    deletedAt: (row.deleted_at as string | null) ?? null,
  };
}
