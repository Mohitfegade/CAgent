import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

const {
  mockRedirect,
  mockHeaders,
  mockEnv,
  mockSiteConfig,
  mockSupabase,
  mockAdminClient,
  mockCreateAdminClient,
} = vi.hoisted(() => {
  const mockRedirect = vi.fn((url: string) => {
    const error = new Error(`NEXT_REDIRECT: ${url}`) as Error & { digest?: string };
    error.digest = `NEXT_REDIRECT;replace;${url};307;;`;
    throw error;
  });

  const mockHeaders = vi.fn();

  const mockEnv = {
    NEXT_PUBLIC_SITE_URL: 'https://app.gstsaathi.in' as string | undefined,
    NEXT_PUBLIC_SUPABASE_URL: 'https://placeholder-project.supabase.co',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'placeholder-anon-key',
    SUPABASE_SERVICE_ROLE_KEY: 'placeholder-service-key',
    NODE_ENV: 'test',
    isDemoMode: false,
  };

  const mockSiteConfig = {
    url: 'https://gstsaathi.in',
  };

  const mockSupabase = {
    auth: {
      resetPasswordForEmail: vi.fn(),
      signUp: vi.fn(),
      signInWithPassword: vi.fn(),
      verifyOtp: vi.fn(),
      signOut: vi.fn(),
    },
    rpc: vi.fn(),
    from: vi.fn(),
  };

  const mockAdminClient = {
    from: vi.fn(),
  };

  const mockCreateAdminClient = vi.fn(() => mockAdminClient);

  return {
    mockRedirect,
    mockHeaders,
    mockEnv,
    mockSiteConfig,
    mockSupabase,
    mockAdminClient,
    mockCreateAdminClient,
  };
});

vi.mock('next/navigation', () => ({
  redirect: (url: string) => mockRedirect(url),
}));

vi.mock('next/headers', () => ({
  headers: () => mockHeaders(),
}));

vi.mock('@/lib/env', () => ({
  env: mockEnv,
  isDemoMode: false,
  checkIsDemoMode: () => false,
  getEnv: () => mockEnv,
}));

vi.mock('@/config/site', () => ({
  siteConfig: mockSiteConfig,
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: vi.fn(() => Promise.resolve(mockSupabase)),
  createClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: mockCreateAdminClient,
}));

import { forgotPasswordAction } from '../forgot-password/actions';
import { signUpAction } from '../signup/actions';
import {
  loginWithPassword,
  verifyLoginOtp,
  resolveDestination,
} from '../login/actions';

function createFormData(entries: Record<string, string | undefined | null>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    if (value !== undefined && value !== null) {
      formData.append(key, value);
    }
  }
  return formData;
}

function createMembershipSupabase(options: {
  firmMember?: { id: string } | null;
  clientAccess?: { id: string; role: 'owner' | 'staff' } | null;
  throwOnQuery?: boolean;
}) {
  return {
    from: vi.fn((table: string) => {
      const chain = {
        select: vi.fn(() => chain),
        eq: vi.fn(() => chain),
        is: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        maybeSingle: vi.fn(async () => {
          if (options.throwOnQuery) {
            throw new Error('Database connection failed');
          }
          if (table === 'firm_members') {
            return { data: options.firmMember ?? null, error: null };
          }
          if (table === 'client_access') {
            return { data: options.clientAccess ?? null, error: null };
          }
          return { data: null, error: null };
        }),
      };
      return chain;
    }),
  };
}

