import type { SupabaseClient } from '@supabase/supabase-js';
import { createServerClient } from '@/lib/supabase/server';
import { withDemoTimeout } from '@/lib/auth/dev-mock';
import { checkIsDemoMode } from '@/lib/env';
import type { Database, Tables } from '@/lib/database.types';
import type {
  DocumentFilters,
  DocumentListItem,
  DocumentStatusCounts,
  PaginatedDocuments,
} from './types';
import { PREVIEW_URL_EXPIRY_SECONDS, STORAGE_BUCKET } from './limits';
import type { ValidationFlag } from '@/lib/extraction/types';

export const DEFAULT_PAGE_SIZE = 20;

export type DocumentRow = Tables<'documents'>;

/**
 * Enriched document list item including extracted invoice metadata
 * for bills table display.
 */
export interface EnrichedDocumentListItem extends DocumentListItem {
  invoiceNo?: string | null;
  invoiceDate?: string | null;
  total?: number | null;
  supplierName?: string | null;
  flagsCount?: number;
}

/**
 * Full details of a bill for the read-only extraction inspection view.
 */
export interface BillDetailData {
  document: EnrichedDocumentListItem;
  previewUrl: string | null;
  invoice: {
    id: string;
    invoiceNo: string;
    invoiceDate: string;
    placeOfSupply: string;
    taxableValue: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    roundOff: number;
    total: number;
    status: string;
    itcState: string;
    periodFp: string;
    flags: ValidationFlag[];
  } | null;
  supplier: {
    id?: string;
    name: string;
    gstin?: string | null;
    address?: string | null;
  } | null;
  lineItems: Array<{
    id?: string;
    lineNo: number;
    description: string;
    hsn?: string | null;
    qty: number;
    unit: string;
    unitPrice: number;
    taxableValue: number;
    taxRate: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    total: number;
  }>;
  fields: Array<{
    fieldPath: string;
    aiInitialValue: string | null;
    confidence: number;
    bbox?: { x: number; y: number; w: number; h: number; page?: number } | null;
    finalValue: string | null;
  }>;
  overallConfidence: number | null;
}

/**
 * Maps a raw Supabase database row from the `documents` table
 * to the UI-facing `DocumentListItem` model.
 */
export function mapRowToDocumentListItem(row: DocumentRow): EnrichedDocumentListItem {
  return {
    id: row.id,
    firmId: row.firm_id,
    clientId: row.client_id,
    kind: row.kind,
    storagePath: row.storage_path,
    originalName: row.original_name,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    status: row.status,
    uploadedBy: row.uploaded_by ?? null,
    periodFp: row.period_fp ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    flagsCount: 0,
  };
}

/**
 * 1. listDocuments
 * Queries active documents (`deleted_at is null`) for a client.
 *
 * - Session authentication: works for firm staff or client owner via Supabase RLS.
 * - Filter by clientId and deleted_at is null.
 * - Filter by status if provided and !== 'all'.
 * - Filter by periodFp if provided and !== 'all'.
 * - Order by created_at desc.
 * - Supports pagination (default pageSize = 20, page = Math.max(1, filters.page ?? 1)).
 * - Returns PaginatedDocuments { items, total, page, pageSize, totalPages }.
 */
