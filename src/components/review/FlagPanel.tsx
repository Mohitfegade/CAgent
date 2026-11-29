'use client';

import React from 'react';
import type { ValidationFlag, FlagSeverity, ValidationFlagCode } from '@/lib/extraction/types';
import { getFlagMessage, type UserRole } from '@/lib/extraction/flag-messages';

export interface FlagPanelProps {
  /** Array of active statutory and arithmetic validation flags */
  flags: ValidationFlag[];
  /** Optional callback invoked when a flag is selected */
  onSelectFlag?: (flag: ValidationFlag) => void;
  /** Optional callback invoked with the target field name to focus */
  onFieldClick?: (field: string) => void;
  /** Role persona (defaults to 'accountant' with statutory citations) */
  role?: UserRole;
  /** Optional container class name */
  className?: string;
  /** Optional heading title */
  title?: string;
}

interface SeverityStyles {
  cardBorderClass: string;
  badgeBorderClass: string;
  badgeLabel: string;
  badgeDotClass: string;
}

/**
 * Returns accessible styling tokens based on severity.
 * Uses distinct border patterns (solid for critical, dashed for warning, dotted for info)
 * so status and severity are never conveyed by color alone.
 */
function getSeverityStyles(severity: FlagSeverity): SeverityStyles {
  switch (severity) {
    case 'critical':
      return {
        cardBorderClass: 'border-2 border-solid border-ink',
        badgeBorderClass: 'border-2 border-solid border-ink',
        badgeLabel: 'CRITICAL',
        badgeDotClass: 'bg-ink',
      };
    case 'warning':
      return {
        cardBorderClass: 'border-2 border-dashed border-ink/40',
        badgeBorderClass: 'border-2 border-dashed border-ink/70',
        badgeLabel: 'WARNING',
        badgeDotClass: 'bg-muted',
      };
    case 'info':
    default:
      return {
        cardBorderClass: 'border-2 border-dotted border-line',
        badgeBorderClass: 'border-2 border-dotted border-line',
        badgeLabel: 'INFO',
        badgeDotClass: 'bg-muted/70',
      };
  }
}

/**
 * Extracts explicit statutory citation references (e.g. "Section 31(1)", "Rule 46(b)")
 * from a message string to display prominently for accountants.
 */
function extractCitation(text: string): string | null {
  const match = text.match(/\b(Section\s+[0-9]+(?:\([0-9a-zA-Z]+\))*|Rule\s+[0-9]+(?:\([0-9a-zA-Z]+\))*|Notification\s+No\.\s+[0-9/]+)/i);
  return match ? match[1] : null;
}

/**
 * FlagPanel renders a live list of statutory validation flags currently active on the invoice.
 *
 * Rules:
 * - When 0 flags: shows clean success message ("All statutory GST fields and arithmetic checks passed validation").
 * - Displays severity badge (CRITICAL / WARNING / INFO with solid/dashed/dotted borders), statutory citations, and plain English description.
 * - Clicking a flag highlights or scrolls to the affected field.
 * - Interactive flag buttons have minimum 48px tap targets.
 * - Zero hardcoded hex colors; strictly adheres to semantic design tokens.
 */
