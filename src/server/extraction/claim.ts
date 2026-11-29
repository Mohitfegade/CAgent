import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';

export interface ClaimedDocument {
  id: string;
  firm_id: string;
  client_id: string;
  storage_path: string;
  sha256: string;
  mime_type: string;
  file_size: number;
  extract_attempts: number;
}

/**
 * Claims the next queued or expired locked document from the worker queue
 * using the PostgreSQL `claim_next_document()` RPC with `SKIP LOCKED`.
 *
 * Returns null if no document is available to claim.
 */
export async function claimNextDocument(): Promise<ClaimedDocument | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createAdminClient<any>();

  const { data, error } = await supabase.rpc('claim_next_document');

  if (error) {
    console.error('[claim] Failed to execute claim_next_document RPC:', error.message);
    throw new Error(`Worker queue claim failed: ${error.message}`);
  }

  if (!data) {
    return null;
  }

  // Supabase RPC can return a single row or an array depending on function definition
  const claimed = Array.isArray(data) ? data[0] : data;
  if (!claimed || !claimed.id) {
    return null;
  }

  return claimed as ClaimedDocument;
}

/**
 * Records an extraction failure for a claimed document.
 * If retryable is true and attempts < 3, requeues the document.
 * Otherwise transitions document to 'failed'.
 */
export async function failExtraction(
  documentId: string,
  reason: string,
  retryable: boolean = false
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createAdminClient<any>();

  const { error } = await supabase.rpc('fail_extraction', {
    p_document_id: documentId,
    p_reason: reason.slice(0, 1000),
    p_retryable: retryable,
  });

  if (error) {
    console.error(`[claim] Failed to execute fail_extraction RPC for ${documentId}:`, error.message);
  }
}
