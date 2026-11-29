'use client';

import React, { useState, useEffect, useRef } from 'react';

export interface ApproveBarProps {
  /** Invoice optimistic concurrency version integer */
  version: number;
  /** Primary approval action */
  onApprove: () => void | Promise<void>;
  /** Secondary rejection action with mandatory accountant reason note */
  onReject: (reason: string) => void | Promise<void>;
  /** Save draft action to persist edits without advancing status */
  onSaveDraft: () => void | Promise<void>;
  /** Navigation to next invoice exception requiring review */
  onNextException?: () => void;
  /** Whether there is a next exception available in the queue */
  hasNextException?: boolean;
  /** Loading state during save draft operation */
  isSaving?: boolean;
  /** Loading state during approval operation */
  isApproving?: boolean;
  /** Loading state during rejection operation */
  isRejecting?: boolean;
  /** Master disable flag */
  disabled?: boolean;
  /** Whether the bill is eligible for approval (e.g. false if critical flags persist) */
  canApprove?: boolean;
  /** Optional count of remaining critical statutory flags */
  criticalFlagsCount?: number;
  /** Optional container class name */
  className?: string;
}

/**
 * Accessible SVG Spinner using semantic theme colors.
 */
function Spinner({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      className={`animate-spin ${className}`}
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
      />
    </svg>
  );
}

/**
 * ApproveBar is a sticky bottom action bar for the accountant reviewing purchase bills.
 *
 * Rules:
 * - Primary "Approve Bill" button with min 48px tap target and Ctrl+Enter keyboard shortcut.
 * - Secondary "Reject Bill" button opening an accessible dialog for the client explanation note.
 * - "Save Draft" button to persist modifications without approving.
 * - "Next Exception →" button with 'N' keyboard shortcut to navigate directly to the next pending bill.
 * - Concurrency control: Displays current version pill (`v{version}`).
 * - Minimum 48px tap targets on all buttons and modal inputs.
 * - Zero hardcoded hex colors; strictly adheres to semantic design tokens.
 */
