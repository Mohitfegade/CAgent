import 'server-only';

import { checkIsDemoMode } from '@/lib/env';
import { mockProvider } from './mock';
import { geminiProvider } from './gemini';
import { anthropicProvider } from './anthropic';
import type {
  ExtractionProvider,
  ExtractionProviderOptions,
  ExtractionProviderResult,
  ExtractionProviderType,
} from './types';

export * from './types';
export { mockProvider, extractMock } from './mock';
export { geminiProvider, extractGemini, convertToGeminiSchema } from './gemini';
export { anthropicProvider, extractAnthropic } from './anthropic';

/**
 * Resolves the effective extraction provider based on explicit overrides,
 * environment variables, and availability of required API keys.
 *
 * Never silently degrades to 'mock' when a real provider ('gemini' or 'anthropic')
 * is selected without its API key. Only returns 'mock' when explicitly requested
 * as 'mock' OR when demo mode is enabled (NODE_ENV !== 'production' &&
 * NEXT_PUBLIC_DEMO_MODE === 'true') and no real provider was explicitly configured.
 */
export function resolveProvider(
  explicitProvider?: string,
  options?: { apiKey?: string }
): ExtractionProviderType {
  const rawExplicit = explicitProvider?.trim().toLowerCase() || '';
  const rawEnv = process.env.EXTRACTION_PROVIDER?.trim().toLowerCase() || '';
  const configured = rawExplicit || rawEnv;

  if (configured === 'mock') {
    return 'mock';
  }

  if (configured === 'gemini') {
    const hasKey = Boolean(options?.apiKey || process.env.GEMINI_API_KEY);
    if (!hasKey) {
      throw new Error('GEMINI_API_KEY is missing for gemini provider');
    }
    return 'gemini';
  }

  if (configured === 'anthropic') {
    const hasKey = Boolean(options?.apiKey || process.env.ANTHROPIC_API_KEY);
    if (!hasKey) {
      throw new Error('ANTHROPIC_API_KEY is missing for anthropic provider');
    }
    return 'anthropic';
  }

  if (configured) {
    throw new Error(
      `Unsupported extraction provider "${configured}". Expected "gemini", "anthropic", or "mock".`
    );
  }

  if (process.env.GEMINI_API_KEY) {
    return 'gemini';
  }

  if (process.env.ANTHROPIC_API_KEY) {
    return 'anthropic';
  }

  if (checkIsDemoMode()) {
    return 'mock';
  }

  throw new Error(
    'No extraction provider configured: set EXTRACTION_PROVIDER or enable demo mode in non-production'
  );
}

/**
 * Returns the extraction provider implementation for the given provider type.
 */
export function getExtractionProvider(providerType: ExtractionProviderType): ExtractionProvider {
  switch (providerType) {
    case 'gemini':
      return geminiProvider;
    case 'anthropic':
      return anthropicProvider;
    case 'mock':
    default:
      return mockProvider;
  }
}

/**
 * Main entry point for performing multimodal visual extraction on an invoice.
 * Selects the provider automatically based on configuration, environment, and options.
 */
export async function extractWithProvider(
  options: ExtractionProviderOptions,
  explicitProvider?: string
): Promise<ExtractionProviderResult> {
  const effectiveProvider = resolveProvider(explicitProvider, { apiKey: options.apiKey });
  const provider = getExtractionProvider(effectiveProvider);
  return provider.extract(options);
}
