'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { BatchApproveModal } from './BatchApproveModal';

export interface StatusBreakdown {
  /** Invoices requiring human attention (critical/warning flags or low confidence) */
  needsReview: number;
  /** Invoices extracted cleanly or saved as editable drafts */
  draft: number;
  /** Approved bills (document done / invoice approved) */
  approved: number;
  /** Rejected bills (document failed / invoice rejected) */
  rejected: number;
  /** Invoices currently queued or undergoing vision extraction */
  processing: number;
}

export interface ExceptionsQueueHeaderProps {
  /** Client UUID */
  clientId: string;
  /** Current active queue view */
  activeView: 'exceptions' | 'all';
  /** Total count of exceptions needing review */
  exceptionsCount: number;
  /** Total count of all bills */
  allBillsCount: number;
  /** Total count of clean bills eligible for batch approval */
  cleanBillsCount: number;
  /** Optional aggregate monetary value of clean bills in INR */
  cleanBillsTotalAmount?: number | null;
  /** Status counters breakdown */
  statusBreakdown: StatusBreakdown;
  /** Optional currently selected month filter to preserve across view switching */
  selectedMonth?: string;
  /** Optional container class name */
  className?: string;
  /** Optional callback invoked upon batch approval success */
  onBatchApproveSuccess?: () => void;
}

/**
 * ExceptionsQueueHeader provides the accountant-facing control bar for purchase bill reviews:
 * - View toggle tabs: "Exceptions (X)" vs "All Bills (Y)".
 * - Status counter cards/pills:
 *   * Needs Review (highlighted with solid ink border, count)
 *   * Draft (count)
 *   * Approved / Done (count)
 *   * Rejected / Failed (count)
 *   * Processing (count)
 * - "Approve Clean Bills (N)" button:
 *   * Enabled only if clean bills exist (0 critical/warning flags, confidence >= 0.92).
 *   * Opens `BatchApproveModal`.
 *   * Minimum 48px tap target.
 * - Strictly semantic design tokens only, zero hardcoded hex colors.
 */
export function ExceptionsQueueHeader({
  clientId,
  activeView,
  exceptionsCount,
  allBillsCount,
  cleanBillsCount,
  cleanBillsTotalAmount,
  statusBreakdown,
  selectedMonth,
  className = '',
  onBatchApproveSuccess,
}: ExceptionsQueueHeaderProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);

  const monthParam =
    selectedMonth && selectedMonth !== 'all'
      ? `&month=${encodeURIComponent(selectedMonth)}`
      : '';

  const exceptionsHref = `/app/clients/${clientId}/bills?view=exceptions${monthParam}`;
  const allBillsHref = `/app/clients/${clientId}/bills?view=all${monthParam}`;

  const hasCleanBills = cleanBillsCount > 0;

  return (
    <div className={`space-y-6 ${className}`.trim()}>
      {/* Top Bar: View Tabs + Batch Approve Action */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        {/* Toggle Tabs */}
        <div
          role="tablist"
          aria-label="Bill queue views"
          className="inline-flex items-center p-1 rounded-xl bg-surface border border-line gap-1 self-start sm:self-auto"
        >
          <Link
            role="tab"
            aria-selected={activeView === 'exceptions'}
            href={exceptionsHref}
            className={`min-h-[48px] px-5 py-2.5 rounded-[8px] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors border focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
              activeView === 'exceptions'
                ? 'bg-ink text-background border-ink shadow-xs'
                : 'bg-transparent text-muted hover:text-ink border-transparent hover:bg-background/60'
            }`}
          >
            <span>Exceptions</span>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                activeView === 'exceptions'
                  ? 'bg-background text-ink'
                  : 'bg-background text-muted border border-line'
              }`}
            >
              {exceptionsCount}
            </span>
          </Link>

          <Link
            role="tab"
            aria-selected={activeView === 'all'}
            href={allBillsHref}
            className={`min-h-[48px] px-5 py-2.5 rounded-[8px] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors border focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
              activeView === 'all'
                ? 'bg-ink text-background border-ink shadow-xs'
                : 'bg-transparent text-muted hover:text-ink border-transparent hover:bg-background/60'
            }`}
          >
            <span>All Bills</span>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                activeView === 'all'
                  ? 'bg-background text-ink'
                  : 'bg-background text-muted border border-line'
              }`}
            >
              {allBillsCount}
            </span>
          </Link>
        </div>

        {/* Batch Approve Clean Bills Button */}
        <div>
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            disabled={!hasCleanBills}
            aria-disabled={!hasCleanBills}
            title={
              hasCleanBills
                ? `Batch approve ${cleanBillsCount} clean bills`
                : 'No clean bills meet automated approval criteria'
            }
            className={`min-h-[48px] px-5 py-2.5 rounded-[8px] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-all border focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
              hasCleanBills
                ? 'bg-ink text-background border-ink hover:opacity-90 shadow-xs cursor-pointer'
                : 'bg-surface text-muted/60 border-line cursor-not-allowed opacity-60'
            }`}
          >
            <span>Approve Clean Bills</span>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                hasCleanBills
                  ? 'bg-background text-ink'
                  : 'bg-background/50 text-muted/60'
              }`}
            >
              {cleanBillsCount}
            </span>
          </button>
        </div>
      </div>

      {/* Status Counters Breakdown Cards / Pills */}
      <div
        role="region"
        aria-label="Invoice status counts breakdown"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3"
      >
        {/* 1. Needs Review (Highlighted with solid ink border) */}
        <div
          className={`p-3.5 rounded-xl bg-surface border-2 border-solid border-ink space-y-1 transition-shadow ${
            statusBreakdown.needsReview > 0 ? 'shadow-xs' : ''
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-ink">
            <span>Needs Review</span>
            <span className="w-2 h-2 rounded-full bg-ink shrink-0" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold font-mono text-ink">
            {statusBreakdown.needsReview}
          </p>
          <p className="text-[11px] text-muted font-medium">Flags to resolve</p>
        </div>

        {/* 2. Draft */}
        <div className="p-3.5 rounded-xl bg-surface border border-line space-y-1">
          <div className="text-xs font-semibold text-muted">Draft</div>
          <p className="text-2xl font-bold font-mono text-ink">
            {statusBreakdown.draft}
          </p>
          <p className="text-[11px] text-muted font-medium">Ready for review</p>
        </div>

        {/* 3. Approved / Done */}
        <div className="p-3.5 rounded-xl bg-surface border border-line space-y-1">
          <div className="text-xs font-semibold text-muted">Approved / Done</div>
          <p className="text-2xl font-bold font-mono text-ink">
            {statusBreakdown.approved}
          </p>
          <p className="text-[11px] text-muted font-medium">ITC pending</p>
        </div>

        {/* 4. Rejected / Failed */}
        <div className="p-3.5 rounded-xl bg-surface border-2 border-dashed border-line space-y-1">
          <div className="text-xs font-semibold text-muted">Rejected / Failed</div>
          <p className="text-2xl font-bold font-mono text-ink">
            {statusBreakdown.rejected}
          </p>
          <p className="text-[11px] text-muted font-medium">Photo requested / error</p>
        </div>

        {/* 5. Processing */}
        <div className="p-3.5 rounded-xl bg-surface border-2 border-dotted border-line space-y-1 col-span-2 sm:col-span-1">
          <div className="text-xs font-semibold text-muted">Processing</div>
          <p className="text-2xl font-bold font-mono text-ink">
            {statusBreakdown.processing}
          </p>
          <p className="text-[11px] text-muted font-medium">AI reading bill</p>
        </div>
      </div>

      {/* Confirmation Modal */}
      <BatchApproveModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        clientId={clientId}
        cleanBillsCount={cleanBillsCount}
        totalAmount={cleanBillsTotalAmount}
        onSuccess={onBatchApproveSuccess}
      />
    </div>
  );
}

