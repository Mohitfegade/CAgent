'use server';

import { revalidatePath } from 'next/cache';
import { createServerClient } from '@/lib/supabase/server';
import { requireFirmRole } from '@/lib/auth/roles';
import { parseGstr2bJson, type IgnoredGstr2bSection, type ParsedGstr2bResult } from './parse-json';
import { parseGstr2bCsv, type ColumnMapping } from './parse-csv';
import type { Database } from '@/lib/database.types';
import { createHash } from 'node:crypto';

const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB (matches 'imports' storage bucket)

type Gstr2bDatabase = Database & {
  public: Database['public'] & {
    Functions: Database['public']['Functions'] & {
      import_gstr2b_batch: {
        Args: {
          p_client_id: string;
          p_return_period_fp: string;
          p_file_hash: string;
          p_generated_on: string;
          p_records: unknown;
          p_document_id?: string | null;
        };
        Returns: {
          import_id: string;
          record_count: number;
          is_recompute: boolean;
          return_period_fp: string;
        };
      };
    };
  };
};

export interface ImportGstr2bOptions {
  confirmRecipientMismatch?: boolean;
  confirmGstinMismatch?: boolean;
  columnMapping?: Partial<ColumnMapping>;
  overrideReturnPeriod?: string;
}

export interface ImportGstr2bResult {
  success: boolean;
  importId?: string;
  recordCount?: number;
  isRecompute?: boolean;
  returnPeriodFp?: string;
  duplicate?: boolean;
  requiresGstinConfirm?: boolean;
  clientGstin?: string;
  fileGstin?: string;
  storageWarning?: string;
  ignoredSections?: IgnoredGstr2bSection[];
  error?: string;
  summary?: {
    totalRecords: number;
    b2bCount: number;
    cdnrCount: number;
    totalTaxable: number;
    totalCgst: number;
    totalSgst: number;
    totalIgst: number;
    totalCess: number;
  };
}

function findMismatchedRecipientGstin(
  parsed: ParsedGstr2bResult,
  clientGstin?: string | null
): string | null {
  const normalizedClient = clientGstin?.toUpperCase().trim();
  if (!normalizedClient) return null;

  const mismatchedRecord = parsed.records.find((record) => {
    const recGstin = record.recipient_gstin?.toUpperCase().trim();
    return Boolean(recGstin && recGstin !== normalizedClient);
  });
  if (mismatchedRecord?.recipient_gstin) {
    return mismatchedRecord.recipient_gstin.toUpperCase().trim();
  }

  const fileRecipient = parsed.recipientGstin?.toUpperCase().trim();
  if (fileRecipient && fileRecipient !== normalizedClient) {
    return fileRecipient;
  }

  return null;
}

/**
 * Server action to process an uploaded GSTR-2B or IMS document and import its records atomically.
 */
