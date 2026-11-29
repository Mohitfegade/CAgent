import { Suspense } from 'react';
import type { Metadata } from 'next';
import { connection } from 'next/server';
import { requireFirmRole } from '@/lib/auth/roles';
import { listClients } from '@/lib/clients/queries';
import type { ClientListItem } from '@/lib/clients/types';
import { formatFp } from '@/lib/period';
import {
  ComplianceCalendar,
  type CalendarClientInput,
  type ComplianceEventType,
  type SchemeType,
} from '@/components/cockpit/ComplianceCalendar';
import { EwayExpiryBanner } from '@/components/eway/EwayExpiryBanner';
import { Gstr3bAlertsBanner } from '@/components/gstr3b/Gstr3bAlertsBanner';
import { listExpiringEwayBillsForFirm } from '@/lib/eway/queries';
import { summarizeCockpitEwayAlerts } from '@/lib/eway/expiry';
import { listGstr3bAlertsForFirm } from '@/lib/gstr3b/queries';
import CalendarLoading from './loading';

export const instant = false;

export const metadata: Metadata = {
  title: 'Statutory Compliance Calendar',
  description:
    'Track upcoming GSTR-1, GSTR-2B auto-generation, and GSTR-3B filing dates across all client businesses.',
};

interface CalendarPageProps {
  searchParams?: Promise<{
    month?: string;
    scheme?: string;
    event?: string;
  }>;
}

async function CalendarContent({ searchParams }: CalendarPageProps) {
  // Step 1: Establish request context first (Next.js 16 dynamic rendering requirement)
  await connection();

  // Step 2: Ensure staff authorization
  await requireFirmRole('staff');

  // Step 3: Compute current statutory filing period safely at request time
  const now = new Date();
  // In GST statutory practice, in month M the accountant files returns for M-1
  const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const defaultFp = formatFp(prevMonthDate.getMonth() + 1, prevMonthDate.getFullYear());

  const search = searchParams ? await searchParams : {};
  const period =
    typeof search.month === 'string' && /^\d{6}$/.test(search.month.trim())
      ? search.month.trim()
      : defaultFp;

  // Step 4: Fetch active clients
  let clientItems: ClientListItem[] = [];
  try {
    const firstPage = await listClients({ page: 1 });
    clientItems = [...firstPage.items];
    if (firstPage.totalPages > 1) {
      for (let p = 2; p <= Math.min(firstPage.totalPages, 10); p++) {
        const next = await listClients({ page: p });
        clientItems.push(...next.items);
      }
    }
  } catch {
    clientItems = [];
  }

  const clientsInput: CalendarClientInput[] = clientItems.map((c) => ({
    id: c.id,
    name: c.names?.trade_name || c.names?.legal_name || 'Unnamed Client',
    gstin: c.gstin,
    stateCode: c.gstin && c.gstin.length >= 2 ? c.gstin.slice(0, 2) : '',
    stateName: c.state_name,
    scheme: c.scheme,
  }));

  const initialEventType =
    search.event === 'GSTR-1' || search.event === 'GSTR-2B Generation' || search.event === 'GSTR-3B'
      ? (search.event as ComplianceEventType)
      : 'all';

  const initialScheme =
    search.scheme === 'regular' || search.scheme === 'qrmp'
      ? (search.scheme as SchemeType)
      : 'all';

  const [ewayBills, gstr3bAlerts] = await Promise.all([
    listExpiringEwayBillsForFirm().catch(() => []),
    listGstr3bAlertsForFirm(undefined, now).catch(() => []),
  ]);
  const ewaySummary = summarizeCockpitEwayAlerts(ewayBills, now);

  return (
    <div className="space-y-6">
      <Gstr3bAlertsBanner alerts={gstr3bAlerts} />
      <EwayExpiryBanner summary={ewaySummary} />
      <ComplianceCalendar
        clients={clientsInput}
        period={period}
        referenceDate={now}
        initialEventType={initialEventType}
        initialScheme={initialScheme}
      />
    </div>
  );
}

export default function ComplianceCalendarPage({ searchParams }: CalendarPageProps) {
  return (
    <div className="space-y-6">
      <header className="border-b border-line pb-4">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
          Statutory Compliance Calendar
        </h1>
        <p className="mt-1 text-base text-muted">
          Statutory deadlines for GSTR-1, GSTR-2B auto-generation, and GSTR-3B computed scheme-aware per client business.
        </p>
      </header>

      <Suspense fallback={<CalendarLoading />}>
        <CalendarContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
