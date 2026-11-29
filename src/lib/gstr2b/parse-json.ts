/**
 * GSTR-2B JSON Portal File Parser
 *
 * NOTE: Validated against synthetic portal schemas only.
 * TODO(CA-VERIFY): Test and verify parser against actual downloaded production GSTR-2B
 * JSON files from gst.gov.in portal.
 */

import { z } from 'zod';
import { normalizeInvoiceNo, normalizeGstin, parsePortalDate } from './normalize';
import type { Gstr2bSection, ImsAction } from '@/lib/domain/gstr2b';

export class Gstr2bParseError extends Error {
  public readonly details?: unknown;
  constructor(message: string, details?: unknown) {
    super(message);
    this.name = 'Gstr2bParseError';
    this.details = details;
  }
}

// -----------------------------------------------------------------------------
// Zod Schemas for Official Documented Portal Structure
// -----------------------------------------------------------------------------

const portalItemSchema = z.object({
  num: z.number().optional(),
  txval: z.number().default(0),
  rt: z.number().default(0),
  camt: z.number().default(0),
  samt: z.number().default(0),
  iamt: z.number().default(0),
  csamt: z.number().default(0),
});

const portalInvoiceSchema = z.object({
  inum: z.string().min(1, 'Invoice number (inum) is required'),
  idt: z.string().min(1, 'Invoice date (idt) is required'),
  val: z.number().optional(),
  pos: z.string().optional(),
  rchrg: z.string().optional(),
  inv_typ: z.string().optional(),
  itcavl: z.string().optional(), // 'Y' | 'N'
  rsn: z.string().optional(),    // ITC reason if not available
  items: z.array(portalItemSchema).default([]),
});

const portalB2bSupplierSchema = z.object({
  ctin: z.string().min(15, 'Supplier GSTIN (ctin) is required'),
  trdnm: z.string().nullable().optional(),
  supfildt: z.string().nullable().optional(),
  inv: z.array(portalInvoiceSchema).default([]),
});

const portalNoteSchema = z.object({
  nt_num: z.string().min(1, 'Note number (nt_num) is required'),
  nt_dt: z.string().min(1, 'Note date (nt_dt) is required'),
  val: z.number().optional(),
  ntty: z.enum(['C', 'D']).default('C'), // C = Credit Note, D = Debit Note
  p_gst: z.string().optional(),
  pos: z.string().optional(),
  rchrg: z.string().optional(),
  itcavl: z.string().optional(),
  rsn: z.string().optional(),
  items: z.array(portalItemSchema).default([]),
});

const portalCdnrSupplierSchema = z.object({
  ctin: z.string().min(15, 'Supplier GSTIN (ctin) is required'),
  trdnm: z.string().nullable().optional(),
  supfildt: z.string().nullable().optional(),
  nt: z.array(portalNoteSchema).default([]),
});

const portalDocDataSchema = z
  .object({
    b2b: z.array(portalB2bSupplierSchema).optional().default([]),
    cdnr: z.array(portalCdnrSupplierSchema).optional().default([]),
  })
  .passthrough();

const portalDataSchema = z
  .object({
    gstin: z.string().min(15, 'Recipient GSTIN is required'),
    fp: z.string().regex(/^(0[1-9]|1[0-2])\d{4}$/, 'Return period must be MMYYYY'),
    gen_dt: z.string().optional(),
    docdata: portalDocDataSchema.default({
      b2b: [],
      cdnr: [],
    }),
  })
  .passthrough();

const portalHybridSchema = z
  .object({
    gstin: z.string().min(15, 'Recipient GSTIN is required'),
    fp: z.string().regex(/^(0[1-9]|1[0-2])\d{4}$/, 'Return period must be MMYYYY'),
    gen_dt: z.string().optional(),
    data: z
      .object({
        docdata: portalDocDataSchema,
      })
      .passthrough(),
  })
  .passthrough();

// Accepts wrapped { data: { gstin, fp, docdata } }, hybrid { gstin, fp, data: { docdata } }, or raw { gstin, fp, docdata }
const portalRootSchema = z.union([
  z.object({ data: portalDataSchema }).passthrough(),
  portalHybridSchema,
  portalDataSchema,
]);

