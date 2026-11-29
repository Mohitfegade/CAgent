'use server';

import { createServerClient } from '@/lib/supabase/server';
import { requireFirmRole, requireClientAccess } from '@/lib/auth/roles';
import { ACCEPT_CONFIDENCE } from '@/lib/extraction/thresholds';
import { normalizeInvoiceNo } from '@/lib/gstr2b/normalize';
import { revalidateInvoiceEdits } from '@/lib/review/revalidate';
import {
  saveEditsInputSchema,
  approveInvoiceInputSchema,
  rejectInvoiceInputSchema,
  batchApproveInputSchema,
  ownerResendInputSchema,
} from '@/lib/review/schema';
import type {
  SaveEditsResult,
  ApproveResult,
  RejectResult,
  BatchApproveResult,
  OwnerResendInput,
  OwnerResendResult,
} from '@/lib/review/types';
import type { Database } from '@/lib/database.types';

/**
 * Extended database schema including Migration 150 & 177 Review columns and RPCs.
 * Does NOT declare non-existent columns such as invoices.overall_confidence.
 */
type ReviewDatabase = Database & {
  public: Database['public'] & {
    Tables: Database['public']['Tables'] & {
      invoices: {
        Row: Database['public']['Tables']['invoices']['Row'] & {
          version?: number;
          flags?: unknown;
        };
        Insert: Database['public']['Tables']['invoices']['Insert'] & {
          version?: number;
          flags?: unknown;
        };
        Update: Database['public']['Tables']['invoices']['Update'] & {
          version?: number;
          flags?: unknown;
        };
        Relationships: Database['public']['Tables']['invoices']['Relationships'];
      };
      documents: {
        Row: Database['public']['Tables']['documents']['Row'] & {
          extract_error?: string | null;
          owner_note?: string | null;
        };
        Insert: Database['public']['Tables']['documents']['Insert'] & {
          extract_error?: string | null;
          owner_note?: string | null;
        };
        Update: Database['public']['Tables']['documents']['Update'] & {
          extract_error?: string | null;
          owner_note?: string | null;
        };
        Relationships: Database['public']['Tables']['documents']['Relationships'];
      };
    };
    Functions: Database['public']['Functions'] & {
      approve_invoice: {
        Args: { p_invoice_id: string; p_expected_version: number };
        Returns: { success: boolean; invoice_id: string; version: number; status: string };
      };
      reject_invoice: {
        Args: { p_invoice_id: string; p_reason: string; p_expected_version: number };
        Returns: { success: boolean; invoice_id: string; version: number; status: string };
      };
      save_invoice_edits: {
        Args: { p_invoice_id: string; p_patch: unknown; p_expected_version: number };
        Returns: {
          success: boolean;
          invoice_id: string;
          version: number;
          status?: string;
          supplier_id?: string | null;
        };
      };
      complete_owner_photo_resend: {
        Args: {
          p_client_id: string;
          p_original_document_id: string;
          p_replacement_document_id: string;
          p_owner_note: string | null;
        };
        Returns: {
          success: boolean;
          original_document_id: string;
          replacement_document_id: string;
          owner_note: string | null;
        };
      };
    };
  };
};

/**
 * Checks whether an error is a Next.js navigation redirect exception.
 */
function isRedirectError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'digest' in error &&
    typeof (error as { digest?: unknown }).digest === 'string' &&
    ((error as { digest: string }).digest.startsWith('NEXT_REDIRECT') || false)
  );
}

/**
 * Safely revalidates Next.js cache paths when inside request context.
 */
async function safeRevalidatePath(path: string): Promise<void> {
  try {
    const { revalidatePath } = await import('next/cache');
    revalidatePath(path);
  } catch {
    // Outside Next.js request context (e.g. unit/integration tests)
  }
}

/**
 * Parses flags column safely from array or JSON string.
 */
function parseFlags(raw: unknown): Array<{ severity?: string; code?: string }> {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Extracts a numeric confidence score in [0, 1] from an extraction_fields row.
 */
function parseFieldConfidence(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 && raw <= 1 ? raw : null;
  }
  if (typeof raw === 'string' && raw.trim() !== '') {
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 && n <= 1 ? n : null;
  }
  return null;
}

