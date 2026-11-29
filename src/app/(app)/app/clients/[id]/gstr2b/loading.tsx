export default function ClientGstr2bLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading GSTR-2B ledger"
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
      <div className="h-12 rounded-lg border border-line bg-surface w-full max-w-md animate-pulse" />

      {/* GSTR-2B upload card skeleton */}
      <div className="h-64 rounded-xl border border-line bg-surface p-6 space-y-4 animate-pulse">
        <div className="h-6 w-48 rounded bg-line" />
        <div className="h-4 w-80 max-w-full rounded bg-line" />
        <div className="h-28 rounded-lg border border-line bg-background" />
      </div>

      {/* Import history skeleton */}
      <div className="h-48 rounded-xl border border-line bg-surface p-6 space-y-3 animate-pulse">
        <div className="h-5 w-40 rounded bg-line" />
        <div className="h-10 rounded bg-line" />
        <div className="h-10 rounded bg-line" />
      </div>
    </div>
  );
}
