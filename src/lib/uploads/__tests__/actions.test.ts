/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import crypto from 'node:crypto';
import {
  confirmUpload,
  discardUpload,
  deleteDocument,
  handleCreatePreviewUrl,
  fetchDocumentStatuses,
} from '@/lib/uploads/actions';
import { MAX_FILE_SIZE_BYTES, STORAGE_BUCKET } from '@/lib/uploads/limits';
import type { SessionContext } from '@/lib/auth/types';

// ---------------------------------------------------------------------------
// Mocks: Navigation, Cache, Enqueue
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

const mockEnqueueExtraction = vi.fn(async (documentId: string) => ({
  queued: true,
  documentId,
}));

vi.mock('@/lib/uploads/enqueue', () => ({
  enqueueExtraction: (documentId: string) => mockEnqueueExtraction(documentId),
}));

// ---------------------------------------------------------------------------
// In-Memory Database & Storage Simulation
// ---------------------------------------------------------------------------
interface SimulatedClient {
  id: string;
  firm_id: string;
  legal_name: string;
  deleted_at: string | null;
}

interface SimulatedDocument {
  id: string;
  firm_id: string;
  client_id: string;
  kind: 'purchase_bill' | 'gstr2b_file' | 'sales_file' | 'bank_file' | 'other';
  storage_path: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  status: 'uploaded' | 'queued' | 'processing' | 'needs_review' | 'done' | 'failed';
  uploaded_by: string | null;
  period_fp: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

const firmAId = '11111111-1111-4111-a111-111111111111';
const firmBId = '22222222-2222-4222-a222-222222222222';
const clientAId = '33333333-3333-4333-a333-333333333333';
const clientBId = '44444444-4444-4444-a444-444444444444';
const staffUserId = '55555555-5555-4555-a555-555555555555';
const ownerUserId = '66666666-6666-4666-a666-666666666666';

const JPEG_BYTES = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);
const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n');