/**
 * Computes composite confidence from actual extraction_fields.confidence rows.
 * Returns null when no valid extraction fields exist (never fabricates defaults).
 */
function computeConfidenceFromExtractionFields(confidences: number[]): number | null {
  if (confidences.length === 0) return null;
  const mean = confidences.reduce((sum, c) => sum + c, 0) / confidences.length;
  return Math.round(mean * 1000) / 1000;
}

/**
 * Saves human edits for an invoice, revalidating statutory flags and confidence server-side.
 * Enforces optimistic locking with expectedVersion.
 *
 * @param invoiceId - UUID of the invoice being edited
 * @param patch - Header and line item edits
 * @param expectedVersion - Expected current concurrency version in database
 */
export async function saveEdits(
  invoiceId: string,
  patch: unknown,
  expectedVersion: number
): Promise<SaveEditsResult> {
  try {
    // 1. Enforce firm staff authentication
    const session = await requireFirmRole('staff');

    // 2. Validate input schemas
    const parsedInput = saveEditsInputSchema.safeParse({
      invoiceId,
      patch,
      expectedVersion,
    });
    if (!parsedInput.success) {
      return {
        success: false,
        error: parsedInput.error.issues[0]?.message || 'Invalid edit payload',
      };
    }

    const validPatch = parsedInput.data.patch;
    const supabase = await createServerClient<ReviewDatabase>();

    // 3. Query existing invoice to merge and build revalidation context
    const { data: existingInv, error: invFetchErr } = await supabase
      .from('invoices')
      .select(
        'id, firm_id, client_id, document_id, invoice_no, invoice_date, place_of_supply, taxable_value, cgst, sgst, igst, cess, round_off, total, status, version, supplier_id'
      )
      .eq('id', invoiceId)
      .is('deleted_at', null)
      .maybeSingle();

    if (invFetchErr) {
      return {
        success: false,
        error: invFetchErr.message || 'Failed to load invoice for editing',
      };
    }

    const inv = existingInv as (Record<string, unknown> & {
      id: string;
      firm_id?: string;
      client_id?: string;
      document_id?: string | null;
      invoice_no?: string;
      invoice_date?: string;
      place_of_supply?: string;
      taxable_value?: number;
      cgst?: number;
      sgst?: number;
      igst?: number;
      cess?: number;
      round_off?: number;
      total?: number;
      status?: string;
      version?: number;
      supplier_id?: string | null;
    }) | null;

    // Check firm isolation if invoice exists
    if (inv && inv.firm_id && session.firm && inv.firm_id !== session.firm.id) {
      return {
        success: false,
        error: 'Access denied: Invoice belongs to a different firm',
      };
    }

    // 4. Retrieve client statutory context (GSTIN, constitution) and existing supplier GSTIN if needed
    let clientGstin: string | undefined;
    let clientConstitution: string | undefined;
    if (inv?.client_id) {
      const { data: client } = await supabase
        .from('clients')
        .select('gstin, constitution')
        .eq('id', inv.client_id)
        .maybeSingle();
      const c = client as { gstin?: string; constitution?: string } | null;
      clientGstin = c?.gstin;
      clientConstitution = c?.constitution;
    }

    let resolvedSupplierGstin: string | null =
      validPatch.supplier_gstin !== undefined ? validPatch.supplier_gstin : null;
    if (validPatch.supplier_gstin === undefined && inv?.supplier_id) {
      const { data: supplierRow } = await supabase
        .from('suppliers')
        .select('gstin')
        .eq('id', String(inv.supplier_id))
        .is('deleted_at', null)
        .maybeSingle();
      const s = supplierRow as { gstin?: string | null } | null;
      if (typeof s?.gstin === 'string' && s.gstin.trim().length > 0) {
        resolvedSupplierGstin = s.gstin.trim().toUpperCase();
      }
    }

    // 5. Query existing lines if patch does not provide new line items
    let lineItems = validPatch.line_items?.map((item) => ({
      ...item,
      unit: item.unit && item.unit.trim() ? item.unit.trim() : 'NOS',
    }));

    if (!lineItems && inv) {
      const { data: existingLines } = await supabase
        .from('invoice_lines')
        .select(
          'id, line_no, description, hsn, qty, unit, unit_price, taxable_value, tax_rate, cgst, sgst, igst, cess'
        )
        .eq('invoice_id', invoiceId)
        .is('deleted_at', null)
        .order('line_no', { ascending: true });

      const rawLines = (existingLines || []) as Array<Record<string, unknown>>;
      if (rawLines.length > 0) {
        lineItems = rawLines.map((l) => {
          const taxable = Number(l.taxable_value ?? 0);
          const cgst = Number(l.cgst ?? 0);
          const sgst = Number(l.sgst ?? 0);
          const igst = Number(l.igst ?? 0);
          const cess = Number(l.cess ?? 0);
          const rawUnit = typeof l.unit === 'string' ? l.unit.trim() : '';
          return {
            id: typeof l.id === 'string' ? l.id : undefined,
            line_no: Number(l.line_no ?? 1),
            description: String(l.description ?? ''),
            hsn_code: l.hsn ? String(l.hsn) : null,
            quantity: l.qty !== null && l.qty !== undefined ? Number(l.qty) : null,
            unit: rawUnit || 'NOS',
            unit_price: l.unit_price !== null && l.unit_price !== undefined ? Number(l.unit_price) : null,
            taxable_value: taxable,
            gst_rate: Number(l.tax_rate ?? 0),
            cgst_amount: cgst,
            sgst_amount: sgst,
            igst_amount: igst,
            cess_amount: cess,
            total_amount: taxable + cgst + sgst + igst + cess,
          };
        });
      }
    }

    // 6. Merge patch with existing invoice for server revalidation
    const resolvedBuyerGstin: string | null =
      typeof (validPatch as { buyer_gstin?: unknown }).buyer_gstin === 'string'
        ? (validPatch as { buyer_gstin: string }).buyer_gstin
        : (clientGstin ??
          (typeof (inv as Record<string, unknown> | null)?.buyer_gstin === 'string'
            ? (inv as Record<string, string>).buyer_gstin
            : null));

    const mergedInvoice = {
      invoice_no: validPatch.invoice_no ?? inv?.invoice_no ?? 'INV',
      invoice_date: validPatch.invoice_date ?? inv?.invoice_date ?? new Date().toISOString().slice(0, 10),
      place_of_supply: validPatch.place_of_supply ?? inv?.place_of_supply ?? '27',
      supplier_gstin: resolvedSupplierGstin,
      buyer_gstin: resolvedBuyerGstin,
      taxable_value: validPatch.taxable_value ?? Number(inv?.taxable_value ?? 0),
      cgst: validPatch.cgst ?? Number(inv?.cgst ?? 0),
      sgst: validPatch.sgst ?? Number(inv?.sgst ?? 0),
      igst: validPatch.igst ?? Number(inv?.igst ?? 0),
      cess: validPatch.cess ?? Number(inv?.cess ?? 0),
      round_off: validPatch.round_off ?? Number(inv?.round_off ?? 0),
      total: validPatch.total ?? Number(inv?.total ?? 0),
    };

    // 7. Execute server-side revalidation (never trust client flags)
    const reval = revalidateInvoiceEdits({
      invoice: mergedInvoice,
      line_items: lineItems,
      clientContext: {
        gstin: clientGstin,
        constitution: clientConstitution,
      },
    });

    const freshFlags = reval.flags;
    const newConfidence = reval.confidence;
    const newStatus = reval.status; // 'draft' | 'needs_review'
    const normalizedInvoiceNo = normalizeInvoiceNo(mergedInvoice.invoice_no);

    const rpcPatch: Record<string, unknown> = {
      ...validPatch,
      ...(normalizedInvoiceNo ? { invoice_no_norm: normalizedInvoiceNo } : {}),
      ...(lineItems ? { line_items: lineItems } : {}),
      flags: freshFlags,
      status: newStatus,
    };

    // 8. Invoke save_invoice_edits RPC (strictly fail-closed on RPC error; no fallback .update())
    const { data: rpcData, error: rpcErr } = await supabase.rpc('save_invoice_edits', {
      p_invoice_id: invoiceId,
      p_patch: rpcPatch as import('@/lib/database.types').Json,
      p_expected_version: expectedVersion,
    });

    if (rpcErr) {
      const rpcMsg = rpcErr.message || 'Failed to save invoice edits';
      if (rpcMsg.includes('OPTIMISTIC_LOCK_CONFLICT')) {
        return {
          success: false,
          conflict: true,
          error: 'OPTIMISTIC_LOCK_CONFLICT',
        };
      }
      return {
        success: false,
        error: rpcMsg,
      };
    }

    const newVersion =
      rpcData && typeof rpcData === 'object' && 'version' in rpcData && typeof (rpcData as { version?: unknown }).version === 'number'
        ? Number((rpcData as { version: number }).version)
        : expectedVersion + 1;

    // 9. Revalidate cache paths
    const clientId = inv?.client_id;
    if (clientId) {
      await safeRevalidatePath(`/app/clients/${clientId}/bills`);
      const docId = inv?.document_id || invoiceId;
      await safeRevalidatePath(`/app/clients/${clientId}/bills/${docId}`);
    }

    return {
      success: true,
      version: newVersion,
      flags: freshFlags,
      confidence: newConfidence,
    };
  } catch (error: unknown) {
    if (isRedirectError(error)) throw error;
    const message = error instanceof Error ? error.message : 'Failed to save invoice edits';
    if (message.includes('OPTIMISTIC_LOCK_CONFLICT')) {
      return { success: false, conflict: true, error: 'OPTIMISTIC_LOCK_CONFLICT' };
    }
    return { success: false, error: message };
  }
}

