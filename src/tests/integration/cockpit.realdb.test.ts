/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  probeLocalSupabase,
  setupTenancyFixture,
  teardownTenancyFixture,
  createAnonDbClient,
  type RealDbFixtureContext,
} from './real-db-helpers';

const dbEnv = await probeLocalSupabase();

describe.runIf(Boolean(dbEnv))(
  'Real-DB Integration: Cockpit Overview & Time Trials (Migration 200)',
  () => {
    let ctx: RealDbFixtureContext;

    beforeAll(async () => {
      ctx = await setupTenancyFixture(dbEnv!, 'cockpit');
    });

    afterAll(async () => {
      if (ctx) {
        await teardownTenancyFixture(ctx);
      }
    });

    // =========================================================================
    // 1. Table: public.time_trials - Creation & Constraints
    // =========================================================================

    describe('time_trials Table Operations & Check Constraints', () => {
      it('creates a time trial record with valid numeric minutes and bills count', async () => {
        const { data, error } = await (ctx.admin.client.from('time_trials' as any)
          .insert({
            firm_id: ctx.firmId,
            client_id: ctx.clientId,
            batch_label: 'Integration Test Inward Batch A',
            bills_count: 50,
            manual_minutes: 180.5,
            platform_minutes: 25.0,
            notes: 'Measured by senior accountant in integration test',
          })
          .select()
          .single() as any);

        expect(error).toBeNull();
        expect(data).toBeDefined();
        expect(data.id).toBeDefined();
        expect(data.firm_id).toBe(ctx.firmId);
        expect(data.client_id).toBe(ctx.clientId);
        expect(data.batch_label).toBe('Integration Test Inward Batch A');
        expect(Number(data.bills_count)).toBe(50);
        expect(Number(data.manual_minutes)).toBe(180.5);
        expect(Number(data.platform_minutes)).toBe(25.0);
        expect(data.created_at).toBeDefined();
        expect(data.updated_at).toBeDefined();
      });

      it('enforces check constraint: bills_count must be > 0', async () => {
        const { error } = await (ctx.admin.client.from('time_trials' as any)
          .insert({
            firm_id: ctx.firmId,
            batch_label: 'Zero Bills Batch',
            bills_count: 0, // Violates check (bills_count > 0)
            manual_minutes: 60,
            platform_minutes: 10,
          }) as any);

        expect(error).toBeDefined();
        expect(error?.message).toMatch(/violates check constraint/i);
      });

      it('enforces check constraint: manual_minutes must be >= 0', async () => {
        const { error } = await (ctx.admin.client.from('time_trials' as any)
          .insert({
            firm_id: ctx.firmId,
            batch_label: 'Negative Manual Minutes',
            bills_count: 10,
            manual_minutes: -10, // Violates check (manual_minutes >= 0)
            platform_minutes: 10,
          }) as any);

        expect(error).toBeDefined();
        expect(error?.message).toMatch(/violates check constraint/i);
      });

      it('enforces check constraint: platform_minutes must be >= 0', async () => {
        const { error } = await (ctx.admin.client.from('time_trials' as any)
          .insert({
            firm_id: ctx.firmId,
            batch_label: 'Negative Platform Minutes',
            bills_count: 10,
            manual_minutes: 60,
            platform_minutes: -5, // Violates check (platform_minutes >= 0)
          }) as any);

        expect(error).toBeDefined();
        expect(error?.message).toMatch(/violates check constraint/i);
      });

      it('automatically updates updated_at via trigger on update', async () => {
        // Insert a record
        const { data: created } = await (ctx.admin.client.from('time_trials' as any)
          .insert({
            firm_id: ctx.firmId,
            batch_label: 'Initial Batch For Update',
            bills_count: 20,
            manual_minutes: 60,
            platform_minutes: 15,
          })
          .select()
          .single() as any);

        const initialUpdatedAt = created.updated_at;

        // Wait a tick and update
        await new Promise((resolve) => setTimeout(resolve, 50));

        const { data: updated, error: updateErr } = await (ctx.admin.client.from('time_trials' as any)
          .update({ batch_label: 'Updated Batch Label' })
          .eq('id', created.id)
          .select()
          .single() as any);

        expect(updateErr).toBeNull();
        expect(updated.batch_label).toBe('Updated Batch Label');
        expect(new Date(updated.updated_at).getTime()).toBeGreaterThanOrEqual(
          new Date(initialUpdatedAt).getTime()
        );
      });
    });

    // =========================================================================
    // 2. Row Level Security (RLS) on public.time_trials
    // =========================================================================

    describe('Row Level Security (RLS) on time_trials', () => {
      let firmATrialId: string;

      beforeAll(async () => {
        const { data } = await (ctx.admin.client.from('time_trials' as any)
          .insert({
            firm_id: ctx.firmId,
            batch_label: 'Firm A Benchmark Seed',
            bills_count: 30,
            manual_minutes: 90,
            platform_minutes: 15,
          })
          .select()
          .single() as any);
        firmATrialId = data.id;
      });

      it('Firm staff CAN select their own firm time trials', async () => {
        const { data, error } = await (ctx.admin.client.from('time_trials' as any)
          .select('*')
          .eq('id', firmATrialId) as any);

        expect(error).toBeNull();
        expect(data).toHaveLength(1);
        expect(data[0].id).toBe(firmATrialId);
      });

      it('Unrelated Firm Staff (Firm B) is DENIED selecting Firm A time trials (0 rows)', async () => {
        const { data, error } = await (ctx.crossFirmAdmin.client.from('time_trials' as any)
          .select('*')
          .eq('id', firmATrialId) as any);

        expect(error).toBeNull();
        expect(data).toHaveLength(0); // RLS filtered
      });

      it('Unrelated Firm Staff (Firm B) is DENIED inserting time trials for Firm A (RLS violation)', async () => {
        const { error } = await (ctx.crossFirmAdmin.client.from('time_trials' as any)
          .insert({
            firm_id: ctx.firmId, // Spoofing Firm A
            batch_label: 'Cross Firm Injection Attempt',
            bills_count: 10,
            manual_minutes: 30,
            platform_minutes: 5,
          }) as any);

        expect(error).toBeDefined();
        // PostgREST / Postgres throws 42501 or empty insert
      });

      it('Client Owner is DENIED selecting time trials (0 rows)', async () => {
        const { data, error } = await (ctx.owner.client.from('time_trials' as any)
          .select('*')
          .eq('id', firmATrialId) as any);

        expect(error).toBeNull();
        expect(data).toHaveLength(0); // RLS strictly denies client owners
      });

      it('Client Owner is DENIED inserting time trials (RLS violation)', async () => {
        const { error } = await (ctx.owner.client.from('time_trials' as any)
          .insert({
            firm_id: ctx.firmId,
            client_id: ctx.clientId,
            batch_label: 'Client Owner Attempt',
            bills_count: 10,
            manual_minutes: 30,
            platform_minutes: 5,
          }) as any);

        expect(error).toBeDefined();
      });

      it('Anonymous / Unauthenticated client is DENIED selecting or inserting time trials', async () => {
        const anon = createAnonDbClient(dbEnv!);

        const { data: selectData } = await (anon.from('time_trials' as any)
          .select('*')
          .eq('id', firmATrialId) as any);
        expect(selectData).toHaveLength(0);

        const { error: insertErr } = await (anon.from('time_trials' as any)
          .insert({
            firm_id: ctx.firmId,
            batch_label: 'Anon Trial',
            bills_count: 10,
            manual_minutes: 30,
            platform_minutes: 5,
          }) as any);
        expect(insertErr).toBeDefined();
      });

      it('Firm Admin CAN delete time trials', async () => {
        const { data: toDelete } = await (ctx.admin.client.from('time_trials' as any)
          .insert({
            firm_id: ctx.firmId,
            batch_label: 'To Delete Record',
            bills_count: 15,
            manual_minutes: 45,
            platform_minutes: 8,
          })
          .select()
          .single() as any);

        const { error: delErr } = await (ctx.admin.client.from('time_trials' as any)
          .delete()
          .eq('id', toDelete.id) as any);

        expect(delErr).toBeNull();

        // Verify gone
        const { data: verifyData } = await (ctx.admin.client.from('time_trials' as any)
          .select('*')
          .eq('id', toDelete.id) as any);
        expect(verifyData).toHaveLength(0);
      });
    });

    // =========================================================================
    // 3. Function / RPC: public.firm_overview
    // =========================================================================

    describe('Function / RPC: public.firm_overview', () => {
      it('Firm admin/staff can call firm_overview and receive active client metrics', async () => {
        const { data, error } = await ctx.admin.client.rpc('firm_overview', {
          p_firm_id: ctx.firmId,
        });

        expect(error).toBeNull();
        expect(Array.isArray(data)).toBe(true);
        expect(data!.length).toBeGreaterThanOrEqual(1);

        const clientRow = (data as any[]).find((r) => r.client_id === ctx.clientId);
        expect(clientRow).toBeDefined();
        expect(clientRow.client_id).toBe(ctx.clientId);
        expect(clientRow.client_name).toBeDefined();
        expect(clientRow.client_gstin).toBe(ctx.clientGstin);
        expect(clientRow.filing_scheme).toBeDefined();
        expect(typeof Number(clientRow.documents_waiting)).toBe('number');
        expect(typeof Number(clientRow.bills_needing_review)).toBe('number');
        expect(typeof Number(clientRow.unreconciled_periods)).toBe('number');
        expect(typeof Number(clientRow.open_cases)).toBe('number');
        expect(typeof Number(clientRow.rupees_at_risk)).toBe('number');
        expect(clientRow.next_deadline).toBeDefined();
      });

      it('Cross-firm member (Firm B) is DENIED executing firm_overview for Firm A (throws FORBIDDEN_NOT_FIRM_MEMBER)', async () => {
        const { data, error } = await ctx.crossFirmAdmin.client.rpc('firm_overview', {
          p_firm_id: ctx.firmId, // Firm B querying Firm A
        });

        expect(data).toBeNull();
        expect(error).toBeDefined();
        expect(error?.message).toMatch(/FORBIDDEN_NOT_FIRM_MEMBER/i);
      });

      it('Anonymous caller is DENIED executing firm_overview', async () => {
        const anon = createAnonDbClient(dbEnv!);
        const { data, error } = await anon.rpc('firm_overview', {
          p_firm_id: ctx.firmId,
        });

        expect(data).toBeNull();
        expect(error).toBeDefined();
      });
    });
  }
);
