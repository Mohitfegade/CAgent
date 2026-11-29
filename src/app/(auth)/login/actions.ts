'use server';

import { redirect } from 'next/navigation';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createServerClient } from '@/lib/supabase/server';
import { getValidRedirect } from '@/lib/auth/redirect';
import { rateLimitAuthAction, formatRateLimitError } from '@/lib/auth/rate-limit';

export interface AuthActionState {
  ok: boolean;
  message?: string;
  field?: string;
  codeSent?: boolean;
  email?: string;
}

/**
 * Resolves destination home route based on user membership:
 * - Validated `next` path if supplied
 * - `/app` if user is a member of an active CA firm
 * - `/portal` if user is an active client owner
 * - Fallback to `/no-access`
 */
export async function resolveDestination(
  supabase: SupabaseClient,
  userId: string,
  nextParam?: string | null
): Promise<string> {
  const validRedirect = getValidRedirect(nextParam);
  if (validRedirect) {
    return validRedirect;
  }

  try {
    const { data: firmMember } = await supabase
      .from('firm_members')
      .select('id')
      .eq('user_id', userId)
      .is('deleted_at', null)
      .limit(1)
      .maybeSingle();

    if (firmMember) {
      return '/app';
    }

    const { data: clientAccess } = await supabase
      .from('client_access')
      .select('id, role')
      .eq('user_id', userId)
      .is('deleted_at', null)
      .limit(1)
      .maybeSingle();

    if (clientAccess && (clientAccess as { role?: string }).role === 'owner') {
      return '/portal';
    }
  } catch (err) {
    console.error('Error resolving destination route:', err);
  }

  return '/no-access';
}

/**
 * Password login server action.
 * Zero account enumeration: invalid credentials always produce a neutral error message.
 * Rate limited to mitigate brute force attacks.
 */
export async function loginWithPassword(
  prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const email = formData.get('email')?.toString().trim().toLowerCase() ?? '';
  const password = formData.get('password')?.toString() ?? '';
  const next = formData.get('next')?.toString() ?? '';

  const rateLimit = await rateLimitAuthAction('login', email);
  if (!rateLimit.allowed) {
    return {
      ok: false,
      message: formatRateLimitError(rateLimit.retryAfterSeconds),
    };
  }

  if (!email || !password) {
    return {
      ok: false,
      message: 'Incorrect email or password. Please try again.',
    };
  }

  let destination = '/no-access';

  try {
    const supabase = await createServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error || !data.user) {
      return {
        ok: false,
        message: 'Incorrect email or password. Please try again.',
      };
    }

    destination = await resolveDestination(supabase, data.user.id, next);
  } catch {
    return {
      ok: false,
      message: 'Incorrect email or password. Please try again.',
    };
  }

  redirect(destination);
}

/**
 * Magic code / OTP login request action.
 * Zero account enumeration: always returns neutral success message regardless of existence.
 * Rate limited to prevent OTP mail spam.
 */
export async function sendLoginOtp(
  prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const email = formData.get('email')?.toString().trim().toLowerCase() ?? '';

  const rateLimit = await rateLimitAuthAction('otp-send', email);
  if (!rateLimit.allowed) {
    return {
      ok: false,
      email,
      message: formatRateLimitError(rateLimit.retryAfterSeconds),
    };
  }

  if (!email || !email.includes('@')) {
    return {
      ok: false,
      email,
      message: 'Please enter a valid email address.',
    };
  }

  try {
    const supabase = await createServerClient();
    await supabase.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: false,
      },
    });
  } catch (err) {
    console.error('sendLoginOtp error:', err);
  }

  return {
    ok: true,
    codeSent: true,
    email,
    message: 'If an account exists for this email, a 6-digit code has been sent.',
  };
}

/**
 * Magic code / OTP verification action.
 * Validates the one-time code and redirects to destination upon success.
 * Rate limited to mitigate brute force token guessing.
 */
export async function verifyLoginOtp(
  prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const email = formData.get('email')?.toString().trim().toLowerCase() ?? '';
  const rawCode = (formData.get('code') ?? formData.get('token'))?.toString() ?? '';
  const token = rawCode.trim().replace(/\s+/g, '');
  const next = formData.get('next')?.toString() ?? '';

  const rateLimit = await rateLimitAuthAction('otp-verify', email);
  if (!rateLimit.allowed) {
    return {
      ok: false,
      codeSent: true,
      email,
      message: formatRateLimitError(rateLimit.retryAfterSeconds),
    };
  }

  if (!email || !token) {
    return {
      ok: false,
      codeSent: true,
      email,
      message: 'Please enter the 6-digit code sent to your email.',
    };
  }

  let destination = '/no-access';

  try {
    const supabase = await createServerClient();
    const { data, error } = await supabase.auth.verifyOtp({
      email,
      token,
      type: 'email',
    });

    if (error || !data.user) {
      return {
        ok: false,
        codeSent: true,
        email,
        message: 'Incorrect or expired code. Please try again.',
      };
    }

    destination = await resolveDestination(supabase, data.user.id, next);
  } catch {
    return {
      ok: false,
      codeSent: true,
      email,
      message: 'Incorrect or expired code. Please try again.',
    };
  }

  redirect(destination);
}

/**
 * Logout server action.
 * Signs out the current session and redirects to /login.
 */
export async function logoutAction(): Promise<void> {
  const supabase = await createServerClient();
  await supabase.auth.signOut();
  redirect('/login');
}