/**
 * Approves a purchase bill and updates its status to 'approved' and itc_state to 'pending'.
 * Enforces optimistic locking with expectedVersion.
 *
 * @param invoiceId - UUID of the invoice to approve
 * @param expectedVersion - Expected current concurrency version in database
 */
export async function approve(
  invoiceId: string,
  expectedVersion: number
): Promise<ApproveResult> {
  try {
    // 1. Enforce firm staff authentication
    const session = await requireFirmRole('staff');

    // 2. Validate input schema
    const parsed = approveInvoiceInputSchema.safeParse({ invoiceId, expectedVersion });
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid approve input',
      };
    }

    const supabase = await createServerClient<ReviewDatabase>();

    // Query invoice for context and isolation check
    const { data: invRow, error: invFetchErr } = await supabase
      .from('invoices')
      .select('id, firm_id, client_id, document_id, version')
      .eq('id', invoiceId)
      .is('deleted_at', null)
      .maybeSingle();

    if (invFetchErr) {
      return {
        success: false,
        error: invFetchErr.message || 'Failed to load invoice for approval',
      };
    }

    const inv = invRow as {
      id: string;
      firm_id?: string;
      client_id?: string;
      document_id?: string | null;
      version?: number;
    } | null;

    if (inv && inv.firm_id && session.firm && inv.firm_id !== session.firm.id) {
      return {
        success: false,
        error: 'Access denied: Invoice belongs to a different firm',
      };
    }

    // 3. Invoke approve_invoice RPC (strictly fail-closed; no fallback .update())
    const { data: rpcData, error: rpcErr } = await supabase.rpc('approve_invoice', {
      p_invoice_id: invoiceId,
      p_expected_version: expectedVersion,
    });

    if (rpcErr) {
      const rpcMsg = rpcErr.message || 'Failed to approve invoice';
      if (rpcMsg.includes('OPTIMISTIC_LOCK_CONFLICT')) {
        return {
          success: false,
          conflict: true,
          error: 'OPTIMISTIC_LOCK_CONFLICT',
        };
      }
      return {
        success: false,
        error: rpcMsg,
      };
    }

    const newVersion =
      rpcData && typeof rpcData === 'object' && 'version' in rpcData && typeof (rpcData as { version?: unknown }).version === 'number'
        ? Number((rpcData as { version: number }).version)
        : undefined;

    // 4. Revalidate cache paths
    const clientId = inv?.client_id;
    if (clientId) {
      await safeRevalidatePath(`/app/clients/${clientId}/bills`);
      const docId = inv?.document_id || invoiceId;
      await safeRevalidatePath(`/app/clients/${clientId}/bills/${docId}`);
    }

    return {
      success: true,
      status: 'approved',
      ...(newVersion !== undefined ? { version: newVersion } : {}),
    };
  } catch (error: unknown) {
    if (isRedirectError(error)) throw error;
    const message = error instanceof Error ? error.message : 'Failed to approve invoice';
    if (message.includes('OPTIMISTIC_LOCK_CONFLICT')) {
      return { success: false, conflict: true, error: 'OPTIMISTIC_LOCK_CONFLICT' };
    }
    return { success: false, error: message };
  }
}

