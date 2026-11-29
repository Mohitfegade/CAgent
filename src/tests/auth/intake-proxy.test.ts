import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { User } from '@supabase/supabase-js';
import { getAuthRedirect } from '@/lib/auth/redirect';
import { requireFirmRole } from '@/lib/auth/roles';
import {
  resolveHomeRoute,
  type SessionContext,
  type AuthFirm,
} from '@/lib/auth/types';

// Mock Next.js navigation redirect
interface RedirectError extends Error {
  digest: string;
}

const mockRedirect = vi.fn((url: string) => {
  const error = new Error(`NEXT_REDIRECT: ${url}`) as RedirectError;
  error.digest = `NEXT_REDIRECT;replace;${url};307;;`;
  throw error;
});

vi.mock('next/navigation', () => ({
  redirect: (url: string) => mockRedirect(url),
}));

// Mock requireUser for testing requireFirmRole guard
let activeSession: SessionContext | null = null;

vi.mock('@/lib/auth/require-user', () => ({
  requireUser: vi.fn(async () => {
    if (!activeSession) {
      mockRedirect('/login');
    }
    return activeSession;
  }),
}));

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-intake-1',
    app_metadata: {},
    user_metadata: {},
    aud: 'authenticated',
    created_at: '2026-01-01T00:00:00Z',
    email: 'intake@firm.com',
    ...overrides,
  } as User;
}

