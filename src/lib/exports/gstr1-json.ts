/**
 * GSTR-1 Official GSTN Portal JSON Export Generator
 *
 * Implements deterministic generation of GSTR-1 JSON payloads covering:
 * - Table 4A, 4B, 4C, 6B, 6C: B2B Invoices (grouped by buyer GSTIN / ctin, with inv list)
 * - Table 9B: Registered Credit & Debit Notes (CDNR) (grouped by buyer GSTIN / ctin, with nt list)
 *
 * Statutory & Schema Requirements:
 * - Dates formatted strictly as DD-MM-YYYY (e.g. "15-04-2026")
 * - Rates read from rules config (rules/plausible_rates.json and rules/gst_rates.json) - zero hardcoded tax numbers
 * - Currency amounts formatted to 2 decimal places using exact integer paise arithmetic
 * - Mandatory label property: "Preview: test in the official offline tool before use"
 * - Strict disclaimer: Never claim portal acceptance! Direct verification in official offline tool required
 * - Note on outward liability: "No editable outward liability. Corrections go through a GSTR-1A note."
 * - Cryptographic payload hash computed via SHA-256 for immutable audit tracking
 */

import { createHash } from 'crypto';
import { z } from 'zod';
import { toPaise, toRupees, addPaise } from '../money';
import plausibleRatesFixture from '../../../rules/plausible_rates.json';
import gstRatesFixture from '../../../rules/gst_rates.json';

// =============================================================================
// Statutory Rule & Rate Configuration (Zero Hardcoded Tax Numbers)
// =============================================================================

/**
 * Extracts statutory GST tariff rates dynamically from rules/plausible_rates.json.
 * Slabs recognized under Section 9 CGST Act: 0%, 0.25%, 3%, 5%, 12%, 18%, 28%, 40%.
 */
const plausibleRatesConfig = plausibleRatesFixture.find(
  (entry) => entry.key === 'plausible_rate_list'
);

export const STATUTORY_GST_RATES: readonly number[] = Object.freeze(
  Array.isArray(plausibleRatesConfig?.value)
    ? (plausibleRatesConfig.value as number[])
    : []
);

/**
 * Returns the active statutory rates from rules table.
 */
export function getStatutoryRates(): readonly number[] {
  return STATUTORY_GST_RATES;
}

/**
 * Validates whether a given rate percentage is a recognized statutory GST tariff rate.
 */
export function isValidGstRate(rate: number): boolean {
  if (typeof rate !== 'number' || !Number.isFinite(rate)) {
    return false;
  }
  // Tolerant comparison for floating point representations (e.g. 0.25)
  return STATUTORY_GST_RATES.some((r) => Math.abs(r - rate) < 0.0001);
}

/**
 * Finds rate rule from rules/gst_rates.json matching description or HSN.
 */
export function lookupRateFromRules(params: {
  hsn?: string | null;
  description?: string | null;
}): number | null {
  const cleanHsn = (params.hsn || '').replace(/\D/g, '').trim();
  const cleanDesc = (params.description || '').trim();

  for (const rule of gstRatesFixture) {
    if (cleanHsn && rule.hsn_prefix) {
      const rulePrefix = rule.hsn_prefix.replace(/\D/g, '');
      if (cleanHsn.startsWith(rulePrefix)) {
        if (rule.description_pattern && cleanDesc) {
          try {
            const regex = new RegExp(rule.description_pattern, 'i');
            if (regex.test(cleanDesc)) {
              return rule.rate;
            }
          } catch {
            // regex fallback
          }
        } else if (!rule.description_pattern) {
          return rule.rate;
        }
      }
    }
  }

  return null;
}

// =============================================================================
// Date & Currency Normalization Utilities
// =============================================================================

/**
 * Formats any input date string or Date object into official GSTN DD-MM-YYYY format.
 */