/**
 * Rejects a purchase bill under optimistic locking, storing the rejection reason / owner note.
 * Updates invoice status to 'rejected' and document status to 'failed'.
 *
 * @param invoiceId - UUID of the invoice to reject
 * @param reason - Accountant explanation for rejection
 * @param expectedVersion - Expected current concurrency version in database
 */
export async function reject(
  invoiceId: string,
  reason: string,
  expectedVersion: number
): Promise<RejectResult> {
  try {
    // 1. Enforce firm staff authentication
    const session = await requireFirmRole('staff');

    // 2. Validate input schema (including positive integer expectedVersion)
    const parsed = rejectInvoiceInputSchema.safeParse({
      invoiceId,
      reason,
      expectedVersion,
    });
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid rejection input',
      };
    }

    const cleanReason = parsed.data.reason;
    const cleanExpectedVersion = parsed.data.expectedVersion;
    const supabase = await createServerClient<ReviewDatabase>();

    // Query invoice for context and isolation check
    const { data: invRow, error: invFetchErr } = await supabase
      .from('invoices')
      .select('id, firm_id, client_id, document_id, version')
      .eq('id', invoiceId)
      .is('deleted_at', null)
      .maybeSingle();

    if (invFetchErr) {
      return {
        success: false,
        error: invFetchErr.message || 'Failed to load invoice for rejection',
      };
    }

    const inv = invRow as {
      id: string;
      firm_id?: string;
      client_id?: string;
      document_id?: string | null;
      version?: number;
    } | null;

    if (inv && inv.firm_id && session.firm && inv.firm_id !== session.firm.id) {
      return {
        success: false,
        error: 'Access denied: Invoice belongs to a different firm',
      };
    }

    // 3. Invoke reject_invoice RPC with p_expected_version (no fallback .update())
    const { data: rpcData, error: rpcErr } = await supabase.rpc('reject_invoice', {
      p_invoice_id: invoiceId,
      p_reason: cleanReason,
      p_expected_version: cleanExpectedVersion,
    });

    if (rpcErr) {
      const rpcMsg = rpcErr.message || 'Failed to reject invoice';
      if (rpcMsg.includes('OPTIMISTIC_LOCK_CONFLICT')) {
        return {
          success: false,
          conflict: true,
          error: 'OPTIMISTIC_LOCK_CONFLICT',
        };
      }
      return {
        success: false,
        error: rpcMsg,
      };
    }

    const newVersion =
      rpcData && typeof rpcData === 'object' && 'version' in rpcData && typeof (rpcData as { version?: unknown }).version === 'number'
        ? Number((rpcData as { version: number }).version)
        : undefined;

    // 4. Revalidate cache paths
    const clientId = inv?.client_id;
    if (clientId) {
      await safeRevalidatePath(`/app/clients/${clientId}/bills`);
      const docId = inv?.document_id || invoiceId;
      await safeRevalidatePath(`/app/clients/${clientId}/bills/${docId}`);
    }

    return {
      success: true,
      status: 'rejected',
      ...(newVersion !== undefined ? { version: newVersion } : {}),
    };
  } catch (error: unknown) {
    if (isRedirectError(error)) throw error;
    const message = error instanceof Error ? error.message : 'Failed to reject invoice';
    if (message.includes('OPTIMISTIC_LOCK_CONFLICT')) {
      return { success: false, conflict: true, error: 'OPTIMISTIC_LOCK_CONFLICT' };
    }
    return { success: false, error: message };
  }
}

