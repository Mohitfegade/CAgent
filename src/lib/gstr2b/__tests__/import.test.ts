import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockRevalidatePath = vi.fn();
const mockRequireFirmRole = vi.fn();
const mockCreateServerClient = vi.fn();

vi.mock('next/cache', () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

vi.mock('@/lib/auth/roles', () => ({
  requireFirmRole: (...args: unknown[]) => mockRequireFirmRole(...args),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: (...args: unknown[]) => mockCreateServerClient(...args),
}));

import { importGstr2bFileDirect, uploadAndImport } from '../import';

const CLIENT_ID = 'c1000000-0000-4000-a000-000000000001';
const FIRM_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '00000000-0000-4000-8000-000000000001';
const CLIENT_GSTIN = '27AAPFU0939F1ZV';
const OTHER_GSTIN = '29FAKER9999B1Z5';

function makeMockSupabase(overrides?: {
  storageUploadResult?: { data: unknown; error: { message: string } | null };
  storageUploadThrows?: Error;
  storageDownloadResult?: { data: Blob | null; error: { message: string } | null };
  rpcResult?: { data: unknown; error: { message: string } | null };
  duplicateImport?: { id: string; return_period_fp: string; created_at: string } | null;
}) {
  const storageUploadMock = vi.fn(async () => {
    if (overrides?.storageUploadThrows) {
      throw overrides.storageUploadThrows;
    }
    return overrides?.storageUploadResult ?? { data: { path: 'ok' }, error: null };
  });

  const storageDownloadMock = vi.fn(async () => {
    return (
      overrides?.storageDownloadResult ?? {
        data: null,
        error: { message: 'not mocked' },
      }
    );
  });

  const storageFromMock = vi.fn(() => ({
    upload: storageUploadMock,
    download: storageDownloadMock,
  }));

  const rpcMock = vi.fn(async (_fn: string, params: Record<string, unknown>) => {
    if (overrides?.rpcResult) return overrides.rpcResult;
    const records = Array.isArray(params.p_records) ? params.p_records : [];
    return {
      data: {
        import_id: 'imp-123',
        record_count: records.length,
        is_recompute: false,
        return_period_fp: params.p_return_period_fp,
      },
      error: null,
    };
  });

  const fromMock = vi.fn((table: string) => {
    if (table === 'clients') {
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: () => chain,
        is: () => chain,
        single: async () => ({
          data: {
            id: CLIENT_ID,
            firm_id: FIRM_ID,
            gstin: CLIENT_GSTIN,
            trade_name: 'Demo Client',
            legal_name: 'Demo Client Pvt Ltd',
          },
          error: null,
        }),
      };
      return chain;
    }

    if (table === 'gstr2b_imports') {
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: () => chain,
        is: () => chain,
        maybeSingle: async () => ({
          data: overrides?.duplicateImport ?? null,
          error: null,
        }),
      };
      return chain;
    }

    if (table === 'documents') {
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: () => chain,
        is: () => chain,
        insert: () => ({
          select: () => ({
            single: async () => ({ data: { id: 'doc-123' }, error: null }),
          }),
        }),
        single: async () => ({
          data: {
            id: 'doc-existing',
            client_id: CLIENT_ID,
            storage_path: `${FIRM_ID}/${CLIENT_ID}/raw.csv`,
            original_name: 'raw.csv',
            sha256: null,
            mime_type: 'text/csv',
          },
          error: null,
        }),
      };
      return chain;
    }

    throw new Error(`Unexpected table: ${table}`);
  });

  return {
    client: {
      from: fromMock,
      storage: { from: storageFromMock },
      rpc: rpcMock,
    },
    storageFromMock,
    storageUploadMock,
    rpcMock,
  };
}

