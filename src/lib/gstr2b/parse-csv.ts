/**
 * GSTR-2B & IMS Generic CSV Parser with Column Mapping
 *
 * Implements flexible CSV/TSV parsing for portal and IMS ledger dumps.
 * Supports auto-detection of common column naming conventions with user mapping override.
 */

import { normalizeInvoiceNo, normalizeGstin, parsePortalDate } from './normalize';
import type { ParsedGstr2bResult, ParsedGstr2bRecord } from './parse-json';
import { Gstr2bParseError } from './parse-json';
import type { Gstr2bSection, ImsAction } from '@/lib/domain/gstr2b';

export interface ColumnMapping {
  supplier_gstin: string;
  doc_no: string;
  doc_date: string;
  taxable_value: string;
  supplier_name?: string;
  doc_type?: string;
  cgst?: string;
  sgst?: string;
  igst?: string;
  cess?: string;
  total?: string;
  ims_action?: string;
  recipient_gstin?: string;
  supplier_filing_date?: string;
}

export interface CsvInspectionResult {
  headers: string[];
  sampleRows: Record<string, string>[];
  detectedMapping: ColumnMapping;
  confidence: number;
}

/**
 * Splits CSV/TSV text into rows and columns, handling quoted cells with commas and newlines.
 */
export function parseDelimitedText(text: string, delimiter?: string): string[][] {
  const content = text.replace(/^\uFEFF/, '').trim(); // Strip BOM
  if (!content) return [];

  const delim = delimiter || (content.includes('\t') && !content.includes(',') ? '\t' : ',');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let insideQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const char = content[i];
    const nextChar = content[i + 1];

    if (char === '"') {
      if (insideQuotes && nextChar === '"') {
        currentCell += '"';
        i++; // skip escaped quote
      } else {
        insideQuotes = !insideQuotes;
      }
    } else if (char === delim && !insideQuotes) {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if ((char === '\r' || char === '\n') && !insideQuotes) {
      if (char === '\r' && nextChar === '\n') {
        i++; // skip CRLF
      }
      currentRow.push(currentCell.trim());
      if (currentRow.some((c) => c.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += char;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((c) => c.length > 0)) {
      rows.push(currentRow);
    }
  }

  return rows;
}

/**
 * Auto-detects column mapping based on standard Indian accounting / GST portal naming patterns.
 */
export function detectColumnMapping(headers: string[]): ColumnMapping {
  const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, '');

  const findHeader = (patterns: RegExp[]): string | undefined => {
    for (const p of patterns) {
      const match = headers.find((h) => p.test(norm(h)));
      if (match) return match;
    }
    return undefined;
  };

  const gstinHeader =
    findHeader([/^(supplier)(gstin|ctin|gstno|gstnumber)$/]) ||
    findHeader([/^(ctin|gstno|gstnumber|suppliergstin)$/]) ||
    headers.find((h) => {
      const n = norm(h);
      return (
        n === 'gstin' ||
        (n.includes('gstin') &&
          !/(recipient|buyer|customer|receiver|client|cetin)/.test(n))
      );
    });

  const docNoHeader = findHeader([
    /^(invoice|doc|bill|voucher|document|nt|inv)?(no|num|number|code)$/,
    /(invoiceno|docno|billno)/,
  ]);

  const dateHeader = findHeader([
    /^(invoice|doc|bill|document|nt)?date$/,
    /^(idt|ntdt)$/,
    /date$/,
  ]);

  const taxableHeader = findHeader([
    /^(taxable|txval|taxableamt|taxableamount|taxablevalue)$/,
    /taxable/,
  ]);

  const nameHeader = findHeader([
    /^(supplier|vendor|party|trade)?(name|trdnm)$/,
    /suppliername/,
    /partyname/,
  ]);

  const typeHeader = findHeader([
    /^(doc|document|invoice|voucher)?type$/,
    /doctype/,
    /invtyp/,
  ]);

  const cgstHeader = findHeader([/^cgst(amt|amount)?$/, /centraltax/]);
  const sgstHeader = findHeader([/^sgst(amt|amount)?$/, /state(ut)?tax/]);
  const igstHeader = findHeader([/^igst(amt|amount)?$/, /integratedtax/]);
  const cessHeader = findHeader([/^cess(amt|amount)?$/]);
  const totalHeader = findHeader([/^(total|totalamount|invval|invoicevalue)$/]);
  const imsActionHeader = findHeader([/^(ims)?(action|decision|status)$/]);
  const recipientGstinHeader = findHeader([
    /^(recipient|buyer|customer|receiver|client)(gstin|gstno|gstnumber)$/,
    /^cetin$/,
    /^(recipient|buyer|customer|receiver)cetin$/,
    /(recipient|buyer|customer|receiver).*gstin/,
  ]);

  return {
    supplier_gstin: gstinHeader || headers[0] || 'supplier_gstin',
    doc_no: docNoHeader || headers[1] || 'doc_no',
    doc_date: dateHeader || headers[2] || 'doc_date',
    taxable_value: taxableHeader || headers[3] || 'taxable_value',
    supplier_name: nameHeader,
    doc_type: typeHeader,
    cgst: cgstHeader,
    sgst: sgstHeader,
    igst: igstHeader,
    cess: cessHeader,
    total: totalHeader,
    ims_action: imsActionHeader,
    recipient_gstin: recipientGstinHeader,
  };
}

/**
 * Inspects a CSV file string, parses top rows, and suggests column mapping.
 */
export function inspectGstr2bCsv(content: string): CsvInspectionResult {
  const rows = parseDelimitedText(content);
  if (rows.length < 2) {
    throw new Gstr2bParseError('CSV file must have a header row and at least one data row.');
  }

  const headers = rows[0].map((h) => h.trim());
  const detectedMapping = detectColumnMapping(headers);

  const sampleRows: Record<string, string>[] = [];
  const maxSamples = Math.min(rows.length, 6);

  for (let i = 1; i < maxSamples; i++) {
    const row = rows[i];
    const rowObj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      rowObj[h] = row[idx] || '';
    });
    sampleRows.push(rowObj);
  }

  // Calculate heuristic confidence
  let matchedEssential = 0;
  if (detectedMapping.supplier_gstin) matchedEssential++;
  if (detectedMapping.doc_no) matchedEssential++;
  if (detectedMapping.doc_date) matchedEssential++;
  if (detectedMapping.taxable_value) matchedEssential++;
  const confidence = matchedEssential / 4;

  return {
    headers,
    sampleRows,
    detectedMapping,
    confidence,
  };
}

