'use client';

import React, { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { formatRupees } from '@/lib/recon/itc-risk';
import { startReconciliationRun } from '@/lib/recon/run';
import { ImsCountdownBanner } from './ImsCountdownBanner';
import { PendingDeadlineStrip, type PendingItemDeadline } from './PendingDeadlineStrip';
import { SupplierReliabilityPanel, type SupplierReliabilityStat } from './SupplierReliabilityPanel';
import { ReconResultsTable, type ReconItemDetail } from './ReconResultsTable';
import { CreateCasesButton } from '@/components/cases/CreateCasesButton';

export interface ReconciliationManagerProps {
  clientId: string;
  clientGstin: string;
  clientScheme?: 'regular' | 'qrmp';
  periodFp: string;
  availablePeriods: string[];
  initialRun: {
    id: string;
    period_fp: string;
    total_itc_at_risk: number;
    counts: Record<string, number>;
    created_at: string;
  } | null;
  items: ReconItemDetail[];
}

export function ReconciliationManager({
  clientId,
  clientScheme = 'regular',
  periodFp: defaultPeriodFp,
  availablePeriods,
  initialRun,
  items,
}: ReconciliationManagerProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selectedPeriod, setSelectedPeriod] = useState(defaultPeriodFp);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Compute pending items for PendingDeadlineStrip
  const pendingItems: PendingItemDeadline[] = items
    .filter((i) => i.pending_deadline && (i.ims_suggestion === 'pending' || i.gstr2b_records?.is_credit_note))
    .map((i) => ({
      id: i.id,
      docNo: i.invoices?.invoice_no || i.gstr2b_records?.doc_no || 'Unknown Doc',
      supplierName:
        i.invoices?.suppliers?.name ||
        i.gstr2b_records?.supplier_name ||
        'Vendor',
      isCreditNote: Boolean(i.gstr2b_records?.is_credit_note),
      deadline: i.pending_deadline!,
      amount: Math.abs(i.diff_tax || i.itc_at_risk || 0),
    }));

  // Compute real supplier reliability statistics from real rows
  const supplierStatMap = new Map<string, SupplierReliabilityStat>();
  for (const item of items) {
    const gstin = item.invoices?.suppliers?.gstin || item.gstr2b_records?.supplier_gstin || 'UNKNOWN';
    const name = item.invoices?.suppliers?.name || item.gstr2b_records?.supplier_name || gstin;

    let stat = supplierStatMap.get(gstin);
    if (!stat) {
      stat = {
        supplierGstin: gstin,
        supplierName: name,
        totalInvoicesInBooks: 0,
        foundInGstr2bCount: 0,
        missingInGstr2bCount: 0,
        itcAtRiskRupees: 0,
      };
      supplierStatMap.set(gstin, stat);
    }

    if (item.invoices) {
      stat.totalInvoicesInBooks += 1;
      if (item.status === 'matched' || item.status === 'fuzzy_match' || item.status === 'period_shift') {
        stat.foundInGstr2bCount += 1;
      } else if (item.status === 'missing_in_2b') {
        stat.missingInGstr2bCount += 1;
      }
    }
    if (item.itc_at_risk > 0) {
      stat.itcAtRiskRupees += item.itc_at_risk;
    }
  }

  const supplierStats = Array.from(supplierStatMap.values()).sort(
    (a, b) => b.itcAtRiskRupees - a.itcAtRiskRupees
  );

  const handleRunRecon = () => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await startReconciliationRun(clientId, selectedPeriod);
      if (!res.success) {
        setErrorMsg(res.error || 'Reconciliation failed.');
      } else {
        router.refresh();
      }
    });
  };

  const handlePeriodChange = (newPeriod: string) => {
    setSelectedPeriod(newPeriod);
    router.push(`/app/clients/${clientId}/reconciliation?period=${newPeriod}`);
  };

  const itcAtRisk = initialRun?.total_itc_at_risk || 0;
  const counts = initialRun?.counts || {};

  return (
    <div className="space-y-6">
      {/* Top Controls: Period Picker & Trigger Run Action */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-4 rounded-xl border border-line bg-surface shadow-xs">
        <div className="flex items-center gap-3">
          <label htmlFor="period-selector" className="text-xs font-semibold uppercase tracking-wider text-muted">
            Return Period:
          </label>
          <select
            id="period-selector"
            value={selectedPeriod}
            onChange={(e) => handlePeriodChange(e.target.value)}
            className="min-h-[48px] px-3 rounded-lg bg-surface-subtle border border-line text-sm font-semibold text-ink focus:outline-hidden focus:ring-2 focus:ring-accent"
          >
            {availablePeriods.map((p) => (
              <option key={p} value={p}>
                {p.slice(0, 2)}/{p.slice(2)}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={isPending}
            onClick={handleRunRecon}
            className="min-h-[48px] px-6 py-2.5 rounded-lg bg-accent text-surface text-sm font-semibold hover:bg-accent/90 focus:outline-hidden focus:ring-2 focus:ring-accent disabled:opacity-50 transition-colors shadow-2xs"
          >
            {isPending ? 'Running Matching Engine...' : 'Re-run Reconciliation'}
          </button>

          <CreateCasesButton runId={initialRun?.id} clientId={clientId} />
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-danger/30 bg-danger/10 p-4 text-xs font-medium text-danger">
          {errorMsg}
        </div>
      )}

      {/* Primary Headline: ITC at Risk & Status Counts in Words */}
      <div className="rounded-xl border border-line bg-surface p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2 border-b border-line pb-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-muted">
              Input Tax Credit Exposure
            </div>
            <div className="text-3xl font-extrabold text-ink font-mono tracking-tight mt-1">
              {formatRupees(itcAtRisk)}
              <span className="text-sm font-medium text-muted ml-2">of credit at risk</span>
            </div>
          </div>

          {initialRun?.created_at && (
            <div className="text-xs text-muted">
              Last reconciled:{' '}
              {new Date(initialRun.created_at).toLocaleString('en-IN', {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </div>
          )}
        </div>

        {/* Counts in Words */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="p-3 rounded-lg bg-surface-subtle border border-line">
            <div className="text-2xs font-semibold uppercase text-muted">Matched</div>
            <div className="text-lg font-mono font-bold text-ink mt-0.5">
              {counts.matched || 0}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-surface-subtle border border-line">
            <div className="text-2xs font-semibold uppercase text-muted">Fuzzy Matched</div>
            <div className="text-lg font-mono font-bold text-ink mt-0.5">
              {counts.fuzzy_match || 0}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-surface-subtle border border-line">
            <div className="text-2xs font-semibold uppercase text-muted">Period Shift</div>
            <div className="text-lg font-mono font-bold text-ink mt-0.5">
              {counts.period_shift || 0}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-surface-subtle border border-line">
            <div className="text-2xs font-semibold uppercase text-warn">Discrepancies</div>
            <div className="text-lg font-mono font-bold text-warn mt-0.5">
              {counts.mismatch || 0}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-surface-subtle border border-line">
            <div className="text-2xs font-semibold uppercase text-danger">Missing in 2B</div>
            <div className="text-lg font-mono font-bold text-danger mt-0.5">
              {counts.missing_in_2b || 0}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-surface-subtle border border-line">
            <div className="text-2xs font-semibold uppercase text-muted">Missing in Books</div>
            <div className="text-lg font-mono font-bold text-ink mt-0.5">
              {counts.missing_in_books || 0}
            </div>
          </div>
        </div>
      </div>

      {/* 14th Auto-Generation Countdown Banner */}
      <ImsCountdownBanner
        periodFp={selectedPeriod}
        scheme={clientScheme}
        hasPendingActions={pendingItems.length > 0}
      />

      {/* Pending Statutory Action Caps Strip */}
      <PendingDeadlineStrip pendingItems={pendingItems} />

      {/* Supplier Filing Reliability Panel */}
      {supplierStats.length > 0 && (
        <SupplierReliabilityPanel stats={supplierStats} />
      )}

      {/* Itemized Reconciliation Results Grid */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-ink">
          Inward Invoices & GSTR-2B Records ({items.length})
        </h3>
        <ReconResultsTable items={items} />
      </div>
    </div>
  );
}
