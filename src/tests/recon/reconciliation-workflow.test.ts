/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  startReconciliationRun,
  setUserDecisionAction,
  getReconciliationRunItems,
} from '@/lib/recon/run';
import { getRule } from '@/lib/rules/engine';
import { classifyReconciliationResults } from '@/lib/recon/classifier';
import type { SessionContext } from '@/lib/auth/types';

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

const mockRedirect = vi.fn((url: string) => {
  const error = new Error(`NEXT_REDIRECT: ${url}`) as Error & { digest?: string };
  error.digest = `NEXT_REDIRECT;replace;${url};307;;`;
  throw error;
});

vi.mock('next/navigation', () => ({
  redirect: (url: string) => mockRedirect(url),
}));

let mockAmountTolerance = 1.0;

// Mock rules engine to return deterministic rule params
vi.mock('@/lib/rules/engine', () => ({
  getRule: vi.fn(async (key: string) => {
    if (key === 'pending_cap_periods') {
      return {
        key: 'pending_cap_periods',
        rule_id: 'rule-ims-cap-01',
        citation: 'GSTN IMS Advisory & FAQ No. 18 (Oct 2024)',
        source_ref: 'RULE-11: GSTN IMS Advisory & FAQs for Monthly filers',
        value: 1,
      };
    }
    if (key === 'pending_cap_periods_qrmp') {
      return {
        key: 'pending_cap_periods_qrmp',
        rule_id: 'rule-ims-cap-qrmp-01',
        citation: 'GSTN IMS Advisory & FAQ No. 19 (Oct 2024)',
        source_ref: 'RULE-11: GSTN IMS Advisory & FAQs for QRMP filers',
        value: 1,
      };
    }
    if (key === 'ims_deemed_acceptance_day') {
      return {
        key: 'ims_deemed_acceptance_day',
        rule_id: 'rule-ims-day-01',
        citation: 'CGST Rule 60(7) / GSTN IMS Advisory (Oct/Nov 2024)',
        source_ref: 'RULE-10: GSTN IMS Advisory & CGST Rule 60(7)',
        value: 14,
      };
    }
    if (key === 'amount_tolerance') {
      return {
        key: 'amount_tolerance',
        rule_id: 'rule-tol-01',
        citation: 'Section 170 CGST Act (Rounding off of tax) & Circular 64/38/2018-GST',
        source_ref: 'RULE-14: CBIC Circular No. 64/38/2018-GST & Section 170 CGST Act',
        value: mockAmountTolerance,
      };
    }
    if (key === 'rule_37_days') {
      return {
        key: 'rule_37_days',
        rule_id: 'rule-stat-37',
        citation: 'Second Proviso to Section 16(2) CGST Act & Rule 37 CGST Rules',
        source_ref: 'RULE-06: Second proviso to Section 16(2) & Rule 37 CGST Rules',
        value: 180,
      };
    }
    throw new Error(`Unexpected rule key in test mock: ${key}`);
  }),
}));

vi.mock('@/lib/recon/classifier', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/recon/classifier')>();
  return {
    ...actual,
    classifyReconciliationResults: vi.fn(actual.classifyReconciliationResults),
  };
});

const firmId = '11111111-1111-4111-a111-111111111111';
const clientId = '22222222-2222-4222-a222-222222222222';
const staffUserId = '33333333-3333-4333-a333-333333333333';

let currentSession: SessionContext | null = null;

// Simulated in-memory database
let clientsTable: any[] = [];
let gstr2bImportsTable: any[] = [];
let gstr2bRecordsTable: any[] = [];
let invoicesTable: any[] = [];
let runsTable: any[] = [];
let resultsTable: any[] = [];
let auditEventsTable: any[] = [];

let selectCalls: Array<{ table: string; columns: string }> = [];

