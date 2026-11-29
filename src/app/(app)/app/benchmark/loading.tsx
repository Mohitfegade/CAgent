import React from 'react';

export default function BenchmarkLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading empirical benchmarks"
      className="space-y-8 animate-pulse"
    >
      <span className="sr-only">Loading empirical benchmarks...</span>

      {/* Header Skeleton */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-2">
          <div className="h-8 w-64 rounded-md bg-muted/70" />
          <div className="h-4 w-96 max-w-full rounded bg-muted/60" />
        </div>
        <div className="h-6 w-32 rounded-full bg-muted/60" />
      </div>

      {/* Cards Skeleton */}
      <div className="space-y-6">
        <div className="h-64 rounded-xl border border-border bg-card/60 p-6" />
        <div className="h-72 rounded-xl border border-border bg-card/60 p-6" />
        <div className="h-48 rounded-xl border border-border bg-card/60 p-6" />
      </div>
    </div>
  );
}
