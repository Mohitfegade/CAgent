import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  processDocument,
  maskGstin,
  countPdfPages,
} from '../pipeline';

// Mock Supabase admin client
const mockRpc = vi.fn();
const mockFrom = vi.fn();
const mockStorageFrom = vi.fn();

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: mockFrom,
    rpc: mockRpc,
    storage: {
      from: mockStorageFrom,
    },
  }),
}));

describe('Extraction Pipeline Helpers', () => {
  describe('maskGstin', () => {
    it('masks all characters except the last 4', () => {
      expect(maskGstin('27AAACH7409R1ZZ')).toBe('***********R1ZZ');
      expect(maskGstin('07AAAAA0000A1Z5')).toBe('***********A1Z5');
    });

    it('handles short strings and null gracefully', () => {
      expect(maskGstin(null)).toBe('N/A');
      expect(maskGstin(undefined)).toBe('N/A');
      expect(maskGstin('')).toBe('N/A');
      expect(maskGstin('1ZZ')).toBe('1ZZ');
    });
  });

  describe('countPdfPages', () => {
    it('counts occurrences of /Type /Page', () => {
      const singlePage = Buffer.from('%PDF-1.4\n1 0 obj\n<</Type /Page>>\nendobj');
      expect(countPdfPages(singlePage)).toBe(1);

      const threePages = Buffer.from(
        '%PDF-1.4\n<</Type /Page>>\n<</Type /Page>>\n<</Type /Page>>'
      );
      expect(countPdfPages(threePages)).toBe(3);
    });

    it('does not confuse /Type /Pages catalog with /Type /Page', () => {
      const mixed = Buffer.from(
        '%PDF-1.4\n<</Type /Pages /Count 2>>\n<</Type /Page>>\n<</Type /Page>>'
      );
      expect(countPdfPages(mixed)).toBe(2);
    });
  });
});

