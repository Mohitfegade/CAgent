"use client";

import { useEffect } from "react";
import Link from "next/link";

interface PortalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function PortalError({ error, reset }: PortalErrorProps) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div
      role="alert"
      className="max-w-xl mx-auto py-16 px-4 sm:px-6 text-center space-y-6"
    >
      <div className="space-y-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted">
          Error
        </span>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
          Something went wrong
        </h1>
        <p className="text-base text-muted max-w-md mx-auto">
          We were unable to load your portal information. Please try again or return to your portal home.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-4">
        <button
          type="button"
          onClick={() => reset()}
          className="min-h-[48px] px-6 py-3 rounded-lg text-sm font-semibold bg-accent text-on-accent hover:bg-accent-hover transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Try again
        </button>
        <Link
          href="/portal"
          className="min-h-[48px] inline-flex items-center justify-center px-6 py-3 rounded-lg border border-line bg-surface text-sm font-medium text-ink hover:bg-surface/80 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Back to portal home
        </Link>
      </div>
    </div>
  );
}
