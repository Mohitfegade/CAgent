import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getReturnPeriodReadiness,
  getExportsForPeriod,
  getAvailableReturnPeriods,
  getDemoExportsCache,
} from '@/lib/exports/queries';
import { approveAndGenerateExportAction } from '@/lib/exports/actions';

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

vi.mock('@/lib/env', () => ({
  checkIsDemoMode: vi.fn(() => true),
}));

vi.mock('@/lib/auth/roles', () => ({
  requireFirmRole: vi.fn(async () => ({
    user: {
      id: '00000000-0000-4000-8000-000000000001',
      email: 'ca.demo@gstsaathi.in',
      user_metadata: { name: 'CA Rajesh Sharma [Demo]' },
    },
    firm: {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Sharma & Associates CA Firm',
      role: 'admin',
    },
  })),
}));

describe('Returns Tab Queries and Actions (returns-tab.test.ts)', () => {
  const clientId = 'c1111111-1111-4111-8111-111111111111';
  const periodFp = '042026';

  beforeEach(() => {
    vi.clearAllMocks();
    getDemoExportsCache().clear();
  });

  describe('getReturnPeriodReadiness (Demo Mode)', () => {
    it('returns structured readiness data with all checks in demo mode', async () => {
      const readiness = await getReturnPeriodReadiness(clientId, periodFp);

      expect(readiness.periodFp).toBe(periodFp);
      expect(readiness.hasReconRun).toBe(true);
      expect(readiness.totalReconItems).toBe(15);
      expect(readiness.decidedItemsCount).toBe(15);
      expect(readiness.undecidedItemsCount).toBe(0);
      expect(readiness.openCasesCount).toBe(0);
      expect(readiness.isReady).toBe(true);

      // Check 1: Inward Recon Run
      expect(readiness.checks.reconRun.id).toBe('recon_run');
      expect(readiness.checks.reconRun.status).toBe('pass');
      expect(readiness.checks.reconRun.actionUrl).toContain('/reconciliation');

      // Check 2: Accountant Decisions
      expect(readiness.checks.decisions.id).toBe('decisions');
      expect(readiness.checks.decisions.status).toBe('pass');
      expect(readiness.checks.decisions.message).toContain('All 15 inward items triaged');

      // Check 3: Urgent Supplier Cases
      expect(readiness.checks.cases.id).toBe('cases');
      expect(readiness.checks.cases.status).toBe('pass');
      expect(readiness.checks.cases.message).toContain('No open supplier dispute cases');
    });
  });

  describe('getAvailableReturnPeriods', () => {
    it('returns default return periods when offline/demo', async () => {
      const periods = await getAvailableReturnPeriods(clientId);
      expect(periods).toContain('042026');
      expect(periods.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('approveAndGenerateExportAction (Demo Mode)', () => {
    it('approves and generates an IMS Action Sheet with SHA-256 hash', async () => {
      const result = await approveAndGenerateExportAction(clientId, periodFp, 'ims_action_sheet');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      const { exportRecord, content, filename, payloadHash } = result.data!;
      expect(exportRecord.kind).toBe('ims_action_sheet');
      expect(exportRecord.payload_hash).toMatch(/^[a-f0-9]{64}$/);
      expect(payloadHash).toBe(exportRecord.payload_hash);
      expect(filename).toContain('ims_action_sheet');
      expect(content).toContain('Supplier GSTIN');
      expect(content).toContain('ACCEPT');

      // Verify cached in memory
      const cached = await getExportsForPeriod(clientId, periodFp);
      expect(cached).toHaveLength(1);
      expect(cached[0].kind).toBe('ims_action_sheet');
    });

    it('approves and generates Reconciliation Audit Summary HTML with executive seal', async () => {
      const result = await approveAndGenerateExportAction(clientId, periodFp, 'recon_summary');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      const { exportRecord, content, filename, payloadHash } = result.data!;
      expect(exportRecord.kind).toBe('recon_summary');
      expect(payloadHash).toMatch(/^[a-f0-9]{64}$/);
      expect(filename).toContain('recon_summary');
      expect(content).toContain('<!DOCTYPE html>');
      expect(content).toContain('Executive Summary');
      expect(content).toContain('Interest under Section 50');
      expect(content).toContain('Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.');
    });

    it('approves and generates Draft GSTR-1 Outward Return JSON with B2B supplies', async () => {
      const result = await approveAndGenerateExportAction(clientId, periodFp, 'gstr1_json');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      const { exportRecord, content, filename, payloadHash } = result.data!;
      expect(exportRecord.kind).toBe('gstr1_json');
      expect(payloadHash).toMatch(/^[a-f0-9]{64}$/);
      expect(filename).toContain('gstr1');

      const parsed = JSON.parse(content);
      expect(parsed.gstin).toBeDefined();
      expect(parsed.fp).toBe(periodFp);
      expect(parsed.b2b).toBeInstanceOf(Array);
      expect(parsed.b2b.length).toBeGreaterThan(0);
    });
  });
});
