import { createHash } from 'node:crypto';
import { createServerClient } from '@/lib/supabase/server';
import {
  DEMO_FIRM_ID,
  getDevRawClientById,
  withDemoTimeout,
} from '@/lib/auth/dev-mock';
import { checkIsDemoMode } from '@/lib/env';
import type { AatoBand } from '@/lib/domain/tenancy';
import {
  DEMO_GSTR3B_SCENARIOS,
  getDemoGstr3bScenarioForClient,
} from './demo-seed';
import {
  evaluateGstr3bCockpitState,
  type Gstr3bCockpitState,
} from './cockpit-alerts';
import { estimateInterestAndLateFee, mapAatoBandToTurnoverSlab } from './estimate';
import { buildInwardTables, type InwardBillInput } from './inward';
import { buildOutwardTables, type OutwardSalesInput } from './outward';
import { buildRcmTable31d, checkRcmConsistency, type RcmInwardBillInput } from './rcm';
import { getGstr3bRulesConfig, zeroTaxHeadsPaise } from './rules';
import { computeItcSetoffPlan } from './setoff';
import {
  Gstr3bComputedSummarySchema,
  Gstr3bDiffRowSchema,
  Gstr3bPortalSummarySchema,
  Gstr3bRunRecordSchema,
  type Gstr3bBlockerFlag,
  type Gstr3bComputedSummary,
  type Gstr3bDiffRow,
  type Gstr3bPortalSummary,
  type Gstr3bRunRecord,
  type Gstr3bRunStatus,
  type TaxHeadsPaise,
} from './types';

export interface Gstr3bRunDetail {
  run: Gstr3bRunRecord;
  diffs: Gstr3bDiffRow[];
  portalSummary: Gstr3bPortalSummary | null;
}

export interface Gstr3bFirmAlertItem {
  runId: string;
  firmId: string;
  clientId: string;
  clientName: string;
  clientGstin: string;
  period: string;
  status: Gstr3bRunStatus;
  totalPmt06CashPaise: number;
  paymentPendingWarning: boolean;
  unresolvedDiffsCount: number;
  canMarkReadyToFile: boolean;
  state: Gstr3bCockpitState;
}

const PERIOD_REGEX = /^(0[1-9]|1[0-2])20[0-9]{2}$/;

function assertValidPeriod(period: string): string {
  const trimmed = period.trim();
  if (!PERIOD_REGEX.test(trimmed)) {
    throw new Error(`Invalid GSTR-3B period "${period}". Expected MMYYYY.`);
  }
  return trimmed;
}

export function sha256Hex(payload: unknown): string {
  return createHash('sha256').update(JSON.stringify(payload), 'utf8').digest('hex');
}

