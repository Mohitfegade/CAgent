import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createHash } from 'node:crypto';
import type { Json } from '@/lib/database.types';
import { generateFakeGstin } from '@/lib/gst/gstin';
import {
  probeLocalSupabase,
  createAnonDbClient,
  setupTenancyFixture,
  teardownTenancyFixture,
  type RealDbFixtureContext,
} from './real-db-helpers';

const dbEnv = await probeLocalSupabase();

describe.runIf(Boolean(dbEnv))(
  'Real-DB Integration: Extraction RPCs & Cache Privileges (Migrations 130 + 176)',
  () => {
    let ctx: RealDbFixtureContext;

    beforeAll(async () => {
      ctx = await setupTenancyFixture(dbEnv!, 'extract');
    });

    afterAll(async () => {
      if (ctx) {
        await teardownTenancyFixture(ctx);
      }
    });

    it('restricts extraction_cache and extraction RPCs to service_role, leaves final_value NULL, and sets uppercase invoice_no_norm', async () => {
      const sha = createHash('sha256').update(`extract-realdb-${Date.now()}`).digest('hex');

      const { data: doc, error: docErr } = await ctx.service
        .from('documents')
        .insert({
          firm_id: ctx.firmId,
          client_id: ctx.clientId,
          kind: 'purchase_bill',
          storage_path: `${ctx.firmId}/${ctx.clientId}/realdb-bill.pdf`,
          original_name: 'realdb-bill.pdf',
          mime_type: 'application/pdf',
          size_bytes: 512,
          sha256: sha,
          status: 'queued',
        })
        .select('id')
        .single();
      expect(docErr).toBeNull();

      // 1. Anon and authenticated users MUST NOT read extraction_cache or call worker RPCs
      const anon = createAnonDbClient(ctx.env);
      const { error: anonCacheErr } = await anon.from('extraction_cache').select('sha256').limit(1);
      expect(anonCacheErr).not.toBeNull();

      const { error: authCacheErr } = await ctx.admin.client
        .from('extraction_cache')
        .select('sha256')
        .limit(1);
      expect(authCacheErr).not.toBeNull();

      const { error: authClaimErr } = await ctx.admin.client.rpc('claim_next_document');
      expect(authClaimErr).not.toBeNull();

      const { error: authCompleteErr } = await ctx.admin.client.rpc('complete_extraction', {
        p_document_id: doc!.id,
        p_payload: {} as Json,
      });
      expect(authCompleteErr).not.toBeNull();

      // 2. Service role claims queued document
      const { data: claimed, error: claimErr } = await ctx.service.rpc('claim_next_document');
      expect(claimErr).toBeNull();
      const claimedRow = Array.isArray(claimed)
        ? claimed.find((d) => d.id === doc!.id)
        : undefined;
      expect(claimedRow).toBeDefined();
      expect(claimedRow?.extract_attempts).toBe(1);

      // 3. Service role calls complete_extraction without pre-normalized invoice_no_norm to test uppercase fallback
      const supplierGstin = generateFakeGstin('27');
      const { data: invoiceId, error: compErr } = await ctx.service.rpc(
        'complete_extraction',
        {
          p_document_id: doc!.id,
          p_payload: {
            supplier: { gstin: supplierGstin, name: 'RealDB Supplier' },
            invoice: {
              status: 'draft',
              invoice_no: 'inv-abc-009',
              invoice_date: '2026-04-12',
              place_of_supply: '27',
              taxable_value: 1000,
              cgst: 90,
              sgst: 90,
              igst: 0,
              cess: 0,
              round_off: 0,
              total: 1180,
              flags: [],
            },
            lines: [
              {
                line_no: 1,
                description: 'Item One',
                hsn: '8482',
                qty: 1,
                unit: 'PCS',
                unit_price: 1000,
                taxable_value: 1000,
                tax_rate: 18,
                cgst: 90,
                sgst: 90,
                igst: 0,
                cess: 0,
              },
            ],
            fields: [
              {
                field_path: 'invoice_no',
                ai_initial_value: 'inv-abc-009',
                confidence: 0.96,
                model_version: 'realdb-test',
              },
            ],
            run: {
              provider: 'mock',
              model: 'mock-v1',
              tokens: 100,
              latency_ms: 10,
              cost_estimate_inr: 0,
              outcome: 'success',
            },
          } as unknown as Json,
        }
      );
      expect(compErr).toBeNull();
      expect(invoiceId).toBeTruthy();

      const { data: createdInv } = await ctx.service
        .from('invoices')
        .select('invoice_no_norm, status')
        .eq('id', invoiceId!)
        .single();
      expect(createdInv?.invoice_no_norm).toBe('INVABC009');

      const { data: fields } = await ctx.service
        .from('extraction_fields')
        .select('ai_initial_value, final_value')
        .eq('document_id', doc!.id);
      expect(fields?.length).toBe(1);
      expect(fields?.[0]?.ai_initial_value).toBe('inv-abc-009');
      expect(fields?.[0]?.final_value).toBeNull();

      // 4. Test fail_extraction retryable vs non-retryable
      const sha2 = createHash('sha256').update(`extract-fail-${Date.now()}`).digest('hex');
      const { data: docFail } = await ctx.service
        .from('documents')
        .insert({
          firm_id: ctx.firmId,
          client_id: ctx.clientId,
          kind: 'purchase_bill',
          storage_path: `${ctx.firmId}/${ctx.clientId}/fail.pdf`,
          original_name: 'fail.pdf',
          mime_type: 'application/pdf',
          size_bytes: 256,
          sha256: sha2,
          status: 'processing',
          extract_attempts: 1,
        })
        .select('id')
        .single();

      await ctx.service.rpc('fail_extraction', {
        p_document_id: docFail!.id,
        p_reason: 'Temporary upstream 503',
        p_retryable: true,
      });

      const { data: requeuedDoc } = await ctx.service
        .from('documents')
        .select('status')
        .eq('id', docFail!.id)
        .single();
      expect(requeuedDoc?.status).toBe('queued');
    });
  }
);
