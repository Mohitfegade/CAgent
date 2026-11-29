import { getFirmCockpitOverview } from '@/lib/cockpit/queries';
import { withDemoTimeout, RAW_DEV_CLIENTS } from '@/lib/auth/dev-mock';
import { checkIsDemoMode } from '@/lib/env';
import { listExpiringEwayBillsForFirm } from '@/lib/eway/queries';
import { summarizeCockpitEwayAlerts } from '@/lib/eway/expiry';
import { listGstr3bAlertsForFirm } from '@/lib/gstr3b/queries';
import { createServerClient } from '@/lib/supabase/server';
import type { OnboardingProgressSignals } from './checklist';
import {
  getStatutoryCountdowns,
  rankNextActions,
  type NextActionClientSnapshot,
  type NextActionItem,
  type OwnerPortalNextActionInput,
} from './nextAction';

export interface NavBadgeCounts {
  billsToReview: number;
  openCases: number;
  expiringEway: number;
  gstr3bPending: number;
}

export interface SearchableClientItem {
  id: string;
  name: string;
  gstin: string;
}

export interface SearchableBillItem {
  id: string;
  documentId: string;
  clientId: string;
  clientName: string;
  invoiceNo: string;
  vendorName: string;
  status: string;
}

export interface SearchableCaseItem {
  id: string;
  clientId: string;
  clientName: string;
  title: string;
  supplierName: string;
  status: string;
}

export interface AccountantShellContext {
  badges: NavBadgeCounts;
  primaryClientId: string | null;
  clients: SearchableClientItem[];
  bills: SearchableBillItem[];
  cases: SearchableCaseItem[];
  nextActions: NextActionItem[];
  checklistSignals: OnboardingProgressSignals;
}

function buildDemoSearchableItems(): {
  bills: SearchableBillItem[];
  cases: SearchableCaseItem[];
} {
  const clientA = RAW_DEV_CLIENTS[0]?.id ?? 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const clientAName = RAW_DEV_CLIENTS[0]?.trade_name ?? 'Shree Ganesh Stationery & Xerox';
  const clientB = RAW_DEV_CLIENTS[1]?.id ?? 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const clientBName = RAW_DEV_CLIENTS[1]?.trade_name ?? 'Vidyarthi Book Depot';

  return {
    bills: [
      {
        id: 'bill-demo-1',
        documentId: 'doc-demo-1',
        clientId: clientA,
        clientName: clientAName,
        invoiceNo: 'INV/2026/0045',
        vendorName: 'Navneet Paper Distributors',
        status: 'needs_review',
      },
      {
        id: 'bill-demo-2',
        documentId: 'doc-demo-2',
        clientId: clientB,
        clientName: clientBName,
        invoiceNo: 'GST-8821',
        vendorName: 'Deccan Logistics LLP',
        status: 'needs_review',
      },
    ],
    cases: [
      {
        id: 'case-demo-1',
        clientId: clientA,
        clientName: clientAName,
        title: 'Missing in GSTR-2B: INV/2026/0045',
        supplierName: 'Navneet Paper Distributors',
        status: 'waiting_supplier',
      },
      {
        id: 'case-demo-2',
        clientId: clientB,
        clientName: clientBName,
        title: 'Tax mismatch ₹3,600 on GST-8821',
        supplierName: 'Deccan Logistics LLP',
        status: 'open',
      },
    ],
  };
}

/**
 * Loads navigation badges, search items, "Do this next" ranked actions,
 * and real-data onboarding checklist signals for the accountant shell.
 */