export async function listDocuments(
  clientId: string,
  filters: DocumentFilters = {},
  client?: SupabaseClient<Database>
): Promise<PaginatedDocuments> {
  const page = Math.max(1, Number.isFinite(filters.page) ? Math.floor(filters.page!) : 1);
  const pageSize =
    filters.pageSize && Number.isFinite(filters.pageSize) && filters.pageSize > 0
      ? Math.floor(filters.pageSize)
      : DEFAULT_PAGE_SIZE;

  const emptyResult: PaginatedDocuments = {
    items: [],
    total: 0,
    page,
    pageSize,
    totalPages: 0,
  };

  if (!clientId || typeof clientId !== 'string' || clientId.trim() === '') {
    return emptyResult;
  }

  if (!client) {
    let hasAuthCookie = false;
    try {
      const { cookies } = await import('next/headers');
      const cookieStore = await cookies();
      hasAuthCookie = cookieStore.getAll().some((c) =>
        c.name.startsWith('sb-') && c.name.includes('-auth-token')
      );
    } catch {
      // outside request context
    }
    if (!hasAuthCookie) {
      return emptyResult;
    }
  }

  const runListQuery = async (): Promise<PaginatedDocuments> => {
    try {
      const supabase = client ?? (await createServerClient<Database>());
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;

      let query = supabase
        .from('documents')
        .select('*', { count: 'exact' })
        .eq('client_id', clientId.trim())
        .is('deleted_at', null);

      if (filters.status && filters.status !== 'all') {
        query = query.eq('status', filters.status);
      }

      if (filters.periodFp && filters.periodFp !== 'all') {
        query = query.eq('period_fp', filters.periodFp);
      }

      query = query.order('created_at', { ascending: false });
      query = query.range(from, to);

      const { data, count, error } = await query;

      if (error) {
        if (!client) {
          return emptyResult;
        }
        throw error;
      }

      const total = count ?? 0;
      const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);
      const items: EnrichedDocumentListItem[] = (data ?? []).map(mapRowToDocumentListItem);

      if (items.length > 0) {
        try {
          const docIds = items.map((it) => it.id);
          const untyped = supabase as unknown as {
            from: (table: string) => {
              select: (cols: string) => {
                in: (col: string, values: string[]) => {
                  is: (col: string, val: null) => Promise<{
                    data: Array<{
                      id: string;
                      document_id: string | null;
                      invoice_no?: string | null;
                      invoice_date?: string | null;
                      total?: number | string | null;
                      flags?: unknown;
                      supplier?: { name?: string | null } | null;
                    }> | null;
                  }>;
                };
              };
            };
          };

          const { data: invoicesData } = await untyped
            .from('invoices')
            .select('id, document_id, invoice_no, invoice_date, total, flags, supplier:suppliers(name)')
            .in('document_id', docIds)
            .is('deleted_at', null);

          if (Array.isArray(invoicesData)) {
            const invoiceByDocId = new Map<
              string,
              {
                id: string;
                document_id: string | null;
                invoice_no?: string | null;
                invoice_date?: string | null;
                total?: number | string | null;
                flags?: unknown;
                supplier?: { name?: string | null } | null;
              }
            >();
            for (const inv of invoicesData) {
              if (inv.document_id && !invoiceByDocId.has(inv.document_id)) {
                invoiceByDocId.set(inv.document_id, inv);
              }
            }

            for (const item of items) {
              const inv = invoiceByDocId.get(item.id);
              if (inv) {
                item.invoiceNo = inv.invoice_no ?? null;
                item.invoiceDate = inv.invoice_date ?? null;
                item.total =
                  typeof inv.total === 'number'
                    ? inv.total
                    : inv.total
                      ? Number(inv.total)
                      : null;
                item.supplierName = inv.supplier?.name ?? null;
                item.flagsCount = Array.isArray(inv.flags) ? inv.flags.length : 0;
              } else {
                item.flagsCount = 0;
              }
            }
          }
        } catch {
          // Fallback for mocks or testing environments without invoices table
        }
      }

      return {
        items,
        total,
        page,
        pageSize,
        totalPages,
      };
    } catch (err) {
      if (!client) {
        return emptyResult;
      }
      throw err;
    }
  };

  if (!client && checkIsDemoMode()) {
    return withDemoTimeout(runListQuery(), emptyResult, 1500);
  }

  return runListQuery();
}

/**
 * 2. getDocument
 * Looks up a single document by ID where deleted_at is null.
 * Respects RLS (works for firm staff or client owner).
 *
 * Returns DocumentListItem or null if not found or unauthorized.
 */
