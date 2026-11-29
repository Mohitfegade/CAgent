/**
 * Official-Ready IMS Action Sheet CSV Generator
 *
 * Implements RFC 4180 compliant CSV export for reconciled inward invoices
 * reflecting statutory Invoice Management System (IMS) decisions:
 * - GATE: Only records with explicit human accountant decisions ('accepted', 'rejected', 'pending')
 *   are included in the export. Throws error if zero approved decisions exist.
 * - Deterministic SHA-256 payload hashing for immutable audit trails.
 * - Strict statutory phrasing:
 *   * Interest: "Interest under Section 50" (never 18% or 24%).
 *   * IMS timing: "Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."
 *     (never "IMS is mandatory since April 2026").
 * - Accurate negative representation for credit notes across all tax and amount fields.
 */

import { createHash } from 'node:crypto';
import { toPaise, toRupees } from '@/lib/money';

// =============================================================================
// Constants & Headers
// =============================================================================

export const IMS_ACTION_SHEET_HEADERS = [
  'Supplier GSTIN',
  'Supplier Legal / Trade Name',
  'Invoice Number',
  'Invoice Date',
  'Document Type',
  'Taxable Value',
  'IGST',
  'CGST',
  'SGST',
  'Cess',
  'Total Tax',
  'Total Amount',
  'IMS Decision',
  'Statutory Rationale / Remark',
  'Statutory Citation',
] as const;

export type ImsDecision = 'ACCEPT' | 'REJECT' | 'PENDING';

// =============================================================================
// Types & Interfaces
// =============================================================================

export interface ImsSheetRecordInput {
  supplier_gstin: string;
  supplier_name?: string | null;
  invoice_no?: string;
  doc_no?: string;
  invoice_date?: string | Date;
  doc_date?: string | Date;
  doc_type?: string | null;
  is_credit_note?: boolean;
  taxable_value: number;
  igst?: number;
  cgst?: number;
  sgst?: number;
  cess?: number;
  total_tax?: number;
  total_amount?: number;
  total?: number;
  user_decision?: 'accepted' | 'rejected' | 'pending' | 'none' | string | null;
  ims_decision?: ImsDecision | string | null;
  ims_action?: string | null;
  rationale?: string | null;
  statutory_rationale?: string | null;
  suggestion_reason?: string | null;
  citation?: string | null;
  statutory_citation?: string | null;
}

export interface ImsSheetOptions {
  clientGstin: string;
  periodFp: string;
}

export interface ImsActionSheetSummary {
  accepted: number;
  rejected: number;
  pending: number;
  totalTax: number;
}

export interface ImsActionSheetResult {
  csv: string;
  payloadHash: string;
  rowCount: number;
  summary: ImsActionSheetSummary;
}

// =============================================================================
// Helpers
// =============================================================================

/**
 * Escapes a cell value according to RFC 4180 rules.
 * If value contains double quotes, commas, or line breaks, it is enclosed in double quotes
 * and any internal quotes are escaped by doubling them ("").
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return '';
  }
  let str = String(value);

  // Neutralize CSV / Spreadsheet Formula Injection (CWE-1236)
  // Cells starting with =, +, -, @, \t, \r can trigger command or formula execution in Excel/Sheets.
  // We prefix dangerous formulas with a single quote (') unless it's a valid numeric currency amount.
  if (/^[=+\-@\t\r]/.test(str)) {
    const isPureNumber = /^[+\-]?\d+(\.\d+)?$/.test(str.trim());
    if (!isPureNumber) {
      str = `'${str}`;
    }
  }

  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Sanitizes rationale and citation strings to enforce statutory wording rules:
 * 1. Prohibits fixed interest rates (18%, 24%) -> enforces "Interest under Section 50".
 * 2. Prohibits "IMS is mandatory since April 2026" -> enforces statutory cutoff phrasing:
 *    "Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th."
 */
export function sanitizeStatutoryText(text: string): string {
  if (!text) return '';
  let sanitized = text;

  // Rule 3.1: Prohibit "IMS is mandatory since April 2026"
  sanitized = sanitized.replace(
    /IMS is mandatory since April 2026/gi,
    'Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.'
  );

  // Rule 3.2: Prohibit fixed interest rates (18%, 24%)
  sanitized = sanitized.replace(
    /Section\s+50\s*\(\s*(?:18%|24%)(?:\s+interest)?\s*\)/gi,
    'Section 50; Interest under Section 50'
  );

  sanitized = sanitized.replace(
    /interest\s+(?:at|of|rate\s+of)?\s*(?:18%|24%)(?:\s*(?:per\s+annum|p\.a\.|under\s+GST|pa))?/gi,
    'Interest under Section 50'
  );

  sanitized = sanitized.replace(
    /(?:18%|24%)(?:\s*(?:per\s+annum|p\.a\.|pa))?\s+interest(?:\s+under\s+GST|\s+per\s+annum|\s+under\s+Section\s+50)?/gi,
    'Interest under Section 50'
  );

  sanitized = sanitized.replace(/(?:18%|24%)\s+interest/gi, 'Interest under Section 50');

  // Collapse redundant consecutive occurrences
  sanitized = sanitized.replace(
    /(?:Interest under Section 50[\s;,]*){2,}/gi,
    'Interest under Section 50'
  );

  return sanitized.trim();
}

