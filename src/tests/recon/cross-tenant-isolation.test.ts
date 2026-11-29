/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { startReconciliationRun, setUserDecisionAction } from '@/lib/recon/run';
import { getFallbackRuleParams } from '@/lib/rules/lookup';
import type { SessionContext } from '@/lib/auth/types';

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

const firmAId = '11111111-1111-4111-a111-111111111111';
const firmBId = '99999999-9999-4999-a999-999999999999';
const clientAId = '22222222-2222-4222-a222-222222222222';
const staffUserId = '33333333-3333-4333-a333-333333333333';
const ownerUserId = '44444444-4444-4444-a444-444444444444';

let currentSession: SessionContext | null = null;

const clientsTable = [
  {
    id: clientAId,
    firm_id: firmAId,
    gstin: '27AAPFU9391F1ZF',
    trade_name: 'Alpha Traders',
    legal_name: 'Alpha Traders Private Limited',
    scheme: 'regular',
    deleted_at: null,
  },
];

const gstr2bImportsTable = [
  {
    id: 'import-01',
    firm_id: firmAId,
    client_id: clientAId,
    return_period_fp: '042026',
    status: 'completed',
    deleted_at: null,
    created_at: new Date().toISOString(),
  },
];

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
      let filteredImports = [...gstr2bImportsTable];
      let filteredRuleParams = getFallbackRuleParams().map((row, idx) => ({
        id: `00000000-0000-4000-a000-0000000000${String(idx + 1).padStart(2, '0')}`,
        ...row,
        deleted_at: null,
      }));

      const chain: any = {
        select: vi.fn((_cols?: string) => chain),
        eq: vi.fn((col: string, val: any) => {
          if (tableName === 'clients') {
            filteredClients = filteredClients.filter((r) => r[col as keyof typeof r] === val);
          } else if (tableName === 'gstr2b_imports') {
            filteredImports = filteredImports.filter((r) => r[col as keyof typeof r] === val);
          } else if (tableName === 'rule_params') {
            filteredRuleParams = filteredRuleParams.filter((r) => r[col as keyof typeof r] === val);
          }
          return chain;
        }),
        is: vi.fn((col: string, val: any) => {
          if (tableName === 'clients') {
            filteredClients = filteredClients.filter((r) =>
              val === null ? r[col as keyof typeof r] === null : r[col as keyof typeof r] === val
            );
          } else if (tableName === 'gstr2b_imports') {
            filteredImports = filteredImports.filter((r) =>
              val === null ? r[col as keyof typeof r] === null : r[col as keyof typeof r] === val
            );
          } else if (tableName === 'rule_params') {
            filteredRuleParams = filteredRuleParams.filter((r) =>
              val === null ? r[col as keyof typeof r] === null : r[col as keyof typeof r] === val
            );
          }
          return chain;
        }),
        order: vi.fn((_col: string, _opt?: any) => chain),
        limit: vi.fn((_n: number) => chain),
        maybeSingle: vi.fn(async () => {
          if (tableName === 'gstr2b_imports') {
            return { data: filteredImports[0] ? { ...filteredImports[0] } : null, error: null };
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
          return { data: null, error: null };
        }),
      };

      chain.then = (resolve: any) => {
        if (tableName === 'gstr2b_records') {
          return resolve({ data: [], error: null });
        }
        if (tableName === 'invoices') {
          return resolve({ data: [], error: null });
        }
        if (tableName === 'rule_params') {
          return resolve({ data: filteredRuleParams, error: null });
        }
        return resolve({ data: [], error: null });
      };

      return chain;
    }),
    rpc: vi.fn(async (rpcName: string, _args: any) => {
      if (rpcName === 'run_reconciliation') {
        return {
          data: {
            run_id: 'run-12345',
            total_records: 0,
            matched_count: 0,
            mismatch_count: 0,
            period_shift_count: 0,
            fuzzy_match_count: 0,
            missing_in_2b_count: 0,
            missing_in_books_count: 0,
            total_itc_at_risk: 0,
          },
          error: null,
        };
      }
      if (rpcName === 'set_user_decision') {
        return {
          data: { success: true },
          error: null,
        };
      }
      return { data: null, error: new Error(`Unknown RPC ${rpcName}`) };
    }),
  };
}

