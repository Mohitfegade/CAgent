'use server';

import { connection } from 'next/server';
import { z } from 'zod';
import { getSessionContext } from '@/lib/auth/session';
import { createServerClient } from '@/lib/supabase/server';
import { checkIsDemoMode } from '@/lib/env';
import { REGISTRY_VERSION, type FeatureRole } from '@/lib/nav/registry';
import { getTourIdForRole, type TourProgressRecord } from './machine';
import { getDemoTourStoreRecord, setDemoTourStoreRecord } from './queries';

const SaveTourProgressInputSchema = z.object({
  role: z.enum(['admin', 'staff', 'intake', 'owner']),
  status: z.enum(['not_started', 'in_progress', 'completed', 'skipped']),
  lastStepId: z.string().nullable().optional(),
  registryVersionSeen: z.string().nullable().optional(),
  remindLaterMinutes: z.number().int().positive().optional(),
});

export interface SaveTourProgressResult {
  success: boolean;
  data?: TourProgressRecord;
  error?: string;
}

/**
 * Persists per-user interactive tour progress (`tour_progress`) with RLS isolation.
 */
export async function saveTourProgressAction(
  rawInput: z.infer<typeof SaveTourProgressInputSchema>
): Promise<SaveTourProgressResult> {
  try {
    await connection();
    const parsed = SaveTourProgressInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { success: false, error: 'Invalid tour progress payload.' };
    }

    const session = await getSessionContext();
    if (!session) {
      return { success: false, error: 'Authentication required.' };
    }

    const userId = session.user.id;
    const firmId = session.firm?.id ?? null;
    const role: FeatureRole = parsed.data.role;
    const tourId = getTourIdForRole(role);
    const now = new Date();
    const remindAfter = parsed.data.remindLaterMinutes
      ? new Date(now.getTime() + parsed.data.remindLaterMinutes * 60_000).toISOString()
      : null;

    const versionSeen =
      parsed.data.status === 'completed'
        ? REGISTRY_VERSION
        : parsed.data.registryVersionSeen ?? undefined;

    if (checkIsDemoMode()) {
      const prev = getDemoTourStoreRecord(userId, tourId);
      const record: TourProgressRecord = {
        userId,
        firmId,
        tourId,
        role,
        status: parsed.data.status,
        lastStepId: parsed.data.lastStepId ?? prev?.lastStepId ?? null,
        registryVersionSeen: versionSeen ?? prev?.registryVersionSeen ?? null,
        remindAfter,
        updatedAt: now.toISOString(),
      };
      setDemoTourStoreRecord(record);
      return { success: true, data: record };
    }

    const supabase = await createServerClient();
    const { data, error } = await supabase
      .from('tour_progress' as never)
      .upsert(
        {
          user_id: userId,
          firm_id: firmId,
          tour_id: tourId,
          role,
          status: parsed.data.status,
          last_step_id: parsed.data.lastStepId ?? null,
          ...(versionSeen !== undefined ? { registry_version_seen: versionSeen } : {}),
          remind_after: remindAfter,
          updated_at: now.toISOString(),
        } as never,
        { onConflict: 'user_id,tour_id' }
      )
      .select('*')
      .single();

    if (error || !data) {
      return { success: false, error: error?.message ?? 'Failed to save tour progress.' };
    }

    const row = data as {
      user_id: string;
      firm_id: string | null;
      tour_id: string;
      role: FeatureRole;
      status: TourProgressRecord['status'];
      last_step_id: string | null;
      registry_version_seen: string | null;
      remind_after: string | null;
      updated_at: string;
    };

    return {
      success: true,
      data: {
        userId: row.user_id,
        firmId: row.firm_id,
        tourId: row.tour_id,
        role: row.role,
        status: row.status,
        lastStepId: row.last_step_id,
        registryVersionSeen: row.registry_version_seen,
        remindAfter: row.remind_after,
        updatedAt: row.updated_at,
      },
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to save tour progress.',
    };
  }
}