function sha256Hex(buf: Uint8Array | Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

let currentSession: SessionContext | null = null;
let clientsTable: SimulatedClient[] = [];
let documentsTable: SimulatedDocument[] = [];
const storageMap = new Map<string, { bytes: Uint8Array; mimeType: string }>();
let simulateRlsZeroRowsUpdated = false;
let mockUpdateError: { message: string } | null = null;
let mockStorageRemoveError: { message: string } | null = null;
let mockFailRpcError: { message: string } | null = null;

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
      let filteredDocs = [...documentsTable];
      let countExact = false;

      const chain: any = {
        select: vi.fn((_cols?: string, options?: { count?: string }) => {
          if (options?.count === 'exact') {
            countExact = true;
          }
          return chain;
        }),
        eq: vi.fn((col: string, val: unknown) => {
          if (tableName === 'clients') {
            filteredClients = filteredClients.filter((c: any) => c[col] === val);
          } else if (tableName === 'documents') {
            filteredDocs = filteredDocs.filter((d: any) => d[col] === val);
          }
          return chain;
        }),
        is: vi.fn((col: string, val: unknown) => {
          if (tableName === 'clients') {
            filteredClients = filteredClients.filter((c: any) =>
              val === null ? c[col] === null : c[col] === val
            );
          } else if (tableName === 'documents') {
            filteredDocs = filteredDocs.filter((d: any) =>
              val === null ? d[col] === null : d[col] === val
            );
          }
          return chain;
        }),
        in: vi.fn((col: string, vals: unknown[]) => {
          if (tableName === 'documents') {
            filteredDocs = filteredDocs.filter((d: any) => vals.includes(d[col]));
          }
          return chain;
        }),
        order: vi.fn(() => chain),
        range: vi.fn((from: number, to: number) => {
          const slice = filteredDocs.slice(from, to + 1);
          return {
            ...chain,
            then: (resolve: any) =>
              resolve({
                data: slice,
                count: countExact ? filteredDocs.length : null,
                error: null,
              }),
          };
        }),
        maybeSingle: vi.fn(async () => {
          if (tableName === 'clients') {
            return { data: filteredClients[0] ?? null, error: null };
          }
          if (tableName === 'documents') {
            return { data: filteredDocs[0] ?? null, error: null };
          }
          return { data: null, error: null };
        }),
        then: (resolve: any) => {
          if (tableName === 'documents') {
            return resolve({
              data: filteredDocs,
              count: countExact ? filteredDocs.length : null,
              error: null,
            });
          }
          return resolve({ data: filteredClients, error: null });
        },
        update: vi.fn((updates: Record<string, unknown>) => {
          let targetDocs = [...documentsTable];
          let hasSelect = false;

          const updateChain: any = {
            eq: vi.fn((col: string, val: unknown) => {
              targetDocs = targetDocs.filter((d: any) => d[col] === val);
              return updateChain;
            }),
            is: vi.fn((col: string, val: unknown) => {
              targetDocs = targetDocs.filter((d: any) =>
                val === null ? d[col] === null : d[col] === val
              );
              return updateChain;
            }),
            select: vi.fn(() => {
              hasSelect = true;
              return updateChain;
            }),
            then: (resolve: any) => {
              if (mockUpdateError) {
                return resolve({ data: null, error: mockUpdateError });
              }
              if (simulateRlsZeroRowsUpdated) {
                return resolve({ data: hasSelect ? [] : null, error: null });
              }
              const updatedRows: Array<{ id: string }> = [];
              for (const doc of targetDocs) {
                Object.assign(doc, updates, { updated_at: new Date().toISOString() });
                updatedRows.push({ id: doc.id });
              }
              return resolve({ data: hasSelect ? updatedRows : null, error: null });
            },
          };

          return updateChain;
        }),
      };

      return chain;
    }),
    storage: {
      from: vi.fn((bucket: string) => ({
        createSignedUrl: vi.fn(async (path: string, expiresIn: number) => ({
          data: {
            signedUrl: `https://storage.supabase.co/object/sign/${bucket}/${path}?expires=${expiresIn}`,
          },
          error: null,
        })),
        download: vi.fn(async (path: string) => {
          const obj = storageMap.get(path);
          if (!obj) {
            return { data: null, error: new Error('Object not found in storage') };
          }
          const blob = {
            size: obj.bytes.length,
            type: obj.mimeType,
            arrayBuffer: async () =>
              obj.bytes.buffer.slice(
                obj.bytes.byteOffset,
                obj.bytes.byteOffset + obj.bytes.byteLength
              ),
          };
          return { data: blob as any, error: null };
        }),
        remove: vi.fn(async (paths: string[]) => {
          if (mockStorageRemoveError) {
            return { data: null, error: mockStorageRemoveError };
          }
          for (const p of paths) {
            storageMap.delete(p);
          }
          return { data: paths.map((p) => ({ name: p })), error: null };
        }),
      })),
    },
    rpc: vi.fn(async (funcName: string, args: Record<string, unknown>) => {
      if (funcName === 'confirm_document_upload') {
        const doc = documentsTable.find((d) => d.id === args.document_id_param);
        if (doc) {
          doc.status = 'queued';
          doc.updated_at = new Date().toISOString();
        }
        return {
          data: { ok: true, id: args.document_id_param, status: 'queued' },
          error: null,
        };
      }
      if (funcName === 'fail_document_upload') {
        if (mockFailRpcError) {
          return { data: null, error: mockFailRpcError };
        }
        const doc = documentsTable.find((d) => d.id === args.document_id_param);
        if (doc) {
          doc.status = 'failed';
          doc.updated_at = new Date().toISOString();
        }
        return {
          data: {
            ok: true,
            id: args.document_id_param,
            status: 'failed',
            reason: args.reason || '',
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

vi.mock('@/lib/auth/require-user', () => ({
  requireUser: vi.fn(async () => {
    if (!currentSession) {
      mockRedirect('/login');
    }
    return currentSession!;
  }),
}));

vi.mock('@/lib/auth/roles', () => ({
  requireFirmRole: vi.fn(async (minRole: string) => {
    if (!currentSession?.firm) {
      mockRedirect('/no-access');
      throw new Error('No access');
    }
    const roles = ['staff', 'admin'];
    if (roles.indexOf(currentSession.firm.role) < roles.indexOf(minRole)) {
      mockRedirect('/no-access');
      throw new Error('No access');
    }
    return currentSession;
  }),
  requireClientAccess: vi.fn(async (clientId?: string) => {
    if (!currentSession) {
      mockRedirect('/login');
      throw new Error('Not logged in');
    }
    if (!clientId) {
      return {
        ...currentSession,
        currentClient: currentSession.clients[0],
      };
    }
    let currentClient = currentSession.clients.find((c) => c.id === clientId);
    if (!currentClient && currentSession.firm) {
      const clientRow = clientsTable.find(
        (c) =>
          c.id === clientId &&
          c.firm_id === currentSession!.firm!.id &&
          c.deleted_at === null
      );
      if (clientRow) {
        currentClient = {
          id: clientRow.id,
          name: clientRow.legal_name,
          role: currentSession.firm.role === 'admin' ? 'owner' : 'staff',
        };
      }
    }
    if (!currentClient) {
      mockRedirect(currentSession.home || '/no-access');
      throw new Error('No access');
    }
    return {
      ...currentSession,
      currentClient,
    };
  }),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function makeDoc(overrides: Partial<SimulatedDocument> = {}): SimulatedDocument {
  const id = overrides.id ?? crypto.randomUUID();
  const firm_id = overrides.firm_id ?? firmAId;
  const client_id = overrides.client_id ?? clientAId;
  const now = new Date().toISOString();

  return {
    id,
    firm_id,
    client_id,
    kind: 'purchase_bill',
    storage_path: overrides.storage_path ?? `${firm_id}/${client_id}/${id}`,
    original_name: 'invoice.jpg',
    mime_type: 'image/jpeg',
    size_bytes: JPEG_BYTES.length,
    sha256: sha256Hex(JPEG_BYTES),
    status: 'uploaded',
    uploaded_by: staffUserId,
    period_fp: '102026',
    created_at: now,
    updated_at: now,
    deleted_at: null,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Test Suites
// ---------------------------------------------------------------------------
describe('src/lib/uploads/actions.ts', () => {
  const originalDemoEnv = process.env.NEXT_PUBLIC_DEMO_MODE;

  beforeEach(() => {
    vi.clearAllMocks();
    simulateRlsZeroRowsUpdated = false;
    mockUpdateError = null;
    mockStorageRemoveError = null;
    mockFailRpcError = null;
    delete process.env.NEXT_PUBLIC_DEMO_MODE;
    mockSupabase = createMockSupabase();

    clientsTable = [
      {
        id: clientAId,
        firm_id: firmAId,
        legal_name: 'Client Alpha Stores',
        deleted_at: null,
      },
      {
        id: clientBId,
        firm_id: firmBId,
        legal_name: 'Client Beta Traders',
        deleted_at: null,
      },
    ];
    documentsTable = [];
    storageMap.clear();

    currentSession = {
      user: { id: staffUserId, email: 'staff@firma.in' } as any,
      firm: { id: firmAId, name: 'Firm A CA', role: 'staff' },
      clients: [],
      home: '/app',
    };
  });

  afterEach(() => {
    if (originalDemoEnv === undefined) {
      delete process.env.NEXT_PUBLIC_DEMO_MODE;
    } else {
      process.env.NEXT_PUBLIC_DEMO_MODE = originalDemoEnv;
    }
  });

  // =========================================================================
  // 1. deleteDocument
  // =========================================================================
  describe('deleteDocument', () => {
    it('returns { ok: false } when 0 rows are updated due to RLS or missing row', async () => {
      const doc = makeDoc({ status: 'queued' });
      documentsTable.push(doc);

      simulateRlsZeroRowsUpdated = true;

      const res = await deleteDocument(doc.id);

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.message).toBe('Document not found or already deleted.');
      }
      expect(doc.deleted_at).toBeNull();
    });

    it('returns { ok: false } when update returns an error', async () => {
      const doc = makeDoc({ status: 'done' });
      documentsTable.push(doc);
      mockUpdateError = { message: 'permission denied for table documents' };

      const res = await deleteDocument(doc.id);

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.message).toBe('Document not found or already deleted.');
      }
    });

    it('succeeds for authorized client owner when 1 row is updated', async () => {
      currentSession = {
        user: { id: ownerUserId, email: 'owner@alpha.in' } as any,
        firm: null,
        clients: [{ id: clientAId, name: 'Client Alpha Stores', role: 'owner' }],
        home: '/portal',
      };

      const doc = makeDoc({ status: 'needs_review', uploaded_by: ownerUserId });
      documentsTable.push(doc);

      const res = await deleteDocument(doc.id);

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data).toEqual({ id: doc.id, deleted: true });
      }
      expect(doc.deleted_at).not.toBeNull();
    });

    it('rejects client owner attempting to delete an approved (done) document', async () => {
      currentSession = {
        user: { id: ownerUserId, email: 'owner@alpha.in' } as any,
        firm: null,
        clients: [{ id: clientAId, name: 'Client Alpha Stores', role: 'owner' }],
        home: '/portal',
      };

      const doc = makeDoc({ status: 'done', uploaded_by: ownerUserId });
      documentsTable.push(doc);

      const res = await deleteDocument(doc.id);

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.message).toContain('already been verified and approved');
      }
      expect(doc.deleted_at).toBeNull();
    });

    it('rejects unauthorized caller attempting to delete another client document', async () => {
      currentSession = {
        user: { id: ownerUserId, email: 'owner@alpha.in' } as any,
        firm: null,
        clients: [{ id: clientAId, name: 'Client Alpha Stores', role: 'owner' }],
        home: '/portal',
      };

      const docB = makeDoc({ firm_id: firmBId, client_id: clientBId, status: 'done' });
      documentsTable.push(docB);

      const res = await deleteDocument(docB.id);

      expect(res.ok).toBe(false);
      expect(docB.deleted_at).toBeNull();
    });
  });

  // =========================================================================
  // 2. discardUpload
  // =========================================================================
  describe('discardUpload', () => {
    it('allows authorized client owner to soft-delete unconfirmed row and remove storage object', async () => {
      currentSession = {
        user: { id: ownerUserId, email: 'owner@alpha.in' } as any,
        firm: null,
        clients: [{ id: clientAId, name: 'Client Alpha Stores', role: 'owner' }],
        home: '/portal',
      };

      const doc = makeDoc({ status: 'uploaded', uploaded_by: ownerUserId });
      documentsTable.push(doc);
      storageMap.set(doc.storage_path, { bytes: JPEG_BYTES, mimeType: 'image/jpeg' });

      const res = await discardUpload(doc.id);

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data).toEqual({ documentId: doc.id, discarded: true });
      }
      expect(storageMap.has(doc.storage_path)).toBe(false);
      expect(doc.status).toBe('failed');
      expect(doc.deleted_at).not.toBeNull();
    });

    it('fails closed when RLS updates 0 rows instead of faking success', async () => {
      const doc = makeDoc({ status: 'uploaded' });
      documentsTable.push(doc);
      simulateRlsZeroRowsUpdated = true;

      const res = await discardUpload(doc.id);

      expect(res.ok).toBe(false);
      expect(doc.deleted_at).toBeNull();
    });

    it('is idempotent when document is already soft-deleted for an authorized caller', async () => {
      const doc = makeDoc({
        status: 'failed',
        deleted_at: new Date().toISOString(),
      });
      documentsTable.push(doc);

      const res = await discardUpload(doc.id);

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data).toEqual({ documentId: doc.id, discarded: true });
      }
    });

    it('rejects unauthorized caller trying to discard another firm document', async () => {
      const docB = makeDoc({ firm_id: firmBId, client_id: clientBId, status: 'uploaded' });
      documentsTable.push(docB);
      storageMap.set(docB.storage_path, { bytes: JPEG_BYTES, mimeType: 'image/jpeg' });

      const res = await discardUpload(docB.id);

      expect(res.ok).toBe(false);
      expect(storageMap.has(docB.storage_path)).toBe(true);
      expect(docB.deleted_at).toBeNull();
    });

    it('fails closed when DB update returns an error', async () => {
      const doc = makeDoc({ status: 'uploaded' });
      documentsTable.push(doc);
      mockUpdateError = { message: 'permission denied for table documents' };

      const res = await discardUpload(doc.id);

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.message).toBe('Could not cancel upload.');
      }
      expect(doc.deleted_at).toBeNull();
    });

    it('fails closed when storage remove returns an error', async () => {
      const doc = makeDoc({ status: 'uploaded' });
      documentsTable.push(doc);
      storageMap.set(doc.storage_path, { bytes: JPEG_BYTES, mimeType: 'image/jpeg' });
      mockStorageRemoveError = { message: 'Storage permission denied' };

      const res = await discardUpload(doc.id);

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.message).toBe('Could not cancel upload.');
      }
      expect(storageMap.has(doc.storage_path)).toBe(true);
      expect(doc.deleted_at).toBeNull();
    });

    it('fails closed when fail_document_upload RPC returns an error', async () => {
      const doc = makeDoc({ status: 'uploaded' });
      documentsTable.push(doc);
      mockFailRpcError = { message: 'RPC execution denied' };

      const res = await discardUpload(doc.id);

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.message).toBe('Could not cancel upload.');
      }
      expect(doc.deleted_at).toBeNull();
    });
  });

  // =========================================================================
  // 3. confirmUpload
  // =========================================================================
  describe('confirmUpload', () => {
    it('rejects 0-byte uploaded object, cleans storage, and marks document failed', async () => {
      const emptyBytes = Buffer.alloc(0);
      const doc = makeDoc({
        size_bytes: JPEG_BYTES.length,
        sha256: sha256Hex(JPEG_BYTES),
      });
      documentsTable.push(doc);
      storageMap.set(doc.storage_path, { bytes: emptyBytes, mimeType: 'image/jpeg' });

      const res = await confirmUpload(doc.id);

      expect(res.ok).toBe(false);
      expect(storageMap.has(doc.storage_path)).toBe(false);
      expect(doc.status).toBe('failed');
      expect(mockEnqueueExtraction).not.toHaveBeenCalled();
    });

    it('rejects oversized (> MAX_FILE_SIZE_BYTES) object, cleans storage, and marks failed', async () => {
      const oversizedBytes = Buffer.alloc(MAX_FILE_SIZE_BYTES + 1);
      // Put JPEG header at start so only size triggers rejection
      JPEG_BYTES.copy(oversizedBytes, 0);

      const doc = makeDoc({
        size_bytes: oversizedBytes.length,
        sha256: sha256Hex(oversizedBytes),
      });
      documentsTable.push(doc);
      storageMap.set(doc.storage_path, { bytes: oversizedBytes, mimeType: 'image/jpeg' });

      const res = await confirmUpload(doc.id);

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.message).toContain('larger than 10 MB');
      }
      expect(storageMap.has(doc.storage_path)).toBe(false);
      expect(doc.status).toBe('failed');
      expect(mockEnqueueExtraction).not.toHaveBeenCalled();
    });

    it('rejects byte-size mismatch (bytes.length !== doc.size_bytes), cleans storage, and marks failed', async () => {
      const doc = makeDoc({
        size_bytes: 250000,
        sha256: sha256Hex(JPEG_BYTES),
      });
      documentsTable.push(doc);
      storageMap.set(doc.storage_path, { bytes: JPEG_BYTES, mimeType: 'image/jpeg' });

      const res = await confirmUpload(doc.id);

      expect(res.ok).toBe(false);
      expect(storageMap.has(doc.storage_path)).toBe(false);
      expect(doc.status).toBe('failed');
      expect(mockEnqueueExtraction).not.toHaveBeenCalled();
    });

    it('rejects magic-byte mismatch vs stored mime_type (PNG bytes for image/jpeg), cleans storage, and marks failed', async () => {
      const doc = makeDoc({
        mime_type: 'image/jpeg',
        size_bytes: PNG_BYTES.length,
        sha256: sha256Hex(PNG_BYTES),
      });
      documentsTable.push(doc);
      storageMap.set(doc.storage_path, { bytes: PNG_BYTES, mimeType: 'image/jpeg' });

      const res = await confirmUpload(doc.id);

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.message).toContain('Unsupported file format');
      }
      expect(storageMap.has(doc.storage_path)).toBe(false);
      expect(doc.status).toBe('failed');
      expect(mockEnqueueExtraction).not.toHaveBeenCalled();
    });

    it('rejects SHA-256 mismatch, cleans storage, and marks failed', async () => {
      const tamperedBytes = Buffer.from([
        0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x99,
      ]);
      const doc = makeDoc({
        mime_type: 'image/jpeg',
        size_bytes: tamperedBytes.length,
        sha256: sha256Hex(JPEG_BYTES), // hash of original bytes, not tamperedBytes
      });
      documentsTable.push(doc);
      storageMap.set(doc.storage_path, { bytes: tamperedBytes, mimeType: 'image/jpeg' });

      const res = await confirmUpload(doc.id);

      expect(res.ok).toBe(false);
      expect(storageMap.has(doc.storage_path)).toBe(false);
      expect(doc.status).toBe('failed');
      expect(mockEnqueueExtraction).not.toHaveBeenCalled();
    });

    it('rejects bad storage_path prefix (cross-firm/cross-client/malformed), cleans storage, and marks failed', async () => {
      const docId = crypto.randomUUID();
      const badPath = `${firmBId}/${clientAId}/${docId}`;
      const doc = makeDoc({
        id: docId,
        firm_id: firmAId,
        client_id: clientAId,
        storage_path: badPath,
      });
      documentsTable.push(doc);
      storageMap.set(badPath, { bytes: JPEG_BYTES, mimeType: 'image/jpeg' });

      const res = await confirmUpload(doc.id);

      expect(res.ok).toBe(false);
      expect(storageMap.has(badPath)).toBe(false);
      expect(doc.status).toBe('failed');
      expect(mockEnqueueExtraction).not.toHaveBeenCalled();
    });

    it('rejects storage_path with wrong documentId segment, cleans storage, and marks failed', async () => {
      const docId = crypto.randomUUID();
      const otherDocId = crypto.randomUUID();
      const badPath = `${firmAId}/${clientAId}/${otherDocId}`;
      const doc = makeDoc({
        id: docId,
        firm_id: firmAId,
        client_id: clientAId,
        storage_path: badPath,
      });
      documentsTable.push(doc);
      storageMap.set(badPath, { bytes: JPEG_BYTES, mimeType: 'image/jpeg' });

      const res = await confirmUpload(doc.id);

      expect(res.ok).toBe(false);
      expect(storageMap.has(badPath)).toBe(false);
      expect(doc.status).toBe('failed');
    });

    it('succeeds when size, magic bytes, storage_path prefix, and SHA-256 (case-insensitive) match', async () => {
      const doc = makeDoc({
        mime_type: 'application/pdf',
        size_bytes: PDF_BYTES.length,
        sha256: sha256Hex(PDF_BYTES).toUpperCase(),
      });
      documentsTable.push(doc);
      storageMap.set(doc.storage_path, { bytes: PDF_BYTES, mimeType: 'application/pdf' });

      const res = await confirmUpload(doc.id);

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data).toEqual({ documentId: doc.id, status: 'queued' });
      }
      expect(doc.status).toBe('queued');
      expect(storageMap.has(doc.storage_path)).toBe(true);
      expect(mockEnqueueExtraction).toHaveBeenCalledWith(doc.id);
    });
  });

  // =========================================================================
  // 4. handleCreatePreviewUrl
  // =========================================================================
  describe('handleCreatePreviewUrl', () => {
    it('rejects cross-client storage path and returns null', async () => {
      const docB = makeDoc({ firm_id: firmAId, client_id: clientBId, status: 'done' });
      documentsTable.push(docB);

      const url = await handleCreatePreviewUrl(clientAId, docB.storage_path);
      expect(url).toBeNull();
    });

    it('rejects cross-firm storage path even when clientId segment matches', async () => {
      const docId = crypto.randomUUID();
      const mismatchedPath = `${firmBId}/${clientAId}/${docId}`;
      const doc = makeDoc({
        id: docId,
        firm_id: firmAId,
        client_id: clientAId,
        storage_path: mismatchedPath,
        status: 'done',
      });
      documentsTable.push(doc);

      const url = await handleCreatePreviewUrl(clientAId, mismatchedPath);
      expect(url).toBeNull();
    });

    it('rejects soft-deleted document and returns null', async () => {
      const doc = makeDoc({
        status: 'done',
        deleted_at: new Date().toISOString(),
      });
      documentsTable.push(doc);

      const url = await handleCreatePreviewUrl(clientAId, doc.storage_path);
      expect(url).toBeNull();
    });

    it('returns null safely in demo mode without hanging', async () => {
      process.env.NEXT_PUBLIC_DEMO_MODE = 'true';
      const doc = makeDoc({ status: 'done' });
      documentsTable.push(doc);

      const url = await handleCreatePreviewUrl(clientAId, doc.storage_path);
      expect(url).toBeNull();
    });

    it('succeeds and returns signed URL when firm_id, client_id, and active DB row match', async () => {
      const doc = makeDoc({ status: 'done' });
      documentsTable.push(doc);

      const url = await handleCreatePreviewUrl(clientAId, doc.storage_path);

      expect(url).toBe(
        `https://storage.supabase.co/object/sign/${STORAGE_BUCKET}/${doc.storage_path}?expires=300`
      );
    });

    it('succeeds for authorized client owner when firm_id, client_id, and active DB row match', async () => {
      currentSession = {
        user: { id: ownerUserId, email: 'owner@alpha.in' } as any,
        firm: null,
        clients: [{ id: clientAId, name: 'Client Alpha Stores', role: 'owner' }],
        home: '/portal',
      };

      const doc = makeDoc({ status: 'done', uploaded_by: ownerUserId });
      documentsTable.push(doc);

      const url = await handleCreatePreviewUrl(clientAId, doc.storage_path);

      expect(url).toBe(
        `https://storage.supabase.co/object/sign/${STORAGE_BUCKET}/${doc.storage_path}?expires=300`
      );
    });
  });

  // =========================================================================
  // 5. fetchDocumentStatuses
  // =========================================================================
  describe('fetchDocumentStatuses', () => {
    it('returns [] for invalid clientId or demo mode', async () => {
      expect(await fetchDocumentStatuses('not-a-uuid')).toEqual([]);

      process.env.NEXT_PUBLIC_DEMO_MODE = 'true';
      expect(await fetchDocumentStatuses(clientAId)).toEqual([]);
    });

    it('returns filtered active documents for authorized firm member and excludes soft-deleted docs', async () => {
      const doc1 = makeDoc({ original_name: 'bill_1.jpg', status: 'queued' });
      const doc2 = makeDoc({ original_name: 'bill_2.jpg', status: 'processing' });
      const doc3Deleted = makeDoc({
        original_name: 'bill_3_deleted.jpg',
        status: 'done',
        deleted_at: new Date().toISOString(),
      });
      const docOtherClient = makeDoc({
        firm_id: firmBId,
        client_id: clientBId,
        original_name: 'other_client.jpg',
        status: 'done',
      });

      documentsTable.push(doc1, doc2, doc3Deleted, docOtherClient);

      // All active documents for clientAId
      const allActive = await fetchDocumentStatuses(clientAId);
      expect(allActive.map((d) => d.id)).toEqual(
        expect.arrayContaining([doc1.id, doc2.id])
      );
      expect(allActive).toHaveLength(2);

      // Filtered to specific documentIds (including a soft-deleted ID that must remain excluded)
      const filtered = await fetchDocumentStatuses(clientAId, [doc2.id, doc3Deleted.id]);
      expect(filtered).toHaveLength(1);
      expect(filtered[0].id).toBe(doc2.id);
      expect(filtered[0].status).toBe('processing');
    });

    it('returns active documents for authorized client owner', async () => {
      currentSession = {
        user: { id: ownerUserId, email: 'owner@alpha.in' } as any,
        firm: null,
        clients: [{ id: clientAId, name: 'Client Alpha Stores', role: 'owner' }],
        home: '/portal',
      };

      const doc1 = makeDoc({ status: 'done', uploaded_by: ownerUserId });
      documentsTable.push(doc1);

      const docs = await fetchDocumentStatuses(clientAId, [doc1.id]);
      expect(docs).toHaveLength(1);
      expect(docs[0].id).toBe(doc1.id);
      expect(docs[0].status).toBe('done');
    });
  });
});