describe('GSTR-2B Import Action: importGstr2bFileDirect & uploadAndImport', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireFirmRole.mockResolvedValue({
      user: { id: USER_ID },
      firm: { id: FIRM_ID, name: 'Demo Firm', role: 'admin' },
      clients: [],
      home: '/app',
    });
  });

  it('requires confirmRecipientMismatch for CSV files whose Recipient GSTIN mismatches client GSTIN', async () => {
    const mock = makeMockSupabase();
    mockCreateServerClient.mockResolvedValue(mock.client);

    const csv = `Recipient GSTIN,Supplier GSTIN,Invoice No,Invoice Date,Taxable Value,CGST,SGST
${OTHER_GSTIN},27SUPPL1111S1Z8,INV-001,15-04-2026,10000,900,900`;
    const file = new File([csv], 'ims.csv', { type: 'text/csv' });
    const formData = new FormData();
    formData.append('file', file);

    const unconfirmed = await importGstr2bFileDirect(CLIENT_ID, formData, {
      overrideReturnPeriod: '042026',
    });

    expect(unconfirmed.success).toBe(false);
    expect(unconfirmed.requiresGstinConfirm).toBe(true);
    expect(unconfirmed.clientGstin).toBe(CLIENT_GSTIN);
    expect(unconfirmed.fileGstin).toBe(OTHER_GSTIN);
    expect(mock.rpcMock).not.toHaveBeenCalled();

    // Now confirm mismatch explicitly
    const confirmedForm = new FormData();
    confirmedForm.append('file', new File([csv], 'ims.csv', { type: 'text/csv' }));

    const confirmed = await importGstr2bFileDirect(CLIENT_ID, confirmedForm, {
      overrideReturnPeriod: '042026',
      confirmRecipientMismatch: true,
    });

    expect(confirmed.success).toBe(true);
    expect(confirmed.recordCount).toBe(1);
    expect(mock.storageFromMock).toHaveBeenCalledWith('imports');
    expect(mock.rpcMock).toHaveBeenCalledTimes(1);
    const rpcArgs = mock.rpcMock.mock.calls[0][1] as { p_records: Array<{ source_format: string }> };
    expect(rpcArgs.p_records[0].source_format).toBe('csv');
  });

  it('requires confirmRecipientMismatch on uploadAndImport for CSV documents too', async () => {
    const csv = `Recipient GSTIN,Supplier GSTIN,Invoice No,Invoice Date,Taxable Value
${OTHER_GSTIN},27SUPPL1111S1Z8,INV-009,15-04-2026,5000`;
    const mock = makeMockSupabase({
      storageDownloadResult: {
        data: new Blob([csv], { type: 'text/csv' }),
        error: null,
      },
    });
    mockCreateServerClient.mockResolvedValue(mock.client);

    const res = await uploadAndImport(CLIENT_ID, 'doc-existing');
    expect(res.success).toBe(false);
    expect(res.requiresGstinConfirm).toBe(true);
    expect(res.fileGstin).toBe(OTHER_GSTIN);
    expect(mock.rpcMock).not.toHaveBeenCalled();
  });

  it('uploads raw artifacts to the private imports bucket and surfaces storageWarning if storage fails', async () => {
    const mock = makeMockSupabase({
      storageUploadResult: {
        data: null,
        error: { message: 'Storage service offline' },
      },
    });
    mockCreateServerClient.mockResolvedValue(mock.client);

    const csv = `Supplier GSTIN,Invoice No,Invoice Date,Taxable Value,CGST,SGST
27SUPPL1111S1Z8,INV-100,15-04-2026,10000,900,900`;
    const formData = new FormData();
    formData.append('file', new File([csv], 'ims.csv', { type: 'text/csv' }));

    const res = await importGstr2bFileDirect(CLIENT_ID, formData, {
      overrideReturnPeriod: '042026',
    });

    expect(mock.storageFromMock).toHaveBeenCalledWith('imports');
    expect(mock.storageUploadMock).toHaveBeenCalledTimes(1);
    expect(res.success).toBe(true);
    expect(res.storageWarning).toContain('Storage service offline');
    expect(mock.rpcMock).toHaveBeenCalledTimes(1);
  });

  it('returns ignoredSections in result for JSON payloads with unsupported sections', async () => {
    const mock = makeMockSupabase();
    mockCreateServerClient.mockResolvedValue(mock.client);

    const jsonPayload = JSON.stringify({
      data: {
        gstin: CLIENT_GSTIN,
        fp: '042026',
        gen_dt: '14-05-2026',
        docdata: {
          b2b: [
            {
              ctin: '27SUPPL1111S1Z8',
              inv: [
                {
                  inum: 'INV-1',
                  idt: '15-04-2026',
                  items: [{ txval: 1000, camt: 90, samt: 90 }],
                },
              ],
            },
          ],
          isd: [{ ctin: '27ISDSU0001A1Z1', doclist: [{ docnum: 'ISD-1' }, { docnum: 'ISD-2' }] }],
          impg: [{ boenum: 'BOE-1' }],
          b2b_unavl: [{ ctin: '27SUPPL1111S1Z8', inv: [{ inum: 'U-1' }] }],
        },
      },
    });

    const formData = new FormData();
    formData.append('file', new File([jsonPayload], 'gstr2b.json', { type: 'application/json' }));

    const res = await importGstr2bFileDirect(CLIENT_ID, formData);

    expect(res.success).toBe(true);
    expect(res.storageWarning).toBeUndefined();
    expect(res.recordCount).toBe(1);
    expect(res.ignoredSections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ section: 'isd', count: 2 }),
        expect.objectContaining({ section: 'impg', count: 1 }),
        expect.objectContaining({ section: 'b2b_unavl', count: 1 }),
      ])
    );
  });

  it('rejects files larger than 5 MB before parsing or calling RPC', async () => {
    const mock = makeMockSupabase();
    mockCreateServerClient.mockResolvedValue(mock.client);

    const oversized = new Uint8Array(5 * 1024 * 1024 + 1);
    const formData = new FormData();
    formData.append('file', new File([oversized], 'huge.json', { type: 'application/json' }));

    const res = await importGstr2bFileDirect(CLIENT_ID, formData);

    expect(res.success).toBe(false);
    expect(res.error).toContain('5 MB');
    expect(mock.rpcMock).not.toHaveBeenCalled();
  });
});
