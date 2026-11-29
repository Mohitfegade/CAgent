'use server';

import { connection } from 'next/server';
import { requireFirmRole } from '@/lib/auth/roles';
import { createServerClient } from '@/lib/supabase/server';
import { checkIsDemoMode } from '@/lib/env';
import { getAllFeatures } from './registry';

export interface FeatureUsageRow {
  featureId: string;
  label: string;
  route: string;
  viewsCount: number;
  actionsCount: number;
  lastUsedAt: string | null;
}

const DEMO_USAGE_COUNTS = new Map<string, { views: number; actions: number; lastUsedAt: string }>();

/**
 * Logs a privacy-safe feature navigation or help event (`usage_events`).
 * Never throws so UI navigation is never blocked.
 */
export async function logFeatureUsageAction(input: {
  featureId: string;
  event: 'view' | 'action' | 'help_open' | 'search_select';
}): Promise<void> {
  try {
    await connection();
    const session = await requireFirmRole('intake');

    if (checkIsDemoMode()) {
      const existing = DEMO_USAGE_COUNTS.get(input.featureId) ?? {
        views: 0,
        actions: 0,
        lastUsedAt: new Date().toISOString(),
      };
      if (input.event === 'view' || input.event === 'search_select') {
        existing.views += 1;
      } else {
        existing.actions += 1;
      }
      existing.lastUsedAt = new Date().toISOString();
      DEMO_USAGE_COUNTS.set(input.featureId, existing);
      return;
    }

    const supabase = await createServerClient();
    await supabase.from('usage_events' as never).insert({
      firm_id: session.firm.id,
      user_id: session.user.id,
      feature_id: input.featureId,
      event: input.event,
    } as never);
  } catch {
    // Non-fatal telemetry
  }
}

/**
 * Returns aggregate feature usage for firm admins to spot unused screens.
 */
export async function getFeatureUsageSummary(): Promise<FeatureUsageRow[]> {
  const features = getAllFeatures().filter((f) => f.rolesAllowed.includes('staff') || f.rolesAllowed.includes('admin'));

  const counts = new Map<string, { views: number; actions: number; lastUsedAt: string | null }>();
  for (const f of features) {
    counts.set(f.id, { views: 0, actions: 0, lastUsedAt: null });
  }

  try {
    if (checkIsDemoMode()) {
      for (const [featureId, val] of DEMO_USAGE_COUNTS.entries()) {
        const entry = counts.get(featureId);
        if (entry) {
          entry.views += val.views;
          entry.actions += val.actions;
          entry.lastUsedAt = val.lastUsedAt;
        }
      }
      // Seed realistic baseline views in demo mode so unused features stand out
      for (const id of ['cockpit-home', 'clients-directory', 'bill-review', 'itc-reconciliation']) {
        const entry = counts.get(id);
        if (entry && entry.views === 0) {
          entry.views = 12;
          entry.actions = 4;
          entry.lastUsedAt = '2026-11-29T06:00:00Z';
        }
      }
    } else {
      const supabase = await createServerClient();
      const { data } = await supabase
        .from('usage_events' as never)
        .select('feature_id, event, created_at')
        .order('created_at', { ascending: false })
        .limit(500);

      for (const row of (data ?? []) as Array<{ feature_id: string; event: string; created_at: string }>) {
        const entry = counts.get(row.feature_id);
        if (!entry) continue;
        if (row.event === 'view' || row.event === 'search_select') {
          entry.views += 1;
        } else {
          entry.actions += 1;
        }
        if (!entry.lastUsedAt || row.created_at > entry.lastUsedAt) {
          entry.lastUsedAt = row.created_at;
        }
      }
    }
  } catch {
    // Fallback to zero counts if usage_events migration not yet applied
  }

  return features.map((f) => {
    const stat = counts.get(f.id) ?? { views: 0, actions: 0, lastUsedAt: null };
    return {
      featureId: f.id,
      label: f.labels.en,
      route: f.route,
      viewsCount: stat.views,
      actionsCount: stat.actions,
      lastUsedAt: stat.lastUsedAt,
    };
  });
}
