'use server';

import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createServerClient } from '@/lib/supabase/server';
import { requireFirmRole, requireClientAccess } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/require-user';
import type { ActionResult } from '@/lib/auth/types';
import type { Database } from '@/lib/database.types';
import type {
  PrepareUploadFile,
  PrepareUploadsResult,
  PreparedUpload,
  DuplicateFileNotice,
  DocumentListItem,
} from './types';
import {
  MAX_FILE_SIZE_BYTES,
  MAX_FILES_PER_BATCH,
  ALLOWED_MIME_TYPES,
  STORAGE_BUCKET,
} from './limits';
import {
  buildDocumentStoragePath,
  isValidUuid,
  parseDocumentStoragePath,
} from './paths';
import { isValidDocumentBytes } from './sniff';
import { createPreviewUrl, listDocuments } from './queries';
import { enqueueExtraction } from './enqueue';

/**
 * Extended database schema including Migration 120 uploads RPCs.
 */
type UploadsDatabase = Database & {
  public: Database['public'] & {
    Functions: Database['public']['Functions'] & {
      check_upload_quota: {
        Args: { client_id_param: string; n?: number };
        Returns: boolean;
      };
      confirm_document_upload: {
        Args: { document_id_param: string };
        Returns: unknown;
      };
      fail_document_upload: {
        Args: { document_id_param: string; reason?: string };
        Returns: unknown;
      };
      cleanup_stale_uploads: {
        Args: { client_id_param: string };
        Returns: number;
      };
    };
  };
};

/**
 * Checks whether an error is a Next.js navigation redirect exception.
 */
function isRedirectError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'digest' in error &&
    typeof (error as { digest?: unknown }).digest === 'string' &&
    ((error as { digest: string }).digest.startsWith('NEXT_REDIRECT') || false)
  );
}

/**
 * Prepares direct-to-storage signed upload URLs for a batch of purchase-bill files.
 * Validates batch limits, file sizes, MIME types, rate quotas, and detects duplicates.
 *
 * Authenticates either an accountant (staff/admin) or client owner.
 *
 * @param clientId - The client UUID to associate uploaded bills with
 * @param files - Array of file metadata items to prepare
 * @returns ActionResult containing prepared URLs, duplicates, and rejected files
 */
