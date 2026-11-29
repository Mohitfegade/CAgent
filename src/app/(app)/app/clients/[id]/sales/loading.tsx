export default function ClientSalesLoading() {
  return (
    <div
      className="space-y-6 animate-pulse text-ink"
      role="status"
      aria-busy="true"
      aria-label="Loading sales register and import tool"
    >
      <div className="h-24 rounded-xl border border-line bg-surface" />
      <div className="h-12 rounded-xl border border-line bg-surface" />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="h-24 rounded-xl border border-line bg-surface" />
        <div className="h-24 rounded-xl border border-line bg-surface" />
        <div className="h-24 rounded-xl border border-line bg-surface" />
        <div className="h-24 rounded-xl border border-line bg-surface" />
      </div>
      <div className="h-64 rounded-xl border border-line bg-surface" />
      <span className="sr-only">Loading sales register...</span>
    </div>
  );
}
