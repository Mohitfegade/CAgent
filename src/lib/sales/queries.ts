import { createServerClient } from '@/lib/supabase/server';
import { withDemoTimeout, DEMO_FIRM_ID } from '@/lib/auth/dev-mock';
import { checkIsDemoMode } from '@/lib/env';
import { toPaise, toRupees, addPaise } from '@/lib/money';
import { getStateName } from '@/lib/gst/state-codes';
import type { Database } from '@/lib/database.types';
import type { SalesDocType } from './import-csv';

export interface SalesInvoiceListItem {
  id: string;
  firmId: string;
  clientId: string;
  invoiceNo: string;
  invoiceDate: string;
  buyerGstin: string | null;
  buyerName: string | null;
  placeOfSupply: string;
  placeOfSupplyName: string;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  total: number;
  docType: SalesDocType;
  status: string;
  createdAt: string;
}

export interface SalesSummaryMetrics {
  totalInvoicesCount: number;
  totalTaxable: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  totalTax: number;
  totalAmount: number;
  b2bCount: number;
  b2cCount: number;
  creditNotesCount: number;
  creditNotesAmount: number;
}

// In-memory demo store for newly imported invoices during a demo session
const demoSalesStore = new Map<string, SalesInvoiceListItem[]>();

export function getDemoSalesInvoices(clientId: string): SalesInvoiceListItem[] {
  return demoSalesStore.get(clientId) ?? [];
}

export function addDemoSalesInvoices(clientId: string, newInvoices: SalesInvoiceListItem[]): void {
  const existing = demoSalesStore.get(clientId) ?? [];
  demoSalesStore.set(clientId, [...newInvoices, ...existing]);
}

export function clearDemoSalesInvoices(clientId: string): void {
  demoSalesStore.delete(clientId);
}

/**
 * Builds baseline synthetic mock sales invoices for demo mode.
 */
function buildInitialDemoSales(clientId: string): SalesInvoiceListItem[] {
  return [
    {
      id: 'd1000000-0000-4000-8000-000000000001',
      firmId: DEMO_FIRM_ID,
      clientId,
      invoiceNo: 'INV/2026/001',
      invoiceDate: '2026-04-02',
      buyerGstin: '27AABCT3518Q1ZV',
      buyerName: 'Shree Ganesh Traders',
      placeOfSupply: '27',
      placeOfSupplyName: 'Maharashtra',
      taxableValue: 45000.0,
      cgst: 4050.0,
      sgst: 4050.0,
      igst: 0.0,
      cess: 0.0,
      total: 53100.0,
      docType: 'tax_invoice',
      status: 'approved',
      createdAt: '2026-04-02T10:00:00Z',
    },
    {
      id: 'd1000000-0000-4000-8000-000000000002',
      firmId: DEMO_FIRM_ID,
      clientId,
      invoiceNo: 'INV/2026/002',
      invoiceDate: '2026-04-05',
      buyerGstin: '24AAACB2212M1Z8',
      buyerName: 'Ahmedabad Retail Mart',
      placeOfSupply: '24',
      placeOfSupplyName: 'Gujarat',
      taxableValue: 28000.0,
      cgst: 0.0,
      sgst: 0.0,
      igst: 5040.0,
      cess: 0.0,
      total: 33040.0,
      docType: 'tax_invoice',
      status: 'approved',
      createdAt: '2026-04-05T11:30:00Z',
    },
    {
      id: 'd1000000-0000-4000-8000-000000000003',
      firmId: DEMO_FIRM_ID,
      clientId,
      invoiceNo: 'INV/2026/003',
      invoiceDate: '2026-04-08',
      buyerGstin: null,
      buyerName: 'Counter Cash Sale (B2C)',
      placeOfSupply: '27',
      placeOfSupplyName: 'Maharashtra',
      taxableValue: 12500.0,
      cgst: 1125.0,
      sgst: 1125.0,
      igst: 0.0,
      cess: 0.0,
      total: 14750.0,
      docType: 'tax_invoice',
      status: 'approved',
      createdAt: '2026-04-08T15:45:00Z',
    },
    {
      id: 'd1000000-0000-4000-8000-000000000004',
      firmId: DEMO_FIRM_ID,
      clientId,
      invoiceNo: 'CN/2026/001',
      invoiceDate: '2026-04-12',
      buyerGstin: '27AABCT3518Q1ZV',
      buyerName: 'Shree Ganesh Traders',
      placeOfSupply: '27',
      placeOfSupplyName: 'Maharashtra',
      taxableValue: 5000.0,
      cgst: 450.0,
      sgst: 450.0,
      igst: 0.0,
      cess: 0.0,
      total: 5900.0,
      docType: 'credit_note',
      status: 'approved',
      createdAt: '2026-04-12T14:20:00Z',
    },
  ];
}

