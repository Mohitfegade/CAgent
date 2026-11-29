/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import { saveEdits, approve, reject } from '@/lib/review/actions';
import type { SessionContext } from '@/lib/auth/types';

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
const workerAId = 'aaaaaaaa-1111-4111-a111-aaaaaaaaaaaa';
const workerBId = 'bbbbbbbb-2222-4222-a222-bbbbbbbbbbbb';

interface SimulatedInvoice {
  id: string;
  firm_id: string;
  client_id: string;
  document_id: string;
  supplier_id: string | null;
  invoice_no: string;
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
  flags: any[];
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

let currentSession: SessionContext | null = null;
let invoicesTable: SimulatedInvoice[] = [];
let directInvoiceUpdateCalls = 0;
let forceRpcError: string | null = null;

// ---------------------------------------------------------------------------
// Mock Supabase Factory with Optimistic Concurrency Control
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

      const chain: any = {
        select: vi.fn((_cols?: string) => chain),
        eq: vi.fn((col: string, val: any) => {
          if (tableName === 'invoices') {
            filteredInvoices = filteredInvoices.filter((r: any) => r[col] === val);
          }
          return chain;
        }),
        is: vi.fn((col: string, val: any) => {
          if (tableName === 'invoices') {
            filteredInvoices = filteredInvoices.filter((r: any) =>
              val === null ? r[col] === null : r[col] === val
            );
          }
          return chain;
        }),
        order: vi.fn((_col: string, _opt?: any) => chain),
        maybeSingle: vi.fn(async () => {
          if (tableName === 'invoices') {
            return { data: filteredInvoices[0] ? { ...filteredInvoices[0] } : null, error: null };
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
              }
              return updateChain;
            }),
            then: (resolve: any) => resolve({ data: null, error: null }),
          };
          return updateChain;
        }),
      };

      chain.then = (resolve: any) => {
        if (tableName === 'invoice_lines') {
          return resolve({ data: [], error: null });
        }
        return resolve({ data: [...filteredInvoices], error: null });
      };

      return chain;
    }),
    rpc: vi.fn(async (rpcName: string, args: any) => {
      if (forceRpcError) {
        return { data: null, error: { code: 'XX000', message: forceRpcError } };
      }

      if (rpcName === 'save_invoice_edits') {
        const inv = invoicesTable.find((i) => i.id === args.p_invoice_id && i.deleted_at === null);
        if (!inv) return { data: null, error: new Error('Invoice not found') };

        // Atomic check: version must match expected
        if (inv.version !== args.p_expected_version) {
          return {
            data: null,
            error: {
              code: 'P0001',
              message: 'OPTIMISTIC_LOCK_CONFLICT',
            },
          };
        }

        inv.version += 1;
        const patch = args.p_patch || {};
        if (patch.taxable_value !== undefined) inv.taxable_value = patch.taxable_value;
        if (patch.total !== undefined) inv.total = patch.total;
        if (patch.invoice_no) inv.invoice_no = patch.invoice_no;
        inv.updated_at = new Date().toISOString();

        return {
          data: { success: true, invoice_id: inv.id, version: inv.version },
          error: null,
        };
      }

      if (rpcName === 'approve_invoice') {
        const inv = invoicesTable.find((i) => i.id === args.p_invoice_id && i.deleted_at === null);
        if (!inv) return { data: null, error: new Error('Invoice not found') };

        // Atomic check
        if (inv.version !== args.p_expected_version) {
          return {
            data: null,
            error: {
              code: 'P0001',
              message: 'OPTIMISTIC_LOCK_CONFLICT',
            },
          };
        }

        inv.status = 'approved';
        inv.itc_state = 'pending';
        inv.version += 1;
        inv.updated_at = new Date().toISOString();

        return {
          data: { success: true, invoice_id: inv.id, version: inv.version, status: 'approved' },
          error: null,
        };
      }

      if (rpcName === 'reject_invoice') {
        const inv = invoicesTable.find((i) => i.id === args.p_invoice_id && i.deleted_at === null);
        if (!inv) return { data: null, error: new Error('Invoice not found') };

        if (inv.version !== args.p_expected_version) {
          return {
            data: null,
            error: {
              code: 'P0001',
              message: 'OPTIMISTIC_LOCK_CONFLICT',
            },
          };
        }

        inv.status = 'rejected';
        inv.version += 1;
        inv.updated_at = new Date().toISOString();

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
// Test Suite: Optimistic Concurrency Control
// ---------------------------------------------------------------------------
describe('Optimistic Concurrency Control Tests (src/tests/review/optimistic-lock.test.ts)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    invoicesTable = [];
    directInvoiceUpdateCalls = 0;
    forceRpcError = null;
    mockSupabase = createMockSupabase();

    currentSession = {
      user: { id: workerAId, email: 'workerA@apexfirm.in' } as any,
      firm: {
        id: firmId,
        name: 'Apex Accounting Partners',
        role: 'staff',
      },
      clients: [{ id: clientId, name: 'Om Sai Retailers', role: 'staff' }],
      home: '/app',
    };
  });

  it('guarantees serial updates: Worker A increments version from 1 to 2; stale Worker B is rejected with OPTIMISTIC_LOCK_CONFLICT', async () => {
    const invoiceId = crypto.randomUUID();

    // 1. Invoice starts at version = 1
    const invoice: SimulatedInvoice = {
      id: invoiceId,
      firm_id: firmId,
      client_id: clientId,
      document_id: crypto.randomUUID(),
      supplier_id: null,
      invoice_no: 'INV-CONCURRENCY-001',
      invoice_date: '2026-11-05',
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
    };
    invoicesTable.push(invoice);

    expect(invoice.version).toBe(1);

    // 2. Worker A saves edits with expectedVersion = 1 -> succeeds, version increments to 2
    currentSession!.user = { id: workerAId, email: 'workerA@apexfirm.in' } as any;

    const workerAResult = await saveEdits(
      invoiceId,
      {
        taxable_value: 12000,
        cgst: 1080,
        sgst: 1080,
        total: 14160,
        supplier_gstin: '27ABCDE1234F1Z0',
      },
      1 // Worker A expected version = 1
    );

    expect(workerAResult.success).toBe(true);
    expect(workerAResult.version).toBe(2);

    // Verify invoice in DB is now version = 2
    const invInDb = invoicesTable.find((i) => i.id === invoiceId);
    expect(invInDb!.version).toBe(2);

    // 3. Worker B attempts to save edits with stale expectedVersion = 1
    currentSession!.user = { id: workerBId, email: 'workerB@apexfirm.in' } as any;

    const workerBStaleEdit = await saveEdits(
      invoiceId,
      {
        taxable_value: 15000,
        cgst: 1350,
        sgst: 1350,
        total: 17700,
        supplier_gstin: '27ABCDE1234F1Z0',
      },
      1 // Stale expectedVersion = 1 !
    );

    // Worker B must be rejected with OPTIMISTIC_LOCK_CONFLICT
    expect(workerBStaleEdit.success).toBe(false);
    expect(workerBStaleEdit.conflict).toBe(true);
    expect(workerBStaleEdit.error).toMatch(/OPTIMISTIC_LOCK_CONFLICT/);

    // Ensure database was not updated by stale Worker B
    expect(invInDb!.version).toBe(2);
    expect(invInDb!.taxable_value).toBe(12000); // Kept Worker A's value!

    // 4. Worker B attempts to approve with stale expectedVersion = 1 -> rejected with OPTIMISTIC_LOCK_CONFLICT
    const workerBStaleApprove = await approve(invoiceId, 1);
    expect(workerBStaleApprove.success).toBe(false);
    expect(workerBStaleApprove.conflict).toBe(true);
    expect(workerBStaleApprove.error).toMatch(/OPTIMISTIC_LOCK_CONFLICT/);

    // Ensure status is still needs_review
    expect(invInDb!.status).toBe('needs_review');

    // 5. Worker B fetches fresh version (2) and retries -> succeeds, version increments to 3
    const freshVersion = invInDb!.version;
    expect(freshVersion).toBe(2);

    const workerBRetryApprove = await approve(invoiceId, freshVersion);
    expect(workerBRetryApprove.success).toBe(true);
    expect(workerBRetryApprove.status).toBe('approved');

    // Database is now approved and version = 3
    expect(invInDb!.status).toBe('approved');
    expect(invInDb!.itc_state).toBe('pending');
    expect(invInDb!.version).toBe(3);
  });

  it('handles concurrent race condition: only one worker succeeds when both submit expectedVersion = 2 simultaneously', async () => {
    const invoiceId = crypto.randomUUID();

    invoicesTable.push({
      id: invoiceId,
      firm_id: firmId,
      client_id: clientId,
      document_id: crypto.randomUUID(),
      supplier_id: null,
      invoice_no: 'INV-RACE-002',
      invoice_date: '2026-11-05',
      place_of_supply: '27',
      taxable_value: 20000,
      cgst: 1800,
      sgst: 1800,
      igst: 0,
      cess: 0,
      round_off: 0,
      total: 23600,
      status: 'needs_review',
      version: 2,
      flags: [],
      deleted_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    // Worker 1 and Worker 2 both submit saveEdits with expectedVersion = 2 concurrently
    const [res1, res2] = await Promise.all([
      saveEdits(
        invoiceId,
        {
          taxable_value: 22000,
          cgst: 1980,
          sgst: 1980,
          total: 25960,
          supplier_gstin: '27ABCDE1234F1Z0',
        },
        2
      ),
      saveEdits(
        invoiceId,
        {
          taxable_value: 24000,
          cgst: 2160,
          sgst: 2160,
          total: 28320,
          supplier_gstin: '27ABCDE1234F1Z0',
        },
        2
      ),
    ]);

    // Exactly one should succeed and one should fail with OPTIMISTIC_LOCK_CONFLICT
    const successCount = (res1.success ? 1 : 0) + (res2.success ? 1 : 0);
    const conflictCount = (res1.conflict ? 1 : 0) + (res2.conflict ? 1 : 0);

    expect(successCount).toBe(1);
    expect(conflictCount).toBe(1);

    const failedResult = res1.success ? res2 : res1;
    expect(failedResult.error).toMatch(/OPTIMISTIC_LOCK_CONFLICT/);

    // Final database version is 3
    const finalInv = invoicesTable.find((i) => i.id === invoiceId);
    expect(finalInv!.version).toBe(3);
  });

  it('enforces optimistic locking on reject() and retries cleanly with fresh version', async () => {
    const invoiceId = crypto.randomUUID();
    invoicesTable.push({
      id: invoiceId,
      firm_id: firmId,
      client_id: clientId,
      document_id: crypto.randomUUID(),
      supplier_id: null,
      invoice_no: 'INV-LOCK-REJECT',
      invoice_date: '2026-11-05',
      place_of_supply: '27',
      taxable_value: 10000,
      cgst: 900,
      sgst: 900,
      igst: 0,
      cess: 0,
      round_off: 0,
      total: 11800,
      status: 'needs_review',
      version: 2,
      flags: [],
      deleted_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    const staleReject = await reject(invoiceId, 'Torn scan', 1);
    expect(staleReject.success).toBe(false);
    expect(staleReject.conflict).toBe(true);
    expect(staleReject.error).toMatch(/OPTIMISTIC_LOCK_CONFLICT/);
    expect(invoicesTable[0].status).toBe('needs_review');
    expect(invoicesTable[0].version).toBe(2);

    const freshReject = await reject(invoiceId, 'Torn scan', 2);
    expect(freshReject.success).toBe(true);
    expect(freshReject.status).toBe('rejected');
    expect(freshReject.version).toBe(3);
    expect(invoicesTable[0].status).toBe('rejected');
    expect(invoicesTable[0].version).toBe(3);
  });

  it('fails closed without falling back to direct .update() when saveEdits, approve, or reject RPC fails', async () => {
    const invoiceId = crypto.randomUUID();
    invoicesTable.push({
      id: invoiceId,
      firm_id: firmId,
      client_id: clientId,
      document_id: crypto.randomUUID(),
      supplier_id: null,
      invoice_no: 'INV-NO-FALLBACK',
      invoice_date: '2026-11-05',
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

    forceRpcError = 'RPC execution error';

    const editRes = await saveEdits(invoiceId, { taxable_value: 999, total: 1179 }, 1);
    expect(editRes.success).toBe(false);
    expect(editRes.error).toContain('RPC execution error');

    const approveRes = await approve(invoiceId, 1);
    expect(approveRes.success).toBe(false);
    expect(approveRes.error).toContain('RPC execution error');

    const rejectRes = await reject(invoiceId, 'Blurry scan', 1);
    expect(rejectRes.success).toBe(false);
    expect(rejectRes.error).toContain('RPC execution error');

    expect(directInvoiceUpdateCalls).toBe(0);
    expect(invoicesTable[0].version).toBe(1);
    expect(invoicesTable[0].status).toBe('needs_review');
  });
});
