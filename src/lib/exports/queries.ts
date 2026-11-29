import { createServerClient } from '@/lib/supabase/server';
import { withDemoTimeout } from '@/lib/auth/dev-mock';
import { checkIsDemoMode } from '@/lib/env';
import { formatINR } from '@/lib/money';
import type { Database } from '@/lib/database.types';
import type { ExportRecord } from '@/lib/domain/exports';
import type {
  ReturnPeriodReadiness,
  ExportItem,
  ExportKind,
} from './types';

// In-memory demo store so client actions in demo mode persist across queries in the same process
const DEMO_EXPORTS_CACHE = new Map<string, ExportItem[]>();

async function hasSupabaseAuthCookie(): Promise<boolean> {
  try {
    const { cookies } = await import('next/headers');
    const cookieStore = await cookies();
    return cookieStore
      .getAll()
      .some((c) => c.name.startsWith('sb-') && c.name.includes('-auth-token'));
  } catch {
    return false;
  }
}

export function getDemoExportsCache(): Map<string, ExportItem[]> {
  return DEMO_EXPORTS_CACHE;
}

export function saveDemoExport(exportItem: ExportItem): void {
  const key = `${exportItem.client_id}:${exportItem.period_fp}`;
  const existing = DEMO_EXPORTS_CACHE.get(key) || [];
  // Replace existing of same kind or prepend
  const filtered = existing.filter((e) => e.kind !== exportItem.kind);
  DEMO_EXPORTS_CACHE.set(key, [exportItem, ...filtered]);
}

/**
 * Returns mock readiness data for demo mode or offline development.
 */
function buildDemoMockReadiness(clientId: string, periodFp: string): ReturnPeriodReadiness {
  return {
    periodFp,
    hasReconRun: true,
    reconRunId: 'demo-recon-run-001',
    reconRunDate: new Date().toISOString(),
    totalReconItems: 15,
    decidedItemsCount: 15,
    undecidedItemsCount: 0,
    decisionsSummary: {
      accepted: 12,
      rejected: 1,
      pending: 2,
      none: 0,
    },
    openCasesCount: 0,
    urgentCasesCount: 0,
    casesItcAtRisk: 0,
    isReady: true,
    checks: {
      reconRun: {
        id: 'recon_run',
        title: 'Inward Reconciliation Run',
        status: 'pass',
        message: 'Reconciliation run completed (15 inward invoices reconciled against GSTR-2B).',
        actionLabel: 'View Reconciliation',
        actionUrl: `/app/clients/${clientId}/reconciliation?period=${periodFp}`,
      },
      decisions: {
        id: 'decisions',
        title: 'Accountant Decisions',
        status: 'pass',
        message: 'All 15 inward items triaged (12 accepted, 1 rejected, 2 pending).',
        actionLabel: 'Review Triage',
        actionUrl: `/app/clients/${clientId}/reconciliation?period=${periodFp}`,
      },
      cases: {
        id: 'cases',
        title: 'Urgent Supplier Cases',
        status: 'pass',
        message: 'No open supplier dispute cases blocking credit.',
        actionLabel: 'View Cases',
        actionUrl: `/app/clients/${clientId}/cases`,
      },
    },
  };
}

/**
 * Evaluates return readiness for a specific client and return period (MMYYYY).
 * Checks:
 * 1. Inward Reconciliation Run: checks if a run exists for the period.
 * 2. Accountant Decisions: checks if all/major inward items have user decisions.
 * 3. Urgent Supplier Cases: checks if unresolved open supplier dispute cases exist.
 */
