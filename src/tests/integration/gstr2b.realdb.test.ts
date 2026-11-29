import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createHash } from 'node:crypto';
import type { Json } from '@/lib/database.types';
import { generateFakeGstin } from '@/lib/gst/gstin';
import { parseGstr2bJson } from '@/lib/gstr2b/parse-json';
import {
  probeLocalSupabase,
  createAnonDbClient,
  setupTenancyFixture,
  teardownTenancyFixture,
  type RealDbFixtureContext,
} from './real-db-helpers';

const dbEnv = await probeLocalSupabase();

describe.runIf(Boolean(dbEnv))(
  'Real-DB Integration: GSTR-2B Import & Private Imports Bucket (Migrations 160 + 179)',
  () => {
    let ctx: RealDbFixtureContext;
    const uploadedPaths: string[] = [];

    beforeAll(async () => {
      ctx = await setupTenancyFixture(dbEnv!, 'gstr2b');
    });

    afterAll(async () => {
      if (ctx) {
        if (uploadedPaths.length > 0) {
          await ctx.service.storage.from('imports').remove(uploadedPaths);
        }
        await teardownTenancyFixture(ctx);
      }
    });

    it('enforces private imports bucket RLS, parses GSTR-2B JSON, deduplicates hashes, and detects recomputes', async () => {
      const supGstin = generateFakeGstin('27');
      const rawJson = JSON.stringify({
        data: {
          gstin: ctx.clientGstin,
          fp: '042026',
          gen_dt: '14-05-2026',
          docdata: {
            b2b: [
              {
                ctin: supGstin,
                trdnm: 'RealDB 2B Supplier',
                supfildt: '11-05-2026',
                inv: [
                  {
                    inum: '2B-INV-009',
                    dt: '10-04-2026',
                    typ: 'R',
                    txval: 5000,
                    camt: 450,
                    samt: 450,
                    iamt: 0,
                    csamt: 0,
                    itcavl: 'Y',
                  },
                ],
              },
            ],
            cdnr: [
              {
                ctin: supGstin,
                trdnm: 'RealDB 2B Supplier',
                nt: [
                  {
                    nt_num: '2B-CN-001',
                    nt_dt: '18-04-2026',
                    typ: 'C',
                    txval: 500,
                    camt: 45,
                    samt: 45,
                    iamt: 0,
                    csamt: 0,
                    itcavl: 'Y',
                  },
                ],
              },
            ],
          },
        },
      });

      const objectPath = `${ctx.firmId}/${ctx.clientId}/042026-test.json`;
      uploadedPaths.push(objectPath);

      // 1. Staff uploads raw JSON to private 'imports' bucket
      const { error: uploadErr } = await ctx.admin.client.storage
        .from('imports')
        .upload(objectPath, new Blob([rawJson], { type: 'application/json' }), {
          contentType: 'application/json',
          upsert: true,
        });
      expect(uploadErr).toBeNull();

      // 2. Cross-firm admin and anon cannot download from 'imports' bucket
      const { error: crossDownloadErr } = await ctx.crossFirmAdmin.client.storage
        .from('imports')
        .download(objectPath);
      expect(crossDownloadErr).not.toBeNull();

      const anon = createAnonDbClient(ctx.env);
      const { error: anonDownloadErr } = await anon.storage
        .from('imports')
        .download(objectPath);
      expect(anonDownloadErr).not.toBeNull();

      // 3. Parse JSON and import atomically via import_gstr2b_batch
      const parsed = parseGstr2bJson(rawJson);
      expect(parsed.records.length).toBe(2);

      const hash1 = createHash('sha256').update(rawJson).digest('hex');

      // Owner is denied import_gstr2b_batch
      const { error: ownerImportErr } = await ctx.owner.client.rpc('import_gstr2b_batch', {
        p_client_id: ctx.clientId,
        p_return_period_fp: '042026',
        p_file_hash: hash1,
        p_generated_on: '2026-05-14T00:00:00Z',
        p_records: parsed.records as unknown as Json,
      });
      expect(ownerImportErr).not.toBeNull();

      // Firm staff imports cleanly
      const { data: imp1, error: imp1Err } = await ctx.admin.client.rpc('import_gstr2b_batch', {
        p_client_id: ctx.clientId,
        p_return_period_fp: '042026',
        p_file_hash: hash1,
        p_generated_on: '2026-05-14T00:00:00Z',
        p_records: parsed.records as unknown as Json,
      });
      expect(imp1Err).toBeNull();
      expect((imp1 as { record_count: number; is_recompute: boolean }).record_count).toBe(2);
      expect((imp1 as { is_recompute: boolean }).is_recompute).toBe(false);

      // 4. Duplicate file hash blocked
      const { error: dupHashErr } = await ctx.admin.client.rpc('import_gstr2b_batch', {
        p_client_id: ctx.clientId,
        p_return_period_fp: '042026',
        p_file_hash: hash1,
        p_generated_on: '2026-05-14T00:00:00Z',
        p_records: parsed.records as unknown as Json,
      });
      expect(dupHashErr?.message).toContain('DUPLICATE_FILE_HASH');

      // 5. Different file hash for same period sets is_recompute = true
      const hash2 = createHash('sha256').update(`${rawJson}-recompute`).digest('hex');
      const { data: imp2, error: imp2Err } = await ctx.admin.client.rpc('import_gstr2b_batch', {
        p_client_id: ctx.clientId,
        p_return_period_fp: '042026',
        p_file_hash: hash2,
        p_generated_on: '2026-05-15T00:00:00Z',
        p_records: parsed.records as unknown as Json,
      });
      expect(imp2Err).toBeNull();
      expect((imp2 as { is_recompute: boolean }).is_recompute).toBe(true);
    });
  }
);
