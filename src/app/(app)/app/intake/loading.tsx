export default function IntakeQueueLoading() {
  return (
    <div
      className="space-y-6 animate-pulse text-ink"
      role="status"
      aria-busy="true"
      aria-label="Loading document intake queue"
    >
      <div className="h-8 w-64 rounded-lg bg-surface border border-line" />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="h-20 rounded-xl border border-line bg-surface" />
        <div className="h-20 rounded-xl border border-line bg-surface" />
        <div className="h-20 rounded-xl border border-line bg-surface" />
      </div>
      <div className="space-y-4">
        <div className="h-32 rounded-xl border border-line bg-surface" />
        <div className="h-32 rounded-xl border border-line bg-surface" />
        <div className="h-32 rounded-xl border border-line bg-surface" />
      </div>
      <span className="sr-only">Loading intake documents and voice notes...</span>
    </div>
  );
}
