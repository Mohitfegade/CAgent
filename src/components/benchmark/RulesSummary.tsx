import React from 'react';
import type { BenchmarkRun } from '@/lib/domain/benchmark';
import { DatasetBadge } from './DatasetBadge';

interface RulesSummaryProps {
  run: BenchmarkRun;
}

export function RulesSummary({ run }: RulesSummaryProps) {
  const metrics = (run.metrics as Record<string, unknown>) || {};
  const totalTests = (metrics.total_tests as number) ?? 0;
  const passedTests = (metrics.passed_tests as number) ?? 0;
  const failedTests = (metrics.failed_tests as number) ?? 0;
  const failingRules: string[] = (metrics.failing_rules as string[]) || [];
  const durationMs = (metrics.duration_ms as number) ?? 0;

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
              Statutory Rules Verification Suite
            </h3>
            <DatasetBadge kind={run.dataset_kind} />
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            {run.dataset_description || run.label} • Run Date: {dateFormatted} • Vitest Execution Time: {durationMs}ms
          </p>
        </div>

        {/* Pass/Fail Score Card */}
        <div className="flex items-center gap-4 bg-muted/50 px-4 py-2 rounded-lg border border-border">
          <div>
            <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Statutory Rules
            </div>
            <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400">
              {passedTests} / {totalTests} Passed
            </div>
          </div>
          <div className="h-8 w-px bg-border" />
          <div>
            <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Failures
            </div>
            <div className={`text-xl font-bold ${failedTests === 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'}`}>
              {failedTests}
            </div>
          </div>
        </div>
      </div>

      {/* Failing Rules Callout or Clean Status */}
      {failedTests > 0 ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-xs">
          <div className="font-semibold text-destructive mb-2">
            Failing Rule Identifiers ({failingRules.length}):
          </div>
          <ul className="list-disc pl-5 space-y-1 text-destructive font-mono">
            {failingRules.map((ruleId, idx) => (
              <li key={idx}>{ruleId}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 p-4 text-xs flex items-center gap-3 text-emerald-800 dark:text-emerald-300">
          <svg className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          <div>
            <strong className="font-semibold">All Statutory GST Rules Passed:</strong>
            <p className="mt-0.5 text-muted-foreground">
              Rule 10 (IMS deemed acceptance), Rule 11 (QRMP & monthly pending deadlines), Section 15 trade discounts, and Section 34 credit notes verified against codified ground truth.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
