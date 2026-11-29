'use client';

import React, { useId } from 'react';
import { ACCEPT_CONFIDENCE } from '@/lib/extraction/thresholds';

export interface EditableFieldProps {
  /** Visible label text for the field */
  label: string;
  /** Form field name */
  name: string;
  /** Current value of the field */
  value: string | number;
  /** Callback invoked when the user modifies the input value */
  onChange: (value: string) => void;
  /** Extraction confidence score (0.0 to 1.0 or 0 to 100) */
  confidence?: number;
  /** Original value extracted by AI before user edits */
  aiInitialValue?: string | null;
  /** Statutory or validation flag message associated with this field */
  flagMessage?: string | null;
  /** Whether the field is disabled */
  disabled?: boolean;
  /** Input type (text, number, date) */
  type?: 'text' | 'number' | 'date';
  /** Optional placeholder */
  placeholder?: string;
  /** Optional HTML id attribute (defaults to generated id) */
  id?: string;
  /** Optional container class name */
  className?: string;
  /** Optional prefix symbol (e.g. '₹') */
  prefix?: string;
  /** Optional suffix text (e.g. 'Paise' or '%') */
  suffix?: string;
  /** Optional step for number inputs */
  step?: string | number;
  /** Input mode hint for mobile virtual keyboards */
  inputMode?: 'text' | 'decimal' | 'numeric' | 'tel' | 'search' | 'email' | 'url';
  /** Whether input is required */
  required?: boolean;
  /** Whether input is read only */
  readOnly?: boolean;
  /** On blur event handler */
  onBlur?: React.FocusEventHandler<HTMLInputElement>;
  /** On focus event handler */
  onFocus?: React.FocusEventHandler<HTMLInputElement>;
}

/**
 * EditableField is an accessible input component for invoice header fields
 * (invoice number, date, GSTIN, place of supply, taxable value, totals).
 *
 * Statutory & Accessibility Rules:
 * - Low-confidence fields (< 0.92) are highlighted with clear words: "Low confidence (XX%) — please verify".
 * - Distinct accessible border styling: dashed pattern for low confidence, solid for flag alerts.
 * - Displays original AI extracted value when modified: `Original AI read: "${aiInitialValue}"`.
 * - Minimum 48px tap targets on all inputs and action buttons.
 * - Zero hardcoded hex colors; strictly adheres to semantic design tokens.
 */