// -----------------------------------------------------------------------------
// Parsed Output Contracts
// -----------------------------------------------------------------------------

export interface IgnoredGstr2bSection {
  section: string;
  count: number;
  reason: string;
}

export interface ParsedGstr2bRecord {
  section: Gstr2bSection;
  supplier_gstin: string;
  supplier_name: string | null;
  recipient_gstin: string;
  supplier_filing_date: string | null;
  doc_no: string;
  doc_no_norm: string;
  doc_date: string;
  doc_type: string;
  is_credit_note: boolean;
  taxable_value: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  itc_available: boolean;
  itc_reason: string | null;
  ims_action: ImsAction;
  source_format: 'json' | 'csv' | 'excel';
}

export interface ParsedGstr2bResult {
  recipientGstin: string;
  returnPeriodFp: string;
  generatedOn: string;
  records: ParsedGstr2bRecord[];
  ignoredSections: IgnoredGstr2bSection[];
  summary: {
    totalRecords: number;
    b2bCount: number;
    cdnrCount: number;
    totalTaxable: number;
    totalCgst: number;
    totalSgst: number;
    totalIgst: number;
    totalCess: number;
  };
  validatedAgainst: 'synthetic_only';
}

const SUPPORTED_DOCDATA_SECTIONS = new Set(['b2b', 'cdnr']);
const NESTED_DOC_ARRAY_KEYS = ['inv', 'nt', 'doclist', 'docs', 'invoices', 'boelist'] as const;
const TOP_LEVEL_IGNORED_SECTION_KEYS = new Set([
  'isd',
  'isda',
  'impg',
  'impgsez',
  'ecom',
  'ecoma',
  'b2ba',
  'cdnra',
  'itcunavl',
]);

function countIgnoredSectionEntries(value: unknown): number {
  if (value === null || value === undefined) return 0;

  if (Array.isArray(value)) {
    let total = 0;
    for (const item of value) {
      if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
        const obj = item as Record<string, unknown>;
        let nestedCount = 0;
        let hasNestedDocArray = false;
        for (const key of NESTED_DOC_ARRAY_KEYS) {
          if (Array.isArray(obj[key])) {
            hasNestedDocArray = true;
            nestedCount += (obj[key] as unknown[]).length;
          }
        }
        total += hasNestedDocArray ? nestedCount : 1;
      } else if (item !== null && item !== undefined) {
        total += 1;
      }
    }
    return total;
  }

  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    let nestedDocArrayTotal = 0;
    let hasNestedDocArray = false;
    for (const key of NESTED_DOC_ARRAY_KEYS) {
      if (Array.isArray(obj[key])) {
        hasNestedDocArray = true;
        nestedDocArrayTotal += (obj[key] as unknown[]).length;
      }
    }
    if (hasNestedDocArray) {
      return nestedDocArrayTotal;
    }

    let total = 0;
    for (const child of Object.values(obj)) {
      if (child !== null && typeof child === 'object') {
        total += countIgnoredSectionEntries(child);
      }
    }
    return total;
  }

  return 0;
}

function getIgnoredSectionReason(sectionKey: string): string {
  const lower = sectionKey.toLowerCase();

  if (lower.includes('unavl')) {
    return 'ITC unavailable entries are excluded from claimable input tax credit reconciliation.';
  }
  if (lower === 'isd' || lower === 'isda') {
    return 'Input Service Distributor (ISD/ISDA) credits are not yet supported in automated reconciliation.';
  }
  if (lower === 'impg' || lower === 'impgsez') {
    return 'Import of goods (IMPG/IMPGSEZ) Bill of Entry records are not yet supported.';
  }
  if (lower === 'ecom' || lower === 'ecoma') {
    return 'E-commerce operator supplies (ECOM/ECOMA) are not yet supported.';
  }
  if (lower === 'b2ba' || lower === 'cdnra') {
    return 'Amended invoice and note sections (B2BA/CDNRA) are not yet supported for automated matching.';
  }

  return `Section "${sectionKey.toUpperCase()}" is not yet supported for automated reconciliation.`;
}

