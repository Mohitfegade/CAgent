export default function AdminRulesLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading statutory rules registry"
      className="max-w-7xl mx-auto py-8 px-4 sm:px-6 lg:px-8 space-y-6 text-ink"
    >
      <span className="sr-only">Loading...</span>

      {/* Back link skeleton */}
      <div className="h-5 w-36 rounded bg-line animate-pulse" />

      {/* Header & Primary Action skeleton */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 animate-pulse">
        <div className="space-y-2">
          <div className="h-8 w-72 max-w-full rounded-md bg-line" />
          <div className="h-4 w-96 max-w-full rounded bg-line" />
        </div>
        <div className="h-12 w-52 rounded-lg bg-line" />
      </div>

      {/* Tabs skeleton */}
      <div className="flex border-b border-line gap-4 pb-2 animate-pulse">
        <div className="h-10 w-44 rounded-md bg-line" />
        <div className="h-10 w-40 rounded-md bg-line" />
      </div>

      {/* Rules Table skeleton */}
      <div className="rounded-lg border border-line bg-surface divide-y divide-line overflow-hidden animate-pulse">
        <div className="p-4 flex items-center justify-between gap-4">
          <div className="h-4 w-28 rounded bg-line" />
          <div className="h-4 w-24 rounded bg-line" />
          <div className="h-4 w-28 rounded bg-line hidden sm:block" />
          <div className="h-4 w-36 rounded bg-line hidden md:block" />
        </div>
        {[1, 2, 3, 4, 5].map((row) => (
          <div key={row} className="p-4 flex items-center justify-between gap-4">
            <div className="space-y-2 flex-1">
              <div className="h-5 w-44 rounded bg-line" />
              <div className="h-4 w-64 max-w-full rounded bg-line" />
            </div>
            <div className="h-6 w-28 rounded-full bg-line shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
}
