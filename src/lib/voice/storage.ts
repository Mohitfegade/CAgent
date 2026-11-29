import { randomBytes } from 'node:crypto';
import {
  toUint8Array,
  validateAudioBytes,
  type AllowedAudioFormat,
  type AudioValidationResult,
} from './magic-bytes';

/**
 * Supabase storage bucket name for private voice note audio recordings.
 */
export const VOICE_BUCKET = 'voice';

/**
 * Maximum permitted voice note audio file size: 5 MB (5 * 1024 * 1024 bytes).
 */
export const MAX_VOICE_FILE_SIZE_BYTES = 5 * 1024 * 1024;

/**
 * Plain user-friendly error class for voice storage and verification operations.
 * Guaranteed zero stack trace leakage to clients.
 */
export class VoiceStorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VoiceStorageError';
  }
}

/**
 * Options for building a voice storage path.
 */
export interface BuildVoiceStoragePathOptions {
  firmId: string;
  clientId: string;
  docId: string;
  extension: AllowedAudioFormat | string;
  timestamp?: number | string;
  unique?: string;
}

/**
 * Parsed components of a voice storage path.
 */
export interface ParsedVoiceStoragePath {
  firmId: string;
  clientId: string;
  docId: string;
  timestamp: string;
  unique: string;
  extension: string;
}

/**
 * Generates an opaque alphanumeric unique suffix for filenames.
 */
function generateUniqueSuffix(): string {
  return randomBytes(6).toString('hex');
}

/**
 * Builds the canonical voice recording storage path in the Supabase private bucket.
 * Convention: `firms/<firm_id>/clients/<client_id>/<doc_id>/<timestamp>_<unique>.<ext>`
 *
 * @param options Storage path parameters
 * @returns Canonical path string
 */
export function buildVoiceStoragePath({
  firmId,
  clientId,
  docId,
  extension,
  timestamp,
  unique,
}: BuildVoiceStoragePathOptions): string {
  const f = (firmId ?? '').trim().replace(/^\/+|\/+$/g, '');
  const c = (clientId ?? '').trim().replace(/^\/+|\/+$/g, '');
  const d = (docId ?? '').trim().replace(/^\/+|\/+$/g, '');
  const ext = (extension ?? '').trim().replace(/^\./, '').toLowerCase();

  if (!f || !c || !d) {
    throw new VoiceStorageError(
      'firmId, clientId, and docId are required to construct a voice storage path.'
    );
  }

  if (!ext) {
    throw new VoiceStorageError('Audio file extension is required.');
  }

  const ts = timestamp !== undefined ? String(timestamp) : String(Date.now());
  const uniq = unique ? unique.trim() : generateUniqueSuffix();

  return `firms/${f}/clients/${c}/${d}/${ts}_${uniq}.${ext}`;
}

/**
 * Parses and verifies a canonical voice recording storage path.
 *
 * @param path Storage path string
 * @returns Parsed components or null if invalid format
 */
export function parseVoiceStoragePath(path: string): ParsedVoiceStoragePath | null {
  if (!path || typeof path !== 'string') {
    return null;
  }

  const match = path.match(
    /^firms\/([^/]+)\/clients\/([^/]+)\/([^/]+)\/([0-9]+)_([a-zA-Z0-9_-]+)\.([a-zA-Z0-9]+)$/
  );

  if (!match) {
    return null;
  }

  const [, firmId, clientId, docId, timestamp, unique, extension] = match;
  return {
    firmId,
    clientId,
    docId,
    timestamp,
    unique,
    extension: extension.toLowerCase(),
  };
}

/**
 * Validates audio file bytes for storage:
 * 1. File size must NOT exceed 5 MB (5 * 1024 * 1024 bytes).
 * 2. Magic bytes must verify allowed audio formats (webm, mp3, m4a, wav).
 * Never trusts client MIME types or file extensions.
 */
export function validateVoiceUpload(
  bytes: Uint8Array | ArrayBuffer | Buffer | null | undefined
): AudioValidationResult {
  const u8 = toUint8Array(bytes);
  if (!u8 || u8.length === 0) {
    return {
      valid: false,
      format: null,
      mimeType: null,
      error: 'Audio file is empty.',
    };
  }

  if (u8.length > MAX_VOICE_FILE_SIZE_BYTES) {
    return {
      valid: false,
      format: null,
      mimeType: null,
      error: 'Audio file exceeds the 5 MB limit (maximum 5,242,880 bytes allowed).',
    };
  }

  return validateAudioBytes(u8);
}

/**
 * Minimal structural interface for Supabase Storage operations.
 */
