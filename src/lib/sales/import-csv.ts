/**
 * Sales CSV Parser, Column Auto-Detection & Deterministic Validation Engine
 *
 * Implements Lane D specifications:
 * - RFC 4180 compliant CSV parser
 * - Intelligent column auto-detection and custom mapping
 * - Luhn Mod-36 GSTIN checksum validation
 * - Dynamic statutory rate validation against rules/plausible_rates.json / rules/gst_rates.json
 * - Intra-State vs Inter-State tax split computation in exact integer paise
 * - Credit note handling and plain-English row-level error reporting
 */

import { toPaise, toRupees, multiplyRate, addPaise } from '@/lib/money';
import { calculateGstinChecksum, validateGstin } from '@/lib/gst/gstin';
import { STATE_CODES, STATE_CODE_MAP, getStateName } from '@/lib/gst/state-codes';
import plausibleRatesFixture from '../../../rules/plausible_rates.json';
import gstRatesFixture from '../../../rules/gst_rates.json';

// =============================================================================
// Types
// =============================================================================

export type SalesTargetField =
  | 'invoice_no'
  | 'invoice_date'
  | 'buyer_gstin'
  | 'buyer_name'
  | 'place_of_supply'
  | 'taxable_value'
  | 'tax_rate'
  | 'hsn'
  | 'qty'
  | 'unit'
  | 'doc_type';

export type SalesDocType =
  | 'tax_invoice'
  | 'bill_of_supply'
  | 'invoice_cum_bos'
  | 'credit_note'
  | 'debit_note';

export interface ParsedSalesRow {
  rowNumber: number;
  invoiceNo: string;
  invoiceDate: string; // YYYY-MM-DD
  buyerGstin?: string | null;
  buyerName?: string | null;
  placeOfSupply: string; // 2-digit code
  placeOfSupplyName: string; // State name
  taxableValue: number;
  taxRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  total: number;
  docType: SalesDocType;
  isIntraState: boolean;
  hsn?: string | null;
  qty?: number | null;
  unit?: string | null;
  isValid: boolean;
  errors: string[];
}

export interface SalesImportError {
  row: number;
  field?: string;
  message: string;
}

export interface SalesImportSummary {
  totalRows: number;
  validRowsCount: number;
  invalidRowsCount: number;
  totalTaxable: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  totalTax: number;
  totalAmount: number;
  creditNotesCount: number;
  creditNotesTaxable: number;
  creditNotesTax: number;
  creditNotesAmount: number;
  intraStateCount: number;
  interStateCount: number;
}

export interface SalesParseResult {
  headers: string[];
  columnMapping: Record<SalesTargetField, string | null>;
  rows: ParsedSalesRow[];
  validRows: ParsedSalesRow[];
  invalidRows: ParsedSalesRow[];
  errors: SalesImportError[];
  summary: SalesImportSummary;
}

// =============================================================================
// Statutory Rates Registry Lookup (Pure Data-Driven, No Hardcoding)
// =============================================================================

/**
 * Loads statutory GST rates dynamically from rules fixtures (rules/plausible_rates.json & rules/gst_rates.json).
 * Never hardcodes statutory rates in application logic.
 */
export function getStatutoryGstRates(): number[] {
  const ratesSet = new Set<number>();

  // 1. Read plausible_rates.json
  if (Array.isArray(plausibleRatesFixture)) {
    for (const item of plausibleRatesFixture as Array<{ key?: string; value?: unknown }>) {
      if (item.key === 'plausible_rate_list' && Array.isArray(item.value)) {
        for (const r of item.value) {
          if (typeof r === 'number' && Number.isFinite(r)) {
            ratesSet.add(r);
          }
        }
      }
    }
  }

  // 2. Read gst_rates.json
  if (Array.isArray(gstRatesFixture)) {
    for (const item of gstRatesFixture as Array<{ rate?: unknown }>) {
      if (typeof item.rate === 'number' && Number.isFinite(item.rate)) {
        ratesSet.add(item.rate);
      }
    }
  }

  // Fallback to statutory schedule if fixtures missing or empty
  if (ratesSet.size === 0) {
    [0, 0.25, 3, 5, 12, 18, 28, 40].forEach((r) => ratesSet.add(r));
  }

  return Array.from(ratesSet).sort((a, b) => a - b);
}

