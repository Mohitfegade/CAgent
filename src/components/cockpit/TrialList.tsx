'use client';

import React, { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { deleteTimeTrialAction } from '@/lib/cockpit/trials-actions';
import {
  calculateTrialSavings,
  type TimeTrial,
} from '@/lib/cockpit/trials';

export interface TrialListProps {
  trials: TimeTrial[];
  isAdmin?: boolean;
}

export function TrialList({ trials, isAdmin = true }: TrialListProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const activeTrials = trials.filter((t) => !t.deletedAt);

  const handleDelete = (trialId: string) => {
    setErrorMessage(null);
    setDeletingId(trialId);
    setConfirmDeleteId(null);

    startTransition(async () => {
      try {
        const result = await deleteTimeTrialAction(trialId);
        if (!result.success) {
          setErrorMessage(result.error || 'Failed to delete trial.');
        } else {
          router.refresh();
        }
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'An error occurred while deleting the trial.'
        );
      } finally {
        setDeletingId(null);
      }
    });
  };

  const formatDate = (isoString: string): string => {
    try {
      const d = new Date(isoString);
      return new Intl.DateTimeFormat('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }).format(d);
    } catch {
      return isoString;
    }
  };

  if (activeTrials.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-line bg-surface/50 p-8 text-center space-y-2">
        <p className="text-base font-medium text-ink">No recorded time trials</p>
        <p className="text-sm text-muted max-w-md mx-auto">
          Record a batch trial using the form to build your practice benchmark. Empirical entries will display here with calculated time savings.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-line bg-surface p-4 text-sm text-ink space-y-1"
        >
          <div className="font-semibold text-ink">Deletion failed</div>
          <p className="text-muted">{errorMessage}</p>
        </div>
      )}

      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-line bg-background text-xs font-semibold uppercase tracking-wider text-muted">
              <th scope="col" className="py-3.5 px-4">Date</th>
              <th scope="col" className="py-3.5 px-4">Batch Label</th>
              <th scope="col" className="py-3.5 px-4 text-right">Bills</th>
              <th scope="col" className="py-3.5 px-4 text-right">Manual</th>
              <th scope="col" className="py-3.5 px-4 text-right">Platform</th>
              <th scope="col" className="py-3.5 px-4 text-right">Savings</th>
              <th scope="col" className="py-3.5 px-4 text-center">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {activeTrials.map((trial) => {
              const savings = calculateTrialSavings(trial.manualMinutes, trial.platformMinutes);
              const isDeleting = deletingId === trial.id || isPending;
              const isConfirming = confirmDeleteId === trial.id;

              return (
                <tr key={trial.id} className="hover:bg-background/60 transition-colors">
                  <td className="py-4 px-4 text-muted whitespace-nowrap">
                    {formatDate(trial.createdAt)}
                  </td>
                  <td className="py-4 px-4">
                    <div className="font-medium text-ink">{trial.batchLabel}</div>
                    {trial.notes && (
                      <div className="text-xs text-muted truncate max-w-xs">{trial.notes}</div>
                    )}
                  </td>
                  <td className="py-4 px-4 text-right font-medium text-ink whitespace-nowrap">
                    {trial.billsCount}
                  </td>
                  <td className="py-4 px-4 text-right text-muted whitespace-nowrap">
                    {trial.manualMinutes} min
                  </td>
                  <td className="py-4 px-4 text-right text-ink font-medium whitespace-nowrap">
                    {trial.platformMinutes} min
                  </td>
                  <td className="py-4 px-4 text-right whitespace-nowrap">
                    <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold bg-surface border border-line text-ink">
                      {savings}% saved
                    </span>
                  </td>
                  <td className="py-4 px-4 text-center whitespace-nowrap">
                    {isAdmin ? (
                      isConfirming ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleDelete(trial.id)}
                            disabled={isDeleting}
                            className="inline-flex items-center justify-center min-h-[48px] px-3 py-1.5 text-xs font-semibold rounded bg-accent text-on-accent hover:bg-accent-hover transition-colors"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            disabled={isDeleting}
                            className="inline-flex items-center justify-center min-h-[48px] px-3 py-1.5 text-xs font-medium rounded border border-line text-ink hover:bg-surface transition-colors"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(trial.id)}
                          disabled={isDeleting}
                          aria-label={`Delete trial ${trial.batchLabel}`}
                          className="inline-flex items-center justify-center min-h-[48px] px-3 py-2 text-xs font-medium text-muted hover:text-ink transition-colors"
                        >
                          Delete
                        </button>
                      )
                    ) : (
                      <span className="text-xs text-muted" title="Admin role required to delete">
                        Admin only
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Card View */}
      <div className="block md:hidden space-y-3">
        {activeTrials.map((trial) => {
          const savings = calculateTrialSavings(trial.manualMinutes, trial.platformMinutes);
          const isDeleting = deletingId === trial.id || isPending;
          const isConfirming = confirmDeleteId === trial.id;

          return (
            <div
              key={trial.id}
              className="rounded-lg border border-line bg-surface p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-ink text-base">{trial.batchLabel}</h3>
                  <p className="text-xs text-muted">{formatDate(trial.createdAt)}</p>
                </div>
                <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold bg-background border border-line text-ink">
                  {savings}% saved
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 py-2 border-y border-line text-center text-xs">
                <div>
                  <span className="text-muted block">Bills</span>
                  <span className="font-bold text-ink text-sm">{trial.billsCount}</span>
                </div>
                <div>
                  <span className="text-muted block">Manual</span>
                  <span className="font-medium text-ink text-sm">{trial.manualMinutes}m</span>
                </div>
                <div>
                  <span className="text-muted block">Platform</span>
                  <span className="font-medium text-ink text-sm">{trial.platformMinutes}m</span>
                </div>
              </div>

              {trial.notes && (
                <p className="text-xs text-muted line-clamp-2">{trial.notes}</p>
              )}

              <div className="pt-1 flex items-center justify-end">
                {isAdmin ? (
                  isConfirming ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleDelete(trial.id)}
                        disabled={isDeleting}
                        className="inline-flex items-center justify-center min-h-[48px] px-4 py-2 text-xs font-semibold rounded bg-accent text-on-accent"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        disabled={isDeleting}
                        className="inline-flex items-center justify-center min-h-[48px] px-3 py-2 text-xs font-medium rounded border border-line text-ink"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(trial.id)}
                      disabled={isDeleting}
                      aria-label={`Delete trial ${trial.batchLabel}`}
                      className="inline-flex items-center justify-center min-h-[48px] px-4 py-2 text-xs font-medium text-muted hover:text-ink"
                    >
                      Delete
                    </button>
                  )
                ) : (
                  <span className="text-xs text-muted">Admin only</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