function deterministicUuidFromKey(key: string): string {
  const hex = createHash('sha256').update(key, 'utf8').digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(
    17,
    20
  )}-${hex.slice(20, 32)}`;
}

// =============================================================================
// In-Memory Demo Store (hydrated lazily from demo-seed.ts)
// =============================================================================

const demoClientPeriodToRunId = new Map<string, string>();
const demoEntriesByRunId = new Map<string, Gstr3bRunDetail>();

function clientPeriodKey(clientId: string, period: string): string {
  return `${clientId}:${period}`;
}

function cloneEntry(entry: Gstr3bRunDetail): Gstr3bRunDetail {
  return {
    run: {
      ...entry.run,
      computed: structuredClone(entry.run.computed),
      inputHashes: { ...entry.run.inputHashes },
    },
    diffs: entry.diffs.map((d) => ({ ...d })),
    portalSummary: entry.portalSummary ? structuredClone(entry.portalSummary) : null,
  };
}

function seedDemoEntry(clientId: string, period: string): Gstr3bRunDetail {
  const normalizedPeriod = assertValidPeriod(period);
  const cpKey = clientPeriodKey(clientId, normalizedPeriod);
  const existingRunId = demoClientPeriodToRunId.get(cpKey);
  if (existingRunId) {
    const existing = demoEntriesByRunId.get(existingRunId);
    if (existing) {
      return cloneEntry(existing);
    }
  }

  const scenario = getDemoGstr3bScenarioForClient(clientId, normalizedPeriod);
  const isExactScenarioClient = DEMO_GSTR3B_SCENARIOS.some(
    (s) => s.clientId === clientId
  );

  // If this clientId is not one of the 6 named scenario IDs (or has a different period),
  // assign a unique deterministic UUID and align GSTIN with dev-mock client if present.
  const devClient = !isExactScenarioClient ? getDevRawClientById(clientId) : null;
  const effectiveGstin = devClient?.gstin ?? scenario.run.computed.clientGstin;
  const runId =
    isExactScenarioClient && normalizedPeriod === '112026'
      ? scenario.run.id
      : deterministicUuidFromKey(`gstr3b-demo:${clientId}:${normalizedPeriod}`);

  const computed = Gstr3bComputedSummarySchema.parse({
    ...scenario.run.computed,
    period: normalizedPeriod,
    clientGstin: effectiveGstin,
  });

  const inputHashes: Record<string, string> = {
    outward: sha256Hex({ table31: computed.table31, table32: computed.table32 }),
    inward: sha256Hex({ table4: computed.table4, itcAtRisk: computed.itcAtRisk }),
    portal: sha256Hex(scenario.portalSummary),
    rulesVersion: getGstr3bRulesConfig().schema_version,
  };

  const run = Gstr3bRunRecordSchema.parse({
    ...scenario.run,
    id: runId,
    clientId,
    period: normalizedPeriod,
    computed,
    inputHashes,
  });

  const diffs = scenario.diffs.map((d) =>
    Gstr3bDiffRowSchema.parse({
      ...d,
      id:
        runId === scenario.run.id
          ? d.id
          : deterministicUuidFromKey(`${runId}:${d.tableRef}`),
      runId,
    })
  );

  const portalSummary = Gstr3bPortalSummarySchema.parse({
    ...scenario.portalSummary,
    gstin: effectiveGstin,
    retPeriod: normalizedPeriod,
  });

  const entry: Gstr3bRunDetail = { run, diffs, portalSummary };
  demoClientPeriodToRunId.set(cpKey, run.id);
  demoEntriesByRunId.set(run.id, cloneEntry(entry));
  return cloneEntry(entry);
}

export function getDemoGstr3bEntryByRunId(runId: string): Gstr3bRunDetail | null {
  const entry = demoEntriesByRunId.get(runId);
  if (entry) {
    return cloneEntry(entry);
  }
  // Check if runId matches one of the named demo scenarios directly
  const scenario = DEMO_GSTR3B_SCENARIOS.find((s) => s.run.id === runId);
  if (scenario) {
    return seedDemoEntry(scenario.clientId, scenario.run.period);
  }
  return null;
}

export function getDemoGstr3bEntryForClient(
  clientId: string,
  period: string
): Gstr3bRunDetail {
  return seedDemoEntry(clientId, period);
}

export function upsertDemoGstr3bEntry(entry: Gstr3bRunDetail): void {
  const cloned = cloneEntry(entry);
  demoClientPeriodToRunId.set(
    clientPeriodKey(cloned.run.clientId, cloned.run.period),
    cloned.run.id
  );
  demoEntriesByRunId.set(cloned.run.id, cloned);
}

export function clearDemoGstr3bStore(): void {
  demoClientPeriodToRunId.clear();
  demoEntriesByRunId.clear();
}

// =============================================================================
// Deterministic Computation & DB Mapping Helpers
// =============================================================================

export interface ComputeGstr3bPayloadInput {
  clientGstin: string;
  stateCode: string;
  period: string;
  aatoBand?: AatoBand;
  outwardSales: readonly OutwardSalesInput[];
  inwardBills: readonly InwardBillInput[];
  rcmBills?: readonly RcmInwardBillInput[];
  openingCreditLedger?: TaxHeadsPaise;
  daysLate?: number;
  isNilReturn?: boolean;
  portalHash?: string | null;
  extraBlockers?: readonly Gstr3bBlockerFlag[];
}

export function computeDeterministicGstr3bPayload(
  input: ComputeGstr3bPayloadInput
): {
  computed: Gstr3bComputedSummary;
  inputHashes: Record<string, string>;
} {
  const cfg = getGstr3bRulesConfig();
  const normalizedPeriod = assertValidPeriod(input.period);
  const daysLate = input.daysLate ?? 0;

  const outward = buildOutwardTables(input.outwardSales, input.stateCode);
  const inward = buildInwardTables(input.inwardBills);
  const rcm31d = buildRcmTable31d(input.rcmBills ?? []);

  const table31 = {
    ...outward.table31,
    inwardRcm31d: rcm31d,
  };

  const hasAnySupply =
    table31.outwardTaxable31a.taxableValuePaise !== 0 ||
    table31.zeroRated31b.taxableValuePaise !== 0 ||
    table31.nilExempt31c.taxableValuePaise !== 0 ||
    table31.inwardRcm31d.taxableValuePaise !== 0 ||
    table31.nonGst31e.taxableValuePaise !== 0 ||
    inward.table4.itc4CNet.igstPaise !== 0 ||
    inward.table4.itc4CNet.cgstPaise !== 0 ||
    inward.table4.itc4CNet.sgstPaise !== 0;

  const isNilReturn = input.isNilReturn ?? !hasAnySupply;

  // 1. Compute preliminary setoff to obtain net cash tax liability for Section 50 interest
  const baseSetoff = computeItcSetoffPlan({
    table31,
    netItc4C: inward.table4.itc4CNet,
    openingCreditLedger: input.openingCreditLedger,
    config: cfg,
  });

  // 2. Estimate interest & late fee (marked isEstimated: true)
  const turnoverSlab = isNilReturn
    ? 'nil'
    : mapAatoBandToTurnoverSlab(input.aatoBand ?? 'below_40l');

  const estimate = estimateInterestAndLateFee({
    netCashTaxLiabilityPaise: baseSetoff.cashTaxPayablePaise,
    daysLate,
    isNilReturn,
    turnoverSlab,
    config: cfg,
  });

  // 3. Re-compute setoff plan with estimated charges included in PMT-06 total
  const setoffPlan = computeItcSetoffPlan({
    table31,
    netItc4C: inward.table4.itc4CNet,
    openingCreditLedger: input.openingCreditLedger,
    estimatedInterest: estimate.interestPaise,
    estimatedLateFee: estimate.lateFeePaise,
    config: cfg,
  });

  const blockers: Gstr3bBlockerFlag[] = [
    ...checkRcmConsistency(table31.inwardRcm31d, inward.table4.itc4A3InwardRcm),
    ...(input.extraBlockers ?? []),
  ];

  if (inward.itcAtRisk.pendingCount > 0) {
    blockers.push({
      code: 'IMS_PENDING_INVOICES',
      severity: 'warning',
      tableRef: '4A(5)',
      message: `${inward.itcAtRisk.pendingCount} supplier invoice(s) remain Pending in IMS and are excluded from Table 4(A).`,
      citation: cfg.rules.lock_flags.citation,
    });
  }

  const computed = Gstr3bComputedSummarySchema.parse({
    period: normalizedPeriod,
    clientGstin: input.clientGstin,
    table31,
    table32: outward.table32,
    table4: inward.table4,
    itcAtRisk: inward.itcAtRisk,
    setoffPlan,
    estimate,
    blockers,
  });

  const inputHashes: Record<string, string> = {
    outward: sha256Hex(input.outwardSales),
    inward: sha256Hex(input.inwardBills),
    rcm: sha256Hex(input.rcmBills ?? []),
    portal: input.portalHash ?? 'none',
    rulesVersion: cfg.schema_version,
  };

  return { computed, inputHashes };
}

interface Gstr3bRunDbRow {
  id: string;
  firm_id: string;
  client_id: string;
  period: string;
  status: Gstr3bRunStatus;
  computed: unknown;
  input_hashes: Record<string, string> | null;
  version: number;
  created_at: string;
  updated_at: string;
}

interface Gstr3bDiffDbRow {
  id: string;
  run_id: string;
  table_ref: string;
  our_paise: number | string;
  portal_paise: number | string;
  category: Gstr3bDiffRow['category'];
  explanation_code: string;
  explanation_detail: string | null;
  resolved: boolean;
  resolution_note: string | null;
}

export function mapRunDbRow(row: Gstr3bRunDbRow): Gstr3bRunRecord {
  return Gstr3bRunRecordSchema.parse({
    id: row.id,
    firmId: row.firm_id,
    clientId: row.client_id,
    period: row.period,
    status: row.status,
    computed: row.computed,
    inputHashes: row.input_hashes ?? {},
    version: Number(row.version ?? 1),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

export function mapDiffDbRow(row: Gstr3bDiffDbRow): Gstr3bDiffRow {
  const ourPaise = Number(row.our_paise);
  const portalPaise = Number(row.portal_paise);
  const deltaPaise = Number(BigInt(ourPaise) - BigInt(portalPaise));

  return Gstr3bDiffRowSchema.parse({
    id: row.id,
    runId: row.run_id,
    tableRef: row.table_ref,
    ourPaise,
    portalPaise,
    deltaPaise,
    category: row.category,
    explanationCode: row.explanation_code,
    explanationDetail: row.explanation_detail ?? null,
    resolved: Boolean(row.resolved),
    resolutionNote: row.resolution_note ?? null,
  });
}

function getPeriodDateRange(period: string): { startIso: string; endIso: string } {
  const mm = Number(period.slice(0, 2));
  const yyyy = Number(period.slice(2));
  const startIso = `${yyyy}-${String(mm).padStart(2, '0')}-01`;
  const lastDay = new Date(Date.UTC(yyyy, mm, 0)).getUTCDate();
  const endIso = `${yyyy}-${String(mm).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  return { startIso, endIso };
}

