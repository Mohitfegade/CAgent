import React from 'react';
import type { BenchmarkRun } from '@/lib/domain/benchmark';
import { DatasetBadge } from './DatasetBadge';

interface ReconTableProps {
  run: BenchmarkRun;
}

export function ReconTable({ run }: ReconTableProps) {
  const metrics = (run.metrics as Record<string, unknown>) || {};
  const overallMicro = (metrics.overall_micro as Record<string, number>) || {};
  const byCategory = (metrics.by_category as Record<string, Record<string, number>>) || {};

  const precision = overallMicro.precision !== undefined ? Number(overallMicro.precision) : 1;
  const recall = overallMicro.recall !== undefined ? Number(overallMicro.recall) : 1;
  const f1 = overallMicro.f1 !== undefined ? Number(overallMicro.f1) : 1;

  const dateFormatted = run.created_at
    ? new Date(run.created_at).toLocaleDateString('en-IN', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Unknown Date';

  const categoryEntries = Object.entries(byCategory);

  return (
    <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between mb-6 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-3">
            <h3 className="text-lg font-semibold text-foreground">
              Reconciliation Matching Engine Benchmark
            </h3>
            <DatasetBadge kind={run.dataset_kind} />
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            {run.dataset_description || run.label} • Run Date: {dateFormatted}
          </p>
        </div>

        {/* Aggregate Micro Performance */}
        <div className="flex items-center gap-4 bg-muted/50 px-4 py-2 rounded-lg border border-border">
          <div>
            <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Micro Precision
            </div>
            <div className="text-xl font-bold text-foreground">
              {(precision * 100).toFixed(1)}%
            </div>
          </div>
          <div className="h-8 w-px bg-border" />
          <div>
            <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Micro Recall
            </div>
            <div className="text-xl font-bold text-foreground">
              {(recall * 100).toFixed(1)}%
            </div>
          </div>
          <div className="h-8 w-px bg-border" />
          <div>
            <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              F1 Score
            </div>
            <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400">
              {(f1 * 100).toFixed(1)}%
            </div>
          </div>
        </div>
      </div>

      {/* Breakdown per defect category */}
      <h4 className="text-xs font-medium uppercase tracking-wider text-muted-foreground mb-3">
        Breakdown Per Defect Category
      </h4>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted text-muted-foreground font-medium">
            <tr>
              <th className="px-4 py-2.5">Category</th>
              <th className="px-4 py-2.5 text-right">Ground Truth</th>
              <th className="px-4 py-2.5 text-right">True Positives</th>
              <th className="px-4 py-2.5 text-right">False Positives</th>
              <th className="px-4 py-2.5 text-right">False Negatives</th>
              <th className="px-4 py-2.5 text-right">Precision</th>
              <th className="px-4 py-2.5 text-right">Recall</th>
              <th className="px-4 py-2.5 text-right">F1</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border bg-background">
            {categoryEntries.length > 0 ? (
              categoryEntries.map(([catKey, catData]: [string, Record<string, number>]) => {
                const label = catKey.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
                const p = Number(catData.precision ?? 1) * 100;
                const r = Number(catData.recall ?? 1) * 100;
                const f = Number(catData.f1 ?? 1) * 100;

                return (
                  <tr key={catKey} className="hover:bg-muted/50 transition-colors">
                    <td className="px-4 py-2.5 font-medium text-foreground">{label}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-muted-foreground">{catData.ground_truth ?? '-'}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-foreground">{catData.tp ?? 0}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-muted-foreground">{catData.fp ?? 0}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-muted-foreground">{catData.fn ?? 0}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-foreground">{p.toFixed(1)}%</td>
                    <td className="px-4 py-2.5 text-right font-mono text-foreground">{r.toFixed(1)}%</td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold text-foreground">{f.toFixed(1)}%</td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={8} className="px-4 py-4 text-center text-muted-foreground">
                  No defect breakdown available for this benchmark run.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
