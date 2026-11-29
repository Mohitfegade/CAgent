import { createServerClient } from '@/lib/supabase/server';
import { withDemoTimeout } from '@/lib/auth/dev-mock';
import { checkIsDemoMode } from '@/lib/env';
import { listSalesInvoices, type SalesInvoiceListItem } from '@/lib/sales/queries';
import type {
  EwayBillRecord,
  EwayEventRecord,
  EwayPartA,
  EwayPartB,
  EwayStatus,
} from './types';

export interface EwayBillWithEvents {
  bill: EwayBillRecord;
  events: EwayEventRecord[];
}

interface EwayBillDbRow {
  id: string;
  firm_id: string;
  client_id: string;
  sales_invoice_id: string | null;
  status: EwayStatus;
  part_a: Partial<EwayPartA> | null;
  part_b: Partial<EwayPartB> | null;
  distance_km: number | null;
  ewb_number: string | null;
  generated_at: string | null;
  valid_until: string | null;
  extension_count: number;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

interface EwayEventDbRow {
  id: string;
  firm_id: string;
  client_id: string;
  eway_bill_id: string;
  actor_id: string | null;
  event_type: string;
  from_status: EwayStatus | null;
  to_status: EwayStatus | null;
  payload: Record<string, unknown> | null;
  created_at: string;
}

function mapRowToEwayBillRecord(row: EwayBillDbRow): EwayBillRecord {
  return {
    id: row.id,
    firmId: row.firm_id,
    clientId: row.client_id,
    salesInvoiceId: row.sales_invoice_id ?? null,
    status: row.status,
    partA: (row.part_a ?? {}) as Partial<EwayPartA>,
    partB: (row.part_b ?? {}) as Partial<EwayPartB>,
    distanceKm: row.distance_km ?? null,
    ewbNumber: row.ewb_number ?? null,
    generatedAt: row.generated_at ?? null,
    validUntil: row.valid_until ?? null,
    extensionCount: Number(row.extension_count ?? 0),
    version: Number(row.version ?? 1),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRowToEwayEventRecord(row: EwayEventDbRow): EwayEventRecord {
  return {
    id: row.id,
    firmId: row.firm_id,
    clientId: row.client_id,
    ewayBillId: row.eway_bill_id,
    actorId: row.actor_id ?? null,
    eventType: row.event_type,
    fromStatus: row.from_status ?? null,
    toStatus: row.to_status ?? null,
    payload: row.payload ?? {},
    createdAt: row.created_at,
  };
}

// =============================================================================
// In-Memory Demo Store (empty initial state, populated by demo actions/seed)
// =============================================================================

const demoEwayBillsStore = new Map<string, EwayBillRecord>();
const demoEwayEventsStore = new Map<string, EwayEventRecord[]>();

export function getDemoEwayBillById(ewayBillId: string): EwayBillRecord | null {
  return demoEwayBillsStore.get(ewayBillId) ?? null;
}

export function getDemoEwayBillsForClient(clientId: string): EwayBillRecord[] {
  return Array.from(demoEwayBillsStore.values())
    .filter((bill) => bill.clientId === clientId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getDemoExpiringEwayBills(firmId?: string): EwayBillRecord[] {
  return Array.from(demoEwayBillsStore.values())
    .filter(
      (bill) =>
        bill.status === 'generated' &&
        bill.validUntil !== null &&
        (!firmId || bill.firmId === firmId)
    )
    .sort((a, b) => (a.validUntil ?? '').localeCompare(b.validUntil ?? ''));
}

export function upsertDemoEwayBill(record: EwayBillRecord): void {
  demoEwayBillsStore.set(record.id, record);
}

export function getDemoEwayEvents(ewayBillId: string): EwayEventRecord[] {
  const events = demoEwayEventsStore.get(ewayBillId) ?? [];
  return [...events].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function appendDemoEwayEvent(event: EwayEventRecord): void {
  const existing = demoEwayEventsStore.get(event.ewayBillId) ?? [];
  demoEwayEventsStore.set(event.ewayBillId, [event, ...existing]);
}

export function clearDemoEwayStore(): void {
  demoEwayBillsStore.clear();
  demoEwayEventsStore.clear();
}

// =============================================================================
// Query Functions
// =============================================================================

/**
 * Lists all active (non-deleted) E-Way bills for a client.
 * In demo mode, falls back to the in-memory demo store if Supabase is unavailable.
 */
export async function listEwayBillsForClient(
  clientId: string
): Promise<EwayBillRecord[]> {
  const isDemo = checkIsDemoMode();

  const runQuery = async (): Promise<EwayBillRecord[]> => {
    const supabase = await createServerClient();
    const { data, error } = await supabase
      .from('eway_bills' as never)
      .select('*')
      .eq('client_id', clientId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (error) {
      throw error;
    }

    const rows = (data ?? []) as unknown as EwayBillDbRow[];
    return rows.map(mapRowToEwayBillRecord);
  };

  if (isDemo) {
    const dbBills = await withDemoTimeout(runQuery(), () => [] as EwayBillRecord[], 1500);
    const demoBills = getDemoEwayBillsForClient(clientId);
    if (demoBills.length === 0) {
      return dbBills;
    }
    const merged = new Map<string, EwayBillRecord>();
    for (const bill of dbBills) {
      merged.set(bill.id, bill);
    }
    for (const bill of demoBills) {
      merged.set(bill.id, bill);
    }
    return Array.from(merged.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  }

  return runQuery();
}

/**
 * Fetches a single E-Way bill by ID along with its audit log events.
 */
export async function getEwayBillById(
  ewayBillId: string
): Promise<EwayBillWithEvents | null> {
  const isDemo = checkIsDemoMode();

  const runQuery = async (): Promise<EwayBillWithEvents | null> => {
    const supabase = await createServerClient();

    const { data: billData, error: billError } = await supabase
      .from('eway_bills' as never)
      .select('*')
      .eq('id', ewayBillId)
      .is('deleted_at', null)
      .maybeSingle();

    if (billError) {
      throw billError;
    }

    if (!billData) {
      return null;
    }

    const { data: eventData, error: eventError } = await supabase
      .from('eway_events' as never)
      .select('*')
      .eq('eway_bill_id', ewayBillId)
      .order('created_at', { ascending: false });

    if (eventError) {
      throw eventError;
    }

    const bill = mapRowToEwayBillRecord(billData as unknown as EwayBillDbRow);
    const events = ((eventData ?? []) as unknown as EwayEventDbRow[]).map(
      mapRowToEwayEventRecord
    );

    return { bill, events };
  };

  if (isDemo) {
    const demoBill = getDemoEwayBillById(ewayBillId);
    if (demoBill) {
      return {
        bill: demoBill,
        events: getDemoEwayEvents(ewayBillId),
      };
    }
    return withDemoTimeout(runQuery(), null, 1500);
  }

  return runQuery();
}

/**
 * Lists generated E-Way bills with a valid_until timestamp for cockpit/calendar expiry tracking.
 */
export async function listExpiringEwayBillsForFirm(
  firmId?: string
): Promise<EwayBillRecord[]> {
  const isDemo = checkIsDemoMode();

  const runQuery = async (): Promise<EwayBillRecord[]> => {
    const supabase = await createServerClient();
    let query = supabase
      .from('eway_bills' as never)
      .select('*')
      .eq('status', 'generated')
      .not('valid_until', 'is', null)
      .is('deleted_at', null)
      .order('valid_until', { ascending: true });

    if (firmId) {
      query = query.eq('firm_id', firmId);
    }

    const { data, error } = await query;
    if (error) {
      throw error;
    }

    const rows = (data ?? []) as unknown as EwayBillDbRow[];
    return rows.map(mapRowToEwayBillRecord);
  };

  if (isDemo) {
    const dbBills = await withDemoTimeout(runQuery(), () => [] as EwayBillRecord[], 1500);
    const demoBills = getDemoExpiringEwayBills(firmId);
    if (demoBills.length === 0) {
      return dbBills;
    }
    const merged = new Map<string, EwayBillRecord>();
    for (const bill of dbBills) {
      merged.set(bill.id, bill);
    }
    for (const bill of demoBills) {
      merged.set(bill.id, bill);
    }
    return Array.from(merged.values())
      .filter((bill) => bill.status === 'generated' && bill.validUntil !== null)
      .sort((a, b) => (a.validUntil ?? '').localeCompare(b.validUntil ?? ''));
  }

  return runQuery();
}

/**
 * Compares sales_invoices against eway_bills for a client to surface invoices
 * that do not yet have an active (non-cancelled) E-Way Bill record.
 */
export async function listSalesInvoicesNeedingEway(
  clientId: string
): Promise<SalesInvoiceListItem[]> {
  const [invoices, ewayBills] = await Promise.all([
    listSalesInvoices(clientId, 100),
    listEwayBillsForClient(clientId),
  ]);

  const activeLinkedInvoiceIds = new Set(
    ewayBills
      .filter((bill) => bill.salesInvoiceId !== null && bill.status !== 'cancelled')
      .map((bill) => bill.salesInvoiceId as string)
  );

  return invoices.filter((inv) => !activeLinkedInvoiceIds.has(inv.id));
}
