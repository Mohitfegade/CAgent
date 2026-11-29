import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('server-only', () => ({}));

import { processDocument } from '../pipeline';
import type { ExtractedInvoiceRaw } from '@/lib/extraction/types';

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

function buildValidExtractedInvoice(overrides?: Partial<ExtractedInvoiceRaw>): ExtractedInvoiceRaw {
  return {
    supplier_name: { value: 'Bharat Synthetic Traders (Mock)', confidence: 0.98 },
    supplier_gstin: { value: '27AAPFU0939F1ZV', confidence: 0.99 },
    buyer_name: { value: 'Shree Ganesh Trading Co (Demo)', confidence: 0.98 },
    buyer_gstin: { value: '27AAAAA0000A1Z5', confidence: 0.98 },
    invoice_no: { value: 'INV/0045/26', confidence: 0.99 },
    invoice_date: { value: '2026-10-15', confidence: 0.99 },
    place_of_supply: { value: '27', confidence: 0.98 },
    is_tax_invoice: { value: true, confidence: 0.99 },
    is_bill_of_supply: { value: false, confidence: 0.99 },
    is_credit_note: { value: false, confidence: 0.99 },
    taxable_value: { value: 10000, confidence: 0.99 },
    cgst: { value: 900, confidence: 0.99 },
    sgst: { value: 900, confidence: 0.99 },
    igst: { value: 0, confidence: 0.99 },
    cess: { value: 0, confidence: 0.99 },
    round_off: { value: 0, confidence: 0.99 },
    total: { value: 11800, confidence: 0.99 },
    line_items: [
      {
        item_description: { value: 'Test Goods', confidence: 0.98 },
        hsn_code: { value: '84821010', confidence: 0.97 },
        quantity: { value: 10, confidence: 0.98 },
        unit_price: { value: 1000, confidence: 0.98 },
        taxable_value: { value: 10000, confidence: 0.99 },
        gst_rate: { value: 18, confidence: 0.99 },
        cgst_amount: { value: 900, confidence: 0.99 },
        sgst_amount: { value: 900, confidence: 0.99 },
        igst_amount: { value: 0, confidence: 0.99 },
        cess_amount: { value: 0, confidence: 0.99 },
        total_amount: { value: 11800, confidence: 0.99 },
      },
    ],
    ...overrides,
  };
}

function setupSupabaseMocks(docId = 'doc-fix-1') {
  const firmId = '11111111-1111-4111-8111-111111111111';
  const clientId = '22222222-2222-4222-8222-222222222222';
  const samplePdf = Buffer.from('%PDF-1.4\n<</Type /Page>>\nendobj');

  const docQuery = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({
      data: {
        id: docId,
        firm_id: firmId,
        client_id: clientId,
        storage_path: `${firmId}/${clientId}/${docId}/bill.pdf`,
        sha256: 'hash-fix-pack-a',
        original_name: 'bill.pdf',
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
        name: 'Shree Ganesh Trading Co (Demo)',
        gstin: '27AAAAA0000A1Z5',
        constitution: 'aop',
        state_code: '27',
      },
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
      data: { arrayBuffer: async () => samplePdf.buffer },
      error: null,
    }),
  });

  mockRpc.mockResolvedValue({ error: null });
}

