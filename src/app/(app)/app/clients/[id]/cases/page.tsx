import { Suspense } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { requireFirmRole } from '@/lib/auth/roles';
import { checkIsDemoMode } from '@/lib/env';
import { getDevClientById, withDemoTimeout } from '@/lib/auth/dev-mock';
import { getClientById } from '@/lib/clients/queries';
import { ClientHeader } from '@/components/clients/ClientHeader';
import { DetailTabs } from '@/components/clients/DetailTabs';
import { listCasesQueue } from '@/lib/cases/queries';
import { CasesQueueList } from '@/components/cases/CasesQueueList';
import ClientCasesLoading from './loading';

export const metadata: Metadata = {
  title: 'Supplier Cases | GST Saathi',
  description: 'Manage supplier discrepancy follow-ups and reminder drafts for this client.',
};

async function ClientCasesContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const session = await requireFirmRole('staff');
  const { id: clientId } = await params;

  const demoMode = checkIsDemoMode();
  const client = demoMode
    ? await withDemoTimeout(getClientById(clientId), () => getDevClientById(clientId), 1500)
    : await getClientById(clientId);

  if (!client) {
    notFound();
  }

  const cases = await listCasesQueue({ clientId });

  return (
    <div className="space-y-6">
      <ClientHeader client={client} />
      <DetailTabs
        client={client}
        isFirmAdmin={session.firm.role === 'admin'}
        initialTab="cases"
      >
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-4">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-ink">
                Supplier Dispute Cases
              </h2>
              <p className="text-xs text-muted mt-0.5">
                Discrepancy items grouped by supplier with vernacular reminder drafts and audit trail.
              </p>
            </div>
          </div>

          <CasesQueueList cases={cases} clientId={clientId} isFirmQueue={false} />
        </div>
      </DetailTabs>
    </div>
  );
}

export default function ClientCasesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<ClientCasesLoading />}>
      <ClientCasesContent params={params} />
    </Suspense>
  );
}
