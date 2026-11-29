/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'node:crypto';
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

const firmId = '11111111-1111-4111-a111-111111111111';
const clientId = '22222222-2222-4222-a222-222222222222';
const staffUserId = '33333333-3333-4333-a333-333333333333';
const clientGstin = '27AABCU9603R1ZM';
const mismatchedGstin = '27AABCT9999R1Z9';

let currentSession: SessionContext | null = null;
let documentsTable: any[] = [];
let storageBuckets: Record<string, Record<string, Buffer>> = {};

function createPortalJson(gstin: string) {
  return JSON.stringify({
    gstin,
    fp: '042026',
    data: {
      docdata: {
        b2b: [
          {
            ctin: '27AABCS1429B1Z1',
            trdnm: 'Supplier Alpha Ltd',
            inv: [
              {
                inum: 'INV-001',
                idt: '15-04-2026',
                val: 5900,
                pos: '27',
                items: [
                  {
                    num: 1,
                    txval: 5000,
                    rt: 18,
                    camt: 450,
                    samt: 450,
                    iamt: 0,
                    csamt: 0,
                  },
                ],
              },
            ],
          },
        ],
      },
    },
  });
}

function createMockSupabase() {
  return {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: currentSession?.user ?? null },
        error: null,
      })),
    },
    storage: {
      from: vi.fn((bucketName: string) => ({
        download: vi.fn(async (path: string) => {
          const fileData = storageBuckets[bucketName]?.[path];
          if (!fileData) return { data: null, error: new Error('Not found') };
          return {
            data: {
              arrayBuffer: async () => fileData.buffer.slice(fileData.byteOffset, fileData.byteOffset + fileData.byteLength),
            },
            error: null,
          };
        }),
        upload: vi.fn(async (path: string, file: any) => {
          if (!storageBuckets[bucketName]) storageBuckets[bucketName] = {};
          storageBuckets[bucketName][path] = Buffer.from(await file.arrayBuffer());
          return { data: { path }, error: null };
        }),
      })),
    },
    from: vi.fn((tableName: string) => {
      let filteredDocs = [...documentsTable];

      const chain: any = {
        select: vi.fn((_cols?: string) => chain),
        eq: vi.fn((col: string, val: any) => {
          if (tableName === 'documents') {
            filteredDocs = filteredDocs.filter((r: any) => r[col] === val);
          }
          return chain;
        }),
        is: vi.fn((col: string, val: any) => {
          if (tableName === 'documents') {
            filteredDocs = filteredDocs.filter((r: any) => (val === null ? r[col] === null : r[col] === val));
          }
          return chain;
        }),
        maybeSingle: vi.fn(async () => ({ data: null, error: null })),
        single: vi.fn(async () => {
          if (tableName === 'clients') {
            return {
              data: {
                id: clientId,
                firm_id: firmId,
                gstin: clientGstin,
                trade_name: 'Apex Traders',
              },
              error: null,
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
        insert: vi.fn(async (payload: any) => {
          if (tableName === 'documents') {
            const row = { id: crypto.randomUUID(), ...payload, created_at: new Date().toISOString() };
            documentsTable.push(row);
            return {
              select: () => ({ single: async () => ({ data: row, error: null }) }),
            };
          }
          return { data: null, error: null };
        }),
      };
      return chain;
    }),
    rpc: vi.fn(async (rpcName: string, args: any) => {
      if (rpcName === 'import_gstr2b_batch') {
        const newImport = {
          id: crypto.randomUUID(),
          record_count: (args.p_records || []).length,
          is_recompute: false,
          return_period_fp: args.p_return_period_fp,
        };
        return { data: newImport, error: null };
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
  requireFirmRole: vi.fn(async () => currentSession),
}));

describe('GSTR-2B Recipient Mismatch Barrier Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    documentsTable = [];
    storageBuckets = { documents: {} };
    mockSupabase = createMockSupabase();

    currentSession = {
      user: { id: staffUserId, email: 'staff@taxfirm.in' } as any,
      firm: { id: firmId, name: 'Expert Tax Advisors', role: 'staff' },
      clients: [],
      home: '/app',
    };
  });

  it('blocks import when file recipient GSTIN differs from client GSTIN (uploadAndImport)', async () => {
    const jsonContent = createPortalJson(mismatchedGstin);
    const docId = 'doc-mismatch-1';
    const storagePath = `${clientId}/${docId}/mismatch.json`;

    storageBuckets.documents[storagePath] = Buffer.from(jsonContent, 'utf8');
    documentsTable.push({
      id: docId,
      client_id: clientId,
      firm_id: firmId,
      storage_path: storagePath,
      original_name: 'wrong_client_2b.json',
      mime_type: 'application/json',
      sha256: crypto.createHash('sha256').update(jsonContent).digest('hex'),
      deleted_at: null,
    });

    const result = await uploadAndImport(clientId, docId);

    expect(result.success).toBe(false);
    expect(result.requiresGstinConfirm).toBe(true);
    expect(result.clientGstin).toBe(clientGstin);
    expect(result.fileGstin).toBe(mismatchedGstin);
    expect(result.error).toMatch(/GSTIN mismatch/i);
    expect(result.error).toContain(mismatchedGstin);
    expect(result.error).toContain(clientGstin);
  });

  it('allows import to proceed when user explicitly sets confirmGstinMismatch: true', async () => {
    const jsonContent = createPortalJson(mismatchedGstin);
    const docId = 'doc-mismatch-2';
    const storagePath = `${clientId}/${docId}/mismatch_confirmed.json`;

    storageBuckets.documents[storagePath] = Buffer.from(jsonContent, 'utf8');
    documentsTable.push({
      id: docId,
      client_id: clientId,
      firm_id: firmId,
      storage_path: storagePath,
      original_name: 'wrong_client_2b.json',
      mime_type: 'application/json',
      sha256: crypto.createHash('sha256').update(jsonContent).digest('hex'),
      deleted_at: null,
    });

    const result = await uploadAndImport(clientId, docId, {
      confirmGstinMismatch: true,
    });

    expect(result.success).toBe(true);
    expect(result.recordCount).toBe(1);
  });

  it('blocks direct form import when recipient GSTIN differs unless confirmed', async () => {
    const jsonContent = createPortalJson(mismatchedGstin);
    const file = new File([jsonContent], 'other_client.json', { type: 'application/json' });

    const formData1 = new FormData();
    formData1.append('file', file);
    const blockedResult = await importGstr2bFileDirect(clientId, formData1);

    expect(blockedResult.success).toBe(false);
    expect(blockedResult.requiresGstinConfirm).toBe(true);

    const formData2 = new FormData();
    formData2.append('file', file);
    const allowedResult = await importGstr2bFileDirect(clientId, formData2, {
      confirmGstinMismatch: true,
    });

    expect(allowedResult.success).toBe(true);
    expect(allowedResult.recordCount).toBe(1);
  });
});
