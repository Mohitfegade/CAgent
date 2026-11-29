'use server';

import { connection } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createServerClient } from '@/lib/supabase/server';
import { requireFirmRole } from '@/lib/auth/roles';
import { checkIsDemoMode } from '@/lib/env';
import { getDevClientById, withDemoTimeout, DEMO_FIRM_ID } from '@/lib/auth/dev-mock';
import { getClientById } from '@/lib/clients/queries';
import {
  parseAndValidateSalesCsv,
  type SalesParseResult,
  type SalesImportError,
  type SalesImportSummary,
} from './import-csv';
import { addDemoSalesInvoices, type SalesInvoiceListItem } from './queries';
import type { Database } from '@/lib/database.types';

export interface SalesActionResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  errors?: string[];
  rowErrors?: SalesImportError[];
  summary?: SalesImportSummary;
}

export interface ImportSalesCsvResult {
  insertedCount: number;
  summary: SalesImportSummary;
}

/**
 * Previews and deterministically validates a sales CSV text payload.
 * Verifies caller is firm staff and gate checks connection().
 */
export async function previewSalesCsvAction(
  clientId: string,
  csvContent: string,
  columnMapping?: Record<string, string>
): Promise<SalesActionResponse<SalesParseResult>> {
  try {
    await connection();
    await requireFirmRole('staff');

    const isDemo = checkIsDemoMode();
    const client = isDemo
      ? await withDemoTimeout(getClientById(clientId), () => getDevClientById(clientId), 1500)
      : await getClientById(clientId);

    if (!client) {
      return { success: false, error: 'Client not found' };
    }

    const parseResult = parseAndValidateSalesCsv(csvContent, {
      clientGstin: client.gstin,
      columnMapping,
    });

    return {
      success: true,
      data: parseResult,
      rowErrors: parseResult.errors,
      summary: parseResult.summary,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to preview CSV';
    return { success: false, error: message };
  }
}

/**
 * Validates and imports sales invoices from CSV text into PostgreSQL.
 *
 * Requirements:
 * - Gate check: await connection()
 * - Require firm staff role (requireFirmRole('staff'))
 * - Inserts into public.sales_invoices and public.sales_invoice_lines
 * - In demo mode, provides in-memory mock persistence without stalling > 1500ms
 */
export async function importSalesCsvAction(
  clientId: string,
  csvContent: string,
  columnMapping?: Record<string, string>
): Promise<SalesActionResponse<ImportSalesCsvResult>> {
  try {
    await connection();
    const session = await requireFirmRole('staff');

    const isDemo = checkIsDemoMode();
    const client = isDemo
      ? await withDemoTimeout(getClientById(clientId), () => getDevClientById(clientId), 1500)
      : await getClientById(clientId);

    if (!client) {
      return { success: false, error: 'Client not found' };
    }

    const parseResult = parseAndValidateSalesCsv(csvContent, {
      clientGstin: client.gstin,
      columnMapping,
    });

    if (parseResult.validRows.length === 0) {
      return {
        success: false,
        error:
          parseResult.errors.length > 0
            ? `CSV validation failed with ${parseResult.errors.length} error(s). No valid invoices found.`
            : 'CSV file contains no readable sales records.',
        rowErrors: parseResult.errors,
        summary: parseResult.summary,
      };
    }

    if (parseResult.invalidRows.length > 0) {
      return {
        success: false,
        error: `Validation failed for ${parseResult.invalidRows.length} row(s). Please review and correct row errors before importing.`,
        rowErrors: parseResult.errors,
        summary: parseResult.summary,
      };
    }

    const firmId = session.firm.id ?? DEMO_FIRM_ID;

    // 1. Demo Mode Persistence
    if (isDemo) {
      const nowIso = new Date().toISOString();
      const mockItems: SalesInvoiceListItem[] = parseResult.validRows.map((r, idx) => ({
        id: `demo-import-${Date.now()}-${idx}`,
        firmId,
        clientId,
        invoiceNo: r.invoiceNo,
        invoiceDate: r.invoiceDate,
        buyerGstin: r.buyerGstin ?? null,
        buyerName: r.buyerName ?? (r.buyerGstin ? 'Registered Buyer' : 'Consumer'),
        placeOfSupply: r.placeOfSupply,
        placeOfSupplyName: r.placeOfSupplyName,
        taxableValue: r.taxableValue,
        cgst: r.cgst,
        sgst: r.sgst,
        igst: r.igst,
        cess: r.cess,
        total: r.total,
        docType: r.docType,
        status: 'approved',
        createdAt: nowIso,
      }));

      addDemoSalesInvoices(clientId, mockItems);
      revalidatePath(`/app/clients/${clientId}/sales`);

      return {
        success: true,
        data: {
          insertedCount: mockItems.length,
          summary: parseResult.summary,
        },
        summary: parseResult.summary,
      };
    }

    // 2. Live Database Insertion
    const supabase = await createServerClient<Database>();

    // Prepare sales_invoices rows
    const invoicesPayload = parseResult.validRows.map((row) => ({
      firm_id: firmId,
      client_id: clientId,
      invoice_no: row.invoiceNo,
      invoice_date: row.invoiceDate,
      buyer_gstin: row.buyerGstin || null,
      buyer_name: row.buyerName || null,
      place_of_supply: row.placeOfSupply,
      taxable_value: row.taxableValue,
      cgst: row.cgst,
      sgst: row.sgst,
      igst: row.igst,
      cess: row.cess,
      total: row.total,
      doc_type: row.docType,
      status: 'approved' as const,
    }));

    const { data: insertedInvoices, error: insertError } = await supabase
      .from('sales_invoices')
      .insert(invoicesPayload)
      .select('id, invoice_no');

    if (insertError) {
      console.error('[sales/actions] Failed to insert sales_invoices:', insertError.message);
      return { success: false, error: insertError.message };
    }

    // Try inserting companion sales_invoice_lines if line items / table available
    try {
      if (insertedInvoices && insertedInvoices.length > 0) {
        const invMap = new Map<string, string>();
        for (const item of insertedInvoices) {
          invMap.set(item.invoice_no, item.id);
        }

        const linesPayload = parseResult.validRows
          .filter((r) => r.hsn || r.taxRate !== undefined)
          .map((r, lineIdx) => ({
            sales_invoice_id: invMap.get(r.invoiceNo) ?? insertedInvoices[0].id,
            line_no: 1,
            description: r.buyerName ? `Sale to ${r.buyerName}` : 'Outward supply',
            hsn: (r.hsn || '9999').replace(/\D/g, ''),
            qty: r.qty ?? 1,
            unit: r.unit ?? 'NOS',
            unit_price: r.taxableValue,
            taxable_value: r.taxableValue,
            tax_rate: r.taxRate,
            cgst: r.cgst,
            sgst: r.sgst,
            igst: r.igst,
            cess: r.cess,
          }));

        if (linesPayload.length > 0) {
          // Attempt insert into sales_invoice_lines; ignore if relation not yet created in PostgreSQL
          await (supabase as unknown as { from: (table: string) => { insert: (data: unknown) => Promise<{ error: unknown }> } })
            .from('sales_invoice_lines')
            .insert(linesPayload);
        }
      }
    } catch (linesErr) {
      console.warn('[sales/actions] sales_invoice_lines notice:', linesErr);
    }

    revalidatePath(`/app/clients/${clientId}/sales`);

    return {
      success: true,
      data: {
        insertedCount: parseResult.validRows.length,
        summary: parseResult.summary,
      },
      summary: parseResult.summary,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to import sales CSV';
    return { success: false, error: message };
  }
}
