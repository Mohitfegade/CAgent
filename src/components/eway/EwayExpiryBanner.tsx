import React from 'react';
import Link from 'next/link';
import type { CockpitEwayAlertsSummary } from '@/lib/eway/expiry';

interface EwayExpiryBannerProps {
  summary: CockpitEwayAlertsSummary;
}

/**
 * Displays E-Way Bill expiry & extension window alerts in the practitioner cockpit and calendar.
 * Uses semantic light-theme tokens only and 48px+ touch targets.
 */
export function EwayExpiryBanner({ summary }: EwayExpiryBannerProps) {
  const { expiringWithin6hCount, expiredExtensibleCount, needsPartBCount, urgentBills } = summary;

  if (
    expiringWithin6hCount === 0 &&
    expiredExtensibleCount === 0 &&
    needsPartBCount === 0 &&
    urgentBills.length === 0
  ) {
    return null;
  }

  return (
    <section
      aria-label="E-Way Bill Expiry Alerts"
      className="rounded-xl border border-line bg-surface p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-ink">
            E-Way Bill Expiry &amp; Dispatch Alerts
          </h2>
          <p className="text-sm text-muted">
            {expiringWithin6hCount} expiring within 6h · {expiredExtensibleCount} in 8h extension window · {needsPartBCount} missing Part B
          </p>
        </div>
      </div>

      {urgentBills.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {urgentBills.slice(0, 6).map((item) => {
            const isExpired = item.expiryStatus === 'expired_extensible';
            const badgeClass = isExpired
              ? 'bg-destructive/10 text-destructive border-destructive/20'
              : 'bg-warning/10 text-warning border-warning/20';

            return (
              <Link
                key={item.id}
                href={`/app/clients/${item.clientId}/eway`}
                className="flex flex-col justify-between rounded-lg border border-line bg-card p-3.5 hover:border-accent transition-colors min-h-12"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-ink truncate">
                      {item.docNo ?? 'Consignment'}
                    </div>
                    <div className="text-xs text-muted truncate">
                      EWB: {item.ewbNumber ?? 'Pending'}
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${badgeClass}`}>
                    {isExpired
                      ? 'Extend Window Open'
                      : item.needsPartB
                        ? 'Needs Part B'
                        : 'Expiring < 6h'}
                  </span>
                </div>
                <div className="mt-2 text-xs text-muted">
                  {item.validUntil ? `Valid until ${item.validUntil}` : 'Awaiting dispatch details'}
                </div>
              </Link>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
