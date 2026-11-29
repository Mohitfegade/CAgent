import React from 'react';
import { getGstr2bGenerationDate } from '@/lib/period';

export interface ImsCountdownBannerProps {
  periodFp: string;
  scheme?: 'regular' | 'qrmp';
  hasPendingActions?: boolean;
}

export function ImsCountdownBanner({
  periodFp,
  scheme = 'regular',
  hasPendingActions = false,
}: ImsCountdownBannerProps) {
  let genDate: Date;
  try {
    genDate = getGstr2bGenerationDate(periodFp);
  } catch {
    genDate = new Date();
  }

  const today = new Date();
  const diffMs = genDate.getTime() - today.getTime();
  const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  const isPast = daysRemaining < 0;
  const isToday = daysRemaining === 0;

  return (
    <div className="rounded-xl border border-line bg-surface p-4 shadow-xs space-y-2">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-subtle border border-line text-ink font-semibold text-sm">
            14th
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-ink">
                Invoice Management System (IMS) Cutoff
              </h3>
              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-surface-subtle text-ink border border-line">
                {scheme === 'qrmp' ? 'QRMP Scheme' : 'Monthly'}
              </span>
            </div>
            <p className="text-xs text-muted">
              {isPast
                ? `GSTR-2B for period ${periodFp} was auto-generated on ${genDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}.`
                : isToday
                ? 'GSTR-2B is auto-generated today on the 14th.'
                : `${daysRemaining} day${daysRemaining === 1 ? '' : 's'} remaining until auto-generation on ${genDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}.`}
            </p>
          </div>
        </div>

        {hasPendingActions && !isPast && (
          <span className="inline-flex items-center self-start sm:self-center px-2.5 py-1 rounded-full text-xs font-semibold bg-warn/15 text-warn border border-warn/30">
            Pending Actions Require Attention
          </span>
        )}
      </div>

      <div className="rounded-lg bg-surface-subtle/60 border border-line p-3 text-xs text-ink/90">
        <p className="font-medium">
          Statutory Rule: Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.
        </p>
        <p className="text-muted mt-0.5">
          Any manual actions taken after the 14th require running &quot;Recompute GSTR-2B&quot; on the GST portal before filing Form GSTR-3B.
        </p>
      </div>
    </div>
  );
}
