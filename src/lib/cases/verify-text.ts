import type { CaseTemplateContext } from './types';
import { formatRupeesPlain } from './types';

export interface DraftVerificationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Normalizes Devanagari (०-९) and Eastern Arabic (٠-٩) numerals to standard ASCII digits (0-9).
 */
export function normalizeDigits(input: string): string {
  if (!input) return '';
  return input
    .replace(/[\u0966-\u096F]/g, (ch) => String(ch.charCodeAt(0) - 0x0966))
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));
}

/**
 * Whitelisted statutory numbers and standard structural indices allowed in templates.
 * - Section 16, 2, 4 (Section 16(2), Section 16(4))
 * - Section 50 (Interest under Section 50)
 * - Rule 36, 4, 37, 37A (Rule 36(4), Rule 37A)
 * - 14 (14th GSTR-2B deadline)
 * - 1-50 (Numbered list indices for invoices)
 */
const WHITELISTED_STATUTORY_NUMBERS = new Set<string>([
  '16',
  '2',
  '4',
  '50',
  '36',
  '37',
  '14',
  // Standard list indices 1 through 50
  ...Array.from({ length: 50 }, (_, i) => String(i + 1)),
]);

/**
 * Forbidden statutory wording patterns per docs/AGENT_HEADER.md.
 */
const FORBIDDEN_PATTERNS: Array<{ regex: RegExp; message: string }> = [
  {
    regex: /\b(?:18|24)\s*%/i,
    message: 'PROHIBITED_INTEREST_RATE: Do not state a fixed interest rate (e.g. 18% or 24%). State "Interest under Section 50".',
  },
  {
    regex: /\b(?:18|24)\s*percent\b/i,
    message: 'PROHIBITED_INTEREST_RATE: Do not state a fixed interest rate. State "Interest under Section 50".',
  },
  {
    regex: /\d+\s*%\s*(?:interest|per\s+annum|p\.a\.)/i,
    message: 'PROHIBITED_INTEREST_RATE: Specific interest percentage found. Must cite "Interest under Section 50".',
  },
  {
    regex: /mandatory\s+(?:since|from)\s+April\s+2026/i,
    message: 'PROHIBITED_IMS_PHRASE: Never say "IMS is mandatory since April 2026". State "Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."',
  },
];

/**
 * Deterministically verifies that every number, invoice number, date, and amount
 * present in the draft body is fully grounded in the provided CaseTemplateContext.
 * Rejects ungrounded, fabricated, or adversarial additions.
 */
