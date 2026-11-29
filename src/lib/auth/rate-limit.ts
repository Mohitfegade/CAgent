import { createHash } from 'node:crypto';
import { headers } from 'next/headers';

export interface RateLimitConfig {
  maxAttempts: number;
  windowSeconds: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  resetMs: number;
}

export type AuthRateLimitAction = 'login' | 'otp-send' | 'otp-verify' | 'signup';

export const DEFAULT_AUTH_RATE_LIMITS: Record<AuthRateLimitAction, RateLimitConfig> = {
  login: { maxAttempts: 5, windowSeconds: 60 },
  'otp-send': { maxAttempts: 3, windowSeconds: 60 },
  'otp-verify': { maxAttempts: 5, windowSeconds: 60 },
  signup: { maxAttempts: 5, windowSeconds: 60 },
};

/**
 * In-memory sliding window timestamp storage.
 * Map key is a cryptographic SHA-256 digest of action + IP + identifier.
 */
const rateLimitStore = new Map<string, number[]>();
const MAX_STORE_KEYS = 5000;

/**
 * Hashes a raw rate limit key using SHA-256 to ensure bounded key size
 * and avoid storing sensitive identifiers (emails, raw IPs) in memory.
 */
export function hashRateLimitKey(rawKey: string): string {
  return createHash('sha256').update(rawKey).digest('hex').slice(0, 32);
}

/**
 * Resets the rate limit state for a specific key (useful for tests or admin unlocks).
 */
export function resetRateLimit(rawKey: string): void {
  const hashed = hashRateLimitKey(rawKey);
  rateLimitStore.delete(hashed);
}

/**
 * Resets all rate limit stores (primarily used in test suites).
 */
export function resetRateLimitStore(): void {
  rateLimitStore.clear();
}

/**
 * Returns the current number of tracked keys in memory.
 */
export function getRateLimitStoreSize(): number {
  return rateLimitStore.size;
}

/**
 * Checks whether rate limiting should be bypassed (e.g. In standard unit tests,
 * unless ENABLE_AUTH_RATE_LIMIT is explicitly set).
 */
export function isRateLimiterBypassed(): boolean {
  if (process.env.ENABLE_AUTH_RATE_LIMIT === 'true') {
    return false;
  }
  if (process.env.DISABLE_AUTH_RATE_LIMIT === 'true') {
    return true;
  }
  return process.env.NODE_ENV === 'test';
}

/**
 * Performs periodic or size-triggered eviction of expired rate limit keys.
 */
function pruneExpiredEntries(now: number): void {
  for (const [key, timestamps] of rateLimitStore.entries()) {
    if (timestamps.length === 0 || timestamps[timestamps.length - 1] < now - 600_000) {
      rateLimitStore.delete(key);
    }
  }
}

/**
 * Core sliding window rate limiter.
 * Evaluates whether an action is allowed within the configured window.
 */
export function checkRateLimit(
  rawKey: string,
  config: RateLimitConfig = { maxAttempts: 5, windowSeconds: 60 }
): RateLimitResult {
  const { maxAttempts, windowSeconds } = config;
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const windowStart = now - windowMs;
  const key = hashRateLimitKey(rawKey);

  // Evict stale keys if store grows beyond capacity
  if (rateLimitStore.size > MAX_STORE_KEYS) {
    pruneExpiredEntries(now);
  }

  let timestamps = rateLimitStore.get(key) ?? [];
  // Prune timestamps older than window start
  timestamps = timestamps.filter((ts) => ts > windowStart);

  if (timestamps.length >= maxAttempts) {
    const oldestTimestamp = timestamps[0] ?? now;
    const retryAfterMs = Math.max(0, oldestTimestamp + windowMs - now);
    const retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
    rateLimitStore.set(key, timestamps);

    return {
      allowed: false,
      limit: maxAttempts,
      remaining: 0,
      retryAfterSeconds,
      resetMs: oldestTimestamp + windowMs,
    };
  }

  timestamps.push(now);
  rateLimitStore.set(key, timestamps);

  return {
    allowed: true,
    limit: maxAttempts,
    remaining: Math.max(0, maxAttempts - timestamps.length),
    retryAfterSeconds: 0,
    resetMs: now + windowMs,
  };
}

/**
 * Safely extracts client IP address from incoming request headers.
 * Falls back to 127.0.0.1 if headers() is unavailable or throws.
 */
export async function getClientIp(): Promise<string> {
  try {
    const headerStore = await headers();
    if (headerStore) {
      const forwardedFor = headerStore.get('x-forwarded-for');
      if (forwardedFor) {
        const first = forwardedFor.split(',')[0].trim();
        if (first) {
          return first;
        }
      }
      const realIp = headerStore.get('x-real-ip');
      if (realIp && realIp.trim()) {
        return realIp.trim();
      }
      const cfIp = headerStore.get('cf-connecting-ip');
      if (cfIp && cfIp.trim()) {
        return cfIp.trim();
      }
    }
  } catch {
    // headers() might not be available outside request context or in unit tests
  }

  return '127.0.0.1';
}

/**
 * High-level helper for auth action rate limiting.
 * Derives client IP, builds an isolated key for the action + identifier, and evaluates.
 */
export async function rateLimitAuthAction(
  action: AuthRateLimitAction,
  identifier?: string,
  config?: RateLimitConfig
): Promise<RateLimitResult> {
  const ip = await getClientIp();
  const normalizedId = identifier ? identifier.trim().toLowerCase() : '';
  const rawKey = `${action}:${ip}:${normalizedId}`;
  const effectiveConfig = config ?? DEFAULT_AUTH_RATE_LIMITS[action];

  if (isRateLimiterBypassed() && !config) {
    return {
      allowed: true,
      limit: effectiveConfig.maxAttempts,
      remaining: effectiveConfig.maxAttempts,
      retryAfterSeconds: 0,
      resetMs: Date.now() + effectiveConfig.windowSeconds * 1000,
    };
  }

  return checkRateLimit(rawKey, effectiveConfig);
}

/**
 * Formats a clean, standard rate limit error message without leaking sensitive internal details.
 */
export function formatRateLimitError(retryAfterSeconds: number): string {
  return `Too many attempts. Please try again in ${retryAfterSeconds} seconds.`;
}
