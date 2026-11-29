import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('server-only', () => ({}));

const mockRedirect = vi.fn((url: string) => {
  const error = new Error(`NEXT_REDIRECT: ${url}`) as Error & { digest?: string };
  error.digest = `NEXT_REDIRECT;replace;${url};307;;`;
  throw error;
});

vi.mock('next/navigation', () => ({
  redirect: (url: string) => mockRedirect(url),
}));

const mockAdminClient = {
  rpc: vi.fn(),
};

const mockCreateAdminClient = vi.fn(() => mockAdminClient);

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => mockCreateAdminClient(),
}));

const mockSupabase = {
  auth: {
    signInWithOtp: vi.fn(),
    verifyOtp: vi.fn(),
  },
  rpc: vi.fn(),
};

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(() => Promise.resolve(mockSupabase)),
  createServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

import {
  sendInviteOtp,
  verifyAndAcceptInvite,
  sendInviteOtpAction,
  verifyAndAcceptInviteAction,
} from '../actions';
import { INVALID_OR_EXPIRED_INVITE_MESSAGE } from '@/lib/auth/invite-token';

const VALID_TOKEN = 'a'.repeat(64);
const UPPERCASE_TOKEN = 'A'.repeat(32) + 'B'.repeat(32);
const VALID_EMAIL = 'owner@ganeshstationery.in';
const VALID_OTP = '123456';

function createFormData(entries: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    formData.append(key, value);
  }
  return formData;
}

