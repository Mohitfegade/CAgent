import { Suspense } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import Link from 'next/link';
import { requireFirmRole } from '@/lib/auth/roles';
import { checkIsDemoMode } from '@/lib/env';
import { getDevClientById, withDemoTimeout } from '@/lib/auth/dev-mock';
import { getClientById } from '@/lib/clients/queries';
import { createServerClient } from '@/lib/supabase/server';
import { ClientHeader } from '@/components/clients/ClientHeader';
import { DetailTabs } from '@/components/clients/DetailTabs';
import { AccountantEwayClient } from '@/components/eway/AccountantEwayClient';
import type { EwayBillRecord } from '@/lib/eway/types';

export const metadata: Metadata = {
  title: 'E-Way Bill Preparation & Tracking | GST Saathi',
  description:
    'Review Part A & Part B, validate consignments, export NIC Bulk JSON, and track 12-digit E-Way Bill numbers.',
};

interface DbEwayRow {
  id: string;
  firm_id: string;
  client_id: string;
  sales_invoice_id: string | null;
  status: EwayBillRecord['status'];
  part_a: EwayBillRecord['partA'];
  part_b: EwayBillRecord['partB'];
  distance_km: number | null;
  ewb_number: string | null;
  generated_at: string | null;
  valid_until: string | null;
  extension_count: number;
  version: number;
  created_at: string;
  updated_at: string;
}