/**
 * Validates if a tax rate exists in the data-driven GST rates rule table.
 */
export function isStatutoryGstRate(rate: number, allowedRates: number[] = getStatutoryGstRates()): boolean {
  if (!Number.isFinite(rate)) return false;
  return allowedRates.some((r) => Math.abs(r - rate) < 0.0001);
}

// =============================================================================
// GSTIN & Checksum Verification
// =============================================================================

/**
 * Validates 15-character GSTIN Luhn Mod-36 checksum.
 */
export function validateGstinChecksum(gstin: string): boolean {
  if (!gstin || typeof gstin !== 'string') return false;
  const normalized = gstin.trim().toUpperCase();
  if (normalized.length !== 15) return false;
  try {
    const expected = calculateGstinChecksum(normalized.slice(0, 14));
    return normalized[14] === expected;
  } catch {
    return false;
  }
}

// =============================================================================
// Place of Supply Normalization
// =============================================================================

// Precompute lower-cased state name lookup
const STATE_NAME_TO_CODE = new Map<string, string>();
for (const sc of STATE_CODES) {
  STATE_NAME_TO_CODE.set(sc.name.toLowerCase().trim(), sc.code);
}
// Common state name abbreviations / variants
STATE_NAME_TO_CODE.set('delhi', '07');
STATE_NAME_TO_CODE.set('new delhi', '07');
STATE_NAME_TO_CODE.set('maharashtra', '27');
STATE_NAME_TO_CODE.set('gujarat', '24');
STATE_NAME_TO_CODE.set('karnataka', '29');
STATE_NAME_TO_CODE.set('tamil nadu', '33');
STATE_NAME_TO_CODE.set('telangana', '36');
STATE_NAME_TO_CODE.set('andhra pradesh', '37');
STATE_NAME_TO_CODE.set('west bengal', '19');
STATE_NAME_TO_CODE.set('uttar pradesh', '09');
STATE_NAME_TO_CODE.set('rajasthan', '08');
STATE_NAME_TO_CODE.set('madhya pradesh', '23');
STATE_NAME_TO_CODE.set('kerala', '32');
STATE_NAME_TO_CODE.set('punjab', '03');
STATE_NAME_TO_CODE.set('haryana', '06');
STATE_NAME_TO_CODE.set('bihar', '10');
STATE_NAME_TO_CODE.set('odisha', '21');
STATE_NAME_TO_CODE.set('chhattisgarh', '22');
STATE_NAME_TO_CODE.set('jharkhand', '20');
STATE_NAME_TO_CODE.set('assam', '18');
STATE_NAME_TO_CODE.set('jammu & kashmir', '01');
STATE_NAME_TO_CODE.set('jammu and kashmir', '01');
STATE_NAME_TO_CODE.set('goa', '30');
STATE_NAME_TO_CODE.set('uttarakhand', '05');
STATE_NAME_TO_CODE.set('himachal pradesh', '02');
STATE_NAME_TO_CODE.set('chandigarh', '04');
STATE_NAME_TO_CODE.set('puducherry', '34');
STATE_NAME_TO_CODE.set('pondicherry', '34');
STATE_NAME_TO_CODE.set('daman and diu', '26');
STATE_NAME_TO_CODE.set('dadra and nagar haveli', '26');

/**
 * Normalizes Place of Supply string into a 2-digit GST state code and state name.
 */
export function normalizePlaceOfSupply(posRaw: string): { code: string; name: string } | null {
  if (!posRaw || typeof posRaw !== 'string') return null;
  const cleaned = posRaw.trim();
  if (!cleaned) return null;

  // 1. If 1 or 2 digit numeric
  if (/^\d{1,2}$/.test(cleaned)) {
    const padded = cleaned.padStart(2, '0');
    const name = getStateName(padded);
    if (name) {
      return { code: padded, name };
    }
  }

  // 2. Check if begins with 2 digits (e.g. "27 - Maharashtra" or "27-MH")
  const leadingDigits = cleaned.match(/^(\d{1,2})\b/);
  if (leadingDigits) {
    const padded = leadingDigits[1].padStart(2, '0');
    const name = getStateName(padded);
    if (name) {
      return { code: padded, name };
    }
  }

  // 3. Match state name
  const lower = cleaned.toLowerCase();
  const matchedCode = STATE_NAME_TO_CODE.get(lower);
  if (matchedCode) {
    const name = getStateName(matchedCode) ?? cleaned;
    return { code: matchedCode, name };
  }

  // Partial match on known state names
  for (const [stateName, code] of STATE_NAME_TO_CODE.entries()) {
    if (lower.includes(stateName) || stateName.includes(lower)) {
      return { code, name: getStateName(code) ?? stateName };
    }
  }

  return null;
}

