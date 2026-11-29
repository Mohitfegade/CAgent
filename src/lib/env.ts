import { z } from 'zod';

const isServer = typeof window === 'undefined';

/**
 * Zod schema for client and server environment variables.
 */
export const envSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z
    .string()
    .url('NEXT_PUBLIC_SUPABASE_URL must be a valid URL')
    .default('https://placeholder-project.supabase.co'),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z
    .string()
    .min(1, 'NEXT_PUBLIC_SUPABASE_ANON_KEY must not be empty')
    .default('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.placeholderKey'),
  SUPABASE_SERVICE_ROLE_KEY: z
    .string()
    .min(1, 'SUPABASE_SERVICE_ROLE_KEY must not be empty')
    .optional()
    .or(z.literal(''))
    .transform((val) => (val === '' ? undefined : val)),
  NEXT_PUBLIC_SITE_URL: z
    .string()
    .url('NEXT_PUBLIC_SITE_URL must be a valid URL')
    .optional()
    .or(z.literal(''))
    .transform((val) => (val === '' ? undefined : val)),
  NEXT_PUBLIC_DEMO_MODE: z.string().optional(),
  DEMO_SAFE: z
    .union([z.string(), z.boolean()])
    .optional()
    .transform((val) => (typeof val === 'boolean' ? (val ? 'true' : 'false') : val)),
  ALLOW_DEMO_IN_PRODUCTION: z
    .union([z.string(), z.boolean()])
    .optional()
    .transform((val) => (typeof val === 'boolean' ? (val ? 'true' : 'false') : val)),
  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),

  // Extraction pipeline configurations
  EXTRACTION_PROVIDER: z
    .enum(['mock', 'gemini', 'anthropic'])
    .default('mock'),
  EXTRACTION_MODEL: z
    .string()
    .optional()
    .or(z.literal(''))
    .transform((val) => (val === '' ? undefined : val)),
  GEMINI_API_KEY: z
    .string()
    .optional()
    .or(z.literal(''))
    .transform((val) => (val === '' ? undefined : val)),
  ANTHROPIC_API_KEY: z
    .string()
    .optional()
    .or(z.literal(''))
    .transform((val) => (val === '' ? undefined : val)),
  CRON_SECRET: z
    .string()
    .optional()
    .or(z.literal(''))
    .transform((val) => (val === '' ? undefined : val)),
  EXTRACTION_DAILY_CAP: z.coerce.number().default(300),
  EXTRACTION_CONCURRENCY: z.coerce.number().default(3),
});

export type Env = z.infer<typeof envSchema> & {
  readonly isDemoMode: boolean;
  readonly isDemoSafeMode: boolean;
};

/**
 * Helper to determine whether demo mode is actively enabled.
 * Demo mode MUST require explicit NEXT_PUBLIC_DEMO_MODE === 'true' AND NODE_ENV !== 'production'.
 * It must NOT activate simply because Supabase URL is 127.0.0.1 or missing.
 */
export function checkIsDemoMode(): boolean {
  return (
    process.env.NODE_ENV !== 'production' &&
    process.env.NEXT_PUBLIC_DEMO_MODE === 'true'
  );
}

/**
 * Helper to determine whether demo safe mode is actively enabled.
 * DEMO_SAFE mode provides offline mock caches and safeguarded fallbacks for demonstrations.
 *
 * Safeguards:
 * If NODE_ENV === 'production' and DEMO_SAFE === 'true', it MUST throw an error or refuse to
 * activate unless ALLOW_DEMO_IN_PRODUCTION === 'true'.
 */
export function isDemoSafeModeActive(): boolean {
  const rawDemoSafe = process.env.DEMO_SAFE;
  const isDemoSafe =
    rawDemoSafe === 'true' || rawDemoSafe === '1' || (rawDemoSafe as unknown) === true;

  if (!isDemoSafe) {
    return false;
  }

  const isProduction = process.env.NODE_ENV === 'production';
  const rawAllow = process.env.ALLOW_DEMO_IN_PRODUCTION;
  const allowInProduction =
    rawAllow === 'true' || rawAllow === '1' || (rawAllow as unknown) === true;

  if (isProduction && !allowInProduction) {
    throw new Error(
      'DEMO_SAFE mode cannot be enabled in production unless ALLOW_DEMO_IN_PRODUCTION is explicitly set to "true".'
    );
  }

  return true;
}

