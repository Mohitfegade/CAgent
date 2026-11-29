'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { formatINR } from '@/lib/money';
import type { ClientOverviewItem, ClientCockpitStatus } from '@/lib/cockpit/types';

export interface ClientUrgencyListProps {
  clients: ClientOverviewItem[];
  className?: string;
}

const ALL_STATUS_LABELS: ClientCockpitStatus[] = [
  'No activity yet',
  'Documents waiting',
  'Needs review',
  'Issues found',
  'Ready for review',
  'Exported',
];

function getStatusBadgeStyle(status: ClientCockpitStatus): {
  className: string;
  dotClassName: string;
  accessiblePrefix: string;
} {
  switch (status) {
    case 'Issues found':
      return {
        className: 'border-line font-semibold text-ink bg-surface',
        dotClassName: 'bg-ink',
        accessiblePrefix: 'Action required: ',
      };
    case 'Ready for review':
      return {
        className: 'border-accent text-accent font-semibold bg-surface',
        dotClassName: 'bg-accent',
        accessiblePrefix: 'Verified: ',
      };
    case 'Needs review':
      return {
        className: 'border-line font-medium text-ink bg-surface',
        dotClassName: 'bg-ink/70',
        accessiblePrefix: 'In progress: ',
      };
    case 'Documents waiting':
      return {
        className: 'border-line text-ink bg-surface',
        dotClassName: 'bg-ink/40',
        accessiblePrefix: 'Waiting: ',
      };
    case 'Exported':
      return {
        className: 'border-line font-medium text-ink bg-surface',
        dotClassName: 'bg-ink/60',
        accessiblePrefix: 'Completed: ',
      };
    case 'No activity yet':
    default:
      return {
        className: 'border-line text-muted bg-surface/50',
        dotClassName: 'bg-muted/40',
        accessiblePrefix: 'Inactive: ',
      };
  }
}