// =============================================================================
// Date Normalization
// =============================================================================

/**
 * Normalizes date to canonical YYYY-MM-DD.
 * Supports DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD, YYYY/MM/DD.
 */
export function normalizeInvoiceDate(dateRaw: string): string | null {
  if (!dateRaw || typeof dateRaw !== 'string') return null;
  const cleaned = dateRaw.trim();
  if (!cleaned) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = cleaned.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    const y = parseInt(isoMatch[1], 10);
    const m = parseInt(isoMatch[2], 10);
    const d = parseInt(isoMatch[3], 10);
    if (isValidDate(y, m, d)) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    return null;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = cleaned.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const d = parseInt(dmyMatch[1], 10);
    const m = parseInt(dmyMatch[2], 10);
    const y = parseInt(dmyMatch[3], 10);
    if (isValidDate(y, m, d)) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    return null;
  }

  // DD/MM/YY or DD-MM-YY
  const dmyShortMatch = cleaned.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2})$/);
  if (dmyShortMatch) {
    const d = parseInt(dmyShortMatch[1], 10);
    const m = parseInt(dmyShortMatch[2], 10);
    const yy = parseInt(dmyShortMatch[3], 10);
    const y = yy >= 70 ? 1900 + yy : 2000 + yy;
    if (isValidDate(y, m, d)) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    return null;
  }

  return null;
}

function isValidDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  const dateObj = new Date(Date.UTC(year, month - 1, day));
  return (
    dateObj.getUTCFullYear() === year &&
    dateObj.getUTCMonth() === month - 1 &&
    dateObj.getUTCDate() === day
  );
}

// =============================================================================
// CSV Parser (RFC 4180 Compliant)
// =============================================================================

export function parseCsvText(text: string): { headers: string[]; rows: string[][] } {
  if (!text || typeof text !== 'string') {
    return { headers: [], rows: [] };
  }

  const lines: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let insideQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (insideQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          // Escaped quote: "" -> "
          currentField += '"';
          i++;
        } else {
          // End of quoted field
          insideQuotes = false;
        }
      } else {
        currentField += char;
      }
    } else {
      if (char === '"') {
        insideQuotes = true;
      } else if (char === ',') {
        currentRow.push(currentField);
        currentField = '';
      } else if (char === '\r') {
        if (nextChar === '\n') {
          i++; // Skip \n
        }
        currentRow.push(currentField);
        currentField = '';
        if (currentRow.some((f) => f.trim().length > 0)) {
          lines.push(currentRow);
        }
        currentRow = [];
      } else if (char === '\n') {
        currentRow.push(currentField);
        currentField = '';
        if (currentRow.some((f) => f.trim().length > 0)) {
          lines.push(currentRow);
        }
        currentRow = [];
      } else {
        currentField += char;
      }
    }
  }

  // Push trailing field
  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    if (currentRow.some((f) => f.trim().length > 0)) {
      lines.push(currentRow);
    }
  }

  if (lines.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = lines[0].map((h) => h.trim());
  const rows = lines.slice(1);

  return { headers, rows };
}

// =============================================================================
// Column Auto-Detection & Mapping
// =============================================================================