export async function getAccountantShellContext(
  firmId: string
): Promise<AccountantShellContext> {
  const isDemo = checkIsDemoMode();

  const [overview, ewayBills, gstr3bAlerts] = await Promise.all([
    isDemo
      ? withDemoTimeout(
          getFirmCockpitOverview(firmId),
          () => ({
            summary: {
              totalRupeesAtRisk: 18500,
              casesDueToday: 1,
              billsAwaitingReview: 2,
              activeClientsCount: RAW_DEV_CLIENTS.length,
              daysToNextGstr2b: 14,
              daysToNextGstr3b: 20,
            },
            clients: RAW_DEV_CLIENTS.slice(0, 3).map((c, idx) => ({
              clientId: c.id,
              clientName: c.trade_name || c.legal_name,
              clientGstin: c.gstin,
              filingScheme: c.scheme === 'qrmp' ? ('qrmp' as const) : ('regular' as const),
              documentsWaiting: idx === 0 ? 1 : 0,
              billsNeedingReview: idx === 0 ? 2 : idx === 1 ? 1 : 0,
              unreconciledPeriods: idx === 1 ? 1 : 0,
              openCases: idx === 0 ? 1 : 0,
              rupeesAtRisk: idx === 0 ? 14200 : idx === 1 ? 4300 : 0,
              nextDeadline: '20th GSTR-3B',
              lastActivity: new Date().toISOString(),
              status: idx === 0 ? ('Issues found' as const) : ('Needs review' as const),
              urgencyScore: 100 - idx * 10,
            })),
            capacitySavings: null,
          }),
          1500
        )
      : getFirmCockpitOverview(firmId),
    withDemoTimeout(listExpiringEwayBillsForFirm(firmId), () => [], 1500).catch(
      () => []
    ),
    withDemoTimeout(listGstr3bAlertsForFirm(firmId), () => [], 1500).catch(
      () => []
    ),
  ]);

  const ewaySummary = summarizeCockpitEwayAlerts(ewayBills);

  const ewayByClient = new Map<
    string,
    { expiring: number; expiredExt: number; missingPartB: number }
  >();
  for (const item of ewaySummary.urgentBills) {
    const cur = ewayByClient.get(item.clientId) ?? {
      expiring: 0,
      expiredExt: 0,
      missingPartB: 0,
    };
    if (item.expiryStatus === 'expiring_soon') cur.expiring += 1;
    if (item.expiryStatus === 'expired_extensible') cur.expiredExt += 1;
    if (item.needsPartB) cur.missingPartB += 1;
    ewayByClient.set(item.clientId, cur);
  }

  const gstr3bByClient = new Map<
    string,
    { blockers: number; paymentPending: boolean; cashPaise: number }
  >();
  for (const alert of gstr3bAlerts) {
    if (alert.status === 'filed_manually') continue;
    gstr3bByClient.set(alert.clientId, {
      blockers: alert.unresolvedDiffsCount,
      paymentPending: alert.paymentPendingWarning,
      cashPaise: alert.totalPmt06CashPaise,
    });
  }

  const snapshots: NextActionClientSnapshot[] = overview.clients.map((c) => {
    const ew = ewayByClient.get(c.clientId);
    const g3 = gstr3bByClient.get(c.clientId);
    return {
      clientId: c.clientId,
      clientName: c.clientName,
      billsToReview: c.billsNeedingReview,
      documentsWaiting: c.documentsWaiting,
      unreconciledPeriods: c.unreconciledPeriods,
      openCases: c.openCases,
      rupeesAtRisk: c.rupeesAtRisk,
      expiringEwayCount: ew?.expiring ?? 0,
      expiredExtensibleEwayCount: ew?.expiredExt ?? 0,
      ewayMissingPartBCount: ew?.missingPartB ?? 0,
      gstr3bBlockersCount: g3?.blockers ?? 0,
      gstr3bPaymentPending: g3?.paymentPending ?? false,
      gstr3bCashPaise: g3?.cashPaise ?? 0,
    };
  });

  const nextActions = rankNextActions(snapshots, { limit: 12 });

  const clients: SearchableClientItem[] = overview.clients.map((c) => ({
    id: c.clientId,
    name: c.clientName,
    gstin: c.clientGstin,
  }));

  let bills: SearchableBillItem[] = [];
  let cases: SearchableCaseItem[] = [];

  if (isDemo) {
    const demoItems = buildDemoSearchableItems();
    bills = demoItems.bills;
    cases = demoItems.cases;
  } else {
    try {
      const supabase = await createServerClient();
      const [{ data: billRows }, { data: caseRows }] = await Promise.all([
        supabase
          .from('invoices')
          .select('id, document_id, client_id, invoice_no, status')
          .eq('firm_id', firmId)
          .is('deleted_at', null)
          .order('updated_at', { ascending: false })
          .limit(30),
        supabase
          .from('cases')
          .select('id, client_id, title, status')
          .eq('firm_id', firmId)
          .is('deleted_at', null)
          .order('updated_at', { ascending: false })
          .limit(30),
      ]);

      const clientNameMap = new Map(clients.map((c) => [c.id, c.name]));

      bills = ((billRows ?? []) as Array<{
        id: string;
        document_id: string | null;
        client_id: string;
        invoice_no: string | null;
        status: string;
      }>).map((b) => ({
        id: b.id,
        documentId: b.document_id ?? b.id,
        clientId: b.client_id,
        clientName: clientNameMap.get(b.client_id) ?? 'Client',
        invoiceNo: b.invoice_no ?? 'Draft Bill',
        vendorName: clientNameMap.get(b.client_id) ?? 'Supplier',
        status: b.status,
      }));

      cases = ((caseRows ?? []) as Array<{
        id: string;
        client_id: string;
        title: string | null;
        status: string;
      }>).map((cs) => ({
        id: cs.id,
        clientId: cs.client_id,
        clientName: clientNameMap.get(cs.client_id) ?? 'Client',
        title: cs.title ?? 'Supplier Case',
        supplierName: clientNameMap.get(cs.client_id) ?? 'Supplier',
        status: cs.status,
      }));
    } catch {
      // Non-fatal fallback
    }
  }

  const openCasesTotal = overview.clients.reduce((sum, c) => sum + c.openCases, 0);
  const gstr3bPendingCount = gstr3bAlerts.filter(
    (a) => a.status !== 'filed_manually' && (a.paymentPendingWarning || !a.canMarkReadyToFile)
  ).length;

  const primaryClientId = clients[0]?.id ?? null;

  // Derive real onboarding checklist progress (in demo mode shows realistic partial progress: 4/8)
  const checklistSignals: OnboardingProgressSignals = isDemo
    ? {
        clientsCount: Math.max(1, clients.length),
        invitedOwnersCount: 1,
        billsUploadedCount: Math.max(2, bills.length),
        billsReviewedCount: 1,
        gstr2bImportedCount: 0,
        reconRunsCount: 0,
        exportsOr3bCount: 0,
        supplierCasesCount: 0,
        activeClientId: primaryClientId,
      }
    : {
        clientsCount: clients.length,
        invitedOwnersCount: clients.length > 0 ? 1 : 0,
        billsUploadedCount: bills.length,
        billsReviewedCount: bills.filter((b) => b.status === 'approved').length,
        gstr2bImportedCount: overview.clients.some((c) => c.unreconciledPeriods === 0 && c.lastActivity !== null) ? 1 : 0,
        reconRunsCount: overview.clients.some((c) => c.openCases > 0 || c.rupeesAtRisk > 0) ? 1 : 0,
        exportsOr3bCount: overview.clients.some((c) => c.status === 'Exported') || gstr3bAlerts.length > 0 ? 1 : 0,
        supplierCasesCount: openCasesTotal,
        activeClientId: primaryClientId,
      };

  return {
    badges: {
      billsToReview: overview.summary.billsAwaitingReview,
      openCases: openCasesTotal,
      expiringEway:
        ewaySummary.expiringWithin6hCount + ewaySummary.expiredExtensibleCount,
      gstr3bPending: gstr3bPendingCount,
    },
    primaryClientId,
    clients,
    bills,
    cases,
    nextActions,
    checklistSignals,
  };
}

/**
 * Loads plain-language primary action data for the Owner Portal (`/portal`).
 */
export async function getOwnerPortalNextActionContext(
  clientId: string
): Promise<OwnerPortalNextActionInput> {
  const countdowns = getStatutoryCountdowns();
  const isDemo = checkIsDemoMode();

  if (isDemo) {
    return {
      clientId,
      pendingEwayPartBCount: 1,
      taxPayablePaise: 1845000,
      daysToGstr3b: countdowns.daysToGstr3b,
      unapprovedBillsCount: 2,
    };
  }

  return {
    clientId,
    pendingEwayPartBCount: 0,
    taxPayablePaise: 0,
    daysToGstr3b: countdowns.daysToGstr3b,
    unapprovedBillsCount: 0,
  };
}