export function FlagPanel({
  flags = [],
  onSelectFlag,
  onFieldClick,
  role = 'accountant',
  className = '',
  title = 'Validation Flags',
}: FlagPanelProps) {
  const handleFlagClick = (flag: ValidationFlag) => {
    onSelectFlag?.(flag);

    if (flag.field) {
      onFieldClick?.(flag.field);

      // Attempt DOM scroll and focus
      const candidateIds = [
        `field-${flag.field}`,
        flag.field,
        `field-${flag.field.replace(/_/g, '-')}`,
      ];

      let targetEl: HTMLElement | null = null;
      for (const id of candidateIds) {
        const el = document.getElementById(id);
        if (el) {
          targetEl = el;
          break;
        }
      }

      if (!targetEl) {
        // Try querySelector by name
        targetEl = document.querySelector(`[name="${flag.field}"]`);
      }

      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        // Focus the input if focusable
        const focusable =
          targetEl.tagName === 'INPUT' ||
          targetEl.tagName === 'SELECT' ||
          targetEl.tagName === 'TEXTAREA' ||
          targetEl.tagName === 'BUTTON'
            ? targetEl
            : targetEl.querySelector<HTMLElement>('input, select, textarea, button');
        focusable?.focus();
      }
    }
  };

  // 0 flags state: Clean statutory validation banner
  if (!flags || flags.length === 0) {
    return (
      <div
        role="status"
        aria-label="All statutory GST fields and arithmetic checks passed validation"
        className={`rounded-xl border border-line bg-surface p-4 flex items-center gap-3 transition-colors ${className}`.trim()}
      >
        <span
          className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-ink text-background text-sm font-bold flex-shrink-0"
          aria-hidden="true"
        >
          ✓
        </span>
        <div>
          <p className="text-sm font-bold text-ink">Clean validation</p>
          <p className="text-xs text-muted">
            All statutory GST fields and arithmetic checks passed validation.
          </p>
        </div>
      </div>
    );
  }

  const criticalCount = flags.filter((f) => f.severity === 'critical').length;
  const warningCount = flags.filter((f) => f.severity === 'warning').length;
  const infoCount = flags.filter((f) => f.severity === 'info').length;

  return (
    <div className={`space-y-3 ${className}`.trim()}>
      {/* Header with Title and Severity Counters */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="text-base font-bold text-ink flex items-center gap-2">
          <span>{title}</span>
          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-surface border border-line text-ink">
            {flags.length}
          </span>
        </h3>

        <div className="text-xs text-muted font-medium flex items-center gap-1.5 flex-wrap">
          {criticalCount > 0 && (
            <span className="font-semibold text-ink">
              {criticalCount} critical
            </span>
          )}
          {criticalCount > 0 && warningCount > 0 && <span>·</span>}
          {warningCount > 0 && <span>{warningCount} warning</span>}
          {(criticalCount > 0 || warningCount > 0) && infoCount > 0 && (
            <span>·</span>
          )}
          {infoCount > 0 && <span>{infoCount} info</span>}
        </div>
      </div>

      {/* Flags List */}
      <ul
        className="space-y-2.5"
        role="list"
        aria-label="Active statutory validation flags"
      >
        {flags.map((flag, index) => {
          const { cardBorderClass, badgeBorderClass, badgeLabel, badgeDotClass } =
            getSeverityStyles(flag.severity);

          // Build statutory accountant message
          const fullStatutoryMessage = getFlagMessage(
            flag.code as ValidationFlagCode,
            role,
            {
              expected: flag.expected,
              actual: flag.actual,
              field: flag.field,
            }
          );

          // Use provided message or computed statutory message
          const displayMessage = flag.message || fullStatutoryMessage;
          const citation = extractCitation(fullStatutoryMessage) || extractCitation(displayMessage);

          return (
            <li key={`${flag.code}-${flag.field ?? index}`}>
              <button
                type="button"
                onClick={() => handleFlagClick(flag)}
                aria-label={`${badgeLabel} flag: ${displayMessage}${
                  flag.field ? ` Click to inspect field ${flag.field}.` : ''
                }`}
                className={`w-full text-left min-h-[48px] p-4 rounded-xl bg-surface hover:bg-background transition-colors flex flex-col gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${cardBorderClass}`}
              >
                {/* Badge Row: Severity + Statutory Citation + Affected Field */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* Severity Badge with distinct border pattern */}
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-bold tracking-wide uppercase bg-background text-ink ${badgeBorderClass}`}
                    >
                      <span
                        className={`inline-block w-2 h-2 rounded-full ${badgeDotClass}`}
                        aria-hidden="true"
                      />
                      <span>{badgeLabel}</span>
                    </span>

                    {/* Statutory Citation Badge if present */}
                    {citation && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-mono font-medium bg-background border border-line text-ink">
                        {citation}
                      </span>
                    )}
                  </div>

                  {/* Target Field Pill */}
                  {flag.field && (
                    <span className="text-xs font-mono text-muted flex items-center gap-1">
                      <span>Field:</span>
                      <span className="font-semibold text-ink underline underline-offset-2">
                        {flag.field}
                      </span>
                      <span aria-hidden="true">→</span>
                    </span>
                  )}
                </div>

                {/* Plain English Description */}
                <p className="text-sm font-medium text-ink leading-snug">
                  {displayMessage}
                </p>

                {/* Discrepancy details if expected/actual provided */}
                {(flag.expected !== undefined || flag.actual !== undefined) && (
                  <div className="text-xs font-mono text-muted flex items-center gap-3 pt-1 border-t border-line/60">
                    {flag.expected !== undefined && (
                      <span>
                        Expected: <strong className="text-ink">{String(flag.expected)}</strong>
                      </span>
                    )}
                    {flag.actual !== undefined && (
                      <span>
                        Actual: <strong className="text-ink">{String(flag.actual)}</strong>
                      </span>
                    )}
                  </div>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default FlagPanel;
