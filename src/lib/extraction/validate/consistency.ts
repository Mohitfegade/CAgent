/**
 * Consistency and statutory temporal validators for invoice metadata.
 * Pure, deterministic functions without external side-effects.
 */

import { ValidationFlag, ExtractedInvoiceRaw } from '../types';
import { normalizeInvoiceDate } from '../normalize/dates';

function extractValue<T = unknown>(val: unknown): T {
  if (val !== null && typeof val === 'object' && 'value' in val) {
    return (val as { value: T }).value;
  }
  return val as T;
}

export interface ConsistencyOptions {
  /** Reference current date for future and stale date checks. Defaults to current wall-clock date. */
  currentDate?: Date | string;
}

/**
 * Calculates April 1 of the previous Indian Financial Year (FY) based on a reference date.
 * Financial Year in India runs from April 1 to March 31.
 */
export function getPreviousFyStartIso(referenceDate: Date): string {
  const year = referenceDate.getUTCFullYear();
  const month = referenceDate.getUTCMonth() + 1; // 1-12

  // If April (4) to Dec (12), current FY started on April 1 of `year`, previous FY on April 1 of `year - 1`
  // If Jan (1) to March (3), current FY started on April 1 of `year - 1`, previous FY on April 1 of `year - 2`
  const prevFyYear = month >= 4 ? year - 1 : year - 2;
  return `${prevFyYear}-04-01`;
}

/**
 * Validates invoice consistency against business and GST statutory requirements:
 * - Date in future -> date_in_future
 * - Date older than April 1 of previous FY -> date_very_old
 * - Bill of supply or not tax invoice -> not_a_tax_invoice
 * - Missing invoice number -> invoice_no_missing
 * - Missing / unreadable invoice date -> date_missing / date_unreadable
 */
export function validateConsistency(
  invoice: ExtractedInvoiceRaw | Record<string, unknown>,
  options?: ConsistencyOptions
): ValidationFlag[] {
  const flags: ValidationFlag[] = [];
  if (!invoice) return flags;

  const inv = invoice as unknown as Record<string, unknown>;
  const now = options?.currentDate
    ? new Date(options.currentDate)
    : new Date();
  const currentIso = now.toISOString().slice(0, 10);
  const prevFyStartIso = getPreviousFyStartIso(now);

  // ==========================================================================
  // 1. Invoice Number Presence Check
  // ==========================================================================
  const rawInvoiceNo = extractValue(inv.invoice_no);
  if (!rawInvoiceNo || String(rawInvoiceNo).trim().length === 0) {
    flags.push({
      code: 'invoice_no_missing',
      severity: 'critical',
      field: 'invoice_no',
      message: 'Invoice number is missing',
    });
  }

  // ==========================================================================
  // 2. Invoice Date Checks (Missing, Unreadable, Future, Very Old)
  // ==========================================================================
  const rawDateVal = extractValue(inv.invoice_date ?? inv.date);

  if (rawDateVal === null || rawDateVal === undefined || String(rawDateVal).trim().length === 0) {
    flags.push({
      code: 'date_missing',
      severity: 'critical',
      field: 'invoice_date',
      message: 'Invoice date is missing',
    });
  } else {
    const rawDateStr = String(rawDateVal).trim();
    const dateResult = normalizeInvoiceDate(rawDateStr);

    if (dateResult.unreadable || !dateResult.normalized) {
      flags.push({
        code: 'date_unreadable',
        severity: 'critical',
        field: 'invoice_date',
        message: `Invoice date '${rawDateStr}' is unreadable or in an unrecognized format`,
        actual: rawDateStr,
      });
    } else {
      const invDateIso = dateResult.normalized;

      // Future date check
      if (invDateIso > currentIso) {
        flags.push({
          code: 'date_in_future',
          severity: 'critical',
          field: 'invoice_date',
          message: `Invoice date (${invDateIso}) is in the future (reference date: ${currentIso})`,
          expected: `<= ${currentIso}`,
          actual: invDateIso,
        });
      }

      // Older than April 1 of previous FY check
      if (invDateIso < prevFyStartIso) {
        flags.push({
          code: 'date_very_old',
          severity: 'warning',
          field: 'invoice_date',
          message: `Invoice date (${invDateIso}) is older than April 1 of previous financial year (${prevFyStartIso})`,
          expected: `>= ${prevFyStartIso}`,
          actual: invDateIso,
        });
      }
    }
  }

  // ==========================================================================
  // 3. Tax Invoice vs Bill of Supply Check
  // ==========================================================================
  const isTaxInvoice = extractValue(inv.is_tax_invoice);
  const isBillOfSupply = extractValue(inv.is_bill_of_supply);
  const docType = extractValue(inv.document_type);

  if (
    isTaxInvoice === false ||
    isBillOfSupply === true ||
    (typeof docType === 'string' && docType.toLowerCase().includes('bill_of_supply'))
  ) {
    flags.push({
      code: 'not_a_tax_invoice',
      severity: 'critical',
      field: 'is_tax_invoice',
      message: 'Document is a Bill of Supply or not a valid Tax Invoice; Input Tax Credit cannot be claimed',
      actual: 'bill_of_supply',
    });
  }

  return flags;
}
