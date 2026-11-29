'use client';

import React, { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { openCasesFromRun } from '@/lib/cases/actions';

export interface CreateCasesButtonProps {
  runId?: string | null;
  clientId: string;
  className?: string;
}

export function CreateCasesButton({
  runId,
  clientId,
  className = '',
}: CreateCasesButtonProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!runId) {
    return null;
  }

  const handleCreateCases = () => {
    setMessage(null);
    setErrorMessage(null);

    startTransition(async () => {
      const res = await openCasesFromRun(runId);
      if (res.success) {
        const count = res.data?.openedCasesCount ?? 0;
        setMessage(
          count > 0
            ? `Successfully created / updated ${count} supplier case${count === 1 ? '' : 's'}.`
            : 'No new supplier discrepancies found to open.'
        );
        router.refresh();
      } else {
        setErrorMessage(res.error || 'Failed to create cases from run.');
      }
    });
  };

  return (
    <div className="inline-flex flex-col gap-2">
      <button
        type="button"
        disabled={isPending}
        onClick={handleCreateCases}
        className={`min-h-[48px] px-5 py-2.5 rounded-lg border border-line bg-surface text-ink text-sm font-semibold hover:bg-surface-subtle focus:outline-hidden focus:ring-2 focus:ring-accent disabled:opacity-50 transition-colors shadow-2xs inline-flex items-center gap-2 ${className}`}
        aria-label="Create dispute cases for unresolved supplier discrepancies"
      >
        <span>📁</span>
        <span>{isPending ? 'Grouping Cases...' : 'Create Cases'}</span>
      </button>

      {message && (
        <div className="text-xs font-medium text-emerald-700 flex items-center gap-2">
          <span>✓ {message}</span>
          <button
            type="button"
            onClick={() => router.push(`/app/clients/${clientId}/cases`)}
            className="underline font-semibold hover:text-emerald-900"
          >
            View Cases →
          </button>
        </div>
      )}

      {errorMessage && (
        <span className="text-xs font-medium text-danger">✕ {errorMessage}</span>
      )}
    </div>
  );
}