function mapDbRowToRecord(row: DbEwayRow): EwayBillRecord {
  return {
    id: row.id,
    firmId: row.firm_id,
    clientId: row.client_id,
    salesInvoiceId: row.sales_invoice_id,
    status: row.status,
    partA: row.part_a ?? {},
    partB: row.part_b ?? {},
    distanceKm: row.distance_km,
    ewbNumber: row.ewb_number,
    generatedAt: row.generated_at,
    validUntil: row.valid_until,
    extensionCount: row.extension_count ?? 0,
    version: row.version ?? 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function listClientEwayBills(
  clientId: string,
  firmId: string,
  clientName: string,
  clientGstin: string,
  demoMode: boolean
): Promise<EwayBillRecord[]> {
  try {
    const supabase = await createServerClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const query = (supabase as any)
      .from('eway_bills')
      .select(
        'id, firm_id, client_id, sales_invoice_id, status, part_a, part_b, distance_km, ewb_number, generated_at, valid_until, extension_count, version, created_at, updated_at'
      )
      .eq('client_id', clientId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(100);

    const result = demoMode
      ? await withDemoTimeout(query, { data: [], error: null }, 2000)
      : await query;

    if (result?.data && Array.isArray(result.data) && result.data.length > 0) {
      return (result.data as DbEwayRow[]).map(mapDbRowToRecord);
    }
  } catch {
    // Fall through to demo sample when table or network is unavailable in demo mode
  }

  if (!demoMode) {
    return [];
  }

  const nowIso = new Date().toISOString();
  const todayDate = nowIso.slice(0, 10);
  return [
    {
      id: '11111111-1111-4111-8111-111111111101',
      firmId,
      clientId,
      salesInvoiceId: null,
      status: 'needs_eway',
      partA: {
        userGstin: clientGstin || '27AABCS1429B1ZS',
        supplyType: 'O',
        subSupplyType: 1,
        docType: 'INV',
        docNo: 'INV-2026-104',
        docDate: todayDate,
        transType: 1,
        fromGstin: clientGstin || '27AABCS1429B1ZS',
        fromTrdName: clientName,
        fromPlace: 'Pune',
        fromPincode: 411001,
        fromStateCode: 27,
        actualFromStateCode: 27,
        toGstin: '27AAACC4175D1Z5',
        toTrdName: 'Sahyadri Hardware & Tools',
        toPlace: 'Nashik',
        toPincode: 422001,
        toStateCode: 27,
        actualToStateCode: 27,
        totalValuePaise: 12500000,
        cgstValuePaise: 1125000,
        sgstValuePaise: 1125000,
        igstValuePaise: 0,
        totInvValuePaise: 14750000,
        mainHsnCode: '7318',
        itemList: [
          {
            itemNo: 1,
            productName: 'Industrial Fasteners',
            productDesc: 'MS Bolts & Nuts',
            hsnCode: '7318',
            quantity: 500,
            qtyUnit: 'NOS',
            taxableAmountPaise: 12500000,
            cgstRate: 9,
            sgstRate: 9,
            igstRate: 0,
            cessRate: 0,
            cessNonAdvolPaise: 0,
          },
        ],
      },
      partB: {
        transMode: 1,
        transDistanceKm: 210,
        vehicleNo: '',
        vehicleType: 'R',
      },
      distanceKm: 210,
      ewbNumber: null,
      generatedAt: null,
      validUntil: null,
      extensionCount: 0,
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: '11111111-1111-4111-8111-111111111102',
      firmId,
      clientId,
      salesInvoiceId: null,
      status: 'ready',
      partA: {
        userGstin: clientGstin || '27AABCS1429B1ZS',
        supplyType: 'O',
        subSupplyType: 1,
        docType: 'INV',
        docNo: 'INV-2026-103',
        docDate: todayDate,
        transType: 1,
        fromGstin: clientGstin || '27AABCS1429B1ZS',
        fromTrdName: clientName,
        fromPlace: 'Pune',
        fromPincode: 411001,
        fromStateCode: 27,
        actualFromStateCode: 27,
        toGstin: '29AABCU9603R1ZM',
        toTrdName: 'Deccan Electricals Pvt Ltd',
        toPlace: 'Belagavi',
        toPincode: 590001,
        toStateCode: 29,
        actualToStateCode: 29,
        totalValuePaise: 8500000,
        cgstValuePaise: 0,
        sgstValuePaise: 0,
        igstValuePaise: 1530000,
        totInvValuePaise: 10030000,
        mainHsnCode: '8544',
        itemList: [
          {
            itemNo: 1,
            productName: 'Armoured Copper Cable',
            productDesc: '4 Core 16sqmm',
            hsnCode: '8544',
            quantity: 200,
            qtyUnit: 'MTR',
            taxableAmountPaise: 8500000,
            cgstRate: 0,
            sgstRate: 0,
            igstRate: 18,
            cessRate: 0,
            cessNonAdvolPaise: 0,
          },
        ],
      },
      partB: {
        transMode: 1,
        transDistanceKm: 340,
        vehicleNo: 'MH12PQ4821',
        vehicleType: 'R',
        transporterName: 'VRL Logistics',
      },
      distanceKm: 340,
      ewbNumber: null,
      generatedAt: null,
      validUntil: null,
      extensionCount: 0,
      version: 2,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

export default function ClientEwayPage({
  params,
}: {
  params: Promise<{ id: string }>;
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
          <div className="space-y-4 animate-pulse">
            <div className="h-24 rounded-xl border border-line bg-surface" />
            <div className="h-64 rounded-xl border border-line bg-surface" />
          </div>
        }
      >
        <ClientEwayContent params={params} />
      </Suspense>
    </div>
  );
}

async function ClientEwayContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const session = await requireFirmRole('staff');
  const { id: clientId } = await params;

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

  const clientDisplayName = client.names.trade_name || client.names.legal_name;
  const initialBills = await listClientEwayBills(
    clientId,
    session.firm.id,
    clientDisplayName,
    client.gstin,
    demoMode
  );

  return (
    <div className="space-y-6">
      <ClientHeader client={client} />

      <DetailTabs
        client={client}
        isFirmAdmin={session.firm.role === 'admin'}
        initialTab="returns"
      >
        <AccountantEwayClient
          clientId={client.id}
          clientName={clientDisplayName}
          clientGstin={client.gstin}
          initialBills={initialBills}
        />
      </DetailTabs>
    </div>
  );
}