export async function uploadAndImport(
  clientId: string,
  documentId: string,
  options?: ImportGstr2bOptions
): Promise<ImportGstr2bResult> {
  const session = await requireFirmRole('staff');
  const supabase = await createServerClient<Gstr2bDatabase>();

  // 1. Verify Client Tenancy & Retrieve Client GSTIN
  const { data: client, error: clientErr } = await supabase
    .from('clients')
    .select('id, firm_id, gstin, trade_name, legal_name')
    .eq('id', clientId)
    .is('deleted_at', null)
    .single();

  if (clientErr || !client) {
    return { success: false, error: 'Client not found or access denied.' };
  }

  if (session.firm && client.firm_id !== session.firm.id) {
    return { success: false, error: 'Access denied: Client belongs to a different firm.' };
  }

  // 2. Fetch Document record
  const { data: doc, error: docErr } = await supabase
    .from('documents')
    .select('id, client_id, storage_path, original_name, sha256, mime_type')
    .eq('id', documentId)
    .eq('client_id', clientId)
    .is('deleted_at', null)
    .single();

  if (docErr || !doc) {
    return { success: false, error: 'Document not found for this client.' };
  }

  // 3. Download file content from Supabase Storage private documents bucket
  let fileBuffer: Buffer;
  let fileText: string;

  try {
    const { data: downloadData, error: downloadErr } = await supabase.storage
      .from('documents')
      .download(doc.storage_path);

    if (downloadErr || !downloadData) {
      return { success: false, error: `Failed to download document from storage: ${downloadErr?.message}` };
    }

    const arrayBuffer = await downloadData.arrayBuffer();
    fileBuffer = Buffer.from(arrayBuffer);
    fileText = fileBuffer.toString('utf8');
  } catch (err) {
    return { success: false, error: `Storage download error: ${err instanceof Error ? err.message : String(err)}` };
  }

  // 4. Compute/Verify file hash (SHA-256)
  const fileHash = doc.sha256 || createHash('sha256').update(fileBuffer).digest('hex');

  // Check for duplicate import of identical file for this client
  const { data: existingDup } = await supabase
    .from('gstr2b_imports')
    .select('id, return_period_fp, created_at')
    .eq('client_id', clientId)
    .eq('file_hash', fileHash)
    .eq('status', 'completed')
    .is('deleted_at', null)
    .maybeSingle();

  if (existingDup) {
    return {
      success: false,
      duplicate: true,
      error: `This file was already imported on ${new Date(existingDup.created_at).toLocaleDateString()} for period ${existingDup.return_period_fp}.`,
    };
  }

  // 5. Parse file (JSON or CSV)
  let parsed: ParsedGstr2bResult;
  const isJson =
    doc.mime_type === 'application/json' ||
    doc.original_name.toLowerCase().endsWith('.json') ||
    fileText.trim().startsWith('{');

  try {
    if (isJson) {
      parsed = parseGstr2bJson(fileText);
    } else {
      parsed = parseGstr2bCsv(fileText, options?.columnMapping, {
        returnPeriodFp: options?.overrideReturnPeriod,
      });
    }
  } catch (parseErr) {
    return {
      success: false,
      error: parseErr instanceof Error ? parseErr.message : 'Failed to parse GSTR-2B document.',
    };
  }

  // 6. Verify Recipient GSTIN matches Client GSTIN (for both JSON and CSV)
  const clientGstin = client.gstin?.toUpperCase().trim();
  const mismatchedRecipient = findMismatchedRecipientGstin(parsed, clientGstin);
  const mismatchConfirmed = Boolean(
    options?.confirmRecipientMismatch || options?.confirmGstinMismatch
  );

  if (mismatchedRecipient && clientGstin && !mismatchConfirmed) {
    return {
      success: false,
      requiresGstinConfirm: true,
      clientGstin,
      fileGstin: mismatchedRecipient,
      ignoredSections: parsed.ignoredSections,
      error: `GSTIN mismatch: The uploaded file lists recipient GSTIN "${mismatchedRecipient}", which does not match client GSTIN "${clientGstin}". Please confirm if you wish to import this file anyway.`,
    };
  }

  const returnPeriod = options?.overrideReturnPeriod || parsed.returnPeriodFp;

  // 7. Atomically insert import batch + records via RPC
  try {
    const { data: rpcData, error: rpcErr } = await supabase.rpc('import_gstr2b_batch', {
      p_client_id: clientId,
      p_return_period_fp: returnPeriod,
      p_file_hash: fileHash,
      p_generated_on: parsed.generatedOn,
      p_records: parsed.records as unknown as import('@/lib/database.types').Json,
      p_document_id: documentId,
    });

    if (rpcErr) {
      if (rpcErr.message?.includes('DUPLICATE_FILE_HASH')) {
        return { success: false, duplicate: true, error: 'This file has already been imported for this client.' };
      }
      return { success: false, error: rpcErr.message };
    }

    const outcome = rpcData as unknown as {
      import_id: string;
      record_count: number;
      is_recompute: boolean;
      return_period_fp: string;
    };

    // 8. Revalidate routes
    revalidatePath(`/app/clients/${clientId}/gstr2b`);
    revalidatePath(`/app/clients/${clientId}/bills`);

    return {
      success: true,
      importId: outcome.import_id,
      recordCount: outcome.record_count,
      isRecompute: outcome.is_recompute,
      returnPeriodFp: outcome.return_period_fp,
      ignoredSections: parsed.ignoredSections,
      summary: parsed.summary,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Database import failed.',
    };
  }
}

/**
 * Direct file upload & import action for UI forms.
 * Accepts FormData with 'file' field and options, uploads raw file to the private 'imports' bucket, and imports atomically.
 */
