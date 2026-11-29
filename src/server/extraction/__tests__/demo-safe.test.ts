import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  isDemoSafeModeActive,
  getCachedExtraction,
  setMockCachedExtraction,
  getMockCachedExtraction,
  clearMockCachedExtraction,
  getCachedAudio,
  setMockCachedAudio,
  clearMockCachedAudio,
  ExtractionCacheTimeoutError,
  type ExtractedInvoice,
} from '../demo-safe';

const SAMPLE_INVOICE: ExtractedInvoice = {
  supplier_name: { value: 'Test Supplier Pvt Ltd', confidence: 0.99 },
  supplier_gstin: { value: '27AAPFU0939F1ZV', confidence: 1.0 },
  invoice_no: { value: 'INV-2026-001', confidence: 0.98 },
  invoice_date: { value: '2026-01-15', confidence: 0.95 },
  total: { value: 11800, confidence: 0.99 },
  line_items: [
    {
      item_description: { value: 'Consulting Services', confidence: 0.99 },
      taxable_value: { value: 10000, confidence: 0.99 },
      gst_rate: { value: 18, confidence: 1.0 },
      total_amount: { value: 11800, confidence: 0.99 },
    },
  ],
};

describe('DEMO_SAFE Environment Mode and Safeguards', () => {
  const originalEnv = { ...process.env };

  function setEnv(key: string, value?: string) {
    const envRecord = process.env as Record<string, string | undefined>;
    if (value === undefined) {
      delete envRecord[key];
    } else {
      envRecord[key] = value;
    }
  }

  beforeEach(() => {
    process.env = { ...originalEnv };
    clearMockCachedExtraction();
    clearMockCachedAudio();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    clearMockCachedExtraction();
    clearMockCachedAudio();
    vi.useRealTimers();
  });

  describe('1. Production refusal safeguards', () => {
    it('refuses to enable DEMO_SAFE in production without ALLOW_DEMO_IN_PRODUCTION', () => {
      setEnv('NODE_ENV', 'production');
      setEnv('DEMO_SAFE', 'true');
      setEnv('ALLOW_DEMO_IN_PRODUCTION', undefined);

      expect(() => isDemoSafeModeActive()).toThrowError(
        /DEMO_SAFE mode cannot be enabled in production unless ALLOW_DEMO_IN_PRODUCTION is explicitly set to "true"/i
      );
    });

    it('refuses to enable DEMO_SAFE in production if ALLOW_DEMO_IN_PRODUCTION is false', () => {
      setEnv('NODE_ENV', 'production');
      setEnv('DEMO_SAFE', 'true');
      setEnv('ALLOW_DEMO_IN_PRODUCTION', 'false');

      expect(() => isDemoSafeModeActive()).toThrowError(
        /DEMO_SAFE mode cannot be enabled in production unless ALLOW_DEMO_IN_PRODUCTION is explicitly set to "true"/i
      );
    });

    it('allows DEMO_SAFE in production only when ALLOW_DEMO_IN_PRODUCTION is explicitly "true"', () => {
      setEnv('NODE_ENV', 'production');
      setEnv('DEMO_SAFE', 'true');
      setEnv('ALLOW_DEMO_IN_PRODUCTION', 'true');

      expect(isDemoSafeModeActive()).toBe(true);
    });
  });

  describe('2. Demo safe activation in non-production', () => {
    it('activates when DEMO_SAFE is "true" in development', () => {
      setEnv('NODE_ENV', 'development');
      setEnv('DEMO_SAFE', 'true');
      setEnv('ALLOW_DEMO_IN_PRODUCTION', undefined);

      expect(isDemoSafeModeActive()).toBe(true);
    });

    it('activates when DEMO_SAFE is "true" in test environment', () => {
      setEnv('NODE_ENV', 'test');
      setEnv('DEMO_SAFE', 'true');
      setEnv('ALLOW_DEMO_IN_PRODUCTION', undefined);

      expect(isDemoSafeModeActive()).toBe(true);
    });

    it('returns false when DEMO_SAFE is not set', () => {
      setEnv('NODE_ENV', 'development');
      setEnv('DEMO_SAFE', undefined);

      expect(isDemoSafeModeActive()).toBe(false);
    });

    it('returns false when DEMO_SAFE is "false"', () => {
      setEnv('NODE_ENV', 'development');
      setEnv('DEMO_SAFE', 'false');

      expect(isDemoSafeModeActive()).toBe(false);
    });
  });

  describe('3. Cache retrieval by SHA-256 hash', () => {
    const mockHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

    it('retrieves cached extraction from in-memory mock cache', async () => {
      setMockCachedExtraction(mockHash, SAMPLE_INVOICE);

      expect(getMockCachedExtraction(mockHash)).toEqual(SAMPLE_INVOICE);

      const result = await getCachedExtraction(mockHash);
      expect(result).toEqual(SAMPLE_INVOICE);
    });

    it('returns null on cache miss', async () => {
      const result = await getCachedExtraction('non-existent-sha256-hash');
      expect(result).toBeNull();
    });

    it('retrieves cached extraction from Supabase extraction_cache table when not in mock cache', async () => {
      const mockSupabase = {
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { payload: SAMPLE_INVOICE },
                error: null,
              }),
            }),
          }),
        }),
      };

      const result = await getCachedExtraction(mockHash, {
        supabaseClient: mockSupabase,
      });

      expect(result).toEqual(SAMPLE_INVOICE);
      expect(mockSupabase.from).toHaveBeenCalledWith('extraction_cache');
    });

    it('handles Supabase query errors gracefully and returns null', async () => {
      const mockSupabase = {
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: null,
                error: { message: 'Database connection failed' },
              }),
            }),
          }),
        }),
      };

      const result = await getCachedExtraction(mockHash, {
        supabaseClient: mockSupabase,
      });

      expect(result).toBeNull();
    });
  });

  describe('4. 10s timeout handling', () => {
    it('throws ExtractionCacheTimeoutError when lookup exceeds 10s timeout using fake timers', async () => {
      vi.useFakeTimers();

      const hangingSupabase = {
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockImplementation(
                () => new Promise(() => {}) // never resolves
              ),
            }),
          }),
        }),
      };

      const promise = getCachedExtraction('hanging-sha256', {
        supabaseClient: hangingSupabase,
        timeoutMs: 10_000,
      });

      // Attach catch handler early so unhandled rejection isn't thrown
      promise.catch(() => {});

      // Advance timers past 10 seconds
      await vi.advanceTimersByTimeAsync(10_001);

      await expect(promise).rejects.toThrow(ExtractionCacheTimeoutError);
      await expect(promise).rejects.toThrow(/timed out after 10000ms/i);
    });

    it('respects custom timeoutMs option when provided', async () => {
      const hangingSupabase = {
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockImplementation(
                () => new Promise((resolve) => setTimeout(resolve, 500))
              ),
            }),
          }),
        }),
      };

      await expect(
        getCachedExtraction('slow-sha256', {
          supabaseClient: hangingSupabase,
          timeoutMs: 50,
        })
      ).rejects.toThrow(/timed out after 50ms/i);
    });

    it('resolves cleanly when lookup completes before the 10s timeout', async () => {
      const fastSupabase = {
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { payload: SAMPLE_INVOICE },
                error: null,
              }),
            }),
          }),
        }),
      };

      const result = await getCachedExtraction('fast-sha256', {
        supabaseClient: fastSupabase,
        timeoutMs: 10_000,
      });

      expect(result).toEqual(SAMPLE_INVOICE);
    });
  });

  describe('5. Voice adapter fallback support', () => {
    it('serves cached audio buffer when present in demo-safe mode', async () => {
      const audioBuffer = Buffer.from('fake-audio-bytes');
      setMockCachedAudio('audio-123', audioBuffer);

      const result = await getCachedAudio('audio-123');
      expect(result).toEqual(audioBuffer);
    });

    it('returns null on audio cache miss', async () => {
      const result = await getCachedAudio('unknown-audio');
      expect(result).toBeNull();
    });
  });
});
