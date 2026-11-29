import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('server-only', () => ({}));

const mockAfter = vi.fn();
vi.mock('next/server', () => ({
  after: (cb: () => Promise<void> | void) => mockAfter(cb),
}));

const mockRpc = vi.fn();
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: mockRpc,
  }),
}));

const mockProcessDocument = vi.fn();
vi.mock('@/server/extraction/pipeline', () => ({
  processDocument: (docId: string) => mockProcessDocument(docId),
}));

import { enqueueExtraction } from '../enqueue';

async function flushMicrotasks(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('enqueueExtraction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('claims via claim_next_document before calling processDocument inside after()', async () => {
    const docId = '11111111-1111-4111-a111-111111111111';
    const callOrder: string[] = [];

    let scheduledCallback: (() => Promise<void>) | undefined;
    mockAfter.mockImplementation((cb: () => Promise<void>) => {
      scheduledCallback = cb;
    });

    mockRpc.mockImplementation(async (fnName: string) => {
      callOrder.push(`rpc:${fnName}`);
      if (fnName === 'claim_next_document') {
        return { data: [{ id: docId, extract_attempts: 1 }], error: null };
      }
      return { data: null, error: null };
    });

    mockProcessDocument.mockImplementation(async (id: string) => {
      callOrder.push(`processDocument:${id}`);
      return { document_id: id };
    });

    const result = await enqueueExtraction(docId);
    expect(result).toEqual({ queued: true, documentId: docId });
    expect(mockAfter).toHaveBeenCalledTimes(1);
    expect(mockProcessDocument).not.toHaveBeenCalled();

    await scheduledCallback?.();

    expect(callOrder).toEqual([
      'rpc:claim_next_document',
      `processDocument:${docId}`,
    ]);
    expect(mockRpc).toHaveBeenCalledWith('claim_next_document');
    expect(mockProcessDocument).toHaveBeenCalledWith(docId);
  });

  it('does not call processDocument if claim_next_document returns empty array (already claimed by cron)', async () => {
    const docId = '22222222-2222-4222-a222-222222222222';
    let scheduledCallback: (() => Promise<void>) | undefined;
    mockAfter.mockImplementation((cb: () => Promise<void>) => {
      scheduledCallback = cb;
    });

    mockRpc.mockResolvedValue({ data: [], error: null });

    await enqueueExtraction(docId);
    await scheduledCallback?.();

    expect(mockRpc).toHaveBeenCalledWith('claim_next_document');
    expect(mockProcessDocument).not.toHaveBeenCalled();
  });

  it('does not call processDocument if claim_next_document returns null', async () => {
    const docId = '33333333-3333-4333-a333-333333333333';
    let scheduledCallback: (() => Promise<void>) | undefined;
    mockAfter.mockImplementation((cb: () => Promise<void>) => {
      scheduledCallback = cb;
    });

    mockRpc.mockResolvedValue({ data: null, error: null });

    await enqueueExtraction(docId);
    await scheduledCallback?.();

    expect(mockRpc).toHaveBeenCalledWith('claim_next_document');
    expect(mockProcessDocument).not.toHaveBeenCalled();
  });

  it('supports single-row claim_next_document RPC return shape', async () => {
    const claimedId = '44444444-4444-4444-a444-444444444444';
    let scheduledCallback: (() => Promise<void>) | undefined;
    mockAfter.mockImplementation((cb: () => Promise<void>) => {
      scheduledCallback = cb;
    });

    mockRpc.mockResolvedValue({
      data: { id: claimedId, extract_attempts: 1 },
      error: null,
    });
    mockProcessDocument.mockResolvedValue({ document_id: claimedId });

    await enqueueExtraction(claimedId);
    await scheduledCallback?.();

    expect(mockProcessDocument).toHaveBeenCalledWith(claimedId);
  });

  it('falls back to async claim+process when after() throws outside request scope', async () => {
    const docId = '55555555-5555-4555-a555-555555555555';
    mockAfter.mockImplementation(() => {
      throw new Error('after() called outside request scope');
    });

    mockRpc.mockResolvedValue({
      data: [{ id: docId, extract_attempts: 1 }],
      error: null,
    });
    mockProcessDocument.mockResolvedValue({ document_id: docId });

    const result = await enqueueExtraction(docId);
    expect(result).toEqual({ queued: true, documentId: docId });

    await flushMicrotasks();

    expect(mockRpc).toHaveBeenCalledWith('claim_next_document');
    expect(mockProcessDocument).toHaveBeenCalledWith(docId);
  });

  it('records fail_extraction and logs cleanly when processDocument throws', async () => {
    const docId = '66666666-6666-4666-a666-666666666666';
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    let scheduledCallback: (() => Promise<void>) | undefined;
    mockAfter.mockImplementation((cb: () => Promise<void>) => {
      scheduledCallback = cb;
    });

    mockRpc.mockImplementation(async (fnName: string) => {
      if (fnName === 'claim_next_document') {
        return { data: [{ id: docId, extract_attempts: 1 }], error: null };
      }
      return { data: null, error: null };
    });
    mockProcessDocument.mockRejectedValue(new Error('Vision API timeout'));

    await enqueueExtraction(docId);
    await expect(scheduledCallback?.()).resolves.toBeUndefined();

    expect(mockRpc).toHaveBeenCalledWith('fail_extraction', {
      p_document_id: docId,
      p_reason: 'Vision API timeout',
      p_retryable: true,
    });
    expect(consoleSpy).toHaveBeenCalled();

    consoleSpy.mockRestore();
  });

  it('logs error and skips processDocument when claim_next_document returns an error', async () => {
    const docId = '77777777-7777-4777-a777-777777777777';
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    let scheduledCallback: (() => Promise<void>) | undefined;
    mockAfter.mockImplementation((cb: () => Promise<void>) => {
      scheduledCallback = cb;
    });

    mockRpc.mockResolvedValue({
      data: null,
      error: { message: 'connection refused' },
    });

    await enqueueExtraction(docId);
    await expect(scheduledCallback?.()).resolves.toBeUndefined();

    expect(mockProcessDocument).not.toHaveBeenCalled();
    expect(consoleSpy).toHaveBeenCalled();

    consoleSpy.mockRestore();
  });
});