describe('Pipeline Fix Pack A Verification', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    setupSupabaseMocks();
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('Non-destructive GSTIN validation and repair suggestion', () => {
    it('does NOT overwrite invalid GSTIN check digit, flags supplier_gstin_invalid, and emits repair suggestion', async () => {
      process.env.GEMINI_API_KEY = 'test-gemini-key';
      delete process.env.ANTHROPIC_API_KEY;

      const invalidChecksumInvoice = buildValidExtractedInvoice({
        // Valid checksum for 27AAPFU0939F1Z_ is 'V', here '9' is invalid
        supplier_gstin: { value: '27AAPFU0939F1Z9', confidence: 0.99 },
      });

      vi.spyOn(global, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              { content: { parts: [{ text: JSON.stringify(invalidChecksumInvoice) }] } },
            ],
            usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 200 },
          }),
          { status: 200 }
        )
      );

      const payload = await processDocument('doc-fix-1', {
        provider: 'gemini',
        currentDate: '2026-11-01',
      });

      // Exact invalid GSTIN preserved — NEVER silently overwritten
      expect(payload.supplier.gstin).toBe('27AAPFU0939F1Z9');
      const gstinField = payload.fields.find((f) => f.field_path === 'supplier_gstin');
      expect(gstinField?.ai_initial_value).toBe('27AAPFU0939F1Z9');

      // Validator flags supplier_gstin_invalid and routes to needs_review
      expect(payload.invoice.status).toBe('needs_review');
      const invalidFlag = payload.flags.find((f) => f.code === 'supplier_gstin_invalid');
      expect(invalidFlag).toBeDefined();
      expect(invalidFlag?.severity).toBe('critical');
      expect(invalidFlag?.actual).toBe('27AAPFU0939F1Z9');
      expect(invalidFlag?.suggestion).toBe('27AAPFU0939F1ZV');
      expect(invalidFlag?.expected).toBe('27AAPFU0939F1ZV');
      expect(payload.suggestions?.supplier_gstin).toBe('27AAPFU0939F1ZV');
    });

    it('does NOT overwrite look-alike OCR GSTIN errors and emits repair suggestion', async () => {
      process.env.GEMINI_API_KEY = 'test-gemini-key';

      const ocrLookAlikeInvoice = buildValidExtractedInvoice({
        // 'O' in 8th position instead of '0'; valid repair is 27AAPFU0939F1ZV
        supplier_gstin: { value: '27AAPFUO939F1ZV', confidence: 0.88 },
      });

      vi.spyOn(global, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              { content: { parts: [{ text: JSON.stringify(ocrLookAlikeInvoice) }] } },
            ],
          }),
          { status: 200 }
        )
      );

      const payload = await processDocument('doc-fix-1', {
        provider: 'gemini',
        currentDate: '2026-11-01',
      });

      expect(payload.supplier.gstin).toBe('27AAPFUO939F1ZV');
      expect(payload.invoice.status).toBe('needs_review');
      const invalidFlag = payload.flags.find((f) => f.code === 'supplier_gstin_invalid');
      expect(invalidFlag).toBeDefined();
      expect(invalidFlag?.suggestion).toBe('27AAPFU0939F1ZV');
      expect(payload.suggestions?.supplier_gstin).toBe('27AAPFU0939F1ZV');
    });

    it('normalizes invoice_no using canonical @/lib/gstr2b/normalize (strips leading zeros)', async () => {
      process.env.GEMINI_API_KEY = 'test-gemini-key';
      const invoice = buildValidExtractedInvoice({
        invoice_no: { value: 'INV/0045/26', confidence: 0.99 },
      });

      vi.spyOn(global, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: JSON.stringify(invoice) }] } }],
          }),
          { status: 200 }
        )
      );

      const payload = await processDocument('doc-fix-1', {
        provider: 'gemini',
        currentDate: '2026-11-01',
      });

      expect(payload.invoice.invoice_no).toBe('INV/0045/26');
      expect(payload.invoice.invoice_no_norm).toBe('INV4526');
    });
  });

  describe('Real-provider fallback (Gemini -> Anthropic)', () => {
    it('falls back to Anthropic when Gemini fails (e.g. HTTP 429/503) and ANTHROPIC_API_KEY is configured', async () => {
      process.env.GEMINI_API_KEY = 'test-gemini-key';
      process.env.ANTHROPIC_API_KEY = 'test-anthropic-key';

      const validInvoice = buildValidExtractedInvoice();

      const fetchSpy = vi
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce(new Response('Rate limit exceeded', { status: 429 }))
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              content: [{ type: 'text', text: JSON.stringify(validInvoice) }],
              usage: { input_tokens: 150, output_tokens: 250 },
            }),
            { status: 200 }
          )
        );

      const payload = await processDocument('doc-fix-1', {
        provider: 'gemini',
        model: 'gemini-1.5-pro',
        currentDate: '2026-11-01',
      });

      expect(fetchSpy).toHaveBeenCalledTimes(2);
      expect(String(fetchSpy.mock.calls[0][0])).toContain('generativelanguage.googleapis.com');
      expect(String(fetchSpy.mock.calls[1][0])).toBe('https://api.anthropic.com/v1/messages');

      // Fallback should not forward Gemini model name to Anthropic
      const anthropicBody = JSON.parse(String(fetchSpy.mock.calls[1][1]?.body));
      expect(anthropicBody.model).not.toBe('gemini-1.5-pro');

      expect(payload.invoice.status).toBe('draft');
      expect(mockRpc).toHaveBeenCalledWith(
        'complete_extraction',
        expect.objectContaining({
          p_payload: expect.objectContaining({
            run: expect.objectContaining({
              provider: 'anthropic',
            }),
          }),
        })
      );
    });

    it('fails cleanly with plain error when Gemini fails and ANTHROPIC_API_KEY is NOT set (never degrades to mock)', async () => {
      process.env.GEMINI_API_KEY = 'test-gemini-key';
      delete process.env.ANTHROPIC_API_KEY;

      const fetchSpy = vi
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce(new Response('Internal Server Error', { status: 500 }));

      await expect(
        processDocument('doc-fix-1', {
          provider: 'gemini',
          currentDate: '2026-11-01',
        })
      ).rejects.toThrow(/Extraction failed with provider 'gemini'.*Gemini API error \(HTTP 500\)/);

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it('fails cleanly without looping when Anthropic is primary and fails (even if GEMINI_API_KEY is set)', async () => {
      process.env.ANTHROPIC_API_KEY = 'test-anthropic-key';
      process.env.GEMINI_API_KEY = 'test-gemini-key';

      const fetchSpy = vi
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce(new Response('Overloaded', { status: 529 }));

      await expect(
        processDocument('doc-fix-1', {
          provider: 'anthropic',
          currentDate: '2026-11-01',
        })
      ).rejects.toThrow(/Extraction failed with provider 'anthropic'.*Anthropic API error \(HTTP 529\)/);

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(mockRpc).not.toHaveBeenCalled();
    });
  });

  describe('Step 4 Security & Correctness Guards', () => {
    it('rejects cross-tenant storage_path mismatch before accessing cache or storage', async () => {
      mockFrom.mockImplementation((table: string) => {
        if (table === 'documents') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({
              data: {
                id: 'doc-attacker-1',
                firm_id: '11111111-1111-4111-8111-111111111111',
                client_id: '22222222-2222-4222-8222-222222222222',
                kind: 'purchase_bill',
                storage_path: '99999999-9999-4999-8999-999999999999/88888888-8888-4888-8888-888888888888/victim-doc',
                sha256: 'victim-hash',
                original_name: 'victim.pdf',
                mime_type: 'application/pdf',
                status: 'queued',
                extract_attempts: 1,
              },
              error: null,
            }),
          };
        }
        throw new Error(`Unexpected table query after storage_path guard: ${table}`);
      });

      await expect(
        processDocument('doc-attacker-1', { provider: 'mock', skipDailyCapCheck: true })
      ).rejects.toThrow(/Security violation: document doc-attacker-1 storage_path/);

      expect(mockStorageFrom).not.toHaveBeenCalled();
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it('rejects non-purchase_bill documents before cache or storage access', async () => {
      mockFrom.mockImplementation((table: string) => {
        if (table === 'documents') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({
              data: {
                id: 'doc-gstr2b-1',
                firm_id: '11111111-1111-4111-8111-111111111111',
                client_id: '22222222-2222-4222-8222-222222222222',
                kind: 'gstr2b_file',
                storage_path: '11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/doc-gstr2b-1',
                sha256: 'some-hash',
                original_name: '2b.json',
                mime_type: 'application/json',
                status: 'queued',
                extract_attempts: 1,
              },
              error: null,
            }),
          };
        }
        throw new Error(`Unexpected table query after kind guard: ${table}`);
      });

      await expect(
        processDocument('doc-gstr2b-1', { provider: 'mock', skipDailyCapCheck: true })
      ).rejects.toThrow(/unsupported kind 'gstr2b_file'/);

      expect(mockStorageFrom).not.toHaveBeenCalled();
      expect(mockRpc).not.toHaveBeenCalled();
    });
  });
});