export async function loadClientInputsAndComputeFromSupabase(params: {
  clientId: string;
  period: string;
  daysLate?: number;
  isNilReturn?: boolean;
  portalHash?: string | null;
}): Promise<{
  firmId: string;
  clientGstin: string;
  computed: Gstr3bComputedSummary;
  inputHashes: Record<string, string>;
}> {
  const supabase = await createServerClient();
  const { data: clientRow, error: clientErr } = await supabase
    .from('clients')
    .select('id, firm_id, gstin, state_code, aato_band')
    .eq('id', params.clientId)
    .is('deleted_at', null)
    .single();

  if (clientErr || !clientRow) {
    throw new Error('Client not found or access denied.');
  }

  const client = clientRow as unknown as {
    id: string;
    firm_id: string;
    gstin: string;
    state_code: string;
    aato_band: AatoBand;
  };

  const { startIso, endIso } = getPeriodDateRange(params.period);

  const { data: salesRows } = await supabase
    .from('sales_invoices')
    .select(
      'doc_type, buyer_gstin, place_of_supply, taxable_value, cgst, sgst, igst, cess, status'
    )
    .eq('client_id', params.clientId)
    .gte('invoice_date', startIso)
    .lte('invoice_date', endIso)
    .is('deleted_at', null);

  const outwardSales: OutwardSalesInput[] = (
    (salesRows ?? []) as unknown as Array<{
      doc_type: string;
      buyer_gstin: string | null;
      place_of_supply: string;
      taxable_value: number;
      cgst: number;
      sgst: number;
      igst: number;
      cess: number;
      status: string;
    }>
  ).map((s) => ({
    docType: s.doc_type,
    buyerGstin: s.buyer_gstin,
    placeOfSupply: s.place_of_supply,
    taxableValue: Number(s.taxable_value ?? 0),
    cgst: Number(s.cgst ?? 0),
    sgst: Number(s.sgst ?? 0),
    igst: Number(s.igst ?? 0),
    cess: Number(s.cess ?? 0),
    status: s.status,
  }));

  const { data: purchaseRows } = await supabase
    .from('invoices')
    .select(
      'id, taxable_value, cgst, sgst, igst, cess, is_credit_note, itc_state, flags, status'
    )
    .eq('client_id', params.clientId)
    .eq('period_fp', params.period)
    .eq('status', 'approved')
    .is('deleted_at', null);

  const rawPurchases = (purchaseRows ?? []) as unknown as Array<{
    id: string;
    taxable_value: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    is_credit_note: boolean;
    itc_state: 'eligible' | 'ineligible' | 'blocked' | 'pending';
    flags: Record<string, unknown> | null;
  }>;

  // Load latest reconciliation_results user_decision if any
  const decisionByInvoiceId = new Map<string, string>();
  if (rawPurchases.length > 0) {
    const invoiceIds = rawPurchases.map((p) => p.id);
    const { data: reconRows } = await supabase
      .from('reconciliation_results')
      .select('invoice_id, user_decision')
      .in('invoice_id', invoiceIds)
      .is('deleted_at', null);

    for (const r of (reconRows ?? []) as unknown as Array<{
      invoice_id: string | null;
      user_decision: string;
    }>) {
      if (r.invoice_id && r.user_decision) {
        decisionByInvoiceId.set(r.invoice_id, r.user_decision);
      }
    }
  }

  const inwardBills: InwardBillInput[] = [];
  const rcmBills: RcmInwardBillInput[] = [];

  for (const p of rawPurchases) {
    const decision = decisionByInvoiceId.get(p.id);
    const flags = p.flags ?? {};
    const isRcm = Boolean(flags.is_rcm || flags.isRcm);
    const imsAction: InwardBillInput['imsAction'] =
      decision === 'accepted'
        ? 'accepted'
        : decision === 'rejected'
          ? 'rejected'
          : decision === 'pending'
            ? 'pending'
            : 'accepted';

    inwardBills.push({
      id: p.id,
      imsAction,
      isRcm,
      isCreditNote: Boolean(p.is_credit_note),
      itcState: p.itc_state,
      igst: Number(p.igst ?? 0),
      cgst: Number(p.cgst ?? 0),
      sgst: Number(p.sgst ?? 0),
      cess: Number(p.cess ?? 0),
    });

    if (isRcm) {
      rcmBills.push({
        id: p.id,
        isRcm: true,
        isCreditNote: Boolean(p.is_credit_note),
        taxableValue: Number(p.taxable_value ?? 0),
        igst: Number(p.igst ?? 0),
        cgst: Number(p.cgst ?? 0),
        sgst: Number(p.sgst ?? 0),
        cess: Number(p.cess ?? 0),
      });
    }
  }

  const { computed, inputHashes } = computeDeterministicGstr3bPayload({
    clientGstin: client.gstin,
    stateCode: client.state_code,
    period: params.period,
    aatoBand: client.aato_band,
    outwardSales,
    inwardBills,
    rcmBills,
    daysLate: params.daysLate,
    isNilReturn: params.isNilReturn,
    portalHash: params.portalHash,
  });

  return {
    firmId: client.firm_id,
    clientGstin: client.gstin,
    computed,
    inputHashes,
  };
}