/**
 * Parses raw GSTR-2B JSON file text or parsed object into normalized database records.
 *
 * @param input - Raw JSON string or parsed JSON object
 * @returns ParsedGstr2bResult
 * @throws Gstr2bParseError if input violates statutory schema or is malformed
 */
export function parseGstr2bJson(input: string | unknown): ParsedGstr2bResult {
  let rawObj: unknown;
  if (typeof input === 'string') {
    try {
      rawObj = JSON.parse(input);
    } catch (err) {
      throw new Gstr2bParseError('Malformed JSON input: Unable to parse string into valid JSON.', err);
    }
  } else {
    rawObj = input;
  }

  const parseResult = portalRootSchema.safeParse(rawObj);
  if (!parseResult.success) {
    const errorDetails = parseResult.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Gstr2bParseError(
      `GSTR-2B JSON validation failed: Document does not match portal schema: ${errorDetails}`,
      parseResult.error.issues
    );
  }

  const rawData = parseResult.data as Record<string, unknown>;
  const payload: z.infer<typeof portalDataSchema> =
    'data' in rawData &&
    typeof rawData.data === 'object' &&
    rawData.data !== null &&
    'docdata' in rawData.data &&
    !('gstin' in rawData.data)
      ? {
          ...(rawData.data as Record<string, unknown>),
          gstin: String(rawData.gstin),
          fp: String(rawData.fp),
          gen_dt: rawData.gen_dt ? String(rawData.gen_dt) : undefined,
          docdata: (rawData.data as { docdata: z.infer<typeof portalDocDataSchema> }).docdata,
        }
      : 'data' in rawData && rawData.data !== null && typeof rawData.data === 'object'
      ? (rawData.data as z.infer<typeof portalDataSchema>)
      : (rawData as unknown as z.infer<typeof portalDataSchema>);
  const recipientGstin = normalizeGstin(payload.gstin);
  const returnPeriodFp = payload.fp;
  const generatedOn = payload.gen_dt ? parsePortalDate(payload.gen_dt) : new Date().toISOString();

  const records: ParsedGstr2bRecord[] = [];
  const seenKeys = new Set<string>();
  const ignoredSections: IgnoredGstr2bSection[] = [];
  const seenIgnoredKeys = new Set<string>();

  // 1. Process B2B (Regular Invoices)
  for (const sup of payload.docdata.b2b) {
    const section: Gstr2bSection = 'b2b';
    const supplierGstin = normalizeGstin(sup.ctin);
    const supplierName = sup.trdnm ? sup.trdnm.trim() : null;
    const supplierFilingDate = sup.supfildt ? parsePortalDate(sup.supfildt) : null;

    for (const inv of sup.inv) {
      const docNo = inv.inum.trim();
      const docNoNorm = normalizeInvoiceNo(docNo);
      const docDate = parsePortalDate(inv.idt);

      // Sum items
      let taxableValue = 0;
      let cgst = 0;
      let sgst = 0;
      let igst = 0;
      let cess = 0;

      for (const itm of inv.items) {
        taxableValue += itm.txval || 0;
        cgst += itm.camt || 0;
        sgst += itm.samt || 0;
        igst += itm.iamt || 0;
        cess += itm.csamt || 0;
      }

      // Deduplication key per import: (section, supplier_gstin, doc_no_norm)
      const dedupKey = `${section}:${supplierGstin}:${docNoNorm}`;
      if (seenKeys.has(dedupKey)) {
        continue; // Skip duplicate records inside same JSON
      }
      seenKeys.add(dedupKey);

      const itcAvailable = inv.itcavl !== 'N';

      records.push({
        section,
        supplier_gstin: supplierGstin,
        supplier_name: supplierName,
        recipient_gstin: recipientGstin,
        supplier_filing_date: supplierFilingDate,
        doc_no: docNo,
        doc_no_norm: docNoNorm,
        doc_date: docDate,
        doc_type: inv.inv_typ || 'INV',
        is_credit_note: false,
        taxable_value: Math.round(taxableValue * 100) / 100,
        cgst: Math.round(cgst * 100) / 100,
        sgst: Math.round(sgst * 100) / 100,
        igst: Math.round(igst * 100) / 100,
        cess: Math.round(cess * 100) / 100,
        itc_available: itcAvailable,
        itc_reason: inv.rsn || null,
        ims_action: 'none',
        source_format: 'json',
      });
    }
  }

  // 2. Process CDNR (Credit/Debit Notes)
  for (const sup of payload.docdata.cdnr) {
    const section: Gstr2bSection = 'cdnr';
    const supplierGstin = normalizeGstin(sup.ctin);
    const supplierName = sup.trdnm ? sup.trdnm.trim() : null;
    const supplierFilingDate = sup.supfildt ? parsePortalDate(sup.supfildt) : null;

    for (const note of sup.nt) {
      const docNo = note.nt_num.trim();
      const docNoNorm = normalizeInvoiceNo(docNo);
      const docDate = parsePortalDate(note.nt_dt);
      const isCreditNote = note.ntty === 'C';
      const docType = isCreditNote ? 'CRN' : 'DBN';

      // Sum items
      let rawTaxable = 0;
      let rawCgst = 0;
      let rawSgst = 0;
      let rawIgst = 0;
      let rawCess = 0;

      for (const itm of note.items) {
        rawTaxable += itm.txval || 0;
        rawCgst += itm.camt || 0;
        rawSgst += itm.samt || 0;
        rawIgst += itm.iamt || 0;
        rawCess += itm.csamt || 0;
      }

      // Apply statutory sign convention: Credit notes invert sign (negative ITC impact)
      const multiplier = isCreditNote ? -1 : 1;

      const taxableValue = multiplier * Math.abs(rawTaxable);
      const cgst = multiplier * Math.abs(rawCgst);
      const sgst = multiplier * Math.abs(rawSgst);
      const igst = multiplier * Math.abs(rawIgst);
      const cess = multiplier * Math.abs(rawCess);

      const dedupKey = `${section}:${supplierGstin}:${docNoNorm}`;
      if (seenKeys.has(dedupKey)) {
        continue;
      }
      seenKeys.add(dedupKey);

      const itcAvailable = note.itcavl !== 'N';

      records.push({
        section,
        supplier_gstin: supplierGstin,
        supplier_name: supplierName,
        recipient_gstin: recipientGstin,
        supplier_filing_date: supplierFilingDate,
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
        itc_available: itcAvailable,
        itc_reason: note.rsn || null,
        ims_action: 'none',
        source_format: 'json',
      });
    }
  }

  // 3. Capture unsupported/ignored GSTR-2B sections in docdata & payload
  const docdataRecord = payload.docdata as Record<string, unknown>;
  for (const [key, value] of Object.entries(docdataRecord)) {
    if (SUPPORTED_DOCDATA_SECTIONS.has(key.toLowerCase())) continue;
    const count = countIgnoredSectionEntries(value);
    if (count > 0 && !seenIgnoredKeys.has(key.toLowerCase())) {
      seenIgnoredKeys.add(key.toLowerCase());
      ignoredSections.push({
        section: key,
        count,
        reason: getIgnoredSectionReason(key),
      });
    }
  }

  const payloadRecord = payload as Record<string, unknown>;
  for (const [key, value] of Object.entries(payloadRecord)) {
    const lower = key.toLowerCase();
    if (lower === 'docdata' || lower === 'gstin' || lower === 'fp' || lower === 'gen_dt') continue;
    if (TOP_LEVEL_IGNORED_SECTION_KEYS.has(lower) || lower.endsWith('_unavl') || lower.includes('unavl')) {
      const count = countIgnoredSectionEntries(value);
      if (count > 0 && !seenIgnoredKeys.has(lower)) {
        seenIgnoredKeys.add(lower);
        ignoredSections.push({
          section: key,
          count,
          reason: getIgnoredSectionReason(key),
        });
      }
    }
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
    recipientGstin,
    returnPeriodFp,
    generatedOn,
    records,
    ignoredSections,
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
