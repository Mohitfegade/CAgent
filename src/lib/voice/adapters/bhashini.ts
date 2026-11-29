import type { TranscriptionJobResult, VoiceLanguage } from '../transcribe';

export interface BhashiniAdapterOptions {
  apiKey?: string;
  userId?: string;
  apiUrl?: string;
  serviceId?: string;
}

/**
 * Bhashini (National Language Translation Mission / Digital India) ASR Adapter.
 * Integrates with the Government of India's open AI speech-to-text pipeline (Dhruva/ULCA).
 * Supports English, Hindi, and Marathi vernacular speech recognition.
 */
export class BhashiniTranscriptionAdapter {
  readonly name = 'bhashini';
  private customApiKey?: string;
  private customUserId?: string;
  private customApiUrl?: string;
  private serviceId?: string;

  constructor(options: BhashiniAdapterOptions = {}) {
    this.customApiKey = options.apiKey;
    this.customUserId = options.userId;
    this.customApiUrl = options.apiUrl;
    this.serviceId = options.serviceId;
  }

  private getApiKey(): string | undefined {
    return this.customApiKey || process.env.BHASHINI_API_KEY;
  }

  private getUserId(): string | undefined {
    return this.customUserId || process.env.BHASHINI_USER_ID;
  }

  private getApiUrl(): string {
    return (
      this.customApiUrl ||
      process.env.BHASHINI_API_URL ||
      'https://dhruva-api.bhashini.gov.in/services/inference/pipeline'
    );
  }

  async transcribe(options: {
    audio: Buffer | Uint8Array;
    language?: VoiceLanguage;
    format?: string;
  }): Promise<TranscriptionJobResult> {
    const apiKey = this.getApiKey();
    const userId = this.getUserId();

    if (!apiKey || !userId) {
      return {
        status: 'failed',
        errorMessage: 'Bhashini API credentials are not configured.',
      };
    }

    try {
      const base64Audio = Buffer.from(options.audio).toString('base64');
      const lang: VoiceLanguage = options.language || 'hi';

      const payload = {
        pipelineTasks: [
          {
            taskType: 'asr',
            config: {
              language: {
                sourceLanguage: lang,
              },
              ...(this.serviceId ? { serviceId: this.serviceId } : {}),
            },
          },
        ],
        inputData: {
          audio: [
            {
              audioContent: base64Audio,
            },
          ],
        },
      };

      const response = await fetch(this.getApiUrl(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: apiKey,
          userID: userId,
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        return {
          status: 'failed',
          errorMessage: `Bhashini transcription service returned status ${response.status}.`,
        };
      }

      const data = (await response.json()) as {
        pipelineResponse?: Array<{
          taskType?: string;
          output?: Array<{
            source?: string;
          }>;
        }>;
      };

      const transcript = data.pipelineResponse?.[0]?.output?.[0]?.source;

      if (!transcript || typeof transcript !== 'string') {
        return {
          status: 'failed',
          errorMessage: 'Invalid transcription payload received from Bhashini.',
        };
      }

      return {
        status: 'completed',
        transcript: transcript.trim(),
        language: lang,
      };
    } catch {
      return {
        status: 'failed',
        errorMessage: 'Failed to communicate with Bhashini transcription service.',
      };
    }
  }
}

export const bhashiniAdapter = new BhashiniTranscriptionAdapter();
