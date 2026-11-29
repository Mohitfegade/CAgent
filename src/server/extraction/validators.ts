import {
  ValidationFlag,
  ExtractedInvoiceRaw,
  ExtractedLineItemRaw,
} from '@/lib/extraction/types';
import {
  validateInvoice,
  validateArithmetic,
  validateGstFields,
  validateConsistency,
  deduplicateFlags,
  detectIllegibleFlags,
  type ValidateAllOptions,
  type ArithmeticThresholds,
  type ConsistencyOptions,
  type ClientContext,
} from '@/lib/extraction/validate';
import { validateGstin, calculateGstinChecksum, type GstinValidationResult } from '@/lib/gst/gstin';

export {
  validateInvoice,
  validateArithmetic,
  validateGstFields,
  validateConsistency,
  deduplicateFlags,
  detectIllegibleFlags,
  validateGstin,
  calculateGstinChecksum,
};

export type {
  ValidateAllOptions,
  ArithmeticThresholds,
  ConsistencyOptions,
  ClientContext,
  GstinValidationResult,
};

/**
 * Validates a GSTIN checksum and format according to statutory rules.
 */
export function validateGstinChecksum(gstin: string): GstinValidationResult {
  return validateGstin(gstin);
}

/**
 * Validates line-level arithmetic math and document-level totals against statutory thresholds.
 */
export function validateLineMath(
  invoice: ExtractedInvoiceRaw | Record<string, unknown>,
  lines?: ExtractedLineItemRaw[] | Record<string, unknown>[],
  thresholds?: ArithmeticThresholds
): ValidationFlag[] {
  return validateArithmetic(invoice, lines, thresholds);
}

/**
 * Validates tax rate consistency and statutory state tax types (IGST vs CGST+SGST).
 */
export function validateTaxRateConsistency(
  invoice: ExtractedInvoiceRaw | Record<string, unknown>,
  lines?: ExtractedLineItemRaw[] | Record<string, unknown>[],
  clientContext?: ClientContext
): ValidationFlag[] {
  return validateGstFields(invoice, lines, clientContext);
}

/**
 * Validates date sanity (missing, unreadable, future, or older than previous FY cutoff).
 */
export function validateDateSanity(
  invoice: ExtractedInvoiceRaw | Record<string, unknown>,
  options?: ConsistencyOptions
): ValidationFlag[] {
  return validateConsistency(invoice, options);
}

/**
 * Runs ALL statutory validators on an extracted invoice:
 * 1. GSTIN checksum & entity consistency
 * 2. Arithmetic & line math consistency
 * 3. State tax type and rate consistency
 * 4. Temporal date sanity
 */
export function runAllStatutoryValidators(
  invoice: ExtractedInvoiceRaw | Record<string, unknown>,
  lines?: ExtractedLineItemRaw[] | Record<string, unknown>[],
  options?: ValidateAllOptions
): ValidationFlag[] {
  return validateInvoice(invoice, lines, options);
}
