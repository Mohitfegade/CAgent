'use client';

import React, { useState, useTransition } from 'react';
import { setUserDecisionAction } from '@/lib/recon/run';
import type { UserDecision } from '@/lib/domain/reconciliation';

export interface DecisionButtonsProps {
  resultId: string;
  currentDecision?: UserDecision;
  onDecisionChange?: (newDecision: UserDecision) => void;
}

export function DecisionButtons({
  resultId,
  currentDecision = 'none',
  onDecisionChange,
}: DecisionButtonsProps) {
  const [isPending, startTransition] = useTransition();
  const [decision, setDecision] = useState<UserDecision>(currentDecision);
  const [showNoteInput, setShowNoteInput] = useState(false);
  const [notes, setNotes] = useState('');

  const handleSelectDecision = (newDecision: UserDecision) => {
    if (newDecision === 'disputed') {
      setShowNoteInput(true);
      return;
    }

    startTransition(async () => {
      const res = await setUserDecisionAction(resultId, newDecision);
      if (res.success) {
        setDecision(newDecision);
        onDecisionChange?.(newDecision);
      }
    });
  };

  const handleConfirmDispute = () => {
    startTransition(async () => {
      const res = await setUserDecisionAction(resultId, 'disputed', notes);
      if (res.success) {
        setDecision('disputed');
        setShowNoteInput(false);
        onDecisionChange?.('disputed');
      }
    });
  };

  if (showNoteInput) {
    return (
      <div className="space-y-2 p-2.5 rounded-lg bg-surface border border-line text-xs">
        <label className="block font-medium text-ink">
          Reason for Dispute:
        </label>
        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. Rate wrong, bill was cancelled, goods not received"
          className="w-full min-h-[48px] px-3 rounded-md bg-background border border-line text-ink focus:outline-hidden focus:ring-2 focus:ring-accent"
        />
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => setShowNoteInput(false)}
            className="min-h-[48px] px-3 py-1.5 rounded-md text-xs font-medium text-muted hover:text-ink transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={handleConfirmDispute}
            className="min-h-[48px] px-4 py-1.5 rounded-md text-xs font-semibold bg-danger text-surface hover:bg-danger/90 disabled:opacity-50 transition-colors"
          >
            Confirm Dispute
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        disabled={isPending}
        onClick={() => handleSelectDecision('accepted')}
        className={`min-h-[48px] px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
          decision === 'accepted'
            ? 'bg-accent/15 border-accent text-accent font-semibold'
            : 'bg-surface border-line text-ink hover:bg-surface-subtle'
        }`}
      >
        Accept Mismatch
      </button>

      <button
        type="button"
        disabled={isPending}
        onClick={() => handleSelectDecision('disputed')}
        className={`min-h-[48px] px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
          decision === 'disputed'
            ? 'bg-danger/15 border-danger text-danger font-semibold'
            : 'bg-surface border-line text-ink hover:bg-surface-subtle'
        }`}
      >
        Dispute
      </button>

      <button
        type="button"
        disabled={isPending}
        onClick={() => handleSelectDecision('ignored')}
        className={`min-h-[48px] px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
          decision === 'ignored'
            ? 'bg-muted/15 border-muted text-ink font-semibold'
            : 'bg-surface border-line text-muted hover:bg-surface-subtle'
        }`}
      >
        Ignore
      </button>

      {decision !== 'none' && (
        <span className="text-2xs text-muted font-medium ml-1">
          (Recorded: {decision})
        </span>
      )}
    </div>
  );
}
