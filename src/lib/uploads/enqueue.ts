import { after } from 'next/server';

export interface EnqueueResult {
  queued: boolean;
  documentId: string;
}

interface ClaimedRow {
  id: string;
  extract_attempts?: number;
}

async function claimAndProcess(requestedDocumentId: string): Promise<void> {
  const { createAdminClient } = await import('@/lib/supabase/admin');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createAdminClient<any>();

  const { data, error } = await supabase.rpc('claim_next_document');
  if (error) {
    throw new Error(
      `Failed to claim document via claim_next_document (enqueued ${requestedDocumentId}): ${error.message}`
    );
  }

  const claimedRows: ClaimedRow[] = Array.isArray(data)
    ? data.filter((row): row is ClaimedRow => Boolean(row && typeof row.id === 'string'))
    : data && typeof (data as ClaimedRow).id === 'string'
      ? [data as ClaimedRow]
      : [];

  if (claimedRows.length === 0) {
    // Already claimed by cron or another concurrent worker; skip to avoid double-processing.
    return;
  }

  const { processDocument } = await import('@/server/extraction/pipeline');

  for (const claimed of claimedRows) {
    try {
      await processDocument(claimed.id);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      const isParseError =
        Boolean(
          err &&
            typeof err === 'object' &&
            'name' in err &&
            (err as { name?: string }).name === 'ExtractionParseError'
        ) || reason.includes('ExtractionParseError');
      const attempts = typeof claimed.extract_attempts === 'number' ? claimed.extract_attempts : 1;
      const retryable = attempts < 3 && !isParseError && !reason.includes('not found');

      try {
        await supabase.rpc('fail_extraction', {
          p_document_id: claimed.id,
          p_reason: reason.slice(0, 1000),
          p_retryable: retryable,
        });
      } catch {
        // Ignore secondary failure when reporting extraction failure
      }

      throw err;
    }
  }
}

/**
 * Enqueue a confirmed document for background text/data extraction.
 *
 * Uses Next.js 15+ `after()` to defer the heavy LLM extraction work until
 * after the upload response has been sent to the client.
 * Atomically claims the document via `claim_next_document` before calling
 * `processDocument` to prevent racing with the cron worker.
 * Falls back to an unawaited promise in non-Next environments or if `after()` throws.
 */
export async function enqueueExtraction(documentId: string): Promise<EnqueueResult> {
  let scheduledWithAfter = false;

  try {
    if (typeof after === 'function') {
      after(async () => {
        try {
          await claimAndProcess(documentId);
        } catch (err) {
          console.error(
            `[enqueue] Background extraction failed for document ${documentId}:`,
            err instanceof Error ? err.message : String(err)
          );
        }
      });
      scheduledWithAfter = true;
    }
  } catch {
    // after() can throw when invoked outside a request context (e.g. CLI, scripts, test environments)
    scheduledWithAfter = false;
  }

  if (!scheduledWithAfter) {
    // Graceful asynchronous fallback
    claimAndProcess(documentId).catch((err) => {
      console.error(
        `[enqueue] Fallback extraction failed for document ${documentId}:`,
        err instanceof Error ? err.message : String(err)
      );
    });
  }

  return {
    queued: true,
    documentId,
  };
}
