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

// Test IDs & constants
const firmId = '11111111-1111-4111-a111-111111111111';
const clientId = '22222222-2222-4222-a222-222222222222';
const staffUserId = '33333333-3333-4333-a333-333333333333';
const clientGstin = '27AABCU9603R1ZM';

let currentSession: SessionContext | null = null;
let documentsTable: any[] = [];
let gstr2bImportsTable: any[] = [];
let gstr2bRecordsTable: any[] = [];
let storageBuckets: Record<string, Record<string, Buffer>> = {};

function createSamplePortalJson(gstin = clientGstin, fp = '042026') {
  return JSON.stringify({
    gstin,
    fp,
    gendt: '14-05-2026',
    data: {
      docdata: {
        b2b: [
          {
            ctin: '27AABCS1429B1Z1',
            trdnm: 'Supplier Alpha Ltd',
            supfildt: '11-05-2026',
            inv: [
              {
                inum: 'INV-2026-001',
                idt: '15-04-2026',
                val: 11800,
                pos: '27',
                rev: 'N',
                itcavl: 'Y',
                items: [
                  {
                    num: 1,
                    txval: 10000,
                    rt: 18,
                    camt: 900,
                    samt: 900,
                    iamt: 0,
                    csamt: 0,
                  },
                ],
              },
            ],
          },
        ],
        cdnr: [
          {
            ctin: '27AABCS1429B1Z1',
            trdnm: 'Supplier Alpha Ltd',
            supfildt: '11-05-2026',
            nt: [
              {
                nt_num: 'CN-2026-001',
                nt_dt: '20-04-2026',
                val: 1180,
                ntty: 'C',
                itcavl: 'Y',
                items: [
                  {
                    num: 1,
                    txval: 1000,
                    rt: 18,
                    camt: 90,
                    samt: 90,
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
        error: currentSession ? null : new Error('Not authenticated'),
      })),
    },
    storage: {
      from: vi.fn((bucketName: string) => ({
        download: vi.fn(async (path: string) => {
          const fileData = storageBuckets[bucketName]?.[path];
          if (!fileData) {
            return { data: null, error: new Error('File not found in storage') };
          }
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
                legal_name: 'Apex Traders Private Limited',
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
            const row = {
              id: payload.id || crypto.randomUUID(),
              ...payload,
              created_at: new Date().toISOString(),
              deleted_at: null,
            };
            documentsTable.push(row);
            return {
              select: () => ({
                single: async () => ({ data: row, error: null }),
              }),
            };
          }
          return { data: null, error: null };
        }),
      };

      return chain;
    }),
    rpc: vi.fn(async (rpcName: string, args: any) => {
      if (rpcName === 'import_gstr2b_batch') {
        const importId = crypto.randomUUID();
        const records = args.p_records || [];
        const isRecompute = gstr2bImportsTable.some(
          (imp) => imp.client_id === args.p_client_id && imp.return_period_fp === args.p_return_period_fp
        );

        const newImport = {
          id: importId,
          firm_id: firmId,
          client_id: args.p_client_id,
          return_period_fp: args.p_return_period_fp,
          file_hash: args.p_file_hash,
          record_count: records.length,
          status: 'completed',
          created_at: new Date().toISOString(),
          deleted_at: null,
        };
        gstr2bImportsTable.push(newImport);

        for (const rec of records) {
          gstr2bRecordsTable.push({
            id: crypto.randomUUID(),
            import_id: importId,
            ...rec,
          });
        }

        return {
          data: {
            import_id: importId,
            record_count: records.length,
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
  requireFirmRole: vi.fn(async (_minRole: string) => {
    if (!currentSession?.firm) {
      mockRedirect('/no-access');
      throw new Error('NEXT_REDIRECT: /no-access');
    }
    return currentSession;
  }),
}));

describe('GSTR-2B Import Workflow Integration Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    documentsTable = [];
    gstr2bImportsTable = [];
    gstr2bRecordsTable = [];
    storageBuckets = { documents: {} };
    mockSupabase = createMockSupabase();

    currentSession = {
      user: {
        id: staffUserId,
        email: 'staff@taxfirm.in',
      } as any,
      firm: {
        id: firmId,
        name: 'Expert Tax Advisors',
        role: 'staff',
      },
      clients: [],
      home: '/app',
    };
  });

  it('imports portal JSON end-to-end via uploadAndImport', async () => {
    const jsonContent = createSamplePortalJson();
    const docId = 'doc-100-portal-json';
    const storagePath = `${clientId}/${docId}/gstr2b.json`;

    // Seed document in DB and storage
    storageBuckets.documents[storagePath] = Buffer.from(jsonContent, 'utf8');
    documentsTable.push({
      id: docId,
      client_id: clientId,
      firm_id: firmId,
      storage_path: storagePath,
      original_name: 'GSTR2B_27AABCU9603R1ZM_042026.json',
      mime_type: 'application/json',
      sha256: crypto.createHash('sha256').update(jsonContent).digest('hex'),
      deleted_at: null,
    });

    const result = await uploadAndImport(clientId, docId);

    expect(result.success).toBe(true);
    expect(result.importId).toBeDefined();
    expect(result.recordCount).toBe(2); // 1 B2B + 1 CDNR
    expect(result.returnPeriodFp).toBe('042026');
    expect(result.summary).toBeDefined();
    expect(result.summary?.b2bCount).toBe(1);
    expect(result.summary?.cdnrCount).toBe(1);

    // B2B: 10000 taxable, CDNR: -1000 taxable -> Net taxable = 9000
    expect(result.summary?.totalTaxable).toBe(9000);
    expect(result.summary?.totalCgst).toBe(810);
    expect(result.summary?.totalSgst).toBe(810);

    // Verify records were inserted into DB table
    expect(gstr2bRecordsTable.length).toBe(2);
    const b2bRec = gstr2bRecordsTable.find((r) => r.section === 'b2b');
    const cdnrRec = gstr2bRecordsTable.find((r) => r.section === 'cdnr');

    expect(b2bRec.doc_no).toBe('INV-2026-001');
    expect(b2bRec.doc_no_norm).toBe('INV20261');
    expect(b2bRec.taxable_value).toBe(10000);

    expect(cdnrRec.is_credit_note).toBe(true);
    expect(cdnrRec.doc_no).toBe('CN-2026-001');
    expect(cdnrRec.taxable_value).toBe(-1000); // Inverted sign
  });

  it('imports portal JSON end-to-end via direct file upload (importGstr2bFileDirect)', async () => {
    const jsonContent = createSamplePortalJson();
    const file = new File([jsonContent], 'GSTR2B_APR_2026.json', { type: 'application/json' });
    const formData = new FormData();
    formData.append('file', file);

    const result = await importGstr2bFileDirect(clientId, formData);

    expect(result.success).toBe(true);
    expect(result.importId).toBeDefined();
    expect(result.recordCount).toBe(2);
    expect(result.returnPeriodFp).toBe('042026');
    expect(result.summary?.totalRecords).toBe(2);
  });

  it('imports generic CSV document with auto-detected columns', async () => {
    const csvContent = [
      'GSTIN of Supplier,Trade Name,Invoice number,Invoice date,Invoice Value,Taxable Value,Integrated Tax,Central Tax,State/UT Tax,Cess',
      '27AABCS1429B1Z1,Supplier Beta,INV/2026/999,18-04-2026,23600.00,20000.00,0.00,1800.00,1800.00,0.00',
    ].join('\n');

    const docId = 'doc-200-csv';
    const storagePath = `${clientId}/${docId}/sample.csv`;

    storageBuckets.documents[storagePath] = Buffer.from(csvContent, 'utf8');
    documentsTable.push({
      id: docId,
      client_id: clientId,
      firm_id: firmId,
      storage_path: storagePath,
      original_name: 'ims_inward_records.csv',
      mime_type: 'text/csv',
      sha256: crypto.createHash('sha256').update(csvContent).digest('hex'),
      deleted_at: null,
    });

    const result = await uploadAndImport(clientId, docId, {
      overrideReturnPeriod: '042026',
    });

    expect(result.success).toBe(true);
    expect(result.recordCount).toBe(1);
    expect(result.returnPeriodFp).toBe('042026');
    expect(result.summary?.totalTaxable).toBe(20000);
    expect(result.summary?.totalCgst).toBe(1800);
    expect(result.summary?.totalSgst).toBe(1800);
  });
});
