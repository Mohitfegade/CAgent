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

let currentSession: SessionContext | null = null;
let documentsTable: any[] = [];
let gstr2bImportsTable: any[] = [];
let storageBuckets: Record<string, Record<string, Buffer>> = {};

function createPortalJson(invNumber: string) {
  return JSON.stringify({
    gstin: clientGstin,
    fp: '042026',
    data: {
      docdata: {
        b2b: [
          {
            ctin: '27AABCS1429B1Z1',
            trdnm: 'Supplier Alpha Ltd',
            inv: [
              {
                inum: invNumber,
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
      let filteredImports = [...gstr2bImportsTable];

      const chain: any = {
        select: vi.fn((_cols?: string) => chain),
        eq: vi.fn((col: string, val: any) => {
          if (tableName === 'documents') {
            filteredDocs = filteredDocs.filter((r: any) => r[col] === val);
          } else if (tableName === 'gstr2b_imports') {
            filteredImports = filteredImports.filter((r: any) => r[col] === val);
          }
          return chain;
        }),
        is: vi.fn((col: string, val: any) => {
          if (tableName === 'documents') {
            filteredDocs = filteredDocs.filter((r: any) => (val === null ? r[col] === null : r[col] === val));
          } else if (tableName === 'gstr2b_imports') {
            filteredImports = filteredImports.filter((r: any) => (val === null ? r[col] === null : r[col] === val));
          }
          return chain;
        }),
        maybeSingle: vi.fn(async () => {
          if (tableName === 'gstr2b_imports') {
            return { data: filteredImports[0] ? { ...filteredImports[0] } : null, error: null };
          }
          return { data: null, error: null };
        }),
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
        const isRecompute = gstr2bImportsTable.some(
          (imp) => imp.client_id === args.p_client_id && imp.return_period_fp === args.p_return_period_fp && imp.status === 'completed'
        );

        const newImport = {
          id: crypto.randomUUID(),
          firm_id: firmId,
          client_id: args.p_client_id,
          return_period_fp: args.p_return_period_fp,
          file_hash: args.p_file_hash,
          record_count: (args.p_records || []).length,
          status: 'completed',
          created_at: new Date().toISOString(),
          deleted_at: null,
        };
        gstr2bImportsTable.push(newImport);

        return {
          data: {
            import_id: newImport.id,
            record_count: newImport.record_count,
            is_recompute: isRecompute,
            return_period_fp: args.p_return_period_fp,
          },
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
  requireFirmRole: vi.fn(async () => currentSession),
}));

describe('GSTR-2B Duplicate & Recompute Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    documentsTable = [];
    gstr2bImportsTable = [];
    storageBuckets = { documents: {} };
    mockSupabase = createMockSupabase();

    currentSession = {
      user: { id: staffUserId, email: 'staff@taxfirm.in' } as any,
      firm: { id: firmId, name: 'Expert Tax Advisors', role: 'staff' },
      clients: [],
      home: '/app',
    };
  });

  it('rejects duplicate file with identical hash via uploadAndImport', async () => {
    const jsonContent = createPortalJson('INV-001');
    const hash = crypto.createHash('sha256').update(jsonContent).digest('hex');

    // Seed existing completed import with this hash
    gstr2bImportsTable.push({
      id: 'import-existing-1',
      client_id: clientId,
      return_period_fp: '042026',
      file_hash: hash,
      status: 'completed',
      created_at: '2026-05-14T10:00:00Z',
      deleted_at: null,
    });

    const docId = 'doc-dup-1';
    const storagePath = `${clientId}/${docId}/gstr2b.json`;
    storageBuckets.documents[storagePath] = Buffer.from(jsonContent, 'utf8');
    documentsTable.push({
      id: docId,
      client_id: clientId,
      firm_id: firmId,
      storage_path: storagePath,
      original_name: 'GSTR2B_042026.json',
      mime_type: 'application/json',
      sha256: hash,
      deleted_at: null,
    });

    const result = await uploadAndImport(clientId, docId);

    expect(result.success).toBe(false);
    expect(result.duplicate).toBe(true);
    expect(result.error).toMatch(/already imported/i);
    expect(result.error).toContain('042026');
  });

  it('rejects duplicate file with identical hash via direct form upload', async () => {
    const jsonContent = createPortalJson('INV-001');
    const hash = crypto.createHash('sha256').update(jsonContent).digest('hex');

    gstr2bImportsTable.push({
      id: 'import-existing-2',
      client_id: clientId,
      return_period_fp: '042026',
      file_hash: hash,
      status: 'completed',
      created_at: '2026-05-14T10:00:00Z',
      deleted_at: null,
    });

    const file = new File([jsonContent], 'GSTR2B_042026.json', { type: 'application/json' });
    const formData = new FormData();
    formData.append('file', file);

    const result = await importGstr2bFileDirect(clientId, formData);

    expect(result.success).toBe(false);
    expect(result.duplicate).toBe(true);
    expect(result.error).toMatch(/already imported/i);
  });

  it('flags is_recompute when re-importing period with updated/amended file', async () => {
    // 1st import for 042026
    const firstContent = createPortalJson('INV-001');
    const firstFile = new File([firstContent], 'GSTR2B_042026_v1.json', { type: 'application/json' });
    const formData1 = new FormData();
    formData1.append('file', firstFile);

    const firstResult = await importGstr2bFileDirect(clientId, formData1);
    expect(firstResult.success).toBe(true);
    expect(firstResult.isRecompute).toBe(false);

    // 2nd import for same period 042026 with different content (amendment / new bill)
    const updatedContent = createPortalJson('INV-002');
    const updatedFile = new File([updatedContent], 'GSTR2B_042026_v2.json', { type: 'application/json' });
    const formData2 = new FormData();
    formData2.append('file', updatedFile);

    const secondResult = await importGstr2bFileDirect(clientId, formData2);
    expect(secondResult.success).toBe(true);
    expect(secondResult.isRecompute).toBe(true);
    expect(secondResult.returnPeriodFp).toBe('042026');
  });
});
