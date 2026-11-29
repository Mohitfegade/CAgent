import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createHash } from 'node:crypto';
import {
  probeLocalSupabase,
  setupTenancyFixture,
  teardownTenancyFixture,
  type RealDbFixtureContext,
} from './real-db-helpers';

const dbEnv = await probeLocalSupabase();

describe.runIf(Boolean(dbEnv))(
  'Real-DB Integration: Statutory Exports & Sales Intake (Migration 190)',
  () => {
    let ctx: RealDbFixtureContext;

    beforeAll(async () => {
      ctx = await setupTenancyFixture(dbEnv!, 'exports');
    });

    afterAll(async () => {
      if (ctx) {
        await teardownTenancyFixture(ctx);
      }
    });

    // -------------------------------------------------------------------------
    // 1. Sales Invoices and Sales Invoice Lines Table & RLS
    // -------------------------------------------------------------------------
    it('creates sales invoice and outward lines (sales_invoice_lines) with unique line constraint and RLS', async () => {
      const periodFp = '102026';

      // 1. Insert parent sales invoice
      const { data: salesInv, error: salesInvErr } = await ctx.admin.client
        .from('sales_invoices')
        .insert({
          firm_id: ctx.firmId,
          client_id: ctx.clientId,
          invoice_no: 'SLS-REAL-001',
          invoice_date: '2026-10-15',
          place_of_supply: '27',
          taxable_value: 100000,
          cgst: 9000,
          sgst: 9000,
          igst: 0,
          total: 118000,
          doc_type: 'tax_invoice',
          status: 'draft',
        })
        .select('id')
        .single();

      expect(salesInvErr).toBeNull();
      expect(salesInv).toBeDefined();
      const salesInvoiceId = salesInv!.id;

      // 2. Insert line items into public.sales_invoice_lines (Migration 190)
      const { data: line1, error: line1Err } = await ctx.admin.client
        .from('sales_invoice_lines')
        .insert({
          sales_invoice_id: salesInvoiceId,
          line_no: 1,
          description: 'Industrial Sensor Module A',
          hsn: '84713010',
          qty: 10,
          unit: 'NOS',
          taxable_value: 50000,
          tax_rate: 18,
          cgst: 4500,
          sgst: 4500,
          igst: 0,
          cess: 0,
        })
        .select('*')
        .single();

      expect(line1Err).toBeNull();
      expect(line1).toBeDefined();
      expect(line1!.line_no).toBe(1);
      expect(Number(line1!.taxable_value)).toBe(50000);

      const { data: line2, error: line2Err } = await ctx.admin.client
        .from('sales_invoice_lines')
        .insert({
          sales_invoice_id: salesInvoiceId,
          line_no: 2,
          description: 'Industrial Sensor Module B',
          hsn: '84713020',
          qty: 20,
          unit: 'NOS',
          taxable_value: 50000,
          tax_rate: 18,
          cgst: 4500,
          sgst: 4500,
          igst: 0,
          cess: 0,
        })
        .select('*')
        .single();

      expect(line2Err).toBeNull();
      expect(line2).toBeDefined();
      expect(line2!.line_no).toBe(2);

      // 3. Verify unique constraint: duplicate (sales_invoice_id, line_no) must fail
      const { error: dupLineErr } = await ctx.admin.client
        .from('sales_invoice_lines')
        .insert({
          sales_invoice_id: salesInvoiceId,
          line_no: 1, // Duplicate line number!
          description: 'Conflicting Line',
          taxable_value: 1000,
          tax_rate: 18,
        });

      expect(dupLineErr).not.toBeNull();
      expect(dupLineErr?.message).toContain('duplicate key');

      // 4. Verify Cross-Firm RLS on sales_invoice_lines: Cross-firm admin cannot select
      const { data: crossLines } = await ctx.crossFirmAdmin.client
        .from('sales_invoice_lines')
        .select('*')
        .eq('sales_invoice_id', salesInvoiceId);

      expect(crossLines).toHaveLength(0);

      // 5. Verify Client Owner cannot insert sales_invoice_lines
      const { error: ownerInsertErr } = await ctx.owner.client
        .from('sales_invoice_lines')
        .insert({
          sales_invoice_id: salesInvoiceId,
          line_no: 3,
          description: 'Owner Unauthorized Line',
          taxable_value: 5000,
          tax_rate: 18,
        });

      expect(ownerInsertErr).not.toBeNull();
    });

    // -------------------------------------------------------------------------
    // 2. RPC create_export & Approval Gate Enforcement (Migration 190)
    // -------------------------------------------------------------------------
    it('enforces reconciliation approval gate in create_export RPC: rejects before approval, succeeds after', async () => {
      const periodFp = '112026';
      const samplePayload = 'Supplier GSTIN,Invoice No,Action\n27AAPFU0939F1ZV,INV-001,ACCEPT';
      const payloadHash = createHash('sha256').update(samplePayload, 'utf8').digest('hex');

      const rpcClient = ctx.admin.client as unknown as {
        rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
      };

      // Step 1: Attempt to call create_export when NO reconciliation run exists for period
      const { error: noRunErr } = await rpcClient.rpc('create_export', {
        p_client_id: ctx.clientId,
        p_period_fp: periodFp,
        p_kind: 'ims_action_sheet',
        p_payload_hash: payloadHash,
      });

      expect(noRunErr).not.toBeNull();
      expect(noRunErr?.message).toContain('NO_APPROVED_RECONCILIATION_RUN');

      // Step 2: Create a reconciliation run, but with ZERO approved decisions
      const { data: run, error: runErr } = await ctx.admin.client
        .from('reconciliation_runs')
        .insert({
          firm_id: ctx.firmId,
          client_id: ctx.clientId,
          period_fp: periodFp,
          status: 'completed',
          started_at: new Date().toISOString(),
          total_itc_at_risk: 18000,
          counts: { missing_in_2b: 1 },
        })
        .select('id')
        .single();

      expect(runErr).toBeNull();
      expect(run).toBeDefined();

      const { data: unapprovedRes, error: unapprovedResErr } = await ctx.admin.client
        .from('reconciliation_results')
        .insert({
          run_id: run!.id,
          status: 'missing_in_2b',
          itc_at_risk: 18000,
          ims_suggestion: 'pending',
          suggestion_reason: 'Awaiting accountant review',
          user_decision: 'none', // Zero approved decisions!
        })
        .select('id')
        .single();

      expect(unapprovedResErr).toBeNull();

      // Step 2b: Call create_export again -> still rejected because user_decision is null
      const { error: unapprovedGateErr } = await rpcClient.rpc('create_export', {
        p_client_id: ctx.clientId,
        p_period_fp: periodFp,
        p_kind: 'ims_action_sheet',
        p_payload_hash: payloadHash,
      });

      expect(unapprovedGateErr).not.toBeNull();
      expect(unapprovedGateErr?.message).toContain('NO_APPROVED_RECONCILIATION_RUN');

      // Step 3: Approve decision (set user_decision = 'accepted')
      const { error: updateDecErr } = await ctx.admin.client
        .from('reconciliation_results')
        .update({
          user_decision: 'accepted',
          decided_at: new Date().toISOString(),
          decided_by: ctx.admin.userId,
        })
        .eq('id', unapprovedRes!.id);

      expect(updateDecErr).toBeNull();

      // Step 4: Now call create_export RPC -> MUST succeed!
      const { data: exportRes, error: exportErr } = await rpcClient.rpc('create_export', {
        p_client_id: ctx.clientId,
        p_period_fp: periodFp,
        p_kind: 'ims_action_sheet',
        p_payload_hash: payloadHash,
      });

      expect(exportErr).toBeNull();
      expect(exportRes).toBeDefined();
      const exportPayload = exportRes as {
        id: string;
        export_id: string;
        payload_hash: string;
        approved_by: string;
        status: string;
      };

      expect(exportPayload.status).toBe('approved');
      expect(exportPayload.payload_hash).toBe(payloadHash);
      expect(exportPayload.approved_by).toBe(ctx.admin.userId);

      // Step 5: Verify record exists in public.exports table
      const { data: exportRow, error: fetchExportErr } = await ctx.admin.client
        .from('exports')
        .select('*')
        .eq('id', exportPayload.id)
        .single();

      expect(fetchExportErr).toBeNull();
      expect(exportRow).toBeDefined();
      expect(exportRow!.firm_id).toBe(ctx.firmId);
      expect(exportRow!.client_id).toBe(ctx.clientId);
      expect(exportRow!.period_fp).toBe(periodFp);
      expect(exportRow!.kind).toBe('ims_action_sheet');
      expect(exportRow!.payload_hash).toBe(payloadHash);
      expect(exportRow!.approved_by).toBe(ctx.admin.userId);
      expect(exportRow!.approved_at).not.toBeNull();

      // Step 6: Verify immutable audit event was emitted via trg_audit_exports
      const { data: auditEvents, error: auditErr } = await ctx.admin.client
        .from('audit_events')
        .select('*')
        .eq('entity', 'export')
        .eq('entity_id', exportPayload.id);

      expect(auditErr).toBeNull();
      expect(auditEvents && auditEvents.length > 0).toBe(true);
      expect(auditEvents![0].payload_hash).toBe(payloadHash);
    });

    // -------------------------------------------------------------------------
    // 3. Multi-Tenant RLS & Security Validation
    // -------------------------------------------------------------------------
    it('enforces multi-tenant isolation and parameter checks on exports table & RPC', async () => {
      const periodFp = '112026';
      const dummyHash = '4444444444444444444444444444444444444444444444444444444444444444';

      const crossRpcClient = ctx.crossFirmAdmin.client as unknown as {
        rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
      };

      // 1. Cross-firm staff cannot generate export for Firm A's client
      const { error: crossExportErr } = await crossRpcClient.rpc('create_export', {
        p_client_id: ctx.clientId, // Firm A's client!
        p_period_fp: periodFp,
        p_kind: 'recon_summary',
        p_payload_hash: dummyHash,
      });

      expect(crossExportErr).not.toBeNull();
      expect(crossExportErr?.message).toContain('FORBIDDEN_NOT_FIRM_MEMBER');

      // 2. Cross-firm staff cannot view Firm A's exports
      const { data: crossViewData } = await ctx.crossFirmAdmin.client
        .from('exports')
        .select('*')
        .eq('client_id', ctx.clientId);

      expect(crossViewData).toHaveLength(0);

      // 3. Parameter validation checks in RPC:
      const adminRpcClient = ctx.admin.client as unknown as {
        rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
      };

      // Invalid period_fp length/format
      const { error: invalidFpErr } = await adminRpcClient.rpc('create_export', {
        p_client_id: ctx.clientId,
        p_period_fp: '202611', // Should be MMYYYY (112026)!
        p_kind: 'gstr1_json',
        p_payload_hash: dummyHash,
      });

      expect(invalidFpErr).not.toBeNull();
      expect(invalidFpErr?.message).toContain('INVALID_PERIOD_FP');

      // Invalid payload_hash (not 64 chars)
      const { error: invalidHashErr } = await adminRpcClient.rpc('create_export', {
        p_client_id: ctx.clientId,
        p_period_fp: periodFp,
        p_kind: 'gstr1_json',
        p_payload_hash: 'too-short-hash',
      });

      expect(invalidHashErr).not.toBeNull();
      expect(invalidHashErr?.message).toContain('INVALID_PAYLOAD_HASH');

      // 4. Client Owner cannot delete exports (accountant-only)
      const { error: ownerDeleteErr } = await ctx.owner.client
        .from('exports')
        .delete()
        .eq('client_id', ctx.clientId);

      expect(ownerDeleteErr).not.toBeNull();
    });
  }
);