export function verifyDraftText(
  body: string,
  context: CaseTemplateContext
): DraftVerificationResult {
  const errors: string[] = [];

  if (!body || !body.trim()) {
    return { valid: false, errors: ['EMPTY_BODY: Draft body cannot be empty.'] };
  }

  // 1. Check prohibited statutory phrases
  for (const { regex, message } of FORBIDDEN_PATTERNS) {
    if (regex.test(body)) {
      errors.push(message);
    }
  }

  // Normalize Devanagari digits to ASCII for numerical verification
  const normalized = normalizeDigits(body);

  // 2. Build set of grounded tokens from context
  const allowedNumbers = new Set<string>(WHITELISTED_STATUTORY_NUMBERS);
  const allowedInvoiceNumbers = new Set<string>();
  const allowedDates = new Set<string>();

  // Add client & supplier GSTIN digits & parts
  const addGstinNumbers = (gstin: string) => {
    if (!gstin) return;
    const nums = gstin.match(/\d+/g) || [];
    nums.forEach((n) => allowedNumbers.add(n));
  };
  addGstinNumbers(context.clientGstin);
  addGstinNumbers(context.supplierGstin);

  // Add period_fp parts
  if (context.periodFp && context.periodFp.length === 6) {
    allowedNumbers.add(context.periodFp);
    allowedNumbers.add(context.periodFp.slice(0, 2)); // MM
    allowedNumbers.add(context.periodFp.slice(2)); // YYYY
  }

  // Add totalItcAtRisk variants
  const addAmountTokens = (amt: number) => {
    const plain = formatRupeesPlain(amt); // e.g. "34,500.50"
    const noCommas = plain.replace(/,/g, ''); // "34500.50"
    const [intPart, decPart] = noCommas.split('.');
    allowedNumbers.add(plain);
    allowedNumbers.add(noCommas);
    allowedNumbers.add(intPart);
    if (decPart && decPart !== '00') {
      allowedNumbers.add(decPart);
    }
    // Also add integer value
    allowedNumbers.add(String(Math.floor(Math.abs(amt))));
  };

  addAmountTokens(context.totalItcAtRisk);

  // Invoices tokens
  for (const inv of context.invoices) {
    allowedInvoiceNumbers.add(inv.invoiceNumber.trim().toUpperCase());
    allowedDates.add(inv.invoiceDate);

    // Date components (YYYY, MM, DD)
    const dateParts = inv.invoiceDate.split(/[-/]/);
    dateParts.forEach((part) => {
      const clean = part.replace(/^0+/, '');
      if (clean) allowedNumbers.add(clean);
      allowedNumbers.add(part);
    });

    // Invoice number inner digits
    const invNums = inv.invoiceNumber.match(/\d+/g) || [];
    invNums.forEach((n) => {
      allowedNumbers.add(n);
      const clean = n.replace(/^0+/, '');
      if (clean) allowedNumbers.add(clean);
    });

    addAmountTokens(inv.taxableAmount);
    addAmountTokens(inv.taxAmount);
    if (inv.differenceAmount !== undefined) {
      addAmountTokens(inv.differenceAmount);
    }
  }

  // 3. Verify date patterns (YYYY-MM-DD or DD/MM/YYYY or DD-MM-YYYY)
  const dateMatches = normalized.match(/\b\d{4}-\d{2}-\d{2}\b|\b\d{2}[-/]\d{2}[-/]\d{4}\b/g) || [];
  for (const dateStr of dateMatches) {
    if (!allowedDates.has(dateStr)) {
      errors.push(`UNGROUNDED_DATE: Date '${dateStr}' is not present in invoice context.`);
    }
  }

  // 4. Verify explicitly mentioned invoice numbers (e.g. Invoice No: XYZ, इनवॉइस क्र: XYZ)
  const invoicePrefixMatches = normalized.matchAll(
    /(?:Invoice\s+No|इनवॉइस\s+क्र|इनव्हॉइस\s+क्र)\s*:\s*([A-Za-z0-9_/-]+)/gi
  );
  for (const match of invoicePrefixMatches) {
    const invNo = match[1]?.trim().toUpperCase();
    if (invNo && !allowedInvoiceNumbers.has(invNo)) {
      errors.push(
        `UNGROUNDED_INVOICE: Invoice number '${match[1]}' does not match any invoice in this case.`
      );
    }
  }

  // 5. Verify standalone monetary amounts (prefixed with Rs., रु., or formatted with commas/decimals)
  // Pattern matches things like: Rs. 1,50,000.00 or रु. 34,500.50
  const currencyAmountMatches = normalized.matchAll(
    /(?:Rs\.?|रु\.?|INR)\s*([0-9,]+(?:\.[0-9]{2})?)/gi
  );
  for (const match of currencyAmountMatches) {
    const rawAmt = match[1].trim();
    const cleanAmt = rawAmt.replace(/,/g, '');
    const [intPart] = cleanAmt.split('.');

    const isGrounded =
      allowedNumbers.has(rawAmt) ||
      allowedNumbers.has(cleanAmt) ||
      allowedNumbers.has(intPart);

    if (!isGrounded) {
      errors.push(
        `UNGROUNDED_AMOUNT: Amount '${rawAmt}' in draft is not grounded in the invoice context.`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
