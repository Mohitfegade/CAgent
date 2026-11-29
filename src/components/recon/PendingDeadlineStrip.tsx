import React from 'react';

export interface PendingItemDeadline {
  id: string;
  docNo: string;
  supplierName: string;
  isCreditNote: boolean;
  deadline: string; // YYYY-MM-DD
  amount: number;
}

export interface PendingDeadlineStripProps {
  pendingItems: PendingItemDeadline[];
}

export function PendingDeadlineStrip({ pendingItems }: PendingDeadlineStripProps) {
  if (!pendingItems || pendingItems.length === 0) return null;

  const today = new Date();

  return (
    <div className="rounded-xl border border-warn/30 bg-warn/5 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="flex h-2 w-2 rounded-full bg-warn animate-pulse" />
          <h4 className="text-xs font-semibold uppercase tracking-wider text-warn">
            Statutory Pending Action Caps ({pendingItems.length})
          </h4>
        </div>
        <span className="text-xs text-muted">
          Under IMS rules, credit note pending status is capped at 1 tax period
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {pendingItems.slice(0, 6).map((item) => {
          const d = new Date(item.deadline);
          const diffDays = Math.ceil((d.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
          const isUrgent = diffDays <= 7;

          return (
            <div
              key={item.id}
              className="flex items-center justify-between p-2.5 rounded-lg bg-surface border border-line text-xs shadow-2xs"
            >
              <div className="truncate pr-2">
                <div className="font-mono font-medium text-ink truncate">
                  {item.docNo} {item.isCreditNote ? '(Credit Note)' : ''}
                </div>
                <div className="text-muted truncate">{item.supplierName}</div>
              </div>
              <div className="text-right shrink-0">
                <div
                  className={`font-semibold ${
                    isUrgent ? 'text-danger font-mono' : 'text-ink font-mono'
                  }`}
                >
                  {diffDays >= 0 ? `${diffDays}d left` : 'Expired'}
                </div>
                <div className="text-2xs text-muted">by {item.deadline}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
