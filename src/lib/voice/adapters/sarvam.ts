import type { TranscriptionJobResult, VoiceLanguage } from '../transcribe';

export interface SarvamAdapterOptions {
  apiKey?: string;
  apiUrl?: string;
  model?: string;
}

/**
 * Sarvam AI Speech-to-Text Adapter.
 * Integrates with Sarvam AI's multilingual speech recognition API (Saaras).
 * Supports Indian languages including Hindi (hi-IN), Marathi (mr-IN), and English (en-IN).
 */
export class SarvamTranscriptionAdapter {
  readonly name = 'sarvam';
  private customApiKey?: string;
  private customApiUrl?: string;
  private model: string;

  constructor(options: SarvamAdapterOptions = {}) {
    this.customApiKey = options.apiKey;
    this.customApiUrl = options.apiUrl;
    this.model = options.model || 'saaras:v1';
  }

  private getApiKey(): string | undefined {
    return this.customApiKey || process.env.SARVAM_API_KEY;
  }

  private getApiUrl(): string {
    return (
      this.customApiUrl ||
      process.env.SARVAM_API_URL ||
      'https://api.sarvam.ai/speech-to-text'
    );
  }

  async transcribe(options: {
    audio: Buffer | Uint8Array;
    language?: VoiceLanguage;
    format?: string;
  }): Promise<TranscriptionJobResult> {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      return {
        status: 'failed',
        errorMessage: 'Sarvam API key is not configured.',
      };
    }

    try {
      const ext = options.format || 'wav';
      const mimeType =
        options.format === 'mp3'
          ? 'audio/mpeg'
          : options.format === 'webm'
            ? 'audio/webm'
            : options.format === 'm4a'
              ? 'audio/mp4'
              : 'audio/wav';

      const audioBlob = new Blob([options.audio as unknown as BlobPart], {
        type: mimeType,
      });

      const formData = new FormData();
      formData.append('file', audioBlob, `voice_note.${ext}`);
      formData.append('model', this.model);

      if (options.language) {
        const langMap: Record<VoiceLanguage, string> = {
          en: 'en-IN',
          hi: 'hi-IN',
          mr: 'mr-IN',
        };
        formData.append('language_code', langMap[options.language]);
      } else {
        formData.append('language_code', 'unknown');
      }

      const response = await fetch(this.getApiUrl(), {
        method: 'POST',
        headers: {
          'api-subscription-key': apiKey,
        },
        body: formData,
      });

      if (!response.ok) {
        return {
          status: 'failed',
          errorMessage: `Sarvam transcription service returned status ${response.status}.`,
        };
      }

      const data = (await response.json()) as {
        transcript?: string;
        language_code?: string;
        duration_seconds?: number;
      };

      if (!data || typeof data.transcript !== 'string') {
        return {
          status: 'failed',
          errorMessage: 'Invalid transcription payload received from Sarvam.',
        };
      }

      let detectedLang: VoiceLanguage | undefined = options.language;
      if (data.language_code) {
        const code = data.language_code.toLowerCase();
        if (code.startsWith('hi')) {
          detectedLang = 'hi';
        } else if (code.startsWith('mr')) {
          detectedLang = 'mr';
        } else if (code.startsWith('en')) {
          detectedLang = 'en';
        }
      }

      return {
        status: 'completed',
        transcript: data.transcript.trim(),
        language: detectedLang || 'en',
        durationSeconds:
          typeof data.duration_seconds === 'number'
            ? data.duration_seconds
            : undefined,
      };
    } catch {
      return {
        status: 'failed',
        errorMessage: 'Failed to communicate with Sarvam transcription service.',
      };
    }
  }
}

export const sarvamAdapter = new SarvamTranscriptionAdapter();
