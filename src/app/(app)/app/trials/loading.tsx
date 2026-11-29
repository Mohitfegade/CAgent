export default function TrialsLoading() {
  return (
    <div role="status" aria-busy="true" className="space-y-8">
      <span className="sr-only">Loading time trials and empirical benchmarks...</span>

      {/* Header Skeleton */}
      <div className="space-y-2">
        <div className="h-8 w-64 sm:w-80 rounded-md bg-line/40 animate-pulse" />
        <div className="h-4 w-96 max-w-full rounded bg-line/40 animate-pulse" />
      </div>

      {/* Top Metric Card Skeleton */}
      <div className="rounded-xl border border-line bg-surface/30 p-6 sm:p-8 space-y-4 animate-pulse">
        <div className="h-3 w-40 rounded bg-line/40" />
        <div className="h-8 w-3/4 max-w-xl rounded bg-line/40" />
        <div className="h-4 w-1/2 max-w-md rounded bg-line/40" />
      </div>

      {/* Grid: Recorder Form & Trials List Skeletons */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Form Skeleton */}
        <div className="lg:col-span-5 rounded-xl border border-line bg-surface/30 p-6 space-y-5 animate-pulse">
          <div className="space-y-2">
            <div className="h-5 w-44 rounded bg-line/40" />
            <div className="h-4 w-60 rounded bg-line/40" />
          </div>
          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <div className="h-3 w-20 rounded bg-line/40" />
              <div className="h-12 w-full rounded-lg bg-line/40" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="h-3 w-16 rounded bg-line/40" />
                <div className="h-12 w-full rounded-lg bg-line/40" />
              </div>
              <div className="space-y-1.5">
                <div className="h-3 w-16 rounded bg-line/40" />
                <div className="h-12 w-full rounded-lg bg-line/40" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="h-3 w-28 rounded bg-line/40" />
                <div className="h-12 w-full rounded-lg bg-line/40" />
              </div>
              <div className="space-y-1.5">
                <div className="h-3 w-28 rounded bg-line/40" />
                <div className="h-12 w-full rounded-lg bg-line/40" />
              </div>
            </div>
            <div className="h-12 w-full rounded-lg bg-line/40 mt-4" />
          </div>
        </div>

        {/* Table Skeleton */}
        <div className="lg:col-span-7 rounded-xl border border-line bg-surface/30 p-6 space-y-5 animate-pulse">
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <div className="h-5 w-40 rounded bg-line/40" />
              <div className="h-4 w-52 rounded bg-line/40" />
            </div>
            <div className="h-6 w-16 rounded-full bg-line/40" />
          </div>
          <div className="space-y-3 pt-2">
            {[1, 2, 3].map((row) => (
              <div
                key={row}
                className="h-14 w-full rounded-lg bg-line/30 flex items-center justify-between px-4"
              >
                <div className="h-4 w-32 rounded bg-line/40" />
                <div className="h-4 w-16 rounded bg-line/40" />
                <div className="h-4 w-20 rounded bg-line/40" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