export function formatGstnDate(dateVal: string | Date): string {
  if (!dateVal) {
    throw new Error('Invoice date cannot be empty');
  }

  if (dateVal instanceof Date) {
    if (isNaN(dateVal.getTime())) {
      throw new Error(`Invalid Date object provided: ${dateVal}`);
    }
    const dd = String(dateVal.getUTCDate()).padStart(2, '0');
    const mm = String(dateVal.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = String(dateVal.getUTCFullYear());
    return `${dd}-${mm}-${yyyy}`;
  }

  const str = String(dateVal).trim();

  // Already DD-MM-YYYY
  if (/^\d{2}-\d{2}-\d{4}$/.test(str)) {
    return str;
  }

  // DD/MM/YYYY
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(str)) {
    return str.replace(/\//g, '-');
  }

  // YYYY-MM-DD (ISO)
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const [, yyyy, mm, dd] = isoMatch;
    return `${dd}-${mm}-${yyyy}`;
  }

  // Fallback parsing via Date
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    const dd = String(parsed.getUTCDate()).padStart(2, '0');
    const mm = String(parsed.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = String(parsed.getUTCFullYear());
    return `${dd}-${mm}-${yyyy}`;
  }

  throw new Error(
    `Unable to format statutory date: "${str}". Expected DD-MM-YYYY, DD/MM/YYYY, or ISO YYYY-MM-DD.`
  );
}

/**
 * Formats a currency value into integer paise and returns rupee amount rounded to 2 decimals.
 */
export function roundToTwoDecimals(amount: number): number {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) {
    return 0.0;
  }
  return toRupees(toPaise(amount));
}

// =============================================================================
// Tax Split Computation (Intra-state vs Inter-state)
// =============================================================================

export interface TaxSplitResult {
  iamt: number;
  camt: number;
  samt: number;
  csamt: number;
  igst?: number;
  cgst?: number;
  sgst?: number;
  cess?: number;
  isIntraState: boolean;
}

/**
 * Computes statutory tax split between IGST, CGST, and SGST based on
 * Supplier GSTIN state code vs Place of Supply (POS).
 *
 * Rules:
 * - Intra-State (Supplier State === POS): CGST = Tax / 2, SGST = Tax / 2, IGST = 0.00
 * - Inter-State (Supplier State !== POS): IGST = Tax, CGST = 0.00, SGST = 0.00
 * - Integer paise precision used for all tax calculations.
 */
export function computeTaxSplit(params: {
  txval: number;
  rt: number;
  pos: string;
  supplierGstin: string;
  csamt?: number;
}): TaxSplitResult {
  const { txval, rt, pos, supplierGstin, csamt = 0 } = params;

  if (!isValidGstRate(rt)) {
    const permitted = STATUTORY_GST_RATES.join('%, ') + '%';
    throw new Error(
      `Statutory GST rate ${rt}% is invalid. Permitted statutory rates from rules table: ${permitted}.`
    );
  }

  const supplierState = supplierGstin.trim().slice(0, 2);
  const normalizedPos = pos.trim().padStart(2, '0');
  const isIntraState = supplierState === normalizedPos;

  const pTxval = toPaise(Math.abs(txval));
  const roundedCsamt = roundToTwoDecimals(Math.abs(csamt));

  // Multiplier scaled by 1,000,000 to allow exact integer division for fractional rates (e.g. 0.25%, 0.125%)
  const div = BigInt(1000000); // 100 (for percentage) * 10000 (scaling factor)
  const halfDiv = BigInt(500000);

  if (isIntraState) {
    const halfRate = rt / 2;
    const rateScaled = BigInt(Math.round(halfRate * 10000));
    const taxPaise = (pTxval * rateScaled + halfDiv) / div;
    const halfTaxRupees = toRupees(taxPaise);

    return {
      iamt: 0.0,
      camt: halfTaxRupees,
      samt: halfTaxRupees,
      csamt: roundedCsamt,
      igst: 0.0,
      cgst: halfTaxRupees,
      sgst: halfTaxRupees,
      cess: roundedCsamt,
      isIntraState: true,
    };
  } else {
    const rateScaled = BigInt(Math.round(rt * 10000));
    const taxPaise = (pTxval * rateScaled + halfDiv) / div;
    const fullTaxRupees = toRupees(taxPaise);

    return {
      iamt: fullTaxRupees,
      camt: 0.0,
      samt: 0.0,
      csamt: roundedCsamt,
      igst: fullTaxRupees,
      cgst: 0.0,
      sgst: 0.0,
      cess: roundedCsamt,
      isIntraState: false,
    };
  }
}