describe('Intake Role Auth & Routing (intake-proxy.test.ts)', () => {
  const baseUser = makeUser();

  const intakeFirm: AuthFirm = {
    id: 'firm-1',
    name: 'Alpha Tax Consultants',
    role: 'intake',
  };

  const staffFirm: AuthFirm = {
    id: 'firm-1',
    name: 'Alpha Tax Consultants',
    role: 'staff',
  };

  const adminFirm: AuthFirm = {
    id: 'firm-1',
    name: 'Alpha Tax Consultants',
    role: 'admin',
  };

  const intakeSession: SessionContext = {
    user: baseUser,
    firm: intakeFirm,
    clients: [],
    home: '/app/intake',
  };

  const staffSession: SessionContext = {
    user: baseUser,
    firm: staffFirm,
    clients: [],
    home: '/app',
  };

  const adminSession: SessionContext = {
    user: baseUser,
    firm: adminFirm,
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

  beforeEach(() => {
    vi.clearAllMocks();
    activeSession = null;
  });

  describe('Pure getAuthRedirect routing logic', () => {
    describe('Core Requirements', () => {
      it('allows intake user accessing /app/intake', () => {
        expect(getAuthRedirect('/app/intake', intakeSession)).toBeNull();
      });

      it('redirects intake user accessing /app to /app/intake', () => {
        expect(getAuthRedirect('/app', intakeSession)).toBe('/app/intake');
      });

      it('redirects intake user accessing /app/cases to /app/intake', () => {
        expect(getAuthRedirect('/app/cases', intakeSession)).toBe('/app/intake');
      });

      it('redirects intake user accessing /portal to /app/intake', () => {
        expect(getAuthRedirect('/portal', intakeSession)).toBe('/app/intake');
      });

      it('allows staff user accessing /app/intake', () => {
        expect(getAuthRedirect('/app/intake', staffSession)).toBeNull();
      });

      it('redirects unauthenticated user accessing /app/intake to /login?next=%2Fapp%2Fintake', () => {
        expect(getAuthRedirect('/app/intake', null)).toBe('/login?next=%2Fapp%2Fintake');
      });
    });

    describe('Intake Role Extended Route Protection', () => {
      it('allows intake user accessing nested intake routes (/app/intake/new, /app/intake/batches)', () => {
        expect(getAuthRedirect('/app/intake/new', intakeSession)).toBeNull();
        expect(getAuthRedirect('/app/intake/batches', intakeSession)).toBeNull();
        expect(getAuthRedirect('/app/intake/upload', intakeSession)).toBeNull();
      });

      it('normalizes trailing slashes for intake routes (/app/intake/)', () => {
        expect(getAuthRedirect('/app/intake/', intakeSession)).toBeNull();
      });

      it('redirects intake user accessing accountant pages to /app/intake', () => {
        expect(getAuthRedirect('/app/admin', intakeSession)).toBe('/app/intake');
        expect(getAuthRedirect('/app/admin/rules', intakeSession)).toBe('/app/intake');
        expect(getAuthRedirect('/app/clients', intakeSession)).toBe('/app/intake');
        expect(getAuthRedirect('/app/clients/123/reconciliation', intakeSession)).toBe(
          '/app/intake'
        );
        expect(getAuthRedirect('/app/benchmark', intakeSession)).toBe('/app/intake');
      });

      it('redirects intake user accessing portal sub-routes to /app/intake', () => {
        expect(getAuthRedirect('/portal/upload', intakeSession)).toBe('/app/intake');
        expect(getAuthRedirect('/portal/bills', intakeSession)).toBe('/app/intake');
      });

      it('redirects intake user accessing public auth pages to /app/intake', () => {
        expect(getAuthRedirect('/login', intakeSession)).toBe('/app/intake');
        expect(getAuthRedirect('/signup', intakeSession)).toBe('/app/intake');
        expect(getAuthRedirect('/forgot-password', intakeSession)).toBe('/app/intake');
        expect(getAuthRedirect('/reset-password', intakeSession)).toBe('/app/intake');
      });

      it('redirects intake user accessing /no-access to /app/intake', () => {
        expect(getAuthRedirect('/no-access', intakeSession)).toBe('/app/intake');
      });

      it('allows intake user accessing public informational and invite routes', () => {
        expect(getAuthRedirect('/', intakeSession)).toBeNull();
        expect(getAuthRedirect('/terms', intakeSession)).toBeNull();
        expect(getAuthRedirect('/privacy', intakeSession)).toBeNull();
        expect(getAuthRedirect('/invite/tok-abc', intakeSession)).toBeNull();
      });

      it('allows admin firm user accessing /app/intake and nested routes', () => {
        expect(getAuthRedirect('/app/intake', adminSession)).toBeNull();
        expect(getAuthRedirect('/app/intake/new', adminSession)).toBeNull();
      });

      it('redirects unauthenticated user accessing nested intake route with URL-encoded next', () => {
        expect(getAuthRedirect('/app/intake/new', null)).toBe(
          '/login?next=%2Fapp%2Fintake%2Fnew'
        );
      });

      it('redirects client owner attempting to access /app/intake to their portal home', () => {
        expect(getAuthRedirect('/app/intake', clientOwnerSession)).toBe('/portal');
      });

      it('redirects unaffiliated user attempting to access /app/intake to /no-access', () => {
        expect(getAuthRedirect('/app/intake', unaffiliatedSession)).toBe('/no-access');
      });
    });
  });

  describe('requireFirmRole Guard Evaluation', () => {
    describe('minRole = "intake"', () => {
      it('allows intake role', async () => {
        activeSession = intakeSession;
        const res = await requireFirmRole('intake');
        expect(res.firm.role).toBe('intake');
        expect(mockRedirect).not.toHaveBeenCalled();
      });

      it('allows staff role', async () => {
        activeSession = staffSession;
        const res = await requireFirmRole('intake');
        expect(res.firm.role).toBe('staff');
        expect(mockRedirect).not.toHaveBeenCalled();
      });

      it('allows admin role', async () => {
        activeSession = adminSession;
        const res = await requireFirmRole('intake');
        expect(res.firm.role).toBe('admin');
        expect(mockRedirect).not.toHaveBeenCalled();
      });

      it('denies user without firm (redirects to session.home)', async () => {
        activeSession = clientOwnerSession;
        await expect(requireFirmRole('intake')).rejects.toThrow('NEXT_REDIRECT: /portal');
        expect(mockRedirect).toHaveBeenCalledWith('/portal');
      });
    });

    describe('minRole = "staff"', () => {
      it('allows staff role', async () => {
        activeSession = staffSession;
        const res = await requireFirmRole('staff');
        expect(res.firm.role).toBe('staff');
        expect(mockRedirect).not.toHaveBeenCalled();
      });

      it('allows admin role', async () => {
        activeSession = adminSession;
        const res = await requireFirmRole('staff');
        expect(res.firm.role).toBe('admin');
        expect(mockRedirect).not.toHaveBeenCalled();
      });

      it('denies intake role and redirects to /app/intake', async () => {
        activeSession = intakeSession;
        await expect(requireFirmRole('staff')).rejects.toThrow('NEXT_REDIRECT: /app/intake');
        expect(mockRedirect).toHaveBeenCalledWith('/app/intake');
      });
    });

    describe('minRole = "admin"', () => {
      it('allows admin role', async () => {
        activeSession = adminSession;
        const res = await requireFirmRole('admin');
        expect(res.firm.role).toBe('admin');
        expect(mockRedirect).not.toHaveBeenCalled();
      });

      it('denies staff role and redirects to session.home (/app)', async () => {
        activeSession = staffSession;
        await expect(requireFirmRole('admin')).rejects.toThrow('NEXT_REDIRECT: /app');
        expect(mockRedirect).toHaveBeenCalledWith('/app');
      });

      it('denies intake role and redirects to /app/intake', async () => {
        activeSession = intakeSession;
        await expect(requireFirmRole('admin')).rejects.toThrow('NEXT_REDIRECT: /app/intake');
        expect(mockRedirect).toHaveBeenCalledWith('/app/intake');
      });
    });
  });

  describe('Home Route Resolution (resolveHomeRoute)', () => {
    it('resolves home = /app/intake when firm role is intake', () => {
      expect(resolveHomeRoute({ role: 'intake' })).toBe('/app/intake');
      expect(
        resolveHomeRoute(
          { role: 'intake' },
          [{ role: 'owner' }]
        )
      ).toBe('/app/intake');
    });

    it('resolves home = /app when firm role is staff or admin', () => {
      expect(resolveHomeRoute({ role: 'staff' })).toBe('/app');
      expect(resolveHomeRoute({ role: 'admin' })).toBe('/app');
    });

    it('resolves home = /portal when client owner without firm', () => {
      expect(resolveHomeRoute(null, [{ role: 'owner' }])).toBe('/portal');
    });

    it('resolves home = /no-access when unaffiliated', () => {
      expect(resolveHomeRoute(null, [])).toBe('/no-access');
      expect(resolveHomeRoute(null, [{ role: 'staff' }])).toBe('/no-access');
    });
  });
});