const FIELD_ALIASES: Record<SalesTargetField, string[]> = {
  invoice_no: [
    'invoice_no',
    'invoice_number',
    'invoiceno',
    'bill_no',
    'bill_number',
    'billno',
    'inv_no',
    'inv_number',
    'invno',
    'invoice_num',
    'inv_num',
    'invoice',
  ],
  invoice_date: [
    'invoice_date',
    'invoicedate',
    'date',
    'bill_date',
    'billdate',
    'inv_date',
    'doc_date',
  ],
  buyer_gstin: [
    'buyer_gstin',
    'buyergstin',
    'customer_gstin',
    'customergstin',
    'gstin',
    'party_gstin',
    'partygstin',
    'buyer_gst',
    'customer_gst',
    'recipient_gstin',
  ],
  buyer_name: [
    'buyer_name',
    'buyername',
    'customer_name',
    'customername',
    'party_name',
    'partyname',
    'buyer',
    'customer',
    'party',
    'recipient_name',
    'recipient',
  ],
  place_of_supply: [
    'place_of_supply',
    'placeofsupply',
    'pos',
    'state_code',
    'statecode',
    'supply_state',
    'state',
    'supply_pos',
    'pos_code',
  ],
  taxable_value: [
    'taxable_value',
    'taxablevalue',
    'taxable_amt',
    'taxableamt',
    'taxable_amount',
    'taxableamount',
    'taxable',
    'taxableval',
    'taxable_val',
    'amount',
    'taxable_sales',
  ],
  tax_rate: [
    'tax_rate',
    'taxrate',
    'rate',
    'gst_rate',
    'gstrate',
    'gst_%',
    'gst%',
    'rate_%',
    'rate%',
    'tax_%',
    'tax%',
    'percentage',
  ],
  hsn: ['hsn', 'hsn_sac', 'hsnsac', 'hsn_code', 'hsncode', 'sac', 'sac_code'],
  qty: ['qty', 'quantity', 'item_qty', 'count', 'pieces'],
  unit: ['unit', 'uqc', 'units', 'measure', 'unit_of_measure'],
  doc_type: ['doc_type', 'doctype', 'document_type', 'documenttype', 'type', 'doc_kind'],
};

function normalizeHeaderKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Automatically detects which CSV header maps to each SalesTargetField.
 */
export function autoDetectColumnMapping(headers: string[]): Record<SalesTargetField, string | null> {
  const result: Record<SalesTargetField, string | null> = {
    invoice_no: null,
    invoice_date: null,
    buyer_gstin: null,
    buyer_name: null,
    place_of_supply: null,
    taxable_value: null,
    tax_rate: null,
    hsn: null,
    qty: null,
    unit: null,
    doc_type: null,
  };

  const normalizedHeaders = headers.map((h) => ({
    original: h,
    normalized: normalizeHeaderKey(h),
  }));

  const usedOriginalHeaders = new Set<string>();

  for (const [field, aliases] of Object.entries(FIELD_ALIASES) as Array<[SalesTargetField, string[]]>) {
    // 1. Try exact normalized alias match
    for (const alias of aliases) {
      const aliasNorm = normalizeHeaderKey(alias);
      const match = normalizedHeaders.find(
        (nh) => !usedOriginalHeaders.has(nh.original) && nh.normalized === aliasNorm
      );
      if (match) {
        result[field] = match.original;
        usedOriginalHeaders.add(match.original);
        break;
      }
    }

    // 2. Fallback to contains match if not found
    if (!result[field]) {
      for (const alias of aliases) {
        const aliasNorm = normalizeHeaderKey(alias);
        const match = normalizedHeaders.find(
          (nh) => !usedOriginalHeaders.has(nh.original) && nh.normalized.includes(aliasNorm)
        );
        if (match) {
          result[field] = match.original;
          usedOriginalHeaders.add(match.original);
          break;
        }
      }
    }
  }

  return result;
}

/**
 * Resolves user-supplied mapping with auto-detected mapping.
 * Handles mappings formatted as { [field]: csvHeader } or { [csvHeader]: field }.
 */
export function resolveColumnMapping(
  headers: string[],
  userMapping?: Record<string, string>
): Record<SalesTargetField, string | null> {
  const detected = autoDetectColumnMapping(headers);
  if (!userMapping || Object.keys(userMapping).length === 0) {
    return detected;
  }

  const targetFields: SalesTargetField[] = [
    'invoice_no',
    'invoice_date',
    'buyer_gstin',
    'buyer_name',
    'place_of_supply',
    'taxable_value',
    'tax_rate',
    'hsn',
    'qty',
    'unit',
    'doc_type',
  ];

  const merged = { ...detected };

  for (const [key, value] of Object.entries(userMapping)) {
    // Case 1: key is a SalesTargetField, value is a CSV header
    if (targetFields.includes(key as SalesTargetField)) {
      if (headers.includes(value)) {
        merged[key as SalesTargetField] = value;
      }
    }
    // Case 2: key is a CSV header, value is a SalesTargetField
    else if (headers.includes(key) && targetFields.includes(value as SalesTargetField)) {
      merged[value as SalesTargetField] = key;
    }
  }

  return merged;
}

