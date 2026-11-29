import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Json } from '@/lib/database.types';
import { generateFakeGstin } from '@/lib/gst/gstin';
import { normalizeInvoiceNo } from '@/lib/gstr2b/normalize';
import { matchInvoices } from '@/lib/recon/matcher';
import { classifyReconciliationResults } from '@/lib/recon/classifier';
import { calculateItcAtRiskReport, calculateItemItcAtRisk, toRupees } from '@/lib/recon/itc-risk';
import { getRule } from '@/lib/rules/engine';
import type { RuleSupabaseClient } from '@/lib/rules/types';
import {
  probeLocalSupabase,
  createAnonDbClient,
  setupTenancyFixture,
  teardownTenancyFixture,
  type RealDbFixtureContext,
} from './real-db-helpers';

const dbEnv = await probeLocalSupabase();

describe.runIf(Boolean(dbEnv))(
  'Real-DB Integration: Reconciliation Full Path (Migrations 170 + 175)',
  () => {
    let ctx: RealDbFixtureContext;

    beforeAll(async () => {
      ctx = await setupTenancyFixture(dbEnv!, 'recon');
    });

    afterAll(async () => {
      if (ctx) {
        await teardownTenancyFixture(ctx);
      }
    });

    it('runs end-to-end GSTR-2B import, matching, real rules classification, 6-arg run_reconciliation, and set_user_decision with audit_events', async () => {
      const supMatchedGstin = generateFakeGstin('27');
      const supMissingGstin = generateFakeGstin('27');
      const periodFp = '042026';

      const { data: supplierMatched, error: supErr } = await ctx.admin.client
        .from('suppliers')
        .insert({
          firm_id: ctx.firmId,
          client_id: ctx.clientId,
          gstin: supMatchedGstin,
          name: 'Synthetic Matched Supplier',
        })
        .select('id')
        .single();
      expect(supErr).toBeNull();

      const { data: supplierMissing, error: sup2Err } = await ctx.admin.client
        .from('suppliers')
        .insert({
          firm_id: ctx.firmId,
          client_id: ctx.clientId,
          gstin: supMissingGstin,
          name: 'Synthetic Missing Supplier',
        })
        .select('id')
        .single();
      expect(sup2Err).toBeNull();

      const { data: invMatched, error: inv1Err } = await ctx.admin.client
        .from('invoices')
        .insert({
          firm_id: ctx.firmId,
          client_id: ctx.clientId,
          supplier_id: supplierMatched!.id,
          invoice_no: 'INV-REAL-001',
          invoice_no_norm: normalizeInvoiceNo('INV-REAL-001'),
          invoice_date: '2026-04-10',
          place_of_supply: '27',
          taxable_value: 10000,
          cgst: 900,
          sgst: 900,
          igst: 0,
          cess: 0,
          total: 11800,
          status: 'approved',
          itc_state: 'pending',
          period_fp: periodFp,
          is_credit_note: false,
        })
        .select('id')
        .single();
      expect(inv1Err).toBeNull();

      const { data: invMissing, error: inv2Err } = await ctx.admin.client
        .from('invoices')
        .insert({
          firm_id: ctx.firmId,
          client_id: ctx.clientId,
          supplier_id: supplierMissing!.id,
          invoice_no: 'INV-MISS-002',
          invoice_no_norm: normalizeInvoiceNo('INV-MISS-002'),
          invoice_date: '2026-04-12',
          place_of_supply: '27',
          taxable_value: 5000,
          cgst: 450,
          sgst: 450,
          igst: 0,
          cess: 0,
          total: 5900,
          status: 'approved',
          itc_state: 'pending',
          period_fp: periodFp,
          is_credit_note: false,
        })
        .select('id')
        .single();
      expect(inv2Err).toBeNull();

      const sup2bOnlyGstin = generateFakeGstin('27');
      const importRecords = [
        {
          section: 'b2b',
          supplier_gstin: supMatchedGstin,
          supplier_name: 'Synthetic Matched Supplier',
          doc_no: 'INV-REAL-1',
          doc_no_norm: normalizeInvoiceNo('INV-REAL-1'),
          doc_date: '2026-04-10',
          doc_type: 'R',
          taxable_value: 10000,
          cgst: 900,
          sgst: 900,
          igst: 0,
          cess: 0,
          itc_available: true,
          ims_action: 'none',
          recipient_gstin: ctx.clientGstin,
          is_credit_note: false,
          source_format: 'json',
        },
        {
          section: 'cdnr',
          supplier_gstin: sup2bOnlyGstin,
          supplier_name: 'Synthetic Credit Note Supplier',
          doc_no: 'CN-2026-77',
          doc_no_norm: normalizeInvoiceNo('CN-2026-77'),
          doc_date: '2026-04-15',
          doc_type: 'C',
          taxable_value: 2000,
          cgst: 180,
          sgst: 180,
          igst: 0,
          cess: 0,
          itc_available: true,
          ims_action: 'none',
          recipient_gstin: ctx.clientGstin,
          is_credit_note: true,
          source_format: 'json',
        },
      ];

      const { data: importRes, error: importErr } = await ctx.admin.client.rpc(
        'import_gstr2b_batch',
        {
          p_client_id: ctx.clientId,
          p_return_period_fp: periodFp,
          p_file_hash: `realdb-recon-hash-${Date.now()}`,
          p_generated_on: '2026-04-14T00:00:00Z',
          p_records: importRecords as unknown as Json,
        }
      );
      expect(importErr).toBeNull();
      const importId = (importRes as { import_id: string }).import_id;

      const { data: db2bRows } = await ctx.admin.client
        .from('gstr2b_records')
        .select('*')
        .eq('import_id', importId);
      expect(db2bRows?.length).toBe(2);

      const ruleClient = ctx.admin.client as unknown as RuleSupabaseClient;
      const tolRule = await getRule<number>('amount_tolerance', new Date(), {
        supabase: ruleClient,
      });
      const tol = Number(tolRule.value);

      const matched = matchInvoices(
        [
          {
            id: invMatched!.id,
            invoice_no: 'INV-REAL-001',
            invoice_no_norm: normalizeInvoiceNo('INV-REAL-001'),
            supplier_id: supplierMatched!.id,
            supplier_gstin: supMatchedGstin,
            supplier_name: 'Synthetic Matched Supplier',
            invoice_date: '2026-04-10',
            taxable_value: 10000,
            cgst: 900,
            sgst: 900,
            igst: 0,
            cess: 0,
            total: 11800,
            is_credit_note: false,
          },
          {
            id: invMissing!.id,
            invoice_no: 'INV-MISS-002',
            invoice_no_norm: normalizeInvoiceNo('INV-MISS-002'),
            supplier_id: supplierMissing!.id,
            supplier_gstin: supMissingGstin,
            supplier_name: 'Synthetic Missing Supplier',
            invoice_date: '2026-04-12',
            taxable_value: 5000,
            cgst: 450,
            sgst: 450,
            igst: 0,
            cess: 0,
            total: 5900,
            is_credit_note: false,
          },
        ],
        (db2bRows || []).map((r) => ({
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
          is_credit_note: r.is_credit_note,
          section: r.section,
          return_period_fp: periodFp,
        })),
        { taxableTolerance: tol, taxTolerance: tol }
      );

      const classified = await classifyReconciliationResults(matched, {
        isQrmp: false,
        supabase: ruleClient,
      });
      const riskReport = calculateItcAtRiskReport(classified);

      const resultsPayload = classified.map((item) => ({
        invoice_id: item.invoice_id,
        gstr2b_record_id: item.gstr2b_record_id,
        status: item.status,
        match_pass: item.match_pass,
        diff_taxable: item.diff_taxable,
        diff_tax: item.diff_tax,
        itc_at_risk: toRupees(calculateItemItcAtRisk(item).riskPaise),
        ims_suggestion: item.suggestion,
        suggestion_reason: item.reason,
        rule_id: item.rule_id,
        pending_deadline: item.deadline,
        diffs: item.diffs,
        user_decision: 'none',
      }));

      const { data: runOut, error: runErr } = await ctx.admin.client.rpc('run_reconciliation', {
        p_client_id: ctx.clientId,
        p_period_fp: periodFp,
        p_import_id: importId,
        p_results: resultsPayload as unknown as Json,
        p_counts: { total: resultsPayload.length } as Json,
        p_total_itc_at_risk: riskReport.total_itc_at_risk,
      });

      expect(runErr).toBeNull();
      const runId = (runOut as { run_id: string }).run_id;
      expect(runId).toBeTruthy();

      const { data: storedResults, error: resErr } = await ctx.service
        .from('reconciliation_results')
        .select('*')
        .eq('run_id', runId);
      expect(resErr).toBeNull();
      expect(storedResults?.length).toBe(3);

      const unmatchedMissing2b = storedResults?.find((r) => r.status === 'missing_in_2b');
      expect(unmatchedMissing2b?.match_pass).toBeNull();
      expect(unmatchedMissing2b?.itc_at_risk).toBe(900);

      const cnMissingBooks = storedResults?.find((r) => r.status === 'missing_in_books');
      expect(cnMissingBooks?.match_pass).toBeNull();
      expect(cnMissingBooks?.ims_suggestion).toBe('pending');
      expect(cnMissingBooks?.pending_deadline).not.toBeNull();

      // Test set_user_decision and immutable audit event
      const { error: decErr } = await ctx.admin.client.rpc('set_user_decision', {
        p_result_id: unmatchedMissing2b!.id,
        p_decision: 'disputed',
        p_notes: 'Called supplier to upload B2B',
      });
      expect(decErr).toBeNull();

      const { data: audits } = await ctx.service
        .from('audit_events')
        .select('*')
        .eq('client_id', ctx.clientId)
        .in('action', ['reconciliation_run_executed', 'recon_decision_set']);
      expect(audits?.length).toBe(2);
      for (const a of audits || []) {
        expect(a.payload_hash).toMatch(/^[0-9a-f]{64}$/);
      }

      // Security checks: anon, owner, and cross-firm denied
      const anon = createAnonDbClient(ctx.env);
      const { error: anonRunErr } = await anon.rpc('run_reconciliation', {
        p_client_id: ctx.clientId,
        p_period_fp: periodFp,
      });
      expect(anonRunErr).not.toBeNull();

      const { error: ownerRunErr } = await ctx.owner.client.rpc('run_reconciliation', {
        p_client_id: ctx.clientId,
        p_period_fp: periodFp,
      });
      expect(ownerRunErr).not.toBeNull();

      const { error: crossDecisionErr } = await ctx.crossFirmAdmin.client.rpc(
        'set_user_decision',
        {
          p_result_id: unmatchedMissing2b!.id,
          p_decision: 'ignored',
        }
      );
      expect(crossDecisionErr).not.toBeNull();
    });
  }
);
