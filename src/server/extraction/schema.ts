import 'server-only';

import { z } from 'zod';
import type { ExtractedInvoiceRaw } from '@/lib/extraction/types';

/**
 * 2D normalized bounding box schema.
 */
export const boundingBoxSchema = z.object({
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
  page: z.number().int().positive().optional(),
});

/**
 * Wraps a value schema in confidence and evidence metadata.
 * Tolerates both direct primitives and { value, confidence, evidence_text, bbox } objects.
 */
export function fieldWithEvidenceSchema<T extends z.ZodTypeAny>(valueSchema: T) {
  const directObjSchema = z.object({
    value: valueSchema,
    confidence: z.coerce.number().min(0).max(1).default(1),
    evidence_text: z.string().nullable().optional(),
    bbox: boundingBoxSchema.nullable().optional(),
  });

  return z.preprocess((input) => {
    if (input === undefined) return undefined;
    if (input === null) {
      return { value: null, confidence: 0 };
    }
    if (typeof input === 'object' && !Array.isArray(input) && 'value' in input) {
      return input;
    }
    return {
      value: input,
      confidence: 1,
    };
  }, directObjSchema);
}

/**
 * Schema validating 2-digit Indian State Place of Supply code (e.g. '27', '07').
 */
export const placeOfSupplyCodeSchema = z
  .string()
  .nullable()
  .transform((val) => {
    if (val === null) return null;
    const trimmed = val.trim();
    const match = trimmed.match(/^([0-9]{2})\b/);
    return match ? match[1] : trimmed;
  })
  .refine((val) => val === null || /^[0-9]{2}$/.test(val), {
    message: 'place_of_supply must be a 2-digit state code (01-38, 97, 99) or null',
  });

/**
 * Strict schema for an itemized line item extracted from the document.
 */
export const extractedLineItemRawSchema = z.preprocess(
  (input) => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return input;
    const raw = input as Record<string, unknown>;
    return {
      ...raw,
      item_description: raw.item_description ?? raw.description,
      description: raw.description ?? raw.item_description,
      hsn_code: raw.hsn_code ?? raw.hsn,
      hsn: raw.hsn ?? raw.hsn_code,
      quantity: raw.quantity ?? raw.qty,
      unit_price: raw.unit_price ?? raw.rate,
      taxable_value: raw.taxable_value ?? raw.taxable_amount,
      gst_rate: raw.gst_rate ?? raw.tax_rate,
      cgst_amount: raw.cgst_amount ?? raw.cgst,
      cgst: raw.cgst ?? raw.cgst_amount,
      sgst_amount: raw.sgst_amount ?? raw.sgst,
      sgst: raw.sgst ?? raw.sgst_amount,
      igst_amount: raw.igst_amount ?? raw.igst,
      igst: raw.igst ?? raw.igst_amount,
      cess_amount: raw.cess_amount ?? raw.cess,
      cess: raw.cess ?? raw.cess_amount,
      total_amount: raw.total_amount ?? raw.total,
      total: raw.total ?? raw.total_amount,
    };
  },
  z.object({
    item_description: fieldWithEvidenceSchema(z.string().min(1, 'Item description is required')),
    description: fieldWithEvidenceSchema(z.string().min(1)).optional(),
    hsn_code: fieldWithEvidenceSchema(z.string().nullable()).optional(),
    hsn: fieldWithEvidenceSchema(z.string().nullable()).optional(),
    quantity: fieldWithEvidenceSchema(z.number().nullable()).optional(),
    unit_price: fieldWithEvidenceSchema(z.number().nullable()).optional(),
    taxable_value: fieldWithEvidenceSchema(z.number()),
    gst_rate: fieldWithEvidenceSchema(z.number()),
    cgst_amount: fieldWithEvidenceSchema(z.number().nullable()).optional(),
    cgst: fieldWithEvidenceSchema(z.number().nullable()).optional(),
    sgst_amount: fieldWithEvidenceSchema(z.number().nullable()).optional(),
    sgst: fieldWithEvidenceSchema(z.number().nullable()).optional(),
    igst_amount: fieldWithEvidenceSchema(z.number().nullable()).optional(),
    igst: fieldWithEvidenceSchema(z.number().nullable()).optional(),
    cess_amount: fieldWithEvidenceSchema(z.number().nullable()).optional(),
    cess: fieldWithEvidenceSchema(z.number().nullable()).optional(),
    total_amount: fieldWithEvidenceSchema(z.number()),
    total: fieldWithEvidenceSchema(z.number()).optional(),
  })
);

/**
 * Strict schema for the complete raw model output JSON.
 */
export const extractedInvoiceRawSchema = z.preprocess(
  (input) => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return input;
    const raw = input as Record<string, unknown>;
    return {
      ...raw,
      invoice_no: raw.invoice_no ?? raw.invoice_number,
      invoice_date: raw.invoice_date ?? raw.date,
      supplier_gstin: raw.supplier_gstin ?? raw.seller_gstin,
    };
  },
  z.object({
    supplier_name: fieldWithEvidenceSchema(z.string().nullable()).optional(),
    supplier_gstin: fieldWithEvidenceSchema(z.string().nullable()).optional(),
    supplier_address: fieldWithEvidenceSchema(z.string().nullable()).optional(),
    buyer_name: fieldWithEvidenceSchema(z.string().nullable()).optional(),
    buyer_gstin: fieldWithEvidenceSchema(z.string().nullable()).optional(),
    invoice_no: fieldWithEvidenceSchema(z.string().nullable()).optional(),
    invoice_date: fieldWithEvidenceSchema(z.string().nullable()).optional(),
    place_of_supply: fieldWithEvidenceSchema(placeOfSupplyCodeSchema).optional(),
    is_tax_invoice: fieldWithEvidenceSchema(z.boolean()).optional(),
    is_bill_of_supply: fieldWithEvidenceSchema(z.boolean()).optional(),
    is_credit_note: fieldWithEvidenceSchema(z.boolean()).optional(),
    taxable_value: fieldWithEvidenceSchema(z.number().nullable()).optional(),
    cgst: fieldWithEvidenceSchema(z.number().nullable()).optional(),
    sgst: fieldWithEvidenceSchema(z.number().nullable()).optional(),
    igst: fieldWithEvidenceSchema(z.number().nullable()).optional(),
    cess: fieldWithEvidenceSchema(z.number().nullable()).optional(),
    round_off: fieldWithEvidenceSchema(z.number().nullable()).optional(),
    total: fieldWithEvidenceSchema(z.number().nullable()).optional(),
    line_items: z.array(extractedLineItemRawSchema, {
      message: 'line_items array is required',
    }),
    raw_text_summary: z.string().optional(),
  })
);

export type ExtractedInvoiceRawSchemaType = z.infer<typeof extractedInvoiceRawSchema>;
export type ExtractedLineItemRawSchemaType = z.infer<typeof extractedLineItemRawSchema>;

// Static check verifying that our schema type conforms to ExtractedInvoiceRaw
const _conformanceCheck: ExtractedInvoiceRaw = {} as ExtractedInvoiceRawSchemaType;
void _conformanceCheck;
