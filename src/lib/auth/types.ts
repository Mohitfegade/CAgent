import type { User } from '@supabase/supabase-js';

export type FirmRole = 'admin' | 'staff' | 'intake';

export interface FirmMember {
  role: FirmRole;
}

export interface AuthFirm {
  id: string;
  name: string;
  role: FirmRole;
}

export interface AuthClient {
  id: string;
  name: string;
  role: 'owner' | 'staff';
}

export type HomeRoute = '/app' | '/portal' | '/no-access' | '/app/intake';

export interface SessionContext {
  user: User;
  firm: AuthFirm | null;
  clients: AuthClient[];
  home: HomeRoute;
}

/**
 * Resolves destination home route based on firm role and client access.
 * When user has firm role 'intake', session.home is '/app/intake'.
 */
export function resolveHomeRoute(
  firm: { role: FirmRole } | null,
  clients?: Array<{ role: string }>
): HomeRoute {
  if (firm) {
    if (firm.role === 'intake') {
      return '/app/intake';
    }
    return '/app';
  }
  if (clients && clients.some((c) => c.role === 'owner')) {
    return '/portal';
  }
  return '/no-access';
}

export const resolveSessionHome = resolveHomeRoute;

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; message: string; field?: string };
