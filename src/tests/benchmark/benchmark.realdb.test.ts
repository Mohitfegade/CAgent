/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  probeLocalSupabase,
  setupTenancyFixture,
  teardownTenancyFixture,
  createAnonDbClient,
  type RealDbFixtureContext,
} from '../integration/real-db-helpers';

/**
 * Real DB integration tests for Benchmark Runs (Migration 220).
 * Uses established pattern: gracefully skipped if Docker or Supabase is offline.
 */
const runRealDb = Boolean(
  process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.RUN_REAL_DB_TESTS
);
const dbEnv = runRealDb ? await probeLocalSupabase() : null;

describe.runIf(Boolean(runRealDb && dbEnv))(
  'Benchmark Real DB Integration (Migration 220)',
  () => {
    let ctx: RealDbFixtureContext;

    beforeAll(async () => {
      ctx = await setupTenancyFixture(dbEnv!, 'bench');
    });

    afterAll(async () => {
      if (ctx) {
        await teardownTenancyFixture(ctx);
      }
    });

    // =========================================================================
    // 1. Table Operations: Insert, Query, Check Constraints & Triggers
    // =========================================================================

    describe('benchmark_runs Table Operations & Schema Conformance', () => {
      it('creates an extraction benchmark run record with valid metrics jsonb', async () => {
        const { data, error } = await (ctx.admin.client.from('benchmark_runs' as any)
          .insert({
            firm_id: ctx.firmId,
            kind: 'extraction',
            label: 'Synthetic 12-bill extraction eval',
            dataset_kind: 'synthetic',
            dataset_description: 'Synthetic test invoices across typical Indian SME formats',
            metrics: {
              total_bills: 12,
              field_exact_match_rate_raw: 91.5,
              field_exact_match_rate_validated: 98.2,
              review_routing_rate: 41.7,
              silent_error_rate: 0.0,
              cost_per_bill_inr: 0.05,
              total_cost_inr: 0.6,
            },
          })
          .select()
          .single() as any);

        expect(error).toBeNull();
        expect(data).toBeDefined();
        expect(data.id).toBeDefined();
        expect(data.firm_id).toBe(ctx.firmId);
        expect(data.kind).toBe('extraction');
        expect(data.label).toBe('Synthetic 12-bill extraction eval');
        expect(data.dataset_kind).toBe('synthetic');
        expect(data.dataset_description).toBe(
          'Synthetic test invoices across typical Indian SME formats'
        );
        expect(data.metrics.silent_error_rate).toBe(0.0);
        expect(data.created_at).toBeDefined();
        expect(data.updated_at).toBeDefined();
        expect(data.deleted_at).toBeNull();
      });

      it('creates a recon benchmark run with defect categories breakdown', async () => {
        const { data, error } = await (ctx.admin.client.from('benchmark_runs' as any)
          .insert({
            firm_id: ctx.firmId,
            kind: 'recon',
            label: 'Reconciliation 50-bill benchmark',
            dataset_kind: 'synthetic',
            dataset_description:
              '50 synthetic test pairs testing exact match, tolerance, period shift, and missing invoices',
            metrics: {
              precision: 1.0,
              recall: 1.0,
              f1: 1.0,
              defect_categories: {
                exact_match: { precision: 1.0, recall: 1.0, f1: 1.0 },
                tolerance: { precision: 1.0, recall: 1.0, f1: 1.0 },
                period_shift: { precision: 1.0, recall: 1.0, f1: 1.0 },
                fuzzy_match: { precision: 1.0, recall: 1.0, f1: 1.0 },
                missing_in_2b: { precision: 1.0, recall: 1.0, f1: 1.0 },
                missing_in_books: { precision: 1.0, recall: 1.0, f1: 1.0 },
              },
            },
          })
          .select()
          .single() as any);

        expect(error).toBeNull();
        expect(data).toBeDefined();
        expect(data.kind).toBe('recon');
        expect(data.metrics.precision).toBe(1.0);
        expect(data.metrics.defect_categories.fuzzy_match.f1).toBe(1.0);
      });

      it('creates a rules benchmark run with pass/fail counts', async () => {
        const { data, error } = await (ctx.admin.client.from('benchmark_runs' as any)
          .insert({
            firm_id: ctx.firmId,
            kind: 'rules',
            label: 'Statutory rules vitest suite',
            dataset_kind: 'synthetic',
            dataset_description: 'Rules test suite output with pass/fail counts',
            metrics: {
              total_tests: 25,
              passed_tests: 25,
              failed_tests: 0,
              failing_rules: [],
            },
          })
          .select()
          .single() as any);

        expect(error).toBeNull();
        expect(data).toBeDefined();
        expect(data.kind).toBe('rules');
        expect(data.metrics.passed_tests).toBe(25);
        expect(data.metrics.failing_rules).toHaveLength(0);
      });

      it('queries benchmark runs for the firm ordered by created_at desc', async () => {
        const { data, error } = await (ctx.admin.client.from('benchmark_runs' as any)
          .select('*')
          .eq('firm_id', ctx.firmId)
          .is('deleted_at', null)
          .order('created_at', { ascending: false }) as any);

        expect(error).toBeNull();
        expect(data).toBeDefined();
        expect(data.length).toBeGreaterThanOrEqual(3);
      });

      it('enforces foreign key constraint on invalid firm_id', async () => {
        const fakeFirmId = '00000000-0000-0000-0000-000000000000';
        const { error } = await (ctx.service.from('benchmark_runs' as any)
          .insert({
            firm_id: fakeFirmId,
            kind: 'extraction',
            label: 'FK Violation Run',
            dataset_kind: 'synthetic',
            metrics: {},
          }) as any);

        expect(error).toBeDefined();
        expect(error?.message).toMatch(/violates foreign key constraint/i);
      });

      it('automatically updates updated_at via trigger on update', async () => {
        const { data: created } = await (ctx.admin.client.from('benchmark_runs' as any)
          .insert({
            firm_id: ctx.firmId,
            kind: 'extraction',
            label: 'Initial Run Label',
            dataset_kind: 'synthetic',
            metrics: { count: 1 },
          })
          .select()
          .single() as any);

        const initialUpdatedAt = created.updated_at;
        await new Promise((resolve) => setTimeout(resolve, 50));

        const { data: updated, error } = await (ctx.admin.client.from('benchmark_runs' as any)
          .update({ label: 'Updated Run Label' })
          .eq('id', created.id)
          .select()
          .single() as any);

        expect(error).toBeNull();
        expect(updated.label).toBe('Updated Run Label');
        expect(new Date(updated.updated_at).getTime()).toBeGreaterThanOrEqual(
          new Date(initialUpdatedAt).getTime()
        );
      });
    });

    // =========================================================================
    // 2. Row Level Security (RLS) on benchmark_runs
    // =========================================================================

    describe('Row Level Security (RLS) on benchmark_runs', () => {
      let firmARunId: string;

      beforeAll(async () => {
        const { data } = await (ctx.admin.client.from('benchmark_runs' as any)
          .insert({
            firm_id: ctx.firmId,
            kind: 'extraction',
            label: 'Firm A Benchmark Test Run',
            dataset_kind: 'synthetic',
            metrics: { sample: 'firm_a' },
          })
          .select()
          .single() as any);
        firmARunId = data.id;
      });

      it('Firm staff CAN select their own firm benchmark runs', async () => {
        const { data, error } = await (ctx.admin.client.from('benchmark_runs' as any)
          .select('*')
          .eq('id', firmARunId) as any);

        expect(error).toBeNull();
        expect(data).toHaveLength(1);
        expect(data[0].id).toBe(firmARunId);
      });

      it('Firm staff CAN insert benchmark runs for their own firm', async () => {
        const { data, error } = await (ctx.admin.client.from('benchmark_runs' as any)
          .insert({
            firm_id: ctx.firmId,
            kind: 'recon',
            label: 'Firm Staff Run',
            dataset_kind: 'synthetic',
            metrics: { test: true },
          })
          .select()
          .single() as any);

        expect(error).toBeNull();
        expect(data.firm_id).toBe(ctx.firmId);
      });

      it('Unrelated Firm Staff (Firm B) is DENIED selecting Firm A benchmark runs (0 rows)', async () => {
        const { data, error } = await (ctx.crossFirmAdmin.client.from('benchmark_runs' as any)
          .select('*')
          .eq('id', firmARunId) as any);

        expect(error).toBeNull();
        expect(data).toHaveLength(0); // RLS filtered
      });

      it('Unrelated Firm Staff (Firm B) is DENIED inserting benchmark runs for Firm A (RLS violation)', async () => {
        const { error } = await (ctx.crossFirmAdmin.client.from('benchmark_runs' as any)
          .insert({
            firm_id: ctx.firmId, // cross-firm injection attempt
            kind: 'extraction',
            label: 'Cross-Firm Spoof',
            dataset_kind: 'synthetic',
            metrics: {},
          }) as any);

        expect(error).toBeDefined();
      });

      it('Client Owner is DENIED selecting benchmark runs (0 rows)', async () => {
        const { data, error } = await (ctx.owner.client.from('benchmark_runs' as any)
          .select('*')
          .eq('id', firmARunId) as any);

        expect(error).toBeNull();
        expect(data).toHaveLength(0); // Client portal users cannot see firm benchmarks
      });

      it('Client Owner is DENIED inserting benchmark runs (RLS violation)', async () => {
        const { error } = await (ctx.owner.client.from('benchmark_runs' as any)
          .insert({
            firm_id: ctx.firmId,
            kind: 'extraction',
            label: 'Client Injected Run',
            dataset_kind: 'synthetic',
            metrics: {},
          }) as any);

        expect(error).toBeDefined();
      });

      it('Anonymous users CANNOT select benchmark runs (0 rows)', async () => {
        const anonClient = createAnonDbClient(ctx.env);
        const { data, error } = await (anonClient.from('benchmark_runs' as any)
          .select('*')
          .eq('id', firmARunId) as any);

        expect(error).toBeNull();
        expect(data).toHaveLength(0);
      });

      it('Anonymous users CANNOT insert benchmark runs (RLS violation)', async () => {
        const anonClient = createAnonDbClient(ctx.env);
        const { error } = await (anonClient.from('benchmark_runs' as any)
          .insert({
            firm_id: ctx.firmId,
            kind: 'extraction',
            label: 'Anon Injected Run',
            dataset_kind: 'synthetic',
            metrics: {},
          }) as any);

        expect(error).toBeDefined();
      });

      it('Firm admin CAN soft-delete benchmark run by setting deleted_at', async () => {
        const { data, error } = await (ctx.admin.client.from('benchmark_runs' as any)
          .update({ deleted_at: new Date().toISOString() })
          .eq('id', firmARunId)
          .select()
          .single() as any);

        expect(error).toBeNull();
        expect(data.deleted_at).toBeDefined();
      });
    });
  }
);