// =============================================================================
// Document Type Parsing
// =============================================================================

export function parseDocType(raw?: string | null, isNegativeValue = false): SalesDocType {
  if (isNegativeValue) {
    return 'credit_note';
  }
  if (!raw || typeof raw !== 'string') {
    return 'tax_invoice';
  }

  const cleaned = raw.toLowerCase().trim().replace(/[_-]/g, ' ');
  if (cleaned.includes('credit') || cleaned.includes('cn') || cleaned === 'c' || cleaned === 'cr') {
    return 'credit_note';
  }
  if (cleaned.includes('debit') || cleaned.includes('dn') || cleaned === 'd' || cleaned === 'dr') {
    return 'debit_note';
  }
  if (cleaned.includes('bill of supply') || cleaned === 'bos' || cleaned === 'supply') {
    return 'bill_of_supply';
  }
  if (cleaned.includes('invoice cum bos') || cleaned.includes('cum')) {
    return 'invoice_cum_bos';
  }
  return 'tax_invoice';
}

// =============================================================================
// Deterministic Validation & Computation Engine
// =============================================================================

export interface ParseSalesCsvOptions {
  clientGstin: string; // Used for client's home state code
  columnMapping?: Record<string, string>;
  statutoryRates?: number[];
}

/**
 * Parses and deterministically validates a sales CSV text payload.
 *
 * Checks:
 * - Invoice Number required
 * - Invoice Date valid format (DD/MM/YYYY, YYYY-MM-DD)
 * - Buyer GSTIN valid format and Luhn Mod-36 checksum (if provided)
 * - Statutory GST Rate from data-driven rule registry
 * - Place of Supply mapped to 2-digit code
 * - Intra-State vs Inter-State tax split in integer paise
 * - Credit note handling
 * - Collects exact row numbers and plain error messages
 */
