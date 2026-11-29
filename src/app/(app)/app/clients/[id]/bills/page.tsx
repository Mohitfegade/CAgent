import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { checkIsDemoMode } from '@/lib/env';
import {
  getDevClientById,
  getDevRawClientById,
  withDemoTimeout,
} from '@/lib/auth/dev-mock';
import { requireFirmRole } from '@/lib/auth/roles';
import { createServerClient } from '@/lib/supabase/server';
import { getClientById } from '@/lib/clients/queries';
import { handleCreatePreviewUrl as createScopedPreviewUrl } from '@/lib/uploads/actions';
import { parseDocumentStoragePath } from '@/lib/uploads/paths';
import {
  listDocuments,
  getDocumentStatusCounts,
  createPreviewUrl,
  type EnrichedDocumentListItem,
} from '@/lib/uploads/queries';
import { ClientHeader } from '@/components/clients/ClientHeader';
import { DetailTabs } from '@/components/clients/DetailTabs';
import { UploadPanel } from '@/components/uploads/UploadPanel';
import { DocumentList } from '@/components/uploads/DocumentList';
import {
  ExceptionsQueueHeader,
  BillPreviewButton,
  ExceptionsMonthFilter,
  type StatusBreakdown,
} from '@/components/review/ExceptionsQueueHeader';
import { formatINR } from '@/lib/money';
import { parseFp } from '@/lib/period';
import type { Client } from '@/lib/domain/tenancy';
import type { DocStatus } from '@/lib/uploads/types';

export const instant = false;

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

/** Formats standard date string (YYYY-MM-DD) into readable DD MMM YYYY */
function formatInvoiceDate(dateStr?: string | null): string {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const day = String(d.getDate()).padStart(2, '0');
    const months = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    return `${day} ${months[d.getMonth()]} ${d.getFullYear()}`;
  } catch {
    return dateStr;
  }
}