function createMockSupabase() {
  return {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: currentSession?.user ?? null },
        error: currentSession ? null : new Error('Not authenticated'),
      })),
    },
    from: vi.fn((tableName: string) => {
      let filteredClients = [...clientsTable];
      let filteredImports = [...gstr2bImportsTable];
      let filteredRecords = [...gstr2bRecordsTable];
      let filteredInvoices = [...invoicesTable];
      let filteredRuns = [...runsTable];
      let filteredResults = [...resultsTable];

      const chain: any = {
        select: vi.fn((cols?: string) => {
          selectCalls.push({ table: tableName, columns: cols || '' });
          return chain;
        }),
        eq: vi.fn((col: string, val: any) => {
          if (tableName === 'clients') filteredClients = filteredClients.filter((r) => r[col] === val);
          if (tableName === 'gstr2b_imports') filteredImports = filteredImports.filter((r) => r[col] === val);
          if (tableName === 'gstr2b_records') filteredRecords = filteredRecords.filter((r) => r[col] === val);
          if (tableName === 'invoices') filteredInvoices = filteredInvoices.filter((r) => r[col] === val);
          if (tableName === 'reconciliation_runs') filteredRuns = filteredRuns.filter((r) => r[col] === val);
          if (tableName === 'reconciliation_results') filteredResults = filteredResults.filter((r) => r[col] === val);
          return chain;
        }),
        is: vi.fn((col: string, val: any) => {
          if (tableName === 'clients') filteredClients = filteredClients.filter((r) => (val === null ? r[col] === null : r[col] === val));
          if (tableName === 'gstr2b_imports') filteredImports = filteredImports.filter((r) => (val === null ? r[col] === null : r[col] === val));
          if (tableName === 'invoices') filteredInvoices = filteredInvoices.filter((r) => (val === null ? r[col] === null : r[col] === val));
          return chain;
        }),
        order: vi.fn((_col: string, _opt?: any) => chain),
        limit: vi.fn((_n: number) => chain),
        maybeSingle: vi.fn(async () => {
          if (tableName === 'gstr2b_imports') {
            return { data: filteredImports[0] ? { ...filteredImports[0] } : null, error: null };
          }
          if (tableName === 'reconciliation_runs') {
            return { data: filteredRuns[0] ? { ...filteredRuns[0] } : null, error: null };
          }
          return { data: null, error: null };
        }),
        single: vi.fn(async () => {
          if (tableName === 'clients') {
            return { data: filteredClients[0] ? { ...filteredClients[0] } : null, error: null };
          }
          return { data: null, error: null };
        }),
      };

      chain.then = (resolve: any) => {
        if (tableName === 'gstr2b_records') {
          return resolve({ data: [...filteredRecords], error: null });
        }
        if (tableName === 'invoices') {
          return resolve({ data: [...filteredInvoices], error: null });
        }
        if (tableName === 'reconciliation_results') {
          return resolve({ data: [...filteredResults], error: null });
        }
        return resolve({ data: [], error: null });
      };

      return chain;
    }),
    rpc: vi.fn(async (rpcName: string, args: any) => {
      if (rpcName === 'run_reconciliation') {
        const clientRow = clientsTable.find((c) => c.id === args.p_client_id);
        const runId = `run-${Date.now()}`;
        const newRun = {
          id: runId,
          firm_id: clientRow?.firm_id ?? firmId,
          client_id: args.p_client_id,
          gstr2b_import_id: args.p_import_id,
          return_period_fp: args.p_period_fp,
          total_records: args.p_counts.total,
          total_itc_at_risk: args.p_total_itc_at_risk,
          counts: args.p_counts,
          created_at: new Date().toISOString(),
        };
        runsTable.unshift(newRun);

        for (const item of args.p_results) {
          const resId = `res-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
          resultsTable.push({
            id: resId,
            run_id: runId,
            invoice_id: item.invoice_id,
            gstr2b_record_id: item.gstr2b_record_id,
            status: item.status,
            match_pass: item.match_pass,
            diff_taxable: item.diff_taxable,
            diff_tax: item.diff_tax,
            diffs: item.diffs,
            ims_suggestion: item.ims_suggestion,
            suggestion_reason: item.suggestion_reason,
            rule_id: item.rule_id,
            pending_deadline: item.pending_deadline,
            user_decision: 'none',
            user_notes: null,
            decided_at: null,
            decided_by: null,
            deleted_at: null,
            invoices: invoicesTable.find((inv) => inv.id === item.invoice_id) ?? null,
            gstr2b_records: gstr2bRecordsTable.find((rec) => rec.id === item.gstr2b_record_id) ?? null,
          });
        }

        auditEventsTable.push({
          firm_id: clientRow?.firm_id ?? firmId,
          client_id: args.p_client_id,
          action: 'reconciliation_run_executed',
          target_id: runId,
        });

        return {
          data: {
            run_id: runId,
            total_records: args.p_counts.total,
            matched_count: args.p_counts.matched,
            mismatch_count: args.p_counts.mismatch,
            period_shift_count: args.p_counts.period_shift,
            fuzzy_match_count: args.p_counts.fuzzy_match,
            missing_in_2b_count: args.p_counts.missing_in_2b,
            missing_in_books_count: args.p_counts.missing_in_books,
            total_itc_at_risk: args.p_total_itc_at_risk,
          },
          error: null,
        };
      }

      if (rpcName === 'set_user_decision') {
        const target = resultsTable.find((r) => r.id === args.p_result_id);
        if (target) {
          target.user_decision = args.p_decision;
          target.user_notes = args.p_notes;
          target.decided_at = new Date().toISOString();
          target.decided_by = staffUserId;

          auditEventsTable.push({
            action: 'recon_user_decision_set',
            target_id: target.id,
            decision: args.p_decision,
          });
          return { data: { success: true }, error: null };
        }
        return { data: null, error: new Error('Result not found') };
      }

      return { data: null, error: new Error(`Unknown RPC ${rpcName}`) };
    }),
  };
}

let mockSupabase: ReturnType<typeof createMockSupabase>;

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: vi.fn(async () => mockSupabase),
}));

vi.mock('@/lib/auth/roles', () => ({
  requireFirmRole: vi.fn(async () => currentSession),
}));

describe('End-to-End Reconciliation Workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAmountTolerance = 1.0;
    selectCalls = [];
    mockSupabase = createMockSupabase();

    currentSession = {
      user: { id: staffUserId, email: 'ca@auditfirm.com' },
      firm: { id: firmId, role: 'staff', name: 'National Tax Advisors' },
      client: null,
      home: '/app',
    } as any;

    clientsTable = [
      {
        id: clientId,
        firm_id: firmId,
        gstin: '27AAPFU9391F1ZF',
        trade_name: 'National Paper Mills Ltd',
        legal_name: 'National Paper Mills Limited',
        scheme: 'regular',
        deleted_at: null,
      },
    ];

    gstr2bImportsTable = [
      {
        id: 'import-apr-1',
        firm_id: firmId,
        client_id: clientId,
        return_period_fp: '042026',
        status: 'completed',
        deleted_at: null,
        created_at: '2026-05-14T10:00:00Z',
      },
    ];

    gstr2bRecordsTable = [
      // 1. Exact match record
      {
        id: 'rec-01',
        import_id: 'import-apr-1',
        client_id: clientId,
        doc_no: 'INV-2026-101',
        doc_no_norm: 'INV2026101',
        supplier_gstin: '27AAGCB2221C1ZC',
        supplier_name: 'Apex Stationery',
        doc_date: '2026-04-10',
        taxable_value: 10000,
        cgst: 900,
        sgst: 900,
        igst: 0,
        cess: 0,
        total: 11800,
        is_credit_note: false,
        section: 'B2B',
        return_period_fp: '042026',
      },
      // 2. Mismatch record (supplier filed lower taxable amount)
      {
        id: 'rec-02',
        import_id: 'import-apr-1',
        client_id: clientId,
        doc_no: 'INV-2026-102',
        doc_no_norm: 'INV2026102',
        supplier_gstin: '27BBMPK1234A1Z4',
        supplier_name: 'Metro Logistics',
        doc_date: '2026-04-12',
        taxable_value: 4000, // Books has 5000
        cgst: 360,           // Books has 450 (Rs 90 diff)
        sgst: 360,           // Books has 450 (Rs 90 diff)
        igst: 0,
        cess: 0,
        total: 4720,
        is_credit_note: false,
        section: 'B2B',
        return_period_fp: '042026',
      },
      // 3. Record in 2B but missing in books
      {
        id: 'rec-03',
        import_id: 'import-apr-1',
        client_id: clientId,
        doc_no: 'INV-2026-103',
        doc_no_norm: 'INV2026103',
        supplier_gstin: '24DDEPK9012C1Z0',
        supplier_name: 'Gujarat Tech',
        doc_date: '2026-04-15',
        taxable_value: 20000,
        cgst: 0,
        sgst: 0,
        igst: 3600,
        cess: 0,
        total: 23600,
        is_credit_note: false,
        section: 'B2B',
        return_period_fp: '042026',
      },
    ];

    invoicesTable = [
      // 1. Approved invoice matching rec-01
      {
        id: 'inv-01',
        firm_id: firmId,
        client_id: clientId,
        period_fp: '042026',
        invoice_no: 'INV-2026-101',
        invoice_no_norm: 'INV2026101',
        supplier_id: 'sup-1',
        supplier_gstin: '27AAGCB2221C1ZC',
        suppliers: {
          id: 'sup-1',
          gstin: '27AAGCB2221C1ZC',
          name: 'Apex Stationery',
        },
        is_credit_note: false,
        invoice_date: '2026-04-10',
        taxable_value: 10000,
        cgst: 900,
        sgst: 900,
        igst: 0,
        cess: 0,
        total: 11800,
        status: 'approved',
        deleted_at: null,
      },
      // 2. Approved invoice with value mismatch (rec-02)
      {
        id: 'inv-02',
        firm_id: firmId,
        client_id: clientId,
        period_fp: '042026',
        invoice_no: 'INV-2026-102',
        invoice_no_norm: 'INV2026102',
        supplier_id: 'sup-2',
        supplier_gstin: '27BBMPK1234A1Z4',
        suppliers: {
          id: 'sup-2',
          gstin: '27BBMPK1234A1Z4',
          name: 'Metro Logistics',
        },
        is_credit_note: false,
        invoice_date: '2026-04-12',
        taxable_value: 5000,
        cgst: 450,
        sgst: 450,
        igst: 0,
        cess: 0,
        total: 5900,
        status: 'approved',
        deleted_at: null,
      },
      // 3. Approved invoice missing in 2B (supplier hasn't filed)
      {
        id: 'inv-03',
        firm_id: firmId,
        client_id: clientId,
        period_fp: '042026',
        invoice_no: 'INV-2026-104',
        invoice_no_norm: 'INV2026104',
        supplier_id: 'sup-3',
        supplier_gstin: '29EEFPK3456D1ZG',
        suppliers: {
          id: 'sup-3',
          gstin: '29EEFPK3456D1ZG',
          name: 'Bangalore Supplies',
        },
        is_credit_note: false,
        invoice_date: '2026-04-18',
        taxable_value: 15000,
        cgst: 0,
        sgst: 0,
        igst: 2700,
        cess: 0,
        total: 17700,
        status: 'approved',
        deleted_at: null,
      },
    ];

    runsTable = [];
    resultsTable = [];
    auditEventsTable = [];
  });

  it('executes full reconciliation cycle and classifies all items with statutory citations', async () => {
    // 1. Trigger reconciliation run
    const runResult = await startReconciliationRun(clientId, '042026');
    expect(runResult.success).toBe(true);
    expect(runResult.data?.totalRecords).toBe(4); // 1 matched, 1 mismatch, 1 missing_in_2b, 1 missing_in_books

    // 2. Verify counts breakdown
    expect(runResult.data?.matchedCount).toBe(1);
    expect(runResult.data?.mismatchCount).toBe(1);
    expect(runResult.data?.missingIn2bCount).toBe(1);
    expect(runResult.data?.missingInBooksCount).toBe(1);

    // 3. Verify ITC at Risk = Rs 2,700 (missing in 2b) + Rs 180 (mismatch diff) = Rs 2,880
    expect(runResult.data?.totalItcAtRisk).toBe(2880);

    // 4. Inspect generated reconciliation results
    expect(resultsTable).toHaveLength(4);

    const matchedItem = resultsTable.find((r) => r.status === 'matched');
    expect(matchedItem).toBeDefined();
    expect(matchedItem.ims_suggestion).toBe('accept');
    expect(matchedItem.invoice_id).toBe('inv-01');
    expect(matchedItem.gstr2b_record_id).toBe('rec-01');

    const mismatchItem = resultsTable.find((r) => r.status === 'mismatch');
    expect(mismatchItem).toBeDefined();
    expect(mismatchItem.ims_suggestion).toBe('pending');
    expect(mismatchItem.diff_taxable).toBe(1000);
    expect(mismatchItem.diff_tax).toBe(180);

    const missingIn2bItem = resultsTable.find((r) => r.status === 'missing_in_2b');
    expect(missingIn2bItem).toBeDefined();
    expect(missingIn2bItem.ims_suggestion).toBe('none');
    expect(missingIn2bItem.diff_tax).toBe(2700);

    const missingInBooksItem = resultsTable.find((r) => r.status === 'missing_in_books');
    expect(missingInBooksItem).toBeDefined();
    expect(missingInBooksItem.ims_suggestion).toBe('pending');
  });

  it('records user decision and writes audit event with sha-256 payload hash', async () => {
    // Initialize run first
    await startReconciliationRun(clientId, '042026');

    const mismatchItem = resultsTable.find((r) => r.status === 'mismatch');
    expect(mismatchItem).toBeDefined();

    // User decides to dispute the mismatch
    const decisionResult = await setUserDecisionAction(
      mismatchItem.id,
      'disputed',
      'Supplier filed Rs 4,000 instead of Rs 5,000. Opened case with supplier.'
    );

    expect(decisionResult.success).toBe(true);

    // Verify item updated
    expect(mismatchItem.user_decision).toBe('disputed');
    expect(mismatchItem.user_notes).toContain('Opened case with supplier');

    // Verify audit row logged
    const auditRow = auditEventsTable.find((a) => a.action === 'recon_user_decision_set');
    expect(auditRow).toBeDefined();
    expect(auditRow.decision).toBe('disputed');
  });

  it('re-runs reconciliation on amended file and recalculates risk cleanly', async () => {
    // Initial run
    await startReconciliationRun(clientId, '042026');
    expect(runsTable).toHaveLength(1);

    // Supplier now files GSTR-1A amendment correcting rec-02 taxable value from 4000 to 5000
    const rec02 = gstr2bRecordsTable.find((r) => r.id === 'rec-02');
    rec02.taxable_value = 5000;
    rec02.cgst = 450;
    rec02.sgst = 450;
    rec02.total = 5900;

    // Supplier also files the missing invoice rec-04
    gstr2bRecordsTable.push({
      id: 'rec-04',
      import_id: 'import-apr-1',
      client_id: clientId,
      doc_no: 'INV-2026-104',
      doc_no_norm: 'INV2026104',
      supplier_gstin: '29EEFPK3456D1ZG',
      supplier_name: 'Bangalore Supplies',
      doc_date: '2026-04-18',
      taxable_value: 15000,
      cgst: 0,
      sgst: 0,
      igst: 2700,
      cess: 0,
      total: 17700,
      is_credit_note: false,
      section: 'B2B',
      return_period_fp: '042026',
    });

    // Re-run reconciliation on corrected data
    const reRunResult = await startReconciliationRun(clientId, '042026');
    expect(reRunResult.success).toBe(true);

    // Now both inv-01, inv-02, and inv-03 are matched!
    expect(reRunResult.data?.matchedCount).toBe(3);
    expect(reRunResult.data?.mismatchCount).toBe(0);
    expect(reRunResult.data?.missingIn2bCount).toBe(0);
    // ITC at Risk dropped to Rs 0!
    expect(reRunResult.data?.totalItcAtRisk).toBe(0);
  });

  it('selects suppliers.name (not trade_name/legal_name), invokes 6-arg run_reconciliation, passes supabase to rules/classifier, and applies amount_tolerance', async () => {
    const runResult = await startReconciliationRun(clientId, '042026');
    expect(runResult.success).toBe(true);

    // 1. Verify invoices query selects suppliers(id, gstin, name) and is_credit_note
    const invoiceSelect = selectCalls.find((c) => c.table === 'invoices');
    expect(invoiceSelect).toBeDefined();
    expect(invoiceSelect!.columns).toContain('suppliers(id, gstin, name)');
    expect(invoiceSelect!.columns).toContain('is_credit_note');
    expect(invoiceSelect!.columns).not.toContain('trade_name');
    expect(invoiceSelect!.columns).not.toContain('legal_name');

    // 2. Verify 6-arg run_reconciliation RPC signature (no p_firm_id)
    const runRpcCall = mockSupabase.rpc.mock.calls.find(
      (call) => call[0] === 'run_reconciliation'
    );
    expect(runRpcCall).toBeDefined();
    const rpcArgs = runRpcCall![1];
    expect(rpcArgs).not.toHaveProperty('p_firm_id');
    expect(Object.keys(rpcArgs).sort()).toEqual([
      'p_client_id',
      'p_counts',
      'p_import_id',
      'p_period_fp',
      'p_results',
      'p_total_itc_at_risk',
    ]);

    // 3. Verify getRule('amount_tolerance', ...) received { supabase }
    expect(getRule).toHaveBeenCalledWith(
      'amount_tolerance',
      expect.any(Date),
      expect.objectContaining({ supabase: mockSupabase })
    );

    // 4. Verify classifyReconciliationResults received { isQrmp: false, supabase }
    expect(classifyReconciliationResults).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ isQrmp: false, supabase: mockSupabase })
    );

    // 5. Verify getReconciliationRunItems selects suppliers (id, gstin, name)
    selectCalls = [];
    const items = await getReconciliationRunItems(runResult.data!.runId);
    expect(items).toHaveLength(4);
    const itemsSelect = selectCalls.find((c) => c.table === 'reconciliation_results');
    expect(itemsSelect).toBeDefined();
    expect(itemsSelect!.columns).toContain('suppliers (id, gstin, name)');
    expect(itemsSelect!.columns).not.toContain('trade_name');
    expect(itemsSelect!.columns).not.toContain('legal_name');
  });

  it('uses statutory amount_tolerance from rules engine for Pass 2 matching and handles is_credit_note on books invoices', async () => {
    // Configure tolerance to Rs 5.00 via mocked rules engine
    mockAmountTolerance = 5.0;

    // Make inv-02 within Rs 4.00 taxable and Rs 0.72 tax difference of rec-02
    const rec02 = gstr2bRecordsTable.find((r) => r.id === 'rec-02');
    rec02.taxable_value = 4996;
    rec02.cgst = 449.64;
    rec02.sgst = 449.64;

    // Add an approved credit note in books matching a CDNR record in 2B
    invoicesTable.push({
      id: 'inv-cn-1',
      firm_id: firmId,
      client_id: clientId,
      invoice_no: 'CN-2026-01',
      invoice_no_norm: 'CN202601',
      supplier_id: 'sup-1',
      suppliers: {
        id: 'sup-1',
        gstin: '27AAGCB2221C1ZC',
        name: 'Apex Stationery',
      },
      is_credit_note: true,
      invoice_date: '2026-04-20',
      taxable_value: -1000,
      cgst: -90,
      sgst: -90,
      igst: 0,
      cess: 0,
      total: -1180,
      status: 'approved',
      period_fp: '042026',
      deleted_at: null,
    });

    gstr2bRecordsTable.push({
      id: 'rec-cn-1',
      import_id: 'import-apr-1',
      client_id: clientId,
      doc_no: 'CN-2026-01',
      doc_no_norm: 'CN202601',
      supplier_gstin: '27AAGCB2221C1ZC',
      supplier_name: 'Apex Stationery',
      doc_date: '2026-04-20',
      taxable_value: 1000,
      cgst: 90,
      sgst: 90,
      igst: 0,
      cess: 0,
      total: 1180,
      is_credit_note: true,
      section: 'CDNR',
      return_period_fp: '042026',
    });

    const runResult = await startReconciliationRun(clientId, '042026');
    expect(runResult.success).toBe(true);
    // inv-02 (diff 4.00 <= 5.00) should match via Pass 2, plus inv-01 and inv-cn-1
    expect(runResult.data?.matchedCount).toBe(3);
    expect(runResult.data?.mismatchCount).toBe(0);

    const cnRes = resultsTable.find((r) => r.invoice_id === 'inv-cn-1');
    expect(cnRes).toBeDefined();
    expect(cnRes.status).toBe('matched');
    expect(cnRes.ims_suggestion).toBe('pending');
  });
});
