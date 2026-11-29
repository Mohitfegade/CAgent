/**
 * Server-side revalidation utility for invoice human edits.
 *
 * Rules & Invariants:
 * - Pure deterministic revalidation utility. Never trust client-submitted validation flags or confidence scores.
 * - Re-runs statutory GST and arithmetic validators from `@/lib/extraction/validate`.
 * - Re-calculates composite confidence using `@/lib/extraction/confidence`.
 * - Detects OCR look-alike errors in supplier GSTIN using `suggestGstinRepair`.
 * - Routes status to 'draft' only if confidence >= ACCEPT_CONFIDENCE (0.92) AND zero critical flags.
 */

import type { ValidationFlag, ExtractedInvoiceRaw, ExtractedLineItemRaw } from '@/lib/extraction/types';
import { ACCEPT_CONFIDENCE } from '@/lib/extraction/thresholds';
import { validateInvoice, hasCriticalFlags } from '@/lib/extraction/validate';
import { calculateOverallConfidence } from '@/lib/extraction/confidence';
import {
  parseIndianNumber,
  suggestGstinRepair,
} from '@/lib/extraction/normalize';

export interface RevalidateInput {
  invoice: {
    invoice_no: string;
    invoice_date: string;
    place_of_supply: string;
    supplier_gstin?: string | null;
    buyer_gstin?: string | null;
    taxable_value: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    round_off: number;
    total: number;
    is_tax_invoice?: boolean;
    is_bill_of_supply?: boolean;
    is_credit_note?: boolean;
  };
  line_items?: Array<{
    line_no: number;
    description: string;
    hsn_code?: string | null;
    quantity?: number | null;
    unit_price?: number | null;
    taxable_value: number;
    gst_rate: number;
    cgst_amount?: number | null;
    sgst_amount?: number | null;
    igst_amount?: number | null;
    cess_amount?: number | null;
    total_amount: number;
  }>;
  clientContext?: {
    gstin?: string;
    constitution?: string;
  };
  knownSuppliers?: string[];
  options?: {
    currentDate?: Date | string;
  };
}

export interface RevalidateOutput {
  flags: ValidationFlag[];
  confidence: number;
  status: 'draft' | 'needs_review';
  hasCriticalFlags: boolean;
  gstinRepair?: {
    original: string;
    suggested: string;
  } | null;
}

/**
 * Revalidates an invoice and its line items following client edits.
 * Always executes statutory and arithmetic checks server-side without relying on client assertions.
 */
