import React from 'react';
import { formatRupees } from '@/lib/recon/itc-risk';

export interface SupplierReliabilityStat {
  supplierGstin: string;
  supplierName: string;
  totalInvoicesInBooks: number;
  foundInGstr2bCount: number;
  missingInGstr2bCount: number;
  itcAtRiskRupees: number;
}

export interface SupplierReliabilityPanelProps {
  stats: SupplierReliabilityStat[];
}

export function SupplierReliabilityPanel({ stats }: SupplierReliabilityPanelProps) {
  if (!stats || stats.length === 0) return null;

  return (
    <div className="rounded-xl border border-line bg-surface p-5 space-y-4 shadow-xs">
      <div>
        <h3 className="text-sm font-semibold text-ink">
          Supplier Return Filing Reliability
        </h3>
        <p className="text-xs text-muted">
          Computed strictly from verified purchase invoices vs. Form GSTR-2B inward entries.
        </p>
      </div>

      <div className="divide-y divide-line">
        {stats.map((s) => {
          const total = s.totalInvoicesInBooks || 1;
          const rate = Math.round((s.foundInGstr2bCount / total) * 100);

          let statusBadge = 'High Reliability (Prompt filer)';
          let badgeClass = 'bg-accent/10 text-accent border-accent/25';

          if (rate < 60) {
            statusBadge = 'High Risk (Unreported invoices)';
            badgeClass = 'bg-danger/10 text-danger border-danger/25';
          } else if (rate < 90) {
            statusBadge = 'Moderate (Delayed reporting)';
            badgeClass = 'bg-warn/10 text-warn border-warn/25';
          }

          return (
            <div key={s.supplierGstin} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-4">
                <div className="truncate">
                  <div className="font-medium text-sm text-ink truncate">{s.supplierName}</div>
                  <div className="font-mono text-xs text-muted">{s.supplierGstin}</div>
                </div>

                <div className="flex items-center gap-3 self-start sm:self-center">
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${badgeClass}`}>
                    {statusBadge}
                  </span>
                  <div className="text-right">
                    <div className="font-mono text-sm font-semibold text-ink">{rate}%</div>
                    <div className="text-2xs text-muted">{s.foundInGstr2bCount} of {s.totalInvoicesInBooks} reported</div>
                  </div>
                </div>
              </div>

              {s.itcAtRiskRupees > 0 && (
                <div className="flex items-center justify-between text-xs rounded-md bg-surface-subtle p-2">
                  <span className="text-muted">ITC blocked / at risk due to non-reporting:</span>
                  <span className="font-mono font-semibold text-danger">
                    {formatRupees(s.itcAtRiskRupees)}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
