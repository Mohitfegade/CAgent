/**
 * GST field, statutory rule, and tax-type consistency validators.
 * Pure, deterministic functions without external side-effects.
 */

import { ValidationFlag, ExtractedInvoiceRaw, ExtractedLineItemRaw } from '../types';
import { PLAUSIBLE_GST_RATES } from '../thresholds';
import { validateGstin } from '@/lib/gst/gstin';
import { getStateName } from '@/lib/gst/state-codes';

function extractString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'object' && val !== null && 'value' in val) {
    return extractString((val as { value: unknown }).value);
  }
  return String(val).trim();
}

function extractNumber(val: unknown): number {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'object' && val !== null && 'value' in val) {
    return extractNumber((val as { value: unknown }).value);
  }
  const parsed = Number(val);
  return Number.isFinite(parsed) ? parsed : 0;
}

const PAN_CONSTITUTION_COMPAT: Record<string, string[]> = {
  P: ['proprietorship', 'sole_proprietorship', 'individual', 'proprietor', 'sole_proprietor'],
  C: ['company', 'private_limited', 'public_limited', 'pvt_ltd', 'ltd', 'corporate', 'corporation'],
  F: ['partnership', 'firm', 'llp', 'limited_liability_partnership', 'partnership_firm'],
  H: ['huf', 'hindu_undivided_family'],
  T: ['trust'],
  A: ['aop', 'association_of_persons', 'society'],
  B: ['boi', 'body_of_individuals'],
  G: ['government', 'govt'],
  L: ['local_authority'],
  J: ['artificial_juridical_person', 'ajp'],
};

export interface ClientContext {
  gstin?: string;
  constitution?: string;
}

/**
 * Validates GST-specific statutory fields, state tax types, entity types, rates, and HSN codes:
 * - Supplier GSTIN: missing (supplier_gstin_missing), invalid checksum/format (supplier_gstin_invalid).
 * - Buyer GSTIN: missing (buyer_gstin_missing), mismatch with clientContext.gstin (buyer_gstin_mismatch).
 * - PAN 4th char = 'P' -> sole_proprietor_data (severity: info).
 * - Entity type mismatch: PAN 4th letter vs constitution.
 * - State tax type consistency:
 *     Intra-state (supplier state == place of supply): CGST > 0 and SGST > 0 (or both 0), IGST MUST BE 0.
 *     Inter-state (supplier state != place of supply): IGST > 0 (or 0), CGST and SGST MUST BE 0.
 *     Violation -> state_tax_type_mismatch.
 * - Line tax rate not in PLAUSIBLE_GST_RATES -> unusual_tax_rate.
 * - Missing HSN code on lines -> hsn_missing.
 */
