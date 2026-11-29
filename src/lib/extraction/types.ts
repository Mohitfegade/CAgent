import { z } from 'zod';

// ============================================================================
// Fixed Statutory & Integrity Validation Flag Codes
// ============================================================================

export const VALIDATION_FLAG_CODES = [
  'supplier_gstin_missing',
  'supplier_gstin_invalid',
  'buyer_gstin_missing',
  'buyer_gstin_mismatch',
  'state_tax_type_mismatch',
  'entity_type_mismatch',
  'invoice_no_missing',
  'date_missing',
  'date_unreadable',
  'date_in_future',
  'date_very_old',
  'line_math_mismatch',
  'totals_mismatch',
  'grand_total_mismatch',
  'unusual_tax_rate',
  'hsn_missing',
  'not_a_tax_invoice',
  'possible_duplicate',
  'low_confidence',
  'illegible',
  'multipage_truncated',
  'sole_proprietor_data',
] as const;

export type ValidationFlagCode = (typeof VALIDATION_FLAG_CODES)[number];

export const validationFlagCodeSchema = z.enum(VALIDATION_FLAG_CODES);

export const flagSeveritySchema = z.enum(['critical', 'warning', 'info']);
export type FlagSeverity = z.infer<typeof flagSeveritySchema>;

export const validationFlagSchema = z.object({
  code: validationFlagCodeSchema,
  severity: flagSeveritySchema,
  field: z.string().optional(),
  message: z.string().min(1),
  expected: z.union([z.string(), z.number()]).nullable().optional(),
  actual: z.union([z.string(), z.number()]).nullable().optional(),
});
export type ValidationFlag = z.infer<typeof validationFlagSchema>;

// ============================================================================
// Raw Extracted Field with Confidence & Visual Evidence
// ============================================================================

export interface BoundingBox2D {
  x: number;
  y: number;
  w: number;
  h: number;
  page?: number;
}

export interface FieldWithEvidence<T> {
  value: T;
  confidence: number; // 0.000 to 1.000
  evidence_text?: string | null;
  bbox?: BoundingBox2D | null;
}

export interface ExtractedLineItemRaw {
  item_description: FieldWithEvidence<string>;
  hsn_code?: FieldWithEvidence<string | null>;
  quantity?: FieldWithEvidence<number | null>;
  unit_price?: FieldWithEvidence<number | null>;
  taxable_value: FieldWithEvidence<number>;
  gst_rate: FieldWithEvidence<number>; // e.g. 18
  cgst_amount?: FieldWithEvidence<number | null>;
  sgst_amount?: FieldWithEvidence<number | null>;
  igst_amount?: FieldWithEvidence<number | null>;
  cess_amount?: FieldWithEvidence<number | null>;
  total_amount: FieldWithEvidence<number>;
}

export interface ExtractedInvoiceRaw {
  supplier_name?: FieldWithEvidence<string | null>;
  supplier_gstin?: FieldWithEvidence<string | null>;
  supplier_address?: FieldWithEvidence<string | null>;
  buyer_name?: FieldWithEvidence<string | null>;
  buyer_gstin?: FieldWithEvidence<string | null>;
  invoice_no?: FieldWithEvidence<string | null>;
  invoice_date?: FieldWithEvidence<string | null>; // raw or normalized string
  place_of_supply?: FieldWithEvidence<string | null>; // 2 digit state code
  is_tax_invoice?: FieldWithEvidence<boolean>;
  is_bill_of_supply?: FieldWithEvidence<boolean>;
  is_credit_note?: FieldWithEvidence<boolean>;
  taxable_value?: FieldWithEvidence<number | null>;
  cgst?: FieldWithEvidence<number | null>;
  sgst?: FieldWithEvidence<number | null>;
  igst?: FieldWithEvidence<number | null>;
  cess?: FieldWithEvidence<number | null>;
  round_off?: FieldWithEvidence<number | null>;
  total?: FieldWithEvidence<number | null>;
  line_items: ExtractedLineItemRaw[];
  raw_text_summary?: string;
}

export interface ExtractedInvoice extends ExtractedInvoiceRaw {
  low_confidence: boolean;
  confidence: number;
  extraction_method: string;
  flags: ValidationFlag[];
  needs_review?: boolean;
}

// ============================================================================
// Normalized & Validated Atomic Persist Payload
// ============================================================================

export interface PersistSupplierPayload {
  name: string;
  gstin?: string | null;
}

export interface PersistInvoicePayload {
  invoice_no: string;
  invoice_no_norm: string;
  invoice_date: string; // YYYY-MM-DD
  place_of_supply: string; // 2-digit state code
  taxable_value: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  round_off: number;
  total: number;
  is_credit_note?: boolean;
  period_fp: string; // MMYYYY
  status: 'draft' | 'needs_review';
  flags: ValidationFlag[];
}

export interface PersistLineItemPayload {
  line_number: number;
  description: string;
  hsn_code?: string | null;
  quantity?: number | null;
  unit_price?: number | null;
  taxable_value: number;
  tax_rate: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  total: number;
}

export interface PersistFieldRecordPayload {
  field_path: string;
  ai_initial_value: string | null;
  confidence: number;
  evidence_text?: string | null;
  bbox?: BoundingBox2D | null;
  model_version: string;
}

export interface PersistPayload {
  document_id: string;
  firm_id: string;
  client_id: string;
  supplier: PersistSupplierPayload;
  invoice: PersistInvoicePayload;
  lines: PersistLineItemPayload[];
  fields: PersistFieldRecordPayload[];
  overall_confidence: number;
  flags: ValidationFlag[];
  duplicate_document_id?: string | null;
}
