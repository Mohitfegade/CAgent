'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  getGstr1DueDate,
  getGstr2bGenerationDate,
  getGstr3bDueDate,
  formatFp,
  parseFp,
} from '@/lib/period';
import { getStateName } from '@/lib/gst/state-codes';

export type ComplianceEventType = 'GSTR-1' | 'GSTR-2B Generation' | 'GSTR-3B';
export type SchemeType = 'regular' | 'qrmp';

export interface CalendarClientInput {
  id: string;
  name?: string;
  legal_name?: string;
  trade_name?: string | null;
  names?: {
    legal_name: string;
    trade_name?: string | null;
  };
  gstin: string;
  stateCode?: string;
  state_code?: string;
  stateName?: string;
  state_name?: string;
  scheme: string;
}

export interface ComplianceScheduleItem {
  id: string;
  clientId: string;
  clientName: string;
  gstin: string;
  state: string;
  stateCode: string;
  scheme: SchemeType;
  event: ComplianceEventType;
  eventDetail: string;
  statutoryDate: Date;
  statutoryDay: number;
  statutoryDateFormatted: string;
  daysRemaining: number;
  period: string;
}

export interface ComplianceCalendarProps {
  clients?: CalendarClientInput[];
  events?: ComplianceScheduleItem[];
  period?: string;
  referenceDate?: Date;
  initialEventType?: 'all' | ComplianceEventType;
  initialScheme?: 'all' | SchemeType;
}

const MONTH_NAMES_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/**
 * Formats a Date into standard readable string e.g. "11 Nov 2026"
 */
export function formatStatutoryDate(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = MONTH_NAMES_SHORT[date.getMonth()];
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
}

/**
 * Returns ordinal suffix for day e.g. 11th, 13th, 14th, 20th, 22nd, 24th
 */
