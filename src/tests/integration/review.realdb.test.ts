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
  'Real-DB Integration: Review Edits, Approve, Reject & Owner Resend (Migrations 150 + 177)',
  () => {
    let ctx: RealDbFixtureContext;

    beforeAll(async () => {
      ctx = await setupTenancyFixture(dbEnv!, 'review');
    });

    afterAll(async () => {
      if (ctx) {
        await teardownTenancyFixture(ctx);
      }
    });

    it('enforces optimistic locking, supplier upsert, extraction_fields attribution, audit hashes, and role boundaries', async () => {
      const shaA = createHash('sha256').update(`review-doc-a-${Date.now()}`).digest('hex');
      const { data: docA, error: docErr } = await ctx.service
        .from('documents')
        .insert({
          firm_id: ctx.firmId,
          client_id: ctx.clientId,
          kind: 'purchase_bill',
          storage_path: `${ctx.firmId}/${ctx.clientId}/doc-a.pdf`,
          original_name: 'doc-a.pdf',
          mime_type: 'application/pdf',
          size_bytes: 1024,
          sha256: shaA,
          status: 'needs_review',
        })
        .select('id')
        .single();
      expect(docErr).toBeNull();

      const { data: inv, error: invErr } = await ctx.service
        .from('invoices')
        .insert({
          firm_id: ctx.firmId,
          client_id: ctx.clientId,
          document_id: docA!.id,
          invoice_no: 'INV-REV-001',
          invoice_no_norm: 'INVREV1',
          invoice_date: '2026-04-05',
          place_of_supply: '27',
          taxable_value: 2000,
          cgst: 180,
          sgst: 180,
          igst: 0,
          cess: 0,
          total: 2360,
          status: 'needs_review',
          period_fp: '042026',
          version: 1,
        })
        .select('id, version')
        .single();
      expect(invErr).toBeNull();

      await ctx.service.from('extraction_fields').insert([
        {
          document_id: docA!.id,
          invoice_id: inv!.id,
          field_path: 'invoice_no',
          ai_initial_value: 'INV-REV-001',
          confidence: 0.91,
          final_value: null,
        },
        {
          document_id: docA!.id,
          invoice_id: inv!.id,
          field_path: 'supplier_gstin',
          ai_initial_value: '27AAACH7409R1ZZ',
          confidence: 0.72,
          final_value: null,
        },
      ]);

      // 1. Owner and cross-firm staff are denied edit/approve/reject
      const { error: ownerEditErr } = await ctx.owner.client.rpc('save_invoice_edits', {
        p_invoice_id: inv!.id,
        p_patch: { invoice_no: 'INV-HACK' } as Json,
        p_expected_version: 1,
      });
      expect(ownerEditErr).not.toBeNull();

      const { error: crossApproveErr } = await ctx.crossFirmAdmin.client.rpc(
        'approve_invoice',
        {
          p_invoice_id: inv!.id,
          p_expected_version: 1,
        }
      );
      expect(crossApproveErr).not.toBeNull();

      const anon = createAnonDbClient(ctx.env);
      const { error: anonRejectErr } = await anon.rpc('reject_invoice', {
        p_invoice_id: inv!.id,
        p_reason: 'Unauth',
        p_expected_version: 1,
      });
      expect(anonRejectErr).not.toBeNull();

      // 2. Staff saves edits (including status + supplier upsert + line unit)
      const repairedGstin = generateFakeGstin('27');
      const { data: editOut, error: editErr } = await ctx.admin.client.rpc(
        'save_invoice_edits',
        {
          p_invoice_id: inv!.id,
          p_patch: {
            invoice_no: 'INV/0042/26',
            status: 'draft',
            supplier_gstin: repairedGstin,
            supplier_name: 'Repaired Synthetic Vendor',
            lines: [
              {
                description: 'Synthetic Item',
                hsn: '8482',
                qty: 2,
                unit: 'BOX',
                unit_price: 1000,
                taxable_value: 2000,
                tax_rate: 18,
                cgst: 180,
                sgst: 180,
              },
            ],
          } as unknown as Json,
          p_expected_version: 1,
        }
      );
      expect(editErr).toBeNull();
      expect((editOut as { version: number; status: string }).version).toBe(2);
      expect((editOut as { status: string }).status).toBe('draft');

      // Stale version conflict rejected
      const { error: staleErr } = await ctx.admin.client.rpc('save_invoice_edits', {
        p_invoice_id: inv!.id,
        p_patch: { taxable_value: 2500 } as Json,
        p_expected_version: 1,
      });
      expect(staleErr?.message).toContain('OPTIMISTIC_LOCK_CONFLICT');

      // Verify supplier upsert, canonical invoice_no_norm, line unit, and extraction_fields attribution
      const { data: updatedInv } = await ctx.service
        .from('invoices')
        .select('invoice_no_norm, supplier_id, status, version')
        .eq('id', inv!.id)
        .single();
      expect(updatedInv?.invoice_no_norm).toBe('INV4226');
      expect(updatedInv?.supplier_id).not.toBeNull();
      expect(updatedInv?.version).toBe(2);

      const { data: lines } = await ctx.service
        .from('invoice_lines')
        .select('unit')
        .eq('invoice_id', inv!.id);
      expect(lines?.[0]?.unit).toBe('BOX');

      const { data: extFields } = await ctx.service
        .from('extraction_fields')
        .select('field_path, final_value, modified_by')
        .eq('invoice_id', inv!.id);
      const supField = extFields?.find((f) => f.field_path === 'supplier_gstin');
      expect(supField?.final_value).toBe(repairedGstin);
      expect(supField?.modified_by).toBe(ctx.admin.userId);

      // 3. Approve invoice at version 2
      const { data: appOut, error: appErr } = await ctx.admin.client.rpc('approve_invoice', {
        p_invoice_id: inv!.id,
        p_expected_version: 2,
      });
      expect(appErr).toBeNull();
      expect((appOut as { version: number; status: string }).version).toBe(3);
      expect((appOut as { status: string }).status).toBe('approved');

      const { data: docAfterApprove } = await ctx.service
        .from('documents')
        .select('status')
        .eq('id', docA!.id)
        .single();
      expect(docAfterApprove?.status).toBe('done');

      // 4. Reject invoice with stale version check & success at version 3
      const { error: staleRejErr } = await ctx.admin.client.rpc('reject_invoice', {
        p_invoice_id: inv!.id,
        p_reason: 'Stale test',
        p_expected_version: 2,
      });
      expect(staleRejErr?.message).toContain('OPTIMISTIC_LOCK_CONFLICT');

      const { data: rejOut, error: rejErr } = await ctx.admin.client.rpc('reject_invoice', {
        p_invoice_id: inv!.id,
        p_reason: 'Corner blurry',
        p_expected_version: 3,
      });
      expect(rejErr).toBeNull();
      expect((rejOut as { status: string; version: number }).status).toBe('rejected');
      expect((rejOut as { version: number }).version).toBe(4);

      // 5. Owner completes photo resend
      const shaB = createHash('sha256').update(`review-doc-b-${Date.now()}`).digest('hex');
      const { data: docRepl, error: replErr } = await ctx.service
        .from('documents')
        .insert({
          firm_id: ctx.firmId,
          client_id: ctx.clientId,
          kind: 'purchase_bill',
          storage_path: `${ctx.firmId}/${ctx.clientId}/doc-b.pdf`,
          original_name: 'doc-b.pdf',
          mime_type: 'application/pdf',
          size_bytes: 2048,
          sha256: shaB,
          status: 'queued',
        })
        .select('id')
        .single();
      expect(replErr).toBeNull();

      const { error: resendErr } = await ctx.owner.client.rpc(
        'complete_owner_photo_resend',
        {
          p_client_id: ctx.clientId,
          p_original_document_id: docA!.id,
          p_replacement_document_id: docRepl!.id,
          p_owner_note: 'Resent sharper photo',
        }
      );
      expect(resendErr).toBeNull();

      const { data: oldDoc } = await ctx.service
        .from('documents')
        .select('deleted_at')
        .eq('id', docA!.id)
        .single();
      expect(oldDoc?.deleted_at).not.toBeNull();

      const { data: audits } = await ctx.service
        .from('audit_events')
        .select('action, payload_hash')
        .eq('client_id', ctx.clientId);
      expect(audits?.length).toBeGreaterThanOrEqual(4);
      for (const a of audits || []) {
        expect(a.payload_hash).toMatch(/^[0-9a-f]{64}$/);
      }
    });
  }
);
