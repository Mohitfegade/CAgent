'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { OwnerAccess } from '@/components/clients/OwnerAccess';
import { ReturnsTabContent } from '@/components/exports';
import type { ClientListItem } from '@/lib/clients/types';
import type { Client } from '@/lib/domain/tenancy';

export type ClientTabId = 'overview' | 'bills' | 'sales' | 'gstr2b' | 'reconciliation' | 'eway' | 'gstr3b' | 'cases' | 'returns';

export interface DetailTabsProps {
  client: ClientListItem;
  clientRecord?: Client | null;
  isFirmAdmin: boolean;
  initialTab?: ClientTabId;
  children?: React.ReactNode;
}

interface TabOption {
  id: ClientTabId;
  label: string;
}

const TABS: TabOption[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'bills', label: 'Bills' },
  { id: 'sales', label: 'Outward Sales' },
  { id: 'gstr2b', label: 'GSTR-2B' },
  { id: 'reconciliation', label: 'Reconciliation' },
  { id: 'eway', label: 'E-Way Bills' },
  { id: 'gstr3b', label: 'GSTR-3B' },
  { id: 'cases', label: 'Cases' },
  { id: 'returns', label: 'Returns' },
];

export function DetailTabs({
  client,
  clientRecord,
  isFirmAdmin,
  initialTab,
  children,
}: DetailTabsProps) {
  const pathname = usePathname();
  const isOnBillsRoute = pathname?.endsWith('/bills') || pathname?.includes('/bills');
  const isOnSalesRoute = pathname?.endsWith('/sales') || pathname?.includes('/sales');
  const isOnGstr2bRoute = pathname?.endsWith('/gstr2b') || pathname?.includes('/gstr2b');
  const isOnReconciliationRoute = pathname?.endsWith('/reconciliation') || pathname?.includes('/reconciliation');
  const isOnCasesRoute = pathname?.endsWith('/cases') || pathname?.includes('/cases');
  const isOnEwayRoute = pathname?.endsWith('/eway') || pathname?.includes('/eway');
  const isOnGstr3bRoute = pathname?.endsWith('/gstr3b') || pathname?.includes('/gstr3b');

  // Determine starting tab from pathname or initialTab prop
  const defaultTab: ClientTabId = isOnBillsRoute
    ? 'bills'
    : isOnSalesRoute
      ? 'sales'
      : isOnGstr2bRoute
        ? 'gstr2b'
        : isOnReconciliationRoute
          ? 'reconciliation'
          : isOnCasesRoute
            ? 'cases'
            : isOnEwayRoute
              ? 'eway'
              : isOnGstr3bRoute
                ? 'gstr3b'
                : (initialTab ?? 'overview');

  const [activeTab, setActiveTab] = useState<ClientTabId>(defaultTab);

  return (
    <div className="space-y-6">
      {/* Tab Navigation */}
      <nav
        aria-label="Client sections"
        role="tablist"
        className="flex items-center gap-2 border-b border-line overflow-x-auto pb-px"
      >
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;

          const tabClasses = `inline-flex items-center px-4 py-3 text-sm font-semibold whitespace-nowrap transition-colors border-b-2 min-h-[48px] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
            isActive
              ? 'border-accent text-ink'
              : 'border-transparent text-muted hover:text-ink hover:border-line'
          }`;

          // If on a sub-route and clicking Overview, navigate back to client overview
          if (tab.id === 'overview' && (isOnBillsRoute || isOnSalesRoute || isOnGstr2bRoute || isOnReconciliationRoute || isOnCasesRoute || isOnEwayRoute || isOnGstr3bRoute)) {
            return (
              <Link
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                aria-controls={`tabpanel-${tab.id}`}
                id={`tab-${tab.id}`}
                href={`/app/clients/${client.id}`}
                className={tabClasses}
              >
                {tab.label}
              </Link>
            );
          }

          // If clicking Bills and not on bills route, navigate cleanly
          if (tab.id === 'bills' && !isOnBillsRoute) {
            return (
              <Link
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                aria-controls={`tabpanel-${tab.id}`}
                id={`tab-${tab.id}`}
                href={`/app/clients/${client.id}/bills`}
                className={tabClasses}
              >
                {tab.label}
              </Link>
            );
          }

          // If clicking Outward Sales and not on sales route, navigate cleanly
          if (tab.id === 'sales' && !isOnSalesRoute) {
            return (
              <Link
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                aria-controls={`tabpanel-${tab.id}`}
                id={`tab-${tab.id}`}
                href={`/app/clients/${client.id}/sales`}
                className={tabClasses}
              >
                {tab.label}
              </Link>
            );
          }

          // If clicking GSTR-2B and not on gstr2b route, navigate cleanly
          if (tab.id === 'gstr2b' && !isOnGstr2bRoute) {
            return (
              <Link
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                aria-controls={`tabpanel-${tab.id}`}
                id={`tab-${tab.id}`}
                href={`/app/clients/${client.id}/gstr2b`}
                className={tabClasses}
              >
                {tab.label}
              </Link>
            );
          }

          // If clicking Reconciliation and not on reconciliation route, navigate cleanly
          if (tab.id === 'reconciliation' && !isOnReconciliationRoute) {
            return (
              <Link
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                aria-controls={`tabpanel-${tab.id}`}
                id={`tab-${tab.id}`}
                href={`/app/clients/${client.id}/reconciliation`}
                className={tabClasses}
              >
                {tab.label}
              </Link>
            );
          }

          // If clicking Cases and not on cases route, navigate cleanly
          if (tab.id === 'cases' && !isOnCasesRoute) {
            return (
              <Link
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                aria-controls={`tabpanel-${tab.id}`}
                id={`tab-${tab.id}`}
                href={`/app/clients/${client.id}/cases`}
                className={tabClasses}
              >
                {tab.label}
              </Link>
            );
          }

          // If clicking E-Way Bills and not on eway route, navigate cleanly
          if (tab.id === 'eway' && !isOnEwayRoute) {
            return (
              <Link
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                aria-controls={`tabpanel-${tab.id}`}
                id={`tab-${tab.id}`}
                href={`/app/clients/${client.id}/eway`}
                className={tabClasses}
              >
                {tab.label}
              </Link>
            );
          }

          // If clicking GSTR-3B and not on gstr3b route, navigate cleanly
          if (tab.id === 'gstr3b' && !isOnGstr3bRoute) {
            return (
              <Link
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                aria-controls={`tabpanel-${tab.id}`}
                id={`tab-${tab.id}`}
                href={`/app/clients/${client.id}/gstr3b`}
                className={tabClasses}
              >
                {tab.label}
              </Link>
            );
          }

          // In-page tab button switching for local tabs
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              aria-controls={`tabpanel-${tab.id}`}
              id={`tab-${tab.id}`}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={tabClasses}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* Tab Panels */}
      <div className="pt-2">
        {activeTab === 'overview' && (
          <div
            role="tabpanel"
            id="tabpanel-overview"
            aria-labelledby="tab-overview"
            className="space-y-8"
          >
            {/* Overview Details Grid */}
            <section
              aria-label="Business overview"
              className="rounded-xl border border-line bg-surface/30 p-6 space-y-6"
            >
              <h2 className="text-lg font-semibold text-ink">
                Business details
              </h2>

              <dl className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6 text-sm">
                <div>
                  <dt className="text-xs text-muted uppercase tracking-wider">Legal Name</dt>
                  <dd className="mt-1 font-medium text-ink">{client.names.legal_name}</dd>
                </div>

                <div>
                  <dt className="text-xs text-muted uppercase tracking-wider">Trade Name</dt>
                  <dd className="mt-1 font-medium text-ink">{client.names.trade_name || '—'}</dd>
                </div>

                <div>
                  <dt className="text-xs text-muted uppercase tracking-wider">GSTIN</dt>
                  <dd className="mt-1 font-mono font-medium text-ink">{client.gstin}</dd>
                </div>

                <div>
                  <dt className="text-xs text-muted uppercase tracking-wider">State</dt>
                  <dd className="mt-1 font-medium text-ink">{client.state_name}</dd>
                </div>

                <div>
                  <dt className="text-xs text-muted uppercase tracking-wider">GST Scheme</dt>
                  <dd className="mt-1 font-medium capitalize text-ink">{client.scheme}</dd>
                </div>

                <div>
                  <dt className="text-xs text-muted uppercase tracking-wider">Turnover Band</dt>
                  <dd className="mt-1 font-medium text-ink">
                    {clientRecord?.aato_band === 'below_40l' && 'Below ₹40 Lakhs'}
                    {clientRecord?.aato_band === '40l_to_1_5cr' && '₹40 Lakhs to ₹1.5 Crore'}
                    {clientRecord?.aato_band === '1_5cr_to_5cr' && '₹1.5 Crore to ₹5 Crore'}
                    {clientRecord?.aato_band === 'above_5cr' && 'Above ₹5 Crore'}
                    {!clientRecord?.aato_band && '—'}
                  </dd>
                </div>

                <div>
                  <dt className="text-xs text-muted uppercase tracking-wider">Supplies</dt>
                  <dd className="mt-1 font-medium text-ink">
                    {clientRecord?.sells_taxable && clientRecord?.sells_exempt && 'Taxable and exempt goods'}
                    {clientRecord?.sells_taxable && !clientRecord?.sells_exempt && 'Taxable goods only'}
                    {!clientRecord?.sells_taxable && clientRecord?.sells_exempt && 'Exempt goods only'}
                    {!clientRecord && '—'}
                  </dd>
                </div>

                <div>
                  <dt className="text-xs text-muted uppercase tracking-wider">Preferred Language</dt>
                  <dd className="mt-1 font-medium text-ink">
                    {clientRecord?.language === 'en' && 'English'}
                    {clientRecord?.language === 'hi' && 'Hindi (हिंदी)'}
                    {clientRecord?.language === 'mr' && 'Marathi (मराठी)'}
                    {!clientRecord?.language && 'English'}
                  </dd>
                </div>

                <div>
                  <dt className="text-xs text-muted uppercase tracking-wider">Compliance Status</dt>
                  <dd className="mt-1 font-medium text-ink">{client.status_label}</dd>
                </div>
              </dl>
            </section>

            {/* Owner Access Section */}
            <section aria-label="Shop owner access">
              <OwnerAccess clientId={client.id} isFirmAdmin={isFirmAdmin} />
            </section>
          </div>
        )}

        {/* Bills Tab Panel: Renders live bills content (Coming next is removed) */}
        {activeTab === 'bills' && (
          <div role="tabpanel" id="tabpanel-bills" aria-labelledby="tab-bills">
            {children ? (
              children
            ) : (
              <div className="p-8 text-center rounded-xl border border-line bg-surface/30 space-y-4">
                <p className="text-base text-ink font-medium">
                  Manage purchase and sales bills for this client.
                </p>
                <Link
                  href={`/app/clients/${client.id}/bills`}
                  className="inline-flex items-center justify-center min-h-[48px] px-6 py-2.5 rounded-[8px] bg-ink text-background font-medium hover:bg-ink/90 transition-colors"
                >
                  Go to bills dashboard →
                </Link>
              </div>
            )}
          </div>
        )}

        {activeTab === 'gstr2b' && (
          <div role="tabpanel" id="tabpanel-gstr2b" aria-labelledby="tab-gstr2b">
            {children ? (
              children
            ) : (
              <div className="p-8 text-center rounded-xl border border-line bg-surface/30 space-y-4">
                <p className="text-base text-ink font-medium">
                  Import and inspect GSTR-2B government records for this client.
                </p>
                <Link
                  href={`/app/clients/${client.id}/gstr2b`}
                  className="inline-flex items-center justify-center min-h-[48px] px-6 py-2.5 rounded-[8px] bg-ink text-background font-medium hover:bg-ink/90 transition-colors"
                >
                  Go to GSTR-2B dashboard →
                </Link>
              </div>
            )}
          </div>
        )}

        {activeTab === 'reconciliation' && (
          <div role="tabpanel" id="tabpanel-reconciliation" aria-labelledby="tab-reconciliation">
            {children ? (
              children
            ) : (
              <div className="p-8 text-center rounded-xl border border-line bg-surface/30 space-y-4">
                <p className="text-base text-ink font-medium">
                  Reconcile purchase invoices against GSTR-2B government inward records.
                </p>
                <Link
                  href={`/app/clients/${client.id}/reconciliation`}
                  className="inline-flex items-center justify-center min-h-[48px] px-6 py-2.5 rounded-[8px] bg-ink text-background font-medium hover:bg-ink/90 transition-colors"
                >
                  Go to reconciliation workspace →
                </Link>
              </div>
            )}
          </div>
        )}

        {activeTab === 'cases' && (
          <div role="tabpanel" id="tabpanel-cases" aria-labelledby="tab-cases">
            {children ? (
              children
            ) : (
              <div className="p-8 text-center rounded-xl border border-line bg-surface/30 space-y-4">
                <p className="text-base text-ink font-medium">
                  Group unresolved missing or mismatched invoices by supplier and draft follow-up reminders.
                </p>
                <Link
                  href={`/app/clients/${client.id}/cases`}
                  className="inline-flex items-center justify-center min-h-[48px] px-6 py-2.5 rounded-[8px] bg-ink text-background font-medium hover:bg-ink/90 transition-colors"
                >
                  View Supplier Cases →
                </Link>
              </div>
            )}
          </div>
        )}

        {activeTab === 'returns' && (
          <div role="tabpanel" id="tabpanel-returns" aria-labelledby="tab-returns">
            <ReturnsTabContent client={client} isFirmAdmin={isFirmAdmin} />
          </div>
        )}
      </div>
    </div>
  );
}

export default DetailTabs;
