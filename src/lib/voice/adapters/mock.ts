import type { TranscriptionJobResult, VoiceLanguage } from '../transcribe';

/**
 * Deterministic baseline mock transcript for development and testing.
 */
export const DEFAULT_MOCK_TRANSCRIPT =
  'Paid 4500 rupees cash to Sharmaji for packaging boxes';

/**
 * Multilingual deterministic transcripts for language testing.
 */
export const MOCK_TRANSCRIPTS_BY_LANG: Record<VoiceLanguage, string> = {
  en: 'Paid 4500 rupees cash to Sharmaji for packaging boxes',
  hi: 'पैकेजिंग बॉक्स के लिए शर्माजी को 4500 रुपये नकद दिए',
  mr: 'पॅकेजिंग बॉक्ससाठी शर्माजींना ४५०० रुपये रोख दिले',
};

export interface MockAdapterOptions {
  deterministicTranscript?: string;
  durationSeconds?: number;
  shouldFail?: boolean;
  errorMessage?: string;
}

/**
 * Mock Transcription Adapter for offline local testing and CI test suites.
 * Returns deterministic transcripts without requiring external network connectivity or API keys.
 */
export class MockTranscriptionAdapter {
  readonly name = 'mock';

  constructor(private options: MockAdapterOptions = {}) {}

  async transcribe(options: {
    audio?: Buffer | Uint8Array;
    language?: VoiceLanguage;
    format?: string;
  }): Promise<TranscriptionJobResult> {
    if (this.options.shouldFail) {
      return {
        status: 'failed',
        errorMessage:
          this.options.errorMessage ||
          'Voice note transcription failed: simulated mock failure.',
      };
    }

    const lang: VoiceLanguage = options.language || 'en';
    const transcript =
      this.options.deterministicTranscript ||
      MOCK_TRANSCRIPTS_BY_LANG[lang] ||
      DEFAULT_MOCK_TRANSCRIPT;

    return {
      status: 'completed',
      transcript,
      language: lang,
      durationSeconds: this.options.durationSeconds ?? 4.5,
    };
  }
}

export const mockAdapter = new MockTranscriptionAdapter();
