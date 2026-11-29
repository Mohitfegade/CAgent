import React from 'react';
import { ACCEPT_CONFIDENCE } from '@/lib/extraction/thresholds';

export interface ConfidenceMarkProps {
  /** Confidence score as float (0.0 to 1.0) or percentage (0 to 100), or null/undefined when unavailable */
  confidence: number | null | undefined;
  /** Visual display size */
  size?: 'sm' | 'md' | 'lg';
  /** Optional additional CSS classes */
  className?: string;
  /** Custom label override (optional) */
  label?: string;
}

/**
 * ConfidenceMark displays the overall extraction confidence score
 * with clear plain-English status words and accessible high-contrast border styles.
 *
 * Rules:
 * - null / undefined / non-finite: "Not available" with dashed border.
 * - >= 0.92 (92%): "High confidence" with solid border.
 * - < 0.92: "Low confidence" with dashed warning border.
 * - ZERO hardcoded hex colors; strictly adheres to light theme design tokens.
 */
export function ConfidenceMark({
  confidence,
  size = 'md',
  className = '',
  label,
}: ConfidenceMarkProps) {
  const sizeClasses = {
    sm: 'text-xs px-2.5 py-1 gap-1.5',
    md: 'text-sm px-3.5 py-1.5 gap-2',
    lg: 'text-base px-4 py-2 gap-2.5 font-bold',
  }[size];

  if (confidence === null || confidence === undefined || !Number.isFinite(confidence)) {
    const missingLabel = label ?? 'Not available';
    return (
      <div
        role="status"
        aria-label={`Extraction confidence: ${missingLabel}`}
        className={`inline-flex items-center rounded-lg font-semibold bg-surface text-muted border-2 border-dashed border-line transition-colors ${sizeClasses} ${className}`.trim()}
      >
        <span
          aria-hidden="true"
          className={`inline-block rounded-full bg-muted ${
            size === 'sm' ? 'w-2 h-2' : size === 'lg' ? 'w-3 h-3' : 'w-2.5 h-2.5'
          }`}
        />
        <span>{missingLabel}</span>
      </div>
    );
  }

  // Normalize confidence to 0-100 percentage integer
  const normalizedFraction = confidence > 1 ? confidence / 100 : confidence;
  const percentage = Math.round(Math.max(0, Math.min(1, normalizedFraction)) * 100);

  const isHighConfidence = normalizedFraction >= ACCEPT_CONFIDENCE;
  const statusWord = isHighConfidence ? 'High confidence' : 'Low confidence';
  const displayLabel = label ?? `${percentage}% ${statusWord}`;

  return (
    <div
      role="status"
      aria-label={`Extraction confidence: ${displayLabel}`}
      className={`inline-flex items-center rounded-lg font-semibold bg-surface text-ink transition-colors ${
        isHighConfidence
          ? 'border-2 border-line'
          : 'border-2 border-dashed border-ink/40'
      } ${sizeClasses} ${className}`.trim()}
    >
      <span
        aria-hidden="true"
        className={`inline-block rounded-full ${
          size === 'sm' ? 'w-2 h-2' : size === 'lg' ? 'w-3 h-3' : 'w-2.5 h-2.5'
        } ${isHighConfidence ? 'bg-ink' : 'bg-muted'}`}
      />
      <span>{displayLabel}</span>
    </div>
  );
}

export default ConfidenceMark;
