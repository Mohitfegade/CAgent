'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { siteConfig } from '@/config/site';

interface InviteErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function InviteError({ error, reset }: InviteErrorProps) {
  useEffect(() => {
    // Log only a non-sensitive digest so invite tokens, emails, or PII are never exposed in client logs.
    if (error?.digest) {
      console.error('[invite] Unexpected route error', { digest: error.digest });
    } else {
      console.error('[invite] Unexpected route error');
    }
  }, [error?.digest]);

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-4 sm:p-6 bg-background">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <Link
            href="/"
            className="inline-flex items-center min-h-[48px] py-2 text-2xl font-bold tracking-tight text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-[4px]"
          >
            {siteConfig.name}
          </Link>
        </div>

        <div
          role="alert"
          className="w-full rounded-[12px] border border-line bg-surface p-6 sm:p-8 text-center space-y-6"
        >
          <div className="space-y-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              Error
            </span>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
              Something went wrong
            </h1>
            <p className="text-base text-muted">
              We could not load this invitation page. Please try again or go to the login page.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => reset()}
              className="min-h-[48px] w-full sm:w-auto px-6 py-3 rounded-lg text-sm font-semibold bg-accent text-on-accent hover:bg-accent-hover transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Try again
            </button>
            <Link
              href="/login"
              className="min-h-[48px] w-full sm:w-auto inline-flex items-center justify-center px-6 py-3 rounded-lg border border-line bg-background text-sm font-medium text-ink hover:bg-surface transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Go to login
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