export function revalidateInvoiceEdits(input: RevalidateInput): RevalidateOutput {
  const inv = input.invoice;
  const supplierGstinRaw = inv.supplier_gstin ? String(inv.supplier_gstin).trim() : '';

  // 1. Check if supplier GSTIN needs OCR repair
  let gstinRepair: { original: string; suggested: string } | null = null;
  if (supplierGstinRaw.length > 0) {
    const repairResult = suggestGstinRepair(supplierGstinRaw, input.knownSuppliers);
    if (
      repairResult.repaired &&
      repairResult.repairedGstin &&
      repairResult.repairedGstin.toUpperCase() !== supplierGstinRaw.toUpperCase()
    ) {
      gstinRepair = {
        original: supplierGstinRaw,
        suggested: repairResult.repairedGstin,
      };
    }
  }

  // 2. Normalize numeric and key values for server validation
  const taxableValue = parseIndianNumber(inv.taxable_value);
  const cgst = parseIndianNumber(inv.cgst);
  const sgst = parseIndianNumber(inv.sgst);
  const igst = parseIndianNumber(inv.igst);
  const cess = parseIndianNumber(inv.cess);
  const roundOff = parseIndianNumber(inv.round_off);
  const total = parseIndianNumber(inv.total);

  const normalizedInvoice = {
    ...inv,
    taxable_value: taxableValue,
    cgst,
    sgst,
    igst,
    cess,
    round_off: roundOff,
    total,
  };

  const normalizedLines = input.line_items?.map((item) => ({
    ...item,
    taxable_value: parseIndianNumber(item.taxable_value),
    gst_rate: parseIndianNumber(item.gst_rate),
    cgst_amount: item.cgst_amount !== undefined && item.cgst_amount !== null ? parseIndianNumber(item.cgst_amount) : item.cgst_amount,
    sgst_amount: item.sgst_amount !== undefined && item.sgst_amount !== null ? parseIndianNumber(item.sgst_amount) : item.sgst_amount,
    igst_amount: item.igst_amount !== undefined && item.igst_amount !== null ? parseIndianNumber(item.igst_amount) : item.igst_amount,
    cess_amount: item.cess_amount !== undefined && item.cess_amount !== null ? parseIndianNumber(item.cess_amount) : item.cess_amount,
    total_amount: parseIndianNumber(item.total_amount),
  }));

  // 3. Re-run statutory, arithmetic, and consistency validators
  const flags = validateInvoice(normalizedInvoice, normalizedLines, {
    clientContext: input.clientContext,
    currentDate: input.options?.currentDate,
  });

  // 4. Construct raw representation with full base confidence (1.0) for verified/submitted fields
  // so calculateOverallConfidence applies deterministic penalties based on actual validation flags.
  const hasSupplierGstin = Boolean(supplierGstinRaw);
  const hasInvoiceNo = Boolean(inv.invoice_no && String(inv.invoice_no).trim().length > 0);
  const hasInvoiceDate = Boolean(inv.invoice_date && String(inv.invoice_date).trim().length > 0);
  const hasTaxable = inv.taxable_value !== undefined && inv.taxable_value !== null;
  const hasTotal = inv.total !== undefined && inv.total !== null;

  const rawLineItems: ExtractedLineItemRaw[] = (normalizedLines && normalizedLines.length > 0)
    ? normalizedLines.map((line) => ({
        item_description: { value: line.description, confidence: 1.0 },
        taxable_value: { value: line.taxable_value, confidence: 1.0 },
        gst_rate: { value: line.gst_rate, confidence: 1.0 },
        total_amount: { value: line.total_amount, confidence: 1.0 },
        hsn_code: line.hsn_code ? { value: line.hsn_code, confidence: 1.0 } : undefined,
        quantity: line.quantity !== undefined && line.quantity !== null ? { value: line.quantity, confidence: 1.0 } : undefined,
        unit_price: line.unit_price !== undefined && line.unit_price !== null ? { value: line.unit_price, confidence: 1.0 } : undefined,
        cgst_amount: line.cgst_amount !== undefined && line.cgst_amount !== null ? { value: line.cgst_amount, confidence: 1.0 } : undefined,
        sgst_amount: line.sgst_amount !== undefined && line.sgst_amount !== null ? { value: line.sgst_amount, confidence: 1.0 } : undefined,
        igst_amount: line.igst_amount !== undefined && line.igst_amount !== null ? { value: line.igst_amount, confidence: 1.0 } : undefined,
        cess_amount: line.cess_amount !== undefined && line.cess_amount !== null ? { value: line.cess_amount, confidence: 1.0 } : undefined,
      }))
    : [
        {
          item_description: { value: 'Summary item', confidence: 1.0 },
          taxable_value: { value: taxableValue, confidence: 1.0 },
          gst_rate: { value: 0, confidence: 1.0 },
          total_amount: { value: total, confidence: 1.0 },
        },
      ];

  const rawForConfidence: ExtractedInvoiceRaw = {
    supplier_gstin: {
      value: inv.supplier_gstin ?? null,
      confidence: hasSupplierGstin ? 1.0 : 0.0,
    },
    invoice_no: {
      value: inv.invoice_no ?? null,
      confidence: hasInvoiceNo ? 1.0 : 0.0,
    },
    invoice_date: {
      value: inv.invoice_date ?? null,
      confidence: hasInvoiceDate ? 1.0 : 0.0,
    },
    taxable_value: {
      value: taxableValue,
      confidence: hasTaxable ? 1.0 : 0.0,
    },
    total: {
      value: total,
      confidence: hasTotal ? 1.0 : 0.0,
    },
    line_items: rawLineItems,
  };

  // 5. Compute overall confidence with penalties
  const confidence = calculateOverallConfidence(rawForConfidence, flags);

  // 6. Check critical flags and determine workflow status
  const critical = hasCriticalFlags(flags);
  const status: 'draft' | 'needs_review' =
    confidence >= ACCEPT_CONFIDENCE && !critical ? 'draft' : 'needs_review';

  return {
    flags,
    confidence,
    status,
    hasCriticalFlags: critical,
    gstinRepair,
  };
}
