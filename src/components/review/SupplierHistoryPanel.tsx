import React from 'react';
import type { SupplierHistorySummary } from '@/lib/review/supplier-queries';

export interface SupplierHistoryPanelProps {
  history?: SupplierHistorySummary | null;
  summary?: SupplierHistorySummary | null;
  className?: string;
  isLoading?: boolean;
}

export function SupplierHistoryPanel({
  history: historyProp,
  summary,
  className = '',
  isLoading = false,
}: SupplierHistoryPanelProps) {
  const history = historyProp ?? summary ?? null;

  if (isLoading) {
    return (
      <div
        role="status"
        aria-label="Loading supplier history"
        className={`rounded-lg border border-line bg-surface p-4 text-ink animate-pulse ${className}`.trim()}
      >
        <div className="h-4 w-32 bg-line rounded mb-2"></div>
        <div className="h-3 w-64 bg-line rounded"></div>
      </div>
    );
  }

  if (history?.error) {
    return (
      <div
        data-testid="supplier-history-panel"
        role="status"
        aria-live="polite"
        className={`rounded-lg border border-dashed border-line bg-surface p-4 text-ink space-y-2 ${className}`.trim()}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold tracking-wider uppercase text-muted">
            Supplier History
          </span>
          <span
            data-testid="supplier-history-error-pill"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border border-dashed border-line bg-background text-muted"
          >
            History unavailable
          </span>
        </div>
        <p className="text-xs text-muted leading-relaxed">
          Supplier history unavailable: could not load records from database.
        </p>
      </div>
    );
  }

  const isKnownSupplier = Boolean(
    history && history.isKnownSupplier && history.billsCount > 0
  );

  return (
    <div
      data-testid="supplier-history-panel"
      className={`rounded-lg border border-line bg-surface p-4 text-ink space-y-3 ${className}`.trim()}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold tracking-wider uppercase text-muted">
          Supplier History
        </span>

        {isKnownSupplier && history ? (
          <span
            data-testid="supplier-known-pill"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border border-line bg-background text-ink"
          >
            {`✓ Supplier GSTIN seen before (${history.billsCount} bills on record)`}
          </span>
        ) : (
          <span
            data-testid="supplier-new-pill"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border border-line bg-background text-muted"
          >
            New supplier — first time seen for this client
          </span>
        )}
      </div>

      {isKnownSupplier && history ? (
        <div className="space-y-1.5">
          <p className="text-sm text-ink leading-relaxed">
            {`Last invoice #${history.lastInvoiceNo ?? '—'} on ${history.lastBillDate ?? '—'}, total recorded spend ₹${history.totalSpend}.`}
          </p>
          <p className="text-xs text-muted leading-relaxed">
            Verified vendor in client&apos;s purchase history — helps confirm OCR character accuracy.
          </p>
        </div>
      ) : (
        <div className="space-y-1.5">
          <p className="text-xs text-muted leading-relaxed">
            Please double check legal trade name and state code from the invoice image.
          </p>
        </div>
      )}
    </div>
  );
}

export default SupplierHistoryPanel;
