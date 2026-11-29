import {
  ExtractedInvoice,
  ExtractedInvoiceRaw,
  ExtractedLineItemRaw,
  FieldWithEvidence,
  ValidationFlag,
} from '@/lib/extraction/types';
import { ACCEPT_CONFIDENCE } from '@/lib/extraction/thresholds';
import { parseIndianNumber, round2 } from '@/lib/extraction/normalize/numbers';
import { normalizeInvoiceDate } from '@/lib/extraction/normalize/dates';
import {
  runAllStatutoryValidators,
  type ValidateAllOptions,
  type ClientContext,
} from './validators';

export const DEFAULT_OFFLINE_CONFIDENCE = 0.4;

export interface OfflineFallbackOptions extends ValidateAllOptions {
  clientContext?: ClientContext;
}

/**
 * Standard 15-character Indian GSTIN regex.
 * Format: 2 digits state code + 5 chars PAN letters + 4 digits PAN + 1 char entity letter + 1 char/digit + 'Z' + 1 check digit
 */
export const GSTIN_REGEX = /\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1})\b/gi;

/**
 * Invoice Number detection patterns
 */
export const INVOICE_NO_PATTERNS: RegExp[] = [
  /(?:tax\s+invoice|invoice|inv|bill)\s*(?:no|number|num|#)\s*[:.\-]?\s*([A-Za-z0-9][A-Za-z0-9\/\-_]{1,30})/i,
  /(?:tax\s+invoice|invoice|inv|bill)\s*[:.\-]\s*([A-Za-z0-9][A-Za-z0-9\/\-_]{1,30})/i,
  /(?:invoice\s*id|bill\s*id)\s*[:.\-]?\s*([A-Za-z0-9][A-Za-z0-9\/\-_]{1,30})/i,
];

/**
 * Invoice Date detection patterns
 */
export const INVOICE_DATE_LABELED_PATTERNS: RegExp[] = [
  /(?:invoice\s*date|inv\s*date|bill\s*date|date\s*of\s*invoice|dated?)\s*[:.\-]?\s*([0-9]{1,2}[\/\-\.][0-9]{1,2}[\/\-\.][0-9]{2,4}|[0-9]{4}[\/\-\.][0-9]{1,2}[\/\-\.][0-9]{1,2}|[0-9]{1,2}\s+[A-Za-z]{3,9}\s+[0-9]{2,4})/i,
];

export const STANDALONE_DATE_PATTERNS: RegExp[] = [
  /\b([0-9]{1,2}[\/\-\.][0-9]{1,2}[\/\-\.][0-9]{2,4})\b/,
  /\b([0-9]{4}[\/\-\.][0-9]{1,2}[\/\-\.][0-9]{1,2})\b/,
  /\b([0-9]{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+[0-9]{2,4})\b/i,
];

/**
 * Amount detection patterns
 */
export const TOTAL_AMOUNT_PATTERNS: RegExp[] = [
  /(?:invoice\s*total|grand\s*total|total\s*(?:invoice\s*)?value|total\s*amount|net\s*(?:payable|amount)|total)\s*[:.\-]?\s*(?:₹|rs\.?|inr)?\s*([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)/i,
];

export const TAXABLE_VALUE_PATTERNS: RegExp[] = [
  /(?:total\s*taxable\s*value|taxable\s*value|taxable\s*amount|sub\s*total|subtotal|base\s*amount)\s*[:.\-]?\s*(?:₹|rs\.?|inr)?\s*([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)/i,
];

export const CGST_PATTERNS: RegExp[] = [
  /\bcgst(?:\s*(?:amount|tax))?(?:\s*(?:@\s*)?\([0-9.]+%\)|\s*@\s*[0-9.]+%)?\s*[:.\-]?\s*(?:₹|rs\.?|inr)?\s*([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)/i,
];

export const SGST_PATTERNS: RegExp[] = [
  /\bsgst(?:\s*(?:amount|tax))?(?:\s*(?:@\s*)?\([0-9.]+%\)|\s*@\s*[0-9.]+%)?\s*[:.\-]?\s*(?:₹|rs\.?|inr)?\s*([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)/i,
];

export const IGST_PATTERNS: RegExp[] = [
  /\bigst(?:\s*(?:amount|tax))?(?:\s*(?:@\s*)?\([0-9.]+%\)|\s*@\s*[0-9.]+%)?\s*[:.\-]?\s*(?:₹|rs\.?|inr)?\s*([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)/i,
];

export const CESS_PATTERNS: RegExp[] = [
  /\bcess(?:\s*amount)?\s*[:.\-]?\s*(?:₹|rs\.?|inr)?\s*([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)/i,
];

export const ROUND_OFF_PATTERNS: RegExp[] = [
  /\b(?:round\s*off|roundoff)\s*[:.\-]?\s*(?:₹|rs\.?|inr)?\s*([+\-]?[0-9]+(?:\.[0-9]{1,2})?)/i,
];

export const POS_PATTERNS: RegExp[] = [
  /(?:place\s*of\s*supply|pos|state\s*code)\s*[:.\-]?\s*([0-9]{2})/i,
];

export const SUPPLIER_NAME_PATTERNS: RegExp[] = [
  /(?:supplier|seller|vendor|sold\s*by|m\/s)\s*[:.\-]?\s*([A-Za-z0-9\s.,&'()-]{3,50})/i,
];

export const BUYER_NAME_PATTERNS: RegExp[] = [
  /(?:buyer|bill\s*to|billed\s*to|customer|recipient|consignee)\s*[:.\-]?\s*([A-Za-z0-9\s.,&'()-]{3,50})/i,
];

/**
 * Helper to build a FieldWithEvidence object.
 */
function makeField<T>(
  value: T,
  evidenceText?: string | null,
  confidence: number = DEFAULT_OFFLINE_CONFIDENCE
): FieldWithEvidence<T> {
  return {
    value,
    confidence: value != null ? confidence : 0,
    evidence_text: evidenceText ?? (value != null ? String(value) : null),
  };
}

/**
 * Matches the first pattern in a list and returns captured group 1 and the full match.
 */
function matchFirst(
  text: string,
  patterns: RegExp[]
): { value: string; fullMatch: string } | null {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1]) {
      return { value: match[1].trim(), fullMatch: match[0].trim() };
    }
  }
  return null;
}

/**
 * Extracts and distinguishes Supplier and Buyer GSTINs from text layer.
 */
function extractGstins(
  text: string,
  clientGstin?: string
): {
  supplierGstin: { value: string; evidence: string } | null;
  buyerGstin: { value: string; evidence: string } | null;
} {
  const allMatches: { gstin: string; evidence: string; index: number }[] = [];
  const regex = /\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1})\b/gi;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    allMatches.push({
      gstin: match[1].toUpperCase(),
      evidence: match[0],
      index: match.index,
    });
  }

  if (allMatches.length === 0) {
    return { supplierGstin: null, buyerGstin: null };
  }

  // 1. If clientGstin is provided and matched, assign to buyer
  if (clientGstin) {
    const normalizedClientGstin = clientGstin.trim().toUpperCase();
    const clientMatchIndex = allMatches.findIndex(
      (m) => m.gstin === normalizedClientGstin
    );

    if (clientMatchIndex !== -1) {
      const buyerMatch = allMatches[clientMatchIndex];
      const otherMatches = allMatches.filter((_, idx) => idx !== clientMatchIndex);
      const supplierMatch = otherMatches.length > 0 ? otherMatches[0] : null;

      return {
        buyerGstin: { value: buyerMatch.gstin, evidence: buyerMatch.evidence },
        supplierGstin: supplierMatch
          ? { value: supplierMatch.gstin, evidence: supplierMatch.evidence }
          : null,
      };
    }
  }

  // 2. Proximity-based classification
  const buyerKeywords = /(?:bill\s*to|billed\s*to|buyer|customer|recipient|consignee|ship\s*to|purchaser|client)/i;
  const supplierKeywords = /(?:supplier|seller|vendor|sold\s*by|billed\s*from|from|consignor|tax\s*invoice)/i;

  let scoredBuyer: { value: string; evidence: string } | null = null;
  let scoredSupplier: { value: string; evidence: string } | null = null;

  for (const m of allMatches) {
    const contextBefore = text.slice(Math.max(0, m.index - 200), m.index);

    if (buyerKeywords.test(contextBefore) && !scoredBuyer) {
      scoredBuyer = { value: m.gstin, evidence: m.evidence };
    } else if (supplierKeywords.test(contextBefore) && !scoredSupplier) {
      scoredSupplier = { value: m.gstin, evidence: m.evidence };
    }
  }

  if (scoredSupplier || scoredBuyer) {
    // If one is found, pick the first other distinct GSTIN for the other role
    if (scoredSupplier && !scoredBuyer) {
      const other = allMatches.find((m) => m.gstin !== scoredSupplier!.value);
      if (other) scoredBuyer = { value: other.gstin, evidence: other.evidence };
    } else if (scoredBuyer && !scoredSupplier) {
      const other = allMatches.find((m) => m.gstin !== scoredBuyer!.value);
      if (other) scoredSupplier = { value: other.gstin, evidence: other.evidence };
    }

    return { supplierGstin: scoredSupplier, buyerGstin: scoredBuyer };
  }

  // 3. Fallback: First GSTIN is supplier, second (if distinct) is buyer
  const supplierMatch = allMatches[0];
  const distinctBuyer = allMatches.find((m) => m.gstin !== supplierMatch.gstin);

  return {
    supplierGstin: { value: supplierMatch.gstin, evidence: supplierMatch.evidence },
    buyerGstin: distinctBuyer
      ? { value: distinctBuyer.gstin, evidence: distinctBuyer.evidence }
      : null,
  };
}

/**
 * Extracts line items from plain text if structured lines are detected.
 */
function extractLineItems(text: string): ExtractedLineItemRaw[] {
  const lines: ExtractedLineItemRaw[] = [];
  const textLines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);

  // Look for lines containing numbers with tax rates or HSN
  const linePattern = /^(?:(\d+)[.)\s]+)?([A-Za-z0-9\s.,&'\-]{3,40}?)\s+(?:(\d{4,8})\s+)?(?:(\d+(?:\.\d+)?)\s+)?(?:(\d+(?:\.\d+)?)\s+)?(?:(\d+(?:\.\d+)?)\s+)?(?:(\d{1,2}(?:\.\d+)?)\s*%\s+)?(?:(\d+(?:\.\d+)?))$/;

  for (const line of textLines) {
    const match = line.match(linePattern);
    if (match) {
      const desc = match[2]?.trim();
      const hsn = match[3]?.trim() || null;
      const totalAmount = parseIndianNumber(match[8]);
      const gstRate = match[7] ? parseIndianNumber(match[7]) : 18;
      const taxableVal = match[6] ? parseIndianNumber(match[6]) : round2(totalAmount / (1 + gstRate / 100));

      if (desc && desc.length > 2 && totalAmount > 0) {
        lines.push({
          item_description: makeField(desc, line),
          hsn_code: hsn ? makeField(hsn, hsn) : undefined,
          taxable_value: makeField(taxableVal, line),
          gst_rate: makeField(gstRate, `${gstRate}%`),
          total_amount: makeField(totalAmount, line),
        });
      }
    }
  }

  return lines;
}

/**
 * Pure offline regex-based extractor operating on PDF text layer (raw text string).
 *
 * Extracts:
 * - Supplier & Buyer GSTIN
 * - Invoice Number
 * - Invoice Date
 * - Amounts: Total, Taxable value, CGST, SGST, IGST, Cess, Round-off
 * - Place of Supply
 *
 * Always:
 * - Sets low_confidence: true and confidence: 0.4
 * - Sets extraction_method: 'offline_regex'
 * - Sets needs_review: true
 * - Executes all statutory validators from validators.ts
 * - Returns structured ExtractedInvoice
 */
export function extractWithOfflineFallback(
  rawText: string,
  options?: OfflineFallbackOptions
): ExtractedInvoice {
  const safeText = typeof rawText === 'string' ? rawText : '';

  // 1. Extract GSTINs
  const { supplierGstin, buyerGstin } = extractGstins(
    safeText,
    options?.clientContext?.gstin
  );

  // 2. Extract Invoice Number
  const invoiceNoMatch = matchFirst(safeText, INVOICE_NO_PATTERNS);
  let invoiceNoClean: string | null = null;
  if (invoiceNoMatch) {
    // Avoid capturing subsequent words like Date / Dated
    const clean = invoiceNoMatch.value.split(/\s+/)[0].replace(/[.,;:]+$/, '');
    if (clean.length > 0 && !/^(date|dated|gstin|tax|original|duplicate)$/i.test(clean)) {
      invoiceNoClean = clean;
    }
  }

  // 3. Extract Invoice Date
  let invoiceDateStr: string | null = null;
  let invoiceDateEvidence: string | null = null;
  const labeledDateMatch = matchFirst(safeText, INVOICE_DATE_LABELED_PATTERNS);

  if (labeledDateMatch) {
    invoiceDateStr = labeledDateMatch.value;
    invoiceDateEvidence = labeledDateMatch.fullMatch;
  } else {
    // Check first 500 characters for standalone date
    const headerChunk = safeText.slice(0, 800);
    const standaloneMatch = matchFirst(headerChunk, STANDALONE_DATE_PATTERNS);
    if (standaloneMatch) {
      invoiceDateStr = standaloneMatch.value;
      invoiceDateEvidence = standaloneMatch.fullMatch;
    }
  }

  let normalizedDate: string | null = null;
  if (invoiceDateStr) {
    const dateRes = normalizeInvoiceDate(invoiceDateStr);
    if (!dateRes.unreadable && dateRes.normalized) {
      normalizedDate = dateRes.normalized;
    } else {
      normalizedDate = invoiceDateStr; // Keep raw for validator to detect date_unreadable
    }
  }

  // 4. Extract Amounts
  const totalMatch = matchFirst(safeText, TOTAL_AMOUNT_PATTERNS);
  const taxableMatch = matchFirst(safeText, TAXABLE_VALUE_PATTERNS);
  const cgstMatch = matchFirst(safeText, CGST_PATTERNS);
  const sgstMatch = matchFirst(safeText, SGST_PATTERNS);
  const igstMatch = matchFirst(safeText, IGST_PATTERNS);
  const cessMatch = matchFirst(safeText, CESS_PATTERNS);
  const roundOffMatch = matchFirst(safeText, ROUND_OFF_PATTERNS);

  const total = totalMatch ? parseIndianNumber(totalMatch.value) : null;
  const taxableValue = taxableMatch ? parseIndianNumber(taxableMatch.value) : null;
  const cgst = cgstMatch ? parseIndianNumber(cgstMatch.value) : null;
  const sgst = sgstMatch ? parseIndianNumber(sgstMatch.value) : null;
  const igst = igstMatch ? parseIndianNumber(igstMatch.value) : null;
  const cess = cessMatch ? parseIndianNumber(cessMatch.value) : null;
  const roundOff = roundOffMatch ? parseIndianNumber(roundOffMatch.value) : null;

  // 5. Place of Supply
  const posMatch = matchFirst(safeText, POS_PATTERNS);
  let placeOfSupply: string | null = null;
  if (posMatch) {
    placeOfSupply = posMatch.value;
  } else if (buyerGstin) {
    placeOfSupply = buyerGstin.value.slice(0, 2);
  } else if (supplierGstin) {
    placeOfSupply = supplierGstin.value.slice(0, 2);
  }

  // 6. Supplier & Buyer Names
  const supplierNameMatch = matchFirst(safeText, SUPPLIER_NAME_PATTERNS);
  const buyerNameMatch = matchFirst(safeText, BUYER_NAME_PATTERNS);

  // 7. Document Classification
  const isCreditNote = /credit\s*note/i.test(safeText);
  const isBillOfSupply = /bill\s*of\s*supply/i.test(safeText);
  const isTaxInvoice = /tax\s*invoice/i.test(safeText) || (supplierGstin !== null && !isBillOfSupply);

  // 8. Line Items
  const lineItems = extractLineItems(safeText);

  // 9. Assemble Raw Invoice
  const rawInvoice: ExtractedInvoiceRaw = {
    supplier_name: supplierNameMatch
      ? makeField(supplierNameMatch.value, supplierNameMatch.fullMatch)
      : undefined,
    supplier_gstin: supplierGstin
      ? makeField(supplierGstin.value, supplierGstin.evidence)
      : makeField(null, null, 0),
    buyer_name: buyerNameMatch
      ? makeField(buyerNameMatch.value, buyerNameMatch.fullMatch)
      : undefined,
    buyer_gstin: buyerGstin
      ? makeField(buyerGstin.value, buyerGstin.evidence)
      : makeField(null, null, 0),
    invoice_no: makeField(invoiceNoClean, invoiceNoMatch?.fullMatch),
    invoice_date: makeField(normalizedDate, invoiceDateEvidence),
    place_of_supply: placeOfSupply ? makeField(placeOfSupply, posMatch?.fullMatch) : undefined,
    is_tax_invoice: makeField(isTaxInvoice),
    is_bill_of_supply: makeField(isBillOfSupply),
    is_credit_note: makeField(isCreditNote),
    taxable_value: makeField(taxableValue, taxableMatch?.fullMatch),
    cgst: makeField(cgst, cgstMatch?.fullMatch),
    sgst: makeField(sgst, sgstMatch?.fullMatch),
    igst: makeField(igst, igstMatch?.fullMatch),
    cess: makeField(cess, cessMatch?.fullMatch),
    round_off: makeField(roundOff, roundOffMatch?.fullMatch),
    total: makeField(total, totalMatch?.fullMatch),
    line_items: lineItems,
    raw_text_summary: safeText.slice(0, 500),
  };

  // 10. Run ALL Statutory Validators
  const validationFlags: ValidationFlag[] = runAllStatutoryValidators(
    rawInvoice,
    rawInvoice.line_items,
    options
  );

  // Ensure 'low_confidence' flag is always present for offline regex extractions
  if (!validationFlags.some((f) => f.code === 'low_confidence')) {
    validationFlags.push({
      code: 'low_confidence',
      severity: 'warning',
      field: 'overall_confidence',
      message: `Extraction performed via offline regex fallback; overall confidence (${DEFAULT_OFFLINE_CONFIDENCE}) is below threshold (${ACCEPT_CONFIDENCE})`,
      actual: DEFAULT_OFFLINE_CONFIDENCE,
      expected: ACCEPT_CONFIDENCE,
    });
  }

  return {
    ...rawInvoice,
    low_confidence: true,
    confidence: DEFAULT_OFFLINE_CONFIDENCE,
    extraction_method: 'offline_regex',
    flags: validationFlags,
    needs_review: true,
  };
}
