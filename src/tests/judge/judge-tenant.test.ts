import { describe, it, expect, vi } from 'vitest';
import crypto from 'node:crypto';
import {
  generateSecurePassword,
  generateJudgeTenantData,
  generateMarathiDisputeReminder,
  buildJudgeSyntheticData,
  runJudgeTenantProvisioning,
} from '../../../scripts/create-judge-tenant.mjs';

describe('Judge Tenant Generator Suite (create-judge-tenant.mjs)', () => {
  describe('1. Random Password Generator', () => {
    it('generates a password of default length 16', () => {
      const pwd = generateSecurePassword();
      expect(pwd).toHaveLength(16);
    });

    it('generates a password of custom length when specified', () => {
      const pwd24 = generateSecurePassword(24);
      const pwd32 = generateSecurePassword(32);
      expect(pwd24).toHaveLength(24);
      expect(pwd32).toHaveLength(32);
    });

    it('satisfies high-entropy character class requirements (upper, lower, digit, symbol)', () => {
      for (let i = 0; i < 15; i++) {
        const pwd = generateSecurePassword(20);
        expect(/[A-Z]/.test(pwd)).toBe(true);
        expect(/[a-z]/.test(pwd)).toBe(true);
        expect(/[0-9]/.test(pwd)).toBe(true);
        expect(/[!@#$%^&*()_+~=]/.test(pwd)).toBe(true);
      }
    });

    it('produces unique random passwords across repeated invocations (zero hardcoded strings)', () => {
      const set = new Set<string>();
      for (let i = 0; i < 50; i++) {
        set.add(generateSecurePassword(16));
      }
      expect(set.size).toBe(50);
    });
  });

  describe('2. Judge Tenant Identity & Role Assignment', () => {
    it('generates the exact requested firm, client, and user roles', () => {
      const data = generateJudgeTenantData('test99');

      // Firm
      expect(data.firm.name).toBe('Judge Evaluation Practice LLP');
      expect(data.firm.id).toBeDefined();

      // Accountant (admin)
      expect(data.accountant.role).toBe('admin');
      expect(data.accountant.email).toBe('judge-ca-test99@example.com');
      expect(data.accountant.password).toBeTruthy();
      expect(data.accountant.password).not.toBe('password');

      // Client
      expect(data.client.legal_name).toBe('Shree Ganesh Traders (Demo)');
      expect(data.client.trade_name).toBe('Shree Ganesh Traders');
      expect(data.client.gstin).toBe('27AAPFU0939F1ZV');
      expect(data.client.state_code).toBe('27');
      expect(data.client.scheme).toBe('regular');
      expect(data.client.language).toBe('mr');
      expect(data.client.sells_exempt).toBe(true);
      expect(data.client.sells_taxable).toBe(true);

      // Client Owner (owner)
      expect(data.clientOwner.role).toBe('owner');
      expect(data.clientOwner.email).toBe('judge-owner-test99@example.com');
      expect(data.clientOwner.password).toBeTruthy();

      // Intake Associate (intake)
      expect(data.intakeAssociate.role).toBe('intake');
      expect(data.intakeAssociate.email).toBe('judge-intake-test99@example.com');
      expect(data.intakeAssociate.password).toBeTruthy();
    });

    it('generates random hex suffix when suffix is omitted', () => {
      const data1 = generateJudgeTenantData();
      const data2 = generateJudgeTenantData();

      expect(data1.suffix).toMatch(/^[a-f0-9]{6}$/);
      expect(data2.suffix).toMatch(/^[a-f0-9]{6}$/);
      expect(data1.suffix).not.toBe(data2.suffix);
      expect(data1.accountant.email).toContain(data1.suffix);
      expect(data2.accountant.email).toContain(data2.suffix);
    });

    it('assigns unique UUIDs across all entities and accounts', () => {
      const data = generateJudgeTenantData('unique');
      const ids = [
        data.firm.id,
        data.client.id,
        data.accountant.id,
        data.clientOwner.id,
        data.intakeAssociate.id,
      ];
      const uniqueIds = new Set(ids);
      expect(uniqueIds.size).toBe(ids.length);
    });
  });

  describe('3. Synthetic Relational Data Structures', () => {
    it('creates 3 suppliers with valid GSTIN structures', () => {
      const tenant = generateJudgeTenantData('syn1');
      const synthetic = buildJudgeSyntheticData(tenant);

      expect(synthetic.suppliers).toHaveLength(3);
      const supplierNames = synthetic.suppliers.map((s: { name: string }) => s.name);
      expect(supplierNames).toContain('Rajesh Hardware Mart');
      expect(supplierNames).toContain('Patil Industrial Tools');
      expect(supplierNames).toContain('Deshmukh Packaging Solutions');

      for (const supp of synthetic.suppliers) {
        expect(supp.firm_id).toBe(tenant.firm.id);
        expect(supp.client_id).toBe(tenant.client.id);
        expect(supp.gstin).toHaveLength(15);
      }
    });

    it('creates exactly 3 inward purchase bills with matching documents and invoices', () => {
      const tenant = generateJudgeTenantData('syn2');
      const synthetic = buildJudgeSyntheticData(tenant);

      expect(synthetic.documents).toHaveLength(3);
      expect(synthetic.invoices).toHaveLength(3);

      // Verify documents
      for (const doc of synthetic.documents) {
        expect(doc.firm_id).toBe(tenant.firm.id);
        expect(doc.client_id).toBe(tenant.client.id);
        expect(doc.kind).toBe('purchase_bill');
        expect(doc.sha256).toHaveLength(64);
        expect(doc.size_bytes).toBeGreaterThan(0);
      }

      // Verify Bill 3 is voice note intake with Marathi note
      const doc3 = synthetic.documents[2];
      expect(doc3.source).toBe('voice_note');
      expect(doc3.owner_note).toContain('व्हॉइस नोट');
      expect(doc3.uploaded_by).toBe(tenant.clientOwner.id);

      // Verify invoices
      const invNos = synthetic.invoices.map((inv: { invoice_no: string }) => inv.invoice_no);
      expect(invNos).toEqual(['INV-2026-001', 'INV-2026-002', 'INV-2026-003']);

      for (const inv of synthetic.invoices) {
        expect(inv.period_fp).toBe('102026');
        expect(inv.place_of_supply).toBe('27');
        expect(inv.taxable_value).toBeGreaterThan(0);
        expect(inv.total).toBeGreaterThan(inv.taxable_value);
      }
    });

    it('creates counterpart GSTR-2B import batch and 3 records (matched, mismatch, missing in books)', () => {
      const tenant = generateJudgeTenantData('syn3');
      const synthetic = buildJudgeSyntheticData(tenant);

      expect(synthetic.gstr2bImport.return_period_fp).toBe('102026');
      expect(synthetic.gstr2bImport.record_count).toBe(3);
      expect(synthetic.gstr2bRecords).toHaveLength(3);

      const [rec1, rec2, rec3] = synthetic.gstr2bRecords;

      // Record 1 matches Bill 1
      expect(rec1.doc_no).toBe('INV-2026-001');
      expect(rec1.taxable_value).toBe(25000);
      expect(rec1.ims_action).toBe('accepted');

      // Record 2 matches Bill 2 with mismatch (40000 reported vs 50000 in books)
      expect(rec2.doc_no).toBe('INV-2026-002');
      expect(rec2.taxable_value).toBe(40000);
      expect(rec2.ims_action).toBe('pending');
      expect(rec2.itc_reason).toContain('Taxable value mismatch');

      // Record 3 not in purchase register
      expect(rec3.doc_no).toBe('INV-2026-088');
      expect(rec3.ims_action).toBe('pending');
    });

    it('creates 1 reconciliation run with mismatch and quantified ITC at risk', () => {
      const tenant = generateJudgeTenantData('syn4');
      const synthetic = buildJudgeSyntheticData(tenant);

      expect(synthetic.reconciliationRun.period_fp).toBe('102026');
      expect(synthetic.reconciliationRun.status).toBe('completed');
      expect(synthetic.reconciliationRun.summary.mismatch).toBe(1);
      expect(synthetic.reconciliationRun.summary.itc_at_risk).toBeGreaterThan(0);

      expect(synthetic.reconciliationResults).toHaveLength(3);

      const res1 = synthetic.reconciliationResults.find((r: { status: string }) => r.status === 'matched');
      const res2 = synthetic.reconciliationResults.find((r: { status: string }) => r.status === 'mismatch');
      const res3 = synthetic.reconciliationResults.find((r: { status: string }) => r.status === 'missing_in_2b');

      expect(res1).toBeDefined();
      expect(res2).toBeDefined();
      expect(res3).toBeDefined();

      if (!res1 || !res2 || !res3) {
        throw new Error('Reconciliation results are missing');
      }

      expect(res1.match_pass).toBe(1);
      expect(res1.itc_at_risk).toBe(0);

      expect(res2.match_pass).toBe(2);
      expect(res2.diff_taxable).toBe(10000);
      expect(res2.itc_at_risk).toBe(9000);
      expect(res2.user_decision).toBe('disputed');

      expect(res3.gstr2b_record_id).toBeNull();
      expect(res3.itc_at_risk).toBe(2700);
    });

    it('creates 1 dispute case with Marathi draft reminder adhering strictly to statutory rules', () => {
      const tenant = generateJudgeTenantData('syn5');
      const synthetic = buildJudgeSyntheticData(tenant);

      const c = synthetic.disputeCase;
      expect(c.state).toBe('open');
      expect(c.total_itc_at_risk).toBe(9000);
      expect(c.period_fp).toBe('102026');

      expect(synthetic.caseItems).toHaveLength(1);
      expect(synthetic.caseEvents.length).toBeGreaterThanOrEqual(2);

      const draft = synthetic.draftAction;
      expect(draft.language).toBe('mr');
      expect(draft.status).toBe('draft_requires_approval');

      // Verify SHA-256 payload hash
      const canonicalPayload = `${c.id}:mr:${draft.body}`;
      const expectedHash = crypto.createHash('sha256').update(canonicalPayload, 'utf8').digest('hex');
      expect(draft.payload_hash).toBe(expectedHash);

      // Verify strict statutory wording rules from AGENT_HEADER.md
      expect(draft.body).toContain(
        'Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.'
      );
      expect(draft.body).toContain('Interest under Section 50');
      expect(draft.body).toContain('Section 16(2)');
      expect(draft.body).toContain('Rule 37A');

      // Prohibited checks: NO fixed interest rates and NO prohibited phrase
      expect(draft.body).not.toContain('IMS is mandatory since April 2026');
      expect(draft.body).not.toContain('18%');
      expect(draft.body).not.toContain('24%');
    });

    it('creates 1 shop owner voice note linked to Bill 3 in Marathi', () => {
      const tenant = generateJudgeTenantData('syn6');
      const synthetic = buildJudgeSyntheticData(tenant);

      const vn = synthetic.voiceNote;
      expect(vn.language).toBe('mr');
      expect(vn.document_id).toBe(synthetic.documents[2].id);
      expect(vn.duration_seconds).toBe(18.5);
      expect(vn.transcript_status).toBe('completed');
      expect(vn.transcript).toBeTruthy();
      expect(vn.created_by).toBe(tenant.clientOwner.id);
    });
  });

  describe('4. Standalone Marathi Template Verification', () => {
    it('renders Marathi reminder with exact numbers and statutory citations', () => {
      const text = generateMarathiDisputeReminder({
        supplierName: 'Test Supplier Pvt Ltd',
        clientName: 'Shree Ganesh Traders',
        clientGstin: '27AAPFU0939F1ZV',
        periodFp: '102026',
        totalItcAtRisk: 12500,
        invoices: [
          {
            invoiceNumber: 'INV-101',
            invoiceDate: '2026-10-10',
            taxableAmount: 100000,
            taxAmount: 18000,
            differenceAmount: 5500,
            discrepancyType: 'tax_mismatch',
          },
        ],
      });

      expect(text).toContain('Test Supplier Pvt Ltd');
      expect(text).toContain('27AAPFU0939F1ZV');
      expect(text).toContain('12,500.00');
      expect(text).toContain('INV-101');
      expect(text).toContain('Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.');
      expect(text).toContain('Interest under Section 50');
      expect(text).toContain('Section 16(2)');
      expect(text).toContain('Rule 37A');
    });
  });

  describe('5. Offline & Demo Fallback Logic', () => {
    it('gracefully falls back to offline demo mode when forced or when Supabase is unreachable', async () => {
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      const result = await runJudgeTenantProvisioning({
        forceOffline: true,
        suffix: 'offline1',
      });

      consoleSpy.mockRestore();

      expect(result.mode).toBe('offline_demo');
      expect(result.judgeData.accountant.email).toBe('judge-ca-offline1@example.com');
      expect(result.judgeData.client.gstin).toBe('27AAPFU0939F1ZV');
      expect(result.syntheticData.invoices).toHaveLength(3);
      expect(result.syntheticData.gstr2bRecords).toHaveLength(3);
    });

    it('supports dry-run mode without attempting database writes', async () => {
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      const result = await runJudgeTenantProvisioning({
        dryRun: true,
        suffix: 'dryrun1',
      });

      consoleSpy.mockRestore();

      expect(result.mode).toBe('dry_run');
      expect(result.judgeData.firm.name).toBe('Judge Evaluation Practice LLP');
    });

    it('outputs clean JSON structure when jsonOutput is requested', async () => {
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      const output = await runJudgeTenantProvisioning({
        forceOffline: true,
        jsonOutput: true,
        suffix: 'json1',
      });

      consoleSpy.mockRestore();

      expect(output).toBeDefined();
      expect(output.mode).toBe('offline_demo');
      expect(output.tenant.accountant.email).toBe('judge-ca-json1@example.com');
      expect(output.syntheticSummary.billsCount).toBe(3);
      expect(output.syntheticSummary.gstr2bRecordsCount).toBe(3);
    });
  });
});
