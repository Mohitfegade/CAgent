/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { approveAndGenerateExportAction } from '@/lib/exports/actions';
import { getExportsForPeriod } from '@/lib/exports/queries';
import { importSalesCsvAction } from '@/lib/sales/actions';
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

vi.mock('next/server', () => ({
  connection: vi.fn(async () => {}),
}));

vi.mock('@/lib/env', () => ({
  checkIsDemoMode: vi.fn(() => false),
}));

// ---------------------------------------------------------------------------
// Test Tenancy Constants
// ---------------------------------------------------------------------------
const firmAId = '11111111-1111-4111-a111-111111111111';
const firmBId = '22222222-2222-4222-a222-222222222222';

const clientAId = 'aaaa1111-1111-4111-a111-111111111111'; // Belongs to Firm A
const clientBId = 'bbbb2222-2222-4222-a222-222222222222'; // Belongs to Firm B

const staffAUserId = 'user-staff-a-111';
const ownerUserId = 'user-owner-retailer-999';

let currentSession: SessionContext | null = null;

// Simulated database tables
interface MockClient {
  id: string;
  firm_id: string;
  gstin: string;
  legal_name: string;
  trade_name: string;
  deleted_at: string | null;
}

interface MockExport {
  id: string;
  firm_id: string;
  client_id: string;
  period_fp: string;
  kind: string;
  payload_hash: string;
  created_by: string | null;
  approved_by: string | null;
  deleted_at: string | null;
}

const clientsTable: MockClient[] = [
  {
    id: clientAId,
    firm_id: firmAId,
    gstin: '27AAPFU0939F1ZV',
    legal_name: 'Firm A Client Limited',
    trade_name: 'Firm A Client',
    deleted_at: null,
  },
  {
    id: clientBId,
    firm_id: firmBId,
    gstin: '24AAACH6789K1Z4',
    legal_name: 'Firm B Client Limited',
    trade_name: 'Firm B Client',
    deleted_at: null,
  },
];

let exportsTable: MockExport[] = [];

// ---------------------------------------------------------------------------
// Mock Supabase Factory with RLS Isolation Logic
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
      let filteredClients = [...clientsTable];
      let filteredExports = [...exportsTable];

      // Enforce RLS filtering
      if (tableName === 'clients') {
        if (!currentSession) {
          filteredClients = [];
        } else if (currentSession.firm) {
          // Firm member only sees their firm's clients
          filteredClients = filteredClients.filter(
            (c) => c.firm_id === currentSession!.firm!.id
          );
        } else if (currentSession.clients && currentSession.clients.length > 0) {
          // Client owner only sees their own clients
          const clientIds = new Set(currentSession.clients.map((cl) => cl.id));
          filteredClients = filteredClients.filter((c) => clientIds.has(c.id));
        }
      }

      if (tableName === 'exports') {
        if (!currentSession || !currentSession.firm) {
          // Migration 190 exports_select: is_firm_member(firm_id) or is_platform_admin()
          // Client owners and unauthenticated callers receive zero rows
          filteredExports = [];
        } else {
          filteredExports = filteredExports.filter(
            (e) => e.firm_id === currentSession!.firm!.id
          );
        }
      }

      const chain: any = {
        select: vi.fn((_cols?: string) => chain),
        eq: vi.fn((col: string, val: any) => {
          if (tableName === 'clients') {
            filteredClients = filteredClients.filter((r: any) => r[col] === val);
          } else if (tableName === 'exports') {
            filteredExports = filteredExports.filter((r: any) => r[col] === val);
          }
          return chain;
        }),
        is: vi.fn((col: string, val: any) => {
          if (tableName === 'clients') {
            filteredClients = filteredClients.filter((r: any) =>
              val === null ? r[col] === null : r[col] === val
            );
          } else if (tableName === 'exports') {
            filteredExports = filteredExports.filter((r: any) =>
              val === null ? r[col] === null : r[col] === val
            );
          }
          return chain;
        }),
        order: vi.fn((_col: string, _opt?: any) => chain),
        delete: vi.fn(() => {
          isDeleteOperation = true;
          return chain;
        }),
        maybeSingle: vi.fn(async () => {
          if (tableName === 'clients') {
            return { data: filteredClients[0] ? { ...filteredClients[0] } : null, error: null };
          }
          if (tableName === 'exports') {
            return { data: filteredExports[0] ? { ...filteredExports[0] } : null, error: null };
          }
          return { data: null, error: null };
        }),
        single: vi.fn(async () => {
          if (tableName === 'clients') {
            return {
              data: filteredClients[0] ? { ...filteredClients[0] } : null,
              error: filteredClients[0] ? null : new Error('Client not found'),
            };
          }
          return { data: null, error: new Error('Record not found') };
        }),
      };

      let isDeleteOperation = false;

      chain.then = (resolve: any) => {
        if (isDeleteOperation && tableName === 'exports') {
          // Migration 190 exports_delete policy: requires is_firm_admin(firm_id)
          if (!currentSession?.firm || currentSession.firm.role !== 'admin') {
            return resolve({
              data: null,
              error: new Error('new row violates row-level security policy for table "exports"'),
            });
          }
          return resolve({ data: null, error: null });
        }
        if (tableName === 'exports') {
          return resolve({ data: filteredExports, error: null });
        }
        if (tableName === 'clients') {
          return resolve({ data: filteredClients, error: null });
        }
        return resolve({ data: [], error: null });
      };

      return chain;
    }),
    rpc: vi.fn(async (rpcName: string, args: any) => {
      if (rpcName === 'create_export') {
        // Enforce Migration 190 create_export security checks
        if (!currentSession?.user) {
          throw new Error('UNAUTHENTICATED');
        }

        const client = clientsTable.find((c) => c.id === args.p_client_id);
        if (!client) {
          throw new Error('CLIENT_NOT_FOUND');
        }

        if (!currentSession.firm || currentSession.firm.id !== client.firm_id) {
          throw new Error('FORBIDDEN_NOT_FIRM_MEMBER');
        }

        return {
          data: {
            id: 'export-new-001',
            status: 'approved',
            payload_hash: args.p_payload_hash,
          },
          error: null,
        };
      }
      return { data: null, error: new Error(`Unknown RPC: ${rpcName}`) };
    }),
  };
}

