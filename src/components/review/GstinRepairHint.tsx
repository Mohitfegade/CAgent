'use client';

import React from 'react';

export interface GstinRepairHintProps {
  /** Currently extracted or entered supplier GSTIN */
  currentGstin?: string | null;
  /** Suggested repaired GSTIN produced by OCR normalization */
  suggestedGstin: string;
  /** Callback triggered when the user accepts the repaired GSTIN */
  onAccept: (repairedGstin: string) => void;
  /** Optional explanation of the OCR repair (e.g. character substitution reason) */
  reason?: string;
  /** Optional container class name */
  className?: string;
}

/**
 * GstinRepairHint displays an actionable banner when an OCR look-alike character error
 * (such as 'O' vs '0', 'I' vs '1') has been detected and a checksum-valid GSTIN is available.
 *
 * Requirements:
 * - Shows: "Suggested repair from OCR: {suggestedGstin} (passes checksum)".
 * - "Accept repair" button (min 48px tap target) that triggers callback to apply the suggestion immediately.
 * - Zero hardcoded hex colors; strictly adheres to semantic design tokens.
 */
export function GstinRepairHint({
  currentGstin,
  suggestedGstin,
  onAccept,
  reason,
  className = '',
}: GstinRepairHintProps) {
  // If no suggestion or suggestion identical to current, don't show
  if (!suggestedGstin) return null;

  const normalizedCurrent = (currentGstin ?? '').trim().toUpperCase();
  const normalizedSuggested = suggestedGstin.trim().toUpperCase();

  if (normalizedCurrent && normalizedCurrent === normalizedSuggested) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="GSTIN OCR repair recommendation"
      className={`rounded-xl border border-line bg-surface p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 transition-colors ${className}`.trim()}
    >
      <div className="space-y-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-background border border-line text-ink"
            aria-hidden="true"
          >
            OCR Repair Hint
          </span>
          <p className="text-sm font-semibold text-ink">
            Suggested repair from OCR:{' '}
            <span className="font-mono font-bold tracking-wide text-ink underline decoration-line underline-offset-2">
              {normalizedSuggested}
            </span>{' '}
            <span className="font-normal text-muted">(passes checksum)</span>
          </p>
        </div>

        <p className="text-xs text-muted">
          {reason ??
            (normalizedCurrent
              ? `Original OCR read "${normalizedCurrent}" failed Luhn Mod-36 checksum. Corrected look-alike characters.`
              : 'Passes official GSTN Luhn Mod-36 checksum.')}
        </p>
      </div>

      <button
        type="button"
        onClick={() => onAccept(normalizedSuggested)}
        aria-label={`Accept repair: apply ${normalizedSuggested} as supplier GSTIN`}
        className="inline-flex items-center justify-center min-h-[48px] px-6 py-3 rounded-lg bg-accent text-on-accent hover:bg-accent-hover text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 flex-shrink-0"
      >
        Accept repair
      </button>
    </div>
  );
}

export default GstinRepairHint;