export async function prepareUploads(
  clientId: string,
  files: PrepareUploadFile[]
): Promise<ActionResult<PrepareUploadsResult>> {
  try {
    if (!clientId || typeof clientId !== 'string' || clientId.trim() === '') {
      return { ok: false, message: 'Please select a valid client.' };
    }

    const cleanClientId = clientId.trim();

    // 1. Batch size validation
    if (!files || !Array.isArray(files) || files.length === 0) {
      return { ok: false, message: 'Please select at least one bill to upload.' };
    }

    if (files.length > MAX_FILES_PER_BATCH) {
      return {
        ok: false,
        message: 'You can send up to 20 bills at a time. Please select fewer bills and try again.',
      };
    }

    // 2. Authenticate session (accountant via requireFirmRole or owner via requireClientAccess)
    const session = await requireUser();
    const supabase = await createServerClient<UploadsDatabase>();
    let firmId: string;

    if (session.firm) {
      // Accountant path: firm member with at least 'staff' role
      await requireFirmRole('staff');
      firmId = session.firm.id;

      // Ensure accountant's firm owns this client
      const { data: clientRow, error: clientErr } = await supabase
        .from('clients')
        .select('id, firm_id')
        .eq('id', cleanClientId)
        .eq('firm_id', firmId)
        .is('deleted_at', null)
        .maybeSingle();

      if (clientErr || !clientRow) {
        return { ok: false, message: 'You do not have access to this client.' };
      }
    } else {
      // Client owner path: ensure access to this specific client
      await requireClientAccess(cleanClientId);

      // Look up owning firmId from database
      const { data: clientRow, error: clientErr } = await supabase
        .from('clients')
        .select('firm_id')
        .eq('id', cleanClientId)
        .is('deleted_at', null)
        .maybeSingle();

      if (clientErr || !clientRow?.firm_id) {
        return { ok: false, message: 'Client business record not found.' };
      }
      firmId = clientRow.firm_id;
    }

    // 3. Quota check: max 100 uploads per client per hour
    const { data: withinQuota, error: quotaError } = await supabase.rpc(
      'check_upload_quota',
      {
        client_id_param: cleanClientId,
        n: files.length,
      }
    );

    if (quotaError || withinQuota === false) {
      return {
        ok: false,
        message:
          'You have reached the upload limit for this hour (100 files). Please wait a while before sending more bills.',
      };
    }

    const prepared: PreparedUpload[] = [];
    const duplicates: DuplicateFileNotice[] = [];
    const rejected: Array<{ originalName: string; reason: string }> = [];

    // 4. Validate per-file attributes (size, MIME type, SHA-256)
    const validFilesToProcess: PrepareUploadFile[] = [];

    for (const file of files) {
      const rawFile = file as unknown as Record<string, unknown>;
      if (!file || typeof file !== 'object') {
        rejected.push({
          originalName: (rawFile?.originalName as string) || 'Unknown file',
          reason: 'Invalid file information provided.',
        });
        continue;
      }

      // Size check: must be > 0 and <= MAX_FILE_SIZE_BYTES (10MB)
      if (
        typeof file.sizeBytes !== 'number' ||
        file.sizeBytes <= 0 ||
        file.sizeBytes > MAX_FILE_SIZE_BYTES
      ) {
        rejected.push({
          originalName: file.originalName,
          reason: 'This file is larger than 10 MB. Please send a smaller photo or document.',
        });
        continue;
      }

      // MIME type check
      const rawMime = (file.mimeType || '').trim().toLowerCase();
      const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      if (!(ALLOWED_MIME_TYPES as readonly string[]).includes(normalizedMime)) {
        rejected.push({
          originalName: file.originalName,
          reason: 'Unsupported file format. Please send a clear photo or PDF bill.',
        });
        continue;
      }

      // SHA-256 hex string validation
      if (!file.sha256 || typeof file.sha256 !== 'string' || file.sha256.length !== 64) {
        rejected.push({
          originalName: file.originalName,
          reason: 'Could not compute file checksum. Please try again.',
        });
        continue;
      }

      validFilesToProcess.push({
        ...file,
        mimeType: normalizedMime,
      });
    }

    // 5. Query active documents for duplicates (same client_id and sha256)
    const shaList = Array.from(new Set(validFilesToProcess.map((f) => f.sha256)));
    const existingDbDocs = new Map<string, string>();

    if (shaList.length > 0) {
      const { data: foundDocs, error: dupError } = await supabase
        .from('documents')
        .select('id, sha256')
        .eq('client_id', cleanClientId)
        .is('deleted_at', null)
        .in('sha256', shaList);

      if (!dupError && foundDocs) {
        for (const d of foundDocs) {
          if (d.sha256) {
            existingDbDocs.set(d.sha256, d.id);
          }
        }
      }
    }

    // 6. Process non-duplicates: insert document row and create signed upload URL
    const batchSeenSha = new Map<string, string>();

    for (const file of validFilesToProcess) {
      // Check database duplicate
      const existingDocId = existingDbDocs.get(file.sha256);
      if (existingDocId) {
        duplicates.push({
          originalName: file.originalName,
          sha256: file.sha256,
          existingDocumentId: existingDocId,
          message: 'You already sent this bill',
        });
        continue;
      }

      // Check intra-batch duplicate
      const batchDocId = batchSeenSha.get(file.sha256);
      if (batchDocId) {
        duplicates.push({
          originalName: file.originalName,
          sha256: file.sha256,
          existingDocumentId: batchDocId,
          message: 'You already sent this bill',
        });
        continue;
      }

      const documentId = crypto.randomUUID();
      const storagePath = buildDocumentStoragePath(firmId, cleanClientId, documentId);

      let cleanPeriodFp: string | null = null;
      if (file.periodFp && /^(0[1-9]|1[0-2])[0-9]{4}$/.test(file.periodFp)) {
        cleanPeriodFp = file.periodFp;
      }

      // Insert document row with status 'uploaded'
      const { error: insertError } = await supabase.from('documents').insert({
        id: documentId,
        firm_id: firmId,
        client_id: cleanClientId,
        kind: 'purchase_bill',
        storage_path: storagePath,
        original_name: file.originalName,
        mime_type: file.mimeType,
        size_bytes: file.sizeBytes,
        sha256: file.sha256,
        status: 'uploaded',
        uploaded_by: session.user.id,
        period_fp: cleanPeriodFp,
      });

      if (insertError) {
        if (insertError.code === '23505' || insertError.message?.includes('unique')) {
          duplicates.push({
            originalName: file.originalName,
            sha256: file.sha256,
            existingDocumentId: documentId,
            message: 'You already sent this bill',
          });
        } else {
          rejected.push({
            originalName: file.originalName,
            reason: 'Could not prepare this bill for upload. Please try again.',
          });
        }
        continue;
      }

      // Create signed direct-upload URL for Supabase storage
      const { data: signData, error: signError } = await supabase.storage
        .from(STORAGE_BUCKET)
        .createSignedUploadUrl(storagePath);

      if (signError || !signData) {
        // Rollback inserted row if signed URL creation failed
        await supabase.from('documents').delete().eq('id', documentId);
        rejected.push({
          originalName: file.originalName,
          reason: 'Could not create an upload link for this bill. Please try again.',
        });
        continue;
      }

      batchSeenSha.set(file.sha256, documentId);

      prepared.push({
        documentId,
        originalName: file.originalName,
        storagePath,
        signedUploadUrl:
          (signData as { signedUrl?: string }).signedUrl ||
          (signData as unknown as { signedUploadUrl?: string }).signedUploadUrl ||
          '',
        token: signData.token,
      });
    }

    return {
      ok: true,
      data: {
        prepared,
        duplicates,
        rejected,
      },
    };
  } catch (error: unknown) {
    if (isRedirectError(error)) {
      throw error;
    }
    return {
      ok: false,
      message: 'An unexpected error occurred while preparing your uploads.',
    };
  }
}

