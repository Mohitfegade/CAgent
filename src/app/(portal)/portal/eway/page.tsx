import type { Metadata } from 'next';
import React from 'react';
import { connection } from 'next/server';
import { checkIsDemoMode } from '@/lib/env';
import { withDemoTimeout } from '@/lib/auth/dev-mock';
import { requireClientAccess } from '@/lib/auth/roles';
import { createServerClient } from '@/lib/supabase/server';
import { PortalEwayClient } from '@/components/eway/PortalEwayClient';
import type { EwayBillRecord } from '@/lib/eway/types';

export const metadata: Metadata = {
  title: 'Goods Dispatch & Vehicle Details',
  description:
    'Enter truck number and delivery distance for your high-value bills.',
};

interface PortalEwayPageProps {
  searchParams?: Promise<{ client?: string }>;
}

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

async function listPortalEwayBills(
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
      .limit(50);

    const result = demoMode
      ? await withDemoTimeout(query, { data: [], error: null }, 2000)
      : await query;

    if (result?.data && Array.isArray(result.data) && result.data.length > 0) {
      return (result.data as DbEwayRow[]).map(mapDbRowToRecord);
    }
  } catch {
    // Fall through to demo sample when in demo mode
  }

  if (!demoMode) {
    return [];
  }

  const nowIso = new Date().toISOString();
  const todayDate = nowIso.slice(0, 10);
  return [
    {
      id: '22222222-2222-4222-8222-222222222201',
      firmId,
      clientId,
      salesInvoiceId: null,
      status: 'needs_eway',
      partA: {
        userGstin: clientGstin || '27AABCS1429B1ZS',
        docNo: 'BILL-104',
        docDate: todayDate,
        fromTrdName: clientName,
        fromPlace: 'Pune',
        fromPincode: 411001,
        fromStateCode: 27,
        toTrdName: 'Sahyadri Hardware & Tools',
        toPlace: 'Nashik',
        toPincode: 422001,
        toStateCode: 27,
        totInvValuePaise: 14750000,
      },
      partB: {
        transMode: 1,
        transDistanceKm: 210,
        vehicleNo: '',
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
      id: '22222222-2222-4222-8222-222222222202',
      firmId,
      clientId,
      salesInvoiceId: null,
      status: 'generated',
      partA: {
        userGstin: clientGstin || '27AABCS1429B1ZS',
        docNo: 'BILL-101',
        docDate: todayDate,
        fromTrdName: clientName,
        fromPlace: 'Pune',
        fromPincode: 411001,
        fromStateCode: 27,
        toTrdName: 'Deccan Electricals',
        toPlace: 'Belagavi',
        toPincode: 590001,
        toStateCode: 29,
        totInvValuePaise: 10030000,
      },
      partB: {
        transMode: 1,
        transDistanceKm: 340,
        vehicleNo: 'MH12PQ4821',
        transporterName: 'VRL Logistics',
      },
      distanceKm: 340,
      ewbNumber: '381009876543',
      generatedAt: nowIso,
      validUntil: new Date(Date.now() + 36 * 60 * 60 * 1000).toISOString(),
      extensionCount: 0,
      version: 3,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

export default async function PortalEwayPage({
  searchParams,
}: PortalEwayPageProps) {
  await connection();
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const requestedClientId = resolvedSearchParams.client;

  const session = await requireClientAccess(requestedClientId);
  const demoMode = checkIsDemoMode();

  const activeClient = session.currentClient ?? session.clients[0];
  const clientId = activeClient?.id ?? 'demo-client-1';
  const clientName = activeClient?.name ?? 'My Business';
  const clientGstin = '27AABCS1429B1ZS';
  const firmId = session.firm?.id ?? 'demo-firm-1';

  const initialBills = await listPortalEwayBills(
    clientId,
    firmId,
    clientName,
    clientGstin,
    demoMode
  );

  return (
    <PortalEwayClient
      clientId={clientId}
      clientName={clientName}
      initialBills={initialBills}
    />
  );
}
