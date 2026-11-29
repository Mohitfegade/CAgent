import React from 'react';
import type { ValidationFlag, FlagSeverity, ValidationFlagCode } from '@/lib/extraction/types';
import { getFlagMessage, type UserRole } from '@/lib/extraction/flag-messages';

export interface FlagListProps {
  /** Array of validation flags */
  flags: ValidationFlag[];
  /** Display persona: accountant gets statutory citations, owner gets simplified language */
  role?: UserRole;
  /** Optional container class name */
  className?: string;
}

/**
 * Returns accessible styling tokens based on severity.
 * Uses distinct border styles (solid, dashed, dotted) so information is never conveyed by color alone.
 */
function getSeverityStyles(severity: FlagSeverity): {
  borderClass: string;
  badgeLabel: string;
} {
  switch (severity) {
    case 'critical':
      return {
        borderClass: 'border-2 border-solid border-ink',
        badgeLabel: 'Critical',
      };
    case 'warning':
      return {
        borderClass: 'border-2 border-dashed border-ink/60',
        badgeLabel: 'Warning',
      };
    case 'info':
    default:
      return {
        borderClass: 'border-2 border-dotted border-line',
        badgeLabel: 'Info',
      };
  }
}

/**
 * FlagList displays statutory and arithmetic validation flags
 * with plain English explanations tailored by role.
 *
 * Rules:
 * - When flags are empty: renders a clean status banner.
 * - Words + distinct border styles (solid vs dashed vs dotted) for WCAG compliance.
 * - ZERO hardcoded hex colors; strictly light theme design tokens.
 */
export function FlagList({
  flags,
  role = 'accountant',
  className = '',
}: FlagListProps) {
  if (!flags || flags.length === 0) {
    return (
      <div
        className={`p-4 rounded-xl border border-line bg-surface text-ink flex items-center gap-3 ${className}`.trim()}
        role="status"
        aria-label="No validation flags detected"
      >
        <span
          className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-ink text-background text-xs font-bold"
          aria-hidden="true"
        >
          ✓
        </span>
        <div>
          <p className="text-sm font-semibold text-ink">Clean bill</p>
          <p className="text-xs text-muted">
            All statutory GST fields and arithmetic checks passed validation.
          </p>
        </div>
      </div>
    );
  }

  const criticalCount = flags.filter((f) => f.severity === 'critical').length;
  const warningCount = flags.filter((f) => f.severity === 'warning').length;

  return (
    <div className={`space-y-3 ${className}`.trim()}>
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold text-ink flex items-center gap-2">
          <span>Validation Flags</span>
          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-surface border border-line text-ink">
            {flags.length}
          </span>
        </h3>
        <p className="text-xs text-muted">
          {criticalCount > 0 && `${criticalCount} critical`}
          {criticalCount > 0 && warningCount > 0 && ' · '}
          {warningCount > 0 && `${warningCount} warning`}
        </p>
      </div>

      <ul className="space-y-2.5" role="list" aria-label="Validation flags list">
        {flags.map((flag, index) => {
          const { borderClass, badgeLabel } = getSeverityStyles(flag.severity);
          const message = getFlagMessage(flag.code as ValidationFlagCode, role, {
            field: flag.field,
            expected: flag.expected,
            actual: flag.actual,
          }) || flag.message;

          return (
            <li
              key={`${flag.code}-${index}`}
              className={`p-3.5 rounded-lg bg-background ${borderClass} transition-colors`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-surface border border-line text-ink">
                      {badgeLabel}
                    </span>
                    <span className="text-xs font-mono text-muted">
                      {flag.code}
                    </span>
                    {flag.field && (
                      <span className="text-xs text-muted font-medium">
                        [{flag.field}]
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-medium text-ink leading-snug">
                    {message}
                  </p>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default FlagList;
