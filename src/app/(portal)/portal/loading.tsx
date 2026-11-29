export default function PortalLoading() {
  return (
    <div role="status" aria-busy="true" className="space-y-8 max-w-4xl">
      <span className="sr-only">Loading portal...</span>

      {/* Title & Introduction Skeleton */}
      <div className="space-y-2">
        <div className="h-8 sm:h-9 w-60 sm:w-72 rounded-md bg-line/40 animate-pulse" />
        <div className="h-4 w-80 sm:w-[480px] max-w-full rounded bg-line/40 animate-pulse" />
      </div>

      {/* Business Details Card Skeleton */}
      <div className="bg-surface border border-line rounded-xl p-6 sm:p-8 space-y-4 animate-pulse">
        <div className="space-y-2">
          <div className="h-3 w-28 rounded bg-line/40" />
          <div className="h-7 w-52 sm:w-64 rounded bg-line/40" />
        </div>
        <div className="pt-4 border-t border-line flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="h-4 w-48 rounded bg-line/40" />
          <div className="h-8 w-44 rounded-lg bg-line/40" />
        </div>
      </div>

      {/* Primary CTA Skeleton: Add Bills */}
      <div className="bg-surface border border-line rounded-xl p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 animate-pulse">
        <div className="space-y-3 max-w-xl w-full">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-line/40 shrink-0" />
            <div className="h-6 w-32 rounded bg-line/40" />
          </div>
          <div className="space-y-1.5">
            <div className="h-4 w-full rounded bg-line/40" />
            <div className="h-4 w-3/4 rounded bg-line/40" />
          </div>
        </div>
        <div className="h-12 w-full md:w-36 rounded-lg bg-line/40 shrink-0" />
      </div>

      {/* Bills Summary Section Skeleton */}
      <div className="space-y-4">
        <div className="space-y-1.5">
          <div className="h-6 w-36 rounded bg-line/40 animate-pulse" />
          <div className="h-4 w-60 rounded bg-line/40 animate-pulse" />
        </div>

        {/* 4 Stat Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((stat) => (
            <div
              key={stat}
              className="p-4 rounded-xl border border-line bg-surface space-y-2 animate-pulse"
            >
              <div className="h-3 w-16 rounded bg-line/40" />
              <div className="h-7 w-12 rounded bg-line/40" />
              <div className="h-3 w-24 rounded bg-line/40" />
            </div>
          ))}
        </div>

        {/* Recent bills placeholder */}
        <div className="pt-2 space-y-3">
          <div className="h-5 w-40 rounded bg-line/40 animate-pulse" />
          <div className="space-y-2.5">
            {[1, 2, 3].map((bill) => (
              <div
                key={bill}
                className="p-4 rounded-lg border border-line bg-background flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-pulse"
              >
                <div className="space-y-1.5 flex-1">
                  <div className="h-4 w-48 rounded bg-line/40" />
                  <div className="h-3 w-28 rounded bg-line/40" />
                </div>
                <div className="h-6 w-20 rounded bg-line/40 shrink-0" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
