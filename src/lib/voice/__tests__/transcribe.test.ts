import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  transcribeAudio,
  resolveVoiceProvider,
  getVoiceAdapter,
  TRANSCRIPT_UNTRUSTED_NOTICE,
  wrapUntrustedTranscript,
  assertUntrustedTranscript,
  mockAdapter,
  MockTranscriptionAdapter,
  SarvamTranscriptionAdapter,
  BhashiniTranscriptionAdapter,
} from '../transcribe';
import { DEFAULT_MOCK_TRANSCRIPT } from '../adapters/mock';

describe('Voice Transcription Adapters & Untrusted Text Guard', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
    delete process.env.VOICE_TRANSCRIBE_PROVIDER;
    delete process.env.SARVAM_API_KEY;
    delete process.env.BHASHINI_API_KEY;
    delete process.env.BHASHINI_USER_ID;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('Untrusted Text Guard & Compliance', () => {
    it('exports the exact mandated statutory untrusted text notice', () => {
      expect(TRANSCRIPT_UNTRUSTED_NOTICE).toBe(
        'Voice notes are notes for humans, never used for tax math.'
      );
    });

    it('wraps transcript results in an explicit untrusted envelope', () => {
      const envelope = wrapUntrustedTranscript({
        status: 'completed',
        transcript: 'Paid 4500 rupees cash to Sharmaji for packaging boxes',
        language: 'en',
      });

      expect(envelope.isUntrusted).toBe(true);
      expect(envelope.notice).toBe(TRANSCRIPT_UNTRUSTED_NOTICE);
      expect(envelope.rawTranscript).toBe(
        'Paid 4500 rupees cash to Sharmaji for packaging boxes'
      );
    });

    it('assertUntrustedTranscript tags text with the untrusted notice', () => {
      const asserted = assertUntrustedTranscript('Paid 5000 in cash');
      expect(asserted.isUntrusted).toBe(true);
      expect(asserted.notice).toBe(TRANSCRIPT_UNTRUSTED_NOTICE);
      expect(asserted.text).toBe('Paid 5000 in cash');
    });
  });

  describe('Mock Adapter (src/lib/voice/adapters/mock.ts)', () => {
    it('returns deterministic mock transcript in development / tests', async () => {
      const result = await mockAdapter.transcribe({
        audio: Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
      });

      expect(result.status).toBe('completed');
      expect(result.transcript).toBe(DEFAULT_MOCK_TRANSCRIPT);
      expect(result.transcript).toBe('Paid 4500 rupees cash to Sharmaji for packaging boxes');
      expect(result.language).toBe('en');
      expect(result.durationSeconds).toBe(4.5);
    });

    it('supports multilingual transcripts for Hindi and Marathi', async () => {
      const hiResult = await mockAdapter.transcribe({
        language: 'hi',
      });
      expect(hiResult.status).toBe('completed');
      expect(hiResult.language).toBe('hi');
      expect(hiResult.transcript).toContain('शर्माजी');

      const mrResult = await mockAdapter.transcribe({
        language: 'mr',
      });
      expect(mrResult.status).toBe('completed');
      expect(mrResult.language).toBe('mr');
      expect(mrResult.transcript).toContain('शर्माजींना');
    });

    it('allows simulated failure testing via MockTranscriptionAdapter options', async () => {
      const failingMock = new MockTranscriptionAdapter({
        shouldFail: true,
        errorMessage: 'Simulated voice provider timeout',
      });

      const result = await failingMock.transcribe({});
      expect(result.status).toBe('failed');
      expect(result.errorMessage).toBe('Simulated voice provider timeout');
    });
  });

  describe('Sarvam Adapter (src/lib/voice/adapters/sarvam.ts)', () => {
    it('fails gracefully when SARVAM_API_KEY is not configured', async () => {
      const adapter = new SarvamTranscriptionAdapter({ apiKey: undefined });
      const result = await adapter.transcribe({
        audio: Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
      });

      expect(result.status).toBe('failed');
      expect(result.errorMessage).toBe('Sarvam API key is not configured.');
    });

    it('successfully calls Sarvam STT API with multipart form data', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          transcript: 'Paid 4500 to Sharmaji',
          language_code: 'hi-IN',
          duration_seconds: 5.2,
        }),
      });
      global.fetch = mockFetch;

      const adapter = new SarvamTranscriptionAdapter({
        apiKey: 'test-sarvam-key',
        apiUrl: 'https://api.sarvam.ai/speech-to-text',
      });

      const result = await adapter.transcribe({
        audio: Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
        format: 'webm',
        language: 'hi',
      });

      expect(result.status).toBe('completed');
      expect(result.transcript).toBe('Paid 4500 to Sharmaji');
      expect(result.language).toBe('hi');
      expect(result.durationSeconds).toBe(5.2);

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [url, init] = mockFetch.mock.calls[0];
      expect(url).toBe('https://api.sarvam.ai/speech-to-text');
      expect(init.headers['api-subscription-key']).toBe('test-sarvam-key');
    });

    it('handles Sarvam API error responses (HTTP 401/500) without leaking stack traces', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
      });

      const adapter = new SarvamTranscriptionAdapter({ apiKey: 'bad-key' });
      const result = await adapter.transcribe({
        audio: Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
      });

      expect(result.status).toBe('failed');
      expect(result.errorMessage).toBe('Sarvam transcription service returned status 401.');
      expect(result.errorMessage).not.toContain('stack');
    });

    it('handles network / fetch connection exceptions gracefully without stack traces', async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error('ECONNRESET connection failed'));

      const adapter = new SarvamTranscriptionAdapter({ apiKey: 'some-key' });
      const result = await adapter.transcribe({
        audio: Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
      });

      expect(result.status).toBe('failed');
      expect(result.errorMessage).toBe(
        'Failed to communicate with Sarvam transcription service.'
      );
      expect(result.errorMessage).not.toContain('ECONNRESET');
    });
  });

  describe('Bhashini Adapter (src/lib/voice/adapters/bhashini.ts)', () => {
    it('fails gracefully when Bhashini credentials are not configured', async () => {
      const adapter = new BhashiniTranscriptionAdapter({});
      const result = await adapter.transcribe({
        audio: Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
      });

      expect(result.status).toBe('failed');
      expect(result.errorMessage).toBe('Bhashini API credentials are not configured.');
    });

    it('successfully calls Bhashini ASR pipeline endpoint with base64 audio payload', async () => {
      let requestBody: Record<string, unknown> | null = null;
      let requestHeaders: HeadersInit | undefined = undefined;

      global.fetch = vi.fn().mockImplementation(async (_url, init) => {
        requestHeaders = init.headers;
        requestBody = JSON.parse(init.body as string) as Record<string, unknown>;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            pipelineResponse: [
              {
                taskType: 'asr',
                output: [
                  {
                    source: 'शर्माजींना ४५०० रुपये दिले',
                  },
                ],
              },
            ],
          }),
        };
      });

      const adapter = new BhashiniTranscriptionAdapter({
        apiKey: 'test-bhashini-key',
        userId: 'test-bhashini-user',
        apiUrl: 'https://dhruva-api.bhashini.gov.in/services/inference/pipeline',
      });

      const result = await adapter.transcribe({
        audio: Buffer.from([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45]),
        format: 'wav',
        language: 'mr',
      });

      expect(result.status).toBe('completed');
      expect(result.transcript).toBe('शर्माजींना ४५०० रुपये दिले');
      expect(result.language).toBe('mr');

      const headers = requestHeaders as unknown as Record<string, string>;
      const body = requestBody as unknown as {
        pipelineTasks: Array<{ config: { language: { sourceLanguage: string } } }>;
        inputData: { audio: Array<{ audioContent: string }> };
      };
      expect(headers.Authorization).toBe('test-bhashini-key');
      expect(headers.userID).toBe('test-bhashini-user');
      expect(body.pipelineTasks[0].config.language.sourceLanguage).toBe('mr');
      expect(body.inputData.audio[0].audioContent).toBeTruthy();
    });

    it('handles Bhashini API HTTP error responses without leaking stack traces', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
      });

      const adapter = new BhashiniTranscriptionAdapter({
        apiKey: 'key',
        userId: 'uid',
      });

      const result = await adapter.transcribe({
        audio: Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
      });

      expect(result.status).toBe('failed');
      expect(result.errorMessage).toBe('Bhashini transcription service returned status 503.');
    });

    it('handles Bhashini fetch exceptions gracefully without stack traces', async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error('Network timeout'));

      const adapter = new BhashiniTranscriptionAdapter({
        apiKey: 'key',
        userId: 'uid',
      });

      const result = await adapter.transcribe({
        audio: Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
      });

      expect(result.status).toBe('failed');
      expect(result.errorMessage).toBe(
        'Failed to communicate with Bhashini transcription service.'
      );
    });
  });

  describe('Provider Resolution & Fallback (resolveVoiceProvider)', () => {
    it('defaults to mock when no environment variables or API keys are set', () => {
      expect(resolveVoiceProvider()).toBe('mock');
    });

    it('defaults to mock when VOICE_TRANSCRIBE_PROVIDER=sarvam but SARVAM_API_KEY is absent', () => {
      process.env.VOICE_TRANSCRIBE_PROVIDER = 'sarvam';
      expect(resolveVoiceProvider()).toBe('mock');
    });

    it('resolves to sarvam when VOICE_TRANSCRIBE_PROVIDER=sarvam AND SARVAM_API_KEY is present', () => {
      process.env.VOICE_TRANSCRIBE_PROVIDER = 'sarvam';
      process.env.SARVAM_API_KEY = 'valid-key';
      expect(resolveVoiceProvider()).toBe('sarvam');
    });

    it('defaults to mock when VOICE_TRANSCRIBE_PROVIDER=bhashini but credentials are absent', () => {
      process.env.VOICE_TRANSCRIBE_PROVIDER = 'bhashini';
      expect(resolveVoiceProvider()).toBe('mock');
    });

    it('resolves to bhashini when credentials are provided', () => {
      process.env.VOICE_TRANSCRIBE_PROVIDER = 'bhashini';
      process.env.BHASHINI_API_KEY = 'valid-key';
      process.env.BHASHINI_USER_ID = 'valid-user';
      expect(resolveVoiceProvider()).toBe('bhashini');
    });

    it('returns mock when VOICE_TRANSCRIBE_PROVIDER is explicitly set to mock', () => {
      process.env.VOICE_TRANSCRIBE_PROVIDER = 'mock';
      process.env.SARVAM_API_KEY = 'ignored-key';
      expect(resolveVoiceProvider()).toBe('mock');
    });

    it('respects caller override if supplied', () => {
      expect(resolveVoiceProvider('mock')).toBe('mock');
      expect(resolveVoiceProvider('sarvam')).toBe('sarvam');
      expect(resolveVoiceProvider('bhashini')).toBe('bhashini');
    });
  });

  describe('transcribeAudio High-Level Function', () => {
    it('executes end-to-end transcription using resolved mock provider', async () => {
      const result = await transcribeAudio({
        audio: Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
        format: 'webm',
        language: 'en',
      });

      expect(result.status).toBe('completed');
      expect(result.transcript).toBe(DEFAULT_MOCK_TRANSCRIPT);
      expect(result.language).toBe('en');
    });

    it('allows explicit provider selection in options', async () => {
      const result = await transcribeAudio({
        audio: Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
        provider: 'mock',
        language: 'mr',
      });

      expect(result.status).toBe('completed');
      expect(result.language).toBe('mr');
    });

    it('catches unexpected thrown errors and returns plain failure message with no stack trace', async () => {
      const adapter = getVoiceAdapter('mock');
      vi.spyOn(adapter, 'transcribe').mockRejectedValueOnce(
        new Error('Unexpected internal memory failure')
      );

      const result = await transcribeAudio({
        audio: Buffer.from([]),
        provider: 'mock',
      });

      expect(result.status).toBe('failed');
      expect(result.errorMessage).toBe(
        'Voice note transcription failed: service temporarily unavailable.'
      );
      expect(result.errorMessage).not.toContain('Unexpected');
      expect(result.errorMessage).not.toContain('stack');
    });
  });
});
