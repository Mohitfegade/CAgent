/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { generateImsActionSheet, type ImsSheetRecordInput } from '@/lib/exports/ims-sheet';
import { generateReconSummaryHtml, type ReconSummaryInput } from '@/lib/exports/recon-summary';
import { generateGstr1Json, type Gstr1ExportInput } from '@/lib/exports/gstr1-json';
import { getReturnPeriodReadiness } from '@/lib/exports/queries';
import type { Database } from '@/lib/database.types';

// Mock Next.js cache and env
vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

vi.mock('@/lib/env', () => ({
  checkIsDemoMode: vi.fn(() => false),
}));

// In-memory test state
const clientId = '22222222-2222-4222-a222-222222222222';
const periodFp = '042026';
const clientGstin = '27AAPFU0939F1ZV';

let mockRuns: any[] = [];
let mockResults: any[] = [];
let mockCases: any[] = [];

function createMockSupabase() {
  return {
    from: vi.fn((tableName: string) => {
      let filteredRuns = [...mockRuns];
      let filteredResults = [...mockResults];
      let filteredCases = [...mockCases];

      const chain: any = {
        select: vi.fn((_cols?: string) => chain),
        eq: vi.fn((col: string, val: any) => {
          if (tableName === 'reconciliation_runs') {
            filteredRuns = filteredRuns.filter((r) => r[col] === val);
          } else if (tableName === 'reconciliation_results') {
            filteredResults = filteredResults.filter((r) => r[col] === val);
          } else if (tableName === 'cases') {
            filteredCases = filteredCases.filter((r) => r[col] === val);
          }
          return chain;
        }),
        is: vi.fn((col: string, val: any) => {
          if (tableName === 'reconciliation_runs') {
            filteredRuns = filteredRuns.filter((r) =>
              val === null ? r[col] === null : r[col] === val
            );
          } else if (tableName === 'cases') {
            filteredCases = filteredCases.filter((r) =>
              val === null ? r[col] === null : r[col] === val
            );
          }
          return chain;
        }),
        in: vi.fn((col: string, vals: any[]) => {
          if (tableName === 'cases') {
            filteredCases = filteredCases.filter((r) => vals.includes(r[col]));
          }
          return chain;
        }),
        order: vi.fn((_col: string, _opts?: any) => chain),
        limit: vi.fn((n: number) => {
          if (tableName === 'reconciliation_runs') {
            filteredRuns = filteredRuns.slice(0, n);
          }
          return chain;
        }),
      };

      chain.then = (resolve: any) => {
        if (tableName === 'reconciliation_runs') {
          return resolve({ data: filteredRuns, error: null });
        }
        if (tableName === 'reconciliation_results') {
          return resolve({ data: filteredResults, error: null });
        }
        if (tableName === 'cases') {
          return resolve({ data: filteredCases, error: null });
        }
        return resolve({ data: [], error: null });
      };

      return chain;
    }),
  };
}

let mockSupabaseInstance: any;

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: vi.fn(async () => mockSupabaseInstance),
}));

/**
 * Gate check simulation mirroring migration 190 create_export RPC logic:
 * Requires an active reconciliation run for the period where at least one result has user_decision IS NOT NULL.
 */
function evaluateDbApprovalGate(
  runs: any[],
  results: any[],
  targetClientId: string,
  targetPeriodFp: string
): { allowed: boolean; error?: string } {
  const matchingRuns = runs.filter(
    (r) => r.client_id === targetClientId && r.period_fp === targetPeriodFp && !r.deleted_at
  );

  if (matchingRuns.length === 0) {
    return { allowed: false, error: 'NO_APPROVED_RECONCILIATION_RUN' };
  }

  const runIds = new Set(matchingRuns.map((r) => r.id));
  const hasApprovedDecision = results.some(
    (res) => runIds.has(res.run_id) && res.user_decision !== null && res.user_decision !== undefined && res.user_decision !== 'none'
  );

  if (!hasApprovedDecision) {
    return { allowed: false, error: 'NO_APPROVED_RECONCILIATION_RUN' };
  }

  return { allowed: true };
}

