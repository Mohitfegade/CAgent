import type { SupabaseClient } from '@supabase/supabase-js';
import { createServerClient } from '@/lib/supabase/server';
import { withDemoTimeout, DEMO_FIRM_ID } from '@/lib/auth/dev-mock';
import { checkIsDemoMode, env } from '@/lib/env';
import type { Database } from '@/lib/database.types';
import type {
  CaseDetailData,
  CaseItemDetail,
  CaseLanguage,
  CaseState,
  CaseSummaryItem,
  CaseEventTraceItem,
  DraftActionItem,
  DraftActionStatus,
} from './types';

export interface ListCasesFilter {
  clientId?: string;
  state?: CaseState;
}

interface CaseListRow {
  id: string;
  firm_id: string;
  client_id: string;
  supplier_id: string;
  period_fp: string;
  state: CaseState;
  total_itc_at_risk: number | string | null;
  next_action_at: string | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  close_note: string | null;
  clients: { name: string; gstin: string } | null;
  suppliers: { name: string; gstin: string; phone?: string | null } | null;
  case_items?: Array<{ count?: number }> | unknown[];
  draft_actions?: Array<{ id: string; status: DraftActionStatus; created_at: string }>;
}

interface CaseDetailRow {
  id: string;
  firm_id: string;
  client_id: string;
  supplier_id: string;
  period_fp: string;
  state: CaseState;
  total_itc_at_risk: number | string | null;
  next_action_at: string | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  close_note: string | null;
  clients: { name: string; gstin: string } | null;
  suppliers: { name: string; gstin: string; phone?: string | null } | null;
}

interface CaseItemRow {
  id: string;
  case_id: string;
  invoice_id: string | null;
  result_id: string | null;
  invoices: {
    invoice_no: string | null;
    invoice_date: string | null;
    taxable_value: number | string | null;
    total: number | string | null;
    cgst: number | string | null;
    sgst: number | string | null;
    igst: number | string | null;
  } | null;
  reconciliation_results: {
    match_pass: string | number | null;
    status: string | null;
    ims_suggestion: string | null;
    itc_at_risk: number | string | null;
  } | null;
}

interface CaseEventRow {
  id: string;
  case_id: string;
  actor_kind: 'code' | 'human';
  actor_id: string | null;
  action: string;
  detail: Record<string, unknown> | null;
  created_at: string;
}

