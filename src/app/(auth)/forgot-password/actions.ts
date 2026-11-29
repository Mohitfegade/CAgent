'use server';

import { createServerClient } from '@/lib/supabase/server';
import { env } from '@/lib/env';
import { siteConfig } from '@/config/site';

export interface ForgotPasswordState {
  ok: boolean;
  message?: string;
  error?: string;
}

const DEFAULT_SITE_ORIGIN = 'https://gstsaathi.in';

function parseHttpOrigin(candidate?: string | null): string | null {
  if (!candidate || typeof candidate !== 'string') {
    return null;
  }

  const trimmed = candidate.trim();
  if (!trimmed) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function getConfiguredSiteOrigin(): string {
  return (
    parseHttpOrigin(env.NEXT_PUBLIC_SITE_URL) ??
    parseHttpOrigin(siteConfig.url) ??
    DEFAULT_SITE_ORIGIN
  );
}

export async function forgotPasswordAction(
  prevState: ForgotPasswordState | null | undefined,
  formData: FormData
): Promise<ForgotPasswordState> {
  const rawEmail = formData.get('email');
  const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';

  if (!email || !email.includes('@')) {
    return {
      ok: false,
      error: 'Please enter a valid email address.',
      message: 'Please enter a valid email address.',
    };
  }

  const origin = getConfiguredSiteOrigin();

  try {
    const supabase = await createServerClient();
    const result = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${origin}/reset-password`,
    });
    if (result?.error) {
      console.error('[forgot-password] resetPasswordForEmail failed');
    }
  } catch (err) {
    // Zero account enumeration: swallow error and log safely without sensitive details
    console.error(
      '[forgot-password] resetPasswordForEmail error:',
      err instanceof Error ? err.message : 'Unexpected error'
    );
  }

  // Zero account enumeration: always return the same confirmation message
  return {
    ok: true,
    message:
      'If an account exists with this email, we have sent instructions to reset your password.',
  };
}
