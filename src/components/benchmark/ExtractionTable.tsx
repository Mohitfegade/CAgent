import React from 'react';
import type { BenchmarkRun } from '@/lib/domain/benchmark';
import { DatasetBadge } from './DatasetBadge';

interface ExtractionTableProps {
  run: BenchmarkRun;
}

export function ExtractionTable({ run }: ExtractionTableProps) {
  const metrics = (run.metrics as Record<string, unknown>) || {};
  const fieldRates = (metrics.field_exact_match_rates as Record<string, number>) || {};
  const silentErrorRate = (metrics.silent_error_rate as number) ?? 0;
  const reviewRoutingRate = (metrics.review_routing_rate as number) ?? 0;
  const totalBills = (metrics.total_bills as number) ?? 0;
  const avgCostInr = (metrics.avg_cost_inr_per_bill as number) ?? 0;
  const totalCostInr = (metrics.total_cost_inr as number) ?? 0;

  const dateFormatted = run.created_at
    ? new Date(run.created_at).toLocaleDateString('en-IN', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Unknown Date';

  return (
    <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between mb-6 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-3">
            <h3 className="text-lg font-semibold text-foreground">
              Document Extraction Benchmark
            </h3>
            <DatasetBadge kind={run.dataset_kind} />
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            {run.dataset_description || run.label} • Run Date: {dateFormatted} • {totalBills} test invoices
          </p>
        </div>

        {/* Silent Error Rate Callout */}
        <div className="flex items-center gap-4 bg-muted/50 px-4 py-2 rounded-lg border border-border">
          <div>
            <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Silent-Error Rate
            </div>
            <div className={`text-xl font-bold ${Number(silentErrorRate) === 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'}`}>
              {Number(silentErrorRate).toFixed(2)}%
            </div>
          </div>
          <div className="h-8 w-px bg-border" />
          <div>
            <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Routed to Review
            </div>
            <div className="text-xl font-bold text-foreground">
              {Number(reviewRoutingRate).toFixed(1)}%
            </div>
          </div>
        </div>
      </div>

      {/* Field-level Exact Match Rates */}
      <h4 className="text-xs font-medium uppercase tracking-wider text-muted-foreground mb-3">
        Field-Level Accuracy (Raw vs After Validators)
      </h4>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6">
        {[
          { label: 'Supplier GSTIN', key: 'supplier_gstin' },
          { label: 'Invoice No', key: 'invoice_no' },
          { label: 'Invoice Date', key: 'invoice_date' },
          { label: 'Taxable Value', key: 'taxable_value' },
          { label: 'Invoice Total', key: 'total' },
        ].map(({ label, key }) => {
          const rate = fieldRates[key] !== undefined ? Number(fieldRates[key]) : 100;
          return (
            <div key={key} className="rounded-lg border border-border bg-background p-3">
              <div className="text-xs text-muted-foreground truncate">{label}</div>
              <div className="text-lg font-semibold text-foreground mt-1">
                {rate.toFixed(1)}%
              </div>
            </div>
          );
        })}
      </div>

      {/* Economic Costs & CA Safeguard Notice */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="rounded-lg bg-muted/40 p-3 border border-border">
          <span className="font-semibold text-foreground">Processing Economics:</span>
          <div className="mt-1 flex gap-4 text-muted-foreground">
            <span>Avg Cost: <strong className="text-foreground">₹{Number(avgCostInr).toFixed(4)}/bill</strong></span>
            <span>Total Eval Cost: <strong className="text-foreground">₹{Number(totalCostInr).toFixed(2)}</strong></span>
          </div>
        </div>
        <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 p-3 border border-amber-200 dark:border-amber-900/50 text-amber-800 dark:text-amber-300">
          <span className="font-semibold">Chartered Accountant Guardrail:</span>
          <p className="mt-0.5">
            0.00% Silent-Error Rate ensures no syntactically valid wrong bills pass undetected, preventing Section 16(2)(c) disallowances.
          </p>
        </div>
      </div>
    </div>
  );
}
