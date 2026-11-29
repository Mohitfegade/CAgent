import { redirect } from 'next/navigation';
import { createServerClient } from '@/lib/supabase/server';
import { checkIsDemoMode } from '@/lib/env';
import { withDemoTimeout } from './dev-mock';
import { requireUser } from './require-user';
import { getSessionContext } from './session';
import type { SessionContext, AuthClient } from './types';

async function hasSupabaseAuthCookie(): Promise<boolean> {
  try {
    const { cookies } = await import('next/headers');
    const cookieStore = await cookies();
    return cookieStore
      .getAll()
      .some((c) => c.name.startsWith('sb-') && c.name.includes('-auth-token'));
  } catch {
    return false;
  }
}

async function queryPlatformAdminRow(userId: string): Promise<{ user_id: string } | null> {
  try {
    const supabase = await createServerClient();
    const { data, error } = await supabase
      .from('platform_admins')
      .select('user_id')
      .eq('user_id', userId)
      .maybeSingle();

    if (error || !data) {
      return null;
    }

    return data as { user_id: string };
  } catch {
    return null;
  }
}

interface ClientRecordRow {
  id: string;
  legal_name?: string;
  trade_name?: string | null;
  name?: string;
  deleted_at?: string | null;
}

/**
 * Ensures the authenticated user belongs to a firm with at least the required role.
 * Role hierarchy: 'admin' > 'staff' > 'intake'.
 * - If user has no firm -> redirects to `session.home`.
 * - If minRole is 'admin': allows 'admin' only (denies 'staff' and 'intake', redirecting to session.home).
 * - If minRole is 'staff': allows 'staff' and 'admin' (denies 'intake', redirecting to '/app/intake').
 * - If minRole is 'intake': allows 'intake', 'staff', and 'admin'.
 *
 * @param minRole - Minimum firm role required ('staff' by default, or 'admin' | 'intake')
 * @returns SessionContext guaranteed to contain a non-null firm
 */
export async function requireFirmRole(
  minRole: 'admin' | 'staff' | 'intake' = 'staff'
): Promise<SessionContext & { firm: NonNullable<SessionContext['firm']> }> {
  const session = await requireUser();

  if (!session.firm) {
    redirect(session.home);
  }

  const role = session.firm.role;

  if (minRole === 'admin') {
    if (role !== 'admin') {
      redirect(role === 'intake' ? '/app/intake' : session.home);
    }
  } else if (minRole === 'staff') {
    if (role !== 'admin' && role !== 'staff') {
      redirect(role === 'intake' ? '/app/intake' : session.home);
    }
  } else if (minRole === 'intake') {
    if (role !== 'admin' && role !== 'staff' && role !== 'intake') {
      redirect(session.home);
    }
  }

  return session as SessionContext & { firm: NonNullable<SessionContext['firm']> };
}

/**
 * Ensures the authenticated user has access to a specific client (or has general client access).
 * Access is granted if:
 * 1. User has direct client_access for clientId, OR
 * 2. User belongs to the firm that owns clientId.
 *
 * If clientId is omitted:
 * - If user has no access (home === '/no-access'), redirects to `session.home`.
 * - Otherwise returns session with first client as currentClient (if any).
 *
 * If clientId is specified and user lacks access, redirects to `session.home`.
 *
 * @param clientId - Optional ID of the client to access
 * @returns SessionContext with optional currentClient
 */
export async function requireClientAccess(
  clientId?: string
): Promise<SessionContext & { currentClient?: AuthClient }> {
  const session = await requireUser();

  if (!clientId) {
    if (session.home === '/no-access') {
      redirect(session.home);
    }

    return {
      ...session,
      currentClient: session.clients[0],
    };
  }

  // 1. Check direct client_access in session
  let currentClient: AuthClient | undefined = session.clients.find(
    (c) => c.id === clientId
  );

  // 2. If not in direct client_access, check if user belongs to the owning firm
  if (!currentClient && session.firm) {
    const supabase = await createServerClient();
    const { data, error } = await supabase
      .from('clients')
      .select('id, legal_name, trade_name, deleted_at')
      .eq('id', clientId)
      .eq('firm_id', session.firm.id)
      .is('deleted_at', null)
      .maybeSingle();

    const client = data as unknown as ClientRecordRow | null;

    if (!error && client && !client.deleted_at) {
      currentClient = {
        id: client.id,
        name:
          client.trade_name ||
          client.legal_name ||
          client.name ||
          '',
        role: session.firm.role === 'admin' ? 'owner' : 'staff',
      };
    }
  }

  // 3. If still no access, redirect to home route
  if (!currentClient) {
    redirect(session.home);
  }

  return {
    ...session,
    currentClient,
  };
}

/**
 * Non-blocking check returning whether the current (or specified) user
 * is registered in `public.platform_admins`.
 * Never redirects and never throws if offline or unauthenticated.
 */
export async function checkIsPlatformAdmin(userId?: string): Promise<boolean> {
  try {
    const isDemo = checkIsDemoMode();
    if (isDemo && !(await hasSupabaseAuthCookie())) {
      return false;
    }

    let targetUserId = userId;
    if (!targetUserId) {
      const session = await getSessionContext();
      if (!session) {
        return false;
      }
      targetUserId = session.user.id;
    }

    const adminRow = isDemo
      ? await withDemoTimeout(queryPlatformAdminRow(targetUserId), null, 1500)
      : await queryPlatformAdminRow(targetUserId);

    return Boolean(adminRow);
  } catch {
    return false;
  }
}

export const isPlatformAdmin = checkIsPlatformAdmin;

/**
 * Ensures the authenticated user is a platform administrator.
 * Validates against public.platform_admins.
 * If not platform admin, redirects to session.home.
 */
export async function requirePlatformAdmin(): Promise<SessionContext> {
  const session = await requireUser();
  const isDemo = checkIsDemoMode();

  if (isDemo && !(await hasSupabaseAuthCookie())) {
    redirect(session.home || '/no-access');
  }

  const adminRow = isDemo
    ? await withDemoTimeout(queryPlatformAdminRow(session.user.id), null, 1500)
    : await queryPlatformAdminRow(session.user.id);

  if (!adminRow) {
    redirect(session.home || '/no-access');
  }

  return session;
}