describe('Auth Server Actions Security & Behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEnv.NEXT_PUBLIC_SITE_URL = 'https://app.gstsaathi.in';
    mockSiteConfig.url = 'https://gstsaathi.in';
    mockCreateAdminClient.mockImplementation(() => mockAdminClient);
  });

  describe('forgotPasswordAction', () => {
    it('ignores spoofed request headers and derives redirectTo from validated NEXT_PUBLIC_SITE_URL', async () => {
      mockHeaders.mockResolvedValue(
        new Headers({
          origin: 'https://evil-phish.example',
          host: 'evil-phish.example',
          'x-forwarded-host': 'evil-phish.example',
          'x-forwarded-proto': 'http',
        })
      );
      mockSupabase.auth.resetPasswordForEmail.mockResolvedValueOnce({
        data: {},
        error: null,
      });

      const formData = createFormData({ email: 'CA.Sharma@Example.com ' });
      const result = await forgotPasswordAction(null, formData);

      expect(mockHeaders).not.toHaveBeenCalled();
      expect(mockSupabase.auth.resetPasswordForEmail).toHaveBeenCalledWith(
        'ca.sharma@example.com',
        {
          redirectTo: 'https://app.gstsaathi.in/reset-password',
        }
      );
      expect(result).toEqual({
        ok: true,
        message:
          'If an account exists with this email, we have sent instructions to reset your password.',
      });
    });

    it('normalizes path/trailing slash in NEXT_PUBLIC_SITE_URL to origin', async () => {
      mockEnv.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000/some/path/';
      mockSupabase.auth.resetPasswordForEmail.mockResolvedValueOnce({
        data: {},
        error: null,
      });

      const result = await forgotPasswordAction(
        null,
        createFormData({ email: 'user@example.com' })
      );

      expect(mockSupabase.auth.resetPasswordForEmail).toHaveBeenCalledWith(
        'user@example.com',
        {
          redirectTo: 'http://localhost:3000/reset-password',
        }
      );
      expect(result.ok).toBe(true);
    });

    it('falls back to siteConfig.url when NEXT_PUBLIC_SITE_URL is unset or invalid', async () => {
      mockEnv.NEXT_PUBLIC_SITE_URL = undefined;
      mockSiteConfig.url = 'https://gstsaathi.in/';
      mockSupabase.auth.resetPasswordForEmail.mockResolvedValue({
        data: {},
        error: null,
      });

      await forgotPasswordAction(null, createFormData({ email: 'a@example.com' }));
      expect(mockSupabase.auth.resetPasswordForEmail).toHaveBeenLastCalledWith(
        'a@example.com',
        { redirectTo: 'https://gstsaathi.in/reset-password' }
      );

      // Rejects non-http(s) scheme or malformed URL in NEXT_PUBLIC_SITE_URL
      mockEnv.NEXT_PUBLIC_SITE_URL = 'javascript:alert(1)';
      await forgotPasswordAction(null, createFormData({ email: 'b@example.com' }));
      expect(mockSupabase.auth.resetPasswordForEmail).toHaveBeenLastCalledWith(
        'b@example.com',
        { redirectTo: 'https://gstsaathi.in/reset-password' }
      );

      mockEnv.NEXT_PUBLIC_SITE_URL = 'ftp://invalid.gstsaathi.in';
      await forgotPasswordAction(null, createFormData({ email: 'c@example.com' }));
      expect(mockSupabase.auth.resetPasswordForEmail).toHaveBeenLastCalledWith(
        'c@example.com',
        { redirectTo: 'https://gstsaathi.in/reset-password' }
      );
    });

    it('preserves zero-enumeration response and avoids leaking email in logs when Supabase fails', async () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockSupabase.auth.resetPasswordForEmail.mockRejectedValueOnce(
        new Error('SMTP gateway timeout')
      );

      const result = await forgotPasswordAction(
        null,
        createFormData({ email: 'secret.user@example.com' })
      );

      expect(result).toEqual({
        ok: true,
        message:
          'If an account exists with this email, we have sent instructions to reset your password.',
      });
      const loggedText = consoleErrorSpy.mock.calls.flat().join(' ');
      expect(loggedText).not.toContain('secret.user@example.com');
      consoleErrorSpy.mockRestore();
    });

    it('rejects invalid email input before calling Supabase', async () => {
      const result = await forgotPasswordAction(
        null,
        createFormData({ email: 'invalid-email' })
      );

      expect(result).toEqual({
        ok: false,
        error: 'Please enter a valid email address.',
        message: 'Please enter a valid email address.',
      });
      expect(mockSupabase.auth.resetPasswordForEmail).not.toHaveBeenCalled();
    });
  });

  describe('signUpAction', () => {
    const validSignupFields = {
      name: 'CA Priya Sharma',
      email: 'priya@taxfirm.in',
      password: 'UltraSecurePassword123',
      firmName: 'Sharma & Co',
      agreeTerms: 'on',
    };

    it('returns neutral plain-English error when auth signup fails (never leaks "User already registered")', async () => {
      mockSupabase.auth.signUp.mockResolvedValueOnce({
        data: { user: null, session: null },
        error: { message: 'User already registered' },
      });

      const result = await signUpAction(null, createFormData(validSignupFields));

      expect(result).toEqual({
        ok: false,
        message: 'Unable to create account right now. Please check your details and try again.',
      });
      if (!result.ok) {
        expect(result.message).not.toContain('User already registered');
      }
      expect(mockSupabase.rpc).not.toHaveBeenCalled();
      expect(mockCreateAdminClient).not.toHaveBeenCalled();
      expect(mockRedirect).not.toHaveBeenCalled();
    });

    it('blocks admin client fallback when authData.session is missing (unverified/email-confirmation signup)', async () => {
      mockSupabase.auth.signUp.mockResolvedValueOnce({
        data: {
          user: { id: 'usr-unverified-1', email: 'priya@taxfirm.in' },
          session: null,
        },
        error: null,
      });

      mockSupabase.rpc.mockResolvedValueOnce({
        data: null,
        error: { message: 'RPC execution failed: auth.uid() is null' },
      });

      const result = await signUpAction(null, createFormData(validSignupFields));

      expect(mockCreateAdminClient).not.toHaveBeenCalled();
      expect(mockAdminClient.from).not.toHaveBeenCalled();
      expect(result).toEqual({
        ok: false,
        message: 'Unable to finish firm setup. Please try again in a moment.',
      });
      if (!result.ok) {
        expect(result.message).not.toContain('RPC execution failed');
      }
      expect(mockRedirect).not.toHaveBeenCalled();
    });

    it('returns neutral plain-English error if RPC and session-gated admin fallback both fail', async () => {
      mockSupabase.auth.signUp.mockResolvedValueOnce({
        data: {
          user: { id: 'usr-verified-1', email: 'priya@taxfirm.in' },
          session: { access_token: 'valid-session-token' },
        },
        error: null,
      });

      mockSupabase.rpc.mockResolvedValueOnce({
        data: null,
        error: { message: 'RPC execution failed' },
      });

      mockCreateAdminClient.mockImplementationOnce(() => {
        throw new Error('SUPABASE_SERVICE_ROLE_KEY is missing');
      });

      const result = await signUpAction(null, createFormData(validSignupFields));

      expect(mockCreateAdminClient).toHaveBeenCalledTimes(1);
      expect(result).toEqual({
        ok: false,
        message: 'Unable to finish firm setup. Please try again in a moment.',
      });
      if (!result.ok) {
        expect(result.message).not.toContain('RPC execution failed');
        expect(result.message).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
      }
      expect(mockRedirect).not.toHaveBeenCalled();
    });

    it('allows admin client fallback when authData.session is present and redirects to /app', async () => {
      mockSupabase.auth.signUp.mockResolvedValueOnce({
        data: {
          user: { id: 'usr-verified-2', email: 'priya@taxfirm.in' },
          session: { access_token: 'valid-session-token' },
        },
        error: null,
      });

      mockSupabase.rpc.mockResolvedValueOnce({
        data: null,
        error: { message: 'function create_firm_with_admin does not exist' },
      });

      const mockSingle = vi.fn().mockResolvedValue({
        data: { id: 'firm-uuid-fallback' },
        error: null,
      });
      const mockSelect = vi.fn().mockReturnValue({ single: mockSingle });
      const mockInsertFirm = vi.fn().mockReturnValue({ select: mockSelect });
      const mockInsertMember = vi.fn().mockResolvedValue({ data: null, error: null });

      mockAdminClient.from.mockImplementation((table: string) => {
        if (table === 'firms') return { insert: mockInsertFirm };
        if (table === 'firm_members') return { insert: mockInsertMember };
        return {};
      });

      await expect(
        signUpAction(null, createFormData(validSignupFields))
      ).rejects.toThrow('NEXT_REDIRECT: /app');

      expect(mockCreateAdminClient).toHaveBeenCalledTimes(1);
      expect(mockInsertFirm).toHaveBeenCalledWith({
        name: 'Sharma & Co',
        created_by: 'usr-verified-2',
      });
      expect(mockInsertMember).toHaveBeenCalledWith({
        firm_id: 'firm-uuid-fallback',
        user_id: 'usr-verified-2',
        role: 'admin',
      });
      expect(mockRedirect).toHaveBeenCalledWith('/app');
    });
  });

  describe('resolveDestination', () => {
    it('returns validated safe relative next path when provided', async () => {
      const client = createMembershipSupabase({});
      const dest = await resolveDestination(
        client as unknown as SupabaseClient,
        'usr-1',
        '  /app/clients/123?tab=bills#latest  '
      );

      expect(dest).toBe('/app/clients/123?tab=bills#latest');
      expect(client.from).not.toHaveBeenCalled();
    });

    it('rejects open-redirect payloads and falls back to membership resolution', async () => {
      const unaffiliatedClient = createMembershipSupabase({});

      expect(
        await resolveDestination(
          unaffiliatedClient as unknown as SupabaseClient,
          'usr-1',
          'https://evil.com'
        )
      ).toBe('/no-access');

      expect(
        await resolveDestination(
          unaffiliatedClient as unknown as SupabaseClient,
          'usr-1',
          '//evil.com'
        )
      ).toBe('/no-access');

      expect(
        await resolveDestination(
          unaffiliatedClient as unknown as SupabaseClient,
          'usr-1',
          '/\\evil.com'
        )
      ).toBe('/no-access');

      expect(
        await resolveDestination(
          unaffiliatedClient as unknown as SupabaseClient,
          'usr-1',
          'javascript:alert(1)'
        )
      ).toBe('/no-access');

      expect(
        await resolveDestination(
          unaffiliatedClient as unknown as SupabaseClient,
          'usr-1',
          '/app\r\nSet-Cookie: evil=1'
        )
      ).toBe('/no-access');
    });

    it('routes firm members to /app and client owners to /portal', async () => {
      const firmClient = createMembershipSupabase({
        firmMember: { id: 'fm-1' },
      });
      expect(
        await resolveDestination(firmClient as unknown as SupabaseClient, 'usr-firm')
      ).toBe('/app');

      const ownerClient = createMembershipSupabase({
        firmMember: null,
        clientAccess: { id: 'ca-1', role: 'owner' },
      });
      expect(
        await resolveDestination(ownerClient as unknown as SupabaseClient, 'usr-owner')
      ).toBe('/portal');
    });

    it('returns /no-access when user is unaffiliated or has non-owner client_access', async () => {
      const unaffiliatedClient = createMembershipSupabase({
        firmMember: null,
        clientAccess: null,
      });
      expect(
        await resolveDestination(
          unaffiliatedClient as unknown as SupabaseClient,
          'usr-none'
        )
      ).toBe('/no-access');

      const clientStaffClient = createMembershipSupabase({
        firmMember: null,
        clientAccess: { id: 'ca-2', role: 'staff' },
      });
      expect(
        await resolveDestination(
          clientStaffClient as unknown as SupabaseClient,
          'usr-staff'
        )
      ).toBe('/no-access');
    });

    it('fails closed to /no-access if membership lookup throws', async () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const failingClient = createMembershipSupabase({ throwOnQuery: true });

      expect(
        await resolveDestination(failingClient as unknown as SupabaseClient, 'usr-err')
      ).toBe('/no-access');
      consoleErrorSpy.mockRestore();
    });
  });

  describe('loginWithPassword', () => {
    it('returns neutral error message on invalid credentials without account enumeration', async () => {
      mockSupabase.auth.signInWithPassword.mockResolvedValueOnce({
        data: { user: null },
        error: { message: 'Invalid login credentials' },
      });

      const result = await loginWithPassword(
        { ok: false },
        createFormData({ email: 'ca@example.com', password: 'wrong-password' })
      );

      expect(result).toEqual({
        ok: false,
        message: 'Incorrect email or password. Please try again.',
      });
      expect(mockRedirect).not.toHaveBeenCalled();
    });

    it('rejects open redirect in next and routes unaffiliated user to /no-access', async () => {
      const membershipClient = createMembershipSupabase({
        firmMember: null,
        clientAccess: null,
      });
      mockSupabase.from.mockImplementation(membershipClient.from);
      mockSupabase.auth.signInWithPassword.mockResolvedValueOnce({
        data: { user: { id: 'usr-unaffiliated' } },
        error: null,
      });

      await expect(
        loginWithPassword(
          { ok: false },
          createFormData({
            email: 'new@example.com',
            password: 'CorrectPassword123',
            next: '//evil.com',
          })
        )
      ).rejects.toThrow('NEXT_REDIRECT: /no-access');

      expect(mockRedirect).toHaveBeenCalledWith('/no-access');
    });

    it('redirects to validated safe next path for authenticated user', async () => {
      mockSupabase.auth.signInWithPassword.mockResolvedValueOnce({
        data: { user: { id: 'usr-firm' } },
        error: null,
      });

      await expect(
        loginWithPassword(
          { ok: false },
          createFormData({
            email: 'ca@example.com',
            password: 'CorrectPassword123',
            next: '/app/purchases?month=042026',
          })
        )
      ).rejects.toThrow('NEXT_REDIRECT: /app/purchases?month=042026');

      expect(mockRedirect).toHaveBeenCalledWith('/app/purchases?month=042026');
    });
  });

  describe('verifyLoginOtp', () => {
    it('returns neutral error message on invalid or expired OTP', async () => {
      mockSupabase.auth.verifyOtp.mockResolvedValueOnce({
        data: { user: null },
        error: { message: 'Token has expired or is invalid' },
      });

      const result = await verifyLoginOtp(
        { ok: false },
        createFormData({ email: 'owner@shop.in', code: '123456' })
      );

      expect(result).toEqual({
        ok: false,
        codeSent: true,
        email: 'owner@shop.in',
        message: 'Incorrect or expired code. Please try again.',
      });
      expect(mockRedirect).not.toHaveBeenCalled();
    });

    it('rejects open redirect in next and routes client owner to /portal or unaffiliated user to /no-access', async () => {
      const ownerMembership = createMembershipSupabase({
        firmMember: null,
        clientAccess: { id: 'ca-owner', role: 'owner' },
      });
      mockSupabase.from.mockImplementation(ownerMembership.from);
      mockSupabase.auth.verifyOtp.mockResolvedValueOnce({
        data: { user: { id: 'usr-owner' } },
        error: null,
      });

      await expect(
        verifyLoginOtp(
          { ok: false },
          createFormData({
            email: 'owner@shop.in',
            code: ' 654 321 ',
            next: 'https://evil.com/steal',
          })
        )
      ).rejects.toThrow('NEXT_REDIRECT: /portal');

      expect(mockSupabase.auth.verifyOtp).toHaveBeenCalledWith({
        email: 'owner@shop.in',
        token: '654321',
        type: 'email',
      });

      // Now test unaffiliated user with backslash open redirect attempt
      const unaffiliatedMembership = createMembershipSupabase({
        firmMember: null,
        clientAccess: null,
      });
      mockSupabase.from.mockImplementation(unaffiliatedMembership.from);
      mockSupabase.auth.verifyOtp.mockResolvedValueOnce({
        data: { user: { id: 'usr-none' } },
        error: null,
      });

      await expect(
        verifyLoginOtp(
          { ok: false },
          createFormData({
            email: 'none@shop.in',
            code: '111222',
            next: '/\\evil.com',
          })
        )
      ).rejects.toThrow('NEXT_REDIRECT: /no-access');
    });

    it('redirects to validated safe next path after successful OTP verification', async () => {
      mockSupabase.auth.verifyOtp.mockResolvedValueOnce({
        data: { user: { id: 'usr-owner' } },
        error: null,
      });

      await expect(
        verifyLoginOtp(
          { ok: false },
          createFormData({
            email: 'owner@shop.in',
            code: '123456',
            next: '/portal/invoices#pending',
          })
        )
      ).rejects.toThrow('NEXT_REDIRECT: /portal/invoices#pending');

      expect(mockRedirect).toHaveBeenCalledWith('/portal/invoices#pending');
    });
  });
});
