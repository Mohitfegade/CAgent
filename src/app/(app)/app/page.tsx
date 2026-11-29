import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { requireFirmRole } from '@/lib/auth/roles';
import { getFirmCockpitOverview, getTimeTrials } from '@/lib/cockpit/queries';
import { withDemoTimeout } from '@/lib/auth/dev-mock';
import { checkIsDemoMode } from '@/lib/env';
import type { FirmCockpitOverview, TimeTrialItem } from '@/lib/cockpit/types';
import { CockpitOverview } from '@/components/cockpit/CockpitOverview';
import { EwayExpiryBanner } from '@/components/eway/EwayExpiryBanner';
import { Gstr3bAlertsBanner } from '@/components/gstr3b/Gstr3bAlertsBanner';
import { DoThisNextCard } from '@/components/nav/DoThisNextCard';
import { OnboardingChecklistCard } from '@/components/nav/OnboardingChecklistCard';
import { listExpiringEwayBillsForFirm } from '@/lib/eway/queries';
import { summarizeCockpitEwayAlerts } from '@/lib/eway/expiry';
import { listGstr3bAlertsForFirm } from '@/lib/gstr3b/queries';
import { getAccountantShellContext } from '@/lib/nav/queries';
import { CockpitLoadingSkeleton } from './loading';

export const instant = false;

export const metadata: Metadata = {
  title: 'Practitioner Cockpit | GST Saathi',
  description:
    'Multi-client GST compliance overview, statutory deadline countdowns, and ITC risk tracking for accounting firms.',
};

interface PageProps {
  searchParams?: Promise<{ fp?: string }>;
}

export default async function AccountantCockpitPage({ searchParams }: PageProps) {
  // In Next.js 16, searchParams is a Promise: unwrap it if provided
  if (searchParams) {
    await searchParams;
  }

  return (
    <div className="space-y-8">
      {/* 1. Header: Practice Overview & Quick Action links */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            Practice Overview &amp; Cockpit
          </h1>
          <p className="mt-1 text-base text-muted">
            Manage client compliance, track statutory filing deadlines, and triage ITC risk across your firm portfolio.
          </p>
        </div>

        {/* Quick Action Links with >= 48px touch targets */}
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/app/clients/new"
            className="inline-flex items-center justify-center rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover transition-colors min-h-[48px] focus:outline-none focus:ring-2 focus:ring-accent"
          >
            + Add Client
          </Link>
          <Link
            href="/app/trials"
            className="inline-flex items-center justify-center rounded-lg border border-line bg-surface px-4 py-2.5 text-sm font-medium text-ink hover:bg-surface/80 transition-colors min-h-[48px] focus:outline-none focus:ring-2 focus:ring-accent"
          >
            Time Trials
          </Link>
          <Link
            href="/app/calendar"
            className="inline-flex items-center justify-center rounded-lg border border-line bg-surface px-4 py-2.5 text-sm font-medium text-ink hover:bg-surface/80 transition-colors min-h-[48px] focus:outline-none focus:ring-2 focus:ring-accent"
          >
            Filing Calendar
          </Link>
        </div>
      </header>

      {/* 2. Dynamic content deferred to request time behind Suspense boundary */}
      <Suspense fallback={<CockpitLoadingSkeleton />}>
        <CockpitDynamicContent />
      </Suspense>
    </div>
  );
}

/**
 * Async Server Component: executes strictly at request time.
 * Adheres strictly to Next.js 16 Partial Prerendering rules:
 * - Await connection() FIRST before any dynamic calls (Date.now(), auth, queries).
 * - Await requireFirmRole('staff').
 * - In demo mode: protected with withDemoTimeout.
 */
async function CockpitDynamicContent() {
  // 1. Establish request-time context FIRST before any dynamic calls
  await connection();

  // 2. Authorize firm staff membership
  const session = await requireFirmRole('staff');
  const firmId = session.firm.id;
  const isDemo = checkIsDemoMode();

  // 3. Load firm cockpit overview and time trials
  const loadCockpitData = async (): Promise<{
    overview: FirmCockpitOverview;
    trials: TimeTrialItem[];
  }> => {
    const [overview, trials] = await Promise.all([
      getFirmCockpitOverview(firmId),
      getTimeTrials(firmId),
    ]);
    return { overview, trials };
  };

  let overview: FirmCockpitOverview;
  let trials: TimeTrialItem[];

  if (isDemo) {
    const fallbackOverview: FirmCockpitOverview = {
      summary: {
        totalRupeesAtRisk: 0,
        casesDueToday: 0,
        billsAwaitingReview: 0,
        activeClientsCount: 0,
        daysToNextGstr2b: 14,
        daysToNextGstr3b: 20,
      },
      clients: [],
      capacitySavings: null,
    };

    const data = await withDemoTimeout(
      loadCockpitData(),
      () => ({ overview: fallbackOverview, trials: [] }),
      1500
    );
    overview = data.overview;
    trials = data.trials;
  } else {
    const data = await loadCockpitData();
    overview = data.overview;
    trials = data.trials;
  }

  const [ewayBills, gstr3bAlerts, shellContext] = await Promise.all([
    withDemoTimeout(listExpiringEwayBillsForFirm(firmId), () => [], 1500),
    withDemoTimeout(listGstr3bAlertsForFirm(firmId), () => [], 1500),
    withDemoTimeout(
      getAccountantShellContext(firmId),
      () => ({
        badges: { billsToReview: 0, openCases: 0, expiringEway: 0, gstr3bPending: 0 },
        primaryClientId: null,
        clients: [],
        bills: [],
        cases: [],
        nextActions: [],
        checklistSignals: {
          clientsCount: 0,
          invitedOwnersCount: 0,
          billsUploadedCount: 0,
          billsReviewedCount: 0,
          gstr2bImportedCount: 0,
          reconRunsCount: 0,
          exportsOr3bCount: 0,
          supplierCasesCount: 0,
        },
      }),
      1500
    ),
  ]);
  const ewaySummary = summarizeCockpitEwayAlerts(ewayBills);

  // 4. Render Cockpit overview components:
  // - <DoThisNextCard /> (top 3 actions across clients)
  // - <OnboardingChecklistCard /> (guided setup progress)
  // - <Gstr3bAlertsBanner alerts={gstr3bAlerts} />
  // - <EwayExpiryBanner summary={ewaySummary} />
  // - <CockpitOverview /> (DeadlineCountdownStrip, CapacityBanner, ClientUrgencyList)
  return (
    <div className="space-y-6">
      <DoThisNextCard actions={shellContext.nextActions} />
      <OnboardingChecklistCard signals={shellContext.checklistSignals} />
      <Gstr3bAlertsBanner alerts={gstr3bAlerts} />
      <EwayExpiryBanner summary={ewaySummary} />
      <CockpitOverview overview={overview} trials={trials} />
    </div>
  );
}