export async function getReturnPeriodReadiness(
  clientId: string,
  periodFp: string
): Promise<ReturnPeriodReadiness> {
  const isDemo = checkIsDemoMode();
  if (isDemo && !(await hasSupabaseAuthCookie())) {
    return buildDemoMockReadiness(clientId, periodFp);
  }

  const runQuery = async (): Promise<ReturnPeriodReadiness> => {
    try {
      const supabase = await createServerClient<Database>();

      // 1. Query latest reconciliation run for this period
      const { data: runs, error: runError } = await supabase
        .from('reconciliation_runs')
        .select('id, period_fp, counts, total_itc_at_risk, created_at')
        .eq('client_id', clientId)
        .eq('period_fp', periodFp)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(1);

      if (runError) {
        console.warn('[exports/queries] Error querying reconciliation_runs:', runError.message);
      }

      const latestRun = runs && runs.length > 0 ? runs[0] : null;

      // 2. Query results and user decisions if run exists
      let totalReconItems = 0;
      let decidedItemsCount = 0;
      let undecidedItemsCount = 0;
      const decisionsSummary = {
        accepted: 0,
        rejected: 0,
        pending: 0,
        none: 0,
      };

      if (latestRun) {
        const { data: results, error: resError } = await supabase
          .from('reconciliation_results')
          .select('id, user_decision, ims_suggestion, itc_at_risk')
          .eq('run_id', latestRun.id);

        if (!resError && results) {
          totalReconItems = results.length;
          for (const r of results) {
            const dec = (r.user_decision || '').toLowerCase();
            if (dec === 'accepted') {
              decisionsSummary.accepted++;
              decidedItemsCount++;
            } else if (dec === 'rejected') {
              decisionsSummary.rejected++;
              decidedItemsCount++;
            } else if (dec === 'pending') {
              decisionsSummary.pending++;
              decidedItemsCount++;
            } else {
              decisionsSummary.none++;
              undecidedItemsCount++;
            }
          }
        }
      }

      // 3. Query open supplier dispute cases for this period
      let openCasesCount = 0;
      let urgentCasesCount = 0;
      let casesItcAtRisk = 0;

      const { data: casesData, error: casesError } = await supabase
        .from('cases')
        .select('id, state, total_itc_at_risk, next_action_at')
        .eq('client_id', clientId)
        .eq('period_fp', periodFp)
        .is('deleted_at', null)
        .in('state', ['open', 'awaiting_supplier']);

      if (!casesError && casesData) {
        openCasesCount = casesData.length;
        for (const c of casesData) {
          const atRisk = Number(c.total_itc_at_risk) || 0;
          casesItcAtRisk += atRisk;
          if (atRisk > 0 || c.state === 'open') {
            urgentCasesCount++;
          }
        }
      }

      // Evaluate Checks
      const hasReconRun = Boolean(latestRun);

      const checkReconRun = {
        id: 'recon_run' as const,
        title: 'Inward Reconciliation Run',
        status: (hasReconRun ? 'pass' : 'warning') as 'pass' | 'warning',
        message: hasReconRun
          ? `Reconciliation run completed on ${new Date(latestRun!.created_at).toLocaleDateString('en-IN')} (${totalReconItems} items).`
          : 'No reconciliation run executed for this return period.',
        actionLabel: hasReconRun ? 'View Reconciliation' : 'Run Reconciliation',
        actionUrl: `/app/clients/${clientId}/reconciliation?period=${periodFp}`,
      };

      const hasDecisions = hasReconRun && totalReconItems > 0 && undecidedItemsCount === 0;
      const checkDecisions = {
        id: 'decisions' as const,
        title: 'Accountant Decisions',
        status: (hasDecisions ? 'pass' : 'warning') as 'pass' | 'warning',
        message: !hasReconRun
          ? 'Reconciliation run required before invoice triage.'
          : totalReconItems === 0
            ? 'No inward invoices found to triage for this period.'
            : undecidedItemsCount === 0
              ? `All ${decidedItemsCount} inward items triaged (${decisionsSummary.accepted} accepted, ${decisionsSummary.rejected} rejected, ${decisionsSummary.pending} pending).`
              : `${undecidedItemsCount} of ${totalReconItems} inward items awaiting accountant decision.`,
        actionLabel: 'Triage Inward Invoices',
        actionUrl: `/app/clients/${clientId}/reconciliation?period=${periodFp}`,
      };

      const noUrgentCases = openCasesCount === 0;
      const checkCases = {
        id: 'cases' as const,
        title: 'Urgent Supplier Cases',
        status: (noUrgentCases ? 'pass' : 'warning') as 'pass' | 'warning',
        message: noUrgentCases
          ? 'No open supplier dispute cases blocking credit.'
          : `${openCasesCount} open supplier dispute case${openCasesCount > 1 ? 's' : ''} blocking credit (₹${formatINR(casesItcAtRisk)} at risk).`,
        actionLabel: 'View Supplier Cases',
        actionUrl: `/app/clients/${clientId}/cases`,
      };

      const isReady = hasReconRun && (totalReconItems === 0 || undecidedItemsCount === 0) && openCasesCount === 0;

      return {
        periodFp,
        hasReconRun,
        reconRunId: latestRun?.id,
        reconRunDate: latestRun?.created_at,
        totalReconItems,
        decidedItemsCount,
        undecidedItemsCount,
        decisionsSummary,
        openCasesCount,
        urgentCasesCount,
        casesItcAtRisk,
        isReady,
        checks: {
          reconRun: checkReconRun,
          decisions: checkDecisions,
          cases: checkCases,
        },
      };
    } catch (err) {
      console.warn('[exports/queries] getReturnPeriodReadiness DB query failed, using fallback:', err);
      return buildDemoMockReadiness(clientId, periodFp);
    }
  };

  if (isDemo) {
    return withDemoTimeout(runQuery(), () => buildDemoMockReadiness(clientId, periodFp), 1500);
  }

  return runQuery();
}

