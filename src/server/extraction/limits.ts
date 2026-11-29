import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import { env } from '@/lib/env';

export interface DailyCapResult {
  allowed: boolean;
  count: number;
  cap: number;
}

export const DEFAULT_EXTRACTION_DAILY_CAP = 300;

/**
 * Checks whether a firm has exceeded its daily extraction cap in the last 24 hours.
 * Counts rows in public.extraction_runs within the rolling 24-hour window.
 */
export async function checkDailyFirmCap(
  firmId: string,
  overrideCap?: number
): Promise<DailyCapResult> {
  const cap = overrideCap ?? env.EXTRACTION_DAILY_CAP ?? DEFAULT_EXTRACTION_DAILY_CAP;
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createAdminClient<any>();

  const { count, error } = await supabase
    .from('extraction_runs')
    .select('id', { count: 'exact', head: true })
    .eq('firm_id', firmId)
    .gte('created_at', since);

  if (error) {
    console.error(`[limits] Failed to check daily firm cap for ${firmId}:`, error.message);
    // Allow processing to proceed so transient DB query glitches don't lock out firms
    return {
      allowed: true,
      count: 0,
      cap,
    };
  }

  const currentCount = count ?? 0;
  return {
    allowed: currentCount < cap,
    count: currentCount,
    cap,
  };
}