let mockSupabase: ReturnType<typeof createMockSupabase>;

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: vi.fn(async () => mockSupabase),
}));

vi.mock('@/lib/clients/queries', () => ({
  getClientById: vi.fn(async (cid: string) => {
    // Mimic RLS enforcement on client fetch
    if (!currentSession) return null;
    const client = clientsTable.find((c) => c.id === cid);
    if (!client) return null;
    if (currentSession.firm && client.firm_id !== currentSession.firm.id) {
      return null; // Cross-firm isolation
    }
    return client;
  }),
}));

vi.mock('@/lib/auth/roles', () => ({
  requireFirmRole: vi.fn(async (minRole: string = 'staff') => {
    if (!currentSession || !currentSession.user) {
      mockRedirect('/login');
      throw new Error('NEXT_REDIRECT: /login');
    }
    if (!currentSession.firm) {
      // Client owners have firm === null
      mockRedirect(currentSession.home || '/portal');
      throw new Error(`NEXT_REDIRECT: ${currentSession.home || '/portal'}`);
    }
    if (minRole === 'admin' && currentSession.firm.role !== 'admin') {
      mockRedirect(currentSession.home || '/app');
      throw new Error('NEXT_REDIRECT: /app');
    }
    return currentSession;
  }),
}));

// ---------------------------------------------------------------------------
// Test Suite: Tenancy Isolation
// ---------------------------------------------------------------------------
describe('Exports & Sales Multi-Tenant Isolation (tenancy.test.ts)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSupabase = createMockSupabase();

    // Populate exports table with artifacts belonging to both firms
    exportsTable = [
      {
        id: 'export-firm-a-01',
        firm_id: firmAId,
        client_id: clientAId,
        period_fp: '042026',
        kind: 'ims_action_sheet',
        payload_hash: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        created_by: staffAUserId,
        approved_by: staffAUserId,
        deleted_at: null,
      },
      {
        id: 'export-firm-b-01',
        firm_id: firmBId,
        client_id: clientBId,
        period_fp: '042026',
        kind: 'ims_action_sheet',
        payload_hash: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        created_by: 'user-staff-b-222',
        approved_by: 'user-staff-b-222',
        deleted_at: null,
      },
    ];
  });

  // -------------------------------------------------------------------------
  // 1. Cross-Firm Tenancy Isolation
  // -------------------------------------------------------------------------
  describe('1. Cross-Firm Tenancy Isolation (Firm A vs Firm B)', () => {
    beforeEach(() => {
      // Session as Firm A staff
      currentSession = {
        user: { id: staffAUserId, email: 'staff@firma.com' } as any,
        firm: { id: firmAId, role: 'staff', name: 'CA Firm A' } as any,
        clients: [],
        home: '/app',
      };
    });

    it('allows Firm A staff to query exports for Firm A client', async () => {
      const exports = await getExportsForPeriod(clientAId, '042026');
      expect(exports).toHaveLength(1);
      expect(exports[0].id).toBe('export-firm-a-01');
      expect(exports[0].client_id).toBe(clientAId);
    });

    it('prevents Firm A staff from querying exports for Firm B client (returns 0 rows via RLS)', async () => {
      // Firm A staff attempts to query exports belonging to Firm B client
      const exports = await getExportsForPeriod(clientBId, '042026');
      expect(exports).toHaveLength(0);
    });

    it('rejects RPC create_export when Firm A staff targets Firm B client with FORBIDDEN_NOT_FIRM_MEMBER', async () => {
      await expect(
        mockSupabase.rpc('create_export', {
          p_client_id: clientBId, // Firm B's client!
          p_period_fp: '042026',
          p_kind: 'ims_action_sheet',
          p_payload_hash: '1111111111111111111111111111111111111111111111111111111111111111',
        })
      ).rejects.toThrow('FORBIDDEN_NOT_FIRM_MEMBER');
    });

    it('prevents Firm A staff from importing sales CSV for Firm B client', async () => {
      const csv = `Invoice No,Invoice Date,Customer GSTIN,Customer Name,Place of Supply,Taxable Value,GST Rate,Total
INV-001,2026-04-10,27AAPFU0939F1ZV,Buyer,27,10000,18,11800`;

      const result = await importSalesCsvAction(clientBId, csv); // Client B!
      expect(result.success).toBe(false);
      expect(result.error).toBe('Client not found');
    });
  });

  // -------------------------------------------------------------------------
  // 2. Client Owner Role Isolation (Exports are Accountant-Only)
  // -------------------------------------------------------------------------
  describe('2. Client Owner Role Isolation (Exports are Accountant-Only)', () => {
    beforeEach(() => {
      // Session as Client Owner (SME merchant retail user with NO firm membership)
      currentSession = {
        user: { id: ownerUserId, email: 'merchant@store.com' } as any,
        firm: null, // Client owner is NOT a firm member
        clients: [
          {
            id: clientAId,
            role: 'owner',
            gstin: '27AAPFU0939F1ZV',
            name: 'Firm A Client',
          } as any,
        ],
        home: '/portal',
      };
    });

    it('redirects client owner away when attempting to generate exports', async () => {
      const res = await approveAndGenerateExportAction(clientAId, '042026', 'ims_action_sheet');
      expect(res.success).toBe(false);
      expect(res.error).toContain('NEXT_REDIRECT');
      expect(mockRedirect).toHaveBeenCalledWith('/portal');
    });

    it('redirects client owner away when attempting to import sales CSV', async () => {
      const csv = `Invoice No,Invoice Date,Customer GSTIN,Customer Name,Place of Supply,Taxable Value,GST Rate,Total
INV-001,2026-04-10,27AAPFU0939F1ZV,Buyer,27,10000,18,11800`;

      const res = await importSalesCsvAction(clientAId, csv);
      expect(res.success).toBe(false);
      expect(res.error).toContain('NEXT_REDIRECT');
      expect(mockRedirect).toHaveBeenCalledWith('/portal');
    });

    it('returns zero exports to client owner due to RLS exports_select policy', async () => {
      const exports = await getExportsForPeriod(clientAId, '042026');
      expect(exports).toHaveLength(0);
    });

    it('rejects direct RPC create_export call from client owner with FORBIDDEN_NOT_FIRM_MEMBER', async () => {
      await expect(
        mockSupabase.rpc('create_export', {
          p_client_id: clientAId,
          p_period_fp: '042026',
          p_kind: 'ims_action_sheet',
          p_payload_hash: '2222222222222222222222222222222222222222222222222222222222222222',
        })
      ).rejects.toThrow('FORBIDDEN_NOT_FIRM_MEMBER');
    });

    it('rejects deletion of exports by client owner via exports_delete policy', async () => {
      const deleteResult = await mockSupabase
        .from('exports')
        .delete()
        .eq('id', 'export-firm-a-01');

      expect(deleteResult.error).not.toBeNull();
      expect(deleteResult.error?.message).toContain('row-level security');
    });
  });

  // -------------------------------------------------------------------------
  // 3. Unauthenticated Callers
  // -------------------------------------------------------------------------
  describe('3. Unauthenticated Callers', () => {
    beforeEach(() => {
      currentSession = null;
    });

    it('redirects unauthenticated caller attempting to generate export to /login', async () => {
      const res = await approveAndGenerateExportAction(clientAId, '042026', 'ims_action_sheet');
      expect(res.success).toBe(false);
      expect(res.error).toContain('NEXT_REDIRECT');
      expect(mockRedirect).toHaveBeenCalledWith('/login');
    });

    it('redirects unauthenticated caller attempting to import sales CSV to /login', async () => {
      const csv = `Invoice No,Invoice Date,Customer GSTIN,Customer Name,Place of Supply,Taxable Value,GST Rate,Total
INV-001,2026-04-10,27AAPFU0939F1ZV,Buyer,27,10000,18,11800`;

      const res = await importSalesCsvAction(clientAId, csv);
      expect(res.success).toBe(false);
      expect(res.error).toContain('NEXT_REDIRECT');
      expect(mockRedirect).toHaveBeenCalledWith('/login');
    });

    it('rejects direct RPC call from unauthenticated caller with UNAUTHENTICATED', async () => {
      await expect(
        mockSupabase.rpc('create_export', {
          p_client_id: clientAId,
          p_period_fp: '042026',
          p_kind: 'ims_action_sheet',
          p_payload_hash: '3333333333333333333333333333333333333333333333333333333333333333',
        })
      ).rejects.toThrow('UNAUTHENTICATED');
    });
  });
});
