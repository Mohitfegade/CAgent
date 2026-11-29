/**
 * Pure arithmetic validators for invoice extraction.
 * Verifies line math, totals, and grand total balancing with statutory tolerances.
 */

import { ValidationFlag, ExtractedInvoiceRaw, ExtractedLineItemRaw } from '../types';
import { MONEY_TOLERANCE_LINE, MONEY_TOLERANCE_TOTALS } from '../thresholds';
import { round2, parseIndianNumber } from '../normalize/numbers';

/**
 * Extracts a numeric value safely from numbers, FieldWithEvidence, or string representations.
 */
function extractNumber(val: unknown): number {
  if (val === null || val === undefined) {
    return 0;
  }
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : 0;
  }
  if (typeof val === 'object' && val !== null && 'value' in val) {
    return extractNumber((val as { value: unknown }).value);
  }
  if (typeof val === 'string') {
    return parseIndianNumber(val);
  }
  return 0;
}

export interface ArithmeticThresholds {
  MONEY_TOLERANCE_LINE?: number;
  MONEY_TOLERANCE_TOTALS?: number;
}

/**
 * Validates the arithmetic consistency of an invoice and its line items:
 * 1. Line math: abs(taxable * rate / 100 - tax) <= MONEY_TOLERANCE_LINE (1.00)
 * 2. Line totals: abs(sum(line.taxable) - invoice.taxable) <= MONEY_TOLERANCE_TOTALS (2.00)
 * 3. Grand total: abs(taxable + taxes + round_off - total) <= MONEY_TOLERANCE_TOTALS (2.00)
 *
 * Supports discount-before-tax, tax-inclusive items, and credit notes (negative amounts).
 */
export function validateArithmetic(
  invoice: ExtractedInvoiceRaw | Record<string, unknown>,
  lines?: ExtractedLineItemRaw[] | Record<string, unknown>[],
  thresholds?: ArithmeticThresholds
): ValidationFlag[] {
  const flags: ValidationFlag[] = [];
  if (!invoice) return flags;

  const inv = invoice as unknown as Record<string, unknown>;
  const tolLine = thresholds?.MONEY_TOLERANCE_LINE ?? MONEY_TOLERANCE_LINE;
  const tolTotals = thresholds?.MONEY_TOLERANCE_TOTALS ?? MONEY_TOLERANCE_TOTALS;

  const rawLines = Array.isArray(lines) && lines.length > 0
    ? (lines as unknown as Record<string, unknown>[])
    : Array.isArray(inv.line_items)
      ? (inv.line_items as unknown as Record<string, unknown>[])
      : Array.isArray(inv.lines)
        ? (inv.lines as unknown as Record<string, unknown>[])
        : [];

  // ==========================================================================
  // 1. Line-level Math Validation
  // ==========================================================================
  let sumLineTaxable = 0;
  let sumLineTaxes = 0;

  rawLines.forEach((line: Record<string, unknown>, idx: number) => {
    let taxable = extractNumber(line.taxable_value ?? line.taxable);
    const rate = extractNumber(line.tax_rate ?? line.gst_rate ?? line.rate);
    const cgst = extractNumber(line.cgst_amount ?? line.cgst);
    const sgst = extractNumber(line.sgst_amount ?? line.sgst);
    const igst = extractNumber(line.igst_amount ?? line.igst);
    const cess = extractNumber(line.cess_amount ?? line.cess);
    const totalAmount = extractNumber(line.total_amount ?? line.total);

    // Handle discount-before-tax if taxable not given
    const qty = extractNumber(line.quantity);
    const unitPrice = extractNumber(line.unit_price);
    const discount = extractNumber(line.discount);
    if (taxable === 0 && qty > 0 && unitPrice > 0) {
      taxable = qty * unitPrice - discount;
    }

    // Handle tax-inclusive lines if taxable is 0 but totalAmount and rate are provided
    if (taxable === 0 && totalAmount !== 0 && rate > 0) {
      taxable = totalAmount / (1 + rate / 100);
    }

    sumLineTaxable += taxable;

    let lineTax = cgst + sgst + igst + cess;
    if (lineTax === 0 && totalAmount !== 0 && Math.abs(totalAmount - taxable) > 0.01) {
      lineTax = totalAmount - taxable;
    }
    sumLineTaxes += lineTax;

    // Check line tax math if rate is present
    if (rate >= 0 && (taxable !== 0 || lineTax !== 0)) {
      const expectedTax = (taxable * rate) / 100;
      const diff = Math.abs(expectedTax - lineTax);

      if (diff > tolLine) {
        flags.push({
          code: 'line_math_mismatch',
          severity: 'warning',
          field: `line_items[${idx}]`,
          message: `Line ${idx + 1} tax calculation mismatch: expected ₹${expectedTax.toFixed(2)}, got ₹${lineTax.toFixed(2)}`,
          expected: round2(expectedTax),
          actual: round2(lineTax),
        });
      }
    }
  });

  // ==========================================================================
  // 2. Document-level Taxable Totals Validation
  // ==========================================================================
  const invTaxable = extractNumber(inv.taxable_value ?? inv.taxable);

  if (rawLines.length > 0 && (invTaxable !== 0 || sumLineTaxable !== 0)) {
    const diffTaxable = Math.abs(sumLineTaxable - invTaxable);
    if (diffTaxable > tolTotals) {
      flags.push({
        code: 'totals_mismatch',
        severity: 'warning',
        field: 'taxable_value',
        message: `Sum of line taxable amounts (₹${sumLineTaxable.toFixed(2)}) does not match invoice taxable amount (₹${invTaxable.toFixed(2)})`,
        expected: round2(sumLineTaxable),
        actual: round2(invTaxable),
      });
    }
  }

  // ==========================================================================
  // 3. Document-level Grand Total Validation
  // ==========================================================================
  const invCgst = extractNumber(inv.cgst);
  const invSgst = extractNumber(inv.sgst);
  const invIgst = extractNumber(inv.igst);
  const invCess = extractNumber(inv.cess);
  const invRoundOff = extractNumber(inv.round_off);
  const invTotal = extractNumber(inv.total);

  let headerTaxes = invCgst + invSgst + invIgst + invCess;
  // If invoice header taxes are omitted/zero but lines had taxes, fall back to line taxes
  if (headerTaxes === 0 && sumLineTaxes !== 0) {
    headerTaxes = sumLineTaxes;
  }

  const baseTaxable = invTaxable !== 0 ? invTaxable : sumLineTaxable;
  const expectedGrandTotal = baseTaxable + headerTaxes + invRoundOff;

  if (invTotal !== 0 || expectedGrandTotal !== 0) {
    const diffGrand = Math.abs(expectedGrandTotal - invTotal);
    if (diffGrand > tolTotals) {
      flags.push({
        code: 'grand_total_mismatch',
        severity: 'critical',
        field: 'total',
        message: `Grand total mismatch: taxable (₹${baseTaxable.toFixed(2)}) + taxes (₹${headerTaxes.toFixed(2)}) + round_off (₹${invRoundOff.toFixed(2)}) = ₹${expectedGrandTotal.toFixed(2)}, got ₹${invTotal.toFixed(2)}`,
        expected: round2(expectedGrandTotal),
        actual: round2(invTotal),
      });
    }
  }

  return flags;
}