export async function getDocument(
  documentId: string,
  client?: SupabaseClient<Database>
): Promise<DocumentListItem | null> {
  if (!documentId || typeof documentId !== 'string' || documentId.trim() === '') {
    return null;
  }

  const supabase = client ?? (await createServerClient<Database>());

  const { data, error } = await supabase
    .from('documents')
    .select('*')
    .eq('id', documentId.trim())
    .is('deleted_at', null)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  return mapRowToDocumentListItem(data);
}

/**
 * 3. createPreviewUrl
 * Creates a 5-minute signed URL using supabase.storage.from('documents').createSignedUrl(storagePath, 300).
 *
 * Returns signedUrl string or null on error.
 */
export async function createPreviewUrl(
  storagePath: string,
  client?: SupabaseClient<Database>
): Promise<string | null> {
  if (!storagePath || typeof storagePath !== 'string' || storagePath.trim() === '') {
    return null;
  }

  if (!client) {
    let hasAuthCookie = false;
    try {
      const { cookies } = await import('next/headers');
      const cookieStore = await cookies();
      hasAuthCookie = cookieStore.getAll().some((c) =>
        c.name.startsWith('sb-') && c.name.includes('-auth-token')
      );
    } catch {
      // outside request context
    }
    if (!hasAuthCookie) {
      return null;
    }
  }

  try {
    const supabase = client ?? (await createServerClient<Database>());
    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .createSignedUrl(storagePath.trim(), PREVIEW_URL_EXPIRY_SECONDS);

    if (error || !data?.signedUrl) {
      return null;
    }

    return data.signedUrl;
  } catch {
    return null;
  }
}

/**
 * 4. getDocumentStatusCounts
 * Aggregates count of active documents for this client grouped by status
 * (uploaded, queued, processing, needs_review, done, failed).
 *
 * Returns DocumentStatusCounts.
 */
export async function getDocumentStatusCounts(
  clientId: string,
  client?: SupabaseClient<Database>
): Promise<DocumentStatusCounts> {
  const counts: DocumentStatusCounts = {
    total: 0,
    uploaded: 0,
    queued: 0,
    processing: 0,
    needsReview: 0,
    done: 0,
    failed: 0,
  };

  if (!clientId || typeof clientId !== 'string' || clientId.trim() === '') {
    return counts;
  }

  if (!client) {
    let hasAuthCookie = false;
    try {
      const { cookies } = await import('next/headers');
      const cookieStore = await cookies();
      hasAuthCookie = cookieStore.getAll().some((c) =>
        c.name.startsWith('sb-') && c.name.includes('-auth-token')
      );
    } catch {
      // outside request context
    }
    if (!hasAuthCookie) {
      return counts;
    }
  }

  const runCountsQuery = async (): Promise<DocumentStatusCounts> => {
    try {
      const supabase = client ?? (await createServerClient<Database>());

      const { data, error } = await supabase
        .from('documents')
        .select('status')
        .eq('client_id', clientId.trim())
        .is('deleted_at', null);

      if (error) {
        if (!client) {
          return counts;
        }
        throw error;
      }

      if (data) {
        for (const row of data) {
          counts.total += 1;
          switch (row.status) {
            case 'uploaded':
              counts.uploaded += 1;
              break;
            case 'queued':
              counts.queued += 1;
              break;
            case 'processing':
              counts.processing += 1;
              break;
            case 'needs_review':
              counts.needsReview += 1;
              break;
            case 'done':
              counts.done += 1;
              break;
            case 'failed':
              counts.failed += 1;
              break;
          }
        }
      }

      return counts;
    } catch (err) {
      if (!client) {
        return counts;
      }
      throw err;
    }
  };

  if (!client && checkIsDemoMode()) {
    return withDemoTimeout(runCountsQuery(), counts, 1500);
  }

  return runCountsQuery();
}

/**
 * 5. getBillDetail
 * Fetches the document, signed preview URL, extracted invoice, supplier,
 * line items, extraction fields, and composite confidence score for the read-only bill detail page.
 */
