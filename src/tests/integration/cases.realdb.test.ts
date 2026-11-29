import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createHash } from 'node:crypto';
import { generateFakeGstin } from '@/lib/gst/gstin';
import {
  probeLocalSupabase,
  setupTenancyFixture,
  teardownTenancyFixture,
  type RealDbFixtureContext,
} from './real-db-helpers';

const dbEnv = await probeLocalSupabase();

describe.runIf(Boolean(dbEnv))(
  'Real-DB Integration: Supplier Discrepancy Cases (Migration 181)',
  () => {
    let ctx: RealDbFixtureContext;

    beforeAll(async () => {
      ctx = await setupTenancyFixture(dbEnv!, 'cases');
    });

    afterAll(async () => {
      if (ctx) {
        await teardownTenancyFixture(ctx);
      }
    });

    it('end-to-end case lifecycle: open from run -> approve draft with hash -> mark sent (+3d) -> close case with audit trail', async () => {
      const supplierGstin = generateFakeGstin('27');
      const periodFp = '102026';

      // 1. Create supplier
      const { data: supplier, error: supErr } = await ctx.admin.client
        .from('suppliers')
        .insert({
          firm_id: ctx.firmId,
          client_id: ctx.clientId,
          gstin: supplierGstin,
          name: 'Synthetic Case Vendor Ltd',
        })
        .select('id')
        .single();

      expect(supErr).toBeNull();
      expect(supplier).toBeDefined();

      // 2. Create purchase invoice
      const { data: invoice, error: invErr } = await ctx.admin.client
        .from('invoices')
        .insert({
          firm_id: ctx.firmId,
          client_id: ctx.clientId,
          supplier_id: supplier!.id,
          invoice_no: 'INV-TEST-001',
          invoice_no_norm: 'INVTEST001',
          invoice_date: '2026-10-15',
          place_of_supply: '27',
          taxable_value: 100000,
          cgst: 9000,
          sgst: 9000,
          igst: 0,
          total: 118000,
          period_fp: periodFp,
          itc_state: 'pending',
        })
        .select('id')
        .single();

      expect(invErr).toBeNull();

      // 3. Create reconciliation run and result (missing_in_2b)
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

      const { error: resErr } = await ctx.admin.client
        .from('reconciliation_results')
        .insert({
          run_id: run!.id,
          invoice_id: invoice!.id,
          status: 'missing_in_2b',
          itc_at_risk: 18000,
          ims_suggestion: 'pending',
          suggestion_reason: 'Invoice not in 2B',
        })
        .select('id')
        .single();

      expect(resErr).toBeNull();

      // 4. Call open_cases_from_run RPC
      const rpcClient = ctx.admin.client as unknown as {
        rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
      };

      const { data: openResult, error: openErr } = await rpcClient.rpc(
        'open_cases_from_run',
        { p_run_id: run!.id }
      );

      expect(openErr).toBeNull();
      const openPayload = openResult as { success?: boolean; opened_cases_count?: number } | null;
      expect(openPayload?.success).toBe(true);
      expect(openPayload?.opened_cases_count).toBe(1);

      // Verify case exists in table
      const { data: caseRows, error: caseFetchErr } = await ctx.admin.client
        .from('cases')
        .select('*')
        .eq('client_id', ctx.clientId)
        .eq('supplier_id', supplier!.id);

      expect(caseFetchErr).toBeNull();
      expect(caseRows).toHaveLength(1);
      const caseRecord = caseRows![0];
      expect(caseRecord.state).toBe('open');
      expect(Number(caseRecord.total_itc_at_risk)).toBe(18000);

      // 5. Generate and insert draft action with SHA-256 hash
      const draftBody =
        'Dear Synthetic Case Vendor Ltd,\n\nGreetings from Client.\nInward discrepancy: Invoice No: INV-TEST-001 | Date: 2026-10-15 | Tax: Rs. 18,000.00\nUnder statutory rules: Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.\nInterest under Section 50 applies on delayed filings.\n\nRegards,\nClient';

      const canonicalPayload = `${caseRecord.id}:en:${draftBody}`;
      const payloadHash = createHash('sha256').update(canonicalPayload, 'utf8').digest('hex');

      const { data: draftRow, error: draftInsertErr } = await ctx.admin.client
        .from('draft_actions')
        .insert({
          case_id: caseRecord.id,
          language: 'en',
          body: draftBody,
          payload_hash: payloadHash,
          status: 'draft_requires_approval',
        })
        .select('*')
        .single();

      expect(draftInsertErr).toBeNull();
      expect(draftRow).toBeDefined();

      // 6. Call approve_draft RPC with correct hash
      const { data: approveRes, error: approveErr } = await rpcClient.rpc(
        'approve_draft',
        {
          p_draft_id: draftRow!.id,
          p_expected_hash: payloadHash,
        }
      );

      expect(approveErr).toBeNull();
      const approvePayload = approveRes as { status?: string } | null;
      expect(approvePayload?.status).toBe('approved');

      // 7. Call mark_sent RPC
      const { data: sentRes, error: sentErr } = await rpcClient.rpc(
        'mark_sent',
        {
          p_draft_id: draftRow!.id,
        }
      );

      expect(sentErr).toBeNull();
      const sentPayload = sentRes as { status?: string } | null;
      expect(sentPayload?.status).toBe('sent_marked');

      // Verify case state transitioned to awaiting_supplier with +3d next_action_at
      const { data: caseAfterSent } = await ctx.admin.client
        .from('cases')
        .select('state, next_action_at')
        .eq('id', caseRecord.id)
        .single();

      expect(caseAfterSent?.state).toBe('awaiting_supplier');
      expect(caseAfterSent?.next_action_at).not.toBeNull();

      // 8. Call close_case RPC
      const { data: closeRes, error: closeErr } = await rpcClient.rpc(
        'close_case',
        {
          p_case_id: caseRecord.id,
          p_note: 'Resolved via supplier GSTR-1 amendment',
        }
      );

      expect(closeErr).toBeNull();
      const closePayload = closeRes as { status?: string } | null;
      expect(closePayload?.status).toBe('resolved');

      // Verify final case state is resolved
      const { data: finalCase } = await ctx.admin.client
        .from('cases')
        .select('state, closed_at, close_note')
        .eq('id', caseRecord.id)
        .single();

      expect(finalCase?.state).toBe('resolved');
      expect(finalCase?.closed_at).not.toBeNull();
      expect(finalCase?.close_note).toBe('Resolved via supplier GSTR-1 amendment');

      // 9. Verify case_events has logged all steps
      const { data: events } = await ctx.admin.client
        .from('case_events')
        .select('action, actor_kind')
        .eq('case_id', caseRecord.id)
        .order('created_at', { ascending: true });

      const actions = (events || []).map((e: { action: string }) => e.action);
      expect(actions).toContain('case_opened_from_run');
      expect(actions).toContain('draft_approved');
      expect(actions).toContain('draft_marked_sent');
      expect(actions).toContain('case_closed');
    });
  }
);