/**
 * Confirms a direct-to-storage upload: verifies storage path ownership,
 * downloads the uploaded object, verifies exact byte size, magic bytes against
 * the stored MIME type, and server-side SHA-256 checksum. On any validation
 * failure, removes the storage object and marks the upload failed; otherwise
 * confirms the upload in the database and enqueues extraction.
 *
 * @param documentId - The document UUID to confirm
 * @returns ActionResult with the confirmed document status
 */
export async function confirmUpload(
  documentId: string
): Promise<ActionResult<{ documentId: string; status: 'queued' }>> {
  try {
    if (!documentId || typeof documentId !== 'string' || documentId.trim() === '') {
      return { ok: false, message: 'Invalid document identifier.' };
    }

    const cleanDocId = documentId.trim();
    if (!isValidUuid(cleanDocId)) {
      return { ok: false, message: 'Invalid document identifier.' };
    }

    const session = await requireUser();
    const supabase = await createServerClient<UploadsDatabase>();

    // 1. Fetch document row from DB
    const { data: doc, error: fetchErr } = await supabase
      .from('documents')
      .select('id, firm_id, client_id, storage_path, mime_type, size_bytes, sha256, status')
      .eq('id', cleanDocId)
      .is('deleted_at', null)
      .maybeSingle();

    if (fetchErr || !doc) {
      return { ok: false, message: 'Document not found.' };
    }

    // 2. Authenticate session: firm member or client owner with access
    const isFirmMember = !!(session.firm && session.firm.id === doc.firm_id);
    const isClientOwner = session.clients.some(
      (c) => c.id === doc.client_id && c.role === 'owner'
    );
    if (!isFirmMember && !isClientOwner) {
      return { ok: false, message: 'You do not have access to this document.' };
    }

    // Idempotent: if already queued, return success immediately
    if (doc.status === 'queued') {
      return {
        ok: true,
        data: { documentId: cleanDocId, status: 'queued' },
      };
    }

    if (doc.status !== 'uploaded') {
      return {
        ok: false,
        message: 'Document cannot be confirmed in its current status.',
      };
    }

    // 3. Verify storage_path prefix and structural integrity
    const expectedPrefix = `${doc.firm_id}/${doc.client_id}/`;
    const parsedPath = parseDocumentStoragePath(doc.storage_path);
    const hasValidStoragePath =
      typeof doc.storage_path === 'string' &&
      doc.storage_path.startsWith(expectedPrefix) &&
      parsedPath !== null &&
      parsedPath.firmId === doc.firm_id &&
      parsedPath.clientId === doc.client_id &&
      parsedPath.documentId === doc.id &&
      doc.storage_path === `${doc.firm_id}/${doc.client_id}/${doc.id}`;

    if (!hasValidStoragePath) {
      if (typeof doc.storage_path === 'string' && doc.storage_path.trim() !== '') {
        try {
          await supabase.storage.from(STORAGE_BUCKET).remove([doc.storage_path]);
        } catch {
          // Storage remove error should not block fail RPC
        }
      }

      await supabase.rpc('fail_document_upload', {
        document_id_param: cleanDocId,
        reason: 'Invalid storage path',
      });

      return {
        ok: false,
        message: 'Invalid file location. Please try uploading the bill again.',
      };
    }

    // 4. Download bytes from storage for server-side verification
    const { data: fileBlob, error: downloadError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .download(doc.storage_path);

    if (downloadError || !fileBlob) {
      await supabase.rpc('fail_document_upload', {
        document_id_param: cleanDocId,
        reason: 'File not found in storage',
      });
      return {
        ok: false,
        message: 'Could not find the uploaded file. Please try uploading again.',
      };
    }

    const arrayBuffer = await fileBlob.arrayBuffer();
    const bytes = Buffer.from(arrayBuffer);

    // 5. Verify byte size (> 0, <= MAX_FILE_SIZE_BYTES, exact match against declared size_bytes)
    const expectedSize =
      typeof doc.size_bytes === 'number' ? doc.size_bytes : Number(doc.size_bytes);
    if (
      bytes.length === 0 ||
      bytes.length > MAX_FILE_SIZE_BYTES ||
      !Number.isFinite(expectedSize) ||
      expectedSize <= 0 ||
      bytes.length !== expectedSize
    ) {
      try {
        await supabase.storage.from(STORAGE_BUCKET).remove([doc.storage_path]);
      } catch {
        // Storage remove error should not block fail RPC
      }

      await supabase.rpc('fail_document_upload', {
        document_id_param: cleanDocId,
        reason:
          bytes.length === 0
            ? 'Uploaded file is empty'
            : bytes.length > MAX_FILE_SIZE_BYTES
              ? 'File exceeds maximum allowed size'
              : 'Uploaded file size does not match declared size',
      });

      return {
        ok: false,
        message:
          bytes.length > MAX_FILE_SIZE_BYTES
            ? 'This file is larger than 10 MB. Please send a smaller photo or document.'
            : 'Uploaded file size could not be verified. Please try uploading the bill again.',
      };
    }

    // 6. Verify magic bytes against stored mime_type and allowed formats
    const rawDeclaredMime =
      typeof doc.mime_type === 'string'
        ? doc.mime_type.split(';')[0].trim().toLowerCase()
        : '';
    const normalizedDeclaredMime =
      rawDeclaredMime === 'image/jpg' ? 'image/jpeg' : rawDeclaredMime;
    const isAllowedDeclaredMime = (ALLOWED_MIME_TYPES as readonly string[]).includes(
      normalizedDeclaredMime
    );
    const byteValidation = isValidDocumentBytes(bytes, doc.mime_type);
    const isValidMime =
      isAllowedDeclaredMime &&
      byteValidation.valid &&
      byteValidation.detectedMime !== null &&
      (ALLOWED_MIME_TYPES as readonly string[]).includes(byteValidation.detectedMime);

    if (!isValidMime) {
      try {
        await supabase.storage.from(STORAGE_BUCKET).remove([doc.storage_path]);
      } catch {
        // Storage remove error should not block fail RPC
      }

      await supabase.rpc('fail_document_upload', {
        document_id_param: cleanDocId,
        reason: 'Invalid file type',
      });

      return {
        ok: false,
        message: 'Unsupported file format. Please send a clear photo or PDF bill.',
      };
    }

    // 7. Compute server-side SHA-256 and compare strictly against stored checksum
    const serverHash = createHash('sha256').update(bytes).digest('hex').toLowerCase();
    const expectedHash =
      typeof doc.sha256 === 'string' ? doc.sha256.trim().toLowerCase() : '';

    if (!expectedHash || expectedHash.length !== 64 || serverHash !== expectedHash) {
      try {
        await supabase.storage.from(STORAGE_BUCKET).remove([doc.storage_path]);
      } catch {
        // Storage remove error should not block fail RPC
      }

      await supabase.rpc('fail_document_upload', {
        document_id_param: cleanDocId,
        reason: 'File checksum mismatch',
      });

      return {
        ok: false,
        message: 'The uploaded file did not match the original file. Please try uploading again.',
      };
    }

    // 8. If valid: call RPC confirm_document_upload(documentId)
    const { error: confirmError } = await supabase.rpc('confirm_document_upload', {
      document_id_param: cleanDocId,
    });

    if (confirmError) {
      return {
        ok: false,
        message: confirmError.message || 'Could not verify the bill. Please try again.',
      };
    }

    // 9. Enqueue background text/data extraction (stub)
    await enqueueExtraction(cleanDocId);

    return {
      ok: true,
      data: {
        documentId: cleanDocId,
        status: 'queued',
      },
    };
  } catch (error: unknown) {
    if (isRedirectError(error)) {
      throw error;
    }
    return {
      ok: false,
      message: 'An unexpected error occurred while confirming the upload.',
    };
  }
}

/**
 * Discards an unconfirmed or cancelled upload. Deletes the storage object if present
 * and marks the document row as failed/deleted for both firm members and client owners.
 *
 * @param documentId - The document UUID to discard
 * @returns ActionResult indicating success
 */
export async function discardUpload(
  documentId: string
): Promise<ActionResult<{ documentId: string; discarded: boolean }>> {
  try {
    if (!documentId || typeof documentId !== 'string' || documentId.trim() === '') {
      return { ok: false, message: 'Invalid document identifier.' };
    }

    const cleanDocId = documentId.trim();
    if (!isValidUuid(cleanDocId)) {
      return { ok: false, message: 'Invalid document identifier.' };
    }

    const session = await requireUser();
    const supabase = await createServerClient<UploadsDatabase>();

    // Fetch document row from DB
    const { data: doc, error: fetchErr } = await supabase
      .from('documents')
      .select('id, firm_id, client_id, storage_path, status, deleted_at')
      .eq('id', cleanDocId)
      .maybeSingle();

    if (fetchErr || !doc) {
      return { ok: false, message: 'Document not found.' };
    }

    // Verify access (firm member or client owner)
    const isFirmMember = !!(session.firm && session.firm.id === doc.firm_id);
    const isClientOwner = session.clients.some(
      (c) => c.id === doc.client_id && c.role === 'owner'
    );
    if (!isFirmMember && !isClientOwner) {
      return { ok: false, message: 'You do not have access to this document.' };
    }

    // Idempotent: if already soft-deleted, return success
    if (doc.deleted_at !== null) {
      return {
        ok: true,
        data: {
          documentId: cleanDocId,
          discarded: true,
        },
      };
    }

    // Only unconfirmed/failed uploads can be discarded
    if (doc.status !== 'uploaded' && doc.status !== 'failed') {
      return {
        ok: false,
        message: 'Cannot cancel an upload that has already been confirmed.',
      };
    }

    // Delete object from storage if path is valid for this firm/client
    if (
      typeof doc.storage_path === 'string' &&
      doc.storage_path.startsWith(`${doc.firm_id}/${doc.client_id}/`)
    ) {
      const { error: removeError } = await supabase.storage
        .from(STORAGE_BUCKET)
        .remove([doc.storage_path]);

      if (removeError) {
        return { ok: false, message: 'Could not cancel upload.' };
      }
    }

    // Call fail_document_upload RPC
    const { error: failError } = await supabase.rpc('fail_document_upload', {
      document_id_param: cleanDocId,
      reason: 'Upload cancelled by user',
    });

    if (failError) {
      return { ok: false, message: 'Could not cancel upload.' };
    }

    // Soft delete the row for both firm members and client owners (fail closed if 0 rows)
    const { data: deletedRows, error: updateError } = await supabase
      .from('documents')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', cleanDocId)
      .is('deleted_at', null)
      .select('id');

    if (updateError || !Array.isArray(deletedRows) || deletedRows.length === 0) {
      return { ok: false, message: 'Could not cancel upload.' };
    }

    return {
      ok: true,
      data: {
        documentId: cleanDocId,
        discarded: true,
      },
    };
  } catch (error: unknown) {
    if (isRedirectError(error)) {
      throw error;
    }
    return { ok: false, message: 'Could not cancel upload.' };
  }
}

/**
 * Soft deletes a document row (sets deleted_at timestamp).
 * Ensures the requesting user has permission (staff member of firm or client owner)
 * and fails closed if zero rows are updated by RLS.
 *
 * @param documentId - The document UUID to soft delete
 * @returns ActionResult indicating deletion status
 */
export async function deleteDocument(
  documentId: string
): Promise<ActionResult<{ id: string; deleted: boolean }>> {
  try {
    if (!documentId || typeof documentId !== 'string' || documentId.trim() === '') {
      return { ok: false, message: 'Invalid document identifier.' };
    }

    const cleanDocId = documentId.trim();
    if (!isValidUuid(cleanDocId)) {
      return { ok: false, message: 'Invalid document identifier.' };
    }

    const session = await requireUser();
    const supabase = await createServerClient<UploadsDatabase>();

    // Fetch document row to verify permissions
    const { data: doc, error: fetchErr } = await supabase
      .from('documents')
      .select('id, firm_id, client_id, status, deleted_at')
      .eq('id', cleanDocId)
      .is('deleted_at', null)
      .maybeSingle();

    if (fetchErr || !doc) {
      return { ok: false, message: 'Document not found or already deleted.' };
    }

    // Verify user has permission (staff or owner)
    const isFirmMember = !!(session.firm && session.firm.id === doc.firm_id);
    const isClientOwner = session.clients.some(
      (c) => c.id === doc.client_id && c.role === 'owner'
    );
    if (!isFirmMember && !isClientOwner) {
      return { ok: false, message: 'You do not have permission to delete this bill.' };
    }

    // Owners cannot delete bills that have already been approved ('done')
    if (!isFirmMember && doc.status === 'done') {
      return {
        ok: false,
        message: 'This bill has already been verified and approved by your CA firm and cannot be deleted.',
      };
    }

    // Soft delete document row (fail closed if RLS or concurrency prevents update)
    const { data: deletedRows, error: updateError } = await supabase
      .from('documents')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', cleanDocId)
      .is('deleted_at', null)
      .select('id');

    if (updateError || !deletedRows || deletedRows.length === 0) {
      return { ok: false, message: 'Document not found or already deleted.' };
    }

    return {
      ok: true,
      data: {
        id: cleanDocId,
        deleted: true,
      },
    };
  } catch (error: unknown) {
    if (isRedirectError(error)) {
      throw error;
    }
    return { ok: false, message: 'Could not delete bill. Please try again.' };
  }
}

/**
 * Generates a short-lived signed preview URL for a client's document after
 * validating UUIDs, client access, firm/client path ownership, and active DB row.
 *
 * @param clientId - The client UUID
 * @param storagePath - The canonical document storage path (`firmId/clientId/documentId`)
 * @returns Signed URL string or null on invalid input, demo mode, or access mismatch
 */
export async function handleCreatePreviewUrl(
  clientId: string,
  storagePath: string
): Promise<string | null> {
  try {
    if (
      !clientId ||
      typeof clientId !== 'string' ||
      !storagePath ||
      typeof storagePath !== 'string'
    ) {
      return null;
    }

    const cleanClientId = clientId.trim();
    const cleanStoragePath = storagePath.trim();

    if (!isValidUuid(cleanClientId)) {
      return null;
    }

    const parsed = parseDocumentStoragePath(cleanStoragePath);
    if (!parsed) {
      return null;
    }

    if (
      parsed.clientId !== cleanClientId ||
      cleanStoragePath !== `${parsed.firmId}/${parsed.clientId}/${parsed.documentId}`
    ) {
      return null;
    }

    const envMod = await import('@/lib/env');
    if (envMod.isDemoMode || envMod.checkIsDemoMode?.()) {
      return null;
    }

    const session = await requireClientAccess(cleanClientId);
    const supabase = await createServerClient<UploadsDatabase>();

    // Look up owning firm_id from clients table
    const { data: clientRow, error: clientErr } = await supabase
      .from('clients')
      .select('id, firm_id')
      .eq('id', cleanClientId)
      .is('deleted_at', null)
      .maybeSingle();

    if (clientErr || !clientRow?.firm_id) {
      return null;
    }

    if (
      Array.isArray(session?.clients) &&
      !session.clients.some((c) => c.id === cleanClientId) &&
      session?.firm?.id &&
      clientRow.firm_id !== session.firm.id
    ) {
      return null;
    }

    const firmId = clientRow.firm_id;
    if (parsed.firmId !== firmId || parsed.clientId !== cleanClientId) {
      return null;
    }

    // Verify active document row matches client_id, firm_id, and storage_path
    const { data: docRow, error: docErr } = await supabase
      .from('documents')
      .select('id, firm_id, client_id, storage_path')
      .eq('client_id', cleanClientId)
      .eq('storage_path', cleanStoragePath)
      .is('deleted_at', null)
      .maybeSingle();

    if (
      docErr ||
      !docRow ||
      docRow.firm_id !== firmId ||
      docRow.client_id !== cleanClientId ||
      docRow.storage_path !== cleanStoragePath ||
      docRow.id !== parsed.documentId
    ) {
      return null;
    }

    return await createPreviewUrl(
      cleanStoragePath,
      supabase as unknown as SupabaseClient<Database>
    );
  } catch (error: unknown) {
    if (isRedirectError(error)) {
      throw error;
    }
    return null;
  }
}

/**
 * Fetches current statuses of active documents for a client (used for UI polling).
 *
 * @param clientId - The client UUID
 * @param documentIds - Optional list of document IDs to filter results to
 * @returns Array of matching DocumentListItem records
 */
export async function fetchDocumentStatuses(
  clientId: string,
  documentIds?: string[]
): Promise<DocumentListItem[]> {
  try {
    if (!clientId || typeof clientId !== 'string') {
      return [];
    }

    const cleanClientId = clientId.trim();
    if (!isValidUuid(cleanClientId)) {
      return [];
    }

    const envMod = await import('@/lib/env');
    if (envMod.isDemoMode || envMod.checkIsDemoMode?.()) {
      return [];
    }

    await requireClientAccess(cleanClientId);

    const supabase = await createServerClient<UploadsDatabase>();
    const result = await listDocuments(
      cleanClientId,
      { pageSize: 100 },
      supabase as unknown as SupabaseClient<Database>
    );

    if (Array.isArray(documentIds) && documentIds.length > 0) {
      const cleanIds = documentIds
        .filter((id): id is string => typeof id === 'string')
        .map((id) => id.trim())
        .filter((id) => id.length > 0);

      if (cleanIds.length > 0) {
        const idSet = new Set(cleanIds);
        return result.items.filter((item) => idSet.has(item.id));
      }
    }

    return result.items;
  } catch (error: unknown) {
    if (isRedirectError(error)) {
      throw error;
    }
    return [];
  }
}