export function getDayWithSuffix(day: number): string {
  if (day >= 11 && day <= 13) {
    return `${day}th`;
  }
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

/**
 * Deterministically calculates whole days remaining until targetDate relative to referenceDate.
 */
export function calculateDaysRemaining(targetDate: Date, referenceDate: Date = new Date()): number {
  const target = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
  const ref = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  const diffTime = target.getTime() - ref.getTime();
  return Math.round(diffTime / (1000 * 60 * 60 * 24));
}

/**
 * Computes statutory compliance schedule items for a list of clients and a return period.
 */
export function computeClientComplianceSchedule(
  clients: CalendarClientInput[],
  period: string,
  referenceDate: Date = new Date()
): ComplianceScheduleItem[] {
  const items: ComplianceScheduleItem[] = [];

  for (const client of clients) {
    const clientName =
      client.name ||
      client.names?.trade_name ||
      client.names?.legal_name ||
      client.trade_name ||
      client.legal_name ||
      'Unnamed Client';

    const rawCode =
      client.stateCode ||
      client.state_code ||
      (client.gstin && client.gstin.length >= 2 ? client.gstin.slice(0, 2) : '');
    const stateCode = rawCode ? rawCode.padStart(2, '0') : '27';
    const state =
      client.stateName ||
      client.state_name ||
      getStateName(stateCode) ||
      `State ${stateCode}`;

    const rawScheme = (client.scheme ?? 'regular').toLowerCase();
    const scheme: SchemeType = rawScheme === 'qrmp' ? 'qrmp' : 'regular';

    // 1. GSTR-1
    const gstr1Date = getGstr1DueDate(period, scheme);
    const gstr1Days = calculateDaysRemaining(gstr1Date, referenceDate);
    items.push({
      id: `${client.id}-gstr1-${period}`,
      clientId: client.id,
      clientName,
      gstin: client.gstin,
      state,
      stateCode,
      scheme,
      event: 'GSTR-1',
      eventDetail: scheme === 'qrmp' ? 'GSTR-1 / IFF' : 'GSTR-1 Outward Supplies',
      statutoryDate: gstr1Date,
      statutoryDay: gstr1Date.getDate(),
      statutoryDateFormatted: formatStatutoryDate(gstr1Date),
      daysRemaining: gstr1Days,
      period,
    });

    // 2. GSTR-2B Auto-generation (14th cutoff)
    const gstr2bDate = getGstr2bGenerationDate(period);
    const gstr2bDays = calculateDaysRemaining(gstr2bDate, referenceDate);
    items.push({
      id: `${client.id}-gstr2b-${period}`,
      clientId: client.id,
      clientName,
      gstin: client.gstin,
      state,
      stateCode,
      scheme,
      event: 'GSTR-2B Generation',
      eventDetail: 'GSTR-2B Auto-generation (IMS Cutoff)',
      statutoryDate: gstr2bDate,
      statutoryDay: gstr2bDate.getDate(),
      statutoryDateFormatted: formatStatutoryDate(gstr2bDate),
      daysRemaining: gstr2bDays,
      period,
    });

    // 3. GSTR-3B
    const gstr3bDate = getGstr3bDueDate(period, scheme, stateCode);
    const gstr3bDays = calculateDaysRemaining(gstr3bDate, referenceDate);
    items.push({
      id: `${client.id}-gstr3b-${period}`,
      clientId: client.id,
      clientName,
      gstin: client.gstin,
      state,
      stateCode,
      scheme,
      event: 'GSTR-3B',
      eventDetail: scheme === 'qrmp' ? 'GSTR-3B Quarterly Summary' : 'GSTR-3B Monthly Return',
      statutoryDate: gstr3bDate,
      statutoryDay: gstr3bDate.getDate(),
      statutoryDateFormatted: formatStatutoryDate(gstr3bDate),
      daysRemaining: gstr3bDays,
      period,
    });
  }

  // Sort upcoming chronologically by default
  return items.sort((a, b) => a.statutoryDate.getTime() - b.statutoryDate.getTime());
}

/**
 * Filters a compliance schedule by event type, scheme, and search term.
 */
export function filterComplianceSchedule(
  items: ComplianceScheduleItem[],
  filters: {
    eventType?: 'all' | ComplianceEventType;
    scheme?: 'all' | SchemeType;
    search?: string;
  }
): ComplianceScheduleItem[] {
  let result = items;

  if (filters.eventType && filters.eventType !== 'all') {
    result = result.filter((item) => item.event === filters.eventType);
  }

  if (filters.scheme && filters.scheme !== 'all') {
    result = result.filter((item) => item.scheme === filters.scheme);
  }

  if (filters.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    result = result.filter(
      (item) =>
        item.clientName.toLowerCase().includes(q) ||
        item.gstin.toLowerCase().includes(q) ||
        item.state.toLowerCase().includes(q)
    );
  }

  return result;
}

export function ComplianceCalendar({
  clients = [],
  events,
  period = '102026',
  referenceDate,
  initialEventType = 'all',
  initialScheme = 'all',
}: ComplianceCalendarProps) {
  const [eventTypeFilter, setEventTypeFilter] = useState<'all' | ComplianceEventType>(initialEventType);
  const [schemeFilter, setSchemeFilter] = useState<'all' | SchemeType>(initialScheme);
  const [searchQuery, setSearchQuery] = useState('');
  const [groupBy, setGroupBy] = useState<'none' | 'event' | 'client'>('none');

  // Compute items if events prop was not explicitly provided
  const rawItems = useMemo(() => {
    if (events && events.length > 0) {
      return events;
    }
    return computeClientComplianceSchedule(clients, period, referenceDate);
  }, [events, clients, period, referenceDate]);

  // Apply filters
  const filteredItems = useMemo(() => {
    return filterComplianceSchedule(rawItems, {
      eventType: eventTypeFilter,
      scheme: schemeFilter,
      search: searchQuery,
    });
  }, [rawItems, eventTypeFilter, schemeFilter, searchQuery]);

  // Period label
  const periodLabel = useMemo(() => {
    try {
      const parsed = parseFp(period);
      return `${parsed.monthName} ${parsed.year}`;
    } catch {
      return period;
    }
  }, [period]);

  return (
    <div className="space-y-6">
      {/* 1. Mandatory Statutory Notices Section */}
      <section
        role="region"
        aria-label="Statutory compliance notices"
        className="rounded-xl border border-line bg-surface p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <h2 className="text-base font-bold tracking-tight text-ink">
              Statutory compliance schedule: verify dates on the GST portal.
            </h2>
            <p className="text-sm text-muted">
              Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.
            </p>
            <p className="text-sm text-muted">
              Interest under Section 50 applies to delayed statutory payments.
            </p>
          </div>
          <div className="inline-flex items-center px-3 py-1.5 rounded-full border border-line bg-background text-xs font-semibold text-ink shrink-0">
            Filing Cycle: {periodLabel}
          </div>
        </div>
      </section>

      {/* 2. Statutory Milestones Timeline Overview */}
      <section
        aria-label="Monthly statutory filing timeline"
        className="rounded-xl border border-line bg-surface/40 p-4 sm:p-5"
      >
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted mb-3">
          Statutory Filing Deadlines ({periodLabel})
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="rounded-lg border border-line bg-background p-3 flex flex-col justify-between min-h-[96px]">
            <div>
              <span className="text-xl font-bold tracking-tight text-ink">11th</span>
              <p className="text-xs font-semibold text-ink mt-0.5">GSTR-1</p>
            </div>
            <p className="text-xs text-muted">Monthly Regular</p>
          </div>

          <div className="rounded-lg border border-line bg-background p-3 flex flex-col justify-between min-h-[96px]">
            <div>
              <span className="text-xl font-bold tracking-tight text-ink">13th</span>
              <p className="text-xs font-semibold text-ink mt-0.5">GSTR-1 / IFF</p>
            </div>
            <p className="text-xs text-muted">QRMP Scheme</p>
          </div>

          <div className="rounded-lg border border-line bg-background p-3 flex flex-col justify-between min-h-[96px]">
            <div>
              <span className="text-xl font-bold tracking-tight text-ink">14th</span>
              <p className="text-xs font-semibold text-ink mt-0.5">GSTR-2B</p>
            </div>
            <p className="text-xs text-muted">Auto-generation Cutoff</p>
          </div>

          <div className="rounded-lg border border-line bg-background p-3 flex flex-col justify-between min-h-[96px]">
            <div>
              <span className="text-xl font-bold tracking-tight text-ink">20th</span>
              <p className="text-xs font-semibold text-ink mt-0.5">GSTR-3B</p>
            </div>
            <p className="text-xs text-muted">Monthly Regular</p>
          </div>

          <div className="rounded-lg border border-line bg-background p-3 flex flex-col justify-between min-h-[96px]">
            <div>
              <span className="text-xl font-bold tracking-tight text-ink">22nd</span>
              <p className="text-xs font-semibold text-ink mt-0.5">GSTR-3B</p>
            </div>
            <p className="text-xs text-muted">QRMP Cat 1 (MH, GJ, KA...)</p>
          </div>

          <div className="rounded-lg border border-line bg-background p-3 flex flex-col justify-between min-h-[96px]">
            <div>
              <span className="text-xl font-bold tracking-tight text-ink">24th</span>
              <p className="text-xs font-semibold text-ink mt-0.5">GSTR-3B</p>
            </div>
            <p className="text-xs text-muted">QRMP Cat 2 (DL, UP, PB...)</p>
          </div>
        </div>
      </section>

      {/* 3. Interactive Filter Bar (>= 48px touch targets) */}
      <section
        aria-label="Filter compliance schedule"
        className="rounded-xl border border-line bg-surface p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-col lg:flex-row gap-4 lg:items-center justify-between">
          {/* Event Filter */}
          <div className="space-y-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              Filter by Event
            </span>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Event type filter">
              {(['all', 'GSTR-1', 'GSTR-2B Generation', 'GSTR-3B'] as const).map((type) => {
                const isActive = eventTypeFilter === type;
                const label =
                  type === 'all'
                    ? 'All Events'
                    : type === 'GSTR-2B Generation'
                    ? 'GSTR-2B Generation'
                    : type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setEventTypeFilter(type)}
                    aria-pressed={isActive}
                    className={`min-h-[48px] px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      isActive
                        ? 'bg-accent text-on-accent'
                        : 'border border-line bg-background text-ink hover:bg-surface'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scheme Filter */}
          <div className="space-y-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              Filter by Scheme
            </span>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Scheme filter">
              {(['all', 'regular', 'qrmp'] as const).map((scheme) => {
                const isActive = schemeFilter === scheme;
                const label =
                  scheme === 'all'
                    ? 'All Schemes'
                    : scheme === 'regular'
                    ? 'Regular'
                    : 'QRMP';
                return (
                  <button
                    key={scheme}
                    type="button"
                    onClick={() => setSchemeFilter(scheme)}
                    aria-pressed={isActive}
                    className={`min-h-[48px] px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      isActive
                        ? 'bg-accent text-on-accent'
                        : 'border border-line bg-background text-ink hover:bg-surface'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Search & Grouping Options */}
        <div className="flex flex-col sm:flex-row gap-3 pt-3 border-t border-line sm:items-center justify-between">
          <div className="w-full sm:max-w-md">
            <label htmlFor="calendar-search" className="sr-only">
              Search client name, GSTIN or state
            </label>
            <input
              id="calendar-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by client name, GSTIN, or state..."
              className="w-full min-h-[48px] px-4 py-2.5 rounded-lg border border-line bg-background text-sm text-ink placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-muted">Group:</span>
            <button
              type="button"
              onClick={() => setGroupBy('none')}
              aria-pressed={groupBy === 'none'}
              className={`min-h-[48px] px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                groupBy === 'none'
                  ? 'bg-ink text-background'
                  : 'border border-line bg-background text-ink hover:bg-surface'
              }`}
            >
              Timeline
            </button>
            <button
              type="button"
              onClick={() => setGroupBy('event')}
              aria-pressed={groupBy === 'event'}
              className={`min-h-[48px] px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                groupBy === 'event'
                  ? 'bg-ink text-background'
                  : 'border border-line bg-background text-ink hover:bg-surface'
              }`}
            >
              By Event
            </button>
            <button
              type="button"
              onClick={() => setGroupBy('client')}
              aria-pressed={groupBy === 'client'}
              className={`min-h-[48px] px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                groupBy === 'client'
                  ? 'bg-ink text-background'
                  : 'border border-line bg-background text-ink hover:bg-surface'
              }`}
            >
              By Client
            </button>
          </div>
        </div>
      </section>

      {/* 4. Client Schedule View */}
      <section aria-label="Upcoming statutory schedule" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold tracking-tight text-ink">
            Upcoming Statutory Deadlines
            <span className="ml-2 text-sm font-normal text-muted">
              ({filteredItems.length} {filteredItems.length === 1 ? 'event' : 'events'})
            </span>
          </h2>
        </div>

        {filteredItems.length === 0 ? (
          <div className="rounded-xl border border-line bg-surface p-8 text-center space-y-3">
            <h3 className="text-base font-semibold text-ink">No compliance deadlines found</h3>
            <p className="text-sm text-muted max-w-md mx-auto">
              No statutory events match your current filter criteria. Try clearing search filters or add client businesses to your firm workspace.
            </p>
            <div className="pt-2">
              <Link
                href="/app/clients/new"
                className="inline-flex items-center justify-center rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover transition-colors min-h-[48px]"
              >
                Add Client Business
              </Link>
            </div>
          </div>
        ) : groupBy === 'event' ? (
          <div className="space-y-6">
            {(['GSTR-1', 'GSTR-2B Generation', 'GSTR-3B'] as const).map((evType) => {
              const groupItems = filteredItems.filter((it) => it.event === evType);
              if (groupItems.length === 0) return null;
              return (
                <div key={evType} className="space-y-3">
                  <div className="flex items-center gap-2 border-b border-line pb-2">
                    <h3 className="text-base font-bold text-ink">{evType}</h3>
                    <span className="text-xs text-muted">({groupItems.length} clients)</span>
                  </div>
                  <ScheduleTable items={groupItems} />
                </div>
              );
            })}
          </div>
        ) : groupBy === 'client' ? (
          <div className="space-y-6">
            {Array.from(new Set(filteredItems.map((it) => it.clientId))).map((clientId) => {
              const clientItems = filteredItems.filter((it) => it.clientId === clientId);
              const first = clientItems[0];
              return (
                <div key={clientId} className="space-y-3 rounded-xl border border-line bg-surface/30 p-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-line pb-3">
                    <div>
                      <h3 className="text-base font-bold text-ink">{first.clientName}</h3>
                      <p className="text-xs text-muted">
                        GSTIN: {first.gstin} | State: {first.state} | Scheme:{' '}
                        {first.scheme === 'qrmp' ? 'QRMP' : 'Regular'}
                      </p>
                    </div>
                    <Link
                      href={`/app/clients/${clientId}`}
                      className="inline-flex items-center justify-center rounded-lg border border-line bg-background px-4 py-2 text-xs font-semibold text-ink hover:bg-surface transition-colors min-h-[48px]"
                    >
                      View Workspace
                    </Link>
                  </div>
                  <ScheduleTable items={clientItems} hideClientCol={true} />
                </div>
              );
            })}
          </div>
        ) : (
          <ScheduleTable items={filteredItems} />
        )}
      </section>
    </div>
  );
}

function ScheduleTable({
  items,
  hideClientCol = false,
}: {
  items: ComplianceScheduleItem[];
  hideClientCol?: boolean;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-background">
      <table className="w-full text-left border-collapse text-sm">
        <thead className="border-b border-line bg-surface/60 text-xs font-semibold uppercase tracking-wider text-muted">
          <tr>
            {!hideClientCol && (
              <>
                <th scope="col" className="px-4 py-3">
                  Client Name
                </th>
                <th scope="col" className="px-4 py-3">
                  GSTIN
                </th>
                <th scope="col" className="px-4 py-3">
                  State
                </th>
                <th scope="col" className="px-4 py-3">
                  Scheme
                </th>
              </>
            )}
            <th scope="col" className="px-4 py-3">
              Event
            </th>
            <th scope="col" className="px-4 py-3">
              Statutory Date
            </th>
            <th scope="col" className="px-4 py-3">
              Days Remaining
            </th>
            <th scope="col" className="px-4 py-3 text-right">
              Action
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {items.map((item) => {
            const daySuffix = getDayWithSuffix(item.statutoryDay);
            const isDueToday = item.daysRemaining === 0;
            const isOverdue = item.daysRemaining < 0;

            return (
              <tr
                key={item.id}
                className="hover:bg-surface/30 transition-colors"
                data-testid={`row-${item.event}-${item.scheme}-${item.stateCode}`}
              >
                {!hideClientCol && (
                  <>
                    <td className="px-4 py-3 font-semibold text-ink">
                      {item.clientName}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-muted">
                      {item.gstin}
                    </td>
                    <td className="px-4 py-3 text-muted">
                      {item.state}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium border border-line ${
                          item.scheme === 'qrmp'
                            ? 'bg-surface text-ink font-semibold'
                            : 'bg-background text-muted'
                        }`}
                      >
                        {item.scheme === 'qrmp' ? 'QRMP' : 'Regular'}
                      </span>
                    </td>
                  </>
                )}
                <td className="px-4 py-3">
                  <div className="font-semibold text-ink">{item.event}</div>
                  <div className="text-xs text-muted">{item.eventDetail}</div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-bold text-ink">{daySuffix}</span>
                    <span className="text-xs text-muted">
                      ({item.statutoryDateFormatted})
                    </span>
                  </div>
                </td>
                <td className="px-4 py-3">
                  {isOverdue ? (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-bold border border-line bg-surface text-ink">
                      Action overdue ({Math.abs(item.daysRemaining)}d)
                    </span>
                  ) : isDueToday ? (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-bold bg-accent text-on-accent">
                      Due today
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium text-muted border border-line bg-background">
                      {item.daysRemaining} days remaining
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center justify-end gap-2">
                    <Link
                      href={`/app/clients/${item.clientId}`}
                      className="inline-flex items-center justify-center rounded-lg border border-line bg-background px-3 py-2 text-xs font-semibold text-ink hover:bg-surface transition-colors min-h-[48px]"
                    >
                      Client
                    </Link>
                    <Link
                      href={`/app/clients/${item.clientId}/reconciliation`}
                      className="inline-flex items-center justify-center rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-on-accent hover:bg-accent-hover transition-colors min-h-[48px]"
                    >
                      Reconcile
                    </Link>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
