import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import type { CookieOptionsWithName } from '@supabase/ssr';
import { env } from '@/lib/env';
import { getAuthRedirect } from '@/lib/auth/redirect';
import { getSessionContext } from '@/lib/auth/session';
import type { SessionContext } from '@/lib/auth/types';

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(
          cookiesToSet: Array<{
            name: string;
            value: string;
            options?: CookieOptionsWithName;
          }>
        ) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({
            request: {
              headers: request.headers,
            },
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Refresh session cookies via supabase.auth.getUser() and resolve DB-verified tenancy
  // via getSessionContext(supabase) without trusting user_metadata or app_metadata.
  const allCookies = request.cookies.getAll();
  const hasAuthCookie = allCookies.some(
    (c) => c.name.startsWith('sb-') && c.name.includes('-auth-token')
  );

  let session: SessionContext | null = null;
  if (hasAuthCookie) {
    try {
      session = await getSessionContext(supabase);
    } catch {
      session = null;
    }
  }

  if (!session && env.isDemoMode) {
    const pathname = request.nextUrl.pathname;
    if (
      pathname === '/app' ||
      pathname.startsWith('/app/') ||
      pathname === '/portal' ||
      pathname.startsWith('/portal/')
    ) {
      const { DEV_MOCK_SESSION } = await import('@/lib/auth/dev-mock');
      session = DEV_MOCK_SESSION;
    }
  }

  const targetUrl = getAuthRedirect(request.nextUrl.pathname, session);

  if (targetUrl) {
    const redirectResponse = NextResponse.redirect(new URL(targetUrl, request.url));
    response.cookies.getAll().forEach((cookie) => {
      redirectResponse.cookies.set(cookie);
    });
    return redirectResponse;
  }

  return response;
}

export default proxy;
