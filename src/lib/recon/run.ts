'use server';

import { revalidatePath } from 'next/cache';
import { createServerClient } from '@/lib/supabase/server';
import { requireFirmRole } from '@/lib/auth/roles';
import { getRule } from '@/lib/rules/engine';
import { matchInvoices, type BooksInvoice, type Gstr2bInwardRecord } from './matcher';
import { classifyReconciliationResults } from './classifier';
import { calculateItcAtRiskReport, calculateItemItcAtRisk, toRupees } from './itc-risk';
import type { Database } from '@/lib/database.types';
import type { UserDecision } from '@/lib/domain/reconciliation';
import type { RuleSupabaseClient } from '@/lib/rules/types';

export interface StartReconciliationOptions {
  importId?: string;
}

export interface ReconciliationRunSummary {
  runId: string;
  totalRecords: number;
  totalItcAtRisk: number;
  matchedCount: number;
  mismatchCount: number;
  periodShiftCount: number;
  fuzzyMatchCount: number;
  missingIn2bCount: number;
  missingInBooksCount: number;
}

/**
 * Server action to execute deterministic reconciliation for a client and period.
 */
export async function startReconciliationRun(
  clientId: string,
  periodFp: string,
  options?: StartReconciliationOptions
): Promise<{ success: boolean; data?: ReconciliationRunSummary; error?: string }> {
  await requireFirmRole('staff');
  const supabase = await createServerClient<Database>();

  // 1. Verify Client
  const { data: client, error: clientErr } = await supabase
    .from('clients')
    .select('id, firm_id, gstin, trade_name, legal_name, scheme')
    .eq('id', clientId)
    .is('deleted_at', null)
    .single();

  if (clientErr || !client) {
    return { success: false, error: 'Client not found or access denied.' };
  }

  // 2. Fetch & validate GSTR-2B Import for this client and period
  let targetImportId = options?.importId;
  if (targetImportId) {
    const { data: explicitImport, error: impErr } = await supabase
      .from('gstr2b_imports')
      .select('id')
      .eq('id', targetImportId)
      .eq('client_id', clientId)
      .is('deleted_at', null)
      .maybeSingle();

    if (impErr || !explicitImport) {
      return { success: false, error: 'Selected GSTR-2B import not found or does not belong to this client.' };
    }
  } else {
    const { data: latestImport } = await supabase
      .from('gstr2b_imports')
      .select('id')
      .eq('client_id', clientId)
      .eq('return_period_fp', periodFp)
      .eq('status', 'completed')
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    targetImportId = latestImport?.id;
  }

  // 3. Fetch GSTR-2B inward records for target import
  let recordsRaw: Array<{
    id: string;
    doc_no: string;
    doc_no_norm: string;
    supplier_gstin: string;
    supplier_name: string | null;
    doc_date: string;
    taxable_value: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    is_credit_note: boolean;
    section: string;
  }> = [];

  if (targetImportId) {
    const { data, error: recErr } = await supabase
      .from('gstr2b_records')
      .select(
        'id, doc_no, doc_no_norm, supplier_gstin, supplier_name, doc_date, taxable_value, cgst, sgst, igst, cess, is_credit_note, section'
      )
      .eq('import_id', targetImportId)
      .is('deleted_at', null);

    if (recErr) {
      return { success: false, error: `Failed to fetch GSTR-2B records: ${recErr.message}` };
    }
    recordsRaw = (data as typeof recordsRaw) || [];
  }

  const records: Gstr2bInwardRecord[] = recordsRaw.map((r) => ({
    id: r.id,
    doc_no: r.doc_no,
    doc_no_norm: r.doc_no_norm,
    supplier_gstin: r.supplier_gstin,
    supplier_name: r.supplier_name,
    doc_date: r.doc_date,
    taxable_value: Number(r.taxable_value),
    cgst: Number(r.cgst),
    sgst: Number(r.sgst),
    igst: Number(r.igst),
    cess: Number(r.cess),
    is_credit_note: Boolean(r.is_credit_note),
    section: r.section,
    return_period_fp: periodFp,
  }));

  // 4. Fetch Approved Purchase Invoices for Client & Return Period
  const { data: invoicesRaw, error: invErr } = await supabase
    .from('invoices')
    .select(
      'id, invoice_no, invoice_no_norm, supplier_id, invoice_date, taxable_value, cgst, sgst, igst, cess, total, status, is_credit_note, suppliers(id, gstin, name)'
    )
    .eq('client_id', clientId)
    .eq('period_fp', periodFp)
    .eq('status', 'approved')
    .is('deleted_at', null);

  if (invErr) {
    return { success: false, error: `Failed to fetch approved invoices: ${invErr.message}` };
  }

  type InvoiceWithSupplierRow = {
    id: string;
    invoice_no: string;
    invoice_no_norm: string;
    supplier_id: string | null;
    invoice_date: string;
    taxable_value: number | string;
    cgst: number | string;
    sgst: number | string;
    igst: number | string;
    cess: number | string;
    total: number | string;
    status: string;
    is_credit_note?: boolean | null;
    suppliers:
      | { id: string; gstin: string; name: string | null }
      | Array<{ id: string; gstin: string; name: string | null }>
      | null;
  };

  const invoiceRows = (invoicesRaw as unknown as InvoiceWithSupplierRow[] | null) || [];

  const invoices: BooksInvoice[] = invoiceRows.map((i) => {
    const sup = Array.isArray(i.suppliers) ? i.suppliers[0] : i.suppliers;
    return {
      id: i.id,
      invoice_no: i.invoice_no,
      invoice_no_norm: i.invoice_no_norm,
      supplier_id: i.supplier_id,
      supplier_gstin: sup?.gstin || '',
      supplier_name: sup?.name || null,
      invoice_date: i.invoice_date,
      taxable_value: Number(i.taxable_value),
      cgst: Number(i.cgst),
      sgst: Number(i.sgst),
      igst: Number(i.igst),
      cess: Number(i.cess),
      total: Number(i.total),
      is_credit_note: Boolean(i.is_credit_note),
    };
  });

  // 5. Run Pure Multi-Pass Matcher with statutory amount tolerance from rules engine
  const ruleSupabase = supabase as unknown as RuleSupabaseClient;
  const toleranceRule = await getRule<number>('amount_tolerance', new Date(), {
    supabase: ruleSupabase,
  });
  const rawTol: unknown = toleranceRule?.value;
  const amountTol =
    typeof rawTol === 'number'
      ? rawTol
      : typeof rawTol === 'string' && rawTol.trim() !== ''
        ? Number(rawTol)
        : Number.NaN;
  const matchOptions = Number.isFinite(amountTol)
    ? { taxableTolerance: amountTol, taxTolerance: amountTol }
    : undefined;
  const rawMatches = matchInvoices(invoices, records, matchOptions);

  // 6. Run Pure IMS Classifier
  const isQrmp = client.scheme === 'qrmp';
  const classifiedResults = await classifyReconciliationResults(rawMatches, {
    isQrmp,
    supabase: ruleSupabase,
  });

  // 7. Calculate ITC at Risk Report
  const riskReport = calculateItcAtRiskReport(classifiedResults);

  // 8. Tally Summary Counts
  const counts = {
    matched: 0,
    fuzzy_match: 0,
    period_shift: 0,
    mismatch: 0,
    missing_in_2b: 0,
    missing_in_books: 0,
    total: classifiedResults.length,
  };

  for (const item of classifiedResults) {
    if (item.status in counts) {
      counts[item.status as keyof typeof counts] += 1;
    }
  }

  // 9. Prepare Payload for Atomic DB Insertion via RPC
  const resultsPayload = classifiedResults.map((item) => {
    const { riskPaise } = calculateItemItcAtRisk(item);
    return {
      invoice_id: item.invoice_id,
      gstr2b_record_id: item.gstr2b_record_id,
      status: item.status,
      match_pass: item.match_pass,
      diff_taxable: item.diff_taxable,
      diff_tax: item.diff_tax,
      itc_at_risk: toRupees(riskPaise),
      ims_suggestion: item.suggestion,
      suggestion_reason: item.reason,
      rule_id: item.rule_id,
      pending_deadline: item.deadline,
      diffs: item.diffs,
      user_decision: 'none',
    };
  });

  // 10. Call RPC run_reconciliation atomically (6-arg signature)
  const { data: rpcData, error: rpcErr } = await (
    supabase as unknown as {
      rpc: (
        fn: string,
        args: Record<string, unknown>
      ) => Promise<{ data: unknown; error: { message: string } | null }>;
    }
  ).rpc('run_reconciliation', {
    p_client_id: clientId,
    p_period_fp: periodFp,
    p_import_id: targetImportId || null,
    p_results: resultsPayload as unknown as import('@/lib/database.types').Json,
    p_counts: counts as unknown as import('@/lib/database.types').Json,
    p_total_itc_at_risk: riskReport.total_itc_at_risk,
  });

  if (rpcErr) {
    return { success: false, error: `Database reconciliation run failed: ${rpcErr.message}` };
  }

  const runId = (rpcData as { run_id: string })?.run_id;

  // 11. Revalidate routes
  revalidatePath(`/app/clients/${clientId}/reconciliation`);
  revalidatePath(`/app/clients/${clientId}/bills`);
  revalidatePath(`/app/clients/${clientId}/gstr2b`);
  revalidatePath('/app');

  return {
    success: true,
    data: {
      runId,
      totalRecords: counts.total,
      totalItcAtRisk: riskReport.total_itc_at_risk,
      matchedCount: counts.matched,
      mismatchCount: counts.mismatch,
      periodShiftCount: counts.period_shift,
      fuzzyMatchCount: counts.fuzzy_match,
      missingIn2bCount: counts.missing_in_2b,
      missingInBooksCount: counts.missing_in_books,
    },
  };
}

