import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

vi.mock('server-only', () => ({}));

// 1. Rate Limiter Imports
import {
  checkRateLimit,
  hashRateLimitKey,
  resetRateLimit,
  resetRateLimitStore,
  getRateLimitStoreSize,
  formatRateLimitError,
  rateLimitAuthAction,
  DEFAULT_AUTH_RATE_LIMITS,
} from '@/lib/auth/rate-limit';

// 2. Demo Mode Imports
import { checkIsDemoMode } from '@/lib/env';
import {
  assertDemoMode,
  DEV_MOCK_SESSION,
  RAW_DEV_CLIENTS,
  getDevClientListItems,
  queryDevClients,
  getDevClientById,
  getDevRawClientById,
  withDemoTimeout,
} from '@/lib/auth/dev-mock';

// 3. Security Headers Imports
import nextConfig, { SECURITY_HEADERS } from '../../../next.config';

// 4. Bundle Scanner Imports
import {
  scanContent,
  scanFile,
  scanDirectory,
  runBundleScan,
  PUBLIC_BUNDLE_PATTERNS,
  STRICT_PUBLIC_PATTERNS,
} from '../../../scripts/check-bundle-secrets.mjs';

// Mocks for Server Actions testing
const { mockRedirect, mockSupabase } = vi.hoisted(() => {
  const mockRedirect = vi.fn((url: string) => {
    const error = new Error(`NEXT_REDIRECT: ${url}`) as Error & { digest?: string };
    error.digest = `NEXT_REDIRECT;replace;${url};307;;`;
    throw error;
  });

  const mockSupabase = {
    auth: {
      signInWithPassword: vi.fn(),
      signInWithOtp: vi.fn(),
      verifyOtp: vi.fn(),
      signUp: vi.fn(),
    },
    rpc: vi.fn(),
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    })),
  };

  return { mockRedirect, mockSupabase };
});

