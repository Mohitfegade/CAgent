import React from 'react';

export default function CalendarLoading() {
  return (
    <div
      className="space-y-6 animate-pulse text-ink"
      role="status"
      aria-busy="true"
      aria-label="Loading statutory compliance calendar"
    >
      {/* Notice Banner Skeleton */}
      <div className="rounded-xl border border-line bg-surface p-5 sm:p-6 space-y-3">
        <div className="h-6 w-3/4 rounded-lg bg-line/60" />
        <div className="h-4 w-1/2 rounded bg-line/40" />
        <div className="h-4 w-2/3 rounded bg-line/40" />
      </div>

      {/* Statutory Milestones Timeline Skeleton */}
      <div className="rounded-xl border border-line bg-surface/40 p-5 space-y-3">
        <div className="h-4 w-48 rounded bg-line/50" />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[1, 2, 3, 4, 5, 6].map((idx) => (
            <div
              key={idx}
              className="min-h-[96px] rounded-lg border border-line bg-background p-3 space-y-2 flex flex-col justify-between"
            >
              <div className="h-6 w-12 rounded bg-line/60" />
              <div className="h-3 w-16 rounded bg-line/40" />
            </div>
          ))}
        </div>
      </div>

      {/* Filter Bar Skeleton */}
      <div className="rounded-xl border border-line bg-surface p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row gap-4 justify-between">
          <div className="space-y-2">
            <div className="h-4 w-28 rounded bg-line/50" />
            <div className="flex flex-wrap gap-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="min-h-[48px] w-24 rounded-lg border border-line bg-background" />
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <div className="h-4 w-28 rounded bg-line/50" />
            <div className="flex flex-wrap gap-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="min-h-[48px] w-24 rounded-lg border border-line bg-background" />
              ))}
            </div>
          </div>
        </div>
        <div className="pt-3 border-t border-line flex flex-col sm:flex-row gap-3 justify-between">
          <div className="min-h-[48px] w-full sm:max-w-md rounded-lg border border-line bg-background" />
          <div className="flex gap-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="min-h-[48px] w-20 rounded-lg border border-line bg-background" />
            ))}
          </div>
        </div>
      </div>

      {/* Schedule Table Skeleton */}
      <div className="rounded-xl border border-line bg-background overflow-hidden space-y-3 p-4">
        <div className="h-10 rounded-lg bg-surface/60 border border-line" />
        {[1, 2, 3, 4, 5].map((row) => (
          <div key={row} className="min-h-[56px] rounded-lg bg-surface/30 border border-line flex items-center justify-between px-4">
            <div className="h-4 w-32 rounded bg-line/50" />
            <div className="h-4 w-24 rounded bg-line/40 hidden sm:block" />
            <div className="h-4 w-20 rounded bg-line/40 hidden md:block" />
            <div className="h-4 w-24 rounded bg-line/50" />
            <div className="h-8 w-28 rounded bg-line/40" />
          </div>
        ))}
      </div>

      <span className="sr-only">Loading compliance calendar...</span>
    </div>
  );
}
