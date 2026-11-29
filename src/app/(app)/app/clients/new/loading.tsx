export default function NewClientLoading() {
  return (
    <div role="status" aria-busy="true" className="space-y-6 max-w-2xl">
      <span className="sr-only">Loading client form...</span>

      {/* Header Skeleton */}
      <div className="space-y-2">
        <div className="h-5 w-28 rounded bg-line/40 animate-pulse" />
        <div className="h-8 w-56 sm:w-64 rounded-md bg-line/40 animate-pulse mt-2" />
        <div className="h-4 w-80 sm:w-96 max-w-full rounded bg-line/40 animate-pulse" />
      </div>

      {/* Fieldset 1: Business Details Skeleton */}
      <div className="rounded-xl border border-line bg-surface/30 p-6 space-y-6 animate-pulse">
        <div className="h-5 w-40 rounded bg-line/40" />

        {/* Legal Name */}
        <div className="space-y-2">
          <div className="h-4 w-36 rounded bg-line/40" />
          <div className="h-12 w-full rounded-lg bg-line/40" />
          <div className="h-3 w-48 rounded bg-line/40" />
        </div>

        {/* Trade Name */}
        <div className="space-y-2">
          <div className="h-4 w-44 rounded bg-line/40" />
          <div className="h-12 w-full rounded-lg bg-line/40" />
          <div className="h-3 w-64 max-w-full rounded bg-line/40" />
        </div>

        {/* GSTIN */}
        <div className="space-y-2">
          <div className="h-4 w-20 rounded bg-line/40" />
          <div className="h-12 w-full rounded-lg bg-line/40" />
          <div className="h-3 w-56 rounded bg-line/40" />
        </div>
      </div>

      {/* Fieldset 2: Tax Scheme Skeleton */}
      <div className="rounded-xl border border-line bg-surface/30 p-6 space-y-6 animate-pulse">
        <div className="h-5 w-48 rounded bg-line/40" />

        <div className="space-y-2">
          <div className="h-4 w-28 rounded bg-line/40" />
          <div className="h-16 w-full rounded-lg bg-line/40" />
          <div className="h-16 w-full rounded-lg bg-line/40" />
          <div className="h-16 w-full rounded-lg bg-line/40" />
        </div>

        <div className="space-y-2">
          <div className="h-4 w-36 rounded bg-line/40" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="h-16 rounded-lg bg-line/40" />
            <div className="h-16 rounded-lg bg-line/40" />
            <div className="h-16 rounded-lg bg-line/40" />
            <div className="h-16 rounded-lg bg-line/40" />
          </div>
        </div>
      </div>

      {/* Fieldset 3: Goods and Language Skeleton */}
      <div className="rounded-xl border border-line bg-surface/30 p-6 space-y-6 animate-pulse">
        <div className="h-5 w-44 rounded bg-line/40" />

        <div className="space-y-2">
          <div className="h-4 w-32 rounded bg-line/40" />
          <div className="h-14 w-full rounded-lg bg-line/40" />
          <div className="h-14 w-full rounded-lg bg-line/40" />
        </div>

        <div className="space-y-2">
          <div className="h-4 w-36 rounded bg-line/40" />
          <div className="h-12 w-full rounded-lg bg-line/40" />
        </div>
      </div>

      {/* Buttons */}
      <div className="flex flex-col sm:flex-row gap-3 pt-2">
        <div className="h-12 w-32 rounded-lg bg-line/40 animate-pulse" />
        <div className="h-12 w-24 rounded-lg bg-line/40 animate-pulse" />
      </div>
    </div>
  );
}