// =============================================================================
// Schema & Types for Official GSTN GSTR-1 Payload
// =============================================================================

export const gstr1ItemDetSchema = z.object({
  rt: z.number().nonnegative(),
  txval: z.number().nonnegative(),
  iamt: z.number().nonnegative().default(0),
  camt: z.number().nonnegative().default(0),
  samt: z.number().nonnegative().default(0),
  csamt: z.number().nonnegative().default(0),
});

export const gstr1ItemSchema = z.object({
  num: z.number().int().positive(),
  itm_det: gstr1ItemDetSchema,
});

export const gstr1InvoiceSchema = z.object({
  inum: z.string().min(1, 'Invoice number is required'),
  idt: z.string().regex(/^\d{2}-\d{2}-\d{4}$/, 'Invoice date must be DD-MM-YYYY'),
  val: z.number().nonnegative(),
  pos: z.string().length(2, 'Place of supply must be 2 digits'),
  rchrg: z.enum(['Y', 'N']).default('N'),
  inv_typ: z.string().default('R'),
  itms: z.array(gstr1ItemSchema).min(1, 'Invoice must contain at least one item'),
});

export const gstr1B2bGroupSchema = z.object({
  ctin: z.string().length(15, 'Recipient GSTIN must be 15 characters'),
  cflag: z.string().default('N'),
  inv: z.array(gstr1InvoiceSchema).min(1, 'B2B group must contain at least one invoice'),
});

export const gstr1NoteSchema = z.object({
  ntty: z.enum(['C', 'D']).default('C'),
  nt_num: z.string().min(1, 'Note number is required'),
  nt_dt: z.string().regex(/^\d{2}-\d{2}-\d{4}$/, 'Note date must be DD-MM-YYYY'),
  val: z.number().nonnegative(),
  pos: z.string().length(2, 'Place of supply must be 2 digits'),
  rchrg: z.enum(['Y', 'N']).default('N'),
  inv_typ: z.string().default('R'),
  p_gst: z.enum(['Y', 'N']).default('N'),
  ont_num: z.string().optional(),
  ont_dt: z.string().regex(/^\d{2}-\d{2}-\d{4}$/, 'Original note date must be DD-MM-YYYY').optional(),
  itms: z.array(gstr1ItemSchema).min(1, 'Note must contain at least one item'),
});

export const gstr1CdnrGroupSchema = z.object({
  ctin: z.string().length(15, 'Recipient GSTIN must be 15 characters'),
  cflag: z.string().default('N'),
  nt: z.array(gstr1NoteSchema).min(1, 'CDNR group must contain at least one note'),
});

export const GSTR1_MANDATORY_LABEL = 'Preview: test in the official offline tool before use' as const;
export const GSTR1_STRICT_DISCLAIMER =
  'Preview: test in the official offline tool before use. Never claim direct portal acceptance without offline tool validation.' as const;
export const GSTR1_LIABILITY_NOTE =
  'No editable outward liability. Corrections go through a GSTR-1A note.' as const;