/**
 * Formats a raw date (string or Date object) into standard YYYY-MM-DD.
 */
export function formatInvoiceDate(rawDate: string | Date | null | undefined): string {
  if (!rawDate) return '';
  if (rawDate instanceof Date) {
    if (isNaN(rawDate.getTime())) return '';
    const yyyy = rawDate.getUTCFullYear();
    const mm = String(rawDate.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(rawDate.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  const str = String(rawDate).trim();
  // Match YYYY-MM-DD (including timestamps like 2026-04-15T...)
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  // Match DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = str.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
  }

  return str;
}

/**
 * Formats a numeric currency value with 2 decimal places.
 * Ensures zero values format as '0.00' (never '-0.00').
 */
function formatAmount(val: number): string {
  if (val === 0 || Object.is(val, -0) || Math.abs(val) < 0.0001) {
    return '0.00';
  }
  return val.toFixed(2);
}

/**
 * Normalizes accountant decision to standard IMS decision ('ACCEPT', 'REJECT', 'PENDING').
 * Returns null if record has no decision or an unsupported status.
 */
function normalizeDecision(record: ImsSheetRecordInput): ImsDecision | null {
  const raw = (
    record.user_decision ||
    record.ims_decision ||
    record.ims_action ||
    ''
  ).trim().toLowerCase();

  if (raw === 'accepted' || raw === 'accept') {
    return 'ACCEPT';
  }
  if (raw === 'rejected' || raw === 'reject') {
    return 'REJECT';
  }
  if (raw === 'pending') {
    return 'PENDING';
  }
  return null;
}

/**
 * Derives statutory rationale following classifier.ts rules and applies sanitization.
 */
function deriveRationale(
  record: ImsSheetRecordInput,
  decision: ImsDecision,
  isCreditNote: boolean
): string {
  const customRationale = (
    record.statutory_rationale ||
    record.rationale ||
    record.suggestion_reason ||
    ''
  ).trim();

  if (customRationale) {
    return sanitizeStatutoryText(customRationale);
  }

  if (decision === 'ACCEPT') {
    return 'Invoice details match GSTR-2B inward record within statutory tolerances. All Section 16(2) conditions satisfied.';
  }

  if (decision === 'REJECT') {
    return 'Probable duplicate invoice detected in purchase books for same supplier and invoice number. Reject duplicate to prevent double credit availment.';
  }

  // PENDING
  if (isCreditNote) {
    return 'Credit note requires verification of return or price reduction. Decision is capped at one tax period under IMS rules before mandatory action is required.';
  }

  return 'Invoice reported by supplier on IMS/2B but not found in your books. Confirm receipt of goods or services under Section 16(2)(b) before accepting (invoices with no action are treated as accepted when GSTR-2B is generated on the 14th).';
}

/**
 * Derives statutory citation following CGST Act / Rules and applies sanitization.
 */
function deriveCitation(
  record: ImsSheetRecordInput,
  decision: ImsDecision,
  isCreditNote: boolean
): string {
  const customCitation = (record.statutory_citation || record.citation || '').trim();

  if (customCitation) {
    return sanitizeStatutoryText(customCitation);
  }

  if (decision === 'ACCEPT') {
    return 'Section 16(2)(aa) CGST Act, 2017';
  }

  if (decision === 'REJECT') {
    return 'Section 16(2) CGST Act & Section 50; Interest under Section 50';
  }

  // PENDING
  if (isCreditNote) {
    return 'GSTN IMS Advisory & CGST Rule 60(7)';
  }

  return 'Section 16(2)(b) CGST Act, 2017 & IMS Guidelines';
}

// =============================================================================
// Core Generator Function
// =============================================================================

/**
 * Generates an official-ready RFC 4180 compliant IMS Action Sheet CSV from reconciled inward invoices.
 *
 * @param records Reconciled inward invoice records
 * @param options Export options including client GSTIN and return period
 * @returns Object containing the CSV text, SHA-256 payloadHash, rowCount, and decision summary
 * @throws Error('No approved decisions found for export') if no records have an approved decision
 */
export function generateImsActionSheet(
  records: ImsSheetRecordInput[],
  options: ImsSheetOptions
): ImsActionSheetResult {
  if (!options || typeof options !== 'object') {
    throw new Error('Options object with clientGstin and periodFp is required');
  }
  if (!options.clientGstin || typeof options.clientGstin !== 'string') {
    throw new Error('clientGstin is required in options');
  }
  if (!options.periodFp || typeof options.periodFp !== 'string') {
    throw new Error('periodFp is required in options');
  }

  // GATE: Filter records where accountant has made a decision ('accepted', 'rejected', or 'pending')
  const approvedRecords: { record: ImsSheetRecordInput; decision: ImsDecision }[] = [];

  for (const record of records || []) {
    const decision = normalizeDecision(record);
    if (decision) {
      approvedRecords.push({ record, decision });
    }
  }

  if (approvedRecords.length === 0) {
    throw new Error('No approved decisions found for export');
  }

  const lines: string[] = [];
  // Row 1: Header
  lines.push(IMS_ACTION_SHEET_HEADERS.map(escapeCsvCell).join(','));

  let acceptedCount = 0;
  let rejectedCount = 0;
  let pendingCount = 0;
  let totalTaxPaise = BigInt(0);

  for (const { record, decision } of approvedRecords) {
    if (decision === 'ACCEPT') acceptedCount++;
    else if (decision === 'REJECT') rejectedCount++;
    else if (decision === 'PENDING') pendingCount++;

    const isCreditNote = Boolean(
      record.is_credit_note ||
      (record.doc_type && /credit[_\s-]?note|cdnr|crn/i.test(record.doc_type))
    );

    const docType = isCreditNote
      ? 'CREDIT_NOTE'
      : record.doc_type && /debit[_\s-]?note|cdnra|drn/i.test(record.doc_type)
        ? 'DEBIT_NOTE'
        : 'INVOICE';

    const rawInvoiceNo = (record.invoice_no || record.doc_no || '').trim();
    const rawInvoiceDate = formatInvoiceDate(record.invoice_date || record.doc_date);

    const taxableVal = record.taxable_value ?? 0;
    const igstVal = record.igst ?? 0;
    const cgstVal = record.cgst ?? 0;
    const sgstVal = record.sgst ?? 0;
    const cessVal = record.cess ?? 0;

    const totalTaxVal =
      record.total_tax !== undefined && record.total_tax !== null
        ? record.total_tax
        : igstVal + cgstVal + sgstVal + cessVal;

    const totalAmountVal =
      record.total_amount !== undefined && record.total_amount !== null
        ? record.total_amount
        : record.total !== undefined && record.total !== null
          ? record.total
          : taxableVal + totalTaxVal;

    // Credit Note Sign Representation:
    // Credit notes reduce tax/ITC and are signed negatively across all numerical columns.
    const signedTaxable = isCreditNote ? -Math.abs(taxableVal) : Math.abs(taxableVal);
    const signedIgst = isCreditNote ? (igstVal !== 0 ? -Math.abs(igstVal) : 0) : Math.abs(igstVal);
    const signedCgst = isCreditNote ? (cgstVal !== 0 ? -Math.abs(cgstVal) : 0) : Math.abs(cgstVal);
    const signedSgst = isCreditNote ? (sgstVal !== 0 ? -Math.abs(sgstVal) : 0) : Math.abs(sgstVal);
    const signedCess = isCreditNote ? (cessVal !== 0 ? -Math.abs(cessVal) : 0) : Math.abs(cessVal);
    const signedTotalTax = isCreditNote
      ? (totalTaxVal !== 0 ? -Math.abs(totalTaxVal) : 0)
      : Math.abs(totalTaxVal);
    const signedTotalAmount = isCreditNote
      ? (totalAmountVal !== 0 ? -Math.abs(totalAmountVal) : 0)
      : Math.abs(totalAmountVal);

    // Integer paise accumulation for exact financial summary
    totalTaxPaise += toPaise(signedTotalTax);

    const rationale = deriveRationale(record, decision, isCreditNote);
    const citation = deriveCitation(record, decision, isCreditNote);

    const cells = [
      escapeCsvCell((record.supplier_gstin || '').trim().toUpperCase()),
      escapeCsvCell((record.supplier_name || '').trim()),
      escapeCsvCell(rawInvoiceNo),
      escapeCsvCell(rawInvoiceDate),
      escapeCsvCell(docType),
      formatAmount(signedTaxable),
      formatAmount(signedIgst),
      formatAmount(signedCgst),
      formatAmount(signedSgst),
      formatAmount(signedCess),
      formatAmount(signedTotalTax),
      formatAmount(signedTotalAmount),
      escapeCsvCell(decision),
      escapeCsvCell(rationale),
      escapeCsvCell(citation),
    ];

    lines.push(cells.join(','));
  }

  const csv = lines.join('\r\n');
  const payloadHash = createHash('sha256').update(csv, 'utf8').digest('hex');

  return {
    csv,
    payloadHash,
    rowCount: approvedRecords.length,
    summary: {
      accepted: acceptedCount,
      rejected: rejectedCount,
      pending: pendingCount,
      totalTax: toRupees(totalTaxPaise),
    },
  };
}