describe('processDocument Pipeline Execution', () => {
  const firmId = '11111111-1111-1111-1111-111111111111';
  const clientId = '22222222-2222-2222-2222-222222222222';
  const docId = '33333333-3333-3333-3333-333333333333';
  const samplePdf = Buffer.from('%PDF-1.4\n<</Type /Page>>\nendobj');

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('successfully extracts a clean invoice and transitions to draft', async () => {
    // 1. Mock document query
    const docQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: {
          id: docId,
          firm_id: firmId,
          client_id: clientId,
          storage_path: `${firmId}/${clientId}/${docId}/clean.pdf`,
          sha256: 'a1b2c3d4e5f60000000000000000000000000000000000000000000000000001',
          original_name: 'clean.pdf',
          mime_type: 'application/pdf',
          status: 'queued',
          extract_attempts: 1,
        },
        error: null,
      }),
    };

    // 2. Mock client query (matching buyer GSTIN in MOCK_NORMAL_INVOICE)
    const clientQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: {
          id: clientId,
          name: 'Shree Ganesh Trading Co',
          gstin: '27AAAAA0000A1Z5',
          constitution: 'aop',
          state_code: '27',
        },
        error: null,
      }),
    };

    // 3. Mock daily runs query (firm cap check)
    const runsQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      gte: vi.fn().mockResolvedValue({
        count: 5,
        error: null,
      }),
    };

    // 4. Mock cache query (miss)
    const cacheQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: null,
        error: null,
      }),
      upsert: vi.fn().mockResolvedValue({ error: null }),
    };

    // 5. Mock duplicate invoices query (no duplicate)
    const dupQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      neq: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({
        data: [],
        error: null,
      }),
    };

    mockFrom.mockImplementation((table: string) => {
      if (table === 'documents') return docQuery;
      if (table === 'clients') return clientQuery;
      if (table === 'extraction_runs') return runsQuery;
      if (table === 'extraction_cache') return cacheQuery;
      if (table === 'invoices') return dupQuery;
      return {};
    });

    // Mock storage download
    mockStorageFrom.mockReturnValue({
      download: vi.fn().mockResolvedValue({
        data: {
          arrayBuffer: async () => samplePdf.buffer,
        },
        error: null,
      }),
    });

    // Mock complete_extraction RPC
    mockRpc.mockResolvedValue({ error: null });

    const payload = await processDocument(docId, {
      provider: 'mock',
      currentDate: '2024-11-01',
    });

    expect(payload).toBeDefined();
    expect(payload.document_id).toBe(docId);
    expect(payload.invoice.status).toBe('draft');
    expect(payload.overall_confidence).toBeGreaterThanOrEqual(0.92);
    expect(payload.lines.length).toBeGreaterThan(0);

    // Verifies RPC was called
    expect(mockRpc).toHaveBeenCalledWith(
      'complete_extraction',
      expect.objectContaining({
        p_document_id: docId,
        p_payload: expect.objectContaining({
          invoice: expect.objectContaining({
            status: 'draft',
          }),
        }),
      })
    );

    // Verifies cache was populated
    expect(cacheQuery.upsert).toHaveBeenCalled();
  });

  it('routes to needs_review when a critical flag is triggered (e.g. invalid GSTIN)', async () => {
    // Use fileName "skewed.pdf" so mock provider returns corrupted GSTIN
    const docQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: {
          id: docId,
          firm_id: firmId,
          client_id: clientId,
          storage_path: `${firmId}/${clientId}/${docId}/skewed.pdf`,
          sha256: 'a1b2c3d4e5f60000000000000000000000000000000000000000000000000002',
          original_name: 'skewed.pdf',
          mime_type: 'application/pdf',
          status: 'queued',
          extract_attempts: 1,
        },
        error: null,
      }),
    };

    const clientQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: {
          id: clientId,
          name: 'Acme Retail',
          gstin: '27AABCA1234A1Z5',
          constitution: 'company',
          state_code: '27',
        },
        error: null,
      }),
    };

    const runsQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      gte: vi.fn().mockResolvedValue({ count: 2, error: null }),
    };

    const cacheQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      upsert: vi.fn().mockResolvedValue({ error: null }),
    };

    const dupQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      neq: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: [], error: null }),
    };

    mockFrom.mockImplementation((table: string) => {
      if (table === 'documents') return docQuery;
      if (table === 'clients') return clientQuery;
      if (table === 'extraction_runs') return runsQuery;
      if (table === 'extraction_cache') return cacheQuery;
      if (table === 'invoices') return dupQuery;
      return {};
    });

    mockStorageFrom.mockReturnValue({
      download: vi.fn().mockResolvedValue({
        data: { arrayBuffer: async () => samplePdf.buffer },
        error: null,
      }),
    });

    mockRpc.mockResolvedValue({ error: null });

    const payload = await processDocument(docId, {
      provider: 'mock',
      currentDate: '2024-11-01',
    });

    expect(payload.invoice.status).toBe('needs_review');
    expect(payload.flags.some((f) => f.code === 'supplier_gstin_invalid')).toBe(true);
  });

  it('reuses cached payload on cache hit without re-downloading or calling vision extractor', async () => {
    const cachedPayload = {
      supplier_name: { value: 'Cached Supplier', confidence: 0.99 },
      supplier_gstin: { value: '27AAPFU0939F1ZV', confidence: 0.99 },
      buyer_name: { value: 'Shree Ganesh Trading Co', confidence: 0.98 },
      buyer_gstin: { value: '27AAAAA0000A1Z5', confidence: 0.98 },
      invoice_no: { value: 'INV-CACHED-01', confidence: 0.98 },
      invoice_date: { value: '2026-10-15', confidence: 0.97 },
      place_of_supply: { value: '27', confidence: 0.99 },
      taxable_value: { value: 10000, confidence: 0.99 },
      cgst: { value: 900, confidence: 0.99 },
      sgst: { value: 900, confidence: 0.99 },
      igst: { value: 0, confidence: 0.99 },
      total: { value: 11800, confidence: 0.99 },
      line_items: [
        {
          item_description: { value: 'Services', confidence: 0.99 },
          hsn_code: { value: '998313', confidence: 0.99 },
          taxable_value: { value: 10000, confidence: 0.99 },
          gst_rate: { value: 18, confidence: 0.99 },
          cgst_amount: { value: 900, confidence: 0.99 },
          sgst_amount: { value: 900, confidence: 0.99 },
          total_amount: { value: 11800, confidence: 0.99 },
        },
      ],
    };

    const docQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: {
          id: docId,
          firm_id: firmId,
          client_id: clientId,
          storage_path: `${firmId}/${clientId}/${docId}/cached.pdf`,
          sha256: 'cached-hash-999',
          original_name: 'cached.pdf',
          mime_type: 'application/pdf',
          status: 'queued',
          extract_attempts: 1,
        },
        error: null,
      }),
    };

    const clientQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: { id: clientId, state_code: '27', gstin: '27AAAAA0000A1Z5' },
        error: null,
      }),
    };

    const runsQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      gte: vi.fn().mockResolvedValue({ count: 1, error: null }),
    };

    const cacheQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: {
          sha256: 'cached-hash-999',
          provider: 'gemini',
          model: 'gemini-1.5-flash',
          payload: cachedPayload,
        },
        error: null,
      }),
      upsert: vi.fn().mockResolvedValue({ error: null }),
    };

    const dupQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      neq: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: [], error: null }),
    };

    mockFrom.mockImplementation((table: string) => {
      if (table === 'documents') return docQuery;
      if (table === 'clients') return clientQuery;
      if (table === 'extraction_runs') return runsQuery;
      if (table === 'extraction_cache') return cacheQuery;
      if (table === 'invoices') return dupQuery;
      return {};
    });

    const mockDownload = vi.fn();
    mockStorageFrom.mockReturnValue({ download: mockDownload });
    mockRpc.mockResolvedValue({ error: null });

    const payload = await processDocument(docId);

    expect(payload.invoice.invoice_no).toBe('INV-CACHED-01');
    expect(payload.invoice.status).toBe('draft');
    expect(mockDownload).not.toHaveBeenCalled();

    // Verifies outcome was marked as cached in the RPC run telemetry
    expect(mockRpc).toHaveBeenCalledWith(
      'complete_extraction',
      expect.objectContaining({
        p_payload: expect.objectContaining({
          run: expect.objectContaining({
            outcome: 'cached',
          }),
        }),
      })
    );
  });

  it('detects duplicate invoices and flags possible_duplicate', async () => {
    const docQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: {
          id: docId,
          firm_id: firmId,
          client_id: clientId,
          storage_path: `${firmId}/${clientId}/${docId}/clean.pdf`,
          sha256: 'dup-check-hash',
          original_name: 'clean.pdf',
          mime_type: 'application/pdf',
          status: 'queued',
          extract_attempts: 1,
        },
        error: null,
      }),
    };

    const clientQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: { id: clientId, state_code: '27' },
        error: null,
      }),
    };

    const runsQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      gte: vi.fn().mockResolvedValue({ count: 1, error: null }),
    };

    const cacheQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      upsert: vi.fn().mockResolvedValue({ error: null }),
    };

    // Return an existing invoice with same number
    const dupQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      neq: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({
        data: [{ id: 'existing-inv-uuid', document_id: 'doc-original-uuid' }],
        error: null,
      }),
    };

    mockFrom.mockImplementation((table: string) => {
      if (table === 'documents') return docQuery;
      if (table === 'clients') return clientQuery;
      if (table === 'extraction_runs') return runsQuery;
      if (table === 'extraction_cache') return cacheQuery;
      if (table === 'invoices') return dupQuery;
      return {};
    });

    mockStorageFrom.mockReturnValue({
      download: vi.fn().mockResolvedValue({
        data: { arrayBuffer: async () => samplePdf.buffer },
        error: null,
      }),
    });

    mockRpc.mockResolvedValue({ error: null });

    const payload = await processDocument(docId, {
      provider: 'mock',
      currentDate: '2024-11-01',
    });

    expect(payload.duplicate_document_id).toBe('doc-original-uuid');
    expect(payload.flags.some((f) => f.code === 'possible_duplicate')).toBe(true);
    expect(payload.invoice.status).toBe('needs_review');
  });

  it('flags multipage_truncated when a PDF exceeds 5 pages', async () => {
    // Create a buffer with 7 page objects
    const sevenPagesPdf = Buffer.from(
      '%PDF-1.4\n' + '<</Type /Page>>\n'.repeat(7) + 'endobj'
    );

    const docQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: {
          id: docId,
          firm_id: firmId,
          client_id: clientId,
          storage_path: `${firmId}/${clientId}/${docId}/long.pdf`,
          sha256: 'multipage-hash',
          original_name: 'long.pdf',
          mime_type: 'application/pdf',
          status: 'queued',
          extract_attempts: 1,
        },
        error: null,
      }),
    };

    const clientQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: { id: clientId, state_code: '27' },
        error: null,
      }),
    };

    const runsQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      gte: vi.fn().mockResolvedValue({ count: 1, error: null }),
    };

    const cacheQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      upsert: vi.fn().mockResolvedValue({ error: null }),
    };

    const dupQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      neq: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: [], error: null }),
    };

    mockFrom.mockImplementation((table: string) => {
      if (table === 'documents') return docQuery;
      if (table === 'clients') return clientQuery;
      if (table === 'extraction_runs') return runsQuery;
      if (table === 'extraction_cache') return cacheQuery;
      if (table === 'invoices') return dupQuery;
      return {};
    });

    mockStorageFrom.mockReturnValue({
      download: vi.fn().mockResolvedValue({
        data: { arrayBuffer: async () => sevenPagesPdf.buffer },
        error: null,
      }),
    });

    mockRpc.mockResolvedValue({ error: null });

    const payload = await processDocument(docId, {
      provider: 'mock',
      currentDate: '2024-11-01',
    });

    expect(payload.flags.some((f) => f.code === 'multipage_truncated')).toBe(true);
  });

  it('rejects extraction when firm daily cap is exceeded', async () => {
    const docQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: {
          id: docId,
          firm_id: firmId,
          client_id: clientId,
          storage_path: `${firmId}/${clientId}/${docId}/bill.pdf`,
          status: 'queued',
        },
        error: null,
      }),
    };

    const clientQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: { id: clientId },
        error: null,
      }),
    };

    // Return count of 350 runs (above cap of 300)
    const runsQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      gte: vi.fn().mockResolvedValue({ count: 350, error: null }),
    };

    mockFrom.mockImplementation((table: string) => {
      if (table === 'documents') return docQuery;
      if (table === 'clients') return clientQuery;
      if (table === 'extraction_runs') return runsQuery;
      return {};
    });

    await expect(processDocument(docId, { provider: 'mock' })).rejects.toThrow(
      /Daily extraction cap of 300 bills reached/
    );
  });
});
