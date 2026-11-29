import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { siteConfig } from '@/config/site';
import { checkIsPlatformAdmin, requireFirmRole } from '@/lib/auth/roles';
import { createServerClient } from '@/lib/supabase/server';
import { I18nProvider } from '@/lib/i18n';
import { getAccountantShellContext } from '@/lib/nav/queries';
import type { FeatureRole } from '@/lib/nav/registry';
import { AccountantShell } from '@/components/nav/AccountantShell';
import { getUserTourProgress } from '@/lib/tour/queries';

export const instant = false;

export const metadata: Metadata = {
  title: {
    default: 'Accountant Workspace',
    template: `%s | ${siteConfig.name}`,
  },
  description: 'Manage clients and GST compliance.',
};

export default async function AccountantAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await connection();
  const session = await requireFirmRole('intake');

  let isPlatformAdmin = false;
  try {
    isPlatformAdmin = await checkIsPlatformAdmin(session.user.id);
  } catch {
    isPlatformAdmin = false;
  }

  const shellContext = await getAccountantShellContext(session.firm.id);
  const effectiveRole: FeatureRole = isPlatformAdmin ? 'admin' : session.firm.role;

  const initialTourProgress = await getUserTourProgress({
    userId: session.user.id,
    firmId: session.firm.id,
    role: effectiveRole,
  });

  async function logoutAction() {
    'use server';
    const supabase = await createServerClient();
    await supabase.auth.signOut();
    redirect('/login');
  }

  return (
    <I18nProvider>
      <AccountantShell
        brandName={siteConfig.name}
        firmName={session.firm.name || 'Firm'}
        userEmail={session.user.email ?? ''}
        role={effectiveRole}
        shellContext={shellContext}
        logoutAction={logoutAction}
        initialTourProgress={initialTourProgress}
      >
        {children}
      </AccountantShell>
    </I18nProvider>
  );
}
