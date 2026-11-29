import 'server-only';

import { claimNextDocument, failExtraction } from './claim';
import { processDocument, maskGstin } from './pipeline';
import { ExtractionParseError } from './parse';
import { env } from '@/lib/env';

export interface ExtractionJobResult {
  id: string;
  status: 'fulfilled' | 'rejected';
  outcome?: 'draft' | 'needs_review' | 'failed';
  error?: string;
}

export interface ExtractionBatchResult {
  processed: number;
  succeeded: number;
  failed: number;
  results: ExtractionJobResult[];
}

export interface RunExtractionBatchOptions {
  maxJobs?: number;
  concurrency?: number;
}

/**
 * Runs a batch of extraction jobs across currently queued or expired locked documents.
 * Claims jobs sequentially with SKIP LOCKED and processes them in parallel
 * constrained by the concurrency limit using Promise.allSettled.
 */
export async function runExtractionBatch(
  options?: RunExtractionBatchOptions
): Promise<ExtractionBatchResult> {
  const concurrency = options?.concurrency ?? env.EXTRACTION_CONCURRENCY ?? 3;
  const maxJobs = options?.maxJobs ?? concurrency;

  const claimedDocs = [];
  for (let i = 0; i < maxJobs; i++) {
    try {
      const doc = await claimNextDocument();
      if (!doc) break;
      claimedDocs.push(doc);
    } catch (claimErr) {
      console.error(
        '[worker] Failed to claim next document:',
        claimErr instanceof Error ? claimErr.message : String(claimErr)
      );
      break;
    }
  }

  if (claimedDocs.length === 0) {
    return {
      processed: 0,
      succeeded: 0,
      failed: 0,
      results: [],
    };
  }

  const results: ExtractionJobResult[] = [];

  // Process claimed documents in concurrent chunks
  for (let i = 0; i < claimedDocs.length; i += concurrency) {
    const chunk = claimedDocs.slice(i, i + concurrency);

    const chunkPromises = chunk.map(async (doc): Promise<ExtractionJobResult> => {
      try {
        const payload = await processDocument(doc.id);
        return {
          id: doc.id,
          status: 'fulfilled',
          outcome: payload.invoice.status,
        };
      } catch (err) {
        const rawMessage = err instanceof Error ? err.message : String(err);
        // Mask any GSTIN present in error messages before logging or storing
        const safeMessage = rawMessage.replace(
          /[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}/g,
          (m) => maskGstin(m)
        );

        console.error(`[worker] Document ${doc.id} extraction failed: ${safeMessage}`);

        const isParseError =
          err instanceof ExtractionParseError ||
          Boolean(err && typeof err === 'object' && 'name' in err && (err as { name?: string }).name === 'ExtractionParseError');

        const isRetryable =
          doc.extract_attempts < 3 &&
          !isParseError &&
          !safeMessage.includes('ExtractionParseError') &&
          !safeMessage.includes('Document') &&
          !safeMessage.includes('not found');

        const failureReason = isParseError
          ? `[ExtractionParseError] ${safeMessage}`
          : safeMessage;

        await failExtraction(doc.id, failureReason, isRetryable);

        return {
          id: doc.id,
          status: 'rejected',
          outcome: 'failed',
          error: safeMessage,
        };
      }
    });

    const settled = await Promise.allSettled(chunkPromises);

    for (let j = 0; j < settled.length; j++) {
      const outcome = settled[j];
      if (outcome.status === 'fulfilled') {
        results.push(outcome.value);
      } else {
        const docId = chunk[j]?.id || 'unknown';
        const errMessage = outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason);
        results.push({
          id: docId,
          status: 'rejected',
          outcome: 'failed',
          error: errMessage,
        });
      }
    }
  }

  const succeeded = results.filter((r) => r.status === 'fulfilled').length;
  const failed = results.filter((r) => r.status === 'rejected').length;

  return {
    processed: results.length,
    succeeded,
    failed,
    results,
  };
}