export const gstr1PayloadSchema = z.object({
  gstin: z.string().length(15, 'GSTIN must be 15 characters'),
  fp: z.string().regex(/^(0[1-9]|1[0-2])\d{4}$/, 'fp must be MMYYYY'),
  cur_gt: z.number().default(0),
  gt: z.number().default(0),
  version: z.string().default('GSTR1_V1.0'),
  hash: z.string().min(1),
  label: z.literal(GSTR1_MANDATORY_LABEL),
  disclaimer: z.string().min(1),
  liability_note: z.literal(GSTR1_LIABILITY_NOTE),
  b2b: z.array(gstr1B2bGroupSchema),
  cdnr: z.array(gstr1CdnrGroupSchema),
});

export type Gstr1ItemDet = z.infer<typeof gstr1ItemDetSchema>;
export type Gstr1Item = z.infer<typeof gstr1ItemSchema>;
export type Gstr1Invoice = z.infer<typeof gstr1InvoiceSchema>;
export type Gstr1B2bGroup = z.infer<typeof gstr1B2bGroupSchema>;
export type Gstr1Note = z.infer<typeof gstr1NoteSchema>;
export type Gstr1CdnrGroup = z.infer<typeof gstr1CdnrGroupSchema>;
export type Gstr1Payload = z.infer<typeof gstr1PayloadSchema>;

// =============================================================================
// Input Types for Generator
// =============================================================================

export interface Gstr1ItemInput {
  num?: number;
  itm_det: {
    rt: number;
    txval: number;
    iamt?: number;
    camt?: number;
    samt?: number;
    csamt?: number;
  };
}

export interface Gstr1InvoiceInput {
  inum: string;
  idt: string | Date;
  val?: number;
  pos?: string;
  rchrg?: 'Y' | 'N';
  inv_typ?: string;
  ctin?: string;
  buyer_gstin?: string;
  itms?: Gstr1ItemInput[];
  // Convenience line fields if itms not provided:
  taxable_value?: number;
  tax_rate?: number;
  igst?: number;
  cgst?: number;
  sgst?: number;
  cess?: number;
}

export interface Gstr1NoteInput {
  nt_num: string;
  nt_dt: string | Date;
  val?: number;
  ntty?: 'C' | 'D';
  pos?: string;
  rchrg?: 'Y' | 'N';
  inv_typ?: string;
  p_gst?: 'Y' | 'N';
  ont_num?: string;
  ont_dt?: string | Date;
  ctin?: string;
  buyer_gstin?: string;
  itms?: Gstr1ItemInput[];
  // Convenience line fields if itms not provided:
  taxable_value?: number;
  tax_rate?: number;
  igst?: number;
  cgst?: number;
  sgst?: number;
  cess?: number;
}

export interface Gstr1B2bGroupInput {
  ctin: string;
  cflag?: string;
  inv: Array<Gstr1InvoiceInput>;
}

export interface Gstr1CdnrGroupInput {
  ctin: string;
  cflag?: string;
  nt: Array<Gstr1NoteInput>;
}

export interface Gstr1ExportInput {
  gstin: string;
  fp: string; // MMYYYY e.g. "042026"
  cur_gt?: number;
  gt?: number;
  version?: string;
  // Either pre-grouped:
  b2b?: Gstr1B2bGroupInput[];
  cdnr?: Gstr1CdnrGroupInput[];
  // Or flat lists:
  invoices?: Gstr1InvoiceInput[];
  creditNotes?: Gstr1NoteInput[];
}

export interface Gstr1Summary {
  gstin: string;
  fp: string;
  b2bCount: number;
  b2bInvoiceCount: number;
  b2bRecipientCount: number;
  cdnrCount: number;
  cdnrNoteCount: number;
  cdnrRecipientCount: number;
  totalTaxableValue: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  totalCess: number;
  totalValue: number;
  totalInvoiceValue: number;
}

// =============================================================================
// Summary Calculator
// =============================================================================

