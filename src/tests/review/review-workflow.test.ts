/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import { saveEdits, approve, reject } from '@/lib/review/actions';
import { revalidateInvoiceEdits } from '@/lib/review/revalidate';
import type { SessionContext } from '@/lib/auth/types';
import type { ValidationFlag } from '@/lib/extraction/types';

// ---------------------------------------------------------------------------
// Mocks: Navigation & Cache
// ---------------------------------------------------------------------------
vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

const mockRedirect = vi.fn((url: string) => {
  const error = new Error(`NEXT_REDIRECT: ${url}`) as Error & { digest?: string };
  error.digest = `NEXT_REDIRECT;replace;${url};307;;`;
  throw error;
});

vi.mock('next/navigation', () => ({
  redirect: (url: string) => mockRedirect(url),
}));

// ---------------------------------------------------------------------------
// Simulated Database State & Test Constants
// ---------------------------------------------------------------------------
const firmId = '11111111-1111-4111-a111-111111111111';
const clientId = '22222222-2222-4222-a222-222222222222';
const staffUserId = '33333333-3333-4333-a333-333333333333';

interface SimulatedDocument {
  id: string;
  firm_id: string;
  client_id: string;
  kind: string;
  storage_path: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  status: 'uploaded' | 'queued' | 'processing' | 'needs_review' | 'done' | 'failed';
  extract_error: string | null;
  owner_note?: string | null;
  period_fp: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface SimulatedInvoice {
  id: string;
  firm_id: string;
  client_id: string;
  document_id: string;
  supplier_id: string | null;
  invoice_no: string;
  invoice_no_norm?: string;
  invoice_date: string;
  place_of_supply: string;
  taxable_value: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  round_off: number;
  total: number;
  status: 'draft' | 'needs_review' | 'approved' | 'rejected';
  itc_state?: 'eligible' | 'ineligible' | 'blocked' | 'pending';
  version: number;
  flags: ValidationFlag[];
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

interface SimulatedInvoiceLine {
  id: string;
  invoice_id: string;
  line_no: number;
  description: string;
  hsn: string | null;
  qty: number | null;
  unit: string;
  unit_price: number | null;
  taxable_value: number;
  tax_rate: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  deleted_at: string | null;
}

interface SimulatedAuditEvent {
  id: string;
  firm_id: string;
  client_id: string;
  actor_id: string | null;
  action: string;
  entity: string;
  entity_id: string;
  payload: any;
  payload_hash?: string;
  created_at: string;
}

let currentSession: SessionContext | null = null;
let documentsTable: SimulatedDocument[] = [];
let invoicesTable: SimulatedInvoice[] = [];
let invoiceLinesTable: SimulatedInvoiceLine[] = [];
let auditEventsTable: SimulatedAuditEvent[] = [];
let lastSaveEditsPatch: any = null;
let directInvoiceUpdateCalls = 0;

// ---------------------------------------------------------------------------
// Mock Supabase Factory
// ---------------------------------------------------------------------------
function createMockSupabase() {
  return {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: currentSession?.user ?? null },
        error: currentSession ? null : new Error('Not authenticated'),
      })),
    },
    from: vi.fn((tableName: string) => {
      let filteredInvoices = [...invoicesTable];
      let filteredDocs = [...documentsTable];
      let filteredLines = [...invoiceLinesTable];

      const chain: any = {
        select: vi.fn((_cols?: string) => chain),
        eq: vi.fn((col: string, val: any) => {
          if (tableName === 'invoices') {
            filteredInvoices = filteredInvoices.filter((r: any) => r[col] === val);
          } else if (tableName === 'documents') {
            filteredDocs = filteredDocs.filter((r: any) => r[col] === val);
          } else if (tableName === 'invoice_lines') {
            filteredLines = filteredLines.filter((r: any) => r[col] === val);
          }
          return chain;
        }),
        is: vi.fn((col: string, val: any) => {
          if (tableName === 'invoices') {
            filteredInvoices = filteredInvoices.filter((r: any) =>
              val === null ? r[col] === null : r[col] === val
            );
          } else if (tableName === 'documents') {
            filteredDocs = filteredDocs.filter((r: any) =>
              val === null ? r[col] === null : r[col] === val
            );
          } else if (tableName === 'invoice_lines') {
            filteredLines = filteredLines.filter((r: any) =>
              val === null ? r[col] === null : r[col] === val
            );
          }
          return chain;
        }),
        in: vi.fn((col: string, vals: any[]) => {
          if (tableName === 'invoices') {
            filteredInvoices = filteredInvoices.filter((r: any) => vals.includes(r[col]));
          }
          return chain;
        }),
        order: vi.fn((_col: string, _opt?: any) => chain),
        maybeSingle: vi.fn(async () => {
          if (tableName === 'invoices') {
            return { data: filteredInvoices[0] ? { ...filteredInvoices[0] } : null, error: null };
          }
          if (tableName === 'documents') {
            return { data: filteredDocs[0] ? { ...filteredDocs[0] } : null, error: null };
          }
          if (tableName === 'clients') {
            return {
              data: {
                id: clientId,
                firm_id: firmId,
                gstin: '27AABCU9603R1ZM',
                constitution: 'company',
              },
              error: null,
            };
          }
          return { data: null, error: null };
        }),
        single: vi.fn(async () => {
          if (tableName === 'invoices') {
            return {
              data: filteredInvoices[0] ? { ...filteredInvoices[0] } : null,
              error: filteredInvoices[0] ? null : new Error('Invoice not found'),
            };
          }
          if (tableName === 'documents') {
            return {
              data: filteredDocs[0] ? { ...filteredDocs[0] } : null,
              error: filteredDocs[0] ? null : new Error('Document not found'),
            };
          }
          return { data: null, error: null };
        }),
        update: vi.fn((updates: any) => {
          if (tableName === 'invoices') {
            directInvoiceUpdateCalls += 1;
          }
          const updateChain: any = {
            eq: vi.fn((col: string, val: any) => {
              if (tableName === 'invoices') {
                const target = invoicesTable.find((inv: any) => inv[col] === val);
                if (target) {
                  Object.assign(target, updates, { updated_at: new Date().toISOString() });
                }
              } else if (tableName === 'documents') {
                const target = documentsTable.find((doc: any) => doc[col] === val);
                if (target) {
                  Object.assign(target, updates, { updated_at: new Date().toISOString() });
                }
              }
              return updateChain;
            }),
            then: (resolve: any) => resolve({ data: null, error: null }),
          };
          return updateChain;
        }),
        insert: vi.fn(async (payload: any) => {
          if (tableName === 'audit_events') {
            const row: SimulatedAuditEvent = {
              id: crypto.randomUUID(),
              firm_id: payload.firm_id,
              client_id: payload.client_id,
              actor_id: payload.actor_id ?? null,
              action: payload.action,
              entity: payload.entity,
              entity_id: payload.entity_id,
              payload: payload.payload ?? payload.after,
              payload_hash: payload.payload_hash,
              created_at: new Date().toISOString(),
            };
            auditEventsTable.push(row);
          }
          return { data: null, error: null };
        }),
      };

      // Support awaiting `.order()` or `.is()` directly when fetching lines
      chain.then = (resolve: any) => {
        if (tableName === 'invoice_lines') {
          return resolve({ data: [...filteredLines], error: null });
        }
        if (tableName === 'invoices') {
          return resolve({ data: [...filteredInvoices], error: null });
        }
        return resolve({ data: [], error: null });
      };

      return chain;
    }),
    rpc: vi.fn(async (rpcName: string, args: any) => {
      if (rpcName === 'save_invoice_edits') {
        const inv = invoicesTable.find((i) => i.id === args.p_invoice_id && i.deleted_at === null);
        if (!inv) return { data: null, error: new Error('Invoice not found') };
        if (inv.version !== args.p_expected_version) {
          return { data: null, error: new Error('OPTIMISTIC_LOCK_CONFLICT') };
        }

        const patch = args.p_patch || {};
        lastSaveEditsPatch = patch;
        inv.version += 1;
        if (patch.invoice_no) inv.invoice_no = patch.invoice_no;
        if (patch.invoice_no_norm) inv.invoice_no_norm = patch.invoice_no_norm;
        if (patch.invoice_date) inv.invoice_date = patch.invoice_date;
        if (patch.place_of_supply) inv.place_of_supply = patch.place_of_supply;
        if (patch.taxable_value !== undefined) inv.taxable_value = patch.taxable_value;
        if (patch.cgst !== undefined) inv.cgst = patch.cgst;
        if (patch.sgst !== undefined) inv.sgst = patch.sgst;
        if (patch.igst !== undefined) inv.igst = patch.igst;
        if (patch.cess !== undefined) inv.cess = patch.cess;
        if (patch.round_off !== undefined) inv.round_off = patch.round_off;
        if (patch.total !== undefined) inv.total = patch.total;
        if (patch.flags) inv.flags = patch.flags;
        if (patch.status) inv.status = patch.status;
        if (Array.isArray(patch.line_items)) {
          invoiceLinesTable = invoiceLinesTable.filter((l) => l.invoice_id !== inv.id);
          for (const li of patch.line_items) {
            invoiceLinesTable.push({
              id: li.id || crypto.randomUUID(),
              invoice_id: inv.id,
              line_no: li.line_no,
              description: li.description,
              hsn: li.hsn_code ?? null,
              qty: li.quantity ?? 1,
              unit: li.unit || 'NOS',
              unit_price: li.unit_price ?? 0,
              taxable_value: li.taxable_value,
              tax_rate: li.gst_rate,
              cgst: li.cgst_amount ?? 0,
              sgst: li.sgst_amount ?? 0,
              igst: li.igst_amount ?? 0,
              cess: li.cess_amount ?? 0,
              deleted_at: null,
            });
          }
        }
        inv.updated_at = new Date().toISOString();

        auditEventsTable.push({
          id: crypto.randomUUID(),
          firm_id: inv.firm_id,
          client_id: inv.client_id,
          actor_id: currentSession?.user?.id ?? null,
          action: 'invoice_edited',
          entity: 'invoices',
          entity_id: inv.id,
          payload: { invoice_id: inv.id, version: inv.version, patch },
          created_at: new Date().toISOString(),
        });

        return {
          data: { success: true, invoice_id: inv.id, version: inv.version },
          error: null,
        };
      }

      if (rpcName === 'approve_invoice') {
        const inv = invoicesTable.find((i) => i.id === args.p_invoice_id && i.deleted_at === null);
        if (!inv) return { data: null, error: new Error('Invoice not found') };
        if (inv.version !== args.p_expected_version) {
          return { data: null, error: new Error('OPTIMISTIC_LOCK_CONFLICT') };
        }

        inv.status = 'approved';
        inv.itc_state = 'pending';
        inv.version += 1;
        inv.updated_at = new Date().toISOString();

        if (inv.document_id) {
          const doc = documentsTable.find((d) => d.id === inv.document_id);
          if (doc) {
            doc.status = 'done';
            doc.extract_error = null;
            doc.updated_at = new Date().toISOString();
          }
        }

        const payload = {
          invoice_id: inv.id,
          version: inv.version,
          invoice_no: inv.invoice_no,
          total: inv.total,
        };
        const payloadHash = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');

        auditEventsTable.push({
          id: crypto.randomUUID(),
          firm_id: inv.firm_id,
          client_id: inv.client_id,
          actor_id: currentSession?.user?.id ?? null,
          action: 'invoice_approved',
          entity: 'invoices',
          entity_id: inv.id,
          payload,
          payload_hash: payloadHash,
          created_at: new Date().toISOString(),
        });

        return {
          data: { success: true, invoice_id: inv.id, version: inv.version, status: 'approved' },
          error: null,
        };
      }

      if (rpcName === 'reject_invoice') {
        const inv = invoicesTable.find((i) => i.id === args.p_invoice_id && i.deleted_at === null);
        if (!inv) return { data: null, error: new Error('Invoice not found') };
        if (inv.version !== args.p_expected_version) {
          return { data: null, error: new Error('OPTIMISTIC_LOCK_CONFLICT') };
        }

        inv.status = 'rejected';
        inv.version += 1;
        inv.updated_at = new Date().toISOString();

        if (inv.document_id) {
          const doc = documentsTable.find((d) => d.id === inv.document_id);
          if (doc) {
            doc.status = 'failed';
            doc.extract_error = args.p_reason;
            doc.owner_note = args.p_reason;
            doc.updated_at = new Date().toISOString();
          }
        }

        const payload = { invoice_id: inv.id, version: inv.version, reason: args.p_reason };
        const payloadHash = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');

        auditEventsTable.push({
          id: crypto.randomUUID(),
          firm_id: inv.firm_id,
          client_id: inv.client_id,
          actor_id: currentSession?.user?.id ?? null,
          action: 'invoice_rejected',
          entity: 'invoices',
          entity_id: inv.id,
          payload,
          payload_hash: payloadHash,
          created_at: new Date().toISOString(),
        });

        return {
          data: { success: true, invoice_id: inv.id, version: inv.version, status: 'rejected' },
          error: null,
        };
      }

      return { data: null, error: null };
    }),
  };
}

