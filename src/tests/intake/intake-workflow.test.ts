import { describe, it, expect } from 'vitest';
import {
  documentSourceSchema,
  transcriptStatusSchema,
  voiceNoteSchema,
  type DocumentSource,
} from '@/lib/domain/intake';
import { documentSchema } from '@/lib/domain/documents';
import {
  sniffAudioFormat,
  validateAudioBytes,
} from '@/lib/voice/magic-bytes';
import {
  MAX_VOICE_FILE_SIZE_BYTES,
  validateVoiceUpload,
} from '@/lib/voice/storage';
import {
  TRANSCRIPT_UNTRUSTED_NOTICE,
  wrapUntrustedTranscript,
  assertUntrustedTranscript,
} from '@/lib/voice/transcribe';
import { resolveLanguage, translate } from '@/lib/i18n';

describe('Intake Workflow & Guardrails', () => {
  describe('Domain & Schema Validation', () => {
    it('validates document sources: upload, camera, voice_note, cafe', () => {
      const sources: DocumentSource[] = ['upload', 'camera', 'voice_note', 'cafe'];
      for (const s of sources) {
        expect(documentSourceSchema.parse(s)).toBe(s);
      }
      expect(() => documentSourceSchema.parse('invalid_channel')).toThrow();
    });

    it('validates transcript statuses: pending, processing, completed, failed', () => {
      expect(transcriptStatusSchema.parse('pending')).toBe('pending');
      expect(transcriptStatusSchema.parse('completed')).toBe('completed');
      expect(() => transcriptStatusSchema.parse('rejected')).toThrow();
    });

    it('validates documentSchema includes source with default upload and owner_note', () => {
      const validDoc = {
        id: '11111111-1111-4111-8111-111111111111',
        firm_id: '22222222-2222-4222-8222-222222222222',
        client_id: '33333333-3333-4333-8333-333333333333',
        kind: 'purchase_bill',
        storage_path: 'firms/demo/bills/doc1.pdf',
        original_name: 'doc1.pdf',
        mime_type: 'application/pdf',
        size_bytes: 1024,
        sha256: 'a'.repeat(64),
        source: 'cafe',
        owner_note: 'Torn at corner',
      };
      const parsed = documentSchema.parse(validDoc);
      expect(parsed.source).toBe('cafe');
      expect(parsed.owner_note).toBe('Torn at corner');
    });

    it('validates voiceNoteSchema structure', () => {
      const validNote = {
        id: '11111111-1111-4111-8111-111111111111',
        document_id: '22222222-2222-4222-8222-222222222222',
        client_id: '33333333-3333-4333-8333-333333333333',
        firm_id: '44444444-4444-4444-8444-444444444444',
        language: 'hi',
        storage_path: 'firms/demo/voice/note.webm',
        duration_seconds: 15.2,
        transcript: 'Paid cash for raw materials',
        transcript_status: 'completed',
      };
      const parsed = voiceNoteSchema.parse(validNote);
      expect(parsed.language).toBe('hi');
      expect(parsed.duration_seconds).toBe(15.2);
      expect(parsed.transcript_status).toBe('completed');
    });
  });

  describe('Audio Magic-Byte & Size Restrictions', () => {
    it('correctly sniffs valid audio formats by binary magic bytes', () => {
      // EBML / WebM header: 0x1A 0x45 0xDF 0xA3
      const webmHeader = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00]);
      const sniffedWebm = sniffAudioFormat(webmHeader);
      expect(sniffedWebm?.format).toBe('webm');
      expect(sniffedWebm?.mimeType).toBe('audio/webm');
      expect(validateAudioBytes(webmHeader).valid).toBe(true);

      // ID3v2 MP3 header: 'ID3' = 0x49 0x44 0x33
      const mp3Header = Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00]);
      const sniffedMp3 = sniffAudioFormat(mp3Header);
      expect(sniffedMp3?.format).toBe('mp3');
      expect(sniffedMp3?.mimeType).toBe('audio/mpeg');
      expect(validateAudioBytes(mp3Header).valid).toBe(true);

      // WAVE header: RIFF....WAVE
      const wavHeader = Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt ');
      const sniffedWav = sniffAudioFormat(wavHeader);
      expect(sniffedWav?.format).toBe('wav');
      expect(sniffedWav?.mimeType).toBe('audio/wav');
      expect(validateAudioBytes(wavHeader).valid).toBe(true);
    });

    it('rejects non-audio formats even if disguised with audio mime types or extensions', () => {
      const pdfBuffer = Buffer.from('%PDF-1.4 header text');
      expect(sniffAudioFormat(pdfBuffer)).toBeNull();
      expect(validateAudioBytes(pdfBuffer).valid).toBe(false);

      const pngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);
      expect(sniffAudioFormat(pngBuffer)).toBeNull();
      expect(validateAudioBytes(pngBuffer).valid).toBe(false);
    });

    it('strictly enforces 5 MB audio size limit', () => {
      expect(MAX_VOICE_FILE_SIZE_BYTES).toBe(5 * 1024 * 1024);

      const validSmallWebm = Buffer.concat([
        Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
        Buffer.alloc(1024),
      ]);
      const validResult = validateVoiceUpload(validSmallWebm);
      expect(validResult.valid).toBe(true);

      // Oversized buffer: 5 MB + 1 byte
      const oversizedBuffer = Buffer.concat([
        Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
        Buffer.alloc(MAX_VOICE_FILE_SIZE_BYTES + 1),
      ]);
      const invalidResult = validateVoiceUpload(oversizedBuffer);
      expect(invalidResult.valid).toBe(false);
      expect(invalidResult.error).toContain('exceeds the 5 MB limit');
    });
  });

  describe('Untrusted Voice Transcript Guardrails', () => {
    it('statutory notice is explicitly defined and enforced', () => {
      expect(TRANSCRIPT_UNTRUSTED_NOTICE).toBe(
        'Voice notes are notes for humans, never used for tax math.'
      );
    });

    it('wraps and asserts untrusted status of voice transcripts', () => {
      const wrapped = wrapUntrustedTranscript({
        status: 'completed',
        transcript: 'Paid 5000 rs to vendor',
        language: 'hi',
      });
      expect(wrapped.isUntrusted).toBe(true);
      expect(wrapped.rawTranscript).toBe('Paid 5000 rs to vendor');
      expect(wrapped.language).toBe('hi');
      expect(wrapped.notice).toBe(TRANSCRIPT_UNTRUSTED_NOTICE);

      const asserted = assertUntrustedTranscript('Paid 5000 rs to vendor');
      expect(asserted.isUntrusted).toBe(true);
      expect(asserted.text).toBe('Paid 5000 rs to vendor');
      expect(asserted.notice).toBe(TRANSCRIPT_UNTRUSTED_NOTICE);
    });
  });

  describe('Multilingual Resolution Hierarchy', () => {
    it('resolves language with priority: cookie -> client preferred -> en fallback', () => {
      // 1. Explicit user override
      expect(resolveLanguage({ cookieLang: 'mr', clientLang: 'hi' })).toBe('mr');

      // 2. Client preferred language
      expect(resolveLanguage({ clientLang: 'hi' })).toBe('hi');

      // 3. Fallback to English
      expect(resolveLanguage({})).toBe('en');
      expect(resolveLanguage({ cookieLang: 'fr' as unknown as string })).toBe('en');
    });

    it('translates navigation and common phrases accurately across en, hi, mr', () => {
      expect(translate('en', 'nav.bills')).toBe('Bills');
      expect(translate('hi', 'nav.bills')).toBe('बिल');
      expect(translate('mr', 'nav.bills')).toBe('बिल');

      expect(translate('en', 'nav.home')).toBe('Home');
      expect(translate('hi', 'nav.home')).toBe('होम');
      expect(translate('mr', 'nav.home')).toBe('होम');
    });
  });
});