export async function importGstr2bFileDirect(
  clientId: string,
  formData: FormData,
  options?: ImportGstr2bOptions
): Promise<ImportGstr2bResult> {
  const session = await requireFirmRole('staff');
  const file = formData.get('file') as File | null;
  if (!file) {
    return { success: false, error: 'No file was provided.' };
  }

  if (file.size <= 0) {
    return { success: false, error: 'The selected file is empty.' };
  }

  if (file.size > MAX_IMPORT_FILE_BYTES) {
    return {
      success: false,
      error: 'File exceeds the 5 MB size limit for GSTR-2B imports.',
    };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const fileText = buffer.toString('utf8');
  const fileHash = createHash('sha256').update(buffer).digest('hex');

  const supabase = await createServerClient<Gstr2bDatabase>();

  // 1. Check client
  const { data: client, error: clientErr } = await supabase
    .from('clients')
    .select('id, firm_id, gstin, trade_name')
    .eq('id', clientId)
    .is('deleted_at', null)
    .single();

  if (clientErr || !client) {
    return { success: false, error: 'Client not found.' };
  }

  if (session.firm && client.firm_id !== session.firm.id) {
    return { success: false, error: 'Access denied: Client belongs to a different firm.' };
  }

  // 2. Check duplicate file hash
  const { data: existingDup } = await supabase
    .from('gstr2b_imports')
    .select('id, return_period_fp, created_at')
    .eq('client_id', clientId)
    .eq('file_hash', fileHash)
    .eq('status', 'completed')
    .is('deleted_at', null)
    .maybeSingle();

  if (existingDup) {
    return {
      success: false,
      duplicate: true,
      error: `This file was already imported on ${new Date(existingDup.created_at).toLocaleDateString()} for period ${existingDup.return_period_fp}.`,
    };
  }

  // 3. Parse JSON or CSV
  let parsed: ParsedGstr2bResult;
  const isJson =
    file.name.toLowerCase().endsWith('.json') ||
    file.type === 'application/json' ||
    fileText.trim().startsWith('{');

  try {
    if (isJson) {
      parsed = parseGstr2bJson(fileText);
    } else {
      parsed = parseGstr2bCsv(fileText, options?.columnMapping, {
        returnPeriodFp: options?.overrideReturnPeriod,
      });
    }
  } catch (parseErr) {
    return {
      success: false,
      error: parseErr instanceof Error ? parseErr.message : 'Failed to parse file.',
    };
  }

  // 4. Verify Recipient GSTIN (strictly enforced for both JSON and CSV)
  const clientGstin = client.gstin?.toUpperCase().trim();
  const mismatchedRecipient = findMismatchedRecipientGstin(parsed, clientGstin);
  const mismatchConfirmed = Boolean(
    options?.confirmRecipientMismatch || options?.confirmGstinMismatch
  );

  if (mismatchedRecipient && clientGstin && !mismatchConfirmed) {
    return {
      success: false,
      requiresGstinConfirm: true,
      clientGstin,
      fileGstin: mismatchedRecipient,
      ignoredSections: parsed.ignoredSections,
      error: `GSTIN mismatch: The uploaded file lists recipient GSTIN "${mismatchedRecipient}", which does not match client GSTIN "${clientGstin}". Please confirm if you wish to import this file anyway.`,
    };
  }

  const returnPeriod = options?.overrideReturnPeriod || parsed.returnPeriodFp;

  // 5. Archive raw file in private 'imports' bucket
  let docId: string | null = null;
  let storageWarning: string | undefined;

  try {
    const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${client.firm_id}/${clientId}/gstr2b/${returnPeriod}/${fileHash}_${safeFileName}`;
    const contentType = isJson
      ? 'application/json'
      : file.type && ['text/csv', 'application/vnd.ms-excel', 'text/plain'].includes(file.type)
      ? file.type
      : 'text/csv';

    const { error: uploadErr } = await supabase.storage
      .from('imports')
      .upload(storagePath, buffer, {
        contentType,
        upsert: true,
      });

    if (uploadErr) {
      storageWarning = `Raw file could not be saved to storage (${uploadErr.message}). Your GSTR-2B records were still imported.`;
    } else {
      const { data: docRecord, error: docInsertErr } = await supabase
        .from('documents')
        .insert({
          firm_id: client.firm_id,
          client_id: clientId,
          kind: 'gstr2b_file',
          storage_path: storagePath,
          original_name: file.name,
          size_bytes: file.size,
          mime_type: contentType,
          sha256: fileHash,
          status: 'done',
          period_fp: returnPeriod,
          uploaded_by: session.user.id,
        })
        .select('id')
        .single();

      if (!docInsertErr) {
        docId = docRecord?.id || null;
      }
    }
  } catch (storageErr) {
    storageWarning = `Raw file could not be saved to storage (${
      storageErr instanceof Error ? storageErr.message : 'storage unavailable'
    }). Your GSTR-2B records were still imported.`;
  }

  // 6. Invoke atomic RPC
  try {
    const { data: rpcData, error: rpcErr } = await supabase.rpc('import_gstr2b_batch', {
      p_client_id: clientId,
      p_return_period_fp: returnPeriod,
      p_file_hash: fileHash,
      p_generated_on: parsed.generatedOn,
      p_records: parsed.records as unknown as import('@/lib/database.types').Json,
      p_document_id: docId,
    });

    if (rpcErr) {
      if (rpcErr.message?.includes('DUPLICATE_FILE_HASH')) {
        return { success: false, duplicate: true, error: 'This file has already been imported for this client.' };
      }
      return { success: false, error: rpcErr.message };
    }

    const outcome = rpcData as unknown as {
      import_id: string;
      record_count: number;
      is_recompute: boolean;
      return_period_fp: string;
    };

    revalidatePath(`/app/clients/${clientId}/gstr2b`);
    revalidatePath(`/app/clients/${clientId}/bills`);

    return {
      success: true,
      importId: outcome.import_id,
      recordCount: outcome.record_count,
      isRecompute: outcome.is_recompute,
      returnPeriodFp: outcome.return_period_fp,
      ignoredSections: parsed.ignoredSections,
      ...(storageWarning ? { storageWarning } : {}),
      summary: parsed.summary,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Database import failed.',
    };
  }
}
