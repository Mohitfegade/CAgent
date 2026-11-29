import React from 'react';

export function CockpitLoadingSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading accountant cockpit"
      className="space-y-8"
    >
      <span className="sr-only">Loading practitioner cockpit and client compliance queue...</span>

      {/* Header Skeleton */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-2">
          <div className="h-8 w-64 rounded-md bg-line/40 animate-pulse" />
          <div className="h-4 w-96 max-w-full rounded bg-line/40 animate-pulse" />
        </div>
        <div className="flex items-center gap-3">
          <div className="h-12 w-28 rounded-lg bg-line/40 animate-pulse" />
          <div className="h-12 w-28 rounded-lg bg-line/40 animate-pulse" />
          <div className="h-12 w-28 rounded-lg bg-line/40 animate-pulse" />
        </div>
      </div>

      {/* Statutory Notice Strip Skeleton */}
      <div className="h-12 w-full rounded-lg border border-line bg-surface p-3 animate-pulse" />

      {/* 5-Card Deadline Countdown Strip Skeleton */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {[1, 2, 3, 4, 5].map((card) => (
          <div
            key={card}
            className="rounded-xl border border-line bg-surface p-4 space-y-3 animate-pulse"
          >
            <div className="flex items-center justify-between">
              <div className="h-3 w-20 rounded bg-line/40" />
              <div className="h-4 w-12 rounded-full bg-line/40" />
            </div>
            <div className="h-8 w-28 rounded bg-line/40" />
            <div className="h-3 w-full rounded bg-line/40" />
          </div>
        ))}
      </div>

      {/* Client Urgency Queue Skeleton */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <div className="h-6 w-56 rounded bg-line/40 animate-pulse" />
            <div className="h-4 w-80 rounded bg-line/40 animate-pulse" />
          </div>
          <div className="flex gap-2">
            <div className="h-12 w-24 rounded-lg bg-line/40 animate-pulse" />
            <div className="h-12 w-24 rounded-lg bg-line/40 animate-pulse" />
          </div>
        </div>

        {/* Filter bar skeleton */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="h-12 rounded-lg bg-line/40 animate-pulse" />
          <div className="h-12 rounded-lg bg-line/40 animate-pulse" />
          <div className="h-12 rounded-lg bg-line/40 animate-pulse" />
        </div>

        {/* Table skeleton */}
        <div className="rounded-xl border border-line bg-surface overflow-hidden divide-y divide-line">
          {[1, 2, 3, 4, 5].map((row) => (
            <div
              key={row}
              className="p-4 sm:p-5 flex items-center justify-between gap-4 animate-pulse"
            >
              <div className="space-y-2 flex-1">
                <div className="h-5 w-48 rounded bg-line/40" />
                <div className="h-3 w-32 rounded bg-line/40" />
              </div>
              <div className="hidden sm:block h-6 w-16 rounded bg-line/40" />
              <div className="h-6 w-24 rounded-full bg-line/40 shrink-0" />
              <div className="h-6 w-20 rounded bg-line/40 shrink-0" />
              <div className="h-12 w-24 rounded-lg bg-line/40 shrink-0" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default CockpitLoadingSkeleton;