export function ApproveBar({
  version,
  onApprove,
  onReject,
  onSaveDraft,
  onNextException,
  hasNextException = true,
  isSaving = false,
  isApproving = false,
  isRejecting = false,
  disabled = false,
  canApprove = true,
  criticalFlagsCount = 0,
  className = '',
}: ApproveBarProps) {
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const rejectTextareaRef = useRef<HTMLTextAreaElement>(null);

  const isBusy = isSaving || isApproving || isRejecting;
  const isApproveDisabled = disabled || isBusy || !canApprove;

  // Focus textarea when reject modal opens
  useEffect(() => {
    if (showRejectModal) {
      const timer = setTimeout(() => {
        rejectTextareaRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [showRejectModal]);

  // Global Keyboard Shortcuts (Ctrl+Enter to approve, N to advance exception)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      // If modal is open, let modal own key events
      if (showRejectModal) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setShowRejectModal(false);
          setRejectReason('');
        }
        return;
      }

      // 1. Ctrl + Enter or Cmd + Enter -> Approve Bill
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        if (!isApproveDisabled) {
          e.preventDefault();
          onApprove();
        }
        return;
      }

      // 2. 'N' or 'n' -> Next Exception (only when not typing in an input/textarea)
      const activeEl = document.activeElement;
      const isTyping =
        activeEl instanceof HTMLInputElement ||
        activeEl instanceof HTMLTextAreaElement ||
        activeEl instanceof HTMLSelectElement ||
        (activeEl as HTMLElement)?.isContentEditable;

      if (
        !isTyping &&
        (e.key === 'n' || e.key === 'N') &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey
      ) {
        if (onNextException && hasNextException && !isBusy && !disabled) {
          e.preventDefault();
          onNextException();
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    showRejectModal,
    isApproveDisabled,
    isBusy,
    disabled,
    onApprove,
    onNextException,
    hasNextException,
  ]);

  const handleConfirmReject = async () => {
    const trimmed = rejectReason.trim();
    if (!trimmed || isRejecting) return;
    try {
      await onReject(trimmed);
      setShowRejectModal(false);
    } catch {
      // Keep modal open if reject failed
    }
  };

  return (
    <>
      <footer
        role="region"
        aria-label="Bill review actions"
        className={`sticky bottom-0 z-30 bg-background/95 backdrop-blur-md border-t border-line py-3 px-4 sm:px-6 shadow-lg transition-colors ${className}`.trim()}
      >
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          {/* Left: Version Pill & Status Note */}
          <div className="flex items-center gap-3 flex-wrap">
            <span
              aria-label={`Invoice database concurrency version ${version}`}
              title="Optimistic lock version"
              className="inline-flex items-center px-3 py-1.5 rounded-full border border-line bg-surface text-xs font-mono font-bold text-ink"
            >
              v{version}
            </span>

            {!canApprove && criticalFlagsCount > 0 && (
              <span className="text-xs font-medium text-ink flex items-center gap-1.5">
                <span
                  className="inline-block w-2 h-2 rounded-full bg-ink"
                  aria-hidden="true"
                />
                <span>
                  {criticalFlagsCount} critical{' '}
                  {criticalFlagsCount === 1 ? 'flag' : 'flags'} must be resolved before
                  approval
                </span>
              </span>
            )}
          </div>

          {/* Right: Actions Bar with 48px Tap Targets */}
          <div className="flex items-center gap-2.5 flex-wrap justify-end">
            {/* Save Draft Button */}
            <button
              type="button"
              onClick={onSaveDraft}
              disabled={disabled || isBusy}
              aria-label="Save current edits as draft without approving"
              className="inline-flex items-center justify-center min-h-[48px] px-5 py-3 rounded-lg border border-line bg-surface hover:bg-background text-sm font-semibold text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
            >
              {isSaving ? (
                <span className="inline-flex items-center gap-2">
                  <Spinner className="w-4 h-4 text-ink" />
                  <span>Saving Draft...</span>
                </span>
              ) : (
                <span>Save Draft</span>
              )}
            </button>

            {/* Reject Bill Button */}
            <button
              type="button"
              onClick={() => {
                setRejectReason('');
                setShowRejectModal(true);
              }}
              disabled={disabled || isBusy}
              aria-label="Reject bill and request replacement or clarification from client owner"
              className="inline-flex items-center justify-center min-h-[48px] px-5 py-3 rounded-lg border border-line bg-surface hover:bg-background text-sm font-semibold text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
            >
              {isRejecting ? (
                <span className="inline-flex items-center gap-2">
                  <Spinner className="w-4 h-4 text-ink" />
                  <span>Rejecting...</span>
                </span>
              ) : (
                <span>Reject Bill</span>
              )}
            </button>

            {/* Approve Bill Primary Button */}
            <button
              type="button"
              onClick={onApprove}
              disabled={isApproveDisabled}
              title={
                !canApprove
                  ? 'Resolve all critical validation flags before approving'
                  : 'Shortcut: Ctrl + Enter'
              }
              aria-label="Approve bill and advance status to approved"
              className="inline-flex items-center justify-center min-h-[48px] px-6 py-3 rounded-lg bg-accent text-on-accent hover:bg-accent-hover text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 disabled:opacity-50"
            >
              {isApproving ? (
                <span className="inline-flex items-center gap-2">
                  <Spinner className="w-4 h-4 text-on-accent" />
                  <span>Approving...</span>
                </span>
              ) : (
                <span className="inline-flex items-center">
                  <span>Approve Bill</span>
                  <kbd
                    aria-hidden="true"
                    className="hidden sm:inline-block ml-2 px-1.5 py-0.5 text-xs font-mono rounded bg-on-accent/20 text-on-accent select-none"
                  >
                    Ctrl + ↵
                  </kbd>
                </span>
              )}
            </button>

            {/* Next Exception Shortcut Button */}
            {onNextException && (
              <button
                type="button"
                onClick={onNextException}
                disabled={!hasNextException || isBusy || disabled}
                title="Navigate to next purchase bill needing review (Shortcut: N)"
                aria-label="Navigate to next exception"
                className="inline-flex items-center justify-center min-h-[48px] px-4 py-3 rounded-lg border border-line bg-surface hover:bg-background text-sm font-semibold text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40"
              >
                <span>Next Exception →</span>
                <kbd
                  aria-hidden="true"
                  className="hidden sm:inline-block ml-1.5 px-1.5 py-0.5 text-xs font-mono rounded bg-background border border-line text-ink select-none"
                >
                  N
                </kbd>
              </button>
            )}
          </div>
        </div>
      </footer>

      {/* ========================================================================= */}
      {/* Reject Reason Modal Dialog                                                */}
      {/* ========================================================================= */}
      {showRejectModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject-dialog-title"
          aria-describedby="reject-dialog-desc"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/50 backdrop-blur-xs"
        >
          <div className="bg-background border border-line rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="space-y-1">
              <h4
                id="reject-dialog-title"
                className="text-lg font-bold text-ink"
              >
                Reject Purchase Bill
              </h4>
              <p id="reject-dialog-desc" className="text-sm text-muted">
                Please provide a clear reason for rejecting this bill. This note
                is shared with the business owner so they can provide a clearer scan
                or tax clarification.
              </p>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="reject-reason-input"
                className="text-xs font-semibold text-muted"
              >
                Rejection Note for Business Owner
              </label>
              <textarea
                id="reject-reason-input"
                ref={rejectTextareaRef}
                rows={4}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Document is torn or blurry; please capture a high-resolution photo showing supplier GSTIN and total amount."
                className="w-full min-h-[96px] p-3 text-base text-ink bg-background border border-line rounded-lg focus:outline-none focus:ring-2 focus:ring-accent disabled:opacity-50"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowRejectModal(false);
                  setRejectReason('');
                }}
                disabled={isRejecting}
                className="inline-flex items-center justify-center min-h-[48px] px-5 py-3 rounded-lg border border-line bg-surface hover:bg-background text-sm font-semibold text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleConfirmReject}
                disabled={!rejectReason.trim() || isRejecting}
                className="inline-flex items-center justify-center min-h-[48px] px-6 py-3 rounded-lg bg-ink text-background hover:bg-muted text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
              >
                {isRejecting ? (
                  <span className="inline-flex items-center gap-2">
                    <Spinner className="w-4 h-4 text-background" />
                    <span>Rejecting...</span>
                  </span>
                ) : (
                  <span>Confirm Rejection</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default ApproveBar;
