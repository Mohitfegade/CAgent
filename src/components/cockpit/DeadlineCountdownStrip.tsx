import React from 'react';
import Link from 'next/link';
import { formatINR } from '@/lib/money';
import type { CockpitSummaryMetrics } from '@/lib/cockpit/types';

export interface DeadlineCountdownStripProps {
  summary: CockpitSummaryMetrics;
  className?: string;
}

function formatDaysRemaining(days: number): string {
  if (days < 0) {
    return `Overdue (${Math.abs(days)} days ago)`;
  }
  if (days === 0) {
    return 'Due today';
  }
  if (days === 1) {
    return 'Due tomorrow (1 day)';
  }
  return `${days} days remaining`;
}

export function DeadlineCountdownStrip({
  summary,
  className = '',
}: DeadlineCountdownStripProps) {
  const gstr2bLabel = formatDaysRemaining(summary.daysToNextGstr2b);
  const gstr3bLabel = formatDaysRemaining(summary.daysToNextGstr3b);
  const formattedRisk = formatINR(summary.totalRupeesAtRisk, { showPaise: true });

  return (
    <section
      aria-label="Statutory deadlines and practice overview"
      className={`space-y-4 ${className}`}
    >
      {/* Statutory Schedule Invariant Notice Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-lg border border-line bg-surface p-3 text-xs text-muted">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-ink">Statutory Notice:</span>
          <span>Statutory compliance schedule: verify dates on the GST portal.</span>
        </div>
        <Link
          href="/app/calendar"
          className="inline-flex items-center text-accent hover:underline font-medium min-h-[48px] sm:min-h-0 sm:py-1 py-2 focus:outline-none focus:ring-2 focus:ring-accent"
        >
          View filing calendar &rarr;
        </Link>
      </div>

      {/* Grid of 5 Key Statutory Countdown & Triage Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Metric 1: GSTR-2B Auto-Generation (14th) */}
        <div className="rounded-xl border border-line bg-surface p-4 flex flex-col justify-between space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              GSTR-2B (14th)
            </span>
            <span
              className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                summary.daysToNextGstr2b <= 2
                  ? 'border border-line font-semibold text-ink'
                  : 'text-muted'
              }`}
            >
              Auto-draft
            </span>
          </div>
          <div>
            <div className="text-2xl font-bold tracking-tight text-ink">
              {gstr2bLabel}
            </div>
            <p className="mt-1 text-xs text-muted leading-relaxed">
              Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.
            </p>
          </div>
        </div>

        {/* Metric 2: GSTR-3B Return Filing (20th) */}
        <div className="rounded-xl border border-line bg-surface p-4 flex flex-col justify-between space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              GSTR-3B (20th)
            </span>
            <span
              className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                summary.daysToNextGstr3b <= 3
                  ? 'border border-line font-semibold text-ink'
                  : 'text-muted'
              }`}
            >
              Summary return
            </span>
          </div>
          <div>
            <div className="text-2xl font-bold tracking-tight text-ink">
              {gstr3bLabel}
            </div>
            <p className="mt-1 text-xs text-muted leading-relaxed">
              Monthly summary return and statutory tax payment deadline.
            </p>
          </div>
        </div>

        {/* Metric 3: Total Rupee ITC at Risk */}
        <div className="rounded-xl border border-line bg-surface p-4 flex flex-col justify-between space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              Total ITC at Risk
            </span>
            <span className="text-xs text-muted font-mono">Exact paise</span>
          </div>
          <div>
            <div className="text-2xl font-bold tracking-tight text-ink">
              {formattedRisk}
            </div>
            <p className="mt-1 text-xs text-muted leading-relaxed">
              {summary.totalRupeesAtRisk > 0
                ? 'Unresolved discrepancies may attract Interest under Section 50.'
                : 'Zero unaccepted ITC risk across all active clients.'}
            </p>
          </div>
        </div>

        {/* Metric 4: Cases Due Today */}
        <div className="rounded-xl border border-line bg-surface p-4 flex flex-col justify-between space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              Cases Due Today
            </span>
            <span className="text-xs px-2 py-0.5 rounded-full border border-line text-ink">
              Disputes
            </span>
          </div>
          <div>
            <div className="text-2xl font-bold tracking-tight text-ink">
              {summary.casesDueToday}
            </div>
            <p className="mt-1 text-xs text-muted leading-relaxed">
              {summary.casesDueToday === 1
                ? '1 vendor dispute requires attention today.'
                : `${summary.casesDueToday} vendor disputes require attention today.`}
            </p>
          </div>
          <Link
            href="/app/cases"
            className="inline-flex items-center text-xs font-medium text-accent hover:underline min-h-[48px] sm:min-h-0 sm:py-1 py-2"
          >
            Review dispute cases &rarr;
          </Link>
        </div>

        {/* Metric 5: Bills Awaiting Review */}
        <div className="rounded-xl border border-line bg-surface p-4 flex flex-col justify-between space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              Bills Awaiting Review
            </span>
            <span className="text-xs px-2 py-0.5 rounded-full border border-line text-ink">
              Inward queue
            </span>
          </div>
          <div>
            <div className="text-2xl font-bold tracking-tight text-ink">
              {summary.billsAwaitingReview}
            </div>
            <p className="mt-1 text-xs text-muted leading-relaxed">
              {summary.billsAwaitingReview === 1
                ? '1 inward bill pending accountant review.'
                : `${summary.billsAwaitingReview} inward bills pending accountant review.`}
            </p>
          </div>
          <Link
            href="/app/clients"
            className="inline-flex items-center text-xs font-medium text-accent hover:underline min-h-[48px] sm:min-h-0 sm:py-1 py-2"
          >
            Review client bills &rarr;
          </Link>
        </div>
      </div>
    </section>
  );
}
