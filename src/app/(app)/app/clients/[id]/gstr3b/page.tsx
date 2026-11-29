import { Suspense } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import Link from 'next/link';
import { requireFirmRole } from '@/lib/auth/roles';
import { checkIsDemoMode } from '@/lib/env';
import { getDevClientById, withDemoTimeout } from '@/lib/auth/dev-mock';
import { getClientById } from '@/lib/clients/queries';
import { formatFp } from '@/lib/period';
import { getOrCreateGstr3bRunForClient } from '@/lib/gstr3b/queries';
import {
  buildGstr3bWorkingsCsv,
  buildGstr3bWorkingsHtml,
  buildPmt06AmountsSheet,
} from '@/lib/gstr3b/exports';
import { getServerLanguage } from '@/lib/i18n';
import { ClientHeader } from '@/components/clients/ClientHeader';
import { DetailTabs } from '@/components/clients/DetailTabs';
import { AccountantGstr3bClient } from '@/components/gstr3b/AccountantGstr3bClient';

export const metadata: Metadata = {
  title: 'GSTR-3B Pre-Filing Check & PMT-06 | GST Saathi',
  description:
    'Compare computed Table 3.1, 3.2, and Table 4 values against auto-populated GST portal JSON, review ITC utilization, and generate PMT-06 payment plans.',
};

function resolveReturnPeriod(rawPeriod: unknown): string {
  if (typeof rawPeriod === 'string' && /^(0[1-9]|1[0-2])20[0-9]{2}$/.test(rawPeriod.trim())) {
    return rawPeriod.trim();
  }
  const now = new Date();
  now.setMonth(now.getMonth() - 1);
  return formatFp(now.getMonth() + 1, now.getFullYear());
}

export default function ClientGstr3bPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ period?: string }>;
}) {
  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/app/clients"
          className="inline-flex items-center text-sm font-medium text-muted hover:text-ink transition-colors min-h-12 py-2"
        >
          ← Back to clients
        </Link>
      </div>

      <Suspense
        fallback={
          <div className="space-y-4 animate-pulse" role="status" aria-busy="true">
            <div className="h-24 rounded-xl border border-line bg-surface" />
            <div className="h-12 rounded-lg border border-line bg-surface w-full max-w-md" />
            <div className="h-64 rounded-xl border border-line bg-surface" />
          </div>
        }
      >
        <ClientGstr3bContent params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function ClientGstr3bContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ period?: string }>;
}) {
  await connection();
  const session = await requireFirmRole('staff');
  const { id: clientId } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const period = resolveReturnPeriod(resolvedSearchParams.period);

  const demoMode = checkIsDemoMode();
  const client = demoMode
    ? await withDemoTimeout(
        getClientById(clientId),
        () => getDevClientById(clientId),
        1500
      )
    : await getClientById(clientId);

  if (!client) {
    notFound();
  }

  const [{ run, diffs, portalSummary }, initialLang] = await Promise.all([
    getOrCreateGstr3bRunForClient(client.id, period),
    getServerLanguage(),
  ]);

  const clientDisplayName = client.names.trade_name || client.names.legal_name;
  const clientStateCode = client.gstin.slice(0, 2) || '27';
  const workingsCsv = buildGstr3bWorkingsCsv(
    run.computed,
    diffs,
    clientDisplayName,
    client.gstin
  );
  const workingsHtml = buildGstr3bWorkingsHtml(
    run.computed,
    diffs,
    clientDisplayName,
    client.gstin
  );
  const pmt06Csv = buildPmt06AmountsSheet(
    run.computed,
    clientDisplayName,
    client.gstin
  ).csv;

  return (
    <div className="space-y-6">
      <ClientHeader client={client} />

      <DetailTabs
        client={client}
        isFirmAdmin={session.firm.role === 'admin'}
        initialTab="returns"
      >
        <AccountantGstr3bClient
          key={period}
          clientId={client.id}
          clientName={clientDisplayName}
          clientGstin={client.gstin}
          clientScheme={client.scheme}
          clientStateCode={clientStateCode}
          firmName={session.firm.name}
          initialPeriod={period}
          initialRun={run}
          initialDiffs={diffs}
          initialPortalSummary={portalSummary}
          workingsCsv={workingsCsv}
          workingsHtml={workingsHtml}
          pmt06Csv={pmt06Csv}
          initialLang={initialLang}
        />
      </DetailTabs>
    </div>
  );
}