vi.mock('next/navigation', () => ({
  redirect: (url: string) => mockRedirect(url),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

import {
  loginWithPassword,
  sendLoginOtp,
  verifyLoginOtp,
} from '@/app/(auth)/login/actions';
import { signUpAction } from '@/app/(auth)/signup/actions';

function createFormData(entries: Record<string, string | undefined | null>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    if (value !== undefined && value !== null) {
      formData.append(key, value);
    }
  }
  return formData;
}

describe('Production Guards & Hardening (Lane B)', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitStore();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    vi.useRealTimers();
    process.env = { ...originalEnv };
    resetRateLimitStore();
  });

  // =========================================================================
  // REQUIREMENT 3: In-Memory Sliding Window Rate Limiter
  // =========================================================================
  describe('1. Rate Limiter Logic', () => {
    it('allows requests up to maxAttempts within window', () => {
      const config = { maxAttempts: 3, windowSeconds: 60 };
      const key = 'test-action:ip-1:user@example.com';

      const r1 = checkRateLimit(key, config);
      expect(r1.allowed).toBe(true);
      expect(r1.remaining).toBe(2);

      const r2 = checkRateLimit(key, config);
      expect(r2.allowed).toBe(true);
      expect(r2.remaining).toBe(1);

      const r3 = checkRateLimit(key, config);
      expect(r3.allowed).toBe(true);
      expect(r3.remaining).toBe(0);
    });

    it('blocks request at limit + 1 and calculates retry-after accurately', () => {
      vi.useFakeTimers();
      const startTime = 100_000;
      vi.setSystemTime(startTime);

      const config = { maxAttempts: 2, windowSeconds: 30 };
      const key = 'test-action:ip-1:user@example.com';

      // 2 allowed requests at t = 0s and t = 10s
      expect(checkRateLimit(key, config).allowed).toBe(true);
      vi.advanceTimersByTime(10_000);
      expect(checkRateLimit(key, config).allowed).toBe(true);

      // 3rd attempt at t = 15s (limit exceeded)
      vi.advanceTimersByTime(5_000);
      const blocked = checkRateLimit(key, config);
      expect(blocked.allowed).toBe(false);
      expect(blocked.remaining).toBe(0);
      // Window is 30s from oldest timestamp (t=0s), so expires at t=30s. At t=15s, retryAfter = 15s.
      expect(blocked.retryAfterSeconds).toBe(15);
    });

    it('resets attempts after sliding window expires', () => {
      vi.useFakeTimers();
      const startTime = 100_000;
      vi.setSystemTime(startTime);

      const config = { maxAttempts: 2, windowSeconds: 60 };
      const key = 'test-window-expiry';

      checkRateLimit(key, config); // t = 0s
      checkRateLimit(key, config); // t = 0s

      // Blocked at t = 30s
      vi.advanceTimersByTime(30_000);
      expect(checkRateLimit(key, config).allowed).toBe(false);

      // Advance past window (61s from start)
      vi.advanceTimersByTime(31_000);
      const afterWindow = checkRateLimit(key, config);
      expect(afterWindow.allowed).toBe(true);
      expect(afterWindow.remaining).toBe(1);
    });

    it('isolates different keys (IP / identifier hashing)', () => {
      const config = { maxAttempts: 1, windowSeconds: 60 };
      const keyA = 'login:192.168.1.1:user1@example.com';
      const keyB = 'login:192.168.1.1:user2@example.com';
      const keyC = 'login:10.0.0.1:user1@example.com';

      expect(checkRateLimit(keyA, config).allowed).toBe(true);
      expect(checkRateLimit(keyA, config).allowed).toBe(false);

      // Different user from same IP is allowed
      expect(checkRateLimit(keyB, config).allowed).toBe(true);
      // Same user from different IP is allowed
      expect(checkRateLimit(keyC, config).allowed).toBe(true);
    });

    it('hashes rate limit keys with SHA-256 for privacy and bounded memory', () => {
      const longInput = 'a'.repeat(500);
      const hashed = hashRateLimitKey(longInput);
      expect(hashed).toHaveLength(32);
      expect(/^[0-9a-f]{32}$/.test(hashed)).toBe(true);

      // Deterministic hashing
      expect(hashRateLimitKey(longInput)).toBe(hashed);
      expect(hashRateLimitKey('different')).not.toBe(hashed);
    });

    it('formats user-friendly error messages matching specification', () => {
      expect(formatRateLimitError(45)).toBe('Too many attempts. Please try again in 45 seconds.');
      expect(formatRateLimitError(1)).toBe('Too many attempts. Please try again in 1 seconds.');
    });

    it('resets specific key and whole store properly', () => {
      const key1 = 'action:1';
      const key2 = 'action:2';
      checkRateLimit(key1, { maxAttempts: 1, windowSeconds: 60 });
      checkRateLimit(key2, { maxAttempts: 1, windowSeconds: 60 });
      expect(getRateLimitStoreSize()).toBe(2);

      resetRateLimit(key1);
      expect(getRateLimitStoreSize()).toBe(1);
      expect(checkRateLimit(key1, { maxAttempts: 1, windowSeconds: 60 }).allowed).toBe(true);

      resetRateLimitStore();
      expect(getRateLimitStoreSize()).toBe(0);
    });

    it('defines expected preset rate limits for auth actions', () => {
      expect(DEFAULT_AUTH_RATE_LIMITS.login).toEqual({ maxAttempts: 5, windowSeconds: 60 });
      expect(DEFAULT_AUTH_RATE_LIMITS['otp-send']).toEqual({ maxAttempts: 3, windowSeconds: 60 });
      expect(DEFAULT_AUTH_RATE_LIMITS['otp-verify']).toEqual({ maxAttempts: 5, windowSeconds: 60 });
      expect(DEFAULT_AUTH_RATE_LIMITS.signup).toEqual({ maxAttempts: 5, windowSeconds: 60 });
    });
  });

  // =========================================================================
  // REQUIREMENT 4: Auth Server Actions Rate Limiting Integration
  // =========================================================================
  describe('2. Auth Actions Rate Limiting Integration', () => {
    beforeEach(() => {
      process.env.ENABLE_AUTH_RATE_LIMIT = 'true';
    });

    it('rate limits loginWithPassword after 5 attempts and returns clean error message', async () => {
      mockSupabase.auth.signInWithPassword.mockResolvedValue({
        data: { user: null },
        error: { message: 'Invalid credentials' },
      });

      const formData = createFormData({
        email: 'attacker@example.com',
        password: 'Password123!',
      });

      // 5 allowed attempts
      for (let i = 0; i < 5; i++) {
        const res = await loginWithPassword({ ok: false }, formData);
        expect(res.ok).toBe(false);
        expect(res.message).toBe('Incorrect email or password. Please try again.');
      }

      // 6th attempt is rate-limited
      const blockedRes = await loginWithPassword({ ok: false }, formData);
      expect(blockedRes.ok).toBe(false);
      expect(blockedRes.message).toMatch(/Too many attempts\. Please try again in \d+ seconds\./);
      // Does not hit supabase auth on blocked attempt
      expect(mockSupabase.auth.signInWithPassword).toHaveBeenCalledTimes(5);
    });

    it('rate limits sendLoginOtp after 3 attempts without leaking info', async () => {
      mockSupabase.auth.signInWithOtp.mockResolvedValue({ data: {}, error: null });

      const formData = createFormData({
        email: 'otp.user@example.com',
      });

      // 3 allowed OTP requests
      for (let i = 0; i < 3; i++) {
        const res = await sendLoginOtp({ ok: false }, formData);
        expect(res.ok).toBe(true);
        expect(res.codeSent).toBe(true);
      }

      // 4th attempt is rate-limited
      const blockedRes = await sendLoginOtp({ ok: false }, formData);
      expect(blockedRes.ok).toBe(false);
      expect(blockedRes.message).toMatch(/Too many attempts\. Please try again in \d+ seconds\./);
      expect(mockSupabase.auth.signInWithOtp).toHaveBeenCalledTimes(3);
    });

    it('rate limits verifyLoginOtp after 5 attempts', async () => {
      mockSupabase.auth.verifyOtp.mockResolvedValue({
        data: { user: null },
        error: { message: 'Invalid OTP' },
      });

      const formData = createFormData({
        email: 'verify@example.com',
        code: '123456',
      });

      for (let i = 0; i < 5; i++) {
        const res = await verifyLoginOtp({ ok: false }, formData);
        expect(res.ok).toBe(false);
        expect(res.message).toBe('Incorrect or expired code. Please try again.');
      }

      const blockedRes = await verifyLoginOtp({ ok: false }, formData);
      expect(blockedRes.ok).toBe(false);
      expect(blockedRes.message).toMatch(/Too many attempts\. Please try again in \d+ seconds\./);
      expect(mockSupabase.auth.verifyOtp).toHaveBeenCalledTimes(5);
    });

    it('rate limits signUpAction after 5 attempts', async () => {
      mockSupabase.auth.signUp.mockResolvedValue({
        data: { user: null },
        error: { message: 'User already registered' },
      });

      const formData = createFormData({
        name: 'CA Priya',
        email: 'priya.spam@taxfirm.in',
        password: 'ValidPassword123!',
        firmName: 'Priya & Co',
        agreeTerms: 'on',
      });

      for (let i = 0; i < 5; i++) {
        const res = await signUpAction(null, formData);
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.message).toBe(
            'Unable to create account right now. Please check your details and try again.'
          );
        }
      }

      const blockedRes = await signUpAction(null, formData);
      expect(blockedRes.ok).toBe(false);
      if (!blockedRes.ok) {
        expect(blockedRes.message).toMatch(/Too many attempts\. Please try again in \d+ seconds\./);
      }
      expect(mockSupabase.auth.signUp).toHaveBeenCalledTimes(5);
    });
  });

  function setNodeEnv(val: string): void {
    (process.env as Record<string, string | undefined>).NODE_ENV = val;
  }

  // =========================================================================
  // REQUIREMENT 5: Demo Mode Production Guard
  // =========================================================================
  describe('3. Demo Mode Production Guard', () => {
    it('strictly returns false when NODE_ENV === production even if NEXT_PUBLIC_DEMO_MODE=true', () => {
      setNodeEnv('production');
      process.env.NEXT_PUBLIC_DEMO_MODE = 'true';

      expect(checkIsDemoMode()).toBe(false);
    });

    it('returns false when NODE_ENV === production and NEXT_PUBLIC_DEMO_MODE=false or unset', () => {
      setNodeEnv('production');
      process.env.NEXT_PUBLIC_DEMO_MODE = 'false';
      expect(checkIsDemoMode()).toBe(false);

      delete process.env.NEXT_PUBLIC_DEMO_MODE;
      expect(checkIsDemoMode()).toBe(false);
    });

    it('returns true when NODE_ENV !== production and NEXT_PUBLIC_DEMO_MODE=true', () => {
      setNodeEnv('development');
      process.env.NEXT_PUBLIC_DEMO_MODE = 'true';
      expect(checkIsDemoMode()).toBe(true);

      setNodeEnv('test');
      process.env.NEXT_PUBLIC_DEMO_MODE = 'true';
      expect(checkIsDemoMode()).toBe(true);
    });

    it('assertDemoMode throws in production mode', () => {
      setNodeEnv('production');
      process.env.NEXT_PUBLIC_DEMO_MODE = 'true';

      expect(() => assertDemoMode()).toThrow(
        'Demo mode is not enabled. Mock session and dev data cannot be supplied.'
      );
    });

    it('DEV_MOCK_SESSION proxy throws when accessed in production', () => {
      setNodeEnv('production');
      process.env.NEXT_PUBLIC_DEMO_MODE = 'true';

      expect(() => DEV_MOCK_SESSION.user).toThrow(
        'Demo mode is not enabled. Mock session and dev data cannot be supplied.'
      );
      expect(() => DEV_MOCK_SESSION.firm).toThrow(
        'Demo mode is not enabled. Mock session and dev data cannot be supplied.'
      );
    });

    it('RAW_DEV_CLIENTS proxy throws when accessed in production', () => {
      setNodeEnv('production');
      process.env.NEXT_PUBLIC_DEMO_MODE = 'true';

      expect(() => RAW_DEV_CLIENTS[0]).toThrow(
        'Demo mode is not enabled. Mock session and dev data cannot be supplied.'
      );
      expect(() => RAW_DEV_CLIENTS.length).toThrow(
        'Demo mode is not enabled. Mock session and dev data cannot be supplied.'
      );
    });

    it('dev mock query functions strictly throw in production', () => {
      setNodeEnv('production');
      process.env.NEXT_PUBLIC_DEMO_MODE = 'true';

      expect(() => getDevClientListItems()).toThrow();
      expect(() => queryDevClients()).toThrow();
      expect(() => getDevClientById('any-id')).toThrow();
      expect(() => getDevRawClientById('any-id')).toThrow();
    });

    it('withDemoTimeout strictly rejects in production', async () => {
      setNodeEnv('production');
      process.env.NEXT_PUBLIC_DEMO_MODE = 'true';

      await expect(
        withDemoTimeout(Promise.resolve('ok'), 'fallback')
      ).rejects.toThrow('Demo mode is not enabled');
    });
  });

  // =========================================================================
  // REQUIREMENT 2: Security Headers Generation
  // =========================================================================
  describe('4. Security Headers Configuration', () => {
    it('configures security headers for all routes (/(.*)) in next.config.ts', async () => {
      expect(nextConfig.headers).toBeDefined();
      const headersConfig = await nextConfig.headers!();

      expect(headersConfig).toHaveLength(1);
      expect(headersConfig[0].source).toBe('/(.*)');

      const headersMap = new Map(
        headersConfig[0].headers.map((h: { key: string; value: string }) => [h.key, h.value])
      );

      // 1. X-Content-Type-Options: nosniff
      expect(headersMap.get('X-Content-Type-Options')).toBe('nosniff');

      // 2. X-Frame-Options: DENY
      expect(headersMap.get('X-Frame-Options')).toBe('DENY');

      // 3. Referrer-Policy: strict-origin-when-cross-origin
      expect(headersMap.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');

      // 4. Permissions-Policy: camera=(self), microphone=(self), geolocation=(), interest-cohort=()
      expect(headersMap.get('Permissions-Policy')).toBe(
        'camera=(self), microphone=(self), geolocation=(), interest-cohort=()'
      );

      // 5. X-XSS-Protection: 1; mode=block
      expect(headersMap.get('X-XSS-Protection')).toBe('1; mode=block');
    });

    it('exports SECURITY_HEADERS constant array with all 5 mandatory headers', () => {
      expect(SECURITY_HEADERS).toHaveLength(5);
      const keys = SECURITY_HEADERS.map((h) => h.key);
      expect(keys).toContain('X-Content-Type-Options');
      expect(keys).toContain('X-Frame-Options');
      expect(keys).toContain('Referrer-Policy');
      expect(keys).toContain('Permissions-Policy');
      expect(keys).toContain('X-XSS-Protection');
    });

    it('preserves Cache Components, Partial Prefetching, and Turbopack settings', () => {
      expect(nextConfig.cacheComponents).toBe(true);
      expect(nextConfig.partialPrefetching).toBe(true);
      expect(nextConfig.turbopack).toBeDefined();
      expect(nextConfig.turbopack?.rules?.['*.css']).toBeDefined();
    });
  });

  // =========================================================================
  // REQUIREMENT 1: Bundle Secrets Scanner on Mock Fixtures
  // =========================================================================
  describe('5. Bundle Secrets Scanner (check-bundle-secrets.mjs)', () => {
    let tempDir: string;

    beforeEach(() => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gst-bundle-test-'));
    });

    afterEach(() => {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });

    it('scanContent reports clean on benign code', () => {
      const benignJs = `
        const appName = "GST Saathi";
        function calculateTax(val) { return val * 0.18; }
        export default calculateTax;
      `;
      const findings = scanContent(benignJs, PUBLIC_BUNDLE_PATTERNS, 'clean.js');
      expect(findings).toHaveLength(0);
    });

    it('detects exposed SUPABASE_SERVICE_ROLE_KEY assignment in client bundle', () => {
      const leaked = `
        const config = {
          SUPABASE_SERVICE_ROLE_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.xxx"
        };
      `;
      const findings = scanContent(leaked, PUBLIC_BUNDLE_PATTERNS, 'chunk-1.js');
      expect(findings.length).toBeGreaterThan(0);
      expect(findings.some((f) => f.patternId === 'supabase_service_role_assignment')).toBe(true);
    });

    it('detects exposed service_role JWT patterns', () => {
      const leaked = `
        const token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.InJvbGUiOiJzZXJ2aWNlX3JvbGUi.secret";
      `;
      const findings = scanContent(leaked, PUBLIC_BUNDLE_PATTERNS, 'chunk-jwt.js');
      expect(findings.length).toBeGreaterThan(0);
      expect(findings.some((f) => f.patternId === 'supabase_service_role_jwt')).toBe(true);
    });

    it('detects exposed CRON_SECRET assignment', () => {
      const leaked = `
        export const CRON_SECRET = "super-secret-cron-token-999";
      `;
      const findings = scanContent(leaked, PUBLIC_BUNDLE_PATTERNS, 'chunk-cron.js');
      expect(findings.length).toBeGreaterThan(0);
      expect(findings.some((f) => f.patternId === 'cron_secret_assignment')).toBe(true);
    });

    it('detects exposed NEXT_PUBLIC_CRON_SECRET variable name', () => {
      const leaked = `
        const cron = process.env.NEXT_PUBLIC_CRON_SECRET;
      `;
      const findings = scanContent(leaked, PUBLIC_BUNDLE_PATTERNS, 'chunk-public-cron.js');
      expect(findings.length).toBeGreaterThan(0);
      expect(findings.some((f) => f.patternId === 'next_public_cron_secret')).toBe(true);
    });

    it('detects private key blocks (RSA / EC / OpenSSH)', () => {
      const leakedRsa = `-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA...\n-----END RSA PRIVATE KEY-----`;
      const leakedEc = `-----BEGIN EC PRIVATE KEY-----\nMHcCAQEEI...\n-----END EC PRIVATE KEY-----`;
      const leakedGeneric = `-----BEGIN PRIVATE KEY-----\nMIIEvgIBADANBgkqhkiG9w0BAQEFAASC...\n-----END PRIVATE KEY-----`;

      expect(scanContent(leakedRsa, PUBLIC_BUNDLE_PATTERNS).length).toBeGreaterThan(0);
      expect(scanContent(leakedEc, PUBLIC_BUNDLE_PATTERNS).length).toBeGreaterThan(0);
      expect(scanContent(leakedGeneric, PUBLIC_BUNDLE_PATTERNS).length).toBeGreaterThan(0);
    });

    it('detects high-entropy Google API keys (AIzaSy...) and Anthropic API keys', () => {
      const leakedGoogle = `const key = "AIzaSyDaBcDeFgHiJkLmNoPqRsTuVwXyZ123456";`;
      const leakedAnthropic = `const ant = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz1234567890";`;

      const gFindings = scanContent(leakedGoogle, PUBLIC_BUNDLE_PATTERNS);
      expect(gFindings.some((f) => f.patternId === 'google_api_key')).toBe(true);

      const aFindings = scanContent(leakedAnthropic, PUBLIC_BUNDLE_PATTERNS);
      expect(aFindings.some((f) => f.patternId === 'anthropic_api_key')).toBe(true);
    });

    it('scanDirectory and runBundleScan correctly scan mock directory fixtures', () => {
      const staticDir = path.join(tempDir, 'static');
      fs.mkdirSync(staticDir, { recursive: true });

      // Clean file
      fs.writeFileSync(path.join(staticDir, 'app.js'), 'console.log("hello clean world");');
      // Leaked file
      fs.writeFileSync(
        path.join(staticDir, 'leaked.js'),
        'const CRON_SECRET = "production-cron-secret-12345";'
      );

      const result = runBundleScan({
        dir: staticDir,
      });

      expect(result.success).toBe(false);
      expect(result.findings.length).toBe(1);
      expect(result.findings[0].patternId).toBe('cron_secret_assignment');
      expect(result.findings[0].file).toContain('leaked.js');
    });

    it('runBundleScan returns skipped=true gracefully when build folder does not exist', () => {
      const nonExistent = path.join(tempDir, 'does-not-exist');
      const result = runBundleScan({
        nextDir: nonExistent,
      });

      expect(result.skipped).toBe(true);
      expect(result.success).toBe(true);
      expect(result.findings).toHaveLength(0);
    });
  });
});