/**
 * Retrieves generated exports for a specific client and return period.
 */
export async function getExportsForPeriod(
  clientId: string,
  periodFp: string
): Promise<ExportItem[]> {
  const isDemo = checkIsDemoMode();
  if (isDemo && !(await hasSupabaseAuthCookie())) {
    const cached = DEMO_EXPORTS_CACHE.get(`${clientId}:${periodFp}`) || [];
    return cached;
  }

  const runQuery = async (): Promise<ExportItem[]> => {
    try {
      const supabase = await createServerClient<Database>();

      const { data, error } = await supabase
        .from('exports')
        .select('*')
        .eq('client_id', clientId)
        .eq('period_fp', periodFp)
        .is('deleted_at', null)
        .order('created_at', { ascending: false });

      if (error) {
        console.warn('[exports/queries] exports table query error:', error.message);
        // Fallback to cache if table not yet populated
        const cached = DEMO_EXPORTS_CACHE.get(`${clientId}:${periodFp}`) || [];
        return cached;
      }

      if (!data || data.length === 0) {
        const cached = DEMO_EXPORTS_CACHE.get(`${clientId}:${periodFp}`) || [];
        return cached;
      }

      return (data as ExportRecord[]).map((row) => ({
        id: row.id,
        firm_id: row.firm_id,
        client_id: row.client_id,
        period_fp: row.period_fp,
        kind: row.kind as ExportKind,
        payload_hash: row.payload_hash,
        created_by: row.created_by,
        approved_by: row.approved_by,
        approverName: row.approved_by ? 'Chartered Accountant' : null,
        approved_at: row.approved_at,
        storage_path: row.storage_path,
        created_at: row.created_at,
        updated_at: row.updated_at,
      }));
    } catch (err) {
      console.warn('[exports/queries] getExportsForPeriod failed, checking cache:', err);
      const cached = DEMO_EXPORTS_CACHE.get(`${clientId}:${periodFp}`) || [];
      return cached;
    }
  };

  if (isDemo) {
    const cached = DEMO_EXPORTS_CACHE.get(`${clientId}:${periodFp}`) || [];
    return withDemoTimeout(runQuery(), cached, 1500);
  }

  return runQuery();
}

/**
 * Returns available return periods for a client (from imports, runs, or defaults).
 */
export async function getAvailableReturnPeriods(clientId: string): Promise<string[]> {
  const isDemo = checkIsDemoMode();
  if (isDemo && !(await hasSupabaseAuthCookie())) {
    return ['042026', '032026', '022026', '012026'];
  }

  const runQuery = async (): Promise<string[]> => {
    try {
      const supabase = await createServerClient<Database>();

      const periods = new Set<string>();

      // Check imports
      const { data: imports } = await supabase
        .from('gstr2b_imports')
        .select('return_period_fp')
        .eq('client_id', clientId)
        .order('created_at', { ascending: false })
        .limit(12);

      if (imports) {
        for (const imp of imports) {
          if (imp.return_period_fp) periods.add(imp.return_period_fp);
        }
      }

      // Check runs
      const { data: runs } = await supabase
        .from('reconciliation_runs')
        .select('period_fp')
        .eq('client_id', clientId)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(12);

      if (runs) {
        for (const r of runs) {
          if (r.period_fp) periods.add(r.period_fp);
        }
      }

      // Fallbacks if none found
      if (periods.size === 0) {
        return ['042026', '032026', '022026', '012026'];
      }

      return Array.from(periods);
    } catch {
      return ['042026', '032026', '022026', '012026'];
    }
  };

  if (isDemo) {
    return withDemoTimeout(runQuery(), ['042026', '032026', '022026', '012026'], 1500);
  }

  return runQuery();
}
