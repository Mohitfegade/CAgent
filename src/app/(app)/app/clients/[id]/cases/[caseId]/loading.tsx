export default function CaseDetailLoading() {
  return (
    <div
      className="space-y-6 animate-pulse text-ink"
      role="status"
      aria-busy="true"
      aria-label="Loading supplier case detail"
    >
      <div className="h-10 w-48 rounded-lg bg-surface border border-line" />
      <div className="h-24 rounded-xl border border-line bg-surface" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          <div className="h-64 rounded-xl border border-line bg-surface" />
          <div className="h-80 rounded-xl border border-line bg-surface" />
        </div>
        <div className="lg:col-span-5 space-y-6">
          <div className="h-44 rounded-xl border border-line bg-surface" />
          <div className="h-96 rounded-xl border border-line bg-surface" />
        </div>
      </div>
      <span className="sr-only">Loading case detail...</span>
    </div>
  );
}