/**
 * Parses generic GSTR-2B or IMS CSV text into normalized records.
 */
export function parseGstr2bCsv(
  content: string,
  customMapping?: Partial<ColumnMapping>,
  meta?: {
    recipientGstin?: string;
    returnPeriodFp?: string;
  }
): ParsedGstr2bResult {
  const rows = parseDelimitedText(content);
  if (rows.length < 2) {
    throw new Gstr2bParseError('CSV file has no data rows to import.');
  }

  const headers = rows[0].map((h) => h.trim());
  const definedOverrides = Object.fromEntries(
    Object.entries(customMapping ?? {}).filter(([, value]) => value !== undefined)
  ) as Partial<ColumnMapping>;
  const mapping: ColumnMapping = {
    ...detectColumnMapping(headers),
    ...definedOverrides,
  };

  const getIdx = (colName?: string): number => {
    if (!colName) return -1;
    return headers.findIndex((h) => h.toLowerCase() === colName.toLowerCase());
  };

  const gstinIdx = getIdx(mapping.supplier_gstin);
  const docNoIdx = getIdx(mapping.doc_no);
  const dateIdx = getIdx(mapping.doc_date);
  const taxableIdx = getIdx(mapping.taxable_value);
  const nameIdx = getIdx(mapping.supplier_name);
  const typeIdx = getIdx(mapping.doc_type);
  const cgstIdx = getIdx(mapping.cgst);
  const sgstIdx = getIdx(mapping.sgst);
  const igstIdx = getIdx(mapping.igst);
  const cessIdx = getIdx(mapping.cess);
  const actionIdx = getIdx(mapping.ims_action);
  const recipientIdx = getIdx(mapping.recipient_gstin);

  if (gstinIdx === -1 || docNoIdx === -1 || dateIdx === -1) {
    throw new Gstr2bParseError(
      'Required columns missing: Supplier GSTIN, Document Number, and Date must be mapped.'
    );
  }

  const records: ParsedGstr2bRecord[] = [];
  const seenKeys = new Set<string>();

  const fallbackRecipient = meta?.recipientGstin ? normalizeGstin(meta.recipientGstin) : '';
  let firstCsvRecipient = '';
  let conflictingCsvRecipient = '';
  let detectedPeriod = meta?.returnPeriodFp || '';

  const parseNumber = (val?: string): number => {
    if (!val) return 0;
    const clean = val.replace(/[^0-9.-]/g, '');
    const num = parseFloat(clean);
    return isNaN(num) ? 0 : num;
  };

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const rawGstin = row[gstinIdx];
    const rawDocNo = row[docNoIdx];
    const rawDate = row[dateIdx];

    if (!rawGstin || !rawDocNo) continue;

    // Extract recipient GSTIN from CSV row when mapped/present (never masked by fallback meta)
    const rowRecipient =
      recipientIdx !== -1 && row[recipientIdx]
        ? normalizeGstin(row[recipientIdx])
        : '';
    if (rowRecipient) {
      if (!firstCsvRecipient) {
        firstCsvRecipient = rowRecipient;
      }
      if (fallbackRecipient && rowRecipient !== fallbackRecipient && !conflictingCsvRecipient) {
        conflictingCsvRecipient = rowRecipient;
      }
    }

    const supplierGstin = normalizeGstin(rawGstin);
    const docNo = rawDocNo.trim();
    const docNoNorm = normalizeInvoiceNo(docNo);
    const docDate = parsePortalDate(rawDate);

    // Document Type & Credit Note deduction
    const rawType = typeIdx !== -1 && row[typeIdx] ? row[typeIdx].trim().toUpperCase() : 'INV';
    const isCreditNote =
      rawType === 'CRN' ||
      rawType === 'C' ||
      rawType.includes('CREDIT') ||
      docNo.toLowerCase().startsWith('cn');

    const docType = isCreditNote ? 'CRN' : rawType.includes('DEBIT') ? 'DBN' : 'INV';
    const section: Gstr2bSection = isCreditNote || docType === 'DBN' ? 'cdnr' : 'b2b';

    // Invert sign on credit notes
    const multiplier = isCreditNote ? -1 : 1;

    const rawTaxable = parseNumber(taxableIdx !== -1 ? row[taxableIdx] : '0');
    const taxableValue = multiplier * Math.abs(rawTaxable);

    const rawCgst = parseNumber(cgstIdx !== -1 ? row[cgstIdx] : '0');
    const cgst = multiplier * Math.abs(rawCgst);

    const rawSgst = parseNumber(sgstIdx !== -1 ? row[sgstIdx] : '0');
    const sgst = multiplier * Math.abs(rawSgst);

    const rawIgst = parseNumber(igstIdx !== -1 ? row[igstIdx] : '0');
    const igst = multiplier * Math.abs(rawIgst);

    const rawCess = parseNumber(cessIdx !== -1 ? row[cessIdx] : '0');
    const cess = multiplier * Math.abs(rawCess);

    // Dedup key
    const dedupKey = `${section}:${supplierGstin}:${docNoNorm}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    // IMS Action
    let imsAction: ImsAction = 'none';
    if (actionIdx !== -1 && row[actionIdx]) {
      const actStr = row[actionIdx].trim().toLowerCase();
      if (actStr.includes('accept')) imsAction = 'accepted';
      else if (actStr.includes('reject')) imsAction = 'rejected';
      else if (actStr.includes('pend')) imsAction = 'pending';
    }

    // Detect period from first valid doc date if not provided
    if (!detectedPeriod && docDate) {
      const parts = docDate.split('-');
      if (parts.length === 3) {
        detectedPeriod = `${parts[1]}${parts[0]}`; // MMYYYY
      }
    }

    records.push({
      section,
      supplier_gstin: supplierGstin,
      supplier_name: nameIdx !== -1 && row[nameIdx] ? row[nameIdx].trim() : null,
      recipient_gstin: rowRecipient || fallbackRecipient,
      supplier_filing_date: null,
      doc_no: docNo,
      doc_no_norm: docNoNorm,
      doc_date: docDate,
      doc_type: docType,
      is_credit_note: isCreditNote,
      taxable_value: Math.round(taxableValue * 100) / 100,
      cgst: Math.round(cgst * 100) / 100,
      sgst: Math.round(sgst * 100) / 100,
      igst: Math.round(igst * 100) / 100,
      cess: Math.round(cess * 100) / 100,
      itc_available: true,
      itc_reason: null,
      ims_action: imsAction,
      source_format: 'csv',
    });
  }

  // Summary aggregation
  let totalTaxable = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalIgst = 0;
  let totalCess = 0;
  let b2bCount = 0;
  let cdnrCount = 0;

  for (const r of records) {
    totalTaxable += r.taxable_value;
    totalCgst += r.cgst;
    totalSgst += r.sgst;
    totalIgst += r.igst;
    totalCess += r.cess;
    if (r.section === 'b2b' || r.section === 'b2ba') {
      b2bCount++;
    } else {
      cdnrCount++;
    }
  }

  return {
    recipientGstin: conflictingCsvRecipient || firstCsvRecipient || fallbackRecipient,
    returnPeriodFp: detectedPeriod || '042026',
    generatedOn: new Date().toISOString(),
    records,
    ignoredSections: [],
    summary: {
      totalRecords: records.length,
      b2bCount,
      cdnrCount,
      totalTaxable: Math.round(totalTaxable * 100) / 100,
      totalCgst: Math.round(totalCgst * 100) / 100,
      totalSgst: Math.round(totalSgst * 100) / 100,
      totalIgst: Math.round(totalIgst * 100) / 100,
      totalCess: Math.round(totalCess * 100) / 100,
    },
    validatedAgainst: 'synthetic_only',
  };
}