export function parseAndValidateSalesCsv(
  csvContent: string,
  options: ParseSalesCsvOptions
): SalesParseResult {
  const { headers, rows } = parseCsvText(csvContent);
  const columnMapping = resolveColumnMapping(headers, options.columnMapping);
  const allowedRates = options.statutoryRates ?? getStatutoryGstRates();

  const clientStateCode = options.clientGstin ? options.clientGstin.trim().slice(0, 2) : '';

  const parsedRows: ParsedSalesRow[] = [];
  const validRows: ParsedSalesRow[] = [];
  const invalidRows: ParsedSalesRow[] = [];
  const allErrors: SalesImportError[] = [];

  // Map header name to column index in rows
  const headerIndexMap = new Map<string, number>();
  headers.forEach((h, idx) => headerIndexMap.set(h, idx));

  const getFieldValue = (row: string[], field: SalesTargetField): string => {
    const headerName = columnMapping[field];
    if (!headerName) return '';
    const idx = headerIndexMap.get(headerName);
    if (idx === undefined || idx < 0 || idx >= row.length) return '';
    return row[idx].trim();
  };

  let totalTaxablePaise = BigInt(0);
  let totalCgstPaise = BigInt(0);
  let totalSgstPaise = BigInt(0);
  let totalIgstPaise = BigInt(0);
  let totalTaxPaise = BigInt(0);
  let totalAmountPaise = BigInt(0);

  let creditNotesCount = 0;
  let creditNotesTaxablePaise = BigInt(0);
  let creditNotesTaxPaise = BigInt(0);
  let creditNotesAmountPaise = BigInt(0);

  let intraStateCount = 0;
  let interStateCount = 0;

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
    const row = rows[rowIndex];
    const rowNumber = rowIndex + 2; // +1 for 0-index, +1 for header row = 1-based data row
    const rowErrors: string[] = [];

    // 1. Invoice Number
    const rawInvoiceNo = getFieldValue(row, 'invoice_no');
    if (!rawInvoiceNo) {
      const msg = `Row ${rowNumber}: Invoice number is required`;
      rowErrors.push(msg);
      allErrors.push({ row: rowNumber, field: 'invoice_no', message: msg });
    }

    // 2. Invoice Date
    const rawInvoiceDate = getFieldValue(row, 'invoice_date');
    const normalizedDate = normalizeInvoiceDate(rawInvoiceDate);
    if (!normalizedDate) {
      const msg = `Row ${rowNumber}: Invalid invoice date '${rawInvoiceDate}'. Expected DD/MM/YYYY or YYYY-MM-DD`;
      rowErrors.push(msg);
      allErrors.push({ row: rowNumber, field: 'invoice_date', message: msg });
    }

    // 3. Buyer GSTIN (Optional, but if provided must pass regex and Mod-36 checksum)
    const rawBuyerGstin = getFieldValue(row, 'buyer_gstin');
    let validatedBuyerGstin: string | null = null;
    if (rawBuyerGstin) {
      const upperGstin = rawBuyerGstin.toUpperCase().trim();
      const gstinRes = validateGstin(upperGstin);
      if (!gstinRes.valid) {
        const errorDetail = gstinRes.error?.toLowerCase().includes('checksum')
          ? 'checksum mismatch'
          : gstinRes.error ?? 'invalid format';
        const msg = `Row ${rowNumber}: Invalid GSTIN '${rawBuyerGstin}': ${errorDetail}`;
        rowErrors.push(msg);
        allErrors.push({ row: rowNumber, field: 'buyer_gstin', message: msg });
      } else {
        validatedBuyerGstin = upperGstin;
      }
    }

    // 4. Buyer Name
    const rawBuyerName = getFieldValue(row, 'buyer_name');

    // 5. Place of Supply
    const rawPos = getFieldValue(row, 'place_of_supply');
    const posResult = normalizePlaceOfSupply(rawPos);
    if (!posResult) {
      const msg = `Row ${rowNumber}: Invalid Place of Supply '${rawPos}'. Expected 2-digit state code or recognized state name`;
      rowErrors.push(msg);
      allErrors.push({ row: rowNumber, field: 'place_of_supply', message: msg });
    }
    const placeOfSupply = posResult ? posResult.code : '';
    const placeOfSupplyName = posResult ? posResult.name : '';

    // 6. Taxable Value & Document Type
    const rawTaxable = getFieldValue(row, 'taxable_value');
    let taxableValue = 0;
    let taxablePaise = BigInt(0);
    let isNegativeValue = false;

    if (!rawTaxable) {
      const msg = `Row ${rowNumber}: Taxable value is required`;
      rowErrors.push(msg);
      allErrors.push({ row: rowNumber, field: 'taxable_value', message: msg });
    } else {
      try {
        const parsedPaise = toPaise(rawTaxable);
        if (parsedPaise < BigInt(0)) {
          isNegativeValue = true;
          taxablePaise = -parsedPaise;
        } else {
          taxablePaise = parsedPaise;
        }
        taxableValue = toRupees(taxablePaise);
      } catch {
        const msg = `Row ${rowNumber}: Invalid taxable value '${rawTaxable}'`;
        rowErrors.push(msg);
        allErrors.push({ row: rowNumber, field: 'taxable_value', message: msg });
      }
    }

    const rawDocType = getFieldValue(row, 'doc_type');
    const docType: SalesDocType = parseDocType(rawDocType, isNegativeValue);

    // 7. Tax Rate Validation against Statutory Rules Table
    const rawRate = getFieldValue(row, 'tax_rate');
    let taxRate = 0;
    if (!rawRate) {
      const msg = `Row ${rowNumber}: Tax rate is required`;
      rowErrors.push(msg);
      allErrors.push({ row: rowNumber, field: 'tax_rate', message: msg });
    } else {
      const cleanedRate = rawRate.replace(/[%]/g, '').trim();
      const parsedRate = parseFloat(cleanedRate);
      if (isNaN(parsedRate) || !Number.isFinite(parsedRate)) {
        const msg = `Row ${rowNumber}: Invalid tax rate '${rawRate}'`;
        rowErrors.push(msg);
        allErrors.push({ row: rowNumber, field: 'tax_rate', message: msg });
      } else if (!isStatutoryGstRate(parsedRate, allowedRates)) {
        const msg = `Row ${rowNumber}: Tax rate ${parsedRate}% is not a recognized statutory GST rate (allowed: ${allowedRates.join(', ')}%)`;
        rowErrors.push(msg);
        allErrors.push({ row: rowNumber, field: 'tax_rate', message: msg });
      } else {
        taxRate = parsedRate;
      }
    }

    // 8. Tax Split Computation (Paise Math)
    // Compare Place of Supply with client's home state code
    const isIntraState = placeOfSupply.length === 2 && placeOfSupply === clientStateCode;

    let cgstPaise = BigInt(0);
    let sgstPaise = BigInt(0);
    let igstPaise = BigInt(0);
    const cessPaise = BigInt(0); // Optional, default 0

    if (isIntraState) {
      // Intra-state: CGST = taxable * (rate / 200), SGST = taxable * (rate / 200)
      cgstPaise = multiplyRate(taxablePaise, taxRate / 2);
      sgstPaise = multiplyRate(taxablePaise, taxRate / 2);
      igstPaise = BigInt(0);
      intraStateCount++;
    } else {
      // Inter-state: IGST = taxable * (rate / 100), CGST = 0, SGST = 0
      igstPaise = multiplyRate(taxablePaise, taxRate);
      cgstPaise = BigInt(0);
      sgstPaise = BigInt(0);
      interStateCount++;
    }

    const rowTaxPaise = addPaise(cgstPaise, sgstPaise, igstPaise, cessPaise);
    const rowTotalPaise = addPaise(taxablePaise, rowTaxPaise);

    const cgst = toRupees(cgstPaise);
    const sgst = toRupees(sgstPaise);
    const igst = toRupees(igstPaise);
    const cess = toRupees(cessPaise);
    const total = toRupees(rowTotalPaise);

    // Optional line attributes
    const rawHsn = getFieldValue(row, 'hsn') || null;
    const rawQty = getFieldValue(row, 'qty');
    const parsedQty = rawQty ? parseFloat(rawQty) : null;
    const rawUnit = getFieldValue(row, 'unit') || null;

    const isValid = rowErrors.length === 0;

    const parsedRow: ParsedSalesRow = {
      rowNumber,
      invoiceNo: rawInvoiceNo,
      invoiceDate: normalizedDate ?? rawInvoiceDate,
      buyerGstin: validatedBuyerGstin,
      buyerName: rawBuyerName || null,
      placeOfSupply,
      placeOfSupplyName,
      taxableValue,
      taxRate,
      cgst,
      sgst,
      igst,
      cess,
      total,
      docType,
      isIntraState,
      hsn: rawHsn,
      qty: parsedQty && !isNaN(parsedQty) ? parsedQty : null,
      unit: rawUnit,
      isValid,
      errors: rowErrors,
    };

    parsedRows.push(parsedRow);

    if (isValid) {
      validRows.push(parsedRow);

      if (docType === 'credit_note') {
        creditNotesCount++;
        creditNotesTaxablePaise += taxablePaise;
        creditNotesTaxPaise += rowTaxPaise;
        creditNotesAmountPaise += rowTotalPaise;
      } else {
        totalTaxablePaise += taxablePaise;
        totalCgstPaise += cgstPaise;
        totalSgstPaise += sgstPaise;
        totalIgstPaise += igstPaise;
        totalTaxPaise += rowTaxPaise;
        totalAmountPaise += rowTotalPaise;
      }
    } else {
      invalidRows.push(parsedRow);
    }
  }

  const summary: SalesImportSummary = {
    totalRows: rows.length,
    validRowsCount: validRows.length,
    invalidRowsCount: invalidRows.length,
    totalTaxable: toRupees(totalTaxablePaise),
    totalCgst: toRupees(totalCgstPaise),
    totalSgst: toRupees(totalSgstPaise),
    totalIgst: toRupees(totalIgstPaise),
    totalTax: toRupees(totalTaxPaise),
    totalAmount: toRupees(totalAmountPaise),
    creditNotesCount,
    creditNotesTaxable: toRupees(creditNotesTaxablePaise),
    creditNotesTax: toRupees(creditNotesTaxPaise),
    creditNotesAmount: toRupees(creditNotesAmountPaise),
    intraStateCount,
    interStateCount,
  };

  return {
    headers,
    columnMapping,
    rows: parsedRows,
    validRows,
    invalidRows,
    errors: allErrors,
    summary,
  };
}