/** Formats return period "fp" (MMYYYY) into plain English month and year */
function formatPeriod(periodFp?: string | null): string {
  if (!periodFp || periodFp.length !== 6) return '—';
  try {
    const { monthName, year } = parseFp(periodFp);
    return `${monthName} ${year}`;
  } catch {
    return periodFp;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const demoMode = checkIsDemoMode();
  const client = demoMode
    ? await withDemoTimeout(getClientById(id), () => getDevClientById(id), 3000)
    : await getClientById(id);
  const name = client?.names.trade_name || client?.names.legal_name || 'Client';

  return {
    title: `Purchase Bills & Exceptions – ${name}`,
    description: `Manage purchase bills, resolve statutory exceptions, and batch approve clean invoices for ${name}.`,
  };
}

interface EnrichedExceptionItem extends EnrichedDocumentListItem {
  criticalFlagsCount: number;
  warningFlagsCount: number;
}

export default async function ClientBillsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    status?: string;
    month?: string;
    page?: string;
    view?: 'exceptions' | 'all';
  }>;
}) {
  const { id } = await params;
  const resolvedSearchParams = await searchParams;

  // 1. Verify staff session
  const session = await requireFirmRole('staff');
  const demoMode = checkIsDemoMode();
  const hasAuthCookie = demoMode ? await hasSupabaseAuthCookie() : true;

  // 2. Fetch client details
  const client = demoMode
    ? await withDemoTimeout(getClientById(id), () => getDevClientById(id), 3000)
    : await getClientById(id);
  if (!client) {
    notFound();
  }

  // Fetch full client record for deep tenancy attributes
  let rawRecord: unknown = null;
  if (demoMode && !hasAuthCookie) {
    rawRecord = getDevRawClientById(id);
  } else {
    try {
      const supabase = await createServerClient();
      const fetchRawClient = async () => {
        const { data } = await supabase
          .from('clients')
          .select('*')
          .eq('id', id)
          .eq('firm_id', session.firm.id)
          .maybeSingle();
        return data;
      };

      rawRecord = demoMode
        ? await withDemoTimeout(fetchRawClient(), () => getDevRawClientById(id), 3000)
        : await fetchRawClient();
    } catch {
      // Supabase offline in dev
    }

    if (!rawRecord && demoMode) {
      rawRecord = getDevRawClientById(id);
    }
  }

  const isFirmAdmin = session.firm.role === 'admin';
  const expectedClientId = id;
  const expectedFirmId =
    (rawRecord as { firm_id?: string } | null)?.firm_id ?? session.firm.id;

  // 3. Resolve filters & fetch documents and status counts
  const rawStatus = resolvedSearchParams?.status;
  const filterStatus: DocStatus | 'all' =
    rawStatus && rawStatus !== 'all' ? (rawStatus as DocStatus) : 'all';
  const filterMonth = resolvedSearchParams?.month || 'all';
  const parsedPage = resolvedSearchParams?.page
    ? Number.parseInt(resolvedSearchParams.page, 10)
    : 1;
  const pageNumber = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const emptyDocs: Awaited<ReturnType<typeof listDocuments>> = {
    items: [],
    total: 0,
    page: pageNumber,
    pageSize: 100,
    totalPages: 0,
  };
  const emptyCounts: Awaited<ReturnType<typeof getDocumentStatusCounts>> = {
    total: 0,
    uploaded: 0,
    queued: 0,
    processing: 0,
    needsReview: 0,
    done: 0,
    failed: 0,
  };

  let paginatedDocs = emptyDocs;
  let statusCounts = emptyCounts;

  if (!demoMode || hasAuthCookie) {
    try {
      const fetchDocsAndCounts = (): Promise<
        [
          Awaited<ReturnType<typeof listDocuments>>,
          Awaited<ReturnType<typeof getDocumentStatusCounts>>,
        ]
      > =>
        Promise.all([
          listDocuments(id, {
            status: filterStatus !== 'all' ? filterStatus : undefined,
            periodFp: filterMonth !== 'all' ? filterMonth : undefined,
            page: pageNumber,
            pageSize: 100,
          }),
          getDocumentStatusCounts(id),
        ]);

      const [docsResult, countsResult] = demoMode
        ? await withDemoTimeout(fetchDocsAndCounts(), [emptyDocs, emptyCounts], 3000)
        : await fetchDocsAndCounts();

      paginatedDocs = docsResult;
      statusCounts = countsResult;
    } catch {
      // Supabase offline or query error; fall back to empty documents state
    }
  }

  // 4. Fetch invoice records and extraction field confidences to identify clean bills and exceptions details
  interface InvoiceDataRow {
    id: string;
    document_id: string | null;
    status: string;
    flags: Array<{ code: string; message: string; severity?: string }>;
    total: number;
    supplier_name?: string | null;
  }

  const invoiceByDocId = new Map<string, InvoiceDataRow>();
  let cleanBillsCount = 0;
  let cleanBillsTotalAmount = 0;
  let draftInvoiceCount = 0;

  if (!demoMode || hasAuthCookie) {
    try {
      const supabase = await createServerClient();
      const untyped = supabase as unknown as {
        from: (t: string) => {
          select: (c: string) => {
            eq: (c: string, v: string) => {
              is: (c: string, v: null) => Promise<{
                data: Array<{
                  id: string;
                  document_id: string | null;
                  status: string;
                  flags: unknown;
                  total: number | string | null;
                  supplier?: { name?: string | null } | null;
                }> | null;
              }>;
            };
          };
        };
      };

      const { data: invRows } = await untyped
        .from('invoices')
        .select('id, document_id, status, flags, total, supplier:suppliers(name)')
        .eq('client_id', id)
        .is('deleted_at', null);

      if (Array.isArray(invRows)) {
        for (const inv of invRows) {
          const flags = Array.isArray(inv.flags)
            ? (inv.flags as Array<{ code: string; message: string; severity?: string }>)
            : [];
          const totalNum =
            typeof inv.total === 'number'
              ? inv.total
              : inv.total
                ? Number(inv.total)
                : 0;
          const supplierName = inv.supplier?.name ?? null;

          const invRecord: InvoiceDataRow = {
            id: inv.id,
            document_id: inv.document_id,
            status: inv.status,
            flags,
            total: totalNum,
            supplier_name: supplierName,
          };

          if (inv.document_id) {
            invoiceByDocId.set(inv.document_id, invRecord);
          }

          if (inv.status === 'draft') {
            draftInvoiceCount += 1;
          }

          // Evaluate candidate for clean batch approval
          // Criteria: status in ('draft', 'needs_review'), 0 critical flags, 0 warning flags
          if (inv.status === 'draft' || inv.status === 'needs_review') {
            const hasCriticalOrWarning = flags.some(
              (f) => f.severity === 'critical' || f.severity === 'warning'
            );
            if (!hasCriticalOrWarning) {
              cleanBillsCount += 1;
              cleanBillsTotalAmount += totalNum;
            }
          }
        }
      }
    } catch {
      // In offline or testing mode, fall back to clean count 0
    }
  }

  // 5. Compute Status Breakdown
  const statusBreakdown: StatusBreakdown = {
    needsReview: statusCounts.needsReview,
    draft: draftInvoiceCount,
    approved: statusCounts.done,
    rejected: statusCounts.failed,
    processing: statusCounts.processing + statusCounts.queued + statusCounts.uploaded,
  };

  // 6. View Routing
  // Default view: if view is omitted, defaults to 'exceptions' when statusCounts.needsReview > 0, else 'all'.
  const rawView = resolvedSearchParams?.view;
  const activeView: 'exceptions' | 'all' =
    rawView === 'exceptions' || rawView === 'all'
      ? rawView
      : statusCounts.needsReview > 0
        ? 'exceptions'
        : 'all';

  // 7. Prepare Exceptions List (when in exceptions view)
  // Filters documents where status is 'needs_review' (and optionally 'draft' with flags)
  const exceptionsDocs: EnrichedExceptionItem[] = [];
  const enrichedItems = paginatedDocs.items as EnrichedDocumentListItem[];
  for (const doc of enrichedItems) {
    const inv = invoiceByDocId.get(doc.id);
    const flags = inv?.flags ?? [];
    const criticalCount = flags.filter((f) => f.severity === 'critical').length;
    const warningCount = flags.filter((f) => f.severity === 'warning').length;
    const totalFlagsCount = flags.length || doc.flagsCount || 0;
    const invoiceStatus = inv?.status;

    const isException =
      doc.status === 'needs_review' ||
      (invoiceStatus === 'draft' && totalFlagsCount > 0);

    if (isException) {
      exceptionsDocs.push({
        ...doc,
        supplierName: inv?.supplier_name ?? doc.supplierName ?? null,
        flagsCount: totalFlagsCount,
        criticalFlagsCount: criticalCount,
        warningFlagsCount: warningCount,
      });
    }
  }

  // Sort exceptions: bills with highest flag count and critical flags at the top
  exceptionsDocs.sort((a, b) => {
    // 1. Critical flags count descending
    if (b.criticalFlagsCount !== a.criticalFlagsCount) {
      return b.criticalFlagsCount - a.criticalFlagsCount;
    }
    // 2. Total flags count descending
    const aTotal = a.flagsCount ?? 0;
    const bTotal = b.flagsCount ?? 0;
    if (bTotal !== aTotal) {
      return bTotal - aTotal;
    }
    // 3. Most recently updated/created first
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  // Extract distinct return periods from documents for month filter
  const availableMonths = Array.from(
    new Set(
      paginatedDocs.items
        .map((d) => d.periodFp)
        .filter((fp): fp is string => typeof fp === 'string' && fp.length === 6)
    )
  )
    .sort((a, b) => b.localeCompare(a))
    .map((fp) => ({ fp, label: formatPeriod(fp) }));

  // Server action for generating 5-minute signed preview URLs scoped to this firm & client
  async function handleCreatePreviewUrl(storagePath: string): Promise<string | null> {
    'use server';
    const actionSession = await requireFirmRole('staff');
    const parsed = parseDocumentStoragePath(storagePath);
    if (
      !parsed ||
      parsed.clientId !== expectedClientId ||
      parsed.firmId !== expectedFirmId ||
      parsed.firmId !== actionSession.firm.id
    ) {
      return null;
    }

    if (checkIsDemoMode()) {
      if (!(await hasSupabaseAuthCookie())) {
        return null;
      }
      return withDemoTimeout(createPreviewUrl(storagePath), null, 3000);
    }

    return createScopedPreviewUrl(expectedClientId, storagePath);
  }

  const clientDisplayName = client.names.trade_name || client.names.legal_name;

  return (
    <div className="space-y-6">
      {/* Breadcrumb navigation linking back to client overview */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <Link
          href="/app/clients"
          className="hover:text-ink transition-colors min-h-[48px] inline-flex items-center py-2"
        >
          Clients
        </Link>
        <span aria-hidden="true" className="text-line">/</span>
        <Link
          href={`/app/clients/${client.id}`}
          className="hover:text-ink transition-colors min-h-[48px] inline-flex items-center py-2"
        >
          {clientDisplayName}
        </Link>
        <span aria-hidden="true" className="text-line">/</span>
        <span className="text-ink font-semibold" aria-current="page">
          Bills
        </span>
      </nav>

      {/* Back button */}
      <div>
        <Link
          href={`/app/clients/${client.id}`}
          className="inline-flex items-center text-sm font-medium text-muted hover:text-ink transition-colors min-h-[48px] py-2"
        >
          ← Back to {clientDisplayName} overview
        </Link>
      </div>

      {/* Client Header (Client name, trade name, GSTIN, State, Scheme, Compliance status) */}
      <ClientHeader client={client} />

      {/* DetailTabs with Bills active, allowing seamless back-navigation to Overview */}
      <DetailTabs
        client={client}
        clientRecord={(rawRecord as unknown as Client) ?? null}
        isFirmAdmin={isFirmAdmin}
        initialTab="bills"
      >
        <div className="space-y-8 pt-2">
          {/* Section: Upload Panel */}
          <section aria-label="Upload purchase bills">
            <UploadPanel clientId={id} role="accountant" />
          </section>

          {/* Section: Exceptions Queue & Purchase Bills Management */}
          <section aria-label="Purchase bills and exceptions queue">
            <div className="space-y-6">
              {/* Exceptions Queue Header (Tabs, Counters & Batch Approve Button) */}
              <ExceptionsQueueHeader
                clientId={id}
                activeView={activeView}
                exceptionsCount={statusCounts.needsReview}
                allBillsCount={statusCounts.total}
                cleanBillsCount={cleanBillsCount}
                cleanBillsTotalAmount={cleanBillsTotalAmount}
                statusBreakdown={statusBreakdown}
                selectedMonth={filterMonth}
              />

              {/* View Content Branching */}
              {activeView === 'exceptions' ? (
                /* ================= Exceptions Queue View ================= */
                <div className="space-y-4">
                  {/* Month Filter Selector for Exceptions View */}
                  {availableMonths.length > 0 && (
                    <div className="flex items-center justify-between flex-wrap gap-3 pb-1 border-b border-line">
                      <div>
                        <h2 className="text-lg font-bold text-ink">
                          Exceptions Queue ({exceptionsDocs.length})
                        </h2>
                        <p className="text-xs text-muted">
                          Sorted with critical flags and highest exception counts at the top.
                        </p>
                      </div>

                      <ExceptionsMonthFilter
                        clientId={id}
                        activeView="exceptions"
                        selectedMonth={filterMonth}
                        availableMonths={availableMonths}
                      />
                    </div>
                  )}

                  {exceptionsDocs.length === 0 ? (
                    /* Plain English Empty State when 0 exceptions */
                    <div className="p-12 text-center rounded-xl border border-line bg-surface/30 space-y-4">
                      <div className="w-12 h-12 mx-auto rounded-full border-2 border-solid border-line flex items-center justify-center text-ink font-bold text-lg bg-surface">
                        ✓
                      </div>
                      <div className="space-y-1">
                        <h3 className="text-lg font-bold text-ink">
                          No bills need review
                        </h3>
                        <p className="text-sm text-muted max-w-md mx-auto">
                          No bills need review. All uploaded bills have been verified and approved.
                        </p>
                      </div>
                      <div className="pt-2">
                        <Link
                          href={`/app/clients/${id}/bills?view=all${
                            filterMonth !== 'all' ? `&month=${filterMonth}` : ''
                          }`}
                          className="inline-flex items-center justify-center min-h-[48px] px-5 py-2.5 rounded-[8px] bg-ink text-background hover:opacity-90 font-semibold text-sm transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          View all bills
                        </Link>
                      </div>
                    </div>
                  ) : (
                    /* Exceptions Queue Table & Mobile Cards */
                    <div className="space-y-4">
                      {/* Desktop Table View */}
                      <div className="hidden md:block overflow-x-auto rounded-xl border border-line bg-background">
                        <table className="w-full text-left text-sm">
                          <thead className="bg-surface border-b border-line text-xs font-semibold uppercase tracking-wider text-muted">
                            <tr>
                              <th scope="col" className="px-4 py-3">Document</th>
                              <th scope="col" className="px-4 py-3">Supplier</th>
                              <th scope="col" className="px-4 py-3">Invoice No</th>
                              <th scope="col" className="px-4 py-3">Invoice Date</th>
                              <th scope="col" className="px-4 py-3">Amount</th>
                              <th scope="col" className="px-4 py-3">Exceptions / Flags</th>
                              <th scope="col" className="px-4 py-3 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-line">
                            {exceptionsDocs.map((doc) => {
                              const hasCritical = doc.criticalFlagsCount > 0;

                              return (
                                <tr
                                  key={doc.id}
                                  className="hover:bg-surface/50 transition-colors"
                                >
                                  {/* Document Name */}
                                  <td className="px-4 py-3.5">
                                    <div className="font-semibold text-ink max-w-xs truncate">
                                      {doc.originalName}
                                    </div>
                                    <div className="text-xs text-muted">
                                      Uploaded {new Date(doc.createdAt).toLocaleDateString('en-IN')}
                                    </div>
                                  </td>

                                  {/* Supplier */}
                                  <td className="px-4 py-3.5 font-medium text-ink max-w-[200px] truncate">
                                    {doc.supplierName || '—'}
                                  </td>

                                  {/* Invoice No */}
                                  <td className="px-4 py-3.5 font-mono text-xs font-bold text-ink whitespace-nowrap">
                                    {doc.invoiceNo || '—'}
                                  </td>

                                  {/* Invoice Date */}
                                  <td className="px-4 py-3.5 text-xs text-ink whitespace-nowrap">
                                    {formatInvoiceDate(doc.invoiceDate)}
                                  </td>

                                  {/* Amount */}
                                  <td className="px-4 py-3.5 font-mono text-xs font-bold text-ink whitespace-nowrap">
                                    {doc.total !== undefined && doc.total !== null
                                      ? formatINR(doc.total)
                                      : '—'}
                                  </td>

                                  {/* Flags / Severity Badge */}
                                  <td className="px-4 py-3.5 whitespace-nowrap">
                                    <span
                                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-[6px] text-xs font-semibold ${
                                        hasCritical
                                          ? 'border-2 border-solid border-ink bg-surface text-ink'
                                          : 'border-2 border-dashed border-line bg-surface text-ink'
                                      }`}
                                    >
                                      {hasCritical ? (
                                        <>
                                          <span className="font-bold">• Critical:</span>
                                          <span>{doc.criticalFlagsCount}</span>
                                          <span className="text-muted text-[11px]">
                                            ({doc.flagsCount} total)
                                          </span>
                                        </>
                                      ) : (
                                        <>
                                          <span>{doc.flagsCount}</span>
                                          <span className="text-muted text-[11px]">
                                            flag{doc.flagsCount === 1 ? '' : 's'}
                                          </span>
                                        </>
                                      )}
                                    </span>
                                  </td>

                                  {/* Actions */}
                                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center justify-end gap-1">
                                      <Link
                                        href={`/app/clients/${id}/bills/${doc.id}`}
                                        className="inline-flex items-center justify-center min-h-[48px] px-3.5 py-2 text-sm font-semibold rounded-[8px] bg-ink text-background hover:opacity-90 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                                      >
                                        Review bill
                                      </Link>

                                      <BillPreviewButton
                                        storagePath={doc.storagePath}
                                        originalName={doc.originalName}
                                        onPreviewUrl={handleCreatePreviewUrl}
                                      />
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Mobile Stacked Cards View */}
                      <div className="block md:hidden space-y-4">
                        {exceptionsDocs.map((doc) => {
                          const hasCritical = doc.criticalFlagsCount > 0;

                          return (
                            <div
                              key={doc.id}
                              className="p-5 rounded-xl border border-line bg-surface space-y-4"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <h3 className="font-bold text-ink text-sm">
                                    {doc.supplierName || doc.originalName}
                                  </h3>
                                  <p className="text-xs text-muted">
                                    {doc.originalName}
                                  </p>
                                </div>

                                <span
                                  className={`inline-flex items-center px-2.5 py-1 rounded-[6px] text-xs font-bold ${
                                    hasCritical
                                      ? 'border-2 border-solid border-ink bg-background text-ink'
                                      : 'border border-line bg-background text-ink'
                                  }`}
                                >
                                  {hasCritical
                                    ? `${doc.criticalFlagsCount} Critical`
                                    : `${doc.flagsCount} Flags`}
                                </span>
                              </div>

                              <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-line">
                                <div>
                                  <span className="text-muted">Invoice No:</span>{' '}
                                  <span className="font-mono font-bold text-ink">
                                    {doc.invoiceNo || '—'}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-muted">Date:</span>{' '}
                                  <span className="text-ink">
                                    {formatInvoiceDate(doc.invoiceDate)}
                                  </span>
                                </div>
                                <div className="col-span-2">
                                  <span className="text-muted">Total:</span>{' '}
                                  <span className="font-mono font-bold text-ink text-sm">
                                    {doc.total !== undefined && doc.total !== null
                                      ? formatINR(doc.total)
                                      : '—'}
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
                                <BillPreviewButton
                                  storagePath={doc.storagePath}
                                  originalName={doc.originalName}
                                  onPreviewUrl={handleCreatePreviewUrl}
                                />

                                <Link
                                  href={`/app/clients/${id}/bills/${doc.id}`}
                                  className="inline-flex items-center justify-center min-h-[48px] px-4 py-2 text-sm font-semibold rounded-[8px] bg-ink text-background hover:opacity-90 transition-opacity"
                                >
                                  Review bill
                                </Link>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* ================= All Bills View ================= */
                <div className="space-y-4">
                  <DocumentList
                    clientId={id}
                    initialDocuments={paginatedDocs.items}
                    statusCounts={statusCounts}
                    initialStatus={filterStatus}
                    initialMonth={filterMonth}
                    onPreviewUrl={handleCreatePreviewUrl}
                  />
                </div>
              )}
            </div>
          </section>
        </div>
      </DetailTabs>
    </div>
  );
}
