'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Database } from '@/lib/database.types';
import {
  isValidInviteToken,
  INVALID_OR_EXPIRED_INVITE_MESSAGE,
} from '@/lib/auth/invite-token';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const COULD_NOT_SEND_OTP_MESSAGE =
  'Could not send the 6-digit code. Please try again.';
const INCORRECT_OR_EXPIRED_CODE_MESSAGE =
  'Incorrect or expired code. Please try again.';
const COULD_NOT_ACCEPT_INVITE_MESSAGE =
  'Could not accept this invitation. Please try again.';

const UNUSABLE_INVITE_STATUSES = new Set([
  'accepted',
  'used',
  'claimed',
  'completed',
  'expired',
  'revoked',
  'cancelled',
  'invalid',
]);

interface InvitePeekRecord {
  accepted_at?: string | null;
  status?: string | null;
}

function isUsableInviteRecord(data: unknown): boolean {
  const invite = Array.isArray(data) ? (data[0] ?? null) : data;
  if (!invite || typeof invite !== 'object') {
    return false;
  }

  if (Object.keys(invite).length === 0) {
    return false;
  }

  const record = invite as InvitePeekRecord;

  if (record.accepted_at !== undefined && record.accepted_at !== null && record.accepted_at !== '') {
    return false;
  }

  if (typeof record.status === 'string') {
    const normalizedStatus = record.status.trim().toLowerCase();
    if (UNUSABLE_INVITE_STATUSES.has(normalizedStatus)) {
      return false;
    }
  }

  return true;
}

/**
 * Sends a one-time 6-digit verification code to the invited user's email
 * after verifying that the invitation token exists and has not been used or expired.
 */
export async function sendInviteOtp(
  token: string,
  email: string
): Promise<{ ok: boolean; message: string }> {
  if (!isValidInviteToken(token)) {
    return { ok: false, message: INVALID_OR_EXPIRED_INVITE_MESSAGE };
  }

  const cleanToken = token.toLowerCase();
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

  if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
    return { ok: false, message: 'Please enter a valid email address.' };
  }

  try {
    const adminClient = createAdminClient<Database>();
    const { data, error: rpcError } = await adminClient.rpc(
      'peek_client_invite',
      { p_token: cleanToken }
    );

    if (rpcError || !isUsableInviteRecord(data)) {
      return { ok: false, message: INVALID_OR_EXPIRED_INVITE_MESSAGE };
    }
  } catch {
    return { ok: false, message: INVALID_OR_EXPIRED_INVITE_MESSAGE };
  }

  try {
    const supabase = await createClient<Database>();
    const { error } = await supabase.auth.signInWithOtp({
      email: cleanEmail,
      options: {
        shouldCreateUser: true,
      },
    });

    if (error) {
      return {
        ok: false,
        message: COULD_NOT_SEND_OTP_MESSAGE,
      };
    }
  } catch {
    return {
      ok: false,
      message: COULD_NOT_SEND_OTP_MESSAGE,
    };
  }

  return { ok: true, message: 'We sent a 6-digit code to your email.' };
}

/**
 * Verifies the 6-digit OTP, accepts the client invitation via RPC, and redirects to /portal.
 */
