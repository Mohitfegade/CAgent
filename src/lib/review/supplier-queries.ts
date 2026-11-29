import type { SupabaseClient } from '@supabase/supabase-js';
import { createServerClient } from '@/lib/supabase/server';
import { withDemoTimeout } from '@/lib/auth/dev-mock';
import { checkIsDemoMode, env } from '@/lib/env';
import type { Database } from '@/lib/database.types';

export interface SupplierHistorySummary {
  supplierId: string | null;
  supplierName: string;
  gstin: string | null;
  billsCount: number;
  totalSpend: number;
  firstBillDate: string | null;
  lastBillDate: string | null;
  lastInvoiceNo: string | null;
  isKnownSupplier: boolean;
  error?: string | null;
}

const SUPPLIER_HISTORY_ERROR_MESSAGE = 'Could not load supplier history.';

function buildEmptySupplierHistory(
  cleanGstin: string | null,
  cleanName: string | null,
  error?: string | null
): SupplierHistorySummary {
  return {
    supplierId: null,
    supplierName: cleanName || cleanGstin || (error ? 'Supplier' : 'New Supplier'),
    gstin: cleanGstin,
    billsCount: 0,
    totalSpend: 0,
    firstBillDate: null,
    lastBillDate: null,
    lastInvoiceNo: null,
    isKnownSupplier: false,
    ...(error ? { error } : {}),
  };
}

/**
 * Server query function retrieving historical context for a vendor of a given client.
 * Queries `public.invoices` and `public.suppliers` for the specified `client_id`.
 * Never fabricates supplier history or spend; on database errors returns an empty
 * summary with an `error` flag so callers can display an honest status message.
 */
export async function getSupplierHistory(
  clientId: string,
  supplierGstin?: string | null,
  supplierName?: string | null,
  customClient?: SupabaseClient<Database>
): Promise<SupplierHistorySummary | null> {
  const cleanGstin = supplierGstin ? supplierGstin.trim().toUpperCase() : null;
  const cleanName = supplierName ? supplierName.trim() : null;

  // Return null if neither identifier is provided
  if (!cleanGstin && !cleanName) {
    return null;
  }

  const isDemo = checkIsDemoMode();
  const isTestNoClient = process.env.NODE_ENV === 'test' && !customClient;
  const isPlaceholderUrl = env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder-project.supabase.co');

  // Short-circuit in standalone unit tests without a mock client or demo mode with placeholder DB
  if ((isDemo && !customClient && isPlaceholderUrl) || isTestNoClient) {
    return buildEmptySupplierHistory(cleanGstin, cleanName);
  }

  const runQuery = async (): Promise<SupplierHistorySummary> => {
    try {
      const supabase = customClient ?? (await createServerClient<Database>());

      // 1. Look up supplier row for this client
      let supplierRows: Array<{ id: string; name: string; gstin: string }> = [];

      if (cleanGstin) {
        const { data, error } = await supabase
          .from('suppliers')
          .select('id, name, gstin')
          .eq('client_id', clientId)
          .eq('gstin', cleanGstin)
          .is('deleted_at', null)
          .limit(1);

        if (error) {
          console.error('[supplier-queries] Failed to look up supplier by GSTIN:', error.message);
          return buildEmptySupplierHistory(cleanGstin, cleanName, SUPPLIER_HISTORY_ERROR_MESSAGE);
        }
        supplierRows = data || [];
      }

      // Fall back to matching by supplier name if GSTIN did not match or was not provided
      if (supplierRows.length === 0 && cleanName) {
        const { data, error } = await supabase
          .from('suppliers')
          .select('id, name, gstin')
          .eq('client_id', clientId)
          .ilike('name', cleanName)
          .is('deleted_at', null)
          .limit(1);

        if (error) {
          console.error('[supplier-queries] Failed to look up supplier by name:', error.message);
          return buildEmptySupplierHistory(cleanGstin, cleanName, SUPPLIER_HISTORY_ERROR_MESSAGE);
        }
        supplierRows = data || [];
      }

      // If no supplier row exists in public.suppliers
      if (supplierRows.length === 0) {
        return buildEmptySupplierHistory(cleanGstin, cleanName);
      }

      const matchedSupplier = supplierRows[0];

      // 2. Query invoices for this supplier and client
      const { data: invoiceRows, error: invError } = await supabase
        .from('invoices')
        .select('id, invoice_no, invoice_date, total, taxable_value')
        .eq('client_id', clientId)
        .eq('supplier_id', matchedSupplier.id)
        .is('deleted_at', null)
        .order('invoice_date', { ascending: false });

      if (invError) {
        console.error('[supplier-queries] Failed to query supplier invoice history:', invError.message);
        return buildEmptySupplierHistory(cleanGstin, cleanName, SUPPLIER_HISTORY_ERROR_MESSAGE);
      }

      const activeInvoices = invoiceRows || [];
      const billsCount = activeInvoices.length;

      if (billsCount === 0) {
        return {
          supplierId: matchedSupplier.id,
          supplierName: matchedSupplier.name || cleanName || '',
          gstin: matchedSupplier.gstin || cleanGstin,
          billsCount: 0,
          totalSpend: 0,
          firstBillDate: null,
          lastBillDate: null,
          lastInvoiceNo: null,
          isKnownSupplier: false,
        };
      }

      // Calculate total spend (numeric round to 2 decimals)
      const rawSpend = activeInvoices.reduce((sum, inv) => {
        const amount = Number(inv.total) || Number(inv.taxable_value) || 0;
        return sum + amount;
      }, 0);
      const totalSpend = Math.round((rawSpend + Number.EPSILON) * 100) / 100;

      // Latest bill
      const latestInv = activeInvoices[0];
      const lastBillDate = latestInv?.invoice_date || null;
      const lastInvoiceNo = latestInv?.invoice_no || null;

      // Earliest bill
      let firstBillDate: string | null = null;
      for (const inv of activeInvoices) {
        if (inv.invoice_date) {
          if (!firstBillDate || inv.invoice_date < firstBillDate) {
            firstBillDate = inv.invoice_date;
          }
        }
      }

      return {
        supplierId: matchedSupplier.id,
        supplierName: matchedSupplier.name || cleanName || '',
        gstin: matchedSupplier.gstin || cleanGstin,
        billsCount,
        totalSpend,
        firstBillDate,
        lastBillDate,
        lastInvoiceNo,
        isKnownSupplier: billsCount > 0,
      };
    } catch (err) {
      console.error('[supplier-queries] Unexpected error loading supplier history:', err);
      return buildEmptySupplierHistory(cleanGstin, cleanName, SUPPLIER_HISTORY_ERROR_MESSAGE);
    }
  };

  if (isDemo && !customClient) {
    return withDemoTimeout(
      runQuery(),
      () => buildEmptySupplierHistory(cleanGstin, cleanName),
      1500
    );
  }

  return runQuery();
}
