/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import { saveEdits, approve, reject, approveCleanBatch } from '@/lib/review/actions';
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
const ownerUserId = '99999999-9999-4999-a999-999999999999';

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
        if (tableName === 'invoices') {
          return resolve({ data: [...filteredInvoices], error: null });
        }
        return resolve({ data: [], error: null });
      };

      return chain;
    }),
    rpc: vi.fn(async (rpcName: string, args: any) => {
      // In PostgreSQL RLS, RPCs reject non-firm members with code 42501
      if (!currentSession?.firm) {
        return {
          data: null,
          error: {
            code: '42501',
            message: 'Access denied: caller is not a verified firm member',
          },
        };
      }
      return { data: { success: true }, error: null };
    }),
  };
}

let mockSupabase: ReturnType<typeof createMockSupabase>;

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: vi.fn(async () => mockSupabase),
}));

// Real role enforcement: client owners lack session.firm and get redirected
vi.mock('@/lib/auth/roles', () => ({
  requireFirmRole: vi.fn(async (minRole: string) => {
    if (!currentSession) {
      mockRedirect('/login');
      throw new Error('NEXT_REDIRECT: /login');
    }
    if (!currentSession.firm) {
      // Client owner redirected to /portal or /no-access
      mockRedirect(currentSession.home || '/portal');
      throw new Error(`NEXT_REDIRECT: ${currentSession.home || '/portal'}`);
    }
    const roles = ['staff', 'admin'];
    const userRole = currentSession.firm.role;
    if (roles.indexOf(userRole) < roles.indexOf(minRole)) {
      mockRedirect(currentSession.home || '/app');
      throw new Error(`NEXT_REDIRECT: ${currentSession.home || '/app'}`);
    }
    return {
      ...currentSession,
      firm: currentSession.firm,
    };
  }),
}));

// Helper to execute action and expect denial via either rejected redirect or error response
async function expectActionDenied(actionCall: Promise<any>) {
  try {
    const result = await actionCall;
    expect(result.success).toBe(false);
    expect(result.error || result.message).toBeDefined();
  } catch (error: any) {
    const msg = error instanceof Error ? error.message : String(error);
    expect(msg).toMatch(/NEXT_REDIRECT|Access denied|unauthorized|permission/i);
  }
}

// ---------------------------------------------------------------------------
// Test Suite: Owner Denied & Security RBAC Enforcement
// ---------------------------------------------------------------------------
describe('Security & RBAC Enforcement (src/tests/review/owner-denied.test.ts)', () => {
  let testInvoiceId: string;

  beforeEach(() => {
    vi.clearAllMocks();
    invoicesTable = [];
    mockSupabase = createMockSupabase();

    testInvoiceId = crypto.randomUUID();
    invoicesTable.push({
      id: testInvoiceId,
      firm_id: firmId,
      client_id: clientId,
      document_id: crypto.randomUUID(),
      supplier_id: null,
      invoice_no: 'INV-SAFE-001',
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
      version: 1,
      flags: [],
      deleted_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
  });

  describe('1. Authenticated as Client Owner (Portal User)', () => {
    beforeEach(() => {
      // Session represents a Client Owner (Shop Owner): firm is NULL
      currentSession = {
        user: { id: ownerUserId, email: 'owner@omsai.in' } as any,
        firm: null,
        clients: [{ id: clientId, name: 'Om Sai Retailers', role: 'owner' }],
        home: '/portal',
      };
    });

    it('denies client owner from altering invoice tax values or header edits via saveEdits', async () => {
      await expectActionDenied(
        saveEdits(
          testInvoiceId,
          {
            taxable_value: 10000, // Attempted malicious alteration
            total: 11800,
            supplier_gstin: '27ABCDE1234F1Z0',
          },
          1
        )
      );

      // Verify DB was NEVER altered
      const inv = invoicesTable.find((i) => i.id === testInvoiceId);
      expect(inv!.taxable_value).toBe(50000);
      expect(inv!.total).toBe(59000);
      expect(inv!.version).toBe(1);
    });

    it('denies client owner from triggering single invoice approval via approve', async () => {
      await expectActionDenied(approve(testInvoiceId, 1));

      // Verify invoice status remains 'needs_review'
      const inv = invoicesTable.find((i) => i.id === testInvoiceId);
      expect(inv!.status).toBe('needs_review');
      expect(inv!.version).toBe(1);
    });

    it('denies client owner from rejecting invoices via reject', async () => {
      await expectActionDenied(reject(testInvoiceId, 'Client trying to reject', 1));

      const inv = invoicesTable.find((i) => i.id === testInvoiceId);
      expect(inv!.status).toBe('needs_review');
      expect(inv!.version).toBe(1);
    });

    it('denies client owner from executing batch approvals via approveCleanBatch', async () => {
      await expectActionDenied(approveCleanBatch(clientId));

      const inv = invoicesTable.find((i) => i.id === testInvoiceId);
      expect(inv!.status).toBe('needs_review');
      expect(inv!.version).toBe(1);
    });
  });

  describe('2. Unauthenticated User (No Session)', () => {
    beforeEach(() => {
      currentSession = null;
    });

    it('denies unauthenticated call to saveEdits with redirect to /login', async () => {
      await expectActionDenied(
        saveEdits(
          testInvoiceId,
          {
            taxable_value: 5000,
            total: 5900,
          },
          1
        )
      );

      const inv = invoicesTable.find((i) => i.id === testInvoiceId);
      expect(inv!.taxable_value).toBe(50000);
      expect(inv!.version).toBe(1);
    });

    it('denies unauthenticated call to approve', async () => {
      await expectActionDenied(approve(testInvoiceId, 1));

      const inv = invoicesTable.find((i) => i.id === testInvoiceId);
      expect(inv!.status).toBe('needs_review');
      expect(inv!.version).toBe(1);
    });

    it('denies unauthenticated call to reject', async () => {
      await expectActionDenied(reject(testInvoiceId, 'Unauthenticated reject', 1));

      const inv = invoicesTable.find((i) => i.id === testInvoiceId);
      expect(inv!.status).toBe('needs_review');
    });

    it('denies unauthenticated call to approveCleanBatch', async () => {
      await expectActionDenied(approveCleanBatch(clientId));

      const inv = invoicesTable.find((i) => i.id === testInvoiceId);
      expect(inv!.status).toBe('needs_review');
    });
  });
});
