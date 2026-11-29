import React from 'react';
import type { FeatureUsageRow } from '@/lib/nav/usage';

export function FeatureUsageTelemetry({ rows }: { rows: FeatureUsageRow[] }) {
  return (
    <section
      aria-label="Feature Usage Telemetry"
      className="rounded-xl border border-line bg-surface p-5 space-y-4"
    >
      <div>
        <h2 className="text-lg font-bold text-ink">Feature Usage Telemetry</h2>
        <p className="text-sm text-muted">
          Privacy-safe aggregate feature opens to spot screens your team never visits.
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm border-collapse">
          <thead>
            <tr className="border-b border-line text-xs uppercase text-muted">
              <th className="py-2 pr-4">Feature</th>
              <th className="py-2 pr-4">Route</th>
              <th className="py-2 pr-4">Views</th>
              <th className="py-2 pr-4">Actions</th>
              <th className="py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row) => (
              <tr key={row.featureId}>
                <td className="py-2.5 pr-4 font-medium text-ink">{row.label}</td>
                <td className="py-2.5 pr-4 font-mono text-xs text-muted">{row.route}</td>
                <td className="py-2.5 pr-4 text-ink">{row.viewsCount}</td>
                <td className="py-2.5 pr-4 text-ink">{row.actionsCount}</td>
                <td className="py-2.5">
                  {row.viewsCount === 0 ? (
                    <span className="rounded-full bg-warning/10 text-warning border border-warning/20 px-2 py-0.5 text-xs font-medium">
                      Never opened
                    </span>
                  ) : (
                    <span className="rounded-full bg-success/10 text-success border border-success/20 px-2 py-0.5 text-xs font-medium">
                      Active
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
