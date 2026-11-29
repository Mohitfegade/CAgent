export default function InviteLoading() {
  return (
    <main
      role="status"
      aria-busy="true"
      className="min-h-screen flex items-center justify-center p-4 bg-background"
    >
      <span className="sr-only">Loading invitation...</span>
      <div className="w-full max-w-md rounded-[12px] border border-line bg-surface p-6 sm:p-8 text-center space-y-6 animate-pulse">
        {/* Title skeleton */}
        <div className="space-y-2">
          <div className="h-7 w-3/4 mx-auto rounded bg-line/40" />
          <div className="h-7 w-1/2 mx-auto rounded bg-line/40" />
        </div>

        {/* Subtitle skeleton */}
        <div className="space-y-1.5 max-w-xs mx-auto">
          <div className="h-4 w-full rounded bg-line/40" />
          <div className="h-4 w-5/6 mx-auto rounded bg-line/40" />
        </div>

        {/* Input & Button form skeleton */}
        <div className="space-y-4 text-left pt-2">
          <div className="space-y-2">
            <div className="h-4 w-28 rounded bg-line/40" />
            <div className="h-12 w-full rounded-lg bg-line/40" />
          </div>
          <div className="h-12 w-full rounded-lg bg-line/40" />
        </div>
      </div>
    </main>
  );
}