/**
 * Lists sales invoices for a specific client.
 * Bounded by 1500ms timeout in demo mode.
 */
export async function listSalesInvoices(clientId: string, limit = 50): Promise<SalesInvoiceListItem[]> {
  const isDemo = checkIsDemoMode();

  const runQuery = async (): Promise<SalesInvoiceListItem[]> => {
    const supabase = await createServerClient<Database>();
    const { data, error } = await supabase
      .from('sales_invoices')
      .select('*')
      .eq('client_id', clientId)
      .is('deleted_at', null)
      .order('invoice_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      throw error;
    }

    return (data || []).map((row) => ({
      id: row.id,
      firmId: row.firm_id,
      clientId: row.client_id,
      invoiceNo: row.invoice_no,
      invoiceDate: row.invoice_date,
      buyerGstin: row.buyer_gstin,
      buyerName: row.buyer_name,
      placeOfSupply: row.place_of_supply,
      placeOfSupplyName: getStateName(row.place_of_supply) ?? row.place_of_supply,
      taxableValue: Number(row.taxable_value || 0),
      cgst: Number(row.cgst || 0),
      sgst: Number(row.sgst || 0),
      igst: Number(row.igst || 0),
      cess: Number(row.cess || 0),
      total: Number(row.total || 0),
      docType: (row.doc_type as SalesDocType) || 'tax_invoice',
      status: row.status || 'draft',
      createdAt: row.created_at,
    }));
  };

  if (isDemo) {
    return withDemoTimeout(
      runQuery(),
      () => {
        const customImported = getDemoSalesInvoices(clientId);
        const baseline = buildInitialDemoSales(clientId);
        return [...customImported, ...baseline].slice(0, limit);
      },
      1500
    );
  }

  return runQuery();
}

/**
 * Computes sales summary metrics for a client.
 */
export async function getSalesSummary(clientId: string): Promise<SalesSummaryMetrics> {
  const invoices = await listSalesInvoices(clientId, 200);

  let totalTaxablePaise = BigInt(0);
  let totalCgstPaise = BigInt(0);
  let totalSgstPaise = BigInt(0);
  let totalIgstPaise = BigInt(0);
  let totalAmountPaise = BigInt(0);

  let b2bCount = 0;
  let b2cCount = 0;
  let creditNotesCount = 0;
  let creditNotesAmountPaise = BigInt(0);

  for (const inv of invoices) {
    const isCN = inv.docType === 'credit_note';
    const taxableP = toPaise(inv.taxableValue);
    const cgstP = toPaise(inv.cgst);
    const sgstP = toPaise(inv.sgst);
    const igstP = toPaise(inv.igst);
    const totalP = toPaise(inv.total);

    if (inv.buyerGstin) {
      b2bCount++;
    } else {
      b2cCount++;
    }

    if (isCN) {
      creditNotesCount++;
      creditNotesAmountPaise = addPaise(creditNotesAmountPaise, totalP);
      // Credit notes reduce net liability
      totalTaxablePaise -= taxableP;
      totalCgstPaise -= cgstP;
      totalSgstPaise -= sgstP;
      totalIgstPaise -= igstP;
      totalAmountPaise -= totalP;
    } else {
      totalTaxablePaise = addPaise(totalTaxablePaise, taxableP);
      totalCgstPaise = addPaise(totalCgstPaise, cgstP);
      totalSgstPaise = addPaise(totalSgstPaise, sgstP);
      totalIgstPaise = addPaise(totalIgstPaise, igstP);
      totalAmountPaise = addPaise(totalAmountPaise, totalP);
    }
  }

  const totalTaxPaise = addPaise(totalCgstPaise, totalSgstPaise, totalIgstPaise);

  return {
    totalInvoicesCount: invoices.length,
    totalTaxable: toRupees(totalTaxablePaise),
    totalCgst: toRupees(totalCgstPaise),
    totalSgst: toRupees(totalSgstPaise),
    totalIgst: toRupees(totalIgstPaise),
    totalTax: toRupees(totalTaxPaise),
    totalAmount: toRupees(totalAmountPaise),
    b2bCount,
    b2cCount,
    creditNotesCount,
    creditNotesAmount: toRupees(creditNotesAmountPaise),
  };
}
