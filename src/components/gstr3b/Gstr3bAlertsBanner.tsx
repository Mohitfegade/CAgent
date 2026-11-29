import React from 'react';
import Link from 'next/link';
import { formatINR } from '@/lib/money';
import type { Gstr3bFirmAlertItem } from '@/lib/gstr3b/queries';

interface Gstr3bAlertsBannerProps {
  alerts: Gstr3bFirmAlertItem[];
}

/**
 * Displays GSTR-3B pre-filing status gating, 20th due-date countdown,
 * and PMT-06 cash payment-pending warnings in the practitioner cockpit and calendar.
 * Uses light-theme semantic tokens only and 48px+ touch targets.
 */
export function Gstr3bAlertsBanner({ alerts }: Gstr3bAlertsBannerProps) {
  const actionable = alerts.filter((a) => a.status !== 'filed_manually');
  if (actionable.length === 0) {
    return null;
  }

  const paymentPendingCount = actionable.filter((a) => a.paymentPendingWarning).length;
  const blockedCount = actionable.filter((a) => !a.canMarkReadyToFile).length;
  const minCountdown = actionable.reduce(
    (min, a) => Math.min(min, a.state.nextMonthlyDueDayCountdown),
    actionable[0].state.nextMonthlyDueDayCountdown
  );

  return (
    <section
      aria-label="GSTR-3B Pre-Filing & Payment Plan Alerts"
      className="rounded-xl border border-line bg-surface p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-ink">
            GSTR-3B Pre-Filing Check &amp; PMT-06 Payment Plan
          </h2>
          <p className="text-sm text-muted">
            {minCountdown <= 0
              ? 'GSTR-3B due date reached'
              : `${minCountdown}d to ${actionable[0].state.dueDay}th due date`}{' '}
            · {paymentPendingCount} payment pending · {blockedCount} blocked by diffs/checks
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {actionable.slice(0, 6).map((item) => {
          const isBlocked = !item.canMarkReadyToFile;
          const badgeClass = isBlocked
            ? 'bg-destructive/10 text-destructive border-destructive/20'
            : item.paymentPendingWarning
              ? 'bg-warning/10 text-warning border-warning/20'
              : 'bg-success/10 text-success border-success/20';

          const badgeLabel = isBlocked
            ? `${item.unresolvedDiffsCount || 1} Blocker(s)`
            : item.paymentPendingWarning
              ? 'PMT-06 Cash Due'
              : 'Ready to File';

          return (
            <Link
              key={item.runId}
              href={`/app/clients/${item.clientId}/gstr3b?period=${encodeURIComponent(item.period)}`}
              className="flex flex-col justify-between rounded-lg border border-line bg-card p-3.5 hover:border-accent transition-colors min-h-12"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-ink truncate">
                    {item.clientName}
                  </div>
                  <div className="text-xs text-muted truncate">
                    Period {item.period} · Due {item.state.dueDateLabel}
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${badgeClass}`}
                >
                  {badgeLabel}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-muted">
                <span>
                  PMT-06 Cash: {formatINR(BigInt(item.totalPmt06CashPaise))}
                </span>
                <span>
                  {item.state.daysToDueDate < 0
                    ? `${Math.abs(item.state.daysToDueDate)}d overdue`
                    : `${item.state.daysToDueDate}d left`}
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
