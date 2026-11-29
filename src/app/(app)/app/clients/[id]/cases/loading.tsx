export default function ClientCasesLoading() {
  return (
    <div
      className="space-y-6 animate-pulse text-ink"
      role="status"
      aria-busy="true"
      aria-label="Loading client supplier cases"
    >
      <div className="h-24 rounded-xl border border-line bg-surface" />
      <div className="h-12 rounded-xl border border-line bg-surface" />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="h-24 rounded-xl border border-line bg-surface" />
        <div className="h-24 rounded-xl border border-line bg-surface" />
        <div className="h-24 rounded-xl border border-line bg-surface" />
      </div>
      <div className="space-y-3">
        <div className="h-28 rounded-xl border border-line bg-surface" />
        <div className="h-28 rounded-xl border border-line bg-surface" />
      </div>
      <span className="sr-only">Loading client cases...</span>
    </div>
  );
}
