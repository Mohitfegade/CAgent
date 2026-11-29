import type {
  ExtractedInvoiceRaw,
  ExtractedLineItemRaw,
  ValidationFlag,
} from './types';

/**
 * Penalty deductions per flag severity.
 */
export const CRITICAL_FLAG_PENALTY = 0.25;
export const WARNING_FLAG_PENALTY = 0.05;

/**
 * Calculates the average confidence score across line items.
 */
function calculateLineItemsConfidence(lineItems?: ExtractedLineItemRaw[]): number {
  if (!lineItems || lineItems.length === 0) {
    return 0;
  }

  let totalLineConfidence = 0;

  for (const item of lineItems) {
    const fieldConfidences: number[] = [];

    // Collect confidences from primary line item fields
    if (item.item_description?.confidence !== undefined) {
      fieldConfidences.push(item.item_description.confidence);
    }
    if (item.taxable_value?.confidence !== undefined) {
      fieldConfidences.push(item.taxable_value.confidence);
    }
    if (item.gst_rate?.confidence !== undefined) {
      fieldConfidences.push(item.gst_rate.confidence);
    }
    if (item.total_amount?.confidence !== undefined) {
      fieldConfidences.push(item.total_amount.confidence);
    }

    // Optional fields if provided with confidence
    if (item.hsn_code?.confidence !== undefined) {
      fieldConfidences.push(item.hsn_code.confidence);
    }
    if (item.quantity?.confidence !== undefined) {
      fieldConfidences.push(item.quantity.confidence);
    }
    if (item.unit_price?.confidence !== undefined) {
      fieldConfidences.push(item.unit_price.confidence);
    }
    if (item.cgst_amount?.confidence !== undefined) {
      fieldConfidences.push(item.cgst_amount.confidence);
    }
    if (item.sgst_amount?.confidence !== undefined) {
      fieldConfidences.push(item.sgst_amount.confidence);
    }
    if (item.igst_amount?.confidence !== undefined) {
      fieldConfidences.push(item.igst_amount.confidence);
    }
    if (item.cess_amount?.confidence !== undefined) {
      fieldConfidences.push(item.cess_amount.confidence);
    }

    if (fieldConfidences.length > 0) {
      const itemAvg =
        fieldConfidences.reduce((sum, c) => sum + c, 0) / fieldConfidences.length;
      totalLineConfidence += itemAvg;
    }
  }

  return totalLineConfidence / lineItems.length;
}

/**
 * Calculates the overall composite extraction confidence score.
 *
 * Algorithm:
 * 1. Computes the arithmetic mean of 6 primary extraction components:
 *    - Supplier GSTIN
 *    - Invoice Number
 *    - Invoice Date
 *    - Taxable Value
 *    - Total Amount
 *    - Line Items composite
 * 2. Applies statutory and validation penalties:
 *    - Critical flags: -0.25 per critical flag
 *    - Warning flags: -0.05 per warning flag
 * 3. Clamps result between 0.000 and 1.000 (rounded to 3 decimal places).
 */
export function calculateOverallConfidence(
  raw: ExtractedInvoiceRaw,
  flags: ValidationFlag[] = []
): number {
  const gstinConf = raw?.supplier_gstin?.confidence ?? 0;
  const invoiceNoConf = raw?.invoice_no?.confidence ?? 0;
  const dateConf = raw?.invoice_date?.confidence ?? 0;
  const taxableValConf = raw?.taxable_value?.confidence ?? 0;
  const totalConf = raw?.total?.confidence ?? 0;
  const lineItemsConf = calculateLineItemsConfidence(raw?.line_items);

  const primaryFieldConfidences = [
    gstinConf,
    invoiceNoConf,
    dateConf,
    taxableValConf,
    totalConf,
    lineItemsConf,
  ];

  const baseConfidence =
    primaryFieldConfidences.reduce((acc, val) => acc + val, 0) /
    primaryFieldConfidences.length;

  let totalPenalties = 0;
  if (Array.isArray(flags)) {
    for (const flag of flags) {
      if (flag.severity === 'critical') {
        totalPenalties += CRITICAL_FLAG_PENALTY;
      } else if (flag.severity === 'warning') {
        totalPenalties += WARNING_FLAG_PENALTY;
      }
    }
  }

  const netScore = baseConfidence - totalPenalties;
  const clamped = Math.max(0, Math.min(1, netScore));

  return Math.round(clamped * 1000) / 1000;
}