export function calculateGstr1Summary(payload: Gstr1Payload): Gstr1Summary {
  let b2bInvoiceCount = 0;
  const b2bRecipients = new Set<string>();
  let cdnrNoteCount = 0;
  const cdnrRecipients = new Set<string>();

  const txvalPaiseList: bigint[] = [];
  const cgstPaiseList: bigint[] = [];
  const sgstPaiseList: bigint[] = [];
  const igstPaiseList: bigint[] = [];
  const cessPaiseList: bigint[] = [];
  const totalValPaiseList: bigint[] = [];

  for (const group of payload.b2b) {
    b2bRecipients.add(group.ctin);
    for (const inv of group.inv) {
      b2bInvoiceCount++;
      totalValPaiseList.push(toPaise(inv.val));
      for (const item of inv.itms) {
        txvalPaiseList.push(toPaise(item.itm_det.txval));
        cgstPaiseList.push(toPaise(item.itm_det.camt));
        sgstPaiseList.push(toPaise(item.itm_det.samt));
        igstPaiseList.push(toPaise(item.itm_det.iamt));
        cessPaiseList.push(toPaise(item.itm_det.csamt));
      }
    }
  }

  for (const group of payload.cdnr) {
    cdnrRecipients.add(group.ctin);
    for (const note of group.nt) {
      cdnrNoteCount++;
      totalValPaiseList.push(toPaise(note.val));
      for (const item of note.itms) {
        txvalPaiseList.push(toPaise(item.itm_det.txval));
        cgstPaiseList.push(toPaise(item.itm_det.camt));
        sgstPaiseList.push(toPaise(item.itm_det.samt));
        igstPaiseList.push(toPaise(item.itm_det.iamt));
        cessPaiseList.push(toPaise(item.itm_det.csamt));
      }
    }
  }

  const totalTaxable = toRupees(addPaise(...txvalPaiseList));
  const totalCgst = toRupees(addPaise(...cgstPaiseList));
  const totalSgst = toRupees(addPaise(...sgstPaiseList));
  const totalIgst = toRupees(addPaise(...igstPaiseList));
  const totalCess = toRupees(addPaise(...cessPaiseList));
  const totalVal = toRupees(addPaise(...totalValPaiseList));

  return {
    gstin: payload.gstin,
    fp: payload.fp,
    b2bCount: b2bInvoiceCount,
    b2bInvoiceCount,
    b2bRecipientCount: b2bRecipients.size,
    cdnrCount: cdnrNoteCount,
    cdnrNoteCount,
    cdnrRecipientCount: cdnrRecipients.size,
    totalTaxableValue: totalTaxable,
    totalCgst,
    totalSgst,
    totalIgst,
    totalCess,
    totalValue: totalVal,
    totalInvoiceValue: totalVal,
  };
}

// =============================================================================
// Helper: Build Items for Invoice or Note
// =============================================================================

function buildItems(params: {
  rawItems?: Gstr1ItemInput[];
  taxable_value?: number;
  tax_rate?: number;
  igst?: number;
  cgst?: number;
  sgst?: number;
  cess?: number;
  pos: string;
  supplierGstin: string;
}): Gstr1Item[] {
  const { rawItems, taxable_value, tax_rate, igst, cgst, sgst, cess, pos, supplierGstin } = params;

  if (Array.isArray(rawItems) && rawItems.length > 0) {
    return rawItems.map((item, idx) => {
      const itemDet = item.itm_det;
      const rt = itemDet.rt;

      // Auto-compute tax split if amounts not provided
      const needsSplit =
        itemDet.iamt === undefined &&
        itemDet.camt === undefined &&
        itemDet.samt === undefined;

      const split = needsSplit
        ? computeTaxSplit({
            txval: itemDet.txval,
            rt,
            pos,
            supplierGstin,
            csamt: itemDet.csamt,
          })
        : {
            iamt: roundToTwoDecimals(itemDet.iamt ?? 0),
            camt: roundToTwoDecimals(itemDet.camt ?? 0),
            samt: roundToTwoDecimals(itemDet.samt ?? 0),
            csamt: roundToTwoDecimals(itemDet.csamt ?? 0),
            isIntraState: supplierGstin.slice(0, 2) === pos,
          };

      return {
        num: item.num ?? idx + 1,
        itm_det: {
          rt,
          txval: roundToTwoDecimals(itemDet.txval),
          iamt: split.iamt,
          camt: split.camt,
          samt: split.samt,
          csamt: split.csamt,
        },
      };
    });
  }

  // Single item fallback from flat line fields
  const txval = taxable_value ?? 0;
  const rt = tax_rate ?? 0;

  const hasExplicitTax = igst !== undefined || cgst !== undefined || sgst !== undefined;
  const split = hasExplicitTax
    ? {
        iamt: roundToTwoDecimals(igst ?? 0),
        camt: roundToTwoDecimals(cgst ?? 0),
        samt: roundToTwoDecimals(sgst ?? 0),
        csamt: roundToTwoDecimals(cess ?? 0),
        isIntraState: supplierGstin.slice(0, 2) === pos,
      }
    : computeTaxSplit({
        txval,
        rt,
        pos,
        supplierGstin,
        csamt: cess,
      });

  return [
    {
      num: 1,
      itm_det: {
        rt,
        txval: roundToTwoDecimals(txval),
        iamt: split.iamt,
        camt: split.camt,
        samt: split.samt,
        csamt: split.csamt,
      },
    },
  ];
}

