import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import type { User } from '@supabase/supabase-js';
import type { CookieOptionsWithName } from '@supabase/ssr';
import { getAuthRedirect } from '@/lib/auth/redirect';
import type { SessionContext } from '@/lib/auth/types';

type CookieToSet = {
  name: string;
  value: string;
  options?: CookieOptionsWithName;
};

interface MockSupabaseConfig {
  user?: User | null;
  userError?: Error | null;
  throwOnGetUser?: boolean;
  firmMembers?: Array<Record<string, unknown>>;
  clientAccess?: Array<Record<string, unknown>>;
  cookiesToRefresh?: CookieToSet[];
}

const mockCreateServerClient = vi.fn();

vi.mock('@supabase/ssr', () => ({
  createServerClient: (...args: unknown[]) => mockCreateServerClient(...args),
}));

import { proxy } from '@/proxy';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-uuid-1',
    app_metadata: {},
    user_metadata: {},
    aud: 'authenticated',
    created_at: '2026-01-01T00:00:00Z',
    email: 'user@example.com',
    ...overrides,
  } as User;
}

function setupMockSupabase(config: MockSupabaseConfig = {}) {
  const {
    user = null,
    userError = null,
    throwOnGetUser = false,
    firmMembers = [],
    clientAccess = [],
    cookiesToRefresh,
  } = config;

  const getUserMock = vi.fn(async () => {
    if (throwOnGetUser) {
      throw new Error('Auth service unreachable');
    }
    return {
      data: { user },
      error: userError,
    };
  });

  const fromMock = vi.fn((table: string) => {
    let rows: Array<Record<string, unknown>> = [];
    if (table === 'firm_members') rows = firmMembers;
    else if (table === 'client_access') rows = clientAccess;

    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      is: vi.fn((col: string, val: unknown) => {
        if (val === null) {
          rows = rows.filter((item) => item[col] === null || item[col] === undefined);
        }
        return chain;
      }),
      then: (resolve: (val: { data: Array<Record<string, unknown>>; error: null }) => void) =>
        resolve({ data: rows, error: null }),
    };

    return chain;
  });

  mockCreateServerClient.mockImplementation(
    (
      _url: string,
      _key: string,
      options: {
        cookies: {
          getAll: () => Array<{ name: string; value: string }>;
          setAll: (cookies: CookieToSet[]) => void;
        };
      }
    ) => ({
      auth: {
        getUser: async () => {
          const result = await getUserMock();
          if (cookiesToRefresh && cookiesToRefresh.length > 0) {
            options.cookies.setAll(cookiesToRefresh);
          }
          return result;
        },
      },
      from: fromMock,
    })
  );

  return { getUserMock, fromMock };
}

function makeRequest(
  path: string,
  cookies: Record<string, string> = {}
): NextRequest {
  const cookieHeader = Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');

  return new NextRequest(`http://localhost:3000${path}`, {
    headers: cookieHeader ? { cookie: cookieHeader } : undefined,
  });
}