interface DraftActionRow {
  id: string;
  case_id: string;
  language: CaseLanguage;
  body: string;
  payload_hash: string;
  status: DraftActionStatus;
  created_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

// Demo fallback fixture for cases queue
function buildDemoMockCases(filter?: ListCasesFilter): CaseSummaryItem[] {
  const cases: CaseSummaryItem[] = [
    {
      id: 'case-demo-001',
      firmId: DEMO_FIRM_ID,
      clientId: filter?.clientId || 'c1111111-1111-4111-8111-111111111111',
      clientName: 'Shree Ganesh Traders (Demo)',
      clientGstin: '27AAPFU0939F1ZV',
      supplierId: 's1111111-1111-4111-8111-111111111111',
      supplierName: 'Omkar Steels Pvt Ltd (Mock)',
      supplierGstin: '27AABCO1234F1Z5',
      supplierPhone: '9820012345',
      periodFp: '102026',
      state: 'open',
      totalItcAtRisk: 34500.5,
      nextActionAt: null,
      createdAt: new Date(Date.now() - 3600000 * 24).toISOString(),
      updatedAt: new Date(Date.now() - 3600000 * 24).toISOString(),
      closedAt: null,
      itemsCount: 2,
      draftsCount: 1,
      latestDraftStatus: 'draft_requires_approval',
    },
    {
      id: 'case-demo-002',
      firmId: DEMO_FIRM_ID,
      clientId: filter?.clientId || 'c1111111-1111-4111-8111-111111111111',
      clientName: 'Shree Ganesh Traders (Demo)',
      clientGstin: '27AAPFU0939F1ZV',
      supplierId: 's2222222-2222-4222-8222-222222222222',
      supplierName: 'Bharat Forge Components (Mock)',
      supplierGstin: '27AABCB1234D1Z2',
      supplierPhone: '9820054321',
      periodFp: '102026',
      state: 'awaiting_supplier',
      totalItcAtRisk: 18200.0,
      nextActionAt: new Date(Date.now() + 3600000 * 48).toISOString(),
      createdAt: new Date(Date.now() - 3600000 * 72).toISOString(),
      updatedAt: new Date(Date.now() - 3600000 * 12).toISOString(),
      closedAt: null,
      itemsCount: 1,
      draftsCount: 1,
      latestDraftStatus: 'sent_marked',
    },
  ];

  return cases.filter((c) => {
    if (filter?.clientId && c.clientId !== filter.clientId) return false;
    if (filter?.state && c.state !== filter.state) return false;
    return true;
  });
}

function buildDemoMockDetail(clientId: string, caseId: string): CaseDetailData | null {
  const all = buildDemoMockCases({ clientId });
  const found = all.find((c) => c.id === caseId) || all[0];
  if (!found) return null;

  const items: CaseItemDetail[] = [
    {
      id: 'ci-demo-001',
      caseId: found.id,
      invoiceId: 'inv-demo-001',
      resultId: 'res-demo-001',
      invoiceNumber: 'INV/2026/089',
      invoiceDate: '2026-10-15',
      taxableAmount: 150000,
      taxAmount: 27000,
      matchPass: 'missing_in_2b',
      status2b: 'Pending',
      itcAtRisk: 27000,
    },
    {
      id: 'ci-demo-002',
      caseId: found.id,
      invoiceId: 'inv-demo-002',
      resultId: 'res-demo-002',
      invoiceNumber: 'INV/2026/094',
      invoiceDate: '2026-10-22',
      taxableAmount: 41669.44,
      taxAmount: 7500.5,
      matchPass: 'mismatch',
      status2b: 'Pending',
      itcAtRisk: 7500.5,
    },
  ];

  const events: CaseEventTraceItem[] = [
    {
      id: 'ev-demo-001',
      caseId: found.id,
      actorKind: 'code',
      actorId: null,
      action: 'case_opened_from_run',
      detail: { note: 'Opened from reconciliation run', items_grouped: 2 },
      createdAt: found.createdAt,
    },
    {
      id: 'ev-demo-002',
      caseId: found.id,
      actorKind: 'code',
      actorId: null,
      action: 'draft_generated',
      detail: { language: 'en' },
      createdAt: new Date(Date.now() - 3600000 * 20).toISOString(),
    },
  ];

  const drafts: DraftActionItem[] = [
    {
      id: 'draft-demo-001',
      caseId: found.id,
      language: 'en' as CaseLanguage,
      body: `Dear ${found.supplierName},\n\nGreetings from ${found.clientName} (GSTIN: ${found.clientGstin}).\n\nDuring our inward GST reconciliation for October 2026, we identified discrepancy items where Input Tax Credit (ITC) of Rs. 34,500.50 is currently blocked or pending.\n\nDetails of affected invoice(s):\n1. Invoice No: INV/2026/089 | Date: 2026-10-15 | Taxable: Rs. 1,50,000.00 | Tax: Rs. 27,000.00\n   Status: Invoice not appearing in GSTR-2B / IMS\n2. Invoice No: INV/2026/094 | Date: 2026-10-22 | Taxable: Rs. 41,669.44 | Tax: Rs. 7,500.50\n   Status: Tax amount mismatch (Difference: Rs. 7,500.50)\n\nAs per Section 16(2) of the CGST Act, valid reporting in GSTR-1 is mandatory for credit eligibility. Under statutory rules: Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.\nDelayed filing or non-reconciliation may attract Interest under Section 50 and lead to ITC reversal under Rule 37A.\n\nRequest you to kindly verify these invoices in your records, include them in your GSTR-1 / IFF filing, or furnish the appropriate credit/debit note at the earliest.\n\nRegards,\n${found.clientName}`,
      payloadHash: '0000000000000000000000000000000000000000000000000000000000000000',
      status: found.latestDraftStatus || 'draft_requires_approval',
      createdBy: null,
      approvedBy: null,
      approvedAt: null,
      createdAt: new Date(Date.now() - 3600000 * 20).toISOString(),
      updatedAt: new Date(Date.now() - 3600000 * 20).toISOString(),
    },
  ];

  return {
    caseItem: found,
    items,
    events,
    drafts,
    supplierPhone: found.supplierPhone,
  };
}

/**
 * Lists supplier discrepancy cases for the firm queue or a specific client.
 * Sorted by `next_action_at asc nulls last, created_at desc`.
 */
export async function listCasesQueue(
  filter?: ListCasesFilter,
  customClient?: SupabaseClient<Database>
): Promise<CaseSummaryItem[]> {
  const isDemo = checkIsDemoMode();
  const isTestNoClient = process.env.NODE_ENV === 'test' && !customClient;
  const isPlaceholderUrl = env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder-project.supabase.co');

  if ((isDemo && !customClient && isPlaceholderUrl) || isTestNoClient) {
    return buildDemoMockCases(filter);
  }

  const runQuery = async (): Promise<CaseSummaryItem[]> => {
    try {
      const supabase = customClient ?? (await createServerClient<Database>());

      let query = supabase
        .from('cases')
        .select(
          `
          id,
          firm_id,
          client_id,
          supplier_id,
          period_fp,
          state,
          total_itc_at_risk,
          next_action_at,
          created_at,
          updated_at,
          closed_at,
          close_note,
          clients ( name, gstin ),
          suppliers ( name, gstin, phone ),
          case_items ( count ),
          draft_actions ( id, status, created_at )
        `
        )
        .is('deleted_at', null);

      if (filter?.clientId) {
        query = query.eq('client_id', filter.clientId);
      }
      if (filter?.state) {
        query = query.eq('state', filter.state);
      }

      query = query
        .order('next_action_at', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: false });

      const { data, error } = await query;
      if (error) {
        console.error('[cases/queries] listCasesQueue error:', error.message);
        if (isDemo) return buildDemoMockCases(filter);
        return [];
      }

      if (!data || data.length === 0) {
        if (isDemo) return buildDemoMockCases(filter);
        return [];
      }

      return (data as unknown as CaseListRow[]).map((row) => {
        const drafts = row.draft_actions || [];
        const sortedDrafts = [...drafts].sort(
          (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
        const latestDraft = sortedDrafts[0];

        const itemCount =
          Array.isArray(row.case_items) && (row.case_items[0] as { count?: number })?.count !== undefined
            ? Number((row.case_items[0] as { count: number }).count)
            : Array.isArray(row.case_items)
              ? row.case_items.length
              : 0;

        return {
          id: row.id,
          firmId: row.firm_id,
          clientId: row.client_id,
          clientName: row.clients?.name || 'Unknown Client',
          clientGstin: row.clients?.gstin || '',
          supplierId: row.supplier_id,
          supplierName: row.suppliers?.name || 'Unknown Supplier',
          supplierGstin: row.suppliers?.gstin || '',
          supplierPhone: row.suppliers?.phone || null,
          periodFp: row.period_fp,
          state: row.state as CaseState,
          totalItcAtRisk: Number(row.total_itc_at_risk || 0),
          nextActionAt: row.next_action_at,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          closedAt: row.closed_at,
          closeNote: row.close_note,
          itemsCount: itemCount,
          draftsCount: drafts.length,
          latestDraftStatus: latestDraft?.status || null,
        };
      });
    } catch (err) {
      console.error('[cases/queries] unexpected error in listCasesQueue:', err);
      if (isDemo) return buildDemoMockCases(filter);
      return [];
    }
  };

  if (isDemo && !customClient) {
    return withDemoTimeout(runQuery(), () => buildDemoMockCases(filter), 1500);
  }

  return runQuery();
}

/**
 * Loads complete detail for a single supplier case including grouped invoices,
 * timeline events, and generated draft reminders.
 */
export async function getCaseDetail(
  clientId: string,
  caseId: string,
  customClient?: SupabaseClient<Database>
): Promise<CaseDetailData | null> {
  const isDemo = checkIsDemoMode();
  const isTestNoClient = process.env.NODE_ENV === 'test' && !customClient;
  const isPlaceholderUrl = env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder-project.supabase.co');

  if ((isDemo && !customClient && isPlaceholderUrl) || isTestNoClient) {
    return buildDemoMockDetail(clientId, caseId);
  }

  const runQuery = async (): Promise<CaseDetailData | null> => {
    try {
      const supabase = customClient ?? (await createServerClient<Database>());

      // 1. Fetch case row with client & supplier info
      const { data: caseRow, error: caseErr } = await supabase
        .from('cases')
        .select(
          `
          id,
          firm_id,
          client_id,
          supplier_id,
          period_fp,
          state,
          total_itc_at_risk,
          next_action_at,
          created_at,
          updated_at,
          closed_at,
          close_note,
          clients ( name, gstin ),
          suppliers ( name, gstin, phone )
        `
        )
        .eq('id', caseId)
        .eq('client_id', clientId)
        .is('deleted_at', null)
        .maybeSingle();

      if (caseErr || !caseRow) {
        if (caseErr) console.error('[cases/queries] getCaseDetail error:', caseErr.message);
        if (isDemo) return buildDemoMockDetail(clientId, caseId);
        return null;
      }

      // 2. Fetch case items joined with invoices and recon results
      const { data: itemRows } = await supabase
        .from('case_items')
        .select(
          `
          id,
          case_id,
          invoice_id,
          result_id,
          invoices (
            invoice_no,
            invoice_date,
            taxable_value,
            total,
            cgst,
            sgst,
            igst
          ),
          reconciliation_results (
            match_pass,
            status,
            ims_suggestion,
            itc_at_risk
          )
        `
        )
        .eq('case_id', caseId);

      // 3. Fetch case events (ordered ascending)
      const { data: eventRows } = await supabase
        .from('case_events')
        .select('id, case_id, actor_kind, actor_id, action, detail, created_at')
        .eq('case_id', caseId)
        .order('created_at', { ascending: true });

      // 4. Fetch draft actions (ordered descending)
      const { data: draftRows } = await supabase
        .from('draft_actions')
        .select('*')
        .eq('case_id', caseId)
        .order('created_at', { ascending: false });

      const items: CaseItemDetail[] = ((itemRows as unknown as CaseItemRow[]) || []).map((row) => {
        const inv = row.invoices;
        const res = row.reconciliation_results;
        const computedTax =
          inv ? Number(inv.cgst || 0) + Number(inv.sgst || 0) + Number(inv.igst || 0) : null;

        return {
          id: row.id,
          caseId: row.case_id,
          invoiceId: row.invoice_id,
          resultId: row.result_id,
          invoiceNumber: inv?.invoice_no || null,
          invoiceDate: inv?.invoice_date || null,
          taxableAmount: inv?.taxable_value != null ? Number(inv.taxable_value) : null,
          taxAmount: computedTax,
          matchPass: res?.match_pass != null ? String(res.match_pass) : null,
          status2b: res?.ims_suggestion || res?.status || null,
          itcAtRisk: res?.itc_at_risk != null ? Number(res.itc_at_risk) : null,
        };
      });

      const events: CaseEventTraceItem[] = ((eventRows as unknown as CaseEventRow[]) || []).map((row) => ({
        id: row.id,
        caseId: row.case_id,
        actorKind: row.actor_kind,
        actorId: row.actor_id,
        action: row.action,
        detail: (row.detail as Record<string, unknown>) || {},
        createdAt: row.created_at,
      }));

      const drafts: DraftActionItem[] = ((draftRows as unknown as DraftActionRow[]) || []).map((row) => ({
        id: row.id,
        caseId: row.case_id,
        language: row.language,
        body: row.body,
        payloadHash: row.payload_hash,
        status: row.status,
        createdBy: row.created_by,
        approvedBy: row.approved_by,
        approvedAt: row.approved_at,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }));

      const rawCase = caseRow as unknown as CaseDetailRow;
      const summary: CaseSummaryItem = {
        id: rawCase.id,
        firmId: rawCase.firm_id,
        clientId: rawCase.client_id,
        clientName: rawCase.clients?.name || 'Unknown Client',
        clientGstin: rawCase.clients?.gstin || '',
        supplierId: rawCase.supplier_id,
        supplierName: rawCase.suppliers?.name || 'Unknown Supplier',
        supplierGstin: rawCase.suppliers?.gstin || '',
        supplierPhone: rawCase.suppliers?.phone || null,
        periodFp: rawCase.period_fp,
        state: rawCase.state as CaseState,
        totalItcAtRisk: Number(rawCase.total_itc_at_risk || 0),
        nextActionAt: rawCase.next_action_at,
        createdAt: rawCase.created_at,
        updatedAt: rawCase.updated_at,
        closedAt: rawCase.closed_at,
        closeNote: rawCase.close_note,
        itemsCount: items.length,
        draftsCount: drafts.length,
        latestDraftStatus: drafts[0]?.status || null,
      };

      return {
        caseItem: summary,
        items,
        events,
        drafts,
        supplierPhone: rawCase.suppliers?.phone || null,
      };
    } catch (err) {
      console.error('[cases/queries] getCaseDetail error:', err);
      if (isDemo) return buildDemoMockDetail(clientId, caseId);
      return null;
    }
  };

  if (isDemo && !customClient) {
    return withDemoTimeout(runQuery(), () => buildDemoMockDetail(clientId, caseId), 1500);
  }

  return runQuery();
}