// =============================================================================
// Core Generator Function
// =============================================================================

/**
 * Generates official GSTN-compliant GSTR-1 JSON export payload.
 *
 * @param input Gstr1ExportInput containing taxpayer details, B2B invoices and CDNR notes
 * @returns Object with json string, payloadHash (SHA-256), and statutory summary
 */
export function generateGstr1Json(input: Gstr1ExportInput): {
  json: string;
  payloadHash: string;
  summary: Gstr1Summary;
} {
  const normalizedGstin = input.gstin.trim().toUpperCase();
  const normalizedFp = input.fp.trim();

  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(normalizedGstin)) {
    throw new Error(`Invalid taxpayer GSTIN format: "${normalizedGstin}". Must be 15 characters.`);
  }

  if (!/^(0[1-9]|1[0-2])\d{4}$/.test(normalizedFp)) {
    throw new Error(`Invalid return period (fp): "${normalizedFp}". Must be MMYYYY.`);
  }

  // ---------------------------------------------------------------------------
  // 1. Process B2B Invoices
  // ---------------------------------------------------------------------------
  const b2bGroupMap = new Map<string, { cflag: string; inv: Gstr1Invoice[] }>();

  // Process pre-grouped B2B entries
  if (Array.isArray(input.b2b)) {
    for (const grp of input.b2b) {
      const ctin = grp.ctin.trim().toUpperCase();
      const existing = b2bGroupMap.get(ctin) || { cflag: grp.cflag ?? 'N', inv: [] };

      for (const inv of grp.inv) {
        const pos = (inv.pos || ctin.slice(0, 2)).trim().padStart(2, '0');
        const itms = buildItems({
          rawItems: inv.itms,
          taxable_value: inv.taxable_value,
          tax_rate: inv.tax_rate,
          igst: inv.igst,
          cgst: inv.cgst,
          sgst: inv.sgst,
          cess: inv.cess,
          pos,
          supplierGstin: normalizedGstin,
        });

        // Compute total invoice value from items if not explicitly provided
        const computedValPaise = itms.reduce((acc, it) => {
          const d = it.itm_det;
          return addPaise(
            acc,
            toPaise(d.txval),
            toPaise(d.iamt),
            toPaise(d.camt),
            toPaise(d.samt),
            toPaise(d.csamt)
          );
        }, BigInt(0));

        const val = inv.val !== undefined ? roundToTwoDecimals(inv.val) : toRupees(computedValPaise);

        existing.inv.push({
          inum: inv.inum.trim(),
          idt: formatGstnDate(inv.idt),
          val,
          pos,
          rchrg: inv.rchrg ?? 'N',
          inv_typ: inv.inv_typ ?? 'R',
          itms,
        });
      }

      b2bGroupMap.set(ctin, existing);
    }
  }

  // Process flat invoices
  if (Array.isArray(input.invoices)) {
    for (const inv of input.invoices) {
      const ctin = (inv.ctin || inv.buyer_gstin || '').trim().toUpperCase();
      if (!ctin) {
        throw new Error(`Invoice ${inv.inum} lacks buyer GSTIN (ctin / buyer_gstin)`);
      }

      const existing = b2bGroupMap.get(ctin) || { cflag: 'N', inv: [] };
      const pos = (inv.pos || ctin.slice(0, 2)).trim().padStart(2, '0');
      const itms = buildItems({
        rawItems: inv.itms,
        taxable_value: inv.taxable_value,
        tax_rate: inv.tax_rate,
        igst: inv.igst,
        cgst: inv.cgst,
        sgst: inv.sgst,
        cess: inv.cess,
        pos,
        supplierGstin: normalizedGstin,
      });

      const computedValPaise = itms.reduce((acc, it) => {
        const d = it.itm_det;
        return addPaise(
          acc,
          toPaise(d.txval),
          toPaise(d.iamt),
          toPaise(d.camt),
          toPaise(d.samt),
          toPaise(d.csamt)
        );
      }, BigInt(0));

      const val = inv.val !== undefined ? roundToTwoDecimals(inv.val) : toRupees(computedValPaise);

      existing.inv.push({
        inum: inv.inum.trim(),
        idt: formatGstnDate(inv.idt),
        val,
        pos,
        rchrg: inv.rchrg ?? 'N',
        inv_typ: inv.inv_typ ?? 'R',
        itms,
      });

      b2bGroupMap.set(ctin, existing);
    }
  }

  const b2bPayload: Gstr1B2bGroup[] = Array.from(b2bGroupMap.entries()).map(([ctin, data]) => ({
    ctin,
    cflag: data.cflag,
    inv: data.inv,
  }));

  // ---------------------------------------------------------------------------
  // 2. Process Registered Credit & Debit Notes (CDNR)
  // ---------------------------------------------------------------------------
  const cdnrGroupMap = new Map<string, { cflag: string; nt: Gstr1Note[] }>();

  // Process pre-grouped CDNR entries
  if (Array.isArray(input.cdnr)) {
    for (const grp of input.cdnr) {
      const ctin = grp.ctin.trim().toUpperCase();
      const existing = cdnrGroupMap.get(ctin) || { cflag: grp.cflag ?? 'N', nt: [] };

      for (const note of grp.nt) {
        const pos = (note.pos || ctin.slice(0, 2)).trim().padStart(2, '0');
        const itms = buildItems({
          rawItems: note.itms,
          taxable_value: note.taxable_value,
          tax_rate: note.tax_rate,
          igst: note.igst,
          cgst: note.cgst,
          sgst: note.sgst,
          cess: note.cess,
          pos,
          supplierGstin: normalizedGstin,
        });

        const computedValPaise = itms.reduce((acc, it) => {
          const d = it.itm_det;
          return addPaise(
            acc,
            toPaise(d.txval),
            toPaise(d.iamt),
            toPaise(d.camt),
            toPaise(d.samt),
            toPaise(d.csamt)
          );
        }, BigInt(0));

        const val =
          note.val !== undefined ? roundToTwoDecimals(note.val) : toRupees(computedValPaise);

        const noteObj: Gstr1Note = {
          ntty: note.ntty ?? 'C',
          nt_num: note.nt_num.trim(),
          nt_dt: formatGstnDate(note.nt_dt),
          val,
          pos,
          rchrg: note.rchrg ?? 'N',
          inv_typ: note.inv_typ ?? 'R',
          p_gst: note.p_gst ?? 'N',
          itms,
        };

        if (note.ont_num) {
          noteObj.ont_num = note.ont_num.trim();
        }
        if (note.ont_dt) {
          noteObj.ont_dt = formatGstnDate(note.ont_dt);
        }

        existing.nt.push(noteObj);
      }

      cdnrGroupMap.set(ctin, existing);
    }
  }

  // Process flat credit notes
  if (Array.isArray(input.creditNotes)) {
    for (const note of input.creditNotes) {
      const ctin = (note.ctin || note.buyer_gstin || '').trim().toUpperCase();
      if (!ctin) {
        throw new Error(`Note ${note.nt_num} lacks buyer GSTIN (ctin / buyer_gstin)`);
      }

      const existing = cdnrGroupMap.get(ctin) || { cflag: 'N', nt: [] };
      const pos = (note.pos || ctin.slice(0, 2)).trim().padStart(2, '0');
      const itms = buildItems({
        rawItems: note.itms,
        taxable_value: note.taxable_value,
        tax_rate: note.tax_rate,
        igst: note.igst,
        cgst: note.cgst,
        sgst: note.sgst,
        cess: note.cess,
        pos,
        supplierGstin: normalizedGstin,
      });

      const computedValPaise = itms.reduce((acc, it) => {
        const d = it.itm_det;
        return addPaise(
          acc,
          toPaise(d.txval),
          toPaise(d.iamt),
          toPaise(d.camt),
          toPaise(d.samt),
          toPaise(d.csamt)
        );
      }, BigInt(0));

      const val =
        note.val !== undefined ? roundToTwoDecimals(note.val) : toRupees(computedValPaise);

      const noteObj: Gstr1Note = {
        ntty: note.ntty ?? 'C',
        nt_num: note.nt_num.trim(),
        nt_dt: formatGstnDate(note.nt_dt),
        val,
        pos,
        rchrg: note.rchrg ?? 'N',
        inv_typ: note.inv_typ ?? 'R',
        p_gst: note.p_gst ?? 'N',
        itms,
      };

      if (note.ont_num) {
        noteObj.ont_num = note.ont_num.trim();
      }
      if (note.ont_dt) {
        noteObj.ont_dt = formatGstnDate(note.ont_dt);
      }

      existing.nt.push(noteObj);
      cdnrGroupMap.set(ctin, existing);
    }
  }

  const cdnrPayload: Gstr1CdnrGroup[] = Array.from(cdnrGroupMap.entries()).map(([ctin, data]) => ({
    ctin,
    cflag: data.cflag,
    nt: data.nt,
  }));

  // ---------------------------------------------------------------------------
  // 3. Assemble Canonical Payload with Mandatory Labels & Disclaimers
  // ---------------------------------------------------------------------------

  // Compute deterministic content hash for internal validation
  const canonicalData = JSON.stringify({
    gstin: normalizedGstin,
    fp: normalizedFp,
    b2b: b2bPayload,
    cdnr: cdnrPayload,
  });
  const internalHash = createHash('sha256').update(canonicalData, 'utf8').digest('hex');

  const payload: Gstr1Payload = {
    gstin: normalizedGstin,
    fp: normalizedFp,
    cur_gt: roundToTwoDecimals(input.cur_gt ?? 0.0),
    gt: roundToTwoDecimals(input.gt ?? 0.0),
    version: input.version ?? 'GSTR1_V1.0',
    hash: internalHash,
    label: GSTR1_MANDATORY_LABEL,
    disclaimer: GSTR1_STRICT_DISCLAIMER,
    liability_note: GSTR1_LIABILITY_NOTE,
    b2b: b2bPayload,
    cdnr: cdnrPayload,
  };

  // Validate payload against strict Zod contract
  gstr1PayloadSchema.parse(payload);

  const json = JSON.stringify(payload, null, 2);
  const payloadHash = createHash('sha256').update(json, 'utf8').digest('hex');
  const summary = calculateGstr1Summary(payload);

  return {
    json,
    payloadHash,
    summary,
  };
}
