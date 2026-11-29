import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  probeLocalSupabase,
  setupTenancyFixture,
  teardownTenancyFixture,
  type RealDbFixtureContext,
} from './real-db-helpers';

const dbEnv = await probeLocalSupabase();

describe.runIf(Boolean(dbEnv))(
  'Real-DB Integration: Document Source & Voice Notes Intake (Migration 210)',
  () => {
    let ctx: RealDbFixtureContext;

    beforeAll(async () => {
      ctx = await setupTenancyFixture(dbEnv!, 'intake');
    });

    afterAll(async () => {
      if (ctx) {
        await teardownTenancyFixture(ctx);
      }
    });

    it('end-to-end intake workflow: upload with cafe source -> record voice note -> triage queue verification', async () => {
      // 1. Insert document with cafe source
      const { data: doc, error: docErr } = await ctx.admin.client
        .from('documents')
        .insert({
          firm_id: ctx.firmId,
          client_id: ctx.clientId,
          kind: 'purchase_bill',
          original_name: 'cyber_cafe_receipt_001.pdf',
          storage_path: `firms/${ctx.firmId}/bills/cyber_cafe_receipt_001.pdf`,
          mime_type: 'application/pdf',
          size_bytes: 204800,
          sha256: 'a'.repeat(64),
          source: 'cafe',
          status: 'uploaded',
        })
        .select('id, source, status')
        .single();

      expect(docErr).toBeNull();
      expect(doc).toBeDefined();
      expect(doc?.source).toBe('cafe');
      expect(doc?.status).toBe('uploaded');

      // 2. Insert voice note linked to document
      const { data: voiceNote, error: voiceErr } = await ctx.admin.client
        .from('voice_notes')
        .insert({
          document_id: doc!.id,
          client_id: ctx.clientId,
          firm_id: ctx.firmId,
          language: 'hi',
          storage_path: `firms/${ctx.firmId}/voice/audio_001.webm`,
          duration_seconds: 15.5,
          transcript: 'Cash payment 4500 rupees to Sharmaji',
          transcript_status: 'completed',
        })
        .select('id, document_id, language, transcript, transcript_status')
        .single();

      expect(voiceErr).toBeNull();
      expect(voiceNote).toBeDefined();
      expect(voiceNote?.transcript_status).toBe('completed');
      expect(voiceNote?.language).toBe('hi');
      expect(voiceNote?.transcript).toBe('Cash payment 4500 rupees to Sharmaji');

      // 3. Triage update: mark looks complete
      const { data: updatedDoc, error: updateErr } = await ctx.admin.client
        .from('documents')
        .update({
          status: 'queued',
        })
        .eq('id', doc!.id)
        .select('id, status')
        .single();

      expect(updateErr).toBeNull();
      expect(updatedDoc?.status).toBe('queued');
    });
  }
);
