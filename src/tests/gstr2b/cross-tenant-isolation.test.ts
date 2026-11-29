/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { uploadAndImport, importGstr2bFileDirect } from '@/lib/gstr2b/import';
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
const clientOfFirmBId = '22222222-2222-4222-a222-222222222222';
const staffUserId = '33333333-3333-4333-a333-333333333333';

let currentSession: SessionContext | null = null;
let clientsTable: any[] = [];
let documentsTable: any[] = [];

function createMockSupabase() {
  return {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: currentSession?.user ?? null },
        error: null,
      })),
    },
    storage: {
      from: vi.fn(() => ({
        download: vi.fn(async () => ({ data: null, error: null })),
      })),
    },
    from: vi.fn((tableName: string) => {
      let filteredClients = [...clientsTable];
      let filteredDocs = [...documentsTable];

      const chain: any = {
        select: vi.fn((_cols?: string) => chain),
        eq: vi.fn((col: string, val: any) => {
          if (tableName === 'clients') {
            filteredClients = filteredClients.filter((r: any) => r[col] === val);
          } else if (tableName === 'documents') {
            filteredDocs = filteredDocs.filter((r: any) => r[col] === val);
          }
          return chain;
        }),
        is: vi.fn((col: string, val: any) => {
          if (tableName === 'clients') {
            filteredClients = filteredClients.filter((r: any) => (val === null ? r[col] === null : r[col] === val));
          } else if (tableName === 'documents') {
            filteredDocs = filteredDocs.filter((r: any) => (val === null ? r[col] === null : r[col] === val));
          }
          return chain;
        }),
        single: vi.fn(async () => {
          if (tableName === 'clients') {
            return {
              data: filteredClients[0] ? { ...filteredClients[0] } : null,
              error: filteredClients[0] ? null : new Error('Client not found'),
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
      };
      return chain;
    }),
    rpc: vi.fn(async () => ({ data: null, error: null })),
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
    return currentSession;
  }),
}));

describe('GSTR-2B Cross-Tenant Isolation Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clientsTable = [];
    documentsTable = [];
    mockSupabase = createMockSupabase();

    // Staff member of Firm A
    currentSession = {
      user: { id: staffUserId, email: 'staffA@firma.in' } as any,
      firm: { id: firmAId, name: 'Firm Alpha', role: 'staff' },
      clients: [],
      home: '/app',
    };
  });

  it('blocks uploadAndImport for client belonging to a different firm', async () => {
    // Client belongs to Firm B
    clientsTable.push({
      id: clientOfFirmBId,
      firm_id: firmBId,
      gstin: '27AABCU9603R1ZM',
      trade_name: 'Firm B Client',
      deleted_at: null,
    });

    const docId = 'doc-b-1';
    documentsTable.push({
      id: docId,
      client_id: clientOfFirmBId,
      firm_id: firmBId,
      storage_path: 'path/to/doc',
      original_name: '2b.json',
      deleted_at: null,
    });

    const result = await uploadAndImport(clientOfFirmBId, docId);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/different firm/i);
  });

  it('blocks direct form import for client belonging to a different firm', async () => {
    clientsTable.push({
      id: clientOfFirmBId,
      firm_id: firmBId,
      gstin: '27AABCU9603R1ZM',
      trade_name: 'Firm B Client',
      deleted_at: null,
    });

    const file = new File(['{}'], 'file.json', { type: 'application/json' });
    const formData = new FormData();
    formData.append('file', file);

    const result = await importGstr2bFileDirect(clientOfFirmBId, formData);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/different firm/i);
  });

  it('rejects import when client is soft-deleted', async () => {
    clientsTable.push({
      id: 'deleted-client-id',
      firm_id: firmAId,
      gstin: '27AABCU9603R1ZM',
      deleted_at: '2026-05-01T00:00:00Z',
    });

    const result = await uploadAndImport('deleted-client-id', 'doc-1');
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/not found/i);
  });

  it('rejects import when document is soft-deleted or belongs to another client', async () => {
    clientsTable.push({
      id: 'valid-client-id',
      firm_id: firmAId,
      gstin: '27AABCU9603R1ZM',
      deleted_at: null,
    });

    // Document marked deleted
    documentsTable.push({
      id: 'deleted-doc-id',
      client_id: 'valid-client-id',
      firm_id: firmAId,
      deleted_at: '2026-05-01T00:00:00Z',
    });

    const result = await uploadAndImport('valid-client-id', 'deleted-doc-id');
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/not found for this client/i);
  });

  it('enforces firm role permission: non-firm users are rejected with redirect', async () => {
    // Owner portal user without firm membership
    currentSession = {
      user: { id: 'owner-user', email: 'owner@client.com' } as any,
      firm: null,
      clients: [{ id: clientOfFirmBId, name: 'Client B', role: 'owner' }],
      home: '/portal',
    };

    const file = new File(['{}'], 'file.json', { type: 'application/json' });
    const formData = new FormData();
    formData.append('file', file);

    await expect(importGstr2bFileDirect(clientOfFirmBId, formData)).rejects.toThrow('NEXT_REDIRECT');
    expect(mockRedirect).toHaveBeenCalledWith('/no-access');
  });
});
