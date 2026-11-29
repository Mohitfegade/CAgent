/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import { approveCleanBatch } from '@/lib/review/actions';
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
  status: 'uploaded' | 'queued' | 'processing' | 'needs_review' | 'done' | 'failed';
  extract_error: string | null;
  updated_at: string;
}

interface SimulatedInvoice {
  id: string;
  firm_id: string;
  client_id: string;
  document_id: string;
  invoice_no: string;
  status: 'draft' | 'needs_review' | 'approved' | 'rejected';
  itc_state?: 'eligible' | 'ineligible' | 'blocked' | 'pending';
  version: number;
  flags: ValidationFlag[];
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

interface SimulatedExtractionField {
  id: string;
  invoice_id: string | null;
  document_id: string;
  field_path: string;
  confidence: number | null;
  deleted_at: string | null;
}

let currentSession: SessionContext | null = null;
let documentsTable: SimulatedDocument[] = [];
let invoicesTable: SimulatedInvoice[] = [];
let extractionFieldsTable: SimulatedExtractionField[] = [];
let directInvoiceUpdateCalls = 0;
let forceApproveRpcError: string | null = null;

function seedConfidenceFields(invoiceId: string, documentId: string, confidence: number) {
  const paths = ['supplier_gstin', 'invoice_no', 'invoice_date', 'taxable_value', 'total'];
  for (const field_path of paths) {
    extractionFieldsTable.push({
      id: crypto.randomUUID(),
      invoice_id: invoiceId,
      document_id: documentId,
      field_path,
      confidence,
      deleted_at: null,
    });
  }
}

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
      let filteredFields = [...extractionFieldsTable];
      let selectError: { message: string } | null = null;

      const chain: any = {
        select: vi.fn((cols?: string) => {
          if (tableName === 'invoices' && typeof cols === 'string' && cols.includes('overall_confidence')) {
            selectError = { message: 'column invoices.overall_confidence does not exist' };
          }
          return chain;
        }),
        eq: vi.fn((col: string, val: any) => {
          if (tableName === 'invoices') {
            filteredInvoices = filteredInvoices.filter((r: any) => r[col] === val);
          } else if (tableName === 'extraction_fields') {
            filteredFields = filteredFields.filter((r: any) => r[col] === val);
          }
          return chain;
        }),
        is: vi.fn((col: string, val: any) => {
          if (tableName === 'invoices') {
            filteredInvoices = filteredInvoices.filter((r: any) =>
              val === null ? r[col] === null : r[col] === val
            );
          } else if (tableName === 'extraction_fields') {
            filteredFields = filteredFields.filter((r: any) =>
              val === null ? r[col] === null : r[col] === val
            );
          }
          return chain;
        }),
        in: vi.fn((col: string, vals: any[]) => {
          if (tableName === 'invoices') {
            filteredInvoices = filteredInvoices.filter((r: any) => vals.includes(r[col]));
          } else if (tableName === 'extraction_fields') {
            filteredFields = filteredFields.filter((r: any) => vals.includes(r[col]));
          }
          return chain;
        }),
        order: vi.fn((_col: string, _opt?: any) => chain),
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
      };

      chain.then = (resolve: any) => {
        if (selectError) {
          return resolve({ data: null, error: selectError });
        }
        if (tableName === 'invoices') {
          return resolve({ data: [...filteredInvoices], error: null });
        }
        if (tableName === 'extraction_fields') {
          return resolve({ data: [...filteredFields], error: null });
        }
        return resolve({ data: [], error: null });
      };

