import React from 'react';
import type { BenchmarkDashboardData } from '@/lib/benchmark/queries';
import { ExtractionTable } from './ExtractionTable';
import { ReconTable } from './ReconTable';
import { RulesSummary } from './RulesSummary';
import { DemoSafeBadge } from './DemoSafeBadge';

interface BenchmarkDashboardProps {
  data: BenchmarkDashboardData;
}

export function BenchmarkDashboard({ data }: BenchmarkDashboardProps) {
  const { extraction, recon, rules, isEmpty } = data;

  if (isEmpty) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Empirical Benchmarks
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Deterministic accuracy, silent-error telemetry, and reconciliation benchmarks.
            </p>
          </div>
          <DemoSafeBadge />
        </div>

        <div className="rounded-2xl border border-dashed border-border bg-card p-12 text-center" data-testid="benchmark-empty-state">
          <div className="mx-auto w-12 h-12 rounded-full bg-muted flex items-center justify-center text-muted-foreground mb-4">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
            </svg>
          </div>
          <h2 className="text-lg font-semibold text-foreground">
            No benchmark run yet
          </h2>
          <p className="text-sm text-muted-foreground max-w-md mx-auto mt-2">
            No benchmark evaluation records have been imported into this tenant yet. Run the evaluation importer script to populate empirical benchmark metrics:
          </p>
          <div className="mt-5 inline-block rounded-lg bg-muted px-4 py-2 font-mono text-xs text-foreground border border-border select-all">
            node scripts/import-eval-results.mjs
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Empirical Benchmarks
            </h1>
            <DemoSafeBadge />
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Empirical ground truth evaluations for document extraction, reconciliation matching, and statutory GST rules.
          </p>
        </div>
      </div>

      {/* Tables Section */}
      <div className="space-y-6">
        {extraction && <ExtractionTable run={extraction} />}
        {recon && <ReconTable run={recon} />}
        {rules && <RulesSummary run={rules} />}
      </div>
    </div>
  );
}