function resolveEnv(): Env {
  const rawEnv = {
    NEXT_PUBLIC_SUPABASE_URL:
      process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder-project.supabase.co',
    NEXT_PUBLIC_SUPABASE_ANON_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.placeholderKey',
    SUPABASE_SERVICE_ROLE_KEY: isServer
      ? process.env.SUPABASE_SERVICE_ROLE_KEY
      : undefined,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_DEMO_MODE: process.env.NEXT_PUBLIC_DEMO_MODE,
    DEMO_SAFE: process.env.DEMO_SAFE,
    ALLOW_DEMO_IN_PRODUCTION: process.env.ALLOW_DEMO_IN_PRODUCTION,
    NODE_ENV: process.env.NODE_ENV,
    EXTRACTION_PROVIDER: (isServer && process.env.EXTRACTION_PROVIDER) ? process.env.EXTRACTION_PROVIDER : undefined,
    EXTRACTION_MODEL: (isServer && process.env.EXTRACTION_MODEL) ? process.env.EXTRACTION_MODEL : undefined,
    GEMINI_API_KEY: (isServer && process.env.GEMINI_API_KEY) ? process.env.GEMINI_API_KEY : undefined,
    ANTHROPIC_API_KEY: (isServer && process.env.ANTHROPIC_API_KEY) ? process.env.ANTHROPIC_API_KEY : undefined,
    CRON_SECRET: (isServer && process.env.CRON_SECRET) ? process.env.CRON_SECRET : undefined,
    EXTRACTION_DAILY_CAP: (isServer && process.env.EXTRACTION_DAILY_CAP) ? process.env.EXTRACTION_DAILY_CAP : undefined,
    EXTRACTION_CONCURRENCY: (isServer && process.env.EXTRACTION_CONCURRENCY) ? process.env.EXTRACTION_CONCURRENCY : undefined,
  };

  const result = envSchema.safeParse(rawEnv);

  const base: z.infer<typeof envSchema> = result.success
    ? result.data
    : {
        NEXT_PUBLIC_SUPABASE_URL:
          process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder-project.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY:
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.placeholderKey',
        SUPABASE_SERVICE_ROLE_KEY: isServer
          ? process.env.SUPABASE_SERVICE_ROLE_KEY
          : undefined,
        NEXT_PUBLIC_SITE_URL:
          process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000',
        NEXT_PUBLIC_DEMO_MODE: process.env.NEXT_PUBLIC_DEMO_MODE,
        DEMO_SAFE: process.env.DEMO_SAFE,
        ALLOW_DEMO_IN_PRODUCTION: process.env.ALLOW_DEMO_IN_PRODUCTION,
        NODE_ENV: (process.env.NODE_ENV as z.infer<typeof envSchema>['NODE_ENV']) || 'development',
        EXTRACTION_PROVIDER: 'mock',
        EXTRACTION_MODEL: process.env.EXTRACTION_MODEL,
        GEMINI_API_KEY: process.env.GEMINI_API_KEY,
        ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
        CRON_SECRET: process.env.CRON_SECRET,
        EXTRACTION_DAILY_CAP: 300,
        EXTRACTION_CONCURRENCY: 3,
      };

  return {
    ...base,
    get isDemoMode(): boolean {
      return checkIsDemoMode();
    },
    get isDemoSafeMode(): boolean {
      return isDemoSafeModeActive();
    },
  };
}

export const env: Env = resolveEnv();

export function getEnv(): Env {
  return env;
}

export const isDemoMode: boolean = checkIsDemoMode();
export const isDemoSafeMode: boolean = (() => {
  try {
    return isDemoSafeModeActive();
  } catch {
    return false;
  }
})();
