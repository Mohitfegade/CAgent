import { createServerClient } from '@/lib/supabase/server';
import { checkIsDemoMode } from '@/lib/env';
import { DEMO_USER_ID, withDemoTimeout } from '@/lib/auth/dev-mock';
import { REGISTRY_VERSION, type FeatureRole } from '@/lib/nav/registry';
import {
  getTourIdForRole,
  type TourProgressRecord,
  type TourProgressStatus,
} from './machine';

const DEMO_TOUR_STORE = new Map<string, TourProgressRecord>();

export function buildDemoTourSeed(
  userId: string,
  firmId: string | null,
  role: FeatureRole,
  preset: 'fresh' | 'mid' | 'whats_new' = 'fresh'
): TourProgressRecord {
  const tourId = getTourIdForRole(role);
  const now = new Date().toISOString();

  if (preset === 'mid') {
    return {
      userId,
      firmId,
      tourId,
      role,
      status: 'in_progress',
      lastStepId: role === 'owner' ? 'portal-bills' : role === 'intake' ? 'intake-queue' : 'bill-review',
      registryVersionSeen: '2026.11.29.1',
      remindAfter: null,
      updatedAt: now,
    };
  }

  if (preset === 'whats_new') {
    return {
      userId,
      firmId,
      tourId,
      role,
      status: 'completed',
      lastStepId: role === 'owner' ? 'portal-bills' : 'supplier-cases',
      registryVersionSeen: '2026.11.29.1',
      remindAfter: null,
      updatedAt: now,
    };
  }

  return {
    userId,
    firmId,
    tourId,
    role,
    status: 'not_started',
    lastStepId: null,
    registryVersionSeen: null,
    remindAfter: null,
    updatedAt: now,
  };
}

export function getDemoTourStoreRecord(userId: string, tourId: string): TourProgressRecord | null {
  return DEMO_TOUR_STORE.get(`${userId}:${tourId}`) ?? null;
}

export function setDemoTourStoreRecord(record: TourProgressRecord): void {
  DEMO_TOUR_STORE.set(`${record.userId}:${record.tourId}`, record);
}

/**
 * Loads the current user's tour progress (for initial render, resume, and What's New badge).
 */
export async function getUserTourProgress(params: {
  userId: string;
  firmId: string | null;
  role: FeatureRole;
  demoPreset?: 'fresh' | 'mid' | 'whats_new';
}): Promise<TourProgressRecord> {
  const tourId = getTourIdForRole(params.role);
  const isDemo = checkIsDemoMode();

  if (isDemo) {
    const existing = getDemoTourStoreRecord(params.userId, tourId);
    if (existing) return existing;
    const seeded = buildDemoTourSeed(
      params.userId || DEMO_USER_ID,
      params.firmId,
      params.role,
      params.demoPreset ?? 'fresh'
    );
    setDemoTourStoreRecord(seeded);
    return seeded;
  }

  const fetchDb = async (): Promise<TourProgressRecord> => {
    const supabase = await createServerClient();
    const { data, error } = await supabase
      .from('tour_progress' as never)
      .select('*')
      .eq('user_id', params.userId)
      .eq('tour_id', tourId)
      .maybeSingle();

    if (error || !data) {
      return {
        userId: params.userId,
        firmId: params.firmId,
        tourId,
        role: params.role,
        status: 'not_started',
        lastStepId: null,
        registryVersionSeen: null,
        remindAfter: null,
        updatedAt: new Date().toISOString(),
      };
    }

    const row = data as {
      user_id: string;
      firm_id: string | null;
      tour_id: string;
      role: FeatureRole;
      status: TourProgressStatus;
      last_step_id: string | null;
      registry_version_seen: string | null;
      remind_after: string | null;
      updated_at: string;
    };

    return {
      userId: row.user_id,
      firmId: row.firm_id,
      tourId: row.tour_id,
      role: row.role,
      status: row.status,
      lastStepId: row.last_step_id,
      registryVersionSeen: row.registry_version_seen,
      remindAfter: row.remind_after,
      updatedAt: row.updated_at,
    };
  };

  try {
    return isDemo
      ? await withDemoTimeout(fetchDb(), () => buildDemoTourSeed(params.userId, params.firmId, params.role), 1200)
      : await fetchDb();
  } catch {
    return {
      userId: params.userId,
      firmId: params.firmId,
      tourId,
      role: params.role,
      status: 'not_started',
      lastStepId: null,
      registryVersionSeen: REGISTRY_VERSION,
      remindAfter: null,
      updatedAt: new Date().toISOString(),
    };
  }
}