describe('Auth Redirect & Proxy Route Protection', () => {
  const originalDemoMode = process.env.NEXT_PUBLIC_DEMO_MODE;
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'false');
    vi.stubEnv('NODE_ENV', 'test');
    setupMockSupabase();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    if (originalDemoMode === undefined) {
      delete process.env.NEXT_PUBLIC_DEMO_MODE;
    } else {
      process.env.NEXT_PUBLIC_DEMO_MODE = originalDemoMode;
    }
    if (originalNodeEnv !== undefined) {
      vi.stubEnv('NODE_ENV', originalNodeEnv);
    }
  });

  describe('getAuthRedirect rules', () => {
    const baseUser = makeUser();

    const firmMemberSession: SessionContext = {
      user: baseUser,
      firm: { id: 'firm-1', name: 'Alpha Tax CA', role: 'staff' },
      clients: [],
      home: '/app',
    };

    const clientOwnerSession: SessionContext = {
      user: baseUser,
      firm: null,
      clients: [{ id: 'client-1', name: 'Patel Kirana', role: 'owner' }],
      home: '/portal',
    };

    const unaffiliatedSession: SessionContext = {
      user: baseUser,
      firm: null,
      clients: [],
      home: '/no-access',
    };

    const dualAccessSession: SessionContext = {
      user: baseUser,
      firm: { id: 'firm-1', name: 'Alpha Tax CA', role: 'admin' },
      clients: [{ id: 'client-1', name: 'Patel Kirana', role: 'owner' }],
      home: '/app',
    };

    it('enforces unauthenticated routing and preserves next parameter', () => {
      expect(getAuthRedirect('/', null)).toBeNull();
      expect(getAuthRedirect('/terms', null)).toBeNull();
      expect(getAuthRedirect('/privacy', null)).toBeNull();
      expect(getAuthRedirect('/invite/token-xyz', null)).toBeNull();
      expect(getAuthRedirect('/login', null)).toBeNull();
      expect(getAuthRedirect('/signup', null)).toBeNull();
      expect(getAuthRedirect('/forgot-password', null)).toBeNull();
      expect(getAuthRedirect('/reset-password', null)).toBeNull();

      expect(getAuthRedirect('/app', null)).toBe('/login?next=%2Fapp');
      expect(getAuthRedirect('/app/clients', null)).toBe('/login?next=%2Fapp%2Fclients');
      expect(getAuthRedirect('/portal', null)).toBe('/login?next=%2Fportal');
      expect(getAuthRedirect('/portal/upload', null)).toBe('/login?next=%2Fportal%2Fupload');
      expect(getAuthRedirect('/no-access', null)).toBe('/login');
    });

    it('enforces firm member routing', () => {
      expect(getAuthRedirect('/app', firmMemberSession)).toBeNull();
      expect(getAuthRedirect('/app/clients', firmMemberSession)).toBeNull();
      expect(getAuthRedirect('/portal', firmMemberSession)).toBe('/app');
      expect(getAuthRedirect('/login', firmMemberSession)).toBe('/app');
      expect(getAuthRedirect('/signup', firmMemberSession)).toBe('/app');
      expect(getAuthRedirect('/no-access', firmMemberSession)).toBe('/app');
      expect(getAuthRedirect('/invite/token-xyz', firmMemberSession)).toBeNull();
      expect(getAuthRedirect('/terms', firmMemberSession)).toBeNull();
      expect(getAuthRedirect('/privacy', firmMemberSession)).toBeNull();
    });

    it('enforces client owner routing', () => {
      expect(getAuthRedirect('/portal', clientOwnerSession)).toBeNull();
      expect(getAuthRedirect('/portal/upload', clientOwnerSession)).toBeNull();
      expect(getAuthRedirect('/app', clientOwnerSession)).toBe('/portal');
      expect(getAuthRedirect('/app/clients', clientOwnerSession)).toBe('/portal');
      expect(getAuthRedirect('/login', clientOwnerSession)).toBe('/portal');
      expect(getAuthRedirect('/no-access', clientOwnerSession)).toBe('/portal');
      expect(getAuthRedirect('/invite/token-xyz', clientOwnerSession)).toBeNull();
      expect(getAuthRedirect('/terms', clientOwnerSession)).toBeNull();
      expect(getAuthRedirect('/privacy', clientOwnerSession)).toBeNull();
    });

    it('enforces unaffiliated user routing', () => {
      expect(getAuthRedirect('/app', unaffiliatedSession)).toBe('/no-access');
      expect(getAuthRedirect('/app/clients', unaffiliatedSession)).toBe('/no-access');
      expect(getAuthRedirect('/portal', unaffiliatedSession)).toBe('/no-access');
      expect(getAuthRedirect('/login', unaffiliatedSession)).toBe('/no-access');
      expect(getAuthRedirect('/signup', unaffiliatedSession)).toBe('/no-access');
      expect(getAuthRedirect('/no-access', unaffiliatedSession)).toBeNull();
      expect(getAuthRedirect('/invite/token-xyz', unaffiliatedSession)).toBeNull();
      expect(getAuthRedirect('/terms', unaffiliatedSession)).toBeNull();
      expect(getAuthRedirect('/privacy', unaffiliatedSession)).toBeNull();
    });

    it('enforces dual access routing (firm member + client owner)', () => {
      expect(getAuthRedirect('/app', dualAccessSession)).toBeNull();
      expect(getAuthRedirect('/app/clients', dualAccessSession)).toBeNull();
      expect(getAuthRedirect('/portal', dualAccessSession)).toBeNull();
      expect(getAuthRedirect('/portal/upload', dualAccessSession)).toBeNull();
      expect(getAuthRedirect('/login', dualAccessSession)).toBe('/app');
      expect(getAuthRedirect('/no-access', dualAccessSession)).toBe('/app');
      expect(getAuthRedirect('/invite/token-xyz', dualAccessSession)).toBeNull();
      expect(getAuthRedirect('/terms', dualAccessSession)).toBeNull();
      expect(getAuthRedirect('/privacy', dualAccessSession)).toBeNull();
    });
  });

  describe('proxy(request) DB-verified tenancy and security', () => {
    it('redirects unauthenticated /app/clients to /login?next=%2Fapp%2Fclients', async () => {
      const response = await proxy(makeRequest('/app/clients'));

      expect(response.status).toBe(307);
      expect(response.headers.get('location')).toBe(
        'http://localhost:3000/login?next=%2Fapp%2Fclients'
      );
    });

    it('allows unauthenticated access to public and invite routes', async () => {
      for (const path of ['/', '/terms', '/privacy', '/invite/abc123', '/login']) {
        const response = await proxy(makeRequest(path));
        expect(response.status).toBe(200);
        expect(response.headers.get('location')).toBeNull();
      }
    });

    it('COMPLETELY IGNORES forged user_metadata claiming firm admin when DB shows unaffiliated user -> redirects to /no-access', async () => {
      const forgedUser = makeUser({
        id: 'attacker-user-1',
        user_metadata: {
          firm: { id: 'forged-firm-uuid', name: 'Forged CA Firm', role: 'admin' },
          clients: [{ id: 'forged-client-uuid', name: 'Forged Shop', role: 'owner' }],
          home: '/app',
        },
      });

      const { getUserMock, fromMock } = setupMockSupabase({
        user: forgedUser,
        firmMembers: [],
        clientAccess: [],
      });

      const response = await proxy(
        makeRequest('/app', { 'sb-project-auth-token': 'valid-jwt-token' })
      );

      expect(getUserMock).toHaveBeenCalledTimes(1);
      expect(fromMock).toHaveBeenCalledWith('firm_members');
      expect(fromMock).toHaveBeenCalledWith('client_access');
      expect(response.status).toBe(307);
      expect(response.headers.get('location')).toBe('http://localhost:3000/no-access');
    });

    it('COMPLETELY IGNORES forged app_metadata claiming firm/client/home when DB shows unaffiliated user -> redirects to /no-access', async () => {
      const forgedUser = makeUser({
        id: 'attacker-user-2',
        app_metadata: {
          firm: { id: 'stale-firm-uuid', name: 'Revoked CA Firm', role: 'admin' },
          home: '/app',
        },
      });

      setupMockSupabase({
        user: forgedUser,
        firmMembers: [],
        clientAccess: [],
      });

      const response = await proxy(
        makeRequest('/app/clients', { 'sb-project-auth-token': 'valid-jwt-token' })
      );

      expect(response.status).toBe(307);
      expect(response.headers.get('location')).toBe('http://localhost:3000/no-access');
    });

    it('allows verified firm member on /app and redirects /portal or /login to /app', async () => {
      const firmUser = makeUser({ id: 'firm-user-1' });
      const { getUserMock } = setupMockSupabase({
        user: firmUser,
        firmMembers: [
          {
            role: 'admin',
            firm_id: 'firm-101',
            deleted_at: null,
            firms: { id: 'firm-101', name: 'Kedia & Associates CA', deleted_at: null },
          },
        ],
        clientAccess: [],
      });

      const appResponse = await proxy(
        makeRequest('/app', { 'sb-project-auth-token': 'firm-jwt' })
      );
      expect(appResponse.status).toBe(200);
      expect(appResponse.headers.get('location')).toBeNull();
      expect(getUserMock).toHaveBeenCalledTimes(1);

      const portalResponse = await proxy(
        makeRequest('/portal', { 'sb-project-auth-token': 'firm-jwt' })
      );
      expect(portalResponse.status).toBe(307);
      expect(portalResponse.headers.get('location')).toBe('http://localhost:3000/app');
    });

    it('allows verified client owner on /portal and redirects /app or /login to /portal', async () => {
      const clientUser = makeUser({ id: 'owner-user-1' });
      setupMockSupabase({
        user: clientUser,
        firmMembers: [],
        clientAccess: [
          {
            role: 'owner',
            client_id: 'client-501',
            deleted_at: null,
            clients: {
              id: 'client-501',
              legal_name: 'Patel Kirana Legal',
              trade_name: 'Patel Kirana',
              deleted_at: null,
            },
          },
        ],
      });

      const portalResponse = await proxy(
        makeRequest('/portal', { 'sb-project-auth-token': 'owner-jwt' })
      );
      expect(portalResponse.status).toBe(200);
      expect(portalResponse.headers.get('location')).toBeNull();

      const appResponse = await proxy(
        makeRequest('/app', { 'sb-project-auth-token': 'owner-jwt' })
      );
      expect(appResponse.status).toBe(307);
      expect(appResponse.headers.get('location')).toBe('http://localhost:3000/portal');
    });

    it('preserves Supabase SSR refreshed cookies on both pass-through and redirect responses', async () => {
      const firmUser = makeUser({ id: 'firm-user-refresh' });
      setupMockSupabase({
        user: firmUser,
        firmMembers: [
          {
            role: 'staff',
            firm_id: 'firm-101',
            deleted_at: null,
            firms: { id: 'firm-101', name: 'Kedia & Associates CA', deleted_at: null },
          },
        ],
        clientAccess: [],
        cookiesToRefresh: [
          {
            name: 'sb-project-auth-token',
            value: 'refreshed-jwt-value',
            options: { path: '/', httpOnly: true },
          },
        ],
      });

      const passThrough = await proxy(
        makeRequest('/app', { 'sb-project-auth-token': 'stale-jwt' })
      );
      expect(passThrough.status).toBe(200);
      expect(passThrough.cookies.get('sb-project-auth-token')?.value).toBe(
        'refreshed-jwt-value'
      );

      const redirected = await proxy(
        makeRequest('/login', { 'sb-project-auth-token': 'stale-jwt' })
      );
      expect(redirected.status).toBe(307);
      expect(redirected.headers.get('location')).toBe('http://localhost:3000/app');
      expect(redirected.cookies.get('sb-project-auth-token')?.value).toBe(
        'refreshed-jwt-value'
      );
    });

    it('falls back to unauthenticated redirect when auth.getUser throws', async () => {
      setupMockSupabase({ throwOnGetUser: true });

      const response = await proxy(
        makeRequest('/app/clients', { 'sb-project-auth-token': 'corrupt-jwt' })
      );

      expect(response.status).toBe(307);
      expect(response.headers.get('location')).toBe(
        'http://localhost:3000/login?next=%2Fapp%2Fclients'
      );
    });

    it('gates demo mode bypass strictly on env.isDemoMode (never cookies/metadata, never in production)', async () => {
      // 1. Forged cookies cannot enable demo mode when env.isDemoMode is false
      const forgedCookieRes = await proxy(
        makeRequest('/app', { demo: 'true', NEXT_PUBLIC_DEMO_MODE: 'true' })
      );
      expect(forgedCookieRes.status).toBe(307);
      expect(forgedCookieRes.headers.get('location')).toBe(
        'http://localhost:3000/login?next=%2Fapp'
      );

      // 2. Even if NEXT_PUBLIC_DEMO_MODE=true, production must NEVER allow demo bypass
      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
      const prodRes = await proxy(makeRequest('/app'));
      expect(prodRes.status).toBe(307);
      expect(prodRes.headers.get('location')).toBe(
        'http://localhost:3000/login?next=%2Fapp'
      );

      // 3. When non-production AND NEXT_PUBLIC_DEMO_MODE=true, /app and /portal allow demo bypass
      vi.stubEnv('NODE_ENV', 'test');
      vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
      const demoAppRes = await proxy(makeRequest('/app'));
      expect(demoAppRes.status).toBe(200);
      const demoPortalRes = await proxy(makeRequest('/portal'));
      expect(demoPortalRes.status).toBe(200);
      const demoLoginRes = await proxy(makeRequest('/login'));
      expect(demoLoginRes.status).toBe(200);
    });
  });
});
