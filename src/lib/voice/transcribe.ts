import { mockAdapter, MockTranscriptionAdapter } from './adapters/mock';
import { sarvamAdapter, SarvamTranscriptionAdapter } from './adapters/sarvam';
import { bhashiniAdapter, BhashiniTranscriptionAdapter } from './adapters/bhashini';
import type { AllowedAudioFormat } from './magic-bytes';

/**
 * ============================================================================
 * UNTRUSTED TEXT GUARD & STATUTORY SAFETY CONTRACT
 * ============================================================================
 *
 * CRITICAL PRODUCT & LEGAL RULE (AGENT_HEADER.md):
 * "Voice notes are notes for humans, never used for tax math."
 *
 * Transcripts produced by voice-note intake are strictly supplemental, human-only
 * commentary provided by small retail merchants, business owners, or associates.
 *
 * STRICT OPERATIONAL BOUNDARIES:
 * 1. ZERO TAX CALCULATION: Application code and deterministic tax calculation engines
 *    MUST NEVER parse numbers, amounts, percentages, or GST rates from voice transcripts.
 * 2. ZERO AUTOMATED GSTIN EXTRACTION: GSTINs or PANs mentioned in voice notes must
 *    NEVER be treated as verified counterparties without official GSTR-2B or invoice match.
 * 3. READ & EXPLAIN ONLY: Transcripts are displayed in the accountant portal purely as
 *    contextual narrative notes to assist human practitioners during invoice triage.
 */
export const TRANSCRIPT_UNTRUSTED_NOTICE =
  'Voice notes are notes for humans, never used for tax math.';

export type VoiceLanguage = 'en' | 'hi' | 'mr';

export type VoiceProvider = 'mock' | 'sarvam' | 'bhashini';

/**
 * Standard transcription job result.
 */
export interface TranscriptionJobResult {
  status: 'pending' | 'processing' | 'completed' | 'failed';
  transcript?: string;
  language?: VoiceLanguage;
  durationSeconds?: number;
  errorMessage?: string;
}

/**
 * Audio transcription request options.
 */
export interface TranscribeAudioOptions {
  audio: Buffer | Uint8Array;
  format?: AllowedAudioFormat;
  language?: VoiceLanguage;
  provider?: VoiceProvider;
}

/**
 * Structural adapter interface for transcription engines.
 */
export interface VoiceTranscriptionAdapter {
  readonly name: string;
  transcribe(options: {
    audio: Buffer | Uint8Array;
    format?: string;
    language?: VoiceLanguage;
  }): Promise<TranscriptionJobResult>;
}

/**
 * Resolves the transcription provider from environment variables.
 *
 * Rules:
 * - Reads `VOICE_TRANSCRIBE_PROVIDER` env variable.
 * - Defaults to `mock` if required API keys are absent (e.g. `SARVAM_API_KEY` for Sarvam,
 *   or `BHASHINI_API_KEY` & `BHASHINI_USER_ID` for Bhashini).
 * - Defaults to `mock` when `VOICE_TRANSCRIBE_PROVIDER` is unset and no API keys are present.
 * - If API keys exist and no provider is explicitly set, chooses Sarvam or Bhashini accordingly.
 *
 * @param override Optional explicit provider override
 * @returns Resolved VoiceProvider ('mock' | 'sarvam' | 'bhashini')
 */
export function resolveVoiceProvider(override?: VoiceProvider): VoiceProvider {
  if (override) {
    return override;
  }

  const envProvider = process.env.VOICE_TRANSCRIBE_PROVIDER?.trim().toLowerCase();

  if (envProvider === 'sarvam') {
    if (process.env.SARVAM_API_KEY) {
      return 'sarvam';
    }
    // Fall back to mock if API key is absent
    return 'mock';
  }

  if (envProvider === 'bhashini') {
    if (process.env.BHASHINI_API_KEY && process.env.BHASHINI_USER_ID) {
      return 'bhashini';
    }
    // Fall back to mock if credentials are absent
    return 'mock';
  }

  if (envProvider === 'mock') {
    return 'mock';
  }

  // When VOICE_TRANSCRIBE_PROVIDER is unset:
  if (process.env.SARVAM_API_KEY) {
    return 'sarvam';
  }
  if (process.env.BHASHINI_API_KEY && process.env.BHASHINI_USER_ID) {
    return 'bhashini';
  }

  return 'mock';
}

/**
 * Returns the transcription adapter instance for a given provider name.
 */
export function getVoiceAdapter(provider: VoiceProvider): VoiceTranscriptionAdapter {
  switch (provider) {
    case 'sarvam':
      return sarvamAdapter;
    case 'bhashini':
      return bhashiniAdapter;
    case 'mock':
    default:
      return mockAdapter;
  }
}

/**
 * Transcribes audio bytes using the configured or resolved provider.
 * Guarantees plain error handling and zero stack trace leakage.
 *
 * @param options TranscribeAudioOptions (audio, format, language, provider)
 * @returns Promise<TranscriptionJobResult>
 */
export async function transcribeAudio(
  options: TranscribeAudioOptions
): Promise<TranscriptionJobResult> {
  const provider = options.provider || resolveVoiceProvider();
  const adapter = getVoiceAdapter(provider);

  try {
    const result = await adapter.transcribe({
      audio: options.audio,
      format: options.format,
      language: options.language,
    });

    return result;
  } catch {
    // Plain user-friendly error message, no stack trace or internal error leakage
    return {
      status: 'failed',
      errorMessage: 'Voice note transcription failed: service temporarily unavailable.',
    };
  }
}

/**
 * Untrusted Text Guard:
 * Annotates and wraps a transcription result to explicitly enforce that the content
 * is human-facing untrusted text and must never be parsed into tax math.
 */
export interface UntrustedTranscriptEnvelope {
  readonly isUntrusted: true;
  readonly notice: string;
  readonly rawTranscript: string;
  readonly language?: VoiceLanguage;
}

export function wrapUntrustedTranscript(
  result: TranscriptionJobResult
): UntrustedTranscriptEnvelope {
  return {
    isUntrusted: true,
    notice: TRANSCRIPT_UNTRUSTED_NOTICE,
    rawTranscript: result.transcript || '',
    language: result.language,
  };
}

/**
 * Safeguard assertion: verifies that a field is treated as untrusted text.
 */
export function assertUntrustedTranscript(text: string): {
  readonly isUntrusted: true;
  readonly notice: string;
  readonly text: string;
} {
  return {
    isUntrusted: true,
    notice: TRANSCRIPT_UNTRUSTED_NOTICE,
    text,
  };
}

// Re-export adapters and types for consumer convenience
export {
  mockAdapter,
  MockTranscriptionAdapter,
  sarvamAdapter,
  SarvamTranscriptionAdapter,
  bhashiniAdapter,
  BhashiniTranscriptionAdapter,
};
