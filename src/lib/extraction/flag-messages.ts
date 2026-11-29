import type { ValidationFlagCode } from './types';

export interface FlagMessageContext {
  expected?: unknown;
  actual?: unknown;
  field?: string;
}

export type UserRole = 'accountant' | 'owner';

interface FlagMessagePair {
  accountant: string;
  owner: string;
}

export const FLAG_MESSAGES: Record<ValidationFlagCode, FlagMessagePair> = {
  supplier_gstin_missing: {
    accountant: 'Supplier GSTIN missing from tax invoice (Section 31(1) of CGST Act requires supplier GSTIN).',
    owner: 'Supplier GST number is missing.',
  },
  supplier_gstin_invalid: {
    accountant: 'Supplier GSTIN fails format or Luhn Mod-36 checksum verification.',
    owner: 'Supplier GST number looks invalid or has a typo.',
  },
  buyer_gstin_missing: {
    accountant: 'Recipient GSTIN omitted on invoice (Section 31(1)(b) CGST Rules; required for B2B ITC claim).',
    owner: 'Your GST number is missing on this purchase bill.',
  },
  buyer_gstin_mismatch: {
    accountant: 'Extracted recipient GSTIN does not match client business GSTIN (Section 16(2)).',
    owner: 'The GST number on this bill does not match your business.',
  },
  state_tax_type_mismatch: {
    accountant: 'Tax type mismatch against Place of Supply: intra-state supply charged IGST or inter-state charged CGST+SGST (Sections 7 & 8 of IGST Act).',
    owner: 'Tax type (CGST/SGST vs IGST) does not match the supplier state.',
  },
  entity_type_mismatch: {
    accountant: 'Supplier PAN 4th character disagrees with business constitution on record.',
    owner: 'Supplier business type does not match their GST number.',
  },
  invoice_no_missing: {
    accountant: 'Invoice serial number could not be located (mandatory under Rule 46(b) of CGST Rules).',
    owner: 'Bill or invoice number is missing.',
  },
  date_missing: {
    accountant: 'Invoice issuance date missing (mandatory under Rule 46(c) of CGST Rules).',
    owner: 'Invoice date is missing from the bill.',
  },
  date_unreadable: {
    accountant: 'Date string could not be parsed into a calendar date.',
    owner: 'Could not read date clearly.',
  },
  date_in_future: {
    accountant: 'Invoice date is beyond current system date (future-dated invoice invalid under Section 31).',
    owner: 'The invoice date is in the future.',
  },
  date_very_old: {
    accountant: 'Invoice date is older than statutory financial year cutoff (Section 16(4) ITC deadline).',
    owner: 'This bill is very old and tax credit (ITC) may have expired.',
  },
  line_math_mismatch: {
    accountant: 'Line taxable value multiplied by tax rate does not equal line tax within ₹1.00 tolerance.',
    owner: 'Check line items: line tax calculation does not add up.',
  },
  totals_mismatch: {
    accountant: 'Sum of line items does not equal header totals within ₹2.00 tolerance.',
    owner: 'Check line items: sum of items does not match bill totals.',
  },
  grand_total_mismatch: {
    accountant: 'Taxable value + taxes + round-off does not equal invoice grand total.',
    owner: 'The grand total on the bill does not match the sum of items and taxes.',
  },
  unusual_tax_rate: {
    accountant: 'Line tax rate is not in statutory schedule (0, 0.25, 3, 5, 12, 18, 28, 40%).',
    owner: 'Unusual GST tax rate found on one or more items.',
  },
  hsn_missing: {
    accountant: 'Line item lacks 4/6/8-digit HSN/SAC code (Notification No. 78/2020 - Central Tax).',
    owner: 'HSN code is missing for an item.',
  },
  not_a_tax_invoice: {
    accountant: 'Document appears to be an estimate, delivery challan, or proforma (ineligible for ITC under Rule 36).',
    owner: 'This document is not a tax invoice (looks like an estimate, quotation, or delivery challan).',
  },
  possible_duplicate: {
    accountant: 'Invoice number and supplier match an existing bill in this financial year.',
    owner: 'A bill with this invoice number and supplier was already uploaded.',
  },
  low_confidence: {
    accountant: 'Overall extraction confidence is below 0.92 acceptance threshold; manual review required.',
    owner: 'Some details could not be read clearly; please check before confirming.',
  },
  illegible: {
    accountant: 'Document scan is blurry, dark, torn, or unreadable; statutory fields unverifiable.',
    owner: 'The bill image is blurry, dark, or hard to read.',
  },
  multipage_truncated: {
    accountant: 'PDF exceeded 5 pages; trailing pages omitted from extraction.',
    owner: 'Bill had more than 5 pages; only the first 5 pages were scanned.',
  },
  sole_proprietor_data: {
    accountant: "Supplier PAN 4th character is 'P' (sole proprietor individual constitution).",
    owner: 'Supplier is registered as an individual / sole proprietor.',
  },
};

/**
 * Returns role-tailored validation flag message.
 *
 * - 'accountant': Precise statutory references, Rule / Section citations, and audit details.
 * - 'owner': Plain, simple, actionable English.
 */
export function getFlagMessage(
  code: ValidationFlagCode,
  role: UserRole,
  context?: FlagMessageContext
): string {
  const pair = FLAG_MESSAGES[code];
  const baseMessage = pair ? pair[role] : `Validation flag: ${code}`;

  if (!context) {
    return baseMessage;
  }

  const parts: string[] = [];
  if (context.expected !== undefined && context.actual !== undefined) {
    if (role === 'accountant') {
      parts.push(`Expected: ${context.expected}, Actual: ${context.actual}`);
    } else {
      parts.push(`Expected ${context.expected}, got ${context.actual}`);
    }
  } else if (context.expected !== undefined) {
    parts.push(`Expected: ${context.expected}`);
  } else if (context.actual !== undefined) {
    parts.push(`Actual: ${context.actual}`);
  }

  if (context.field) {
    parts.push(`Field: ${context.field}`);
  }

  if (parts.length === 0) {
    return baseMessage;
  }

  return role === 'accountant'
    ? `${baseMessage} [${parts.join('; ')}]`
    : `${baseMessage} (${parts.join(', ')})`;
}