let mockSupabase: ReturnType<typeof createMockSupabase>;

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: vi.fn(async () => mockSupabase),
}));

vi.mock('@/lib/auth/roles', () => ({
  requireFirmRole: vi.fn(async (minRole: string) => {
    if (!currentSession?.firm) {
      mockRedirect('/no-access');
      throw new Error('NEXT_REDIRECT: /no-access');
    }
    const roles = ['staff', 'admin'];
    const userRole = currentSession.firm.role;
    if (roles.indexOf(userRole) < roles.indexOf(minRole)) {
      mockRedirect('/no-access');
      throw new Error('NEXT_REDIRECT: /no-access');
    }
    return {
      ...currentSession,
      firm: currentSession.firm,
    };
  }),
}));

// ---------------------------------------------------------------------------
// Test Suite: Review Workflow End-to-End
// ---------------------------------------------------------------------------
describe('Review Workflow Integration Tests (src/tests/review/review-workflow.test.ts)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    documentsTable = [];
    invoicesTable = [];
    invoiceLinesTable = [];
    auditEventsTable = [];
    lastSaveEditsPatch = null;
    directInvoiceUpdateCalls = 0;

    mockSupabase = createMockSupabase();

    // Authenticated as firm accountant (staff)
    currentSession = {
      user: { id: staffUserId, email: 'accountant@apexfirm.in' } as any,
      firm: {
        id: firmId,
        name: 'Apex Accounting Partners',
        role: 'staff',
      },
      clients: [
        {
          id: clientId,
          name: 'Om Sai Retailers',
          role: 'staff',
        },
      ],
      home: '/app',
    };
  });

  it('runs complete lifecycle: ingests flagged bill -> edits & revalidates -> clears flags -> approves invoice', async () => {
    // 1. Ingest a bill with invalid supplier GSTIN (OCR misread 'O' instead of '0')
    const docId = crypto.randomUUID();
    const invoiceId = crypto.randomUUID();

    const initialFlag: ValidationFlag = {
      field: 'supplier_gstin',
      code: 'supplier_gstin_invalid',
      severity: 'critical',
      message: 'Supplier GSTIN format or checksum is invalid',
      actual: '27ABCDE1234F1ZO',
    };

    const doc: SimulatedDocument = {
      id: docId,
      firm_id: firmId,
      client_id: clientId,
      kind: 'purchase_bill',
      storage_path: `${clientId}/bills/${docId}/bill.pdf`,
      original_name: 'Bill_Nov_8841.pdf',
      mime_type: 'application/pdf',
      size_bytes: 45000,
      sha256: 'abc123sha256',
      status: 'needs_review',
      extract_error: 'Supplier GSTIN format or checksum is invalid',
      period_fp: '112026',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
    };
    documentsTable.push(doc);

    const invoice: SimulatedInvoice = {
      id: invoiceId,
      firm_id: firmId,
      client_id: clientId,
      document_id: docId,
      supplier_id: null,
      invoice_no: 'INV-2026-8841',
      invoice_date: '2026-11-05',
      place_of_supply: '27',
      taxable_value: 50000,
      cgst: 4500,
      sgst: 4500,
      igst: 0,
      cess: 0,
      round_off: 0,
      total: 59000,
      status: 'needs_review',
      itc_state: 'eligible',
      version: 1,
      flags: [initialFlag],
      deleted_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    invoicesTable.push(invoice);

    const line: SimulatedInvoiceLine = {
      id: crypto.randomUUID(),
      invoice_id: invoiceId,
      line_no: 1,
      description: 'Consulting Services',
      hsn: '998311',
      qty: 1,
      unit: 'NOS',
      unit_price: 50000,
      taxable_value: 50000,
      tax_rate: 18,
      cgst: 4500,
      sgst: 4500,
      igst: 0,
      cess: 0,
      deleted_at: null,
    };
    invoiceLinesTable.push(line);

    // Initial state assertions
    expect(invoice.status).toBe('needs_review');
    expect(invoice.version).toBe(1);
    expect(invoice.flags).toHaveLength(1);
    expect(invoice.flags[0].code).toBe('supplier_gstin_invalid');
    expect(doc.status).toBe('needs_review');

    // 2. Simulate accountant correcting the supplier GSTIN from '27ABCDE1234F1ZO' to '27ABCDE1234F1Z0'
    const editResult = await saveEdits(
      invoiceId,
      {
        supplier_gstin: '27ABCDE1234F1Z0',
        supplier_name: 'Apex Technologies Pvt Ltd',
      },
      1 // expectedVersion
    );

    // Verify edit was saved and version incremented
    expect(editResult.success).toBe(true);
    expect(editResult.version).toBe(2);

    // Verify flags were recomputed and cleared on valid edit
    expect(editResult.flags).toBeDefined();
    const criticalOrWarningFlags = (editResult.flags || []).filter(
      (f) => f.severity === 'critical' || f.severity === 'warning'
    );
    expect(criticalOrWarningFlags).toHaveLength(0);

    // Verify confidence restored
    expect(editResult.confidence).toBeGreaterThanOrEqual(0.92);

    // Check database state after saveEdits
    const dbInvoiceAfterEdit = invoicesTable.find((i) => i.id === invoiceId);
    expect(dbInvoiceAfterEdit).toBeDefined();
    expect(dbInvoiceAfterEdit!.version).toBe(2);

    // 3. Approve the invoice via approve action with fresh expectedVersion = 2
    const approveResult = await approve(invoiceId, 2);
    expect(approveResult.success).toBe(true);
    expect(approveResult.status).toBe('approved');

    // 4. Verify state transitions:
    // - invoice status transitions to 'approved'
    // - invoice itc_state transitions to 'pending'
    // - invoice version increments to 3
    // - document status transitions to 'done'
    // - document extract_error is cleared
    const dbInvoiceAfterApprove = invoicesTable.find((i) => i.id === invoiceId);
    expect(dbInvoiceAfterApprove!.status).toBe('approved');
    expect(dbInvoiceAfterApprove!.itc_state).toBe('pending');
    expect(dbInvoiceAfterApprove!.version).toBe(3);

    const dbDocAfterApprove = documentsTable.find((d) => d.id === docId);
    expect(dbDocAfterApprove!.status).toBe('done');
    expect(dbDocAfterApprove!.extract_error).toBeNull();

    // 5. Verify audit event was logged
    const approveAudit = auditEventsTable.find(
      (e) => e.entity_id === invoiceId && e.action === 'invoice_approved'
    );
    expect(approveAudit).toBeDefined();
    expect(approveAudit!.payload.invoice_no).toBe('INV-2026-8841');
    expect(approveAudit!.payload.version).toBe(3);
    expect(approveAudit!.payload_hash).toBeDefined();
    expect(approveAudit!.payload_hash).toHaveLength(64); // SHA-256 hex
  });

  it('clears totals_mismatch arithmetic exception when accountant fixes header total', async () => {
    const docId = crypto.randomUUID();
    const invoiceId = crypto.randomUUID();

    // Bill ingested where header total was erroneously 70000 instead of 59000
    const mismatchFlag: ValidationFlag = {
      field: 'total',
      code: 'grand_total_mismatch',
      severity: 'critical',
      message: 'Calculated grand total 59000 does not match invoice total 70000',
      expected: '59000',
      actual: '70000',
    };

    documentsTable.push({
      id: docId,
      firm_id: firmId,
      client_id: clientId,
      kind: 'purchase_bill',
      storage_path: `${clientId}/bills/${docId}/bill2.pdf`,
      original_name: 'Bill_Math_Error.pdf',
      mime_type: 'application/pdf',
      size_bytes: 32000,
      sha256: 'sha256matherr',
      status: 'needs_review',
      extract_error: 'Grand total mismatch',
      period_fp: '112026',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
    });

    invoicesTable.push({
      id: invoiceId,
      firm_id: firmId,
      client_id: clientId,
      document_id: docId,
      supplier_id: null,
      invoice_no: 'INV-2026-9901',
      invoice_date: '2026-11-06',
      place_of_supply: '27',
      taxable_value: 50000,
      cgst: 4500,
      sgst: 4500,
      igst: 0,
      cess: 0,
      round_off: 0,
      total: 70000, // mismatch!
      status: 'needs_review',
      itc_state: 'eligible',
      version: 1,
      flags: [mismatchFlag],
      deleted_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    invoiceLinesTable.push({
      id: crypto.randomUUID(),
      invoice_id: invoiceId,
      line_no: 1,
      description: 'Industrial Hardware',
      hsn: '848180',
      qty: 10,
      unit: 'NOS',
      unit_price: 5000,
      taxable_value: 50000,
      tax_rate: 18,
      cgst: 4500,
      sgst: 4500,
      igst: 0,
      cess: 0,
      deleted_at: null,
    });

    // Save correction fixing total to 59000
    const editRes = await saveEdits(
      invoiceId,
      {
        total: 59000,
        supplier_gstin: '27ABCDE1234F1Z0',
      },
      1
    );

    expect(editRes.success).toBe(true);
    expect(editRes.version).toBe(2);

    // Verify grand_total_mismatch is cleared
    const hasMathError = (editRes.flags || []).some(
      (f) => f.code === 'grand_total_mismatch' || f.code === 'totals_mismatch'
    );
    expect(hasMathError).toBe(false);
    expect(editRes.confidence).toBeGreaterThanOrEqual(0.92);

    // Approve the corrected invoice
    const appRes = await approve(invoiceId, 2);
    expect(appRes.success).toBe(true);
    expect(appRes.status).toBe('approved');

    const invInDb = invoicesTable.find((i) => i.id === invoiceId);
    expect(invInDb!.status).toBe('approved');
    expect(invInDb!.itc_state).toBe('pending');
    expect(invInDb!.version).toBe(3);
  });

  it('keeps needs_review status if accountant submits edits that still contain critical errors', async () => {
    const docId = crypto.randomUUID();
    const invoiceId = crypto.randomUUID();

    invoicesTable.push({
      id: invoiceId,
      firm_id: firmId,
      client_id: clientId,
      document_id: docId,
      supplier_id: null,
      invoice_no: 'INV-2026-BAD',
      invoice_date: '2026-11-06',
      place_of_supply: '27',
      taxable_value: 10000,
      cgst: 900,
      sgst: 900,
      igst: 0,
      cess: 0,
      round_off: 0,
      total: 11800,
      status: 'needs_review',
      version: 1,
      flags: [],
      deleted_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    // Accountant submits edit with invalid supplier GSTIN checksum
    const editRes = await saveEdits(
      invoiceId,
      {
        supplier_gstin: '27INVALID0000Z1', // malformed
      },
      1
    );

    expect(editRes.success).toBe(true);
    const hasInvalidGstinFlag = (editRes.flags || []).some(
      (f) => f.code === 'supplier_gstin_invalid'
    );
    expect(hasInvalidGstinFlag).toBe(true);

    const invInDb = invoicesTable.find((i) => i.id === invoiceId);
    expect(invInDb!.status).toBe('needs_review');
  });

  it('rejection workflow: updates invoice to rejected and document to failed with reason', async () => {
    const docId = crypto.randomUUID();
    const invoiceId = crypto.randomUUID();

    documentsTable.push({
      id: docId,
      firm_id: firmId,
      client_id: clientId,
      kind: 'purchase_bill',
      storage_path: `${clientId}/bills/${docId}/torn_bill.pdf`,
      original_name: 'Torn_Scan.pdf',
      mime_type: 'application/pdf',
      size_bytes: 15000,
      sha256: 'sha256torn',
      status: 'needs_review',
      extract_error: null,
      period_fp: '112026',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
    });

    invoicesTable.push({
      id: invoiceId,
      firm_id: firmId,
      client_id: clientId,
      document_id: docId,
      supplier_id: null,
      invoice_no: 'INV-TORN-01',
      invoice_date: '2026-11-06',
      place_of_supply: '27',
      taxable_value: 12000,
      cgst: 1080,
      sgst: 1080,
      igst: 0,
      cess: 0,
      round_off: 0,
      total: 14160,
      status: 'needs_review',
      version: 1,
      flags: [],
      deleted_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    const rejectionReason = 'Receipt is torn across total amount. Please send clear photo of full bill.';
    const res = await reject(invoiceId, rejectionReason, 1);

    expect(res.success).toBe(true);
    expect(res.status).toBe('rejected');
    expect(res.version).toBe(2);

    const invInDb = invoicesTable.find((i) => i.id === invoiceId);
    expect(invInDb!.status).toBe('rejected');
    expect(invInDb!.version).toBe(2);

    const docInDb = documentsTable.find((d) => d.id === docId);
    expect(docInDb!.status).toBe('failed');
    expect(docInDb!.extract_error).toBe(rejectionReason);
    expect(docInDb!.owner_note).toBe(rejectionReason);

    // Verify rejection audit event
    const rejectAudit = auditEventsTable.find(
      (e) => e.entity_id === invoiceId && e.action === 'invoice_rejected'
    );
    expect(rejectAudit).toBeDefined();
    expect(rejectAudit!.payload.reason).toBe(rejectionReason);
  });

  it('saveEdits computes canonical invoice_no_norm, preserves line unit, and omits overall_confidence', async () => {
    const docId = crypto.randomUUID();
    const invoiceId = crypto.randomUUID();

    invoicesTable.push({
      id: invoiceId,
      firm_id: firmId,
      client_id: clientId,
      document_id: docId,
      supplier_id: null,
      invoice_no: 'INV/2026/0045',
      invoice_date: '2026-11-06',
      place_of_supply: '27',
      taxable_value: 10000,
      cgst: 900,
      sgst: 900,
      igst: 0,
      cess: 0,
      round_off: 0,
      total: 11800,
      status: 'needs_review',
      version: 1,
      flags: [],
      deleted_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    const editRes = await saveEdits(
      invoiceId,
      {
        invoice_no: 'INV/2026/0045',
        supplier_gstin: '27ABCDE1234F1Z0',
        line_items: [
          {
            line_no: 1,
            description: 'Basmati Rice Bulk',
            hsn_code: '1006',
            quantity: 50,
            unit: 'KGS',
            unit_price: 200,
            taxable_value: 10000,
            gst_rate: 18,
            cgst_amount: 900,
            sgst_amount: 900,
            igst_amount: 0,
            cess_amount: 0,
            total_amount: 11800,
          },
        ],
      },
      1
    );

    expect(editRes.success).toBe(true);
    expect(lastSaveEditsPatch).toBeDefined();
    expect(lastSaveEditsPatch.invoice_no_norm).toBe('INV202645');
    expect(lastSaveEditsPatch.overall_confidence).toBeUndefined();
    expect(lastSaveEditsPatch.line_items[0].unit).toBe('KGS');
    expect(invoiceLinesTable[0].unit).toBe('KGS');
    expect(directInvoiceUpdateCalls).toBe(0);
  });
});
