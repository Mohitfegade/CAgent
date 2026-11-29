import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));

const mockRunExtractionBatch = vi.fn();

vi.mock('@/server/extraction/worker', () => ({
  runExtractionBatch: (...args: unknown[]) => mockRunExtractionBatch(...args),
}));

import { POST } from '../route';

function makeRequest(headers: Record<string, string> = {}): NextRequest {
  return new NextRequest('http://localhost:3000/api/extraction/run', {
    method: 'POST',
    headers,
  });
}

describe('POST /api/extraction/run', () => {
  const originalCronSecret = process.env.CRON_SECRET;

  beforeEach(() => {
    vi.clearAllMocks();
    mockRunExtractionBatch.mockResolvedValue({
      processed: 2,
      succeeded: 2,
      failed: 0,
      results: [
        { id: 'doc-1', status: 'fulfilled', outcome: 'draft' },
        { id: 'doc-2', status: 'fulfilled', outcome: 'needs_review' },
      ],
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    if (originalCronSecret === undefined) {
      delete process.env.CRON_SECRET;
    } else {
      process.env.CRON_SECRET = originalCronSecret;
    }
  });

  describe('Missing or empty CRON_SECRET fails closed across all environments', () => {
    it.each(['development', 'test', 'production'] as const)(
      'returns 401 when CRON_SECRET is unset in NODE_ENV=%s',
      async (nodeEnv) => {
        vi.stubEnv('NODE_ENV', nodeEnv);
        delete process.env.CRON_SECRET;

        const res = await POST(makeRequest());
        const body = await res.json();

        expect(res.status).toBe(401);
        expect(body.error).toMatch(/unauthorized/i);
        expect(mockRunExtractionBatch).not.toHaveBeenCalled();
      }
    );

    it('returns 401 when CRON_SECRET is empty or whitespace-only', async () => {
      vi.stubEnv('NODE_ENV', 'development');
      process.env.CRON_SECRET = '   ';

      const res = await POST(makeRequest({ 'x-cron-secret': '   ' }));

      expect(res.status).toBe(401);
      expect(mockRunExtractionBatch).not.toHaveBeenCalled();
    });
  });

  describe('Header validation when CRON_SECRET is configured', () => {
    beforeEach(() => {
      vi.stubEnv('NODE_ENV', 'development');
      process.env.CRON_SECRET = 'super-secret-cron-token';
    });

    it('returns 401 when no authorization header or x-cron-secret header is provided', async () => {
      const res = await POST(makeRequest());

      expect(res.status).toBe(401);
      expect(mockRunExtractionBatch).not.toHaveBeenCalled();
    });

    it('returns 401 when x-cron-secret does not match CRON_SECRET', async () => {
      const res = await POST(makeRequest({ 'x-cron-secret': 'wrong-secret' }));

      expect(res.status).toBe(401);
      expect(mockRunExtractionBatch).not.toHaveBeenCalled();
    });

    it('returns 401 when Authorization Bearer token does not match CRON_SECRET', async () => {
      const res = await POST(
        makeRequest({ authorization: 'Bearer wrong-secret' })
      );

      expect(res.status).toBe(401);
      expect(mockRunExtractionBatch).not.toHaveBeenCalled();
    });

    it('returns 401 when Authorization uses non-Bearer scheme', async () => {
      const res = await POST(
        makeRequest({ authorization: 'Basic super-secret-cron-token' })
      );

      expect(res.status).toBe(401);
      expect(mockRunExtractionBatch).not.toHaveBeenCalled();
    });

    it('returns 200 and executes batch when x-cron-secret matches', async () => {
      const res = await POST(
        makeRequest({ 'x-cron-secret': 'super-secret-cron-token' })
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(mockRunExtractionBatch).toHaveBeenCalledTimes(1);
      expect(body).toEqual({
        processed: 2,
        succeeded: 2,
        failed: 0,
        results: [
          { id: 'doc-1', status: 'fulfilled', outcome: 'draft' },
          { id: 'doc-2', status: 'fulfilled', outcome: 'needs_review' },
        ],
      });
    });

    it('returns 200 and executes batch when Authorization Bearer matches', async () => {
      const res = await POST(
        makeRequest({ authorization: 'Bearer super-secret-cron-token' })
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(mockRunExtractionBatch).toHaveBeenCalledTimes(1);
      expect(body.processed).toBe(2);
    });

    it('returns 500 if runExtractionBatch throws after successful authentication', async () => {
      mockRunExtractionBatch.mockRejectedValueOnce(new Error('Worker DB failure'));

      const res = await POST(
        makeRequest({ 'x-cron-secret': 'super-secret-cron-token' })
      );
      const body = await res.json();

      expect(res.status).toBe(500);
      expect(body.error).toMatch(/internal error/i);
    });
  });
});