export async function verifyAndAcceptInvite(
  token: string,
  email: string,
  otp: string
): Promise<{ ok: boolean; message: string } | never> {
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const cleanOtp = typeof otp === 'string' ? otp.trim() : '';

  if (!token || !cleanEmail || !cleanOtp) {
    return { ok: false, message: 'Token, email, and 6-digit code are required.' };
  }

  if (!isValidInviteToken(token)) {
    return { ok: false, message: INVALID_OR_EXPIRED_INVITE_MESSAGE };
  }

  if (!EMAIL_REGEX.test(cleanEmail)) {
    return { ok: false, message: 'Please enter a valid email address.' };
  }

  const cleanToken = token.toLowerCase();
  let supabase: Awaited<ReturnType<typeof createClient<Database>>>;

  try {
    supabase = await createClient<Database>();

    const { error: otpError } = await supabase.auth.verifyOtp({
      email: cleanEmail,
      token: cleanOtp,
      type: 'email',
    });

    if (otpError) {
      return {
        ok: false,
        message: INCORRECT_OR_EXPIRED_CODE_MESSAGE,
      };
    }
  } catch {
    return {
      ok: false,
      message: INCORRECT_OR_EXPIRED_CODE_MESSAGE,
    };
  }

  try {
    const { error: rpcError } = await supabase.rpc('accept_client_invite', {
      p_token: cleanToken,
    });

    if (rpcError) {
      const rpcMsg = (rpcError.message || '').toLowerCase();
      if (
        rpcMsg.includes('invalid') ||
        rpcMsg.includes('expired') ||
        rpcMsg.includes('accepted') ||
        rpcMsg.includes('used') ||
        rpcMsg.includes('invite') ||
        rpcMsg.includes('token')
      ) {
        return {
          ok: false,
          message: INVALID_OR_EXPIRED_INVITE_MESSAGE,
        };
      }

      return {
        ok: false,
        message: COULD_NOT_ACCEPT_INVITE_MESSAGE,
      };
    }
  } catch {
    return {
      ok: false,
      message: COULD_NOT_ACCEPT_INVITE_MESSAGE,
    };
  }

  redirect('/portal');
}

/**
 * Form action wrapper for Step 1: Send OTP.
 */
export async function sendInviteOtpAction(formData: FormData): Promise<void> {
  const rawToken = formData.get('token');
  const rawEmail = formData.get('email');
  const token = typeof rawToken === 'string' ? rawToken : '';
  const email = typeof rawEmail === 'string' ? rawEmail : '';

  if (!isValidInviteToken(token)) {
    redirect('/login');
  }

  const cleanToken = token.toLowerCase();
  const cleanEmail = email.trim().toLowerCase();

  if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
    redirect(
      `/invite/${cleanToken}?error=${encodeURIComponent('Please enter a valid email address.')}`
    );
  }

  const result = await sendInviteOtp(cleanToken, cleanEmail);

  if (!result.ok) {
    redirect(`/invite/${cleanToken}?error=${encodeURIComponent(result.message)}`);
  }

  redirect(
    `/invite/${cleanToken}?step=2&email=${encodeURIComponent(cleanEmail)}&message=${encodeURIComponent(result.message)}`
  );
}

/**
 * Form action wrapper for Step 2: Verify & Accept Invite.
 */
export async function verifyAndAcceptInviteAction(formData: FormData): Promise<void> {
  const rawToken = formData.get('token');
  const rawEmail = formData.get('email');
  const rawOtp = formData.get('otp');

  const token = typeof rawToken === 'string' ? rawToken : '';
  const email = typeof rawEmail === 'string' ? rawEmail : '';
  const otp = typeof rawOtp === 'string' ? rawOtp : '';

  if (!isValidInviteToken(token)) {
    redirect('/login');
  }

  const cleanToken = token.toLowerCase();
  const cleanEmail = email.trim().toLowerCase();
  const cleanOtp = otp.trim();

  if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
    redirect(
      `/invite/${cleanToken}?error=${encodeURIComponent('Please enter a valid email address.')}`
    );
  }

  if (!cleanOtp || !/^\d{6}$/.test(cleanOtp)) {
    redirect(
      `/invite/${cleanToken}?step=2&email=${encodeURIComponent(cleanEmail)}&error=${encodeURIComponent('Please enter a 6-digit code.')}`
    );
  }

  const result = await verifyAndAcceptInvite(cleanToken, cleanEmail, cleanOtp);

  if (result && !result.ok) {
    redirect(
      `/invite/${cleanToken}?step=2&email=${encodeURIComponent(cleanEmail)}&error=${encodeURIComponent(result.message)}`
    );
  }
}