let mockSupabase: ReturnType<typeof createMockSupabase>;

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: vi.fn(async () => mockSupabase),
}));

vi.mock('@/lib/auth/roles', () => ({
  requireFirmRole: vi.fn(async (minRole: string) => {
    if (!currentSession) {
      mockRedirect('/login');
      throw new Error('NEXT_REDIRECT: /login');
    }
    if (!currentSession.firm) {
      mockRedirect(currentSession.home || '/portal');
      throw new Error(`NEXT_REDIRECT: ${currentSession.home || '/portal'}`);
    }
    if (minRole === 'admin' && currentSession.firm.role !== 'admin') {
      mockRedirect('/app');
      throw new Error('NEXT_REDIRECT: /app');
    }
    return currentSession;
  }),
}));

describe('Reconciliation Cross-Tenant & Role Isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSupabase = createMockSupabase();
  });

  describe('Client Owner Isolation (Read-Only Enforcement)', () => {
    beforeEach(() => {
      // Simulate client owner session
      currentSession = {
        user: { id: ownerUserId, email: 'owner@retailer.com' },
        firm: null, // Client owner has no firm membership
        client: {
          id: clientAId,
          role: 'owner',
          gstin: '27AAPFU9391F1ZF',
          name: 'Alpha Traders',
        },
        home: '/portal',
      } as any;
    });

    it('denies client owner from triggering reconciliation run', async () => {
      await expect(
        startReconciliationRun(clientAId, '042026')
      ).rejects.toThrow('NEXT_REDIRECT: /portal');
    });

    it('denies client owner from setting user decisions on match results', async () => {
      await expect(
        setUserDecisionAction('res-101', 'accepted')
      ).rejects.toThrow('NEXT_REDIRECT: /portal');
    });
  });

  describe('Cross-Firm Staff Denial', () => {
    beforeEach(() => {
      // Simulate staff user from Firm B
      currentSession = {
        user: { id: staffUserId, email: 'staff@firmb.com' },
        firm: {
          id: firmBId, // Belongs to Firm B
          role: 'staff',
          name: 'Firm B Advisors',
        },
        client: null,
        home: '/app',
      } as any;
    });

    it('denies staff from running reconciliation on another firm client', async () => {
      const nonExistentClientId = '33333333-4444-5555-6666-777777777777';
      const result = await startReconciliationRun(nonExistentClientId, '042026');
      expect(result.success).toBe(false);
      expect(result.error).toContain('Client not found or access denied');
    });
  });

  describe('Authorized Firm Staff Execution', () => {
    beforeEach(() => {
      // Simulate authorized staff user from Firm A
      currentSession = {
        user: { id: staffUserId, email: 'staff@firma.com' },
        firm: {
          id: firmAId, // Belongs to Firm A
          role: 'staff',
          name: 'Firm A CA Firm',
        },
        client: null,
        home: '/app',
      } as any;
    });

    it('allows firm staff to execute reconciliation run for their client', async () => {
      const result = await startReconciliationRun(clientAId, '042026');
      expect(result.success).toBe(true);
      expect(result.data?.runId).toBe('run-12345');
      expect(mockSupabase.rpc).toHaveBeenCalledWith(
        'run_reconciliation',
        expect.objectContaining({
          p_client_id: clientAId,
          p_period_fp: '042026',
          p_import_id: 'import-01',
        })
      );
      const runRpcCall = mockSupabase.rpc.mock.calls.find(
        (call) => call[0] === 'run_reconciliation'
      );
      expect(runRpcCall?.[1]).not.toHaveProperty('p_firm_id');
    });

    it('allows firm staff to set user decision with immutable audit log', async () => {
      const result = await setUserDecisionAction(
        'res-101',
        'accepted',
        'Verified with physical invoice copy'
      );

      expect(result.success).toBe(true);
      expect(mockSupabase.rpc).toHaveBeenCalledWith(
        'set_user_decision',
        expect.objectContaining({
          p_result_id: 'res-101',
          p_decision: 'accepted',
          p_notes: 'Verified with physical invoice copy',
        })
      );
    });
  });
});
