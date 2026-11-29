import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { connection } from 'next/server';
import { requireFirmRole } from '@/lib/auth/roles';
import { checkIsDemoMode } from '@/lib/env';
import { getDevClientById, withDemoTimeout } from '@/lib/auth/dev-mock';
import { getClientById } from '@/lib/clients/queries';
import { ClientHeader } from '@/components/clients/ClientHeader';
import { DetailTabs } from '@/components/clients/DetailTabs';
import { ReconciliationManager } from '@/components/recon/ReconciliationManager';
import { ContextualEmptyState } from '@/components/nav/ContextualEmptyState';
import type { ReconItemDetail } from '@/components/recon';
import { getLatestReconciliationRun, getReconciliationRunItems } from '@/lib/recon/run';
import { getGstr2bImports, type Gstr2bImportListItem } from '@/lib/gstr2b/queries';

export const metadata = {
  title: 'Inward Reconciliation & IMS Suggestions | GST Saathi',
  description:
    'Deterministic purchase invoice reconciliation against GSTR-2B with statutory IMS action suggestions.',
};

async function hasSupabaseAuthCookie(): Promise<boolean> {
  try {
    const cookieStore = await cookies();
    return cookieStore
      .getAll()
      .some((c) => c.name.startsWith('sb-') && c.name.includes('-auth-token'));
  } catch {
    return false;
  }
}

function ReconciliationSkeleton() {
  return (
    <div
      className="space-y-6 animate-pulse text-ink"
      role="status"
      aria-busy="true"
      aria-label="Loading reconciliation workspace"
    >
      <div className="h-24 rounded-xl border border-line bg-surface" />
      <div className="h-12 rounded-xl border border-line bg-surface" />
      <div className="h-44 rounded-xl border border-line bg-surface" />
      <div className="h-64 rounded-xl border border-line bg-surface" />
      <span className="sr-only">Loading...</span>
    </div>
  );
}

async function ReconciliationContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ period?: string }>;
}) {
  // 1. Establish request context BEFORE reading time or session-scoped data
  await connection();
  const session = await requireFirmRole('staff');
  const { id } = await params;
  const { period } = await searchParams;

  const demoMode = checkIsDemoMode();
  const hasAuthCookie = demoMode ? await hasSupabaseAuthCookie() : true;

  const client = demoMode
    ? await withDemoTimeout(getClientById(id), () => getDevClientById(id), 1500)
    : await getClientById(id);

  if (!client) {
    notFound();
  }

  // Determine return period
  let imports: Gstr2bImportListItem[] = [];
  if (!demoMode || hasAuthCookie) {
    imports = demoMode
      ? await withDemoTimeout(getGstr2bImports(id), [], 1500)
      : await getGstr2bImports(id);
  }

  const availablePeriods = Array.from(
    new Set(imports.map((imp) => imp.return_period_fp).filter(Boolean))
  );

  // Default to query param period or latest imported period or last month MMYYYY
  let activePeriod = period;
  if (!activePeriod) {
    if (availablePeriods.length > 0) {
      activePeriod = availablePeriods[0];
    } else {
      const d = new Date();
      d.setMonth(d.getMonth() - 1);
      activePeriod = `${String(d.getMonth() + 1).padStart(2, '0')}${d.getFullYear()}`;
      availablePeriods.unshift(activePeriod);
    }
  }

  let latestRun: Awaited<ReturnType<typeof getLatestReconciliationRun>> = null;
  let rawItems: Awaited<ReturnType<typeof getReconciliationRunItems>> = [];

  if (!demoMode || hasAuthCookie) {
    latestRun = demoMode
      ? await withDemoTimeout(getLatestReconciliationRun(id, activePeriod), null, 1500)
      : await getLatestReconciliationRun(id, activePeriod);

    if (latestRun) {
      rawItems = demoMode
        ? await withDemoTimeout(getReconciliationRunItems(latestRun.id), [], 1500)
        : await getReconciliationRunItems(latestRun.id);
    }
  }

  const items: ReconItemDetail[] = rawItems.map((item) => {
    const rawInv = Array.isArray(item.invoices) ? item.invoices[0] : item.invoices;
    const rawRec = Array.isArray(item.gstr2b_records)
      ? item.gstr2b_records[0]
      : item.gstr2b_records;
    const normalizedInv = rawInv
      ? {
          ...rawInv,
          suppliers: Array.isArray(rawInv.suppliers)
            ? rawInv.suppliers[0] ?? null
            : rawInv.suppliers ?? null,
        }
      : null;

    return {
      ...item,
      invoices: normalizedInv,
      gstr2b_records: rawRec ?? null,
      diffs: (item.diffs as ReconItemDetail['diffs']) || {},
    };
  }) as ReconItemDetail[];

  const isFirmAdmin = session.firm.role === 'admin';

  return (
    <>
      <ClientHeader client={client} />

      <DetailTabs
        client={client}
        isFirmAdmin={isFirmAdmin}
        initialTab="reconciliation"
      >
        {imports.length === 0 && !latestRun && (
          <div className="mb-6">
            <ContextualEmptyState
              featureId="itc-reconciliation"
              clientId={id}
              clientContext={{
                hasClient: true,
                gstr2bCount: imports.length,
                reviewedBillsCount: items.length,
              }}
            />
          </div>
        )}
        <ReconciliationManager
          clientId={id}
          clientGstin={client.gstin}
          clientScheme={client.scheme as 'regular' | 'qrmp'}
          periodFp={activePeriod}
          availablePeriods={availablePeriods.length > 0 ? availablePeriods : [activePeriod]}
          initialRun={
            latestRun
              ? {
                  id: latestRun.id,
                  period_fp: latestRun.period_fp,
                  total_itc_at_risk: Number(latestRun.total_itc_at_risk || 0),
                  counts: (latestRun.counts as Record<string, number>) || {},
                  created_at: latestRun.created_at,
                }
              : null
          }
          items={items}
        />
      </DetailTabs>
    </>
  );
}

export default function ClientReconciliationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ period?: string }>;
}) {
  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/app/clients"
          className="inline-flex items-center text-sm font-medium text-muted hover:text-ink transition-colors min-h-[48px] py-2"
        >
          ← Back to clients
        </Link>
      </div>

      <Suspense fallback={<ReconciliationSkeleton />}>
        <ReconciliationContent params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