describe('Exports Approval Gate Enforcement (gate.test.ts)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRuns = [];
    mockResults = [];
    mockCases = [];
    mockSupabaseInstance = createMockSupabase();
  });

  describe('Scenario 1: NO reconciliation run exists for that period', () => {
    it('rejects readiness with warning and clear error message', async () => {
      // Setup: Database has no reconciliation runs for period 042026
      mockRuns = [];
      mockResults = [];

      const readiness = await getReturnPeriodReadiness(clientId, periodFp);

      expect(readiness.hasReconRun).toBe(false);
      expect(readiness.isReady).toBe(false);
      expect(readiness.checks.reconRun.status).toBe('warning');
      expect(readiness.checks.reconRun.message).toContain('No reconciliation run executed');
      expect(readiness.checks.decisions.status).toBe('warning');
      expect(readiness.checks.decisions.message).toContain('Reconciliation run required');
    });

    it('rejects RPC export generation with NO_APPROVED_RECONCILIATION_RUN', () => {
      const gateResult = evaluateDbApprovalGate(mockRuns, mockResults, clientId, periodFp);
      expect(gateResult.allowed).toBe(false);
      expect(gateResult.error).toBe('NO_APPROVED_RECONCILIATION_RUN');
    });

    it('throws error if attempting to generate IMS action sheet with empty records', () => {
      expect(() => {
        generateImsActionSheet([], { clientGstin, periodFp });
      }).toThrow('No approved decisions found for export');
    });
  });

  describe('Scenario 2: Reconciliation run exists BUT zero decisions have been approved', () => {
    beforeEach(() => {
      mockRuns = [
        {
          id: 'run-100',
          client_id: clientId,
          period_fp: periodFp,
          created_at: '2026-04-14T10:00:00Z',
          deleted_at: null,
          counts: { total: 3, matched: 2, mismatch: 1 },
          total_itc_at_risk: 5000,
        },
      ];

      // 3 reconciliation results, but none have user_decision
      mockResults = [
        { id: 'res-1', run_id: 'run-100', user_decision: null, ims_suggestion: 'accept', itc_at_risk: 0 },
        { id: 'res-2', run_id: 'run-100', user_decision: null, ims_suggestion: 'accept', itc_at_risk: 0 },
        { id: 'res-3', run_id: 'run-100', user_decision: 'none', ims_suggestion: 'pending', itc_at_risk: 5000 },
      ];
    });

    it('flags unapproved decisions in readiness check with exact pending counts', async () => {
      const readiness = await getReturnPeriodReadiness(clientId, periodFp);

      expect(readiness.hasReconRun).toBe(true);
      expect(readiness.reconRunId).toBe('run-100');
      expect(readiness.totalReconItems).toBe(3);
      expect(readiness.decidedItemsCount).toBe(0);
      expect(readiness.undecidedItemsCount).toBe(3);
      expect(readiness.isReady).toBe(false);
      expect(readiness.checks.reconRun.status).toBe('pass');
      expect(readiness.checks.decisions.status).toBe('warning');
      expect(readiness.checks.decisions.message).toBe('3 of 3 inward items awaiting accountant decision.');
    });

    it('rejects database export generation gate when zero user decisions are approved', () => {
      const gateResult = evaluateDbApprovalGate(mockRuns, mockResults, clientId, periodFp);
      expect(gateResult.allowed).toBe(false);
      expect(gateResult.error).toBe('NO_APPROVED_RECONCILIATION_RUN');
    });

    it('rejects IMS Action Sheet generation with clear error message', () => {
      const undecidiedRecords: ImsSheetRecordInput[] = [
        {
          supplier_gstin: '27AABCO1234F1Z5',
          invoice_no: 'INV-001',
          taxable_value: 10000,
          cgst: 900,
          sgst: 900,
          user_decision: null, // No decision yet
        },
        {
          supplier_gstin: '27AABCB1234D1Z2',
          invoice_no: 'INV-002',
          taxable_value: 20000,
          cgst: 1800,
          sgst: 1800,
          user_decision: 'none', // No decision taken
        },
      ];

      expect(() => {
        generateImsActionSheet(undecidiedRecords, { clientGstin, periodFp });
      }).toThrow('No approved decisions found for export');
    });
  });

  describe('Scenario 3: Once decisions are approved, export generation succeeds', () => {
    beforeEach(() => {
      mockRuns = [
        {
          id: 'run-100',
          client_id: clientId,
          period_fp: periodFp,
          created_at: '2026-04-14T10:00:00Z',
          deleted_at: null,
          counts: { total: 3, matched: 2, mismatch: 1 },
          total_itc_at_risk: 0,
        },
      ];

      // All 3 items approved by accountant
      mockResults = [
        { id: 'res-1', run_id: 'run-100', user_decision: 'accepted', ims_suggestion: 'accept', itc_at_risk: 0 },
        { id: 'res-2', run_id: 'run-100', user_decision: 'rejected', ims_suggestion: 'reject', itc_at_risk: 0 },
        { id: 'res-3', run_id: 'run-100', user_decision: 'pending', ims_suggestion: 'pending', itc_at_risk: 0 },
      ];
      mockCases = []; // No open cases
    });

    it('readiness check reports isReady: true and all checks pass', async () => {
      const readiness = await getReturnPeriodReadiness(clientId, periodFp);

      expect(readiness.hasReconRun).toBe(true);
      expect(readiness.totalReconItems).toBe(3);
      expect(readiness.decidedItemsCount).toBe(3);
      expect(readiness.undecidedItemsCount).toBe(0);
      expect(readiness.decisionsSummary).toEqual({
        accepted: 1,
        rejected: 1,
        pending: 1,
        none: 0,
      });
      expect(readiness.isReady).toBe(true);
      expect(readiness.checks.reconRun.status).toBe('pass');
      expect(readiness.checks.decisions.status).toBe('pass');
      expect(readiness.checks.decisions.message).toContain('All 3 inward items triaged');
      expect(readiness.checks.cases.status).toBe('pass');
    });

    it('database approval gate succeeds when decisions are present', () => {
      const gateResult = evaluateDbApprovalGate(mockRuns, mockResults, clientId, periodFp);
      expect(gateResult.allowed).toBe(true);
      expect(gateResult.error).toBeUndefined();
    });

    it('generates valid IMS Action Sheet CSV with cryptographic payload hash', () => {
      const approvedRecords: ImsSheetRecordInput[] = [
        {
          supplier_gstin: '27AABCO1234F1Z5',
          supplier_name: 'Omkar Steels Pvt Ltd',
          invoice_no: 'INV-001',
          invoice_date: '2026-04-10',
          taxable_value: 10000,
          cgst: 900,
          sgst: 900,
          igst: 0,
          total: 11800,
          user_decision: 'accepted',
        },
        {
          supplier_gstin: '27AABCB1234D1Z2',
          supplier_name: 'Bharat Components Ltd',
          invoice_no: 'INV-002',
          invoice_date: '2026-04-12',
          taxable_value: 20000,
          cgst: 1800,
          sgst: 1800,
          igst: 0,
          total: 23600,
          user_decision: 'rejected',
        },
        {
          supplier_gstin: '24AAACH6789K1ZP',
          supplier_name: 'Gujarat Petrochem',
          invoice_no: 'GPT-992',
          invoice_date: '2026-04-05',
          doc_type: 'credit_note',
          is_credit_note: true,
          taxable_value: -5000,
          cgst: 0,
          sgst: 0,
          igst: -900,
          total: -5900,
          user_decision: 'pending',
        },
      ];

      const result = generateImsActionSheet(approvedRecords, { clientGstin, periodFp });

      expect(result.rowCount).toBe(3);
      expect(result.summary).toEqual({
        accepted: 1,
        rejected: 1,
        pending: 1,
        totalTax: 4500, // (900+900) + (1800+1800) - 900 = 4500
      });
      expect(result.payloadHash).toMatch(/^[a-f0-9]{64}$/);
      expect(result.csv).toContain('Supplier GSTIN,Supplier Legal / Trade Name,Invoice Number');
      expect(result.csv).toContain('ACCEPT');
      expect(result.csv).toContain('REJECT');
      expect(result.csv).toContain('PENDING');
    });

    it('generates valid GSTR-1 JSON export when outward records are approved', () => {
      const gstr1Input: Gstr1ExportInput = {
        gstin: clientGstin,
        fp: periodFp,
        invoices: [
          {
            inum: 'SALES-001',
            idt: '15-04-2026',
            pos: '27',
            buyer_gstin: '27AABCB1234D1Z2',
            taxable_value: 50000,
            tax_rate: 18,
          },
        ],
      };

      const result = generateGstr1Json(gstr1Input);
      expect(result.payloadHash).toMatch(/^[a-f0-9]{64}$/);
      expect(result.summary.b2bInvoiceCount).toBe(1);
      expect(result.summary.totalTaxableValue).toBe(50000);
      expect(result.summary.totalCgst).toBe(4500);
      expect(result.summary.totalSgst).toBe(4500);
    });

    it('generates valid self-contained Recon Summary HTML with sign-off block', () => {
      const reconInput: ReconSummaryInput = {
        firmName: 'Kapadia & Associates CA Firm',
        clientName: 'Shree Ganesh Traders',
        clientGstin,
        returnPeriodFp: periodFp,
        runId: 'run-100',
        generatedAt: '2026-04-14T10:00:00Z',
        totalInwardInvoices: 3,
        totalInwardValue: 30000,
        totalTax: { igst: 0, cgst: 2700, sgst: 2700, total: 5400 },
        matchedCount: 2,
        matchedAmount: 30000,
        missingInBooksCount: 0,
        missingInBooksAmount: 0,
        missingIn2bCount: 1,
        missingIn2bAmount: 5000,
        totalItcAtRisk: 0,
        decisions: {
          accepted: { count: 1, taxableValue: 10000, taxCreditClaimed: 1800 },
          pending: { count: 1, taxableValue: 5000, taxCreditDeferred: 900 },
          rejected: { count: 1, taxableValue: 20000, taxCreditLost: 3600 },
        },
        signOff: {
          approverName: 'CA Rajesh Sharma',
          approverId: 'ca-user-001',
          membershipNo: 'ICAI-123456',
        },
      };

      const result = generateReconSummaryHtml(reconInput);
      expect(result.html).toContain('<!DOCTYPE html>');
      expect(result.html).toContain('Kapadia &amp; Associates CA Firm');
      expect(result.html).toContain('Shree Ganesh Traders');
      expect(result.html).toContain('CA Rajesh Sharma');
      expect(result.payloadHash).toMatch(/^[a-f0-9]{64}$/);
    });
  });
});
