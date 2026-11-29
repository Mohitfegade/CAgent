/**
 * Validation barrel exports and composite validator for invoice extraction.
 */

import { ValidationFlag, ExtractedInvoiceRaw, ExtractedLineItemRaw } from '../types';
import { validateArithmetic, ArithmeticThresholds } from './arithmetic';
import { validateGstFields, ClientContext } from './gst-fields';
import { validateConsistency, ConsistencyOptions } from './consistency';
import { deduplicateFlags, detectIllegibleFlags } from './flags';

export * from './flags';
export * from './arithmetic';
export * from './gst-fields';
export * from './consistency';

export interface ValidateAllOptions extends ConsistencyOptions, ArithmeticThresholds {
  clientContext?: ClientContext;
}

/**
 * Executes all statutory, arithmetic, and consistency validators on an extracted invoice,
 * returning a deduplicated array of validation flags.
 */
export function validateInvoice(
  invoice: ExtractedInvoiceRaw | Record<string, unknown>,
  lines?: ExtractedLineItemRaw[] | Record<string, unknown>[],
  options?: ValidateAllOptions
): ValidationFlag[] {
  const flags: ValidationFlag[] = [];

  // 0. Detect completely illegible or critically low-confidence scans
  flags.push(...detectIllegibleFlags(invoice, lines));

  // 1. Run statutory GST fields validation
  flags.push(...validateGstFields(invoice, lines, options?.clientContext));

  // 2. Run arithmetic and tolerance validation
  flags.push(...validateArithmetic(invoice, lines, options));

  // 3. Run temporal and document consistency validation
  flags.push(...validateConsistency(invoice, options));

  // 4. Return deduplicated flags
  return deduplicateFlags(flags);
}
