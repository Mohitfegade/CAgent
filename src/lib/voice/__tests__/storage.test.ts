import { describe, it, expect, vi } from 'vitest';
import {
  sniffAudioFormat,
  validateAudioBytes,
  ALLOWED_AUDIO_FORMATS,
  AUDIO_MIME_MAP,
} from '../magic-bytes';
import {
  VOICE_BUCKET,
  MAX_VOICE_FILE_SIZE_BYTES,
  VoiceStorageError,
  buildVoiceStoragePath,
  parseVoiceStoragePath,
  validateVoiceUpload,
  uploadVoiceNote,
  createVoiceSignedUrl,
  downloadVoiceNote,
  deleteVoiceNote,
} from '../storage';

describe('Voice Audio Storage & Magic Bytes Verification', () => {
  describe('Constants & Configuration', () => {
    it('uses the private "voice" Supabase bucket', () => {
      expect(VOICE_BUCKET).toBe('voice');
    });

    it('enforces exactly 5 MB max file size limit (5,242,880 bytes)', () => {
      expect(MAX_VOICE_FILE_SIZE_BYTES).toBe(5 * 1024 * 1024);
    });

    it('allows webm, mp3, m4a, and wav formats', () => {
      expect(ALLOWED_AUDIO_FORMATS).toEqual(['webm', 'mp3', 'm4a', 'wav']);
      expect(AUDIO_MIME_MAP.webm).toBe('audio/webm');
      expect(AUDIO_MIME_MAP.mp3).toBe('audio/mpeg');
      expect(AUDIO_MIME_MAP.m4a).toBe('audio/mp4');
      expect(AUDIO_MIME_MAP.wav).toBe('audio/wav');
    });
  });

  describe('Magic Bytes Sniffing (sniffAudioFormat & validateAudioBytes)', () => {
    it('detects WebM from EBML header (0x1A 0x45 0xDF 0xA3)', () => {
      const bytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00, 0x00]);
      const result = sniffAudioFormat(bytes);
      expect(result).not.toBeNull();
      expect(result?.format).toBe('webm');
      expect(result?.mimeType).toBe('audio/webm');

      const validation = validateAudioBytes(bytes);
      expect(validation.valid).toBe(true);
      expect(validation.format).toBe('webm');
    });

    it('detects MP3 with ID3 header (0x49 0x44 0x33)', () => {
      const bytes = Buffer.from([0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0x00]);
      const result = sniffAudioFormat(bytes);
      expect(result?.format).toBe('mp3');
      expect(result?.mimeType).toBe('audio/mpeg');
    });

    it('detects MP3 from MPEG frame sync (0xFF 0xFB)', () => {
      const bytes = new Uint8Array([0xff, 0xfb, 0x90, 0x64, 0x00]);
      const result = sniffAudioFormat(bytes);
      expect(result?.format).toBe('mp3');
      expect(result?.mimeType).toBe('audio/mpeg');
    });

    it('detects MP3 from other valid MPEG Layer-3 frame syncs (0xFF 0xFA, 0xFF 0xF3)', () => {
      expect(sniffAudioFormat(new Uint8Array([0xff, 0xfa, 0x90]))?.format).toBe('mp3');
      expect(sniffAudioFormat(new Uint8Array([0xff, 0xf3, 0x90]))?.format).toBe('mp3');
    });

    it('detects WAV from RIFF header and WAVE identifier', () => {
      // 0-3: 'RIFF', 4-7: file size (36 bytes), 8-11: 'WAVE'
      const bytes = new Uint8Array([
        0x52, 0x49, 0x46, 0x46, // RIFF
        0x24, 0x00, 0x00, 0x00, // Size
        0x57, 0x41, 0x56, 0x45, // WAVE
        0x66, 0x6d, 0x74, 0x20, // fmt
      ]);
      const result = sniffAudioFormat(bytes);
      expect(result?.format).toBe('wav');
      expect(result?.mimeType).toBe('audio/wav');
    });

    it('distinguishes WAV from WebP even though both start with RIFF', () => {
      // WebP starts with RIFF (0-3) and WEBP (8-11)
      const webpBytes = new Uint8Array([
        0x52, 0x49, 0x46, 0x46, // RIFF
        0x20, 0x00, 0x00, 0x00,
        0x57, 0x45, 0x42, 0x50, // WEBP
      ]);
      expect(sniffAudioFormat(webpBytes)).toBeNull();
      const validation = validateAudioBytes(webpBytes);
      expect(validation.valid).toBe(false);
      expect(validation.error).toContain('Invalid or unsupported audio format');
    });

    it('detects M4A from ISO BMFF box with ftypM4A at offset 4', () => {
      // 0-3: box size, 4-7: 'ftyp', 8-11: 'M4A '
      const bytes = new Uint8Array([
        0x00, 0x00, 0x00, 0x20, // box length
        0x66, 0x74, 0x79, 0x70, // 'ftyp'
        0x4d, 0x34, 0x41, 0x20, // 'M4A '
        0x00, 0x00, 0x00, 0x00,
      ]);
      const result = sniffAudioFormat(bytes);
      expect(result?.format).toBe('m4a');
      expect(result?.mimeType).toBe('audio/mp4');
    });

    it('detects M4A starting directly with ftypM4A at offset 0', () => {
      const bytes = Buffer.from('ftypM4A....');
      const result = sniffAudioFormat(bytes);
      expect(result?.format).toBe('m4a');
      expect(result?.mimeType).toBe('audio/mp4');
    });

    it('rejects disallowed document formats (PDF, PNG, JPEG)', () => {
      // PDF: %PDF-
      const pdf = Buffer.from('%PDF-1.4 header text');
      expect(sniffAudioFormat(pdf)).toBeNull();

      // PNG
      const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      expect(sniffAudioFormat(png)).toBeNull();

      // JPEG
      const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
      expect(sniffAudioFormat(jpeg)).toBeNull();
    });

    it('rejects empty, truncated, or invalid buffers', () => {
      expect(sniffAudioFormat(null)).toBeNull();
      expect(sniffAudioFormat(new Uint8Array([]))).toBeNull();
      expect(sniffAudioFormat(new Uint8Array([0x1a]))).toBeNull();
      expect(sniffAudioFormat(Buffer.from('hello plain text'))).toBeNull();
    });
  });

  describe('5 MB File Size Limit Enforcement (validateVoiceUpload)', () => {
    it('accepts audio under the 5 MB threshold', () => {
      // Valid MP3 header + padded zeroes to 1 MB
      const oneMb = 1024 * 1024;
      const buffer = Buffer.alloc(oneMb);
      buffer[0] = 0x49; // I
      buffer[1] = 0x44; // D
      buffer[2] = 0x33; // 3

      const result = validateVoiceUpload(buffer);
      expect(result.valid).toBe(true);
      expect(result.format).toBe('mp3');
      expect(result.error).toBeUndefined();
    });

    it('accepts audio exactly at 5 MB (5,242,880 bytes)', () => {
      const buffer = Buffer.alloc(MAX_VOICE_FILE_SIZE_BYTES);
      buffer[0] = 0xff;
      buffer[1] = 0xfb; // mp3 sync

      const result = validateVoiceUpload(buffer);
      expect(result.valid).toBe(true);
      expect(result.format).toBe('mp3');
    });

    it('rejects audio exceeding 5 MB with a plain error message', () => {
      const oversizeBytes = Buffer.alloc(MAX_VOICE_FILE_SIZE_BYTES + 1);
      oversizeBytes[0] = 0xff;
      oversizeBytes[1] = 0xfb;

      const result = validateVoiceUpload(oversizeBytes);
      expect(result.valid).toBe(false);
      expect(result.error).toBe(
        'Audio file exceeds the 5 MB limit (maximum 5,242,880 bytes allowed).'
      );
    });

    it('rejects empty audio with a plain error message', () => {
      const result = validateVoiceUpload(new Uint8Array(0));
      expect(result.valid).toBe(false);
      expect(result.error).toBe('Audio file is empty.');
    });
  });

  describe('Storage Path Convention (firms/<firm_id>/clients/<client_id>/<doc_id>/<timestamp>_<unique>.<ext>)', () => {
    it('builds canonical storage path with explicit timestamp and unique suffix', () => {
      const path = buildVoiceStoragePath({
        firmId: 'firm-abc',
        clientId: 'client-123',
        docId: 'doc-999',
        extension: 'mp3',
        timestamp: 1700000000000,
        unique: 'fixedunique123',
      });

      expect(path).toBe(
        'firms/firm-abc/clients/client-123/doc-999/1700000000000_fixedunique123.mp3'
      );
    });

    it('normalizes slashes and file extensions with leading dot', () => {
      const path = buildVoiceStoragePath({
        firmId: '/firm-xyz/',
        clientId: '/client-456/',
        docId: '/doc-001/',
        extension: '.webm',
        timestamp: 1711111111111,
        unique: 'testuniq',
      });

      expect(path).toBe(
        'firms/firm-xyz/clients/client-456/doc-001/1711111111111_testuniq.webm'
      );
    });

    it('automatically generates timestamp and unique suffix when omitted', () => {
      const path = buildVoiceStoragePath({
        firmId: 'firm-1',
        clientId: 'client-2',
        docId: 'doc-3',
        extension: 'wav',
      });

      expect(path).toMatch(/^firms\/firm-1\/clients\/client-2\/doc-3\/[0-9]+_[a-f0-9]+\.wav$/);
    });

    it('parses valid canonical voice storage paths correctly', () => {
      const path = 'firms/firm-123/clients/client-456/doc-789/1700000000000_a1b2c3.wav';
      const parsed = parseVoiceStoragePath(path);

      expect(parsed).toEqual({
        firmId: 'firm-123',
        clientId: 'client-456',
        docId: 'doc-789',
        timestamp: '1700000000000',
        unique: 'a1b2c3',
        extension: 'wav',
      });
    });

    it('returns null for non-conforming storage paths', () => {
      expect(parseVoiceStoragePath('documents/firm-1/client-2/file.pdf')).toBeNull();
      expect(parseVoiceStoragePath('firms/firm-1/client-2/doc-3/invalid_path')).toBeNull();
      expect(parseVoiceStoragePath('')).toBeNull();
    });

    it('throws VoiceStorageError when required path components are missing', () => {
      expect(() =>
        buildVoiceStoragePath({
          firmId: '',
          clientId: 'client-1',
          docId: 'doc-1',
          extension: 'mp3',
        })
      ).toThrow(VoiceStorageError);
    });
  });

  describe('Supabase Bucket Operations (uploadVoiceNote, createVoiceSignedUrl, etc.)', () => {
    it('uploads valid audio to private "voice" bucket using sniffed extension and content-type', async () => {
      const validAudio = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x00, 0x00]); // webm
      let capturedBucket = '';
      let capturedPath = '';
      let capturedOptions: { contentType?: string; upsert?: boolean } | null = null;

      const mockSupabase = {
        storage: {
          from: (bucket: string) => {
            capturedBucket = bucket;
            return {
              upload: vi.fn().mockImplementation(async (path, _body, opts) => {
                capturedPath = path;
                capturedOptions = opts;
                return { data: { path }, error: null };
              }),
              createSignedUrl: vi.fn(),
            };
          },
        },
      };

      const result = await uploadVoiceNote(mockSupabase, {
        firmId: 'firm-01',
        clientId: 'client-02',
        docId: 'doc-03',
        audioBytes: validAudio,
        timestamp: 1700000000000,
        unique: 'uniqtest',
      });

      expect(capturedBucket).toBe('voice');
      expect(capturedPath).toBe(
        'firms/firm-01/clients/client-02/doc-03/1700000000000_uniqtest.webm'
      );
      const opts = capturedOptions as { contentType?: string; upsert?: boolean } | null;
      expect(opts?.contentType).toBe('audio/webm');
      expect(opts?.upsert).toBe(false);
      expect(result.format).toBe('webm');
      expect(result.mimeType).toBe('audio/webm');
      expect(result.bucket).toBe('voice');
      expect(result.sizeBytes).toBe(validAudio.length);
    });

    it('rejects upload immediately if file exceeds 5 MB without calling storage', async () => {
      const uploadFn = vi.fn();
      const mockSupabase = {
        storage: {
          from: () => ({
            upload: uploadFn,
            createSignedUrl: vi.fn(),
          }),
        },
      };

      const oversized = Buffer.alloc(MAX_VOICE_FILE_SIZE_BYTES + 1);
      oversized[0] = 0x49;
      oversized[1] = 0x44;
      oversized[2] = 0x33;

      await expect(
        uploadVoiceNote(mockSupabase, {
          firmId: 'f1',
          clientId: 'c1',
          docId: 'd1',
          audioBytes: oversized,
        })
      ).rejects.toThrow('Audio file exceeds the 5 MB limit');

      expect(uploadFn).not.toHaveBeenCalled();
    });

    it('rejects upload immediately if audio magic bytes are invalid without calling storage', async () => {
      const uploadFn = vi.fn();
      const mockSupabase = {
        storage: {
          from: () => ({
            upload: uploadFn,
            createSignedUrl: vi.fn(),
          }),
        },
      };

      const fakeAudio = Buffer.from('NOT_REAL_AUDIO_BYTES_AT_ALL');

      await expect(
        uploadVoiceNote(mockSupabase, {
          firmId: 'f1',
          clientId: 'c1',
          docId: 'd1',
          audioBytes: fakeAudio,
        })
      ).rejects.toThrow('Invalid or unsupported audio format');

      expect(uploadFn).not.toHaveBeenCalled();
    });

    it('creates 5-minute signed URL for private voice recording', async () => {
      const mockSupabase = {
        storage: {
          from: (bucket: string) => {
            expect(bucket).toBe('voice');
            return {
              upload: vi.fn(),
              createSignedUrl: vi.fn().mockResolvedValue({
                data: { signedUrl: 'https://supabase.co/storage/voice/signed-test-url' },
                error: null,
              }),
            };
          },
        },
      };

      const url = await createVoiceSignedUrl(
        mockSupabase,
        'firms/f1/clients/c1/doc-1/1700_abc.mp3',
        300
      );
      expect(url).toBe('https://supabase.co/storage/voice/signed-test-url');
    });

    it('handles download and deletion cleanly', async () => {
      const testBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]);
      const mockSupabase = {
        storage: {
          from: () => ({
            upload: vi.fn(),
            createSignedUrl: vi.fn(),
            download: vi.fn().mockResolvedValue({ data: testBytes, error: null }),
            remove: vi.fn().mockResolvedValue({ data: ['deleted'], error: null }),
          }),
        },
      };

      const downloaded = await downloadVoiceNote(mockSupabase, 'firms/f1/c1/d1/1.webm');
      expect(downloaded.data).toEqual(testBytes);

      const deleted = await deleteVoiceNote(mockSupabase, 'firms/f1/c1/d1/1.webm');
      expect(deleted.success).toBe(true);
    });
  });
});
