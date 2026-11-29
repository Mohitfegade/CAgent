/**
 * Utilities for manipulating, filtering, and deduplicating validation flags.
 * Pure, deterministic functions.
 */

import {
  ValidationFlag,
  FlagSeverity,
  ExtractedInvoiceRaw,
  ExtractedLineItemRaw,
} from '../types';

export const ILLEGIBLE_CONFIDENCE_THRESHOLD = 0.45;

const SEVERITY_WEIGHT: Record<FlagSeverity, number> = {
  critical: 3,
  warning: 2,
  info: 1,
};

function unwrapValue(field: unknown): unknown {
  if (field !== null && typeof field === 'object' && 'value' in field) {
    return (field as { value: unknown }).value;
  }
  return field;
}

function isEmptyText(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  return String(val).trim().length === 0;
}

function isZeroOrMissingAmount(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === 'number') {
    return !Number.isFinite(val) || val === 0;
  }
  const str = String(val).trim();
  if (str.length === 0) return true;
  const parsed = Number(str.replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed === 0 : false;
}

function collectFieldConfidences(
  record: Record<string, unknown>,
  confidences: number[]
): void {
  for (const val of Object.values(record)) {
    if (
      val !== null &&
      typeof val === 'object' &&
      'confidence' in val &&
      typeof (val as { confidence?: unknown }).confidence === 'number' &&
      Number.isFinite((val as { confidence: number }).confidence)
    ) {
      confidences.push((val as { confidence: number }).confidence);
    }
  }
}

/**
 * Detects whether an extracted bill scan is illegible / unreadable.
 * Emits a critical `'illegible'` flag on `'document'` when either:
 * a) All key fields (`invoice_no`, `invoice_date`, `supplier_gstin`, and both
 *    `taxable_value`/`total`) are empty, missing, null, or 0; OR
 * b) The average confidence across extracted present fields is < 0.45.
 */
export function detectIllegibleFlags(
  raw: ExtractedInvoiceRaw | Record<string, unknown> | null | undefined,
  lines?: ExtractedLineItemRaw[] | Record<string, unknown>[]
): ValidationFlag[] {
  if (!raw || typeof raw !== 'object') {
    return [];
  }

  const inv = raw as unknown as Record<string, unknown>;
  const rawSupplier =
    inv.supplier && typeof inv.supplier === 'object'
      ? (inv.supplier as Record<string, unknown>)
      : undefined;

  const missingInvoiceNo = isEmptyText(unwrapValue(inv.invoice_no));
  const missingInvoiceDate = isEmptyText(unwrapValue(inv.invoice_date ?? inv.date));
  const missingSupplierGstin = isEmptyText(
    unwrapValue(inv.supplier_gstin ?? rawSupplier?.gstin)
  );
  const missingTaxable = isZeroOrMissingAmount(unwrapValue(inv.taxable_value));
  const missingTotal = isZeroOrMissingAmount(unwrapValue(inv.total));

  const allKeyFieldsMissing =
    missingInvoiceNo &&
    missingInvoiceDate &&
    missingSupplierGstin &&
    missingTaxable &&
    missingTotal;

  const confidences: number[] = [];
  collectFieldConfidences(inv, confidences);

  const rawLines =
    Array.isArray(lines) && lines.length > 0
      ? lines
      : Array.isArray(inv.line_items)
        ? inv.line_items
        : Array.isArray(inv.lines)
          ? inv.lines
          : [];

  for (const line of rawLines) {
    if (line && typeof line === 'object') {
      collectFieldConfidences(line as Record<string, unknown>, confidences);
    }
  }

  const avgConfidence =
    confidences.length > 0
      ? confidences.reduce((sum, c) => sum + c, 0) / confidences.length
      : null;

  const criticallyLowConfidence =
    avgConfidence !== null && avgConfidence < ILLEGIBLE_CONFIDENCE_THRESHOLD;

  if (allKeyFieldsMissing || criticallyLowConfidence) {
    return [
      {
        code: 'illegible',
        severity: 'critical',
        field: 'document',
        message:
          'Bill scan could not be read clearly; please upload a sharper photo or enter details manually',
      },
    ];
  }

  return [];
}

/**
 * Deduplicates validation flags by combining flags with identical (code, field).
 * When duplicate keys occur, retains the flag with the highest severity.
 */
export function deduplicateFlags(flags: ValidationFlag[]): ValidationFlag[] {
  if (!flags || flags.length === 0) {
    return [];
  }

  const map = new Map<string, ValidationFlag>();

  for (const flag of flags) {
    const key = `${flag.code}:${flag.field ?? ''}`;
    const existing = map.get(key);

    if (!existing) {
      map.set(key, flag);
    } else {
      const existingWeight = SEVERITY_WEIGHT[existing.severity] ?? 0;
      const currentWeight = SEVERITY_WEIGHT[flag.severity] ?? 0;
      if (currentWeight > existingWeight) {
        map.set(key, flag);
      }
    }
  }

  return Array.from(map.values());
}

/**
 * Determines whether any validation flag in the list has 'critical' severity.
 */
export function hasCriticalFlags(flags: ValidationFlag[]): boolean {
  if (!flags || flags.length === 0) {
    return false;
  }
  return flags.some((flag) => flag.severity === 'critical');
}