export function EditableField({
  label,
  name,
  value,
  onChange,
  confidence,
  aiInitialValue,
  flagMessage,
  disabled = false,
  type = 'text',
  placeholder,
  id,
  className = '',
  prefix,
  suffix,
  step,
  inputMode,
  required = false,
  readOnly = false,
  onBlur,
  onFocus,
}: EditableFieldProps) {
  const generatedId = useId();
  const inputId = id || `field-${name || generatedId}`;
  const flagId = `${inputId}-flag`;
  const aiNoteId = `${inputId}-ai-note`;
  const confidenceId = `${inputId}-confidence`;

  // Normalize confidence score to 0..1 fraction and 0..100 percentage
  const rawConf =
    typeof confidence === 'number' && Number.isFinite(confidence)
      ? confidence
      : undefined;
  const normalizedConf =
    rawConf !== undefined ? (rawConf > 1 ? rawConf / 100 : rawConf) : undefined;
  const isLowConfidence =
    normalizedConf !== undefined && normalizedConf < ACCEPT_CONFIDENCE;
  const confidencePct =
    normalizedConf !== undefined ? Math.round(normalizedConf * 100) : null;

  // Determine if the user has changed the field from its original AI read
  const hasUserChanged =
    aiInitialValue !== undefined &&
    aiInitialValue !== null &&
    String(value).trim() !== String(aiInitialValue).trim();

  // Distinct accessible border pattern
  let borderClasses = 'border border-line focus-within:border-accent focus-within:ring-2 focus-within:ring-accent';
  if (flagMessage) {
    // Solid pattern for critical/statutory issue
    borderClasses = 'border-2 border-solid border-ink focus-within:ring-2 focus-within:ring-accent';
  } else if (isLowConfidence) {
    // Dashed pattern for warning/low-confidence verification
    borderClasses = 'border-2 border-dashed border-ink/50 focus-within:ring-2 focus-within:ring-accent';
  }

  // Construct aria-describedby references
  const describedByParts: string[] = [];
  if (flagMessage) describedByParts.push(flagId);
  if (isLowConfidence) describedByParts.push(confidenceId);
  if (hasUserChanged) describedByParts.push(aiNoteId);
  const ariaDescribedBy = describedByParts.length > 0 ? describedByParts.join(' ') : undefined;

  return (
    <div className={`space-y-1.5 ${className}`.trim()}>
      {/* Header: Label + Confidence Badge */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <label
          htmlFor={inputId}
          className="text-sm font-semibold text-ink flex items-center gap-1"
        >
          <span>{label}</span>
          {required && (
            <span className="text-muted" aria-hidden="true">
              *
            </span>
          )}
        </label>

        {/* Low Confidence Badge with clear plain-English status words and dashed pattern */}
        {isLowConfidence && confidencePct !== null && (
          <div
            id={confidenceId}
            role="status"
            aria-label={`Low confidence (${confidencePct}%) — please verify`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border-2 border-dashed border-ink/40 bg-surface text-xs font-semibold text-ink"
          >
            <span
              className="inline-block w-2 h-2 rounded-full bg-muted"
              aria-hidden="true"
            />
            <span>Low confidence ({confidencePct}%) — please verify</span>
          </div>
        )}
      </div>

      {/* Input Control Container with minimum 48px tap target */}
      <div
        className={`relative flex items-center rounded-lg bg-background transition-colors ${borderClasses} ${
          disabled ? 'opacity-60 bg-surface' : ''
        }`}
      >
        {prefix && (
          <span
            className="pl-3.5 pr-1 text-base text-muted font-medium select-none pointer-events-none"
            aria-hidden="true"
          >
            {prefix}
          </span>
        )}

        <input
          id={inputId}
          name={name}
          type={type}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          readOnly={readOnly}
          required={required}
          placeholder={placeholder}
          step={step}
          inputMode={inputMode}
          onBlur={onBlur}
          onFocus={onFocus}
          aria-invalid={Boolean(flagMessage)}
          aria-describedby={ariaDescribedBy}
          className={`w-full min-h-[48px] py-3 text-base text-ink bg-transparent focus:outline-none disabled:cursor-not-allowed placeholder:text-muted/60 ${
            prefix ? 'pl-1' : 'pl-3.5'
          } ${suffix ? 'pr-1' : 'pr-3.5'}`}
        />

        {suffix && (
          <span
            className="pr-3.5 pl-1 text-sm text-muted font-medium select-none pointer-events-none"
            aria-hidden="true"
          >
            {suffix}
          </span>
        )}
      </div>

      {/* Validation / Statutory Flag Alert */}
      {flagMessage && (
        <div
          id={flagId}
          role="alert"
          aria-live="polite"
          className="flex items-start gap-2 p-2.5 rounded-lg border-2 border-solid border-ink bg-surface text-xs font-semibold text-ink"
        >
          <span
            className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-ink text-background text-[10px] font-bold flex-shrink-0 mt-0.5"
            aria-hidden="true"
          >
            !
          </span>
          <span className="leading-snug">{flagMessage}</span>
        </div>
      )}

      {/* Changed Value Note: Original AI read note + 48px tap target Revert button */}
      {hasUserChanged && (
        <div
          id={aiNoteId}
          className="flex items-center justify-between text-xs text-muted pt-0.5 gap-2 flex-wrap"
        >
          <span className="leading-normal">
            Original AI read:{' '}
            <span className="font-mono font-medium text-ink">
              &ldquo;{aiInitialValue}&rdquo;
            </span>
          </span>
          <button
            type="button"
            onClick={() => onChange(String(aiInitialValue))}
            disabled={disabled}
            className="inline-flex items-center justify-center min-h-[48px] px-2 text-xs font-semibold text-accent hover:text-accent-hover underline underline-offset-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
            aria-label={`Revert ${label} to original AI value: ${aiInitialValue}`}
          >
            Revert to AI
          </button>
        </div>
      )}
    </div>
  );
}

export default EditableField;