export async function getBillDetail(
  documentId: string,
  client?: SupabaseClient<Database>
): Promise<BillDetailData | null> {
  if (!documentId || typeof documentId !== 'string' || documentId.trim() === '') {
    return null;
  }

  const runBillDetailQuery = async (): Promise<BillDetailData | null> => {
    const supabase = client ?? (await createServerClient<Database>());

    // 1. Fetch document record
    const { data: docData, error: docError } = await supabase
      .from('documents')
      .select('*')
      .eq('id', documentId.trim())
      .is('deleted_at', null)
      .maybeSingle();

    if (docError || !docData) {
      return null;
    }

    const document = mapRowToDocumentListItem(docData);

    // 2. Generate signed preview URL (5-minute expiry)
    let previewUrl: string | null = null;
    try {
      previewUrl = await createPreviewUrl(docData.storage_path, supabase);
    } catch {
      previewUrl = null;
    }

    // 3. Fetch invoice record
    let invoiceData: {
      id: string;
      invoice_no: string;
      invoice_date: string;
      place_of_supply: string;
      taxable_value: number | string | null;
      cgst: number | string | null;
      sgst: number | string | null;
      igst: number | string | null;
      cess: number | string | null;
      round_off: number | string | null;
      total: number | string | null;
      status: string;
      itc_state: string;
      period_fp: string;
      flags: ValidationFlag[] | null;
      supplier?: {
        id: string;
        name: string;
        gstin?: string | null;
      } | null;
    } | null = null;

    try {
      const untyped = supabase as unknown as {
        from: (t: string) => {
          select: (c: string) => {
            eq: (c: string, v: string) => {
              is: (c: string, v: null) => {
                order: (c: string, opts: { ascending: boolean }) => {
                  limit: (n: number) => {
                    maybeSingle: () => Promise<{ data: typeof invoiceData }>;
                  };
                };
              };
            };
          };
        };
      };
      const { data: inv } = await untyped
        .from('invoices')
        .select('*, supplier:suppliers(*)')
        .eq('document_id', document.id)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      invoiceData = inv;
    } catch {
      // Graceful fallback when invoice row is unavailable
    }

    // 4. Fetch invoice line items
    let lines: Array<{
      id?: string;
      line_no?: number | string | null;
      description?: string | null;
      hsn?: string | null;
      qty?: number | string | null;
      unit?: string | null;
      unit_price?: number | string | null;
      taxable_value?: number | string | null;
      tax_rate?: number | string | null;
      cgst?: number | string | null;
      sgst?: number | string | null;
      igst?: number | string | null;
      cess?: number | string | null;
    }> = [];

    if (invoiceData?.id) {
      try {
        const untyped = supabase as unknown as {
          from: (t: string) => {
            select: (c: string) => {
              eq: (c: string, v: string) => {
                is: (c: string, v: null) => {
                  order: (c: string, opts: { ascending: boolean }) => Promise<{ data: typeof lines | null }>;
                };
              };
            };
          };
        };
        const { data: linesData } = await untyped
          .from('invoice_lines')
          .select('*')
          .eq('invoice_id', invoiceData.id)
          .is('deleted_at', null)
          .order('line_no', { ascending: true });
        if (Array.isArray(linesData)) {
          lines = linesData;
        }
      } catch {
        lines = [];
      }
    }

    // 5. Fetch extraction fields (visual evidence & field confidences)
    let fields: Array<{
      field_path: string;
      ai_initial_value?: string | null;
      confidence?: number | string | null;
      bbox?: unknown;
      final_value?: string | null;
    }> = [];

    try {
      const untyped = supabase as unknown as {
        from: (t: string) => {
          select: (c: string) => {
            eq: (c: string, v: string) => {
              is: (c: string, v: null) => Promise<{ data: typeof fields | null }>;
            };
          };
        };
      };
      const { data: fieldsData } = await untyped
        .from('extraction_fields')
        .select('*')
        .eq('document_id', document.id)
        .is('deleted_at', null);
      if (Array.isArray(fieldsData)) {
        fields = fieldsData;
      }
    } catch {
      fields = [];
    }

    // 6. Validation flags
    const flags: ValidationFlag[] = Array.isArray(invoiceData?.flags)
      ? invoiceData.flags
      : [];

    // 7. Supplier details & address from extraction fields if available
    let supplierAddress: string | null = null;
    const addressField = fields.find((f) => f.field_path === 'supplier_address');
    if (addressField?.final_value || addressField?.ai_initial_value) {
      supplierAddress = addressField.final_value ?? addressField.ai_initial_value ?? null;
    }

    const supplier = invoiceData?.supplier
      ? {
          id: invoiceData.supplier.id,
          name: invoiceData.supplier.name,
          gstin: invoiceData.supplier.gstin,
          address: supplierAddress,
        }
      : null;

    // 8. Overall confidence calculation — null when no real extraction field scores exist
    let overallConfidence: number | null = null;
    if (fields.length > 0) {
      const fieldConfidences = fields
        .map((f) =>
          f.confidence !== null && f.confidence !== undefined
            ? typeof f.confidence === 'number'
              ? f.confidence
              : parseFloat(String(f.confidence))
            : NaN
        )
        .filter((c) => Number.isFinite(c));

      if (fieldConfidences.length > 0) {
        const avg = fieldConfidences.reduce((a, b) => a + b, 0) / fieldConfidences.length;
        let penalties = 0;
        for (const flag of flags) {
          if (flag.severity === 'critical') penalties += 0.25;
          else if (flag.severity === 'warning') penalties += 0.05;
        }
        overallConfidence = Math.round(Math.max(0, Math.min(1, avg - penalties)) * 100) / 100;
      }
    }

    const mappedLines = lines.map((l, idx) => {
      const taxable = Number(l.taxable_value ?? 0);
      const cgst = Number(l.cgst ?? 0);
      const sgst = Number(l.sgst ?? 0);
      const igst = Number(l.igst ?? 0);
      const cess = Number(l.cess ?? 0);
      const lineTotal = taxable + cgst + sgst + igst + cess;
      return {
        id: l.id,
        lineNo: Number(l.line_no ?? idx + 1),
        description: l.description ?? `Item ${idx + 1}`,
        hsn: l.hsn ?? null,
        qty: Number(l.qty ?? 1),
        unit: l.unit ?? 'NOS',
        unitPrice: Number(l.unit_price ?? 0),
        taxableValue: taxable,
        taxRate: Number(l.tax_rate ?? 0),
        cgst,
        sgst,
        igst,
        cess,
        total: lineTotal > 0 ? lineTotal : taxable,
      };
    });

    const invoice = invoiceData
      ? {
          id: invoiceData.id,
          invoiceNo: invoiceData.invoice_no,
          invoiceDate: invoiceData.invoice_date,
          placeOfSupply: invoiceData.place_of_supply,
          taxableValue: Number(invoiceData.taxable_value ?? 0),
          cgst: Number(invoiceData.cgst ?? 0),
          sgst: Number(invoiceData.sgst ?? 0),
          igst: Number(invoiceData.igst ?? 0),
          cess: Number(invoiceData.cess ?? 0),
          roundOff: Number(invoiceData.round_off ?? 0),
          total: Number(invoiceData.total ?? 0),
          status: invoiceData.status,
          itcState: invoiceData.itc_state,
          periodFp: invoiceData.period_fp,
          flags,
        }
      : null;

    return {
      document,
      previewUrl,
      invoice,
      supplier,
      lineItems: mappedLines,
      fields: fields.map((f) => ({
        fieldPath: f.field_path,
        aiInitialValue: f.ai_initial_value ?? null,
        confidence: Number(f.confidence ?? 0),
        bbox: (f.bbox as { x: number; y: number; w: number; h: number; page?: number } | null | undefined) ?? null,
        finalValue: f.final_value ?? null,
      })),
      overallConfidence,
    };
  };

  if (!client && checkIsDemoMode()) {
    return withDemoTimeout(runBillDetailQuery(), null, 1500);
  }

  return runBillDetailQuery();
}
