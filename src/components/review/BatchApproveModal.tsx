'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { formatINR } from '@/lib/money';
import { approveCleanBatch } from '@/lib/review/actions';

export interface BatchApproveModalProps {
  /** Whether modal is open */
  isOpen: boolean;
  /** Callback to close modal */
  onClose: () => void;
  /** Active client UUID */
  clientId: string;
  /** Number of eligible clean bills (0 critical/warning flags, confidence >= 0.92) */
  cleanBillsCount: number;
  /** Optional aggregate total monetary value in INR */
  totalAmount?: number | null;
  /** Optional callback invoked upon successful batch approval */
  onSuccess?: () => void;
}

/**
 * BatchApproveModal provides accountant confirmation for batch-approving clean bills.
 *
 * Rules:
 * - Shows summary: count of clean bills to approve (capped at 50), total amount.
 * - Displays mandatory note: "Approved bills transition to pending ITC state. Filing stays human."
 * - Confirm and Cancel buttons with minimum 48px tap targets.
 * - Calls `approveCleanBatch` server action from `@/lib/review/actions`.
 * - Strictly semantic design tokens only, zero hardcoded hex colors.
 */
export function BatchApproveModal(props: BatchApproveModalProps) {
  if (!props.isOpen) {
    return null;
  }

  return <BatchApproveModalContent {...props} />;
}

function BatchApproveModalContent({
  onClose,
  clientId,
  cleanBillsCount,
  totalAmount,
  onSuccess,
}: BatchApproveModalProps) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const effectiveCount = Math.min(Math.max(0, cleanBillsCount), 50);

  // Close on Escape key when not submitting
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSubmitting, onClose]);

  const handleConfirm = useCallback(async () => {
    if (isSubmitting || effectiveCount <= 0) return;

    try {
      setIsSubmitting(true);
      setErrorMessage(null);

      const result = await approveCleanBatch(clientId, 50);

      if (!result.success) {
        setErrorMessage(
          result.error || 'Failed to approve clean bills. Please try again.'
        );
        return;
      }

      onSuccess?.();
      router.refresh();
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred during batch approval.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }, [clientId, effectiveCount, isSubmitting, onClose, onSuccess, router]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="batch-approve-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-lg bg-background rounded-xl border border-line shadow-xl p-6 sm:p-7 space-y-6">
        {/* Modal Header */}
        <div className="space-y-1">
          <h2
            id="batch-approve-modal-title"
            className="text-xl font-bold text-ink tracking-tight"
          >
            Approve Clean Bills
          </h2>
          <p className="text-sm text-muted">
            Batch-approve verified purchase bills meeting automated compliance criteria.
          </p>
        </div>

        {/* Summary Card */}
        <div className="p-4 rounded-lg bg-surface border border-line space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium text-muted">Eligible clean bills:</span>
            <span className="font-bold text-ink">
              {effectiveCount} {effectiveCount === 1 ? 'bill' : 'bills'}
              {cleanBillsCount > 50 && (
                <span className="text-xs text-muted font-normal ml-1">
                  (of {cleanBillsCount} eligible, capped at 50)
                </span>
              )}
            </span>
          </div>

          {totalAmount !== undefined && totalAmount !== null && (
            <div className="flex items-center justify-between text-sm pt-2 border-t border-line">
              <span className="font-medium text-muted">Total invoice value:</span>
              <span className="font-mono font-bold text-ink">
                {formatINR(totalAmount)}
              </span>
            </div>
          )}

          <div className="flex items-start gap-2 pt-2 border-t border-line text-xs text-muted">
            <span className="font-bold text-ink shrink-0">•</span>
            <span>
              All selected bills have 0 critical or warning flags and an overall extraction
              confidence score of 92% or higher.
            </span>
          </div>
        </div>

        {/* Statutory Compliance Note */}
        <div
          role="note"
          aria-label="Statutory transition note"
          className="p-3.5 rounded-lg border border-line bg-surface/50 text-xs text-muted space-y-1"
        >
          <p className="font-semibold text-ink">Important Note:</p>
          <p className="leading-relaxed">
            Approved bills transition to pending ITC state. Filing stays human.
          </p>
        </div>

        {/* Error Notice */}
        {errorMessage && (
          <div
            role="alert"
            className="p-3.5 rounded-lg border-2 border-solid border-ink bg-surface text-ink text-sm font-medium"
          >
            {errorMessage}
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="w-full sm:w-auto inline-flex items-center justify-center min-h-[48px] px-5 py-2.5 rounded-[8px] border border-line bg-background text-sm font-semibold text-ink hover:bg-surface transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleConfirm}
            disabled={isSubmitting || effectiveCount <= 0}
            className="w-full sm:w-auto inline-flex items-center justify-center min-h-[48px] px-5 py-2.5 rounded-[8px] bg-ink text-sm font-semibold text-background hover:opacity-90 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
          >
            {isSubmitting
              ? 'Approving clean bills...'
              : `Approve ${effectiveCount} ${effectiveCount === 1 ? 'bill' : 'bills'}`}
          </button>
        </div>
      </div>
    </div>
  );
}

export default BatchApproveModal;
