'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import type { CaseState, CaseSummaryItem } from '@/lib/cases/types';
import { formatPeriodFp, formatRupeesPlain } from '@/lib/cases/types';
import { getCaseStateBadgeClasses, getCaseStateLabel } from '@/lib/cases/state-machine';

export interface CasesQueueListProps {
  cases: CaseSummaryItem[];
  clientId?: string;
  isFirmQueue?: boolean;
}

type FilterTab = 'all' | CaseState;

export function CasesQueueList({
  cases,
  isFirmQueue = false,
}: CasesQueueListProps) {
  const [activeTab, setActiveTab] = useState<FilterTab>('all');

  const filteredCases = cases.filter((c) => {
    if (activeTab === 'all') return true;
    return c.state === activeTab;
  });

  const totalAtRisk = filteredCases.reduce(
    (acc, curr) => (curr.state !== 'resolved' && curr.state !== 'abandoned' ? acc + curr.totalItcAtRisk : acc),
    0
  );

  return (
    <div className="space-y-6">
      {/* Overview Metric Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-line bg-surface p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted">
            {isFirmQueue ? 'Firm Cases' : 'Client Cases'}
          </div>
          <div className="text-2xl font-extrabold text-ink mt-1">
            {cases.length}
          </div>
          <p className="text-xs text-muted mt-1">
            {cases.filter((c) => c.state === 'open' || c.state === 'awaiting_supplier').length} active disputes
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted">
            Active ITC at Risk
          </div>
          <div className="text-2xl font-extrabold text-ink font-mono mt-1">
            ₹{formatRupeesPlain(totalAtRisk)}
          </div>
          <p className="text-xs text-muted mt-1">Across unresolved cases</p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted">
            Follow-ups Scheduled
          </div>
          <div className="text-2xl font-extrabold text-ink mt-1">
            {cases.filter((c) => Boolean(c.nextActionAt) && c.state === 'awaiting_supplier').length}
          </div>
          <p className="text-xs text-muted mt-1">Awaiting vendor responses</p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line pb-2">
        {(['all', 'open', 'awaiting_supplier', 'resolved', 'abandoned'] as const).map(
          (tab) => {
            const count =
              tab === 'all'
                ? cases.length
                : cases.filter((c) => c.state === tab).length;
            const label =
              tab === 'all' ? 'All Cases' : getCaseStateLabel(tab);

            const isActive = activeTab === tab;

            return (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`min-h-[48px] px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 border ${
                  isActive
                    ? 'bg-accent text-surface border-accent'
                    : 'bg-surface text-ink border-line hover:bg-surface-subtle'
                }`}
                aria-pressed={isActive}
              >
                <span>{label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                    isActive
                      ? 'bg-surface/20 text-surface'
                      : 'bg-surface-subtle text-muted'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          }
        )}
      </div>

      {/* Cases List */}
      {filteredCases.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-surface p-12 text-center">
          <div className="text-3xl mb-2">📁</div>
          <h3 className="text-base font-semibold text-ink">No dispute cases found</h3>
          <p className="text-xs text-muted mt-1 max-w-md mx-auto">
            {activeTab === 'all'
              ? 'Run reconciliation on a client and click "Create Cases" to group missing or mismatched invoices by supplier.'
              : `There are currently no cases in the '${getCaseStateLabel(activeTab)}' state.`}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filteredCases.map((c) => {
            const badge = getCaseStateBadgeClasses(c.state);
            const stateLabel = getCaseStateLabel(c.state);
            const detailHref = `/app/clients/${c.clientId}/cases/${c.id}`;

            return (
              <div
                key={c.id}
                className="rounded-xl border border-line bg-surface p-4 sm:p-5 shadow-xs hover:border-accent/40 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-bold text-ink">
                      {c.supplierName}
                    </h4>
                    <span className="font-mono text-xs text-muted">
                      ({c.supplierGstin})
                    </span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold border ${badge.bg} ${badge.text} ${badge.border}`}
                    >
                      {stateLabel}
                    </span>
                  </div>

                  {isFirmQueue && (
                    <div className="text-xs text-muted">
                      Client:{' '}
                      <strong className="text-ink font-semibold">
                        {c.clientName}
                      </strong>{' '}
                      <span className="font-mono">({c.clientGstin})</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                    <div>
                      Period:{' '}
                      <span className="font-semibold text-ink">
                        {formatPeriodFp(c.periodFp)}
                      </span>
                    </div>
                    <div>
                      Items:{' '}
                      <span className="font-semibold text-ink">
                        {c.itemsCount} invoice{c.itemsCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div>
                      Drafts:{' '}
                      <span className="font-semibold text-ink">
                        {c.draftsCount}
                      </span>
                    </div>
                    {c.nextActionAt && (
                      <div className="text-sky-700 font-medium">
                        Next action:{' '}
                        {new Date(c.nextActionAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right side: Amount and View CTA */}
                <div className="flex flex-row sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-3 border-t sm:border-t-0 border-line pt-3 sm:pt-0">
                  <div className="text-left sm:text-right">
                    <div className="text-[11px] uppercase font-semibold text-muted">
                      ITC at Risk
                    </div>
                    <div className="text-lg font-bold text-ink font-mono">
                      ₹{formatRupeesPlain(c.totalItcAtRisk)}
                    </div>
                  </div>

                  <Link
                    href={detailHref}
                    className="min-h-[48px] px-4 py-2.5 rounded-lg bg-surface border border-line text-ink text-xs font-semibold hover:bg-surface-subtle inline-flex items-center gap-1.5 focus:outline-hidden focus:ring-2 focus:ring-accent"
                    aria-label={`Open dispute case for ${c.supplierName}`}
                  >
                    <span>View Case</span>
                    <span>→</span>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