describe('Invite Actions (src/app/(auth)/invite/[token]/actions.ts)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateAdminClient.mockImplementation(() => mockAdminClient);
  });

  describe('sendInviteOtp', () => {
    it.each([
      '',
      'short-token',
      '../evil',
      '../../etc/passwd',
      'g'.repeat(64),
      'a'.repeat(63),
      'a'.repeat(65),
      `${'a'.repeat(64)}\r\n`,
    ])('rejects malformed token %j without any DB or auth calls', async (badToken) => {
      const result = await sendInviteOtp(badToken, VALID_EMAIL);

      expect(result).toEqual({
        ok: false,
        message: INVALID_OR_EXPIRED_INVITE_MESSAGE,
      });
      expect(mockCreateAdminClient).not.toHaveBeenCalled();
      expect(mockAdminClient.rpc).not.toHaveBeenCalled();
      expect(mockSupabase.auth.signInWithOtp).not.toHaveBeenCalled();
    });

    it.each([
      '',
      'invalid-email',
      'missing-domain@',
      '@missing-local.in',
      'user name@shop.in',
      'no-tld@localhost',
    ])('rejects invalid email %j without DB or OTP calls', async (badEmail) => {
      const result = await sendInviteOtp(VALID_TOKEN, badEmail);

      expect(result).toEqual({
        ok: false,
        message: 'Please enter a valid email address.',
      });
      expect(mockCreateAdminClient).not.toHaveBeenCalled();
      expect(mockAdminClient.rpc).not.toHaveBeenCalled();
      expect(mockSupabase.auth.signInWithOtp).not.toHaveBeenCalled();
    });

    it('calls admin peek_client_invite BEFORE signInWithOtp and normalizes token/email', async () => {
      mockAdminClient.rpc.mockResolvedValueOnce({
        data: { firm_name: 'Verma & Co', client_name: 'Ganesh Stationery' },
        error: null,
      });
      mockSupabase.auth.signInWithOtp.mockResolvedValueOnce({
        data: {},
        error: null,
      });

      const result = await sendInviteOtp(UPPERCASE_TOKEN, '  Owner@GaneshStationery.IN  ');

      expect(result).toEqual({
        ok: true,
        message: 'We sent a 6-digit code to your email.',
      });
      expect(mockAdminClient.rpc).toHaveBeenCalledWith('peek_client_invite', {
        p_token: UPPERCASE_TOKEN.toLowerCase(),
      });
      expect(mockSupabase.auth.signInWithOtp).toHaveBeenCalledWith({
        email: VALID_EMAIL,
        options: { shouldCreateUser: true },
      });

      const peekCallOrder = mockAdminClient.rpc.mock.invocationCallOrder[0];
      const otpCallOrder = mockSupabase.auth.signInWithOtp.mock.invocationCallOrder[0];
      expect(peekCallOrder).toBeLessThan(otpCallOrder);
    });

    it('accepts array-wrapped valid invite record from peek_client_invite', async () => {
      mockAdminClient.rpc.mockResolvedValueOnce({
        data: [{ firm_name: 'Verma & Co', client_name: 'Ganesh Stationery', accepted_at: null }],
        error: null,
      });
      mockSupabase.auth.signInWithOtp.mockResolvedValueOnce({
        data: {},
        error: null,
      });

      const result = await sendInviteOtp(VALID_TOKEN, VALID_EMAIL);

      expect(result).toEqual({
        ok: true,
        message: 'We sent a 6-digit code to your email.',
      });
      expect(mockSupabase.auth.signInWithOtp).toHaveBeenCalledTimes(1);
    });

    it.each([
      { label: 'null', data: null },
      { label: 'empty array', data: [] },
      { label: 'empty object', data: {} },
      { label: 'accepted_at populated', data: { firm_name: 'Verma', accepted_at: '2026-11-01T10:00:00Z' } },
      { label: 'status accepted', data: { firm_name: 'Verma', status: 'accepted' } },
      { label: 'status expired', data: { firm_name: 'Verma', status: 'expired' } },
      { label: 'status revoked', data: { firm_name: 'Verma', status: 'revoked' } },
    ])('does NOT call signInWithOtp when peek_client_invite returns $label', async ({ data }) => {
      mockAdminClient.rpc.mockResolvedValueOnce({ data, error: null });

      const result = await sendInviteOtp(VALID_TOKEN, VALID_EMAIL);

      expect(result).toEqual({
        ok: false,
        message: INVALID_OR_EXPIRED_INVITE_MESSAGE,
      });
      expect(mockSupabase.auth.signInWithOtp).not.toHaveBeenCalled();
    });

    it('does NOT call signInWithOtp when peek_client_invite returns an RPC error and never leaks error.message', async () => {
      const rawDbError = 'permission denied for function peek_client_invite (SQLSTATE 42501)';
      mockAdminClient.rpc.mockResolvedValueOnce({
        data: null,
        error: { message: rawDbError },
      });

      const result = await sendInviteOtp(VALID_TOKEN, VALID_EMAIL);

      expect(result).toEqual({
        ok: false,
        message: INVALID_OR_EXPIRED_INVITE_MESSAGE,
      });
      expect(result.message).not.toContain('permission denied');
      expect(result.message).not.toContain('SQLSTATE');
      expect(mockSupabase.auth.signInWithOtp).not.toHaveBeenCalled();
    });

    it('does NOT call signInWithOtp when peek_client_invite throws', async () => {
      mockAdminClient.rpc.mockRejectedValueOnce(new Error('ECONNREFUSED 127.0.0.1:54321'));

      const result = await sendInviteOtp(VALID_TOKEN, VALID_EMAIL);

      expect(result).toEqual({
        ok: false,
        message: INVALID_OR_EXPIRED_INVITE_MESSAGE,
      });
      expect(result.message).not.toContain('ECONNREFUSED');
      expect(mockSupabase.auth.signInWithOtp).not.toHaveBeenCalled();
    });

    it('does NOT call signInWithOtp when createAdminClient throws (e.g. missing SUPABASE_SERVICE_ROLE_KEY)', async () => {
      mockCreateAdminClient.mockImplementationOnce(() => {
        throw new Error('[admin] SUPABASE_SERVICE_ROLE_KEY is required');
      });

      const result = await sendInviteOtp(VALID_TOKEN, VALID_EMAIL);

      expect(result).toEqual({
        ok: false,
        message: INVALID_OR_EXPIRED_INVITE_MESSAGE,
      });
      expect(result.message).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
      expect(mockSupabase.auth.signInWithOtp).not.toHaveBeenCalled();
    });

    it('returns neutral plain-English message when signInWithOtp fails with raw Supabase error', async () => {
      mockAdminClient.rpc.mockResolvedValueOnce({
        data: { firm_name: 'Verma & Co', client_name: 'Ganesh Stationery' },
        error: null,
      });
      mockSupabase.auth.signInWithOtp.mockResolvedValueOnce({
        data: null,
        error: { message: 'SMTP 535 auth failure on relay.internal:587; rate limit exceeded' },
      });

      const result = await sendInviteOtp(VALID_TOKEN, VALID_EMAIL);

      expect(result).toEqual({
        ok: false,
        message: 'Could not send the 6-digit code. Please try again.',
      });
      expect(result.message).not.toContain('SMTP');
      expect(result.message).not.toContain('rate limit');
    });

    it('returns neutral plain-English message when signInWithOtp throws', async () => {
      mockAdminClient.rpc.mockResolvedValueOnce({
        data: { firm_name: 'Verma & Co', client_name: 'Ganesh Stationery' },
        error: null,
      });
      mockSupabase.auth.signInWithOtp.mockRejectedValueOnce(
        new Error('fetch failed: getaddrinfo ENOTFOUND auth.supabase.co')
      );

      const result = await sendInviteOtp(VALID_TOKEN, VALID_EMAIL);

      expect(result).toEqual({
        ok: false,
        message: 'Could not send the 6-digit code. Please try again.',
      });
      expect(result.message).not.toContain('ENOTFOUND');
    });
  });

  describe('verifyAndAcceptInvite', () => {
    it('verifies OTP, calls accept_client_invite with lowercase token, and redirects to /portal', async () => {
      mockSupabase.auth.verifyOtp.mockResolvedValueOnce({
        data: { user: { id: 'user-1', email: VALID_EMAIL } },
        error: null,
      });
      mockSupabase.rpc.mockResolvedValueOnce({
        data: 'client-1',
        error: null,
      });

      await expect(
        verifyAndAcceptInvite(UPPERCASE_TOKEN, ` ${VALID_EMAIL} `, ` ${VALID_OTP} `)
      ).rejects.toThrow('NEXT_REDIRECT: /portal');

      expect(mockSupabase.auth.verifyOtp).toHaveBeenCalledWith({
        email: VALID_EMAIL,
        token: VALID_OTP,
        type: 'email',
      });
      expect(mockSupabase.rpc).toHaveBeenCalledWith('accept_client_invite', {
        p_token: UPPERCASE_TOKEN.toLowerCase(),
      });
      expect(mockRedirect).toHaveBeenCalledWith('/portal');
    });

    it('returns neutral plain-English message when verifyOtp returns raw Supabase error', async () => {
      mockSupabase.auth.verifyOtp.mockResolvedValueOnce({
        data: { user: null },
        error: { message: 'Token has expired or is invalid [code=otp_expired]' },
      });

      const result = await verifyAndAcceptInvite(VALID_TOKEN, VALID_EMAIL, VALID_OTP);

      expect(result).toEqual({
        ok: false,
        message: 'Incorrect or expired code. Please try again.',
      });
      expect(result.message).not.toContain('otp_expired');
      expect(mockSupabase.rpc).not.toHaveBeenCalled();
      expect(mockRedirect).not.toHaveBeenCalled();
    });

    it('returns neutral plain-English message when verifyOtp throws', async () => {
      mockSupabase.auth.verifyOtp.mockRejectedValueOnce(
        new Error('AuthRetryableFetchError: Upstream 502 Bad Gateway')
      );

      const result = await verifyAndAcceptInvite(VALID_TOKEN, VALID_EMAIL, VALID_OTP);

      expect(result).toEqual({
        ok: false,
        message: 'Incorrect or expired code. Please try again.',
      });
      expect(result.message).not.toContain('502');
      expect(mockSupabase.rpc).not.toHaveBeenCalled();
    });

    it('returns INVALID_OR_EXPIRED_INVITE_MESSAGE when accept_client_invite reports invalid/expired/accepted invite', async () => {
      mockSupabase.auth.verifyOtp.mockResolvedValueOnce({
        data: { user: { id: 'user-1', email: VALID_EMAIL } },
        error: null,
      });
      mockSupabase.rpc.mockResolvedValueOnce({
        data: null,
        error: { message: 'Invalid or expired invite token (SQLSTATE P0001)' },
      });

      const result = await verifyAndAcceptInvite(VALID_TOKEN, VALID_EMAIL, VALID_OTP);

      expect(result).toEqual({
        ok: false,
        message: INVALID_OR_EXPIRED_INVITE_MESSAGE,
      });
      expect(result.message).not.toContain('SQLSTATE');
      expect(mockRedirect).not.toHaveBeenCalled();
    });

    it('returns neutral plain-English message when accept_client_invite returns raw DB error', async () => {
      mockSupabase.auth.verifyOtp.mockResolvedValueOnce({
        data: { user: { id: 'user-1', email: VALID_EMAIL } },
        error: null,
      });
      mockSupabase.rpc.mockResolvedValueOnce({
        data: null,
        error: { message: 'permission denied for relation client_access (42501)' },
      });

      const result = await verifyAndAcceptInvite(VALID_TOKEN, VALID_EMAIL, VALID_OTP);

      expect(result).toEqual({
        ok: false,
        message: 'Could not accept this invitation. Please try again.',
      });
      expect(result.message).not.toContain('client_access');
      expect(result.message).not.toContain('42501');
      expect(mockRedirect).not.toHaveBeenCalled();
    });

    it('returns neutral plain-English message when accept_client_invite throws', async () => {
      mockSupabase.auth.verifyOtp.mockResolvedValueOnce({
        data: { user: { id: 'user-1', email: VALID_EMAIL } },
        error: null,
      });
      mockSupabase.rpc.mockRejectedValueOnce(new Error('socket hang up'));

      const result = await verifyAndAcceptInvite(VALID_TOKEN, VALID_EMAIL, VALID_OTP);

      expect(result).toEqual({
        ok: false,
        message: 'Could not accept this invitation. Please try again.',
      });
      expect(result.message).not.toContain('socket hang up');
      expect(mockRedirect).not.toHaveBeenCalled();
    });
  });

  describe('Form action wrappers', () => {
    it('sendInviteOtpAction redirects to /login on malformed token', async () => {
      const fd = createFormData({ token: '../evil', email: VALID_EMAIL });

      await expect(sendInviteOtpAction(fd)).rejects.toThrow('NEXT_REDIRECT: /login');
      expect(mockAdminClient.rpc).not.toHaveBeenCalled();
      expect(mockSupabase.auth.signInWithOtp).not.toHaveBeenCalled();
    });

    it('sendInviteOtpAction redirects with normalized lowercase token when peek fails', async () => {
      mockAdminClient.rpc.mockResolvedValueOnce({ data: null, error: null });
      const fd = createFormData({ token: UPPERCASE_TOKEN, email: VALID_EMAIL });

      const expectedUrl = `/invite/${UPPERCASE_TOKEN.toLowerCase()}?error=${encodeURIComponent(
        INVALID_OR_EXPIRED_INVITE_MESSAGE
      )}`;

      await expect(sendInviteOtpAction(fd)).rejects.toThrow(`NEXT_REDIRECT: ${expectedUrl}`);
      expect(mockSupabase.auth.signInWithOtp).not.toHaveBeenCalled();
    });

    it('verifyAndAcceptInviteAction rejects non-6-digit OTP and redirects with clean token', async () => {
      const fd = createFormData({
        token: UPPERCASE_TOKEN,
        email: VALID_EMAIL,
        otp: '12ab56',
      });

      const expectedUrl = `/invite/${UPPERCASE_TOKEN.toLowerCase()}?step=2&email=${encodeURIComponent(
        VALID_EMAIL
      )}&error=${encodeURIComponent('Please enter a 6-digit code.')}`;

      await expect(verifyAndAcceptInviteAction(fd)).rejects.toThrow(
        `NEXT_REDIRECT: ${expectedUrl}`
      );
      expect(mockSupabase.auth.verifyOtp).not.toHaveBeenCalled();
    });
  });
});
