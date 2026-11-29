import { Suspense } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import Link from 'next/link';
import { requireFirmRole } from '@/lib/auth/roles';
import { checkIsDemoMode } from '@/lib/env';
import { getDevClientById, withDemoTimeout } from '@/lib/auth/dev-mock';
import { getClientById } from '@/lib/clients/queries';
import { ClientHeader } from '@/components/clients/ClientHeader';
import { DetailTabs } from '@/components/clients/DetailTabs';
import { listSalesInvoices, getSalesSummary } from '@/lib/sales/queries';
import { SalesManager } from '@/components/sales/SalesManager';
import ClientSalesLoading from './loading';

export const metadata: Metadata = {
  title: 'Sales CSV Import & Outward Register | GST Saathi',
  description: 'Upload sales registers from CSV, calculate GST liabilities, and verify buyer GSTINs.',
};

export default function ClientSalesPage({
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

      <Suspense fallback={<ClientSalesLoading />}>
        <ClientSalesContent params={params} />
      </Suspense>
    </div>
  );
}

async function ClientSalesContent({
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

  const [invoices, summary] = await Promise.all([
    listSalesInvoices(clientId, 100),
    getSalesSummary(clientId),
  ]);

  return (
    <div className="space-y-6">
      <ClientHeader client={client} />

      <DetailTabs
        client={client}
        isFirmAdmin={session.firm.role === 'admin'}
        initialTab="returns"
      >
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-4">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-ink">
                Sales Invoices & GSTR-1 Register
              </h2>
              <p className="text-xs text-muted mt-0.5">
                Import outward invoices, auto-compute intra/inter-state tax splits, and validate statutory GST rates.
              </p>
            </div>
          </div>

          <SalesManager
            clientId={clientId}
            clientGstin={client.gstin}
            initialInvoices={invoices}
            summary={summary}
          />
        </div>
      </DetailTabs>
    </div>
  );
}
