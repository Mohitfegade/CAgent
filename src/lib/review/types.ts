/**
 * Pure shared types for purchase bill review and exception management.
 * Free of server-only or runtime dependencies for safe import in client, server, and test contexts.
 */

import type { ValidationFlag } from '@/lib/extraction/types';

/**
 * Line item input for accountant edits.
 */
export interface LineItemEditInput {
  id?: string;
  line_no: number;
  description: string;
  hsn_code?: string | null;
  quantity?: number | null;
  unit?: string | null;
  unit_price?: number | null;
  taxable_value: number;
  gst_rate: number;
  cgst_amount?: number | null;
  sgst_amount?: number | null;
  igst_amount?: number | null;
  cess_amount?: number | null;
  total_amount: number;
}

/**
 * Header and line item patch for saving edits on an invoice.
 */
export interface InvoiceEditPatch {
  supplier_name?: string | null;
  supplier_gstin?: string | null;
  supplier_id?: string | null;
  invoice_no?: string;
  invoice_date?: string; // YYYY-MM-DD
  place_of_supply?: string; // 2 digit code
  taxable_value?: number;
  cgst?: number;
  sgst?: number;
  igst?: number;
  cess?: number;
  round_off?: number;
  total?: number;
  line_items?: LineItemEditInput[];
}

/**
 * Input arguments for approving an invoice.
 */
export interface ApproveInvoiceInput {
  invoiceId: string;
  expectedVersion: number;
}

/**
 * Input arguments for rejecting an invoice.
 */
export interface RejectInvoiceInput {
  invoiceId: string;
  reason: string;
  expectedVersion: number;
}

/**
 * Input arguments for linking a client-owner replacement upload and note.
 */
export interface OwnerResendInput {
  clientId: string;
  originalDocumentId: string;
  replacementDocumentId: string;
  ownerNote?: string | null;
}

/**
 * Result payload returned from recording a client-owner replacement photo upload.
 */
export interface OwnerResendResult {
  success: boolean;
  originalDocumentId?: string;
  replacementDocumentId?: string;
  ownerNote?: string | null;
  error?: string;
}

/**
 * Input arguments for batch approval of clean invoices.
 */
export interface BatchApproveInput {
  clientId: string;
  invoiceIds?: string[];
  limit?: number;
}

/**
 * Result payload returned from saving invoice edits.
 */
export interface SaveEditsResult {
  success: boolean;
  version?: number;
  flags?: ValidationFlag[];
  confidence?: number;
  error?: string;
  conflict?: boolean;
}

/**
 * Result payload returned from approving an invoice.
 */
export interface ApproveResult {
  success: boolean;
  status?: 'approved';
  version?: number;
  error?: string;
  conflict?: boolean;
}

/**
 * Result payload returned from rejecting an invoice.
 */
export interface RejectResult {
  success: boolean;
  status?: 'rejected';
  version?: number;
  error?: string;
  conflict?: boolean;
}

/**
 * Shared generic review action result.
 */
export interface ReviewActionResult {
  success: boolean;
  version?: number;
  status?: 'draft' | 'needs_review' | 'approved' | 'rejected';
  flags?: ValidationFlag[];
  confidence?: number;
  error?: string;
  conflict?: boolean;
}

/**
 * Result payload for clean batch approvals.
 */
export interface BatchApproveResult {
  success: boolean;
  count: number;
  approvedIds: string[];
  error?: string;
}
