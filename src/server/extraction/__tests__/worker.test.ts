import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('server-only', () => ({}));

const mockClaimNextDocument = vi.fn();
const mockFailExtraction = vi.fn();
const mockProcessDocument = vi.fn();

vi.mock('../claim', () => ({
  claimNextDocument: () => mockClaimNextDocument(),
  failExtraction: (docId: string, reason: string, retryable: boolean) =>
    mockFailExtraction(docId, reason, retryable),
}));

vi.mock('../pipeline', () => ({
  processDocument: (docId: string) => mockProcessDocument(docId),
  maskGstin: (gstin?: string | null) => {
    if (!gstin) return 'N/A';
    const clean = gstin.trim();
    if (clean.length <= 4) return clean;
    return '*'.repeat(clean.length - 4) + clean.slice(-4);
  },
}));

import { runExtractionBatch } from '../worker';
import { ExtractionParseError } from '../parse';

describe('Extraction Worker (runExtractionBatch)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('handles empty queue gracefully when no documents are claimable', async () => {
    mockClaimNextDocument.mockResolvedValue(null);

    const result = await runExtractionBatch();

    expect(result.processed).toBe(0);
    expect(result.succeeded).toBe(0);
    expect(result.failed).toBe(0);
    expect(result.results).toEqual([]);
    expect(mockProcessDocument).not.toHaveBeenCalled();
  });

  it('respects concurrency limit and processes jobs in parallel', async () => {
    const doc1 = {
      id: 'doc-1',
      firm_id: 'firm-1',
      client_id: 'client-1',
      storage_path: 'path-1',
      extract_attempts: 1,
    };
    const doc2 = {
      id: 'doc-2',
      firm_id: 'firm-1',
      client_id: 'client-1',
      storage_path: 'path-2',
      extract_attempts: 1,
    };

    mockClaimNextDocument
      .mockResolvedValueOnce(doc1)
      .mockResolvedValueOnce(doc2)
      .mockResolvedValue(null);

    mockProcessDocument.mockImplementation(async (id: string) => ({
      document_id: id,
      invoice: { status: 'draft' },
    }));

    const result = await runExtractionBatch({ concurrency: 2, maxJobs: 2 });

    expect(result.processed).toBe(2);
    expect(result.succeeded).toBe(2);
    expect(result.failed).toBe(0);
    expect(result.results).toHaveLength(2);
    expect(result.results[0]).toEqual({
      id: 'doc-1',
      status: 'fulfilled',
      outcome: 'draft',
    });
    expect(result.results[1]).toEqual({
      id: 'doc-2',
      status: 'fulfilled',
      outcome: 'draft',
    });
    expect(mockClaimNextDocument).toHaveBeenCalledTimes(2);
  });

  it('marks failed document as retryable when attempts < 3', async () => {
    const doc = {
      id: 'doc-transient',
      firm_id: 'firm-1',
      client_id: 'client-1',
      storage_path: 'path',
      extract_attempts: 1,
    };

    mockClaimNextDocument.mockResolvedValueOnce(doc).mockResolvedValue(null);
    mockProcessDocument.mockRejectedValueOnce(new Error('Network timeout contacting model API'));
    mockFailExtraction.mockResolvedValueOnce(undefined);

    const result = await runExtractionBatch({ maxJobs: 1 });

    expect(result.processed).toBe(1);
    expect(result.succeeded).toBe(0);
    expect(result.failed).toBe(1);
    expect(result.results[0].status).toBe('rejected');
    expect(result.results[0].error).toContain('Network timeout');

    // Attempt 1 < 3, so retryable should be true
    expect(mockFailExtraction).toHaveBeenCalledWith(
      'doc-transient',
      expect.stringContaining('Network timeout'),
      true
    );
  });

  it('marks failed document as non-retryable terminal failure when attempts >= 3', async () => {
    const doc = {
      id: 'doc-terminal',
      firm_id: 'firm-1',
      client_id: 'client-1',
      storage_path: 'path',
      extract_attempts: 3, // Exhausted retries
    };

    mockClaimNextDocument.mockResolvedValueOnce(doc).mockResolvedValue(null);
    mockProcessDocument.mockRejectedValueOnce(new Error('Persistent server error'));
    mockFailExtraction.mockResolvedValueOnce(undefined);

    const result = await runExtractionBatch({ maxJobs: 1 });

    expect(result.processed).toBe(1);
    expect(result.failed).toBe(1);

    // attempts >= 3, so retryable should be false
    expect(mockFailExtraction).toHaveBeenCalledWith(
      'doc-terminal',
      expect.stringContaining('Persistent server error'),
      false
    );
  });

  it('marks unparseable output (ExtractionParseError) as non-retryable to avoid burning tokens', async () => {
    const doc = {
      id: 'doc-unparseable',
      firm_id: 'firm-1',
      client_id: 'client-1',
      storage_path: 'path',
      extract_attempts: 1,
    };

    mockClaimNextDocument.mockResolvedValueOnce(doc).mockResolvedValue(null);
    mockProcessDocument.mockRejectedValueOnce(
      new ExtractionParseError('Model output failed schema validation: Field lines: missing')
    );
    mockFailExtraction.mockResolvedValueOnce(undefined);

    const result = await runExtractionBatch({ maxJobs: 1 });

    expect(result.processed).toBe(1);
    expect(result.failed).toBe(1);

    // ExtractionParseError is non-retryable
    expect(mockFailExtraction).toHaveBeenCalledWith(
      'doc-unparseable',
      expect.stringContaining('ExtractionParseError'),
      false
    );
  });

  it('masks raw GSTINs in error messages before logging or saving failure reason', async () => {
    const doc = {
      id: 'doc-sensitive',
      firm_id: 'firm-1',
      client_id: 'client-1',
      storage_path: 'path',
      extract_attempts: 1,
    };

    const rawError = 'Validation failed for supplier 27AAACH7409R1ZZ during calculation';
    mockClaimNextDocument.mockResolvedValueOnce(doc).mockResolvedValue(null);
    mockProcessDocument.mockRejectedValueOnce(new Error(rawError));
    mockFailExtraction.mockResolvedValueOnce(undefined);

    const result = await runExtractionBatch({ maxJobs: 1 });

    expect(result.results[0].error).not.toContain('27AAACH7409R1ZZ');
    expect(result.results[0].error).toContain('***********R1ZZ');

    expect(mockFailExtraction).toHaveBeenCalledWith(
      'doc-sensitive',
      expect.stringContaining('***********R1ZZ'),
      expect.any(Boolean)
    );
  });
});