export interface SupabaseStorageClientLike {
  storage: {
    from: (bucket: string) => {
      upload: (
        path: string,
        fileBody: ArrayBuffer | Uint8Array | Buffer | Blob,
        options?: { contentType?: string; upsert?: boolean }
      ) => Promise<{ data: { path: string } | null; error: { message: string } | null }>;
      createSignedUrl: (
        path: string,
        expiresIn: number
      ) => Promise<{ data: { signedUrl: string } | null; error: { message: string } | null }>;
      download?: (
        path: string
      ) => Promise<{ data: Blob | null; error: { message: string } | null }>;
      remove?: (
        paths: string[]
      ) => Promise<{ data: unknown; error: { message: string } | null }>;
    };
  };
}

export interface UploadVoiceNoteOptions {
  firmId: string;
  clientId: string;
  docId: string;
  audioBytes: Uint8Array | Buffer;
  timestamp?: number | string;
  unique?: string;
}

export interface UploadVoiceNoteResult {
  path: string;
  bucket: string;
  format: AllowedAudioFormat;
  mimeType: string;
  sizeBytes: number;
}

/**
 * Verifies audio bytes and uploads to the private "voice" Supabase storage bucket.
 *
 * @param supabase Supabase client with storage capability
 * @param options Upload parameters (firmId, clientId, docId, audioBytes)
 * @returns UploadVoiceNoteResult with path and verified metadata
 */
export async function uploadVoiceNote(
  supabase: SupabaseStorageClientLike,
  options: UploadVoiceNoteOptions
): Promise<UploadVoiceNoteResult> {
  const validation = validateVoiceUpload(options.audioBytes);
  if (!validation.valid || !validation.format || !validation.mimeType) {
    throw new VoiceStorageError(validation.error || 'Audio verification failed.');
  }

  const u8 = toUint8Array(options.audioBytes)!;
  const storagePath = buildVoiceStoragePath({
    firmId: options.firmId,
    clientId: options.clientId,
    docId: options.docId,
    extension: validation.format,
    timestamp: options.timestamp,
    unique: options.unique,
  });

  const { error } = await supabase.storage.from(VOICE_BUCKET).upload(
    storagePath,
    u8,
    {
      contentType: validation.mimeType,
      upsert: false,
    }
  );

  if (error) {
    throw new VoiceStorageError(
      'Failed to upload voice note to storage: ' + (error.message || 'storage error')
    );
  }

  return {
    path: storagePath,
    bucket: VOICE_BUCKET,
    format: validation.format,
    mimeType: validation.mimeType,
    sizeBytes: u8.length,
  };
}

/**
 * Creates a temporary signed URL to download or stream a private voice recording.
 * Defaults to 5 minutes (300 seconds) expiry.
 */
export async function createVoiceSignedUrl(
  supabase: SupabaseStorageClientLike,
  path: string,
  expiresInSeconds: number = 300
): Promise<string> {
  if (!path || typeof path !== 'string') {
    throw new VoiceStorageError('Storage path is required.');
  }

  const { data, error } = await supabase.storage
    .from(VOICE_BUCKET)
    .createSignedUrl(path, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new VoiceStorageError('Unable to generate secure signed URL for voice recording.');
  }

  return data.signedUrl;
}

/**
 * Downloads audio file bytes from the private "voice" storage bucket.
 */
export async function downloadVoiceNote(
  supabase: SupabaseStorageClientLike,
  path: string
): Promise<{ data: Uint8Array; mimeType?: string }> {
  const bucketStorage = supabase.storage.from(VOICE_BUCKET);
  if (typeof bucketStorage.download !== 'function') {
    throw new VoiceStorageError('Storage client does not support download.');
  }

  const { data, error } = await bucketStorage.download(path);
  if (error || !data) {
    throw new VoiceStorageError('Failed to download voice note from storage.');
  }

  if (data instanceof Uint8Array) {
    return { data };
  }

  if (typeof data.arrayBuffer === 'function') {
    const ab = await data.arrayBuffer();
    return { data: new Uint8Array(ab), mimeType: data.type };
  }

  const u8 = toUint8Array(data as unknown as ArrayBuffer | Uint8Array | Buffer);
  if (u8) {
    return { data: u8 };
  }

  throw new VoiceStorageError('Unsupported data format returned from storage download.');
}

/**
 * Deletes a voice recording from the private "voice" storage bucket.
 */
export async function deleteVoiceNote(
  supabase: SupabaseStorageClientLike,
  path: string
): Promise<{ success: boolean }> {
  const bucketStorage = supabase.storage.from(VOICE_BUCKET);
  if (typeof bucketStorage.remove !== 'function') {
    return { success: false };
  }

  const { error } = await bucketStorage.remove([path]);
  if (error) {
    return { success: false };
  }
  return { success: true };
}