/**
 * Server action to update user decision on a reconciliation item.
 */
export async function setUserDecisionAction(
  resultId: string,
  decision: UserDecision,
  notes?: string
): Promise<{ success: boolean; error?: string }> {
  await requireFirmRole('staff');
  const supabase = await createServerClient<Database>();

  const { error } = await supabase.rpc('set_user_decision', {
    p_result_id: resultId,
    p_decision: decision,
    p_notes: notes || null,
  });

  if (error) {
    return { success: false, error: error.message };
  }

  return { success: true };
}

/**
 * Fetches latest reconciliation run for a client and period.
 */
export async function getLatestReconciliationRun(clientId: string, periodFp?: string) {
  try {
    const supabase = await createServerClient<Database>();

    let query = supabase
      .from('reconciliation_runs')
      .select('id, client_id, period_fp, import_id, status, started_at, finished_at, counts, total_itc_at_risk, created_at')
      .eq('client_id', clientId)
      .eq('status', 'completed')
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(1);

    if (periodFp) {
      query = query.eq('period_fp', periodFp);
    }

    const { data, error } = await query.maybeSingle();
    if (error) return null;
    return data;
  } catch {
    return null;
  }
}

/**
 * Fetches itemized reconciliation results with full invoice & 2B details for a run.
 */
export async function getReconciliationRunItems(runId: string) {
  try {
    const supabase = await createServerClient<Database>();

    const { data, error } = await supabase
      .from('reconciliation_results')
      .select(`
        id,
        run_id,
        invoice_id,
        gstr2b_record_id,
        status,
        match_pass,
        diff_taxable,
        diff_tax,
        itc_at_risk,
        ims_suggestion,
        suggestion_reason,
        rule_id,
        pending_deadline,
        diffs,
        user_decision,
        user_notes,
        decided_at,
        invoices (
          id,
          invoice_no,
          invoice_date,
          taxable_value,
          cgst,
          sgst,
          igst,
          cess,
          total,
          suppliers (id, gstin, name)
        ),
        gstr2b_records (
          id,
          doc_no,
          doc_date,
          taxable_value,
          cgst,
          sgst,
          igst,
          cess,
          supplier_gstin,
          supplier_name,
          is_credit_note,
          section
        )
      `)
      .eq('run_id', runId)
      .is('deleted_at', null)
      .order('created_at', { ascending: true });

    if (error) return [];
    return data || [];
  } catch {
    return [];
  }
}
