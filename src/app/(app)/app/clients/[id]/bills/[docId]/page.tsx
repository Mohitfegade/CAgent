import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import { requireFirmRole } from '@/lib/auth/roles';
import { checkIsDemoMode } from '@/lib/env';
import { getClientById } from '@/lib/clients/queries';
import {
  DEV_MOCK_SESSION,
  getDevClientById,
  withDemoTimeout,
} from '@/lib/auth/dev-mock';
import { getBillDetail, type BillDetailData } from '@/lib/uploads/queries';
import {
  getSupplierHistory,
  type SupplierHistorySummary,
} from '@/lib/review/supplier-queries';
import { createServerClient } from '@/lib/supabase/server';
import type { Database } from '@/lib/database.types';
import { ReviewWorkspace } from './ReviewWorkspace';

export const instant = false;

interface PageProps {
  params: Promise<{ id: string; docId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { docId } = await params;
  return {
    title: `Review Bill ${docId.slice(0, 8)} – GST Saathi`,
    description: 'Interactive accountant review workspace for extracted purchase bills, statutory flags, and approvals.',
  };
}

/**
 * Bill Detail Skeleton for Next.js 16 Partial Prerendering and streaming Suspense.
 */
function DetailSkeleton() {
  return (
    <div
      className="space-y-6 animate-pulse"
      role="status"
      aria-label="Loading review workspace"
    >
      <div className="flex items-center gap-2">
        <div className="h-4 w-32 bg-surface rounded" />
        <span className="text-line">/</span>
        <div className="h-4 w-48 bg-surface rounded" />
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-line pb-4">
        <div className="space-y-2">
          <div className="h-7 w-64 bg-surface rounded" />
          <div className="h-4 w-40 bg-surface rounded" />
        </div>
        <div className="h-8 w-28 bg-surface rounded-lg" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
        <div className="md:col-span-6 lg:col-span-7 h-[560px] bg-surface rounded-xl border border-line" />
        <div className="md:col-span-6 lg:col-span-5 space-y-6">
          <div className="h-10 w-full bg-surface rounded-lg" />
          <div className="h-32 w-full bg-surface rounded-xl border border-line" />
          <div className="h-48 w-full bg-surface rounded-xl border border-line" />
          <div className="h-64 w-full bg-surface rounded-xl border border-line" />
        </div>
      </div>
      <span className="sr-only">Loading review workspace...</span>
    </div>
  );
}

const DEFAULT_DEMO_FIRM_ID = '11111111-1111-4111-8111-111111111111';

/**
 * Fallback demo bill data used only when in demo mode without active DB connectivity.
 */
function getDemoMockBillDetail(
  clientId: string,
  docId: string,
  firmId = DEFAULT_DEMO_FIRM_ID
): BillDetailData {
  const demoFlags: NonNullable<BillDetailData['invoice']>['flags'] = [
    {
      code: 'buyer_gstin_missing',
      severity: 'warning',
      field: 'buyer_gstin',
      message:
        'Recipient GSTIN omitted on invoice (Section 31(1)(b) CGST Rules; required for B2B ITC claim).',
    },
    {
      code: 'hsn_missing',
      severity: 'warning',
      field: 'line_items[0].hsn_code',
      message:
        'Line item lacks 4/6/8-digit HSN/SAC code (Notification No. 78/2020 - Central Tax).',
    },
  ];

  const demoFields: BillDetailData['fields'] = [
    {
      fieldPath: 'supplier_gstin',
      aiInitialValue: '27AABCA1234F1Z5',
      confidence: 0.98,
      finalValue: '27AABCA1234F1Z5',
    },
    {
      fieldPath: 'invoice_no',
      aiInitialValue: 'INV-2024-8841',
      confidence: 0.95,
      finalValue: 'INV-2024-8841',
    },
    {
      fieldPath: 'invoice_date',
      aiInitialValue: '2026-11-05',
      confidence: 0.94,
      finalValue: '2026-11-05',
    },
    {
      fieldPath: 'taxable_value',
      aiInitialValue: '45000',
      confidence: 0.96,
      finalValue: '45000',
    },
    {
      fieldPath: 'total',
      aiInitialValue: '53100',
      confidence: 0.97,
      finalValue: '53100',
    },
  ];

  const avgConfidence =
    demoFields.reduce((sum, f) => sum + f.confidence, 0) / demoFields.length;
  const penalties = demoFlags.reduce(
    (sum, flag) =>
      sum + (flag.severity === 'critical' ? 0.25 : flag.severity === 'warning' ? 0.05 : 0),
    0
  );
  const overallConfidence =
    Math.round(Math.max(0, Math.min(1, avgConfidence - penalties)) * 100) / 100;

  return {
    document: {
      id: docId,
      firmId,
      clientId: clientId,
      kind: 'purchase_bill',
      storagePath: `${clientId}/bills/${docId}/sample_bill.pdf`,
      originalName: 'INV-2024-8841.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 145820,
      status: 'needs_review',
      uploadedBy: null,
      periodFp: '112026',
      createdAt: '2026-11-10T10:30:00.000Z',
      updatedAt: '2026-11-10T10:30:00.000Z',
      flagsCount: demoFlags.length,
    },
    previewUrl: null,
    invoice: {
      id: 'inv-sample-1',
      invoiceNo: 'INV-2024-8841',
      invoiceDate: '2026-11-05',
      placeOfSupply: '27',
      taxableValue: 45000,
      cgst: 4050,
      sgst: 4050,
      igst: 0,
      cess: 0,
      roundOff: 0,
      total: 53100,
      status: 'needs_review',
      itcState: 'eligible',
      periodFp: '112026',
      flags: demoFlags,
    },
    supplier: {
      id: 'sup-sample-1',
      name: 'Apex Industrial Solutions Pvt Ltd',
      gstin: '27AABCA1234F1Z5',
      address:
        'Plot 42, MIDC Industrial Area, Andheri East, Mumbai, Maharashtra 400093',
    },
    lineItems: [
      {
        id: 'line-1',
        lineNo: 1,
        description: 'Industrial Safety Valves 2-inch Stainless Steel',
        hsn: null,
        qty: 10,
        unit: 'NOS',
        unitPrice: 2500,
        taxableValue: 25000,
        taxRate: 18,
        cgst: 2250,
        sgst: 2250,
        igst: 0,
        cess: 0,
        total: 29500,
      },
      {
        id: 'line-2',
        lineNo: 2,
        description: 'Pressure Gauge Assembly 0-100 PSI',
        hsn: '9026',
        qty: 8,
        unit: 'NOS',
        unitPrice: 2500,
        taxableValue: 20000,
        taxRate: 18,
        cgst: 1800,
        sgst: 1800,
        igst: 0,
        cess: 0,
        total: 23600,
      },
    ],
    fields: demoFields,
    overallConfidence,
  };
}

/**
 * Async request-time component wrapped in Suspense boundary.
 *
 * Rules:
 * - Awaits session check FIRST before any date/time reads (Next.js 16 requirement).
 * - Multi-tenant isolation verification.
 * - Interactive Accountant Review Workspace.
 * - Adheres strictly to light theme design tokens (ZERO hex codes).
 */
async function BillDetailContent({
  clientId,
  docId,
}: {
  clientId: string;
  docId: string;
}) {
  // 1. Establish request-time context FIRST via firm role guard
  const session = await requireFirmRole('staff');
  const demoMode = checkIsDemoMode();

  let hasAuthCookie = false;
  if (demoMode) {
    try {
      const cookieStore = await cookies();
      hasAuthCookie = cookieStore
        .getAll()
        .some((c) => c.name.startsWith('sb-') && c.name.includes('-auth-token'));
    } catch {
      // outside request context
    }
  }

  // 2. Fetch client (skip DB in Demo Mode without auth cookie; bound with timeout when cookie exists)
  const client =
    demoMode && !hasAuthCookie
      ? getDevClientById(clientId)
      : demoMode
        ? await withDemoTimeout(getClientById(clientId), () => getDevClientById(clientId), 1500)
        : await getClientById(clientId);

  if (!client) {
    notFound();
  }

  // 3. Fetch bill data
  let billData: BillDetailData | null = null;
  if (!demoMode || hasAuthCookie) {
    try {
      billData = demoMode
        ? await withDemoTimeout(getBillDetail(docId), null, 1500)
        : await getBillDetail(docId);
    } catch {
      billData = null;
    }
  }

  if (!billData && demoMode) {
    const demoFirmId = session.firm?.id || DEV_MOCK_SESSION.firm?.id || DEFAULT_DEMO_FIRM_ID;
    billData = getDemoMockBillDetail(clientId, docId, demoFirmId);
  }

  if (!billData) {
    notFound();
  }

  // Multi-tenant isolation verification: bill must belong to this client and firm
  if (
    billData.document.clientId !== clientId ||
    (billData.document.firmId && billData.document.firmId !== session.firm.id)
  ) {
    notFound();
  }

  // 4. Fetch supplier history (skip DB in Demo Mode without auth cookie)
  let supplierHistory: SupplierHistorySummary | null = null;
  if (!demoMode || hasAuthCookie) {
    try {
      const historyPromise = getSupplierHistory(
        clientId,
        billData.supplier?.gstin,
        billData.supplier?.name
      );
      supplierHistory = demoMode
        ? await withDemoTimeout(historyPromise, null, 1500)
        : await historyPromise;
    } catch {
      supplierHistory = null;
    }
  }

  // 5. Query live concurrency version and next exception document ID from database
  let invoiceVersion = 1;
  let nextDocId: string | null = null;
  const currentInvoiceId = billData.invoice?.id;

  if (!demoMode || hasAuthCookie) {
    const loadVersionAndNext = async (): Promise<{
      invoiceVersion: number;
      nextDocId: string | null;
    }> => {
      let resolvedVersion = 1;
      let resolvedNextDocId: string | null = null;

      const supabase = await createServerClient<Database>();
      const untyped = supabase as unknown as {
        from: (t: string) => {
          select: (c: string) => {
            eq: (c: string, v: string) => {
              maybeSingle: () => Promise<{ data: { id: string; version?: number } | null }>;
            };
          };
        };
      };

      if (currentInvoiceId) {
        const { data: invRow } = await untyped
          .from('invoices')
          .select('id, version')
          .eq('id', currentInvoiceId)
          .maybeSingle();

        if (invRow && typeof invRow.version === 'number') {
          resolvedVersion = invRow.version;
        }
      }

      // Find next bill needing review for this client
      const { data: nextDoc } = await supabase
        .from('documents')
        .select('id')
        .eq('client_id', clientId)
        .eq('status', 'needs_review')
        .neq('id', docId)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (nextDoc?.id) {
        resolvedNextDocId = nextDoc.id;
      }

      return {
        invoiceVersion: resolvedVersion,
        nextDocId: resolvedNextDocId,
      };
    };

    try {
      const result = demoMode
        ? await withDemoTimeout(
            loadVersionAndNext(),
            { invoiceVersion: 1, nextDocId: null },
            1500
          )
        : await loadVersionAndNext();
      invoiceVersion = result.invoiceVersion;
      nextDocId = result.nextDocId;
    } catch {
      // Offline/demo fallback
    }
  }

  const clientDisplayName = client.names.trade_name || client.names.legal_name || 'Client';

  return (
    <div className="space-y-6">
      {/* Breadcrumb Navigation with min 48px tap targets */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <Link
          href="/app/clients"
          className="hover:text-ink transition-colors min-h-[48px] inline-flex items-center py-2"
        >
          Clients
        </Link>
        <span aria-hidden="true" className="text-line">
          /
        </span>
        <Link
          href={`/app/clients/${clientId}`}
          className="hover:text-ink transition-colors min-h-[48px] inline-flex items-center py-2 max-w-[200px] truncate"
          title={clientDisplayName}
        >
          {clientDisplayName}
        </Link>
        <span aria-hidden="true" className="text-line">
          /
        </span>
        <Link
          href={`/app/clients/${clientId}/bills`}
          className="hover:text-ink transition-colors min-h-[48px] inline-flex items-center py-2"
        >
          Bills
        </Link>
        <span aria-hidden="true" className="text-line">
          /
        </span>
        <span className="font-medium text-ink truncate max-w-[220px]" aria-current="page">
          {billData.invoice?.invoiceNo || billData.document.originalName}
        </span>
      </nav>

      {/* Review Workspace Header */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-line pb-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Review Purchase Bill
          </h1>
          <p className="text-sm text-muted">
            File: {billData.document.originalName}
            {billData.invoice?.invoiceNo && ` · Invoice #${billData.invoice.invoiceNo}`}
          </p>
        </div>

        {/* Back Link to Bills List */}
        <Link
          href={`/app/clients/${clientId}/bills`}
          className="inline-flex items-center justify-center min-h-[48px] px-4 py-2.5 rounded-lg border border-line bg-background text-sm font-semibold text-ink hover:bg-surface transition-colors shrink-0"
        >
          ← Back to Bills
        </Link>
      </header>

      {/* Interactive Review Workspace Component */}
      {billData.invoice ? (
        <ReviewWorkspace
          clientId={clientId}
          clientGstin={client.gstin}
          clientDisplayName={clientDisplayName}
          document={billData.document}
          previewUrl={billData.previewUrl}
          invoice={billData.invoice}
          initialSupplier={billData.supplier}
          initialLineItems={billData.lineItems}
          fields={billData.fields}
          initialConfidence={billData.overallConfidence}
          initialVersion={invoiceVersion}
          initialSupplierHistory={supplierHistory}
          nextDocId={nextDocId}
        />
      ) : (
        <div className="rounded-xl border border-line bg-surface p-8 text-center space-y-3">
          <p className="text-base font-bold text-ink">No extracted invoice record found.</p>
          <p className="text-sm text-muted">
            This document may still be queued or processing. Please check back shortly.
          </p>
          <Link
            href={`/app/clients/${clientId}/bills`}
            className="inline-flex items-center justify-center min-h-[48px] px-6 py-2.5 rounded-lg bg-accent text-on-accent text-sm font-semibold hover:bg-accent-hover transition-colors"
          >
            Return to Bills
          </Link>
        </div>
      )}
    </div>
  );
}

/**
 * Accountant Purchase Bill Review Page
 * Route: /app/clients/[id]/bills/[docId]
 */
export default async function BillDetailPage({ params }: PageProps) {
  const { id: clientId, docId } = await params;

  return (
    <Suspense fallback={<DetailSkeleton />}>
      <BillDetailContent clientId={clientId} docId={docId} />
    </Suspense>
  );
}
