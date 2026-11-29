'use server';

import { connection } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createServerClient } from '@/lib/supabase/server';
import { requireFirmRole } from '@/lib/auth/roles';
import { checkIsDemoMode } from '@/lib/env';
import { withDemoTimeout, DEMO_FIRM_ID, DEMO_TIMEOUT_MS } from '@/lib/auth/dev-mock';
import type { Database } from '@/lib/database.types';
import {
  type TimeTrial,
  type TimeTrialActionResult,
  type TimeTrialSummary,
  type TimeTrialInput,
  timeTrialInputSchema,
  addDemoTimeTrial,
  deleteDemoTimeTrial,
  getDemoTimeTrials,
  mapRowToTrial,
} from './trials';

export type { TimeTrial, TimeTrialActionResult, TimeTrialSummary, TimeTrialInput };

function extractRawInput(input: FormData | Record<string, unknown>): Record<string, unknown> {
  if (typeof FormData !== 'undefined' && input instanceof FormData) {
    return {
      batchLabel: input.get('batchLabel'),
      billsCount: input.get('billsCount'),
      manualMinutes: input.get('manualMinutes'),
      platformMinutes: input.get('platformMinutes'),
      clientId: input.get('clientId'),
      notes: input.get('notes'),
    };
  }
  return input as Record<string, unknown>;
}

function isRedirectError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'digest' in error &&
    typeof (error as { digest?: unknown }).digest === 'string' &&
    ((error as { digest: string }).digest.startsWith('NEXT_REDIRECT') || false)
  );
}

/**
 * Server Action: Records a new empirical time trial for a batch of bills.
 * Requires 'staff' role.
 */
export async function recordTimeTrialAction(
  formDataOrInput: FormData | Record<string, unknown>
): Promise<TimeTrialActionResult> {
  try {
    await connection();
    const session = await requireFirmRole('staff');

    const raw = extractRawInput(formDataOrInput);
    const parsed = timeTrialInputSchema.safeParse(raw);

    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Validation failed',
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const valid = parsed.data;
    const isDemo = checkIsDemoMode();

    if (isDemo) {
      const trialRecord: TimeTrial = {
        id:
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `trial-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        firmId: session.firm.id,
        clientId: valid.clientId ?? null,
        userId: session.user.id,
        batchLabel: valid.batchLabel,
        billsCount: valid.billsCount,
        manualMinutes: valid.manualMinutes,
        platformMinutes: valid.platformMinutes,
        notes: valid.notes ?? null,
        createdAt: new Date().toISOString(),
        deletedAt: null,
      };

      const result = await withDemoTimeout(
        (async () => {
          try {
            const supabase = await createServerClient<Database>();
            await supabase.from('time_trials').insert({
              id: trialRecord.id,
              firm_id: trialRecord.firmId,
              client_id: trialRecord.clientId,
              measured_by: trialRecord.userId,
              batch_label: trialRecord.batchLabel,
              bills_count: trialRecord.billsCount,
              manual_minutes: trialRecord.manualMinutes,
              platform_minutes: trialRecord.platformMinutes,
              notes: trialRecord.notes,
            });
          } catch {
            // DB fallback in demo mode
          }
          addDemoTimeTrial(trialRecord);
          return trialRecord;
        })(),
        () => {
          addDemoTimeTrial(trialRecord);
          return trialRecord;
        },
        DEMO_TIMEOUT_MS
      );

      revalidatePath('/app');
      revalidatePath('/app/trials');
      return { success: true, data: result };
    }

    // Real DB insert
    const supabase = await createServerClient<Database>();
    const { data, error } = await supabase
      .from('time_trials')
      .insert({
        firm_id: session.firm.id,
        client_id: valid.clientId ?? null,
        measured_by: session.user.id,
        batch_label: valid.batchLabel,
        bills_count: valid.billsCount,
        manual_minutes: valid.manualMinutes,
        platform_minutes: valid.platformMinutes,
        notes: valid.notes ?? null,
      })
      .select()
      .single();

    if (error) {
      return { success: false, error: error.message };
    }

    const trialRecord = mapRowToTrial(data);
    revalidatePath('/app');
    revalidatePath('/app/trials');
    return { success: true, data: trialRecord };
  } catch (err) {
    if (isRedirectError(err)) {
      throw err;
    }
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to record time trial',
    };
  }
}

/**
 * Server Action: Deletes a time trial (soft delete).
 * Requires 'admin' role.
 */
export async function deleteTimeTrialAction(
  trialId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await connection();
    const session = await requireFirmRole('admin');

    if (!trialId || typeof trialId !== 'string') {
      return { success: false, error: 'Valid trial ID is required' };
    }

    const isDemo = checkIsDemoMode();

    if (isDemo) {
      await withDemoTimeout(
        (async () => {
          try {
            const supabase = await createServerClient<Database>();
            await supabase
              .from('time_trials')
              .update({ deleted_at: new Date().toISOString() })
              .eq('id', trialId)
              .eq('firm_id', session.firm.id);
          } catch {
            // DB fallback in demo mode
          }
          deleteDemoTimeTrial(trialId, session.firm.id);
          return true;
        })(),
        () => {
          deleteDemoTimeTrial(trialId, session.firm.id);
          return true;
        },
        DEMO_TIMEOUT_MS
      );

      revalidatePath('/app');
      revalidatePath('/app/trials');
      return { success: true };
    }

    const supabase = await createServerClient<Database>();
    const { error } = await supabase
      .from('time_trials')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', trialId)
      .eq('firm_id', session.firm.id);

    if (error) {
      return { success: false, error: error.message };
    }

    revalidatePath('/app');
    revalidatePath('/app/trials');
    return { success: true };
  } catch (err) {
    if (isRedirectError(err)) {
      throw err;
    }
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to delete time trial',
    };
  }
}

/**
 * Lists active time trials for a firm (excluding soft-deleted rows).
 */
export async function listTimeTrials(firmId?: string): Promise<TimeTrial[]> {
  const isDemo = checkIsDemoMode();

  const runDbQuery = async (): Promise<TimeTrial[]> => {
    const supabase = await createServerClient<Database>();
    let query = supabase
      .from('time_trials')
      .select('*')
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (firmId) {
      query = query.eq('firm_id', firmId);
    }

    const { data, error } = await query;
    if (error) throw error;
    return (data || []).map(mapRowToTrial);
  };

  if (isDemo) {
    return withDemoTimeout(
      runDbQuery(),
      () => getDemoTimeTrials(firmId || DEMO_FIRM_ID),
      DEMO_TIMEOUT_MS
    );
  }

  return runDbQuery();
}
