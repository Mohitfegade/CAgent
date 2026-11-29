export default function ClientReconciliationLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading reconciliation workspace"
      className="space-y-6 text-ink"
    >
      <span className="sr-only">Loading...</span>

      {/* Back link skeleton */}
      <div className="h-5 w-32 rounded bg-line animate-pulse" />

      {/* Client header skeleton */}
      <div className="h-24 rounded-xl border border-line bg-surface p-5 space-y-3 animate-pulse">
        <div className="h-6 w-56 max-w-full rounded bg-line" />
        <div className="h-4 w-40 rounded bg-line" />
      </div>

      {/* Tabs bar skeleton */}
      <div className="h-12 rounded-xl border border-line bg-surface animate-pulse" />

      {/* Summary & period controls skeleton */}
      <div className="h-44 rounded-xl border border-line bg-surface p-6 space-y-4 animate-pulse">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-2">
            <div className="h-6 w-52 rounded bg-line" />
            <div className="h-4 w-72 max-w-full rounded bg-line" />
          </div>
          <div className="h-12 w-44 rounded-lg bg-line" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
          <div className="h-12 rounded-lg bg-background border border-line" />
          <div className="h-12 rounded-lg bg-background border border-line" />
          <div className="h-12 rounded-lg bg-background border border-line" />
          <div className="h-12 rounded-lg bg-background border border-line" />
        </div>
      </div>

      {/* Reconciliation items skeleton */}
      <div className="h-64 rounded-xl border border-line bg-surface p-6 space-y-3 animate-pulse">
        <div className="h-5 w-48 rounded bg-line" />
        <div className="h-12 rounded bg-line" />
        <div className="h-12 rounded bg-line" />
        <div className="h-12 rounded bg-line" />
      </div>
    </div>
  );
}
