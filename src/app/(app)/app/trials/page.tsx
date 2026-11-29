import { Suspense } from 'react';
import type { Metadata } from 'next';
import { connection } from 'next/server';
import { requireFirmRole } from '@/lib/auth/roles';
import { listClients } from '@/lib/clients/queries';
import type { ClientListItem } from '@/lib/clients/types';
import { listTimeTrials } from '@/lib/cockpit/trials-actions';
import { calculateTrialsSummary } from '@/lib/cockpit/trials';
import { TimeTrialRecorder } from '@/components/cockpit/TimeTrialRecorder';
import { TrialList } from '@/components/cockpit/TrialList';
import TrialsLoading from './loading';

export const instant = false;

export const metadata: Metadata = {
  title: 'Time Trials | GST Saathi Cockpit',
  description:
    'Empirical benchmarking of manual versus platform review time for client bill batches.',
};

export default function TrialsPage() {
  return (
    <div className="space-y-8">
      {/* Static Header Shell */}
      <header className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
          Time Trials & Empirical Benchmarks
        </h1>
        <p className="text-base text-muted">
          Measure real-world efficiency gains across your practice. Record manual review time versus platform review time for batches of client bills to establish empirical, verifiable benchmarks.
        </p>
      </header>

      {/* Dynamic Content Wrapped in Accessible Suspense Boundary */}
      <Suspense fallback={<TrialsLoading />}>
        <TrialsContent />
      </Suspense>
    </div>
  );
}

/**
 * Async Request Component executing at request time behind Suspense.
 */
async function TrialsContent() {
  // 1. Establish request context FIRST per Next.js 16 dynamic pattern
  await connection();
  const session = await requireFirmRole('staff');

  // 2. Fetch trials and client options
  const [trials, clientsData] = await Promise.all([
    listTimeTrials(session.firm.id),
    listClients().catch(() => ({ items: [] as ClientListItem[] })),
  ]);

  const rawItems = 'items' in clientsData && Array.isArray(clientsData.items)
    ? (clientsData.items as ClientListItem[])
    : [];

  const clients = rawItems.map((c: ClientListItem) => ({
    id: c.id,
    name: c.names.trade_name || c.names.legal_name,
    gstin: c.gstin,
  }));

  const summary = calculateTrialsSummary(trials);
  const isAdmin = session.firm.role === 'admin';

  return (
    <div className="space-y-8">
      {/* Top Metric Card */}
      <section
        aria-label="Practice benchmark metric"
        className="rounded-xl border border-line bg-surface/30 p-6 sm:p-8 space-y-3"
      >
        <div className="space-y-1">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted">
            Practice Efficiency Benchmark
          </span>
          {trials.length === 0 ? (
            <p className="text-lg font-medium text-ink">
              No time trials recorded yet. Enter a batch below to establish your practice benchmark.
            </p>
          ) : (
            <div className="space-y-2">
              <p className="text-xl sm:text-2xl font-bold tracking-tight text-ink">
                Average review time reduced by {summary.reductionPercentage}% (from {summary.avgManualMinutes} min to {summary.avgPlatformMinutes} min per batch) — based on {summary.totalTrials} {summary.totalTrials === 1 ? 'trial' : 'trials'}.
              </p>
              <p className="text-sm text-muted">
                Empirical benchmark calculated exclusively from {summary.totalBillsCount} total bills processed across {summary.totalTrials} recorded batches.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Grid: Recorder Form & Trials List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Recorder Form */}
        <section
          aria-label="Record a time trial"
          className="lg:col-span-5 rounded-xl border border-line bg-surface/30 p-6 space-y-6"
        >
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-ink">Record Batch Trial</h2>
            <p className="text-sm text-muted">
              Enter manual vs platform review minutes for a batch of purchase bills.
            </p>
          </div>
          <TimeTrialRecorder clients={clients} />
        </section>

        {/* Right Column: Trials List */}
        <section
          aria-label="Recorded practice trials"
          className="lg:col-span-7 rounded-xl border border-line bg-surface/30 p-6 space-y-6"
        >
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-ink">Recorded Practice Trials</h2>
              <p className="text-sm text-muted">
                Empirical logs used to compute your firm benchmark.
              </p>
            </div>
            {trials.length > 0 && (
              <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium border border-line bg-surface text-ink">
                {trials.length} {trials.length === 1 ? 'batch' : 'batches'}
              </span>
            )}
          </div>
          <TrialList trials={trials} isAdmin={isAdmin} />
        </section>
      </div>
    </div>
  );
}