export function validateGstFields(
  invoice: ExtractedInvoiceRaw | Record<string, unknown>,
  lines?: ExtractedLineItemRaw[] | Record<string, unknown>[],
  clientContext?: ClientContext
): ValidationFlag[] {
  const flags: ValidationFlag[] = [];
  if (!invoice) return flags;

  const inv = invoice as unknown as Record<string, unknown>;
  const rawLines = Array.isArray(lines) && lines.length > 0
    ? (lines as unknown as Record<string, unknown>[])
    : Array.isArray(inv.line_items)
      ? (inv.line_items as unknown as Record<string, unknown>[])
      : Array.isArray(inv.lines)
        ? (inv.lines as unknown as Record<string, unknown>[])
        : [];

  // ==========================================================================
  // 1. Supplier GSTIN Validation
  // ==========================================================================
  const rawSupplier = inv.supplier as Record<string, unknown> | undefined;
  const supplierGstin = extractString(inv.supplier_gstin ?? rawSupplier?.gstin).toUpperCase();

  if (!supplierGstin) {
    flags.push({
      code: 'supplier_gstin_missing',
      severity: 'critical',
      field: 'supplier_gstin',
      message: 'Supplier GSTIN is missing from invoice',
    });
  } else {
    const res = validateGstin(supplierGstin);
    if (!res.valid) {
      flags.push({
        code: 'supplier_gstin_invalid',
        severity: 'critical',
        field: 'supplier_gstin',
        message: res.error ?? 'Supplier GSTIN format or checksum is invalid',
        actual: supplierGstin,
      });
    }

    // Check if supplier is sole proprietor (PAN 4th character is 'P')
    if (supplierGstin.length >= 6 && supplierGstin[5] === 'P') {
      flags.push({
        code: 'sole_proprietor_data',
        severity: 'info',
        field: 'supplier_gstin',
        message: 'Supplier GSTIN indicates Sole Proprietorship / Individual entity (PAN 4th character is P)',
        actual: 'P',
      });
    }
  }

  // ==========================================================================
  // 2. Buyer GSTIN & Client Match Validation
  // ==========================================================================
  const rawBuyer = inv.buyer as Record<string, unknown> | undefined;
  const buyerGstin = extractString(inv.buyer_gstin ?? rawBuyer?.gstin).toUpperCase();

  if (!buyerGstin) {
    flags.push({
      code: 'buyer_gstin_missing',
      severity: 'warning',
      field: 'buyer_gstin',
      message: 'Buyer GSTIN is missing from invoice',
    });
  } else {
    // Check if buyer GSTIN matches client context GSTIN
    if (clientContext?.gstin) {
      const clientGstinNorm = clientContext.gstin.trim().toUpperCase();
      if (buyerGstin !== clientGstinNorm) {
        flags.push({
          code: 'buyer_gstin_mismatch',
          severity: 'critical',
          field: 'buyer_gstin',
          message: `Buyer GSTIN (${buyerGstin}) does not match client GSTIN (${clientGstinNorm})`,
          expected: clientGstinNorm,
          actual: buyerGstin,
        });
      }
    }

    // Check if buyer is sole proprietor
    if (buyerGstin.length >= 6 && buyerGstin[5] === 'P') {
      flags.push({
        code: 'sole_proprietor_data',
        severity: 'info',
        field: 'buyer_gstin',
        message: 'Buyer GSTIN indicates Sole Proprietorship / Individual entity (PAN 4th character is P)',
        actual: 'P',
      });
    }
  }

  // ==========================================================================
  // 3. Entity Type vs Constitution Validation
  // ==========================================================================
  if (clientContext?.constitution) {
    const targetGstin = buyerGstin || (clientContext.gstin ? clientContext.gstin.trim().toUpperCase() : '');
    if (targetGstin.length >= 6) {
      const panFourth = targetGstin[5];
      const normConst = clientContext.constitution.toLowerCase().replace(/[\s-]/g, '_');
      const validConstitutions = PAN_CONSTITUTION_COMPAT[panFourth];

      if (validConstitutions && !validConstitutions.includes(normConst)) {
        flags.push({
          code: 'entity_type_mismatch',
          severity: 'warning',
          field: 'buyer_gstin',
          message: `Client constitution '${clientContext.constitution}' does not match PAN holder type '${panFourth}' in GSTIN`,
          expected: clientContext.constitution,
          actual: panFourth,
        });
      }
    }
  }

  // ==========================================================================
  // 4. State Tax Type Consistency (Intra-state vs Inter-state)
  // ==========================================================================
  const supplierState = supplierGstin.length >= 2 ? supplierGstin.slice(0, 2) : '';

  let posState = extractString(invoice.place_of_supply);
  if (posState.length > 2) {
    // Could be state name: find state code
    const matchingCode = Object.entries(getStateName).find(([name]) => name.toLowerCase() === posState.toLowerCase());
    if (matchingCode) {
      posState = matchingCode[0];
    }
  } else if (posState.length === 1) {
    posState = posState.padStart(2, '0');
  }

  // Default POS to buyer's state if missing
  if (!posState && buyerGstin.length >= 2) {
    posState = buyerGstin.slice(0, 2);
  } else if (!posState && clientContext?.gstin && clientContext.gstin.length >= 2) {
    posState = clientContext.gstin.trim().slice(0, 2);
  }

  if (supplierState && posState && /^\d{2}$/.test(supplierState) && /^\d{2}$/.test(posState)) {
    let docCgst = extractNumber(invoice.cgst);
    let docSgst = extractNumber(invoice.sgst);
    let docIgst = extractNumber(invoice.igst);

    for (const line of rawLines) {
      docCgst += extractNumber(line.cgst_amount ?? line.cgst);
      docSgst += extractNumber(line.sgst_amount ?? line.sgst);
      docIgst += extractNumber(line.igst_amount ?? line.igst);
    }

    const isIntraState = supplierState === posState;

    if (isIntraState) {
      // Intra-state: IGST must be 0
      if (docIgst > 0) {
        flags.push({
          code: 'state_tax_type_mismatch',
          severity: 'critical',
          field: 'igst',
          message: `Intra-state supply (Supplier state ${supplierState} matches POS ${posState}): IGST cannot be charged; expected CGST and SGST`,
          expected: 'CGST + SGST (IGST = 0)',
          actual: `IGST = ₹${docIgst.toFixed(2)}`,
        });
      }

      // In intra-state, CGST and SGST should both be present or both zero
      if (docCgst > 0 && docSgst === 0) {
        flags.push({
          code: 'state_tax_type_mismatch',
          severity: 'critical',
          field: 'sgst',
          message: `Intra-state supply has CGST (₹${docCgst.toFixed(2)}) but SGST is zero; CGST and SGST must both be charged`,
          expected: docCgst,
          actual: docSgst,
        });
      } else if (docSgst > 0 && docCgst === 0) {
        flags.push({
          code: 'state_tax_type_mismatch',
          severity: 'critical',
          field: 'cgst',
          message: `Intra-state supply has SGST (₹${docSgst.toFixed(2)}) but CGST is zero; CGST and SGST must both be charged`,
          expected: docSgst,
          actual: docCgst,
        });
      }
    } else {
      // Inter-state: CGST and SGST must be 0
      if (docCgst > 0 || docSgst > 0) {
        flags.push({
          code: 'state_tax_type_mismatch',
          severity: 'critical',
          field: 'cgst',
          message: `Inter-state supply (Supplier state ${supplierState} != POS ${posState}): CGST/SGST cannot be charged; expected IGST`,
          expected: 'IGST (CGST = 0, SGST = 0)',
          actual: `CGST = ₹${docCgst.toFixed(2)}, SGST = ₹${docSgst.toFixed(2)}`,
        });
      }
    }
  }

  // ==========================================================================
  // 5. Line Tax Rate & HSN Code Validation
  // ==========================================================================
  rawLines.forEach((line: Record<string, unknown>, idx: number) => {
    // Check tax rate
    const rawRate = line.tax_rate ?? line.gst_rate ?? line.rate;
    if (rawRate !== undefined && rawRate !== null) {
      const rate = extractNumber(rawRate);
      if (!PLAUSIBLE_GST_RATES.includes(rate as (typeof PLAUSIBLE_GST_RATES)[number])) {
        flags.push({
          code: 'unusual_tax_rate',
          severity: 'warning',
          field: `line_items[${idx}].tax_rate`,
          message: `Line ${idx + 1} has non-standard GST rate: ${rate}%. Expected one of: ${PLAUSIBLE_GST_RATES.join(', ')}%`,
          actual: rate,
        });
      }
    }

    // Check HSN code
    const hsnRaw = line.hsn_code ?? line.hsn;
    const hsn = extractString(hsnRaw);
    if (!hsn) {
      flags.push({
        code: 'hsn_missing',
        severity: 'warning',
        field: `line_items[${idx}].hsn_code`,
        message: `Line ${idx + 1} is missing HSN / SAC code`,
      });
    }
  });

  return flags;
}