/**
 * Batch-approves clean invoices for an SME client in one click.
 * Strictly filters invoices to ensure:
 * 1. Status is 'draft' or 'needs_review'.
 * 2. 0 critical flags and 0 warning flags.
 * 3. Actual extraction_fields rows exist AND mean confidence >= ACCEPT_CONFIDENCE (0.92).
 * Hard capped at 50 invoices per batch.
 *
 * @param clientId - UUID of the client
 * @param limit - Maximum number of invoices to approve (default: 50, max: 50)
 */
export async function approveCleanBatch(
  clientId: string,
  limit = 50
): Promise<BatchApproveResult> {
  try {
    // 1. Enforce firm staff authentication
    const session = await requireFirmRole('staff');

    // 2. Validate input and enforce cap at 50
    const effectiveLimit = Math.min(typeof limit === 'number' && limit > 0 ? limit : 50, 50);
    const parsed = batchApproveInputSchema.safeParse({
      clientId,
      limit: effectiveLimit,
    });
    if (!parsed.success) {
      return {
        success: false,
        count: 0,
        approvedIds: [],
        error: parsed.error.issues[0]?.message || 'Invalid batch approve input',
      };
    }

    const supabase = await createServerClient<ReviewDatabase>();

    // 3. Query candidate invoices (without non-existent overall_confidence column)
    const { data: rawCandidates, error: fetchErr } = await supabase
      .from('invoices')
      .select('id, firm_id, client_id, document_id, version, status, flags, created_at')
      .eq('client_id', clientId)
      .eq('firm_id', session.firm.id)
      .in('status', ['draft', 'needs_review'])
      .is('deleted_at', null)
      .order('created_at', { ascending: true });

    if (fetchErr) {
      return {
        success: false,
        count: 0,
        approvedIds: [],
        error: fetchErr.message,
      };
    }

    const candidates = ((rawCandidates as unknown) || []) as Array<{
      id: string;
      firm_id?: string;
      client_id?: string;
      document_id?: string | null;
      version?: number;
      status?: string;
      flags?: unknown;
    }>;

    if (candidates.length === 0) {
      await safeRevalidatePath(`/app/clients/${clientId}/bills`);
      return {
        success: true,
        count: 0,
        approvedIds: [],
      };
    }

    // 4. Query extraction_fields for candidate invoices to compute real confidence
    const candidateInvoiceIds = candidates.map((c) => c.id);
    const { data: fieldsByInvoice, error: fieldsByInvErr } = await supabase
      .from('extraction_fields')
      .select('invoice_id, document_id, confidence')
      .in('invoice_id', candidateInvoiceIds)
      .is('deleted_at', null);

    if (fieldsByInvErr) {
      return {
        success: false,
        count: 0,
        approvedIds: [],
        error: fieldsByInvErr.message,
      };
    }

    const confByInvoice = new Map<string, number[]>();
    const confByDocument = new Map<string, number[]>();

    for (const row of ((fieldsByInvoice as unknown) || []) as Array<{
      invoice_id?: string | null;
      document_id?: string | null;
      confidence?: unknown;
    }>) {
      const conf = parseFieldConfidence(row.confidence);
      if (conf === null) continue;

      if (typeof row.invoice_id === 'string' && row.invoice_id) {
        const arr = confByInvoice.get(row.invoice_id) ?? [];
        arr.push(conf);
        confByInvoice.set(row.invoice_id, arr);
      }
      if (typeof row.document_id === 'string' && row.document_id) {
        const arr = confByDocument.get(row.document_id) ?? [];
        arr.push(conf);
        confByDocument.set(row.document_id, arr);
      }
    }

    // For candidates with no extraction_fields keyed by invoice_id, check by document_id
    const missingDocIds = Array.from(
      new Set(
        candidates
          .filter((c) => !confByInvoice.has(c.id) && typeof c.document_id === 'string' && c.document_id)
          .map((c) => c.document_id as string)
          .filter((docId) => !confByDocument.has(docId))
      )
    );

    if (missingDocIds.length > 0) {
      const { data: fieldsByDoc, error: fieldsByDocErr } = await supabase
        .from('extraction_fields')
        .select('invoice_id, document_id, confidence')
        .in('document_id', missingDocIds)
        .is('deleted_at', null);

      if (fieldsByDocErr) {
        return {
          success: false,
          count: 0,
          approvedIds: [],
          error: fieldsByDocErr.message,
        };
      }

      for (const row of ((fieldsByDoc as unknown) || []) as Array<{
        invoice_id?: string | null;
        document_id?: string | null;
        confidence?: unknown;
      }>) {
        const conf = parseFieldConfidence(row.confidence);
        if (conf === null) continue;
        if (typeof row.document_id === 'string' && row.document_id) {
          const arr = confByDocument.get(row.document_id) ?? [];
          arr.push(conf);
          confByDocument.set(row.document_id, arr);
        }
      }
    }

    // 5. Filter candidate invoices strictly:
    // - 0 critical flags and 0 warning flags
    // - extraction_fields rows exist (no fabricated defaults)
    // - computed confidence >= ACCEPT_CONFIDENCE (0.92)
    const cleanInvoices = candidates
      .filter((inv) => {
        const flags = parseFlags(inv.flags);
        const hasWarningOrCritical = flags.some(
          (f) => f && (f.severity === 'critical' || f.severity === 'warning')
        );
        if (hasWarningOrCritical) return false;

        const invConfs = confByInvoice.get(inv.id);
        const docConfs =
          !invConfs && typeof inv.document_id === 'string' && inv.document_id
            ? confByDocument.get(inv.document_id)
            : undefined;
        const confidences = invConfs ?? docConfs ?? [];
        const compositeConfidence = computeConfidenceFromExtractionFields(confidences);

        if (compositeConfidence === null) return false;
        return compositeConfidence >= ACCEPT_CONFIDENCE;
      })
      .slice(0, effectiveLimit);

    // 6. Approve each clean invoice via approve_invoice RPC (no fallback .update())
    const approvedIds: string[] = [];
    const rpcErrors: string[] = [];

    for (const inv of cleanInvoices) {
      const curVersion = typeof inv.version === 'number' ? inv.version : 1;

      const { error: rpcErr } = await supabase.rpc('approve_invoice', {
        p_invoice_id: inv.id,
        p_expected_version: curVersion,
      });

      if (!rpcErr) {
        approvedIds.push(inv.id);
      } else {
        rpcErrors.push(rpcErr.message || 'Failed to approve invoice');
      }
    }

    if (cleanInvoices.length > 0 && approvedIds.length === 0 && rpcErrors.length > 0) {
      return {
        success: false,
        count: 0,
        approvedIds: [],
        error: rpcErrors[0],
      };
    }

    // 7. Revalidate cache paths
    await safeRevalidatePath(`/app/clients/${clientId}/bills`);

    return {
      success: true,
      count: approvedIds.length,
      approvedIds,
    };
  } catch (error: unknown) {
    if (isRedirectError(error)) throw error;
    const message = error instanceof Error ? error.message : 'Failed to approve clean batch';
    return {
      success: false,
      count: 0,
      approvedIds: [],
      error: message,
    };
  }
}