export interface BillPreviewButtonProps {
  storagePath: string;
  originalName?: string;
  onPreviewUrl: (storagePath: string) => Promise<string | null>;
  className?: string;
}

/**
 * Accessible button for generating signed 5-minute preview URLs and opening in a new tab.
 * Minimum 48px tap target, semantic tokens only.
 */
export function BillPreviewButton({
  storagePath,
  originalName,
  onPreviewUrl,
  className = '',
}: BillPreviewButtonProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePreview = async () => {
    try {
      setLoading(true);
      setError(null);
      const url = await onPreviewUrl(storagePath);
      if (url) {
        window.open(url, '_blank', 'noopener,noreferrer');
      } else {
        setError('Preview unavailable');
      }
    } catch {
      setError('Preview error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handlePreview}
      disabled={loading}
      aria-label={`Preview ${originalName || 'bill'}`}
      className={`inline-flex items-center justify-center min-h-[48px] px-3.5 py-2 text-sm font-semibold text-ink rounded-[8px] hover:bg-surface border border-transparent hover:border-line transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50 ${className}`.trim()}
    >
      {loading ? 'Opening...' : error || 'Preview'}
    </button>
  );
}

export interface ExceptionsMonthFilterProps {
  clientId: string;
  activeView: 'exceptions' | 'all';
  selectedMonth: string;
  availableMonths: Array<{ fp: string; label: string }>;
}

/**
 * Month dropdown selector preserving current view tab.
 * Minimum 48px tap target.
 */
export function ExceptionsMonthFilter({
  clientId,
  activeView,
  selectedMonth,
  availableMonths,
}: ExceptionsMonthFilterProps) {
  const router = useRouter();

  return (
    <div className="flex items-center gap-2">
      <label
        htmlFor="exceptions-month-filter"
        className="text-sm font-medium text-muted whitespace-nowrap"
      >
        Month:
      </label>
      <select
        id="exceptions-month-filter"
        value={selectedMonth}
        onChange={(e) => {
          const m = e.target.value;
          const params = new URLSearchParams();
          params.set('view', activeView);
          if (m !== 'all') {
            params.set('month', m);
          }
          router.push(`/app/clients/${clientId}/bills?${params.toString()}`);
        }}
        className="min-h-[48px] px-3.5 py-2 rounded-[8px] border border-line bg-background text-sm font-medium text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <option value="all">All months</option>
        {availableMonths.map((m) => (
          <option key={m.fp} value={m.fp}>
            {m.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export default ExceptionsQueueHeader;
