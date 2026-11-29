/**
 * Zod validation schemas for purchase bill review and exception management.
 */

import { z } from 'zod';

/**
 * Validates 4-8 digit HSN/SAC code (or null/empty).
 */
export const hsnCodeSchema = z
  .string()
  .trim()
  .refine((val) => val === '' || /^[0-9]{4,8}$/.test(val), {
    message: 'HSN code must be 4 to 8 numeric digits',
  })
  .nullable()
  .optional();

/**
 * Validates line item edits submitted by an accountant.
 */
export const lineItemEditSchema = z.object({
  id: z.string().uuid().optional(),
  line_no: z.number().int().positive('Line number must be a positive integer'),
  description: z.string().trim().min(1, 'Description is required'),
  hsn_code: hsnCodeSchema,
  quantity: z.number().nullable().optional(),
  unit: z.string().trim().max(32, 'Unit cannot exceed 32 characters').nullable().optional(),
  unit_price: z.number().nullable().optional(),
  taxable_value: z.number(),
  gst_rate: z.number(),
  cgst_amount: z.number().nullable().optional(),
  sgst_amount: z.number().nullable().optional(),
  igst_amount: z.number().nullable().optional(),
  cess_amount: z.number().nullable().optional(),
  total_amount: z.number(),
});

/**
 * Validates header and line item patch for saving edits on an invoice.
 */
export const invoiceEditPatchSchema = z.object({
  supplier_name: z.string().trim().nullable().optional(),
  supplier_gstin: z.string().trim().nullable().optional(),
  supplier_id: z.string().uuid('Invalid supplier ID').nullable().optional(),
  invoice_no: z.string().trim().min(1, 'Invoice number cannot be empty').optional(),
  invoice_date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invoice date must be in YYYY-MM-DD format')
    .optional(),
  place_of_supply: z
    .string()
    .trim()
    .regex(/^\d{2}$/, 'Place of supply must be a 2-digit state code')
    .optional(),
  taxable_value: z.number().optional(),
  cgst: z.number().optional(),
  sgst: z.number().optional(),
  igst: z.number().optional(),
  cess: z.number().optional(),
  round_off: z.number().optional(),
  total: z.number().optional(),
  line_items: z.array(lineItemEditSchema).optional(),
});

/**
 * Validates input for saving edits on an invoice.
 */
export const saveEditsInputSchema = z.object({
  invoiceId: z.string().uuid('Invalid invoice ID'),
  patch: invoiceEditPatchSchema,
  expectedVersion: z.number().int().positive('Expected version must be a positive integer'),
});

/**
 * Validates input for approving an invoice.
 */
export const approveInvoiceInputSchema = z.object({
  invoiceId: z.string().uuid('Invalid invoice ID'),
  expectedVersion: z.number().int().positive('Expected version must be a positive integer'),
});

/**
 * Validates input for rejecting an invoice under optimistic locking.
 */
export const rejectInvoiceInputSchema = z.object({
  invoiceId: z.string().uuid('Invalid invoice ID'),
  reason: z.string().trim().min(1, 'Rejection reason is required'),
  expectedVersion: z.number().int().positive('Expected version must be a positive integer'),
});

/**
 * Validates input for linking a client-owner replacement photo upload and optional note.
 */
export const ownerResendInputSchema = z.object({
  clientId: z.string().uuid('Invalid client ID'),
  originalDocumentId: z.string().uuid('Invalid original document ID'),
  replacementDocumentId: z.string().uuid('Invalid replacement document ID'),
  ownerNote: z
    .string()
    .trim()
    .max(1000, 'Message for accountant cannot exceed 1000 characters')
    .nullable()
    .optional(),
});

/**
 * Validates input for clean batch approval.
 */
export const batchApproveInputSchema = z.object({
  clientId: z.string().uuid('Invalid client ID'),
  invoiceIds: z.array(z.string().uuid('Invalid invoice ID')).optional(),
  limit: z
    .number()
    .int()
    .positive('Limit must be a positive integer')
    .max(50, 'Batch approval limit cannot exceed 50')
    .default(50),
});

export type LineItemEditSchema = z.infer<typeof lineItemEditSchema>;
export type InvoiceEditPatchSchema = z.infer<typeof invoiceEditPatchSchema>;
export type SaveEditsInputSchema = z.infer<typeof saveEditsInputSchema>;
export type ApproveInvoiceInputSchema = z.infer<typeof approveInvoiceInputSchema>;
export type RejectInvoiceInputSchema = z.infer<typeof rejectInvoiceInputSchema>;
export type BatchApproveInputSchema = z.infer<typeof batchApproveInputSchema>;
export type OwnerResendInputSchema = z.infer<typeof ownerResendInputSchema>;
