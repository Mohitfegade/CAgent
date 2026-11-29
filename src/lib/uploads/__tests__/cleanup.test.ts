import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('server-only', () => ({}));

const mockCreateClient = vi.fn();
vi.mock('@supabase/supabase-js', () => ({
  createClient: (...args: unknown[]) => mockCreateClient(...args),
}));

import {
  cleanupStaleUploads,
  STORAGE_BUCKET,
  DEFAULT_STALE_UPLOAD_TIMEOUT_HOURS,
} from '../cleanup';

interface SimulatedDocumentRow {
  id: string;
  firm_id: string;
  client_id: string;
  storage_path: string;
  status: 'uploaded' | 'queued' | 'processing' | 'needs_review' | 'done' | 'failed';
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

function createMockSupabase(
  initialDocs: SimulatedDocumentRow[],
  initialStoragePaths: string[],
  options?: {
    selectError?: Error | null;
    removeError?: Error | null;
    updateError?: Error | null;
    simulateZeroRowsUpdated?: boolean;
  }
) {
  const docs = initialDocs.map((d) => ({ ...d }));
  const storage = new Set(initialStoragePaths);
  const removedPaths: string[] = [];

  const client = {
    from: vi.fn((table: string) => {
      expect(table).toBe('documents');
      let filtered = [...docs];

      const selectChain = {
        select: vi.fn(() => selectChain),
        eq: vi.fn((col: keyof SimulatedDocumentRow, val: unknown) => {
          filtered = filtered.filter((d) => d[col] === val);
          return selectChain;
        }),
        is: vi.fn((col: keyof SimulatedDocumentRow, val: unknown) => {
          filtered = filtered.filter((d) => (val === null ? d[col] === null : d[col] === val));
          return selectChain;
        }),
        lt: vi.fn((col: keyof SimulatedDocumentRow, val: string) => {
          if (col === 'created_at') {
            const cutoff = new Date(val).getTime();
            filtered = filtered.filter((d) => new Date(d.created_at).getTime() < cutoff);
          }
          return selectChain;
        }),
        order: vi.fn(() => selectChain),
        then: (
          resolve: (res: { data: SimulatedDocumentRow[] | null; error: Error | null }) => void
        ) => {
          if (options?.selectError) {
            resolve({ data: null, error: options.selectError });
            return;
          }
          resolve({ data: filtered, error: null });
        },
        update: vi.fn((updates: Partial<SimulatedDocumentRow>) => {
          const filters: Array<(d: SimulatedDocumentRow) => boolean> = [];
          let hasSelect = false;
          const updateChain = {
            eq: vi.fn((col: keyof SimulatedDocumentRow, val: unknown) => {
              filters.push((d) => d[col] === val);
              return updateChain;
            }),
            is: vi.fn((col: keyof SimulatedDocumentRow, val: unknown) => {
              filters.push((d) => (val === null ? d[col] === null : d[col] === val));
              return updateChain;
            }),
            select: vi.fn(() => {
              hasSelect = true;
              return updateChain;
            }),
            then: (
              resolve: (res: { data: Array<{ id: string }> | null; error: Error | null }) => void
            ) => {
              if (options?.updateError) {
                resolve({ data: null, error: options.updateError });
                return;
              }
              if (options?.simulateZeroRowsUpdated) {
                resolve({ data: hasSelect ? [] : null, error: null });
                return;
              }
              const updatedRows: Array<{ id: string }> = [];
              for (const doc of docs) {
                if (filters.every((fn) => fn(doc))) {
                  Object.assign(doc, updates);
                  updatedRows.push({ id: doc.id });
                }
              }
              resolve({ data: hasSelect ? updatedRows : null, error: null });
            },
          };
          return updateChain;
        }),
      };

      return selectChain;
    }),
    storage: {
      from: vi.fn((bucket: string) => {
        expect(bucket).toBe(STORAGE_BUCKET);
        return {
          remove: vi.fn(async (paths: string[]) => {
            if (options?.removeError) {
              return { data: null, error: options.removeError };
            }
            const deleted: Array<{ name: string }> = [];
            for (const p of paths) {
              if (storage.delete(p)) {
                removedPaths.push(p);
                deleted.push({ name: p });
              }
            }
            return { data: deleted, error: null };
          }),
        };
      }),
    },
  };

  return { client, docs, storage, removedPaths };
}

describe('cleanupStaleUploads (src/lib/uploads/cleanup.ts)', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe('Environment Variable Validation', () => {
    it('throws a clear Error when NEXT_PUBLIC_SUPABASE_URL is missing and no supabaseClient is passed', async () => {
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';

      await expect(cleanupStaleUploads()).rejects.toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
      expect(mockCreateClient).not.toHaveBeenCalled();
    });

    it('throws a clear Error when SUPABASE_SERVICE_ROLE_KEY is missing and no supabaseClient is passed', async () => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';

      await expect(cleanupStaleUploads()).rejects.toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
      expect(mockCreateClient).not.toHaveBeenCalled();
    });

    it('throws a clear Error when env vars are whitespace-only or both missing', async () => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = '   ';
      process.env.SUPABASE_SERVICE_ROLE_KEY = '   ';

      await expect(cleanupStaleUploads()).rejects.toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
      expect(mockCreateClient).not.toHaveBeenCalled();
    });
  });

  describe('Env-Backed Client Initialization', () => {
    it('initializes Supabase from env vars and cleans stale objects when supabaseClient is omitted', async () => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://prod-project.supabase.co';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'live-secret-service-role-key';

      const now = Date.now();
      const twoHoursAgo = new Date(now - 2 * 60 * 60 * 1000).toISOString();
      const tenMinutesAgo = new Date(now - 10 * 60 * 1000).toISOString();

      const firmId = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
      const clientId = '11111111-1111-4111-a111-111111111111';
      const stalePath = `${firmId}/${clientId}/stale-doc`;
      const recentPath = `${firmId}/${clientId}/recent-doc`;
      const queuedPath = `${firmId}/${clientId}/queued-doc`;

      const { client, docs, storage, removedPaths } = createMockSupabase(
        [
          {
            id: 'stale-doc',
            firm_id: firmId,
            client_id: clientId,
            storage_path: stalePath,
            status: 'uploaded',
            created_at: twoHoursAgo,
            updated_at: twoHoursAgo,
            deleted_at: null,
          },
          {
            id: 'recent-doc',
            firm_id: firmId,
            client_id: clientId,
            storage_path: recentPath,
            status: 'uploaded',
            created_at: tenMinutesAgo,
            updated_at: tenMinutesAgo,
            deleted_at: null,
          },
          {
            id: 'queued-doc',
            firm_id: firmId,
            client_id: clientId,
            storage_path: queuedPath,
            status: 'queued',
            created_at: twoHoursAgo,
            updated_at: twoHoursAgo,
            deleted_at: null,
          },
        ],
        [stalePath, recentPath, queuedPath]
      );

      mockCreateClient.mockReturnValueOnce(client);

      const result = await cleanupStaleUploads();

      expect(mockCreateClient).toHaveBeenCalledTimes(1);
      expect(mockCreateClient).toHaveBeenCalledWith(
        'https://prod-project.supabase.co',
        'live-secret-service-role-key',
        {
          auth: {
            autoRefreshToken: false,
            persistSession: false,
          },
        }
      );

      expect(DEFAULT_STALE_UPLOAD_TIMEOUT_HOURS).toBe(1);
      expect(result).toEqual({
        totalCleaned: 1,
        storageObjectsRemoved: 1,
        errors: [],
      });

      expect(removedPaths).toEqual([stalePath]);
      expect(storage.has(stalePath)).toBe(false);
      expect(storage.has(recentPath)).toBe(true);
      expect(storage.has(queuedPath)).toBe(true);

      expect(docs.find((d) => d.id === 'stale-doc')?.deleted_at).not.toBeNull();
      expect(docs.find((d) => d.id === 'recent-doc')?.deleted_at).toBeNull();
      expect(docs.find((d) => d.id === 'queued-doc')?.deleted_at).toBeNull();
    });
  });

  describe('Injected supabaseClient Behavior', () => {
    it('cleans stale objects when supabaseClient is passed even without env vars', async () => {
      const now = Date.now();
      const threeHoursAgo = new Date(now - 3 * 60 * 60 * 1000).toISOString();
      const ninetyMinutesAgo = new Date(now - 90 * 60 * 1000).toISOString();

      const firmId = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
      const clientA = '11111111-1111-4111-a111-111111111111';
      const clientB = '22222222-2222-4222-a222-222222222222';

      const pathA = `${firmId}/${clientA}/doc-a`;
      const pathB = `${firmId}/${clientB}/doc-b`;

      const { client, docs, storage } = createMockSupabase(
        [
          {
            id: 'doc-a',
            firm_id: firmId,
            client_id: clientA,
            storage_path: pathA,
            status: 'uploaded',
            created_at: threeHoursAgo,
            updated_at: threeHoursAgo,
            deleted_at: null,
          },
          {
            id: 'doc-b',
            firm_id: firmId,
            client_id: clientB,
            storage_path: pathB,
            status: 'uploaded',
            created_at: ninetyMinutesAgo,
            updated_at: ninetyMinutesAgo,
            deleted_at: null,
          },
        ],
        [pathA, pathB]
      );

      const result = await cleanupStaleUploads({
        clientId: clientA,
        maxAgeHours: 2,
        supabaseClient: client,
      });

      expect(mockCreateClient).not.toHaveBeenCalled();
      expect(result).toEqual({
        totalCleaned: 1,
        storageObjectsRemoved: 1,
        errors: [],
      });

      expect(docs.find((d) => d.id === 'doc-a')?.deleted_at).not.toBeNull();
      expect(docs.find((d) => d.id === 'doc-b')?.deleted_at).toBeNull();
      expect(storage.has(pathA)).toBe(false);
      expect(storage.has(pathB)).toBe(true);
    });

    it('reports storage removal errors while still soft-deleting the stale row', async () => {
      const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
      const { client, docs } = createMockSupabase(
        [
          {
            id: 'doc-err',
            firm_id: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',
            client_id: '11111111-1111-4111-a111-111111111111',
            storage_path: 'firm/client/doc-err',
            status: 'uploaded',
            created_at: twoHoursAgo,
            updated_at: twoHoursAgo,
            deleted_at: null,
          },
        ],
        ['firm/client/doc-err'],
        { removeError: new Error('Storage permission denied') }
      );

      const result = await cleanupStaleUploads({ supabaseClient: client });

      expect(result.totalCleaned).toBe(1);
      expect(result.storageObjectsRemoved).toBe(0);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain('Storage permission denied');
      expect(docs[0].deleted_at).not.toBeNull();
    });

    it('does not increment totalCleaned and records an error when DB update returns an error', async () => {
      const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
      const { client, docs } = createMockSupabase(
        [
          {
            id: 'doc-db-err',
            firm_id: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',
            client_id: '11111111-1111-4111-a111-111111111111',
            storage_path: 'firm/client/doc-db-err',
            status: 'uploaded',
            created_at: twoHoursAgo,
            updated_at: twoHoursAgo,
            deleted_at: null,
          },
        ],
        ['firm/client/doc-db-err'],
        { updateError: new Error('permission denied for table documents') }
      );

      const result = await cleanupStaleUploads({ supabaseClient: client });

      expect(result.totalCleaned).toBe(0);
      expect(result.storageObjectsRemoved).toBe(1);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain('permission denied for table documents');
      expect(docs[0].deleted_at).toBeNull();
    });

    it('does not increment totalCleaned and records an error when DB update affects 0 rows', async () => {
      const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
      const { client, docs } = createMockSupabase(
        [
          {
            id: 'doc-zero-rows',
            firm_id: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',
            client_id: '11111111-1111-4111-a111-111111111111',
            storage_path: 'firm/client/doc-zero-rows',
            status: 'uploaded',
            created_at: twoHoursAgo,
            updated_at: twoHoursAgo,
            deleted_at: null,
          },
        ],
        ['firm/client/doc-zero-rows'],
        { simulateZeroRowsUpdated: true }
      );

      const result = await cleanupStaleUploads({ supabaseClient: client });

      expect(result.totalCleaned).toBe(0);
      expect(result.storageObjectsRemoved).toBe(1);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain('0 rows affected');
      expect(docs[0].deleted_at).toBeNull();
    });

    it('returns select error immediately without cleaning rows', async () => {
      const { client } = createMockSupabase([], [], {
        selectError: new Error('database connection timeout'),
      });

      const result = await cleanupStaleUploads({ supabaseClient: client });

      expect(result.totalCleaned).toBe(0);
      expect(result.storageObjectsRemoved).toBe(0);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain('database connection timeout');
    });
  });
});