/**
 * Links a client owner's confirmed replacement photo upload to the original
 * rejected/failed document, saving any optional ownerNote onto the replacement
 * document and soft-deleting the superseded failed document.
 */
export async function completeOwnerPhotoResend(
  input: OwnerResendInput
): Promise<OwnerResendResult> {
  try {
    const parsed = ownerResendInputSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid photo resend input',
      };
    }

    const { clientId, originalDocumentId, replacementDocumentId, ownerNote } = parsed.data;
    if (originalDocumentId === replacementDocumentId) {
      return {
        success: false,
        error: 'Replacement document must differ from original document',
      };
    }

    await requireClientAccess(clientId);

    const cleanNote = ownerNote && ownerNote.trim().length > 0 ? ownerNote.trim() : null;
    const supabase = await createServerClient<ReviewDatabase>();

    const { error: rpcErr } = await supabase.rpc('complete_owner_photo_resend', {
      p_client_id: clientId,
      p_original_document_id: originalDocumentId,
      p_replacement_document_id: replacementDocumentId,
      p_owner_note: cleanNote,
    });

    if (rpcErr) {
      return {
        success: false,
        error: rpcErr.message || 'Failed to link replacement bill and message',
      };
    }

    await safeRevalidatePath('/portal/bills');
    await safeRevalidatePath(`/app/clients/${clientId}/bills`);

    return {
      success: true,
      originalDocumentId,
      replacementDocumentId,
      ownerNote: cleanNote,
    };
  } catch (error: unknown) {
    if (isRedirectError(error)) throw error;
    const message =
      error instanceof Error ? error.message : 'Failed to link replacement bill';
    return {
      success: false,
      error: message,
    };
  }
}