export function ClientUrgencyList({ clients, className = '' }: ClientUrgencyListProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [schemeFilter, setSchemeFilter] = useState<string>('all');

  // Strict sorting: Urgency first (highest urgencyScore, highest rupees at risk, highest open cases)
  const sortedAndFilteredClients = useMemo(() => {
    return [...clients]
      .sort((a, b) => {
        if (b.urgencyScore !== a.urgencyScore) {
          return b.urgencyScore - a.urgencyScore;
        }
        if (b.rupeesAtRisk !== a.rupeesAtRisk) {
          return b.rupeesAtRisk - a.rupeesAtRisk;
        }
        if (b.openCases !== a.openCases) {
          return b.openCases - a.openCases;
        }
        if (b.billsNeedingReview !== a.billsNeedingReview) {
          return b.billsNeedingReview - a.billsNeedingReview;
        }
        return a.nextDeadline.localeCompare(b.nextDeadline);
      })
      .filter((client) => {
        // Status filter
        if (selectedStatus !== 'all' && client.status !== selectedStatus) {
          return false;
        }
        // Scheme filter
        if (schemeFilter !== 'all' && client.filingScheme !== schemeFilter) {
          return false;
        }
        // Search term (name or GSTIN)
        if (searchTerm.trim() !== '') {
          const query = searchTerm.toLowerCase().trim();
          const matchName = client.clientName.toLowerCase().includes(query);
          const matchGstin = client.clientGstin.toLowerCase().includes(query);
          return matchName || matchGstin;
        }
        return true;
      });
  }, [clients, searchTerm, selectedStatus, schemeFilter]);

  if (!clients || clients.length === 0) {
    return (
      <section
        aria-label="Client portfolio urgency list"
        className={`rounded-xl border border-line bg-surface p-8 text-center space-y-4 ${className}`}
      >
        <h2 className="text-xl font-bold tracking-tight text-ink">
          No clients onboarded yet
        </h2>
        <p className="text-sm text-muted max-w-md mx-auto">
          Add your first client business to start managing inward bills, GSTR-2B reconciliation, and statutory filing readiness.
        </p>
        <div className="pt-2">
          <Link
            href="/app/clients/new"
            className="inline-flex items-center justify-center rounded-lg bg-accent px-5 py-3 text-sm font-semibold text-on-accent hover:bg-accent-hover transition-colors min-h-[48px]"
          >
            Add client
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Client portfolio urgency list"
      className={`space-y-4 ${className}`}
    >
      {/* Section Header & Interactive Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-ink">
            Client Compliance &amp; Urgency Queue
          </h2>
          <p className="text-sm text-muted">
            Clients ordered by statutory urgency: dispute issues and financial risk surfaced first.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/app/clients/new"
            className="inline-flex items-center justify-center rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover transition-colors min-h-[48px]"
          >
            Add client
          </Link>
          <Link
            href="/app/clients"
            className="inline-flex items-center justify-center rounded-lg border border-line bg-surface px-4 py-2.5 text-sm font-medium text-ink hover:bg-surface/80 transition-colors min-h-[48px]"
          >
            All clients
          </Link>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Search Input */}
        <div>
          <label htmlFor="client-search" className="sr-only">
            Search clients by name or GSTIN
          </label>
          <input
            id="client-search"
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by client name or GSTIN..."
            className="w-full rounded-lg border border-line bg-surface px-4 py-3 text-sm text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent min-h-[48px]"
          />
        </div>

        {/* Status Filter */}
        <div>
          <label htmlFor="status-filter" className="sr-only">
            Filter by compliance status
          </label>
          <select
            id="status-filter"
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="w-full rounded-lg border border-line bg-surface px-4 py-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent min-h-[48px]"
          >
            <option value="all">All Statuses ({clients.length})</option>
            {ALL_STATUS_LABELS.map((label) => {
              const count = clients.filter((c) => c.status === label).length;
              return (
                <option key={label} value={label}>
                  {label} ({count})
                </option>
              );
            })}
          </select>
        </div>

        {/* Scheme Filter */}
        <div>
          <label htmlFor="scheme-filter" className="sr-only">
            Filter by GST scheme
          </label>
          <select
            id="scheme-filter"
            value={schemeFilter}
            onChange={(e) => setSchemeFilter(e.target.value)}
            className="w-full rounded-lg border border-line bg-surface px-4 py-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent min-h-[48px]"
          >
            <option value="all">All Schemes</option>
            <option value="regular">Regular Scheme</option>
            <option value="qrmp">QRMP Scheme</option>
          </select>
        </div>
      </div>

      {/* Zero search results state */}
      {sortedAndFilteredClients.length === 0 && (
        <div className="rounded-xl border border-line bg-surface p-8 text-center text-sm text-muted">
          No clients match the selected filter criteria.
        </div>
      )}

      {/* Desktop Responsive Table (hidden on mobile, visible on md and up) */}
      <div className="hidden md:block overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-line bg-surface/50 text-xs font-semibold uppercase tracking-wider text-muted">
              <th scope="col" className="py-3.5 pl-4 pr-3 sm:pl-6">
                Client Name &amp; GSTIN
              </th>
              <th scope="col" className="px-3 py-3.5">
                Scheme
              </th>
              <th scope="col" className="px-3 py-3.5">
                Status
              </th>
              <th scope="col" className="px-3 py-3.5 text-right">
                ITC at Risk (₹)
              </th>
              <th scope="col" className="px-3 py-3.5 text-center">
                Docs Waiting
              </th>
              <th scope="col" className="px-3 py-3.5 text-center">
                Bills to Review
              </th>
              <th scope="col" className="px-3 py-3.5 text-center">
                Open Cases
              </th>
              <th scope="col" className="px-3 py-3.5">
                Next Deadline
              </th>
              <th scope="col" className="py-3.5 pl-3 pr-4 sm:pr-6 text-right">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {sortedAndFilteredClients.map((client) => {
              const badgeStyle = getStatusBadgeStyle(client.status);
              const formattedRisk = formatINR(client.rupeesAtRisk, { showPaise: true });

              return (
                <tr
                  key={client.clientId}
                  className="hover:bg-surface/60 transition-colors"
                >
                  {/* Client Name & GSTIN */}
                  <td className="py-4 pl-4 pr-3 sm:pl-6">
                    <div className="font-semibold text-ink">
                      {client.clientName}
                    </div>
                    <div className="font-mono text-xs text-muted mt-0.5">
                      {client.clientGstin}
                    </div>
                  </td>

                  {/* Scheme Badge */}
                  <td className="px-3 py-4 whitespace-nowrap">
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border border-line bg-surface text-ink uppercase">
                      {client.filingScheme}
                    </span>
                  </td>

                  {/* Status Badge (strictly one of 6 real row-based labels) */}
                  <td className="px-3 py-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border ${badgeStyle.className}`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${badgeStyle.dotClassName}`}
                        aria-hidden="true"
                      />
                      <span className="sr-only">{badgeStyle.accessiblePrefix}</span>
                      {client.status}
                    </span>
                  </td>

                  {/* ITC at Risk (₹) */}
                  <td className="px-3 py-4 whitespace-nowrap text-right font-mono font-medium text-ink">
                    {client.rupeesAtRisk > 0 ? (
                      <span className="font-semibold text-ink">{formattedRisk}</span>
                    ) : (
                      <span className="text-muted">₹0.00</span>
                    )}
                  </td>

                  {/* Documents Waiting */}
                  <td className="px-3 py-4 whitespace-nowrap text-center">
                    {client.documentsWaiting > 0 ? (
                      <span className="inline-flex items-center justify-center px-2 py-0.5 rounded text-xs font-semibold border border-line text-ink">
                        {client.documentsWaiting}
                      </span>
                    ) : (
                      <span className="text-muted">0</span>
                    )}
                  </td>

                  {/* Bills Needing Review */}
                  <td className="px-3 py-4 whitespace-nowrap text-center">
                    {client.billsNeedingReview > 0 ? (
                      <span className="inline-flex items-center justify-center px-2 py-0.5 rounded text-xs font-semibold border border-line text-ink">
                        {client.billsNeedingReview}
                      </span>
                    ) : (
                      <span className="text-muted">0</span>
                    )}
                  </td>

                  {/* Open Cases */}
                  <td className="px-3 py-4 whitespace-nowrap text-center">
                    {client.openCases > 0 ? (
                      <span className="inline-flex items-center justify-center px-2 py-0.5 rounded text-xs font-semibold border border-line text-ink">
                        {client.openCases}
                      </span>
                    ) : (
                      <span className="text-muted">0</span>
                    )}
                  </td>

                  {/* Next Deadline */}
                  <td className="px-3 py-4 whitespace-nowrap text-xs text-muted">
                    {client.nextDeadline || '—'}
                  </td>

                  {/* Action Link (Touch target >= 48px) */}
                  <td className="py-4 pl-3 pr-4 sm:pr-6 text-right whitespace-nowrap">
                    <Link
                      href={`/app/clients/${client.clientId}`}
                      className="inline-flex items-center justify-center rounded-lg border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:bg-surface/80 transition-colors min-h-[48px] focus:outline-none focus:ring-2 focus:ring-accent"
                    >
                      Workspace &rarr;
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Responsive Cards (visible below md, hidden on md and up) */}
      <div className="grid grid-cols-1 gap-4 md:hidden">
        {sortedAndFilteredClients.map((client) => {
          const badgeStyle = getStatusBadgeStyle(client.status);
          const formattedRisk = formatINR(client.rupeesAtRisk, { showPaise: true });

          return (
            <div
              key={client.clientId}
              className="rounded-xl border border-line bg-surface p-4 space-y-4"
            >
              {/* Card Header: Name, GSTIN, and Scheme */}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold text-ink text-base">
                    {client.clientName}
                  </h3>
                  <div className="font-mono text-xs text-muted mt-0.5">
                    {client.clientGstin}
                  </div>
                </div>
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border border-line bg-surface text-ink uppercase shrink-0">
                  {client.filingScheme}
                </span>
              </div>

              {/* Status and Risk Strip */}
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-line">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border ${badgeStyle.className}`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${badgeStyle.dotClassName}`}
                    aria-hidden="true"
                  />
                  <span className="sr-only">{badgeStyle.accessiblePrefix}</span>
                  {client.status}
                </span>

                <div className="text-right">
                  <div className="text-xs text-muted">ITC at Risk</div>
                  <div className="font-mono font-semibold text-ink text-sm">
                    {formattedRisk}
                  </div>
                </div>
              </div>

              {/* Triage Metrics Grid */}
              <div className="grid grid-cols-3 gap-2 text-center text-xs py-2 bg-surface/50 rounded-lg border border-line">
                <div>
                  <div className="text-muted">Docs Waiting</div>
                  <div className="font-bold text-ink mt-0.5">{client.documentsWaiting}</div>
                </div>
                <div>
                  <div className="text-muted">Bills to Review</div>
                  <div className="font-bold text-ink mt-0.5">{client.billsNeedingReview}</div>
                </div>
                <div>
                  <div className="text-muted">Open Cases</div>
                  <div className="font-bold text-ink mt-0.5">{client.openCases}</div>
                </div>
              </div>

              {/* Next Deadline & Action Button */}
              <div className="space-y-2 pt-1">
                <div className="text-xs text-muted flex items-center justify-between">
                  <span>Next statutory deadline:</span>
                  <span className="font-semibold text-ink">{client.nextDeadline || '—'}</span>
                </div>

                <Link
                  href={`/app/clients/${client.clientId}`}
                  className="w-full inline-flex items-center justify-center rounded-lg bg-accent px-4 py-3 text-sm font-semibold text-on-accent hover:bg-accent-hover transition-colors min-h-[48px] focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  Open Client Workspace &rarr;
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
