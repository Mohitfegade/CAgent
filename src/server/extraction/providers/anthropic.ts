import 'server-only';

import type {
  ExtractionProvider,
  ExtractionProviderOptions,
  ExtractionProviderResult,
} from './types';

const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_API_VERSION = '2023-06-01';
const DEFAULT_ANTHROPIC_MODEL = 'claude-3-5-sonnet-20241022';
const DEFAULT_TIMEOUT_MS = 30000;
const DEFAULT_MAX_TOKENS = 4096;

export async function extractAnthropic(
  options: ExtractionProviderOptions
): Promise<ExtractionProviderResult> {
  const startTime = Date.now();
  const apiKey = options.apiKey || process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error('ANTHROPIC_API_KEY is not configured and no apiKey was provided');
  }

  const model = options.model || process.env.EXTRACTION_MODEL || DEFAULT_ANTHROPIC_MODEL;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const base64Data = options.buffer.toString('base64');
  const isPdf = options.mimeType === 'application/pdf';

  const mediaBlock = isPdf
    ? {
        type: 'document' as const,
        source: {
          type: 'base64' as const,
          media_type: 'application/pdf' as const,
          data: base64Data,
        },
      }
    : {
        type: 'image' as const,
        source: {
          type: 'base64' as const,
          media_type: options.mimeType,
          data: base64Data,
        },
      };

  const textBlock = {
    type: 'text' as const,
    text: options.prompt,
  };

  const headers: Record<string, string> = {
    'x-api-key': apiKey,
    'anthropic-version': ANTHROPIC_API_VERSION,
    'content-type': 'application/json',
  };

  if (isPdf) {
    headers['anthropic-beta'] = 'pdfs-2024-09-25';
  }

  const requestBody: Record<string, unknown> = {
    model,
    max_tokens: DEFAULT_MAX_TOKENS,
    messages: [
      {
        role: 'user',
        content: [mediaBlock, textBlock],
      },
    ],
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(ANTHROPIC_API_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Anthropic API error (HTTP ${response.status}): ${errorText}`);
    }

    const data = await response.json();
    const content = data?.content;

    const rawText = Array.isArray(content)
      ? content
          .filter((item: { type?: string }) => item.type === 'text')
          .map((item: { text?: string }) => item.text ?? '')
          .join('')
      : '';

    const usage = data?.usage;
    const tokens = usage
      ? {
          prompt: Number(usage.input_tokens ?? 0),
          completion: Number(usage.output_tokens ?? 0),
        }
      : undefined;

    return {
      rawText,
      tokens,
      latencyMs: Math.max(1, Date.now() - startTime),
      model,
      provider: 'anthropic',
    };
  } catch (error: unknown) {
    if (controller.signal.aborted || (error as Error)?.name === 'AbortError') {
      throw new Error(`Anthropic extraction timed out after ${timeoutMs}ms`);
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

export const anthropicProvider: ExtractionProvider = {
  extract: extractAnthropic,
};