      return chain;
    }),
    rpc: vi.fn(async (rpcName: string, args: any) => {
      if (forceApproveRpcError) {
        return { data: null, error: { code: 'XX000', message: forceApproveRpcError } };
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

        return {
          data: { success: true, invoice_id: inv.id, version: inv.version, status: 'approved' },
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
  requireFirmRole: vi.fn(async (_minRole: string) => {
    if (!currentSession?.firm) {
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
// Test Suite: Clean Batch Approval
// ---------------------------------------------------------------------------
describe('Clean Batch Approval Tests (src/tests/review/batch-approve.test.ts)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    documentsTable = [];
    invoicesTable = [];
    extractionFieldsTable = [];
    directInvoiceUpdateCalls = 0;
    forceApproveRpcError = null;
    mockSupabase = createMockSupabase();

    currentSession = {
      user: { id: staffUserId, email: 'accountant@apexfirm.in' } as any,
      firm: {
        id: firmId,
        name: 'Apex Accounting Partners',
        role: 'staff',
      },
      clients: [{ id: clientId, name: 'Om Sai Retailers', role: 'staff' }],
      home: '/app',
    };
  });

  it('approves ONLY clean bills computed from extraction_fields and leaves critical, warning, and low-confidence bills pending', async () => {
    // 1. Bill 1 (Clean): 0 flags, extraction_fields confidence = 0.98 >= 0.92, status = 'needs_review'
    const doc1Id = crypto.randomUUID();
    const inv1Id = crypto.randomUUID();
    documentsTable.push({
      id: doc1Id,
      firm_id: firmId,
      client_id: clientId,
      status: 'needs_review',
      extract_error: null,
      updated_at: new Date().toISOString(),
    });
    invoicesTable.push({
      id: inv1Id,
      firm_id: firmId,
      client_id: clientId,
      document_id: doc1Id,
      invoice_no: 'INV-CLEAN-001',
      status: 'needs_review',
      version: 1,
      flags: [],
      deleted_at: null,
      created_at: new Date(Date.now() - 50000).toISOString(),
      updated_at: new Date().toISOString(),
    });
    seedConfidenceFields(inv1Id, doc1Id, 0.98);

    // 2. Bill 2 (Clean with info-only flag): extraction_fields confidence = 0.94 >= 0.92, status = 'draft'
    const doc2Id = crypto.randomUUID();
    const inv2Id = crypto.randomUUID();
    documentsTable.push({
      id: doc2Id,
      firm_id: firmId,
      client_id: clientId,
      status: 'processing',
      extract_error: null,
      updated_at: new Date().toISOString(),
    });
    invoicesTable.push({
      id: inv2Id,
      firm_id: firmId,
      client_id: clientId,
      document_id: doc2Id,
      invoice_no: 'INV-CLEAN-002',
      status: 'draft',
      version: 1,
      flags: [
        {
          code: 'sole_proprietor_data',
          severity: 'info',
          field: 'supplier_gstin',
          message: 'Supplier is sole proprietor',
        },
      ],
      deleted_at: null,
      created_at: new Date(Date.now() - 40000).toISOString(),
      updated_at: new Date().toISOString(),
    });
    seedConfidenceFields(inv2Id, doc2Id, 0.94);

    // 3. Bill 3 (Critical flag): line_math_mismatch, confidence = 0.95
    const doc3Id = crypto.randomUUID();
    const inv3Id = crypto.randomUUID();
    documentsTable.push({
      id: doc3Id,
      firm_id: firmId,
      client_id: clientId,
      status: 'needs_review',
      extract_error: 'Line arithmetic mismatch',
      updated_at: new Date().toISOString(),
    });
    invoicesTable.push({
      id: inv3Id,
      firm_id: firmId,
      client_id: clientId,
      document_id: doc3Id,
      invoice_no: 'INV-CRITICAL-003',
      status: 'needs_review',
      version: 1,
      flags: [
        {
          code: 'line_math_mismatch',
          severity: 'critical',
          field: 'line_items[0].total_amount',
          message: 'Line item taxable * rate does not equal total',
        },
      ],
      deleted_at: null,
      created_at: new Date(Date.now() - 30000).toISOString(),
      updated_at: new Date().toISOString(),
    });
    seedConfidenceFields(inv3Id, doc3Id, 0.95);

    // 4. Bill 4 (Warning flag): unusual_tax_rate, confidence = 0.93
    const doc4Id = crypto.randomUUID();
    const inv4Id = crypto.randomUUID();
    documentsTable.push({
      id: doc4Id,
      firm_id: firmId,
      client_id: clientId,
      status: 'needs_review',
      extract_error: 'Unusual tax rate',
      updated_at: new Date().toISOString(),
    });
    invoicesTable.push({
      id: inv4Id,
      firm_id: firmId,
      client_id: clientId,
      document_id: doc4Id,
      invoice_no: 'INV-WARNING-004',
      status: 'needs_review',
      version: 1,
      flags: [
        {
          code: 'unusual_tax_rate',
          severity: 'warning',
          field: 'line_items[0].gst_rate',
          message: 'Unusual tax rate 13%',
        },
      ],
      deleted_at: null,
      created_at: new Date(Date.now() - 20000).toISOString(),
      updated_at: new Date().toISOString(),
    });
    seedConfidenceFields(inv4Id, doc4Id, 0.93);

    // 5. Bill 5 (Low confidence in extraction_fields): confidence = 0.85 (< 0.92), 0 flags
    const doc5Id = crypto.randomUUID();
    const inv5Id = crypto.randomUUID();
    documentsTable.push({
      id: doc5Id,
      firm_id: firmId,
      client_id: clientId,
      status: 'needs_review',
      extract_error: null,
      updated_at: new Date().toISOString(),
    });
    invoicesTable.push({
      id: inv5Id,
      firm_id: firmId,
      client_id: clientId,
      document_id: doc5Id,
      invoice_no: 'INV-LOWCONF-005',
      status: 'needs_review',
      version: 1,
      flags: [],
      deleted_at: null,
      created_at: new Date(Date.now() - 10000).toISOString(),
      updated_at: new Date().toISOString(),
    });
    seedConfidenceFields(inv5Id, doc5Id, 0.85);

    // Execute approveCleanBatch
    const batchResult = await approveCleanBatch(clientId);

    expect(batchResult.success).toBe(true);
    expect(batchResult.count).toBe(2);
    expect(batchResult.approvedIds).toEqual([inv1Id, inv2Id]);

    // Check states of clean invoices: approved, itc_state = 'pending', version = 2
    const inv1InDb = invoicesTable.find((i) => i.id === inv1Id);
    expect(inv1InDb!.status).toBe('approved');
    expect(inv1InDb!.itc_state).toBe('pending');
    expect(inv1InDb!.version).toBe(2);

    const inv2InDb = invoicesTable.find((i) => i.id === inv2Id);
    expect(inv2InDb!.status).toBe('approved');
    expect(inv2InDb!.itc_state).toBe('pending');
    expect(inv2InDb!.version).toBe(2);

    // Associated documents transition to done
    const doc1InDb = documentsTable.find((d) => d.id === doc1Id);
    expect(doc1InDb!.status).toBe('done');
    const doc2InDb = documentsTable.find((d) => d.id === doc2Id);
    expect(doc2InDb!.status).toBe('done');

    // Check states of flagged / low-confidence invoices: REMAIN PENDING
    const inv3InDb = invoicesTable.find((i) => i.id === inv3Id);
    expect(inv3InDb!.status).toBe('needs_review'); // line_math_mismatch critical
    expect(inv3InDb!.version).toBe(1);

    const inv4InDb = invoicesTable.find((i) => i.id === inv4Id);
    expect(inv4InDb!.status).toBe('needs_review'); // unusual_tax_rate warning
    expect(inv4InDb!.version).toBe(1);

    const inv5InDb = invoicesTable.find((i) => i.id === inv5Id);
    expect(inv5InDb!.status).toBe('needs_review'); // low confidence 0.85
    expect(inv5InDb!.version).toBe(1);
  });

  it('does NOT fabricate confidence or approve draft invoices when no extraction_fields exist', async () => {
    const docNoFieldsId = crypto.randomUUID();
    const invNoFieldsId = crypto.randomUUID();
    documentsTable.push({
      id: docNoFieldsId,
      firm_id: firmId,
      client_id: clientId,
      status: 'needs_review',
      extract_error: null,
      updated_at: new Date().toISOString(),
    });
    invoicesTable.push({
      id: invNoFieldsId,
      firm_id: firmId,
      client_id: clientId,
      document_id: docNoFieldsId,
      invoice_no: 'INV-NO-FIELDS-001',
      status: 'draft',
      version: 1,
      flags: [],
      deleted_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    const batchResult = await approveCleanBatch(clientId);
    expect(batchResult.success).toBe(true);
    expect(batchResult.count).toBe(0);
    expect(batchResult.approvedIds).toEqual([]);
    expect(invoicesTable[0].status).toBe('draft');
    expect(invoicesTable[0].version).toBe(1);
  });

  it('does NOT fall back to direct .update() when approve_invoice RPC fails', async () => {
    const docId = crypto.randomUUID();
    const invId = crypto.randomUUID();
    documentsTable.push({
      id: docId,
      firm_id: firmId,
      client_id: clientId,
      status: 'needs_review',
      extract_error: null,
      updated_at: new Date().toISOString(),
    });
    invoicesTable.push({
      id: invId,
      firm_id: firmId,
      client_id: clientId,
      document_id: docId,
      invoice_no: 'INV-RPC-FAIL-001',
      status: 'draft',
      version: 1,
      flags: [],
      deleted_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    seedConfidenceFields(invId, docId, 0.96);

    forceApproveRpcError = 'approve_invoice RPC failed';

    const batchResult = await approveCleanBatch(clientId);
    expect(batchResult.success).toBe(false);
    expect(batchResult.count).toBe(0);
    expect(batchResult.approvedIds).toEqual([]);
    expect(batchResult.error).toContain('approve_invoice RPC failed');
    expect(directInvoiceUpdateCalls).toBe(0);
    expect(invoicesTable[0].status).toBe('draft');
    expect(invoicesTable[0].version).toBe(1);
  });

  it('strictly enforces batch cap of 50: approves at most 50 bills when 60 clean bills exist', async () => {
    // Generate 60 clean invoices for the client
    const totalBills = 60;
    const cleanIds: string[] = [];

    for (let i = 1; i <= totalBills; i++) {
      const invId = crypto.randomUUID();
      const docId = crypto.randomUUID();
      cleanIds.push(invId);

      documentsTable.push({
        id: docId,
        firm_id: firmId,
        client_id: clientId,
        status: 'needs_review',
        extract_error: null,
        updated_at: new Date().toISOString(),
      });

      invoicesTable.push({
        id: invId,
        firm_id: firmId,
        client_id: clientId,
        document_id: docId,
        invoice_no: `INV-CLEAN-BULK-${String(i).padStart(3, '0')}`,
        status: 'draft',
        version: 1,
        flags: [],
        deleted_at: null,
        created_at: new Date(Date.now() - (totalBills - i) * 1000).toISOString(),
        updated_at: new Date().toISOString(),
      });
      seedConfidenceFields(invId, docId, 0.97);
    }

    expect(invoicesTable).toHaveLength(60);

    // Call approveCleanBatch requesting 60 (or default limit 50)
    const result = await approveCleanBatch(clientId, 60);

    // Must be capped at exactly 50
    expect(result.success).toBe(true);
    expect(result.count).toBe(50);
    expect(result.approvedIds).toHaveLength(50);

    // Verify first 50 are approved
    const approvedInvoices = invoicesTable.filter((i) => i.status === 'approved');
    expect(approvedInvoices).toHaveLength(50);
    for (const inv of approvedInvoices) {
      expect(inv.itc_state).toBe('pending');
      expect(inv.version).toBe(2);
    }

    // Verify the remaining 10 invoices remain in draft status
    const remainingDraft = invoicesTable.filter((i) => i.status === 'draft');
    expect(remainingDraft).toHaveLength(10);
    for (const inv of remainingDraft) {
      expect(inv.version).toBe(1);
    }

    // Second batch approves the remaining 10
    const secondBatch = await approveCleanBatch(clientId);
    expect(secondBatch.success).toBe(true);
    expect(secondBatch.count).toBe(10);
    expect(invoicesTable.filter((i) => i.status === 'approved')).toHaveLength(60);
  });
});
