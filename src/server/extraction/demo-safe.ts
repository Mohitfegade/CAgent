import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import type { ExtractedInvoiceRaw } from '@/lib/extraction/types';
import { isDemoSafeModeActive, checkIsDemoMode } from '@/lib/env';
import { getMockFixture } from './providers/mock';

export { isDemoSafeModeActive } from '@/lib/env';

/**
 * ExtractedInvoice represents the structured extraction result conforming to ExtractedInvoiceRaw.
 */
export type ExtractedInvoice = ExtractedInvoiceRaw;

/**
 * Custom error thrown when extraction cache lookup exceeds the configured timeout (default 10s).
 */
export class ExtractionCacheTimeoutError extends Error {
  constructor(message = 'Extraction cache lookup timed out after 10000ms') {
    super(message);
    this.name = 'ExtractionCacheTimeoutError';
  }
}

/**
 * In-memory caches for demo mode, unit testing, and offline fallback.
 */
const inMemoryExtractionCache = new Map<string, ExtractedInvoice>();
const inMemoryAudioCache = new Map<string, Buffer>();

/**
 * Known synthetic fixtures mapped by SHA-256 or filename for safe demo playback.
 */
const DEMO_SAFE_FIXTURES: Record<string, string> = {
  'demo-clean': 'normal',
  'demo-bill': 'normal',
  'clean.pdf': 'normal',
  'bill.pdf': 'normal',
  'demo-thermal': 'thermal',
  'demo-skewed': 'skewed',
  'demo-credit-note': 'credit_note',
  'demo-supply': 'bill_of_supply',
};

/**
 * Populate in-memory extraction cache entry (useful in demo safe mode and unit tests).
 */
export function setMockCachedExtraction(sha256: string, invoice: ExtractedInvoice): void {
  inMemoryExtractionCache.set(sha256, invoice);
}

/**
 * Retrieve in-memory extraction cache entry.
 */
export function getMockCachedExtraction(sha256: string): ExtractedInvoice | null {
  return inMemoryExtractionCache.get(sha256) ?? null;
}

/**
 * Clear in-memory extraction cache.
 */
export function clearMockCachedExtraction(): void {
  inMemoryExtractionCache.clear();
}

/**
 * Populate in-memory audio cache entry.
 */
export function setMockCachedAudio(keyOrHash: string, buffer: Buffer): void {
  inMemoryAudioCache.set(keyOrHash, buffer);
}

/**
 * Retrieve in-memory audio cache entry.
 */
export function getMockCachedAudio(keyOrHash: string): Buffer | null {
  return inMemoryAudioCache.get(keyOrHash) ?? null;
}

/**
 * Clear in-memory audio cache.
 */
export function clearMockCachedAudio(): void {
  inMemoryAudioCache.clear();
}

export interface DemoSafeSupabaseQueryBuilder {
  maybeSingle: () => Promise<{ data: { payload?: unknown } | null; error: { message: string } | null }>;
}

export interface DemoSafeSupabaseFilterBuilder {
  eq: (column: string, value: unknown) => DemoSafeSupabaseQueryBuilder;
}

export interface DemoSafeSupabaseSelectBuilder {
  select: (columns: string) => DemoSafeSupabaseFilterBuilder;
}

export interface DemoSafeSupabaseClient {
  from: (table: string) => DemoSafeSupabaseSelectBuilder;
}

export interface GetCachedExtractionOptions {
  timeoutMs?: number;
  supabaseClient?: DemoSafeSupabaseClient | unknown;
}

/**
 * Given a document SHA-256 hash, fetch cached extraction result from the extraction_cache
 * table (or in-memory mock cache in demo mode) within a 10s timeout.
 *
 * @param sha256 - The document SHA-256 hash string
 * @param options - Optional timeout override (defaults to 10,000ms / 10s) and custom Supabase client
 * @returns Promise<ExtractedInvoice | null>
 */
export async function getCachedExtraction(
  sha256: string,
  options?: GetCachedExtractionOptions
): Promise<ExtractedInvoice | null> {
  const timeoutMs = options?.timeoutMs ?? 10_000;

  const performLookup = async (): Promise<ExtractedInvoice | null> => {
    // 1. Check in-memory mock cache first (used in demo mode, tests, or demo-safe mode)
    if (inMemoryExtractionCache.has(sha256)) {
      return inMemoryExtractionCache.get(sha256) ?? null;
    }

    // 2. Query extraction_cache table
    let client = options?.supabaseClient as DemoSafeSupabaseClient | undefined;
    if (!client) {
      try {
        client = createAdminClient() as unknown as DemoSafeSupabaseClient;
      } catch {
        // If Supabase admin client cannot be created (e.g. missing service key in demo/test),
        // treat as cache miss rather than failing
        return null;
      }
    }

    try {
      const { data, error } = await client
        .from('extraction_cache')
        .select('payload')
        .eq('sha256', sha256)
        .maybeSingle();

      if (error) {
        console.error('[demo-safe] Error fetching from extraction_cache:', error.message);
        return null;
      }

      const cached = data as { payload?: unknown } | null;
      if (cached && cached.payload) {
        return cached.payload as ExtractedInvoice;
      }

      return null;
    } catch (err) {
      console.error('[demo-safe] Unexpected error querying extraction_cache:', err);
      return null;
    }
  };

  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(
        new ExtractionCacheTimeoutError(
          `Extraction cache lookup timed out after ${timeoutMs}ms`
        )
      );
    }, timeoutMs);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
  });

  try {
    return await Promise.race([performLookup(), timeoutPromise]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

/**
 * Retrieves a demo-safe cached extraction result if available based on sha256 or filename.
 * Used for simulated demo runs.
 */
export async function getDemoSafeCachedResult(
  sha256?: string | null,
  fileName?: string | null
): Promise<ExtractedInvoiceRaw | null> {
  let isSafe = false;
  try {
    isSafe = isDemoSafeModeActive() || checkIsDemoMode();
  } catch {
    isSafe = false;
  }

  if (!isSafe) {
    return null;
  }

  // 1. Check filename matching
  if (fileName) {
    const lowerName = fileName.toLowerCase();
    for (const [key, fixtureType] of Object.entries(DEMO_SAFE_FIXTURES)) {
      if (lowerName.includes(key)) {
        return getMockFixture(fixtureType);
      }
    }
  }

  // 2. Check sha256 matching
  if (sha256) {
    for (const [key, fixtureType] of Object.entries(DEMO_SAFE_FIXTURES)) {
      if (sha256.includes(key)) {
        return getMockFixture(fixtureType);
      }
    }
  }

  return null;
}

/**
 * Voice adapters check:
 * Checked `src/lib/voice` and `src/server/voice` - no voice adapters currently exist in the codebase.
 * If voice adapters are introduced in the future, this fallback helper serves cached audio
 * when in demo-safe mode.
 */
export async function getCachedAudio(
  sha256OrKey: string,
  options?: { timeoutMs?: number }
): Promise<Buffer | null> {
  const timeoutMs = options?.timeoutMs ?? 10_000;

  const performLookup = async (): Promise<Buffer | null> => {
    if (inMemoryAudioCache.has(sha256OrKey)) {
      return inMemoryAudioCache.get(sha256OrKey) ?? null;
    }
    return null;
  };

  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(
        new ExtractionCacheTimeoutError(
          `Audio cache lookup timed out after ${timeoutMs}ms`
        )
      );
    }, timeoutMs);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
  });

  try {
    return await Promise.race([performLookup(), timeoutPromise]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}