// =============================================================================
// Public Queries
// =============================================================================

/**
 * Loads the GSTR-3B pre-filing run, diffs, and latest portal import for a client and period,
 * or creates one deterministically if none exists yet.
 */
export async function getOrCreateGstr3bRunForClient(
  clientId: string,
  period: string
): Promise<Gstr3bRunDetail> {
  const normalizedPeriod = assertValidPeriod(period);
  const isDemo = checkIsDemoMode();

  // In demo mode, return existing mutated demo entry immediately if already loaded
  if (isDemo) {
    const cpKey = clientPeriodKey(clientId, normalizedPeriod);
    const cachedRunId = demoClientPeriodToRunId.get(cpKey);
    if (cachedRunId) {
      const cached = demoEntriesByRunId.get(cachedRunId);
      if (cached) {
        return cloneEntry(cached);
      }
    }
  }

  const runDbFlow = async (): Promise<Gstr3bRunDetail> => {
    const supabase = await createServerClient();

    const { data: runRow, error: runErr } = await supabase
      .from('gstr3b_runs' as never)
      .select('*')
      .eq('client_id', clientId)
      .eq('period', normalizedPeriod)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (runErr) {
      throw runErr;
    }

    if (runRow) {
      const run = mapRunDbRow(runRow as unknown as Gstr3bRunDbRow);

      const [{ data: diffRows }, { data: portalRow }] = await Promise.all([
        supabase
          .from('gstr3b_diffs' as never)
          .select('*')
          .eq('run_id', run.id)
          .order('table_ref', { ascending: true }),
        supabase
          .from('gstr3b_portal_imports' as never)
          .select('parsed')
          .eq('run_id', run.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      const diffs = ((diffRows ?? []) as unknown as Gstr3bDiffDbRow[]).map(mapDiffDbRow);
      const portalParsed = (portalRow as unknown as { parsed?: unknown } | null)?.parsed;
      const portalSummary = portalParsed
        ? Gstr3bPortalSummarySchema.parse(portalParsed)
        : null;

      return { run, diffs, portalSummary };
    }

    // Create a fresh deterministic run in DB
    const { firmId, computed, inputHashes } =
      await loadClientInputsAndComputeFromSupabase({
        clientId,
        period: normalizedPeriod,
      });

    const { data: insertedRow, error: insertErr } = await supabase
      .from('gstr3b_runs' as never)
      .insert({
        firm_id: firmId,
        client_id: clientId,
        period: normalizedPeriod,
        status: 'draft',
        computed,
        input_hashes: inputHashes,
        version: 1,
      } as never)
      .select('*')
      .single();

    if (insertErr || !insertedRow) {
      throw insertErr ?? new Error('Failed to create GSTR-3B run.');
    }

    return {
      run: mapRunDbRow(insertedRow as unknown as Gstr3bRunDbRow),
      diffs: [],
      portalSummary: null,
    };
  };

  if (isDemo) {
    const result = await withDemoTimeout(
      runDbFlow(),
      () => seedDemoEntry(clientId, normalizedPeriod),
      1500
    );
    upsertDemoGstr3bEntry(result);
    return result;
  }

  return runDbFlow();
}

/**
 * Fetches a single GSTR-3B run by ID along with its diffs and latest portal snapshot.
 */
export async function getGstr3bRunById(
  runId: string
): Promise<Gstr3bRunDetail | null> {
  const isDemo = checkIsDemoMode();

  if (isDemo) {
    const cached = getDemoGstr3bEntryByRunId(runId);
    if (cached) {
      return cached;
    }
  }

  const runDbFlow = async (): Promise<Gstr3bRunDetail | null> => {
    const supabase = await createServerClient();
    const { data: runRow, error } = await supabase
      .from('gstr3b_runs' as never)
      .select('*')
      .eq('id', runId)
      .is('deleted_at', null)
      .maybeSingle();

    if (error) {
      throw error;
    }
    if (!runRow) {
      return null;
    }

    const run = mapRunDbRow(runRow as unknown as Gstr3bRunDbRow);
    const [{ data: diffRows }, { data: portalRow }] = await Promise.all([
      supabase
        .from('gstr3b_diffs' as never)
        .select('*')
        .eq('run_id', run.id)
        .order('table_ref', { ascending: true }),
      supabase
        .from('gstr3b_portal_imports' as never)
        .select('parsed')
        .eq('run_id', run.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const diffs = ((diffRows ?? []) as unknown as Gstr3bDiffDbRow[]).map(mapDiffDbRow);
    const portalParsed = (portalRow as unknown as { parsed?: unknown } | null)?.parsed;
    const portalSummary = portalParsed
      ? Gstr3bPortalSummarySchema.parse(portalParsed)
      : null;

    return { run, diffs, portalSummary };
  };

  if (isDemo) {
    const res = await withDemoTimeout(runDbFlow(), null, 1500);
    if (res) {
      upsertDemoGstr3bEntry(res);
    }
    return res;
  }

  return runDbFlow();
}

function alertRank(level: Gstr3bCockpitState['alertLevel']): number {
  switch (level) {
    case 'critical':
      return 0;
    case 'warning':
      return 1;
    case 'ready':
      return 2;
    case 'filed':
      return 3;
  }
}

function buildDemoFirmAlerts(
  firmId?: string,
  now?: Date | string
): Gstr3bFirmAlertItem[] {
  const effectiveFirmId = firmId ?? DEMO_FIRM_ID;
  const byRunId = new Map<
    string,
    {
      entry: Gstr3bRunDetail;
      clientName: string;
      scheme: 'regular' | 'qrmp';
      stateCode: string;
    }
  >();

  for (const scenario of DEMO_GSTR3B_SCENARIOS) {
    if (scenario.run.firmId !== effectiveFirmId) continue;
    const cached = demoEntriesByRunId.get(scenario.run.id);
    const entry = cached
      ? cloneEntry(cached)
      : seedDemoEntry(scenario.clientId, scenario.run.period);
    byRunId.set(entry.run.id, {
      entry,
      clientName: scenario.clientName,
      scheme: 'regular',
      stateCode: scenario.stateCode,
    });
  }

  for (const [runId, entry] of demoEntriesByRunId.entries()) {
    if (entry.run.firmId !== effectiveFirmId || byRunId.has(runId)) continue;
    const devClient = getDevRawClientById(entry.run.clientId);
    byRunId.set(runId, {
      entry: cloneEntry(entry),
      clientName:
        devClient?.trade_name || devClient?.legal_name || entry.run.computed.clientGstin,
      scheme: devClient?.scheme === 'qrmp' ? 'qrmp' : 'regular',
      stateCode: devClient?.state_code || entry.run.computed.clientGstin.slice(0, 2),
    });
  }

  const items: Gstr3bFirmAlertItem[] = [];
  for (const { entry, clientName, scheme, stateCode } of byRunId.values()) {
    const state = evaluateGstr3bCockpitState(entry.run, now, {
      diffs: entry.diffs,
      scheme,
      stateCode,
    });

    items.push({
      runId: entry.run.id,
      firmId: entry.run.firmId,
      clientId: entry.run.clientId,
      clientName,
      clientGstin: entry.run.computed.clientGstin,
      period: entry.run.period,
      status: entry.run.status,
      totalPmt06CashPaise: state.totalPmt06CashPaise,
      paymentPendingWarning: state.paymentPendingWarning,
      unresolvedDiffsCount: state.unresolvedBlockingDiffs,
      canMarkReadyToFile: state.canMarkReadyToFile,
      state,
    });
  }

  return items.sort(
    (a, b) =>
      alertRank(a.state.alertLevel) - alertRank(b.state.alertLevel) ||
      a.state.daysToDueDate - b.state.daysToDueDate
  );
}

/**
 * Lists GSTR-3B cockpit & calendar alert evaluations for a firm.
 */
export async function listGstr3bAlertsForFirm(
  firmId?: string,
  now?: Date | string
): Promise<Gstr3bFirmAlertItem[]> {
  const isDemo = checkIsDemoMode();

  const runDbFlow = async (): Promise<Gstr3bFirmAlertItem[]> => {
    const supabase = await createServerClient();
    let query = supabase
      .from('gstr3b_runs' as never)
      .select(
        '*, clients(legal_name, trade_name, gstin, scheme, state_code)'
      )
      .is('deleted_at', null)
      .order('updated_at', { ascending: false });

    if (firmId) {
      query = query.eq('firm_id', firmId);
    }

    const { data: runRows, error } = await query;
    if (error) {
      throw error;
    }

    const rows = (runRows ?? []) as unknown as Array<
      Gstr3bRunDbRow & {
        clients: {
          legal_name: string;
          trade_name: string | null;
          gstin: string;
          scheme: string;
          state_code: string;
        } | null;
      }
    >;

    if (rows.length === 0) {
      return isDemo ? buildDemoFirmAlerts(firmId, now) : [];
    }

    const runIds = rows.map((r) => r.id);
    const { data: diffRows } = await supabase
      .from('gstr3b_diffs' as never)
      .select('*')
      .in('run_id', runIds);

    const diffsByRunId = new Map<string, Gstr3bDiffRow[]>();
    for (const rawDiff of (diffRows ?? []) as unknown as Gstr3bDiffDbRow[]) {
      const mapped = mapDiffDbRow(rawDiff);
      const list = diffsByRunId.get(mapped.runId) ?? [];
      list.push(mapped);
      diffsByRunId.set(mapped.runId, list);
    }

    const items: Gstr3bFirmAlertItem[] = rows.map((row) => {
      const run = mapRunDbRow(row);
      const diffs = diffsByRunId.get(run.id) ?? [];
      const clientInfo = row.clients;
      const scheme = clientInfo?.scheme === 'qrmp' ? 'qrmp' : 'regular';
      const stateCode =
        clientInfo?.state_code || run.computed.clientGstin.slice(0, 2);

      const state = evaluateGstr3bCockpitState(run, now, {
        diffs,
        scheme,
        stateCode,
      });

      return {
        runId: run.id,
        firmId: run.firmId,
        clientId: run.clientId,
        clientName:
          clientInfo?.trade_name ||
          clientInfo?.legal_name ||
          run.computed.clientGstin,
        clientGstin: clientInfo?.gstin || run.computed.clientGstin,
        period: run.period,
        status: run.status,
        totalPmt06CashPaise: state.totalPmt06CashPaise,
        paymentPendingWarning: state.paymentPendingWarning,
        unresolvedDiffsCount: state.unresolvedBlockingDiffs,
        canMarkReadyToFile: state.canMarkReadyToFile,
        state,
      };
    });

    return items.sort(
      (a, b) =>
        alertRank(a.state.alertLevel) - alertRank(b.state.alertLevel) ||
        a.state.daysToDueDate - b.state.daysToDueDate
    );
  };

  if (isDemo) {
    return withDemoTimeout(
      runDbFlow(),
      () => buildDemoFirmAlerts(firmId, now),
      1500
    );
  }

  return runDbFlow();
}
