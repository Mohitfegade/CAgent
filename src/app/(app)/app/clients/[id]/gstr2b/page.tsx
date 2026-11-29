import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { connection } from 'next/server';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { checkIsDemoMode } from '@/lib/env';
import { getDevClientById, withDemoTimeout } from '@/lib/auth/dev-mock';
import { requireFirmRole } from '@/lib/auth/roles';
import { getClientById } from '@/lib/clients/queries';
import { getGstr2bImports, type Gstr2bImportListItem } from '@/lib/gstr2b/queries';
import { ClientHeader } from '@/components/clients/ClientHeader';
import { DetailTabs } from '@/components/clients/DetailTabs';
import { Gstr2bManager } from '@/components/gstr2b/Gstr2bManager';
import { ContextualEmptyState } from '@/components/nav/ContextualEmptyState';

export const metadata = {
  title: 'GSTR-2B & IMS Ledger | GST Saathi',
  description: 'Import and inspect GSTR-2B records and counterpart inward invoices.',
};

async function hasSupabaseAuthCookie(): Promise<boolean> {
  try {
    const cookieStore = await cookies();
    return cookieStore
      .getAll()
      .some((c) => c.name.startsWith('sb-') && c.name.includes('-auth-token'));
  } catch {
    return false;
  }
}

export default function ClientGstr2bPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/app/clients"
          className="inline-flex items-center text-sm font-medium text-muted hover:text-ink transition-colors min-h-[48px] py-2"
        >
          ← Back to clients
        </Link>
      </div>

      <Suspense fallback={<Gstr2bPageSkeleton />}>
        <Gstr2bContent params={params} />
      </Suspense>
    </div>
  );
}

async function Gstr2bContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const { id } = await params;
  const session = await requireFirmRole('staff');
  const demoMode = checkIsDemoMode();
  const hasAuthCookie = demoMode ? await hasSupabaseAuthCookie() : true;

  const now = new Date();
  now.setMonth(now.getMonth() - 1);
  const defaultReturnPeriod = `${String(now.getMonth() + 1).padStart(2, '0')}${now.getFullYear()}`;

  const [client, imports] = await Promise.all([
    demoMode
      ? withDemoTimeout(getClientById(id), () => getDevClientById(id), 1500)
      : getClientById(id),
    !demoMode || hasAuthCookie
      ? demoMode
        ? withDemoTimeout(getGstr2bImports(id), [] as Gstr2bImportListItem[], 1500)
        : getGstr2bImports(id)
      : Promise.resolve([] as Gstr2bImportListItem[]),
  ]);

  if (!client) {
    notFound();
  }

  const isFirmAdmin = session.firm.role === 'admin';

  return (
    <div className="space-y-6">
      <ClientHeader client={client} />

      <DetailTabs
        client={client}
        isFirmAdmin={isFirmAdmin}
        initialTab="gstr2b"
      >
        {imports.length === 0 && (
          <div className="mb-6">
            <ContextualEmptyState
              featureId="gstr2b-import"
              clientId={id}
              clientContext={{ hasClient: true }}
            />
          </div>
        )}
        <Gstr2bManager
          clientId={id}
          clientGstin={client.gstin}
          imports={imports}
          defaultReturnPeriod={defaultReturnPeriod}
        />
      </DetailTabs>
    </div>
  );
}

function Gstr2bPageSkeleton() {
  return (
    <div
      className="space-y-6 animate-pulse text-ink"
      role="status"
      aria-busy="true"
      aria-label="Loading GSTR-2B ledger"
    >
      <div className="h-24 rounded-xl border border-line bg-surface" />
      <div className="h-12 rounded-lg border border-line bg-surface w-full max-w-md" />
      <div className="h-64 rounded-xl border border-line bg-surface" />
      <div className="h-48 rounded-xl border border-line bg-surface" />
      <span className="sr-only">Loading...</span>
    </div>
  );
}
