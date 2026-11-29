import 'server-only';

export type ExtractionProviderType = 'mock' | 'gemini' | 'anthropic';

export interface ExtractionProviderOptions {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  prompt: string;
  schema?: unknown;
  model?: string;
  timeoutMs?: number; // default 30000
  apiKey?: string;
}

export interface ExtractionProviderTokens {
  prompt: number;
  completion: number;
}

export interface ExtractionProviderResult {
  rawText: string;
  tokens?: ExtractionProviderTokens;
  latencyMs: number;
  model: string;
  provider: ExtractionProviderType;
}

export interface ExtractionProvider {
  extract(options: ExtractionProviderOptions): Promise<ExtractionProviderResult>;
}
