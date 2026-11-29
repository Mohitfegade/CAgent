import 'server-only';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../database.types';

/** Supabase storage bucket name for private document storage */
export const STORAGE_BUCKET = 'documents';

/** Default stale upload timeout in hours (unconfirmed 'uploaded' status rows) */
export const DEFAULT_STALE_UPLOAD_TIMEOUT_HOURS = 1;

export interface CleanupUploadsOptions {
  clientId?: string;
  maxAgeHours?: number;
  adminClient?: SupabaseClient<Database> | unknown;
  supabaseClient?: SupabaseClient<Database> | unknown;
}

export interface CleanupUploadsResult {
  totalCleaned: number;
  storageObjectsRemoved: number;
  errors: string[];
}

/**
 * Resolves or initializes the admin Supabase client.
 * When no client is supplied, requires `NEXT_PUBLIC_SUPABASE_URL` and
 * `SUPABASE_SERVICE_ROLE_KEY` from environment variables only.
 */
function resolveAdminClient(
  providedClient?: SupabaseClient<Database> | unknown
): SupabaseClient<Database> {
  if (providedClient) {
    return providedClient as SupabaseClient<Database>;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!supabaseUrl) {
    throw new Error(
      'Missing required environment variable NEXT_PUBLIC_SUPABASE_URL for stale uploads cleanup.'
    );
  }

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceRoleKey) {
    throw new Error(
      'Missing required environment variable SUPABASE_SERVICE_ROLE_KEY for stale uploads cleanup.'
    );
  }

  return createClient<Database>(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

/**
 * Finds unconfirmed documents in public.documents where status = 'uploaded' and
 * created_at is older than the configured threshold (default: 1 hour).
 *
 * For each stale document found:
 * 1. Removes the associated storage object from the 'documents' bucket if it exists.
 * 2. Marks the document as soft-deleted by setting deleted_at = current timestamp.
 *
 * @param options Configuration options (optional clientId filter, maxAgeHours, custom admin client)
 * @returns Summary of totalCleaned records, storageObjectsRemoved count, and any errors encountered
 */
export async function cleanupStaleUploads(
  options?: CleanupUploadsOptions
): Promise<CleanupUploadsResult> {
  const errors: string[] = [];
  let totalCleaned = 0;
  let storageObjectsRemoved = 0;

  const supabase = resolveAdminClient(options?.supabaseClient ?? options?.adminClient);

  const maxAge =
    typeof options?.maxAgeHours === 'number' &&
    !Number.isNaN(options.maxAgeHours) &&
    options.maxAgeHours >= 0
      ? options.maxAgeHours
      : DEFAULT_STALE_UPLOAD_TIMEOUT_HOURS;

  const cutoffIso = new Date(Date.now() - maxAge * 60 * 60 * 1000).toISOString();

  // Find unconfirmed documents in public.documents where status = 'uploaded' and created_at < cutoff
  let query = supabase
    .from('documents')
    .select('id, firm_id, client_id, storage_path, status, created_at, deleted_at')
    .eq('status', 'uploaded')
    .is('deleted_at', null)
    .lt('created_at', cutoffIso)
    .order('created_at', { ascending: true });

  const targetClientId = options?.clientId?.trim();
  if (targetClientId) {
    query = query.eq('client_id', targetClientId);
  }

  const { data: staleDocs, error: selectError } = await query;

  if (selectError) {
    return {
      totalCleaned: 0,
      storageObjectsRemoved: 0,
      errors: [`Failed to query stale documents: ${selectError.message}`],
    };
  }

  if (!staleDocs || staleDocs.length === 0) {
    return {
      totalCleaned: 0,
      storageObjectsRemoved: 0,
      errors: [],
    };
  }

  // Process each stale document
  for (const doc of staleDocs) {
    // 1. Remove storage object from storage bucket 'documents' if it exists
    if (doc.storage_path && doc.storage_path.trim().length > 0) {
      try {
        const { data: removeData, error: removeError } = await supabase.storage
          .from(STORAGE_BUCKET)
          .remove([doc.storage_path]);

        if (removeError) {
          errors.push(
            `Document ${doc.id}: failed to remove storage object (${doc.storage_path}): ${removeError.message}`
          );
        } else if (removeData && removeData.length > 0) {
          storageObjectsRemoved += removeData.length;
        }
      } catch (storageErr) {
        const msg = storageErr instanceof Error ? storageErr.message : String(storageErr);
        errors.push(
          `Document ${doc.id}: exception removing storage object (${doc.storage_path}): ${msg}`
        );
      }
    }

    // 2. Mark document as soft-deleted
    try {
      const nowIso = new Date().toISOString();
      const { data: updatedRows, error: updateError } = await supabase
        .from('documents')
        .update({
          deleted_at: nowIso,
          updated_at: nowIso,
        })
        .eq('id', doc.id)
        .eq('status', 'uploaded')
        .is('deleted_at', null)
        .select('id');

      if (updateError) {
        errors.push(
          `Document ${doc.id}: failed to mark as deleted: ${updateError.message}`
        );
      } else if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
        errors.push(
          `Document ${doc.id}: failed to mark as deleted: 0 rows affected`
        );
      } else {
        totalCleaned += updatedRows.length;
      }
    } catch (updateErr) {
      const msg = updateErr instanceof Error ? updateErr.message : String(updateErr);
      errors.push(
        `Document ${doc.id}: exception marking as deleted: ${msg}`
      );
    }
  }

  return {
    totalCleaned,
    storageObjectsRemoved,
    errors,
  };
}
