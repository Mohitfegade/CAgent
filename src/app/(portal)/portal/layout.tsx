import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { siteConfig } from '@/config/site';
import { requireClientAccess } from '@/lib/auth/roles';
import { createServerClient } from '@/lib/supabase/server';
import { I18nProvider } from '@/lib/i18n';
import { PortalNav, PortalNavFallback } from './PortalNav';
import { PortalMobileNav } from '@/components/nav/PortalMobileNav';
import { getUserTourProgress } from '@/lib/tour/queries';

export const instant = false;

export const metadata: Metadata = {
  title: {
    default: 'Shop Owner Portal',
    template: `%s | ${siteConfig.name}`,
  },
  description: `View your business details and send purchase bills on ${siteConfig.name}.`,
};

async function handleLogout() {
  'use server';
  const supabase = await createServerClient();
  await supabase.auth.signOut();
  redirect('/login');
}

export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await connection();
  const session = await requireClientAccess();

  const businessName =
    session.currentClient?.name ||
    (session.clients.length > 0 ? session.clients[0].name : '');
  const userEmail = session.user.email ?? '';

  const initialTourProgress = await getUserTourProgress({
    userId: session.user.id,
    firmId: session.firm?.id ?? null,
    role: 'owner',
  });

  return (
    <I18nProvider>
      <div className="min-h-screen bg-background text-ink flex flex-col">
      <a
        href="#portal-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-accent focus:text-on-accent focus:rounded-[8px] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-accent font-medium text-sm"
      >
        Skip to main content
      </a>
      <header className="border-b border-line bg-background sticky top-0 z-10">
        <div className="max-w-[1280px] w-full mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between py-2 sm:py-3 md:py-0 md:h-16 gap-2.5 md:gap-4">
            <Suspense
              fallback={
                <PortalNavFallback
                  brandName={siteConfig.name}
                  defaultBusinessName={businessName}
                />
              }
            >
              <PortalNav
                clients={session.clients}
                brandName={siteConfig.name}
              />
            </Suspense>

            {/* Right: User Email + Log out Button */}
            <div className="flex items-center justify-between md:justify-end gap-3 sm:gap-4 shrink-0 pt-1 md:pt-0 border-t md:border-t-0 border-line">
              <span
                className="text-xs sm:text-sm text-muted truncate max-w-[160px] sm:max-w-[220px]"
                title={userEmail}
              >
                {userEmail}
              </span>
              <form action={handleLogout}>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center min-h-[48px] px-4 py-2 rounded-lg text-sm font-medium text-ink bg-surface border border-line hover:bg-background focus:outline-none focus-visible:ring-2 focus-visible:ring-accent transition-colors cursor-pointer"
                >
                  Log out
                </button>
              </form>
            </div>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main id="portal-main" tabIndex={-1} className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-10 lg:py-10 focus:outline-none">
        {children}
      </main>

      <Suspense fallback={null}>
        <PortalMobileNav defaultClientId={session.clients[0]?.id ?? null} initialTourProgress={initialTourProgress} />
      </Suspense>
    </div>
  </I18nProvider>
  );
}
