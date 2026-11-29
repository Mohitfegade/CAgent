'use server';

import { connection } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createServerClient } from '@/lib/supabase/server';
import { requireFirmRole } from '@/lib/auth/roles';
import { getDevRawClientById, withDemoTimeout } from '@/lib/auth/dev-mock';
import { checkIsDemoMode } from '@/lib/env';
import type { AatoBand } from '@/lib/domain/tenancy';
import { evaluateGstr3bCockpitState } from './cockpit-alerts';
import { compareComputedVsPortal } from './diff';
import { estimateInterestAndLateFee, mapAatoBandToTurnoverSlab } from './estimate';
import { safeParsePortalGstr3bJson } from './portalImport';
import {
  getDemoGstr3bEntryByRunId,
  getGstr3bRunById,
  getOrCreateGstr3bRunForClient,
  loadClientInputsAndComputeFromSupabase,
  mapDiffDbRow,
  mapRunDbRow,
  sha256Hex,
  upsertDemoGstr3bEntry,
  type Gstr3bRunDetail,
} from './queries';
import { getGstr3bRulesConfig } from './rules';
import { computeItcSetoffPlan } from './setoff';
import type {
  Gstr3bDiffRow,
  Gstr3bPortalSummary,
  Gstr3bRunRecord,
  Gstr3bRunStatus,
} from './types';

export interface Gstr3bActionResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  conflict?: boolean;
}

const RecomputeInputSchema = z.object({
  clientId: z.string().uuid(),
  period: z.string().regex(/^(0[1-9]|1[0-2])20[0-9]{2}$/, 'Period must be MMYYYY'),
  daysLate: z.number().int().min(0).max(3650).optional(),
  isNilReturn: z.boolean().optional(),
});

const ImportPortalInputSchema = z.object({
  runId: z.string().uuid(),
  rawJson: z.unknown(),
  expectedVersion: z.number().int().positive(),
});

const ResolveDiffInputSchema = z.object({
  diffId: z.string().min(1),
  runId: z.string().uuid(),
  resolved: z.boolean(),
  resolutionNote: z.string().trim().max(500).optional(),
});

const MarkReadyToFileInputSchema = z.object({
  runId: z.string().uuid(),
  expectedVersion: z.number().int().positive(),
});

const MarkFiledManuallyInputSchema = z.object({
  runId: z.string().uuid(),
  arnOrAckNote: z.string().trim().max(250).optional(),
  expectedVersion: z.number().int().positive(),
});

function rethrowIfNextControlFlow(err: unknown): void {
  if (typeof err === 'object' && err !== null && 'digest' in err) {
    const digest = (err as { digest?: unknown }).digest;
    if (
      typeof digest === 'string' &&
      (digest.startsWith('NEXT_REDIRECT') ||
        digest.startsWith('NEXT_NOT_FOUND') ||
        digest.startsWith('NEXT_HTTP_ERROR_FALLBACK'))
    ) {
      throw err;
    }
  }
}

function revalidateGstr3bPaths(clientId: string): void {
  try {
    revalidatePath(`/app/clients/${clientId}/gstr3b`);
    revalidatePath('/app');
    revalidatePath('/app/calendar');
    revalidatePath('/portal');
  } catch {
    // Ignore outside Next.js request context (e.g., unit tests)
  }
}

/**
 * Recomputes deterministic GSTR-3B tables, ITC set-off plan, Section 50/47 estimates,
 * and SHA-256 input hashes for a client and return period.
 */
export async function recomputeGstr3bRunAction(
  rawInput: z.input<typeof RecomputeInputSchema>
): Promise<Gstr3bActionResponse<Gstr3bRunRecord>> {
  try {
    await connection();
    const session = await requireFirmRole('staff');
    const parsed = RecomputeInputSchema.safeParse(rawInput);

    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid recompute parameters.',
      };
    }

    const { clientId, period, daysLate = 0, isNilReturn } = parsed.data;
    const existing = await getOrCreateGstr3bRunForClient(clientId, period);

    if (existing.run.status === 'filed_manually') {
      return {
        success: false,
        error: 'Cannot recompute a GSTR-3B run already marked as filed manually.',
      };
    }

    const isDemo = checkIsDemoMode();
    const cfg = getGstr3bRulesConfig();
    const nowIso = new Date().toISOString();

    const buildDemoRecomputed = (): Gstr3bRunDetail => {
      const prev = existing.run;
      const devClient = getDevRawClientById(clientId);
      const aatoBand: AatoBand =
        (devClient?.aato_band as AatoBand | undefined) ?? '40l_to_1_5cr';

      const prevComputed = prev.computed;
      const hasSupply =
        prevComputed.table31.outwardTaxable31a.taxableValuePaise !== 0 ||
        prevComputed.table31.zeroRated31b.taxableValuePaise !== 0 ||
        prevComputed.table31.nilExempt31c.taxableValuePaise !== 0 ||
        prevComputed.table31.inwardRcm31d.taxableValuePaise !== 0 ||
        prevComputed.table4.itc4CNet.igstPaise !== 0 ||
        prevComputed.table4.itc4CNet.cgstPaise !== 0 ||
        prevComputed.table4.itc4CNet.sgstPaise !== 0;

      const effectiveIsNil = isNilReturn ?? !hasSupply;
      const openingLedger = {
        igstPaise: Math.max(
          0,
          prevComputed.setoffPlan.openingCreditPaise.igstPaise -
            prevComputed.table4.itc4CNet.igstPaise
        ),
        cgstPaise: Math.max(
          0,
          prevComputed.setoffPlan.openingCreditPaise.cgstPaise -
            prevComputed.table4.itc4CNet.cgstPaise
        ),
        sgstPaise: Math.max(
          0,
          prevComputed.setoffPlan.openingCreditPaise.sgstPaise -
            prevComputed.table4.itc4CNet.sgstPaise
        ),
        cessPaise: Math.max(
          0,
          prevComputed.setoffPlan.openingCreditPaise.cessPaise -
            prevComputed.table4.itc4CNet.cessPaise
        ),
      };

      const baseSetoff = computeItcSetoffPlan({
        table31: prevComputed.table31,
        netItc4C: prevComputed.table4.itc4CNet,
        openingCreditLedger: openingLedger,
        config: cfg,
      });

      const estimate = estimateInterestAndLateFee({
        netCashTaxLiabilityPaise: baseSetoff.cashTaxPayablePaise,
        daysLate,
        isNilReturn: effectiveIsNil,
        turnoverSlab: effectiveIsNil ? 'nil' : mapAatoBandToTurnoverSlab(aatoBand),
        config: cfg,
      });

      const setoffPlan = computeItcSetoffPlan({
        table31: prevComputed.table31,
        netItc4C: prevComputed.table4.itc4CNet,
        openingCreditLedger: openingLedger,
        estimatedInterest: estimate.interestPaise,
        estimatedLateFee: estimate.lateFeePaise,
        config: cfg,
      });

      const updatedComputed = {
        ...prevComputed,
        setoffPlan,
        estimate,
      };

      let nextDiffs = existing.diffs;
      let nextStatus: Gstr3bRunStatus = prev.status;

      if (existing.portalSummary) {
        const comparison = compareComputedVsPortal({
          runId: prev.id,
          computed: updatedComputed,
          portal: existing.portalSummary,
        });
        nextDiffs = comparison.diffs;
        nextStatus = comparison.hasUnresolvedDiffs ? 'diff_review' : 'imported';
      }

      const nextRun: Gstr3bRunRecord = {
        ...prev,
        status: nextStatus,
        computed: updatedComputed,
        inputHashes: {
          ...prev.inputHashes,
          outward: sha256Hex({
            table31: updatedComputed.table31,
            table32: updatedComputed.table32,
          }),
          inward: sha256Hex({
            table4: updatedComputed.table4,
            itcAtRisk: updatedComputed.itcAtRisk,
          }),
          rulesVersion: cfg.schema_version,
        },
        version: prev.version + 1,
        updatedAt: nowIso,
      };

      return {
        run: nextRun,
        diffs: nextDiffs,
        portalSummary: existing.portalSummary,
      };
    };

    const runDbRecompute = async (): Promise<Gstr3bRunRecord | null> => {
      const supabase = await createServerClient();
      const portalHash = existing.portalSummary
        ? sha256Hex(existing.portalSummary)
        : null;

      const { computed, inputHashes } =
        await loadClientInputsAndComputeFromSupabase({
          clientId,
          period,
          daysLate,
          isNilReturn,
          portalHash,
        });

      let nextStatus: Gstr3bRunStatus = existing.run.status;
      if (existing.portalSummary) {
        const comparison = compareComputedVsPortal({
          runId: existing.run.id,
          computed,
          portal: existing.portalSummary,
        });

        await supabase
          .from('gstr3b_diffs' as never)
          .delete()
          .eq('run_id', existing.run.id);

        if (comparison.diffs.length > 0) {
          const { error: diffInsErr } = await supabase
            .from('gstr3b_diffs' as never)
            .insert(
              comparison.diffs.map((d) => ({
                firm_id: existing.run.firmId,
                client_id: existing.run.clientId,
                run_id: existing.run.id,
                table_ref: d.tableRef,
                our_paise: d.ourPaise,
                portal_paise: d.portalPaise,
                category: d.category,
                explanation_code: d.explanationCode,
                explanation_detail: d.explanationDetail,
                resolved: false,
              })) as never
            );
          if (diffInsErr) throw diffInsErr;
        }

        nextStatus = comparison.hasUnresolvedDiffs ? 'diff_review' : 'imported';
      }

      const { data: updatedRow, error: updErr } = await supabase
        .from('gstr3b_runs' as never)
        .update({
          computed,
          input_hashes: inputHashes,
          status: nextStatus,
          version: existing.run.version + 1,
          updated_by: session.user.id,
        } as never)
        .eq('id', existing.run.id)
        .eq('version', existing.run.version)
        .is('deleted_at', null)
        .select('*')
        .maybeSingle();

      if (updErr) throw updErr;
      if (!updatedRow) return null;

      return mapRunDbRow(updatedRow as unknown as Parameters<typeof mapRunDbRow>[0]);
    };

    let updatedRun: Gstr3bRunRecord | null = null;
    if (isDemo && getDemoGstr3bEntryByRunId(existing.run.id)) {
      const demoEntry = buildDemoRecomputed();
      upsertDemoGstr3bEntry(demoEntry);
      updatedRun = demoEntry.run;
    } else if (isDemo) {
      updatedRun = await withDemoTimeout(
        runDbRecompute(),
        () => {
          const demoEntry = buildDemoRecomputed();
          upsertDemoGstr3bEntry(demoEntry);
          return demoEntry.run;
        },
        1500
      );
    } else {
      updatedRun = await runDbRecompute();
    }

    if (!updatedRun) {
      return {
        success: false,
        conflict: true,
        error: 'Version conflict while recomputing GSTR-3B run. Please refresh and retry.',
      };
    }

    revalidateGstr3bPaths(clientId);
    return { success: true, data: updatedRun };
  } catch (err: unknown) {
    rethrowIfNextControlFlow(err);
    const message = err instanceof Error ? err.message : 'Failed to recompute GSTR-3B run.';
    return { success: false, error: message };
  }
}

/**
 * Imports a downloaded auto-populated GST portal GSTR-3B JSON snapshot using the
 * fail-closed versioned adapter, stores the snapshot, and computes cell-by-cell diffs.
 */
export async function importPortalGstr3bAction(
  rawInput: z.input<typeof ImportPortalInputSchema>
): Promise<
  Gstr3bActionResponse<{
    run: Gstr3bRunRecord;
    portal: Gstr3bPortalSummary;
    diffs: Gstr3bDiffRow[];
  }>
> {
  try {
    await connection();
    const session = await requireFirmRole('staff');
    const parsed = ImportPortalInputSchema.safeParse(rawInput);

    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid portal import request.',
      };
    }

    const { runId, rawJson, expectedVersion } = parsed.data;
    const existing = await getGstr3bRunById(runId);

    if (!existing) {
      return { success: false, error: 'GSTR-3B run not found.' };
    }

    if (existing.run.version !== expectedVersion) {
      return {
        success: false,
        conflict: true,
        error: 'Version conflict: GSTR-3B run was updated by another user. Please refresh.',
      };
    }

    if (existing.run.status === 'filed_manually') {
      return {
        success: false,
        error: 'Cannot import portal JSON into a run already marked as filed manually.',
      };
    }

    const portalResult = safeParsePortalGstr3bJson(rawJson);
    if (!portalResult.ok) {
      return {
        success: false,
        error: portalResult.error.message,
      };
    }

    const portal = portalResult.data;

    if (
      portal.gstin.toUpperCase() !== existing.run.computed.clientGstin.toUpperCase()
    ) {
      return {
        success: false,
        error: `Portal JSON GSTIN (${portal.gstin}) does not match client GSTIN (${existing.run.computed.clientGstin}).`,
      };
    }

    if (portal.retPeriod !== existing.run.period) {
      return {
        success: false,
        error: `Portal JSON return period (${portal.retPeriod}) does not match run period (${existing.run.period}).`,
      };
    }

    const comparison = compareComputedVsPortal({
      runId,
      computed: existing.run.computed,
      portal,
    });

    const nextStatus: Gstr3bRunStatus = comparison.hasUnresolvedDiffs
      ? 'diff_review'
      : 'imported';
    const nextVersion = expectedVersion + 1;
    const nowIso = new Date().toISOString();
    const nextInputHashes = {
      ...existing.run.inputHashes,
      portal: sha256Hex(portal),
      portalAdapterVersion: portal.adapterVersion,
    };

    const isDemo = checkIsDemoMode();

    const applyDemoUpdate = (): {
      run: Gstr3bRunRecord;
      portal: Gstr3bPortalSummary;
      diffs: Gstr3bDiffRow[];
    } => {
      const nextRun: Gstr3bRunRecord = {
        ...existing.run,
        status: nextStatus,
        inputHashes: nextInputHashes,
        version: nextVersion,
        updatedAt: nowIso,
      };
      upsertDemoGstr3bEntry({
        run: nextRun,
        diffs: comparison.diffs,
        portalSummary: portal,
      });
      return { run: nextRun, portal, diffs: comparison.diffs };
    };

    const runDbImport = async (): Promise<{
      run: Gstr3bRunRecord;
      portal: Gstr3bPortalSummary;
      diffs: Gstr3bDiffRow[];
    } | null> => {
      const supabase = await createServerClient();

      const { data: updatedRunRow, error: updErr } = await supabase
        .from('gstr3b_runs' as never)
        .update({
          status: nextStatus,
          input_hashes: nextInputHashes,
          version: nextVersion,
          updated_by: session.user.id,
        } as never)
        .eq('id', runId)
        .eq('version', expectedVersion)
        .is('deleted_at', null)
        .select('*')
        .maybeSingle();

      if (updErr) throw updErr;
      if (!updatedRunRow) return null;

      let rawStored: unknown = rawJson;
      if (typeof rawJson === 'string') {
        try {
          rawStored = JSON.parse(rawJson);
        } catch {
          rawStored = { rawText: rawJson };
        }
      }

      const { error: impErr } = await supabase
        .from('gstr3b_portal_imports' as never)
        .insert({
          firm_id: existing.run.firmId,
          client_id: existing.run.clientId,
          run_id: runId,
          raw: rawStored,
          parsed: portal,
          imported_by: session.user.id,
        } as never);
      if (impErr) throw impErr;

      await supabase
        .from('gstr3b_diffs' as never)
        .delete()
        .eq('run_id', runId);

      let persistedDiffs: Gstr3bDiffRow[] = [];
      if (comparison.diffs.length > 0) {
        const { data: insertedDiffs, error: diffErr } = await supabase
          .from('gstr3b_diffs' as never)
          .insert(
            comparison.diffs.map((d) => ({
              firm_id: existing.run.firmId,
              client_id: existing.run.clientId,
              run_id: runId,
              table_ref: d.tableRef,
              our_paise: d.ourPaise,
              portal_paise: d.portalPaise,
              category: d.category,
              explanation_code: d.explanationCode,
              explanation_detail: d.explanationDetail,
              resolved: false,
            })) as never
          )
          .select('*');

        if (diffErr) throw diffErr;
        persistedDiffs = (
          (insertedDiffs ?? []) as unknown as Parameters<typeof mapDiffDbRow>[0][]
        ).map(mapDiffDbRow);
      }

      return {
        run: mapRunDbRow(updatedRunRow as unknown as Parameters<typeof mapRunDbRow>[0]),
        portal,
        diffs: persistedDiffs,
      };
    };

    let result: {
      run: Gstr3bRunRecord;
      portal: Gstr3bPortalSummary;
      diffs: Gstr3bDiffRow[];
    } | null;

    if (isDemo && getDemoGstr3bEntryByRunId(runId)) {
      result = applyDemoUpdate();
    } else if (isDemo) {
      result = await withDemoTimeout(runDbImport(), applyDemoUpdate, 1500);
    } else {
      result = await runDbImport();
    }

    if (!result) {
      return {
        success: false,
        conflict: true,
        error: 'Version conflict: GSTR-3B run was modified concurrently. Please refresh.',
      };
    }

    revalidateGstr3bPaths(existing.run.clientId);
    return { success: true, data: result };
  } catch (err: unknown) {
    rethrowIfNextControlFlow(err);
    const message = err instanceof Error ? err.message : 'Failed to import portal GSTR-3B JSON.';
    return { success: false, error: message };
  }
}

/**
 * Resolves or re-opens a specific cell-level diff row on a GSTR-3B run.
 */
export async function resolveGstr3bDiffAction(
  rawInput: z.input<typeof ResolveDiffInputSchema>
): Promise<Gstr3bActionResponse<Gstr3bDiffRow>> {
  try {
    await connection();
    const session = await requireFirmRole('staff');
    const parsed = ResolveDiffInputSchema.safeParse(rawInput);

    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid diff resolution payload.',
      };
    }

    const { diffId, runId, resolved, resolutionNote } = parsed.data;
    const existing = await getGstr3bRunById(runId);
    if (!existing) {
      return { success: false, error: 'GSTR-3B run not found.' };
    }

    if (existing.run.status === 'filed_manually') {
      return {
        success: false,
        error: 'Cannot modify diff resolution on a run already marked as filed manually.',
      };
    }

    const targetDiff = existing.diffs.find((d) => d.id === diffId);
    if (!targetDiff) {
      return { success: false, error: 'Diff row not found on this GSTR-3B run.' };
    }

    const isDemo = checkIsDemoMode();
    const nowIso = new Date().toISOString();
    const note = resolutionNote ?? (resolved ? 'Verified and accepted by practitioner' : null);

    const applyDemoDiffUpdate = (): Gstr3bDiffRow => {
      const updatedDiff: Gstr3bDiffRow = {
        ...targetDiff,
        resolved,
        resolutionNote: note,
      };
      const nextDiffs = existing.diffs.map((d) =>
        d.id === diffId ? updatedDiff : d
      );
      upsertDemoGstr3bEntry({
        ...existing,
        diffs: nextDiffs,
      });
      return updatedDiff;
    };

    const runDbUpdate = async (): Promise<Gstr3bDiffRow | null> => {
      const supabase = await createServerClient();
      const { data, error } = await supabase
        .from('gstr3b_diffs' as never)
        .update({
          resolved,
          resolved_by: resolved ? session.user.id : null,
          resolved_at: resolved ? nowIso : null,
          resolution_note: note,
        } as never)
        .eq('id', diffId)
        .eq('run_id', runId)
        .select('*')
        .maybeSingle();

      if (error) throw error;
      if (!data) return null;
      return mapDiffDbRow(data as unknown as Parameters<typeof mapDiffDbRow>[0]);
    };

    let updated: Gstr3bDiffRow | null;
    if (isDemo && getDemoGstr3bEntryByRunId(runId)) {
      updated = applyDemoDiffUpdate();
    } else if (isDemo) {
      updated = await withDemoTimeout(runDbUpdate(), applyDemoDiffUpdate, 1500);
    } else {
      updated = await runDbUpdate();
    }

    if (!updated) {
      return { success: false, error: 'Diff row could not be updated.' };
    }

    revalidateGstr3bPaths(existing.run.clientId);
    return { success: true, data: updated };
  } catch (err: unknown) {
    rethrowIfNextControlFlow(err);
    const message = err instanceof Error ? err.message : 'Failed to update diff resolution.';
    return { success: false, error: message };
  }
}

/**
 * Transitions a GSTR-3B run to `'ready_to_file'` ONLY when zero unresolved diffs
 * and zero blocking flags exist, enforced with optimistic version locking.
 */
export async function markGstr3bReadyToFileAction(
  rawInput: z.input<typeof MarkReadyToFileInputSchema>
): Promise<Gstr3bActionResponse<Gstr3bRunRecord>> {
  try {
    await connection();
    const session = await requireFirmRole('staff');
    const parsed = MarkReadyToFileInputSchema.safeParse(rawInput);

    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid ready-to-file payload.',
      };
    }

    const { runId, expectedVersion } = parsed.data;
    const existing = await getGstr3bRunById(runId);

    if (!existing) {
      return { success: false, error: 'GSTR-3B run not found.' };
    }

    if (existing.run.version !== expectedVersion) {
      return {
        success: false,
        conflict: true,
        error: 'Version conflict: GSTR-3B run was modified by another user. Please refresh.',
      };
    }

    if (existing.run.status === 'filed_manually') {
      return {
        success: false,
        error: 'Run is already marked as filed manually.',
      };
    }

    const cockpitState = evaluateGstr3bCockpitState(existing.run, undefined, {
      diffs: existing.diffs,
    });

    if (!cockpitState.canMarkReadyToFile) {
      const reasons: string[] = [];
      if (cockpitState.unresolvedBlockingDiffs > 0) {
        reasons.push(
          `${cockpitState.unresolvedBlockingDiffs} unresolved portal difference(s)`
        );
      }
      if (cockpitState.blockingFlags.length > 0) {
        reasons.push(
          `${cockpitState.blockingFlags.length} blocking check(s): ${cockpitState.blockingFlags
            .map((b) => b.code)
            .join(', ')}`
        );
      }
      return {
        success: false,
        error: `Cannot mark Ready to File: resolve ${reasons.join(' and ')} first.`,
      };
    }

    const nextVersion = expectedVersion + 1;
    const nowIso = new Date().toISOString();
    const isDemo = checkIsDemoMode();

    const applyDemoUpdate = (): Gstr3bRunRecord => {
      const nextRun: Gstr3bRunRecord = {
        ...existing.run,
        status: 'ready_to_file',
        version: nextVersion,
        updatedAt: nowIso,
      };
      upsertDemoGstr3bEntry({
        ...existing,
        run: nextRun,
      });
      return nextRun;
    };

    const runDbUpdate = async (): Promise<Gstr3bRunRecord | null> => {
      const supabase = await createServerClient();
      const { data, error } = await supabase
        .from('gstr3b_runs' as never)
        .update({
          status: 'ready_to_file',
          version: nextVersion,
          updated_by: session.user.id,
        } as never)
        .eq('id', runId)
        .eq('version', expectedVersion)
        .is('deleted_at', null)
        .select('*')
        .maybeSingle();

      if (error) throw error;
      if (!data) return null;
      return mapRunDbRow(data as unknown as Parameters<typeof mapRunDbRow>[0]);
    };

    let updated: Gstr3bRunRecord | null;
    if (isDemo && getDemoGstr3bEntryByRunId(runId)) {
      updated = applyDemoUpdate();
    } else if (isDemo) {
      updated = await withDemoTimeout(runDbUpdate(), applyDemoUpdate, 1500);
    } else {
      updated = await runDbUpdate();
    }

    if (!updated) {
      return {
        success: false,
        conflict: true,
        error: 'Version conflict: GSTR-3B run was modified by another user. Please refresh.',
      };
    }

    revalidateGstr3bPaths(existing.run.clientId);
    return { success: true, data: updated };
  } catch (err: unknown) {
    rethrowIfNextControlFlow(err);
    const message = err instanceof Error ? err.message : 'Failed to mark GSTR-3B ready to file.';
    return { success: false, error: message };
  }
}

/**
 * Marks a GSTR-3B run as `'filed_manually'` after the practitioner files on gst.gov.in.
 * Enforces `requireFirmRole('staff')` (blocking `intake`) and optimistic version locking.
 */
export async function markGstr3bFiledManuallyAction(
  rawInput: z.input<typeof MarkFiledManuallyInputSchema>
): Promise<Gstr3bActionResponse<Gstr3bRunRecord>> {
  try {
    await connection();
    const session = await requireFirmRole('staff');
    const parsed = MarkFiledManuallyInputSchema.safeParse(rawInput);

    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid manual filing payload.',
      };
    }

    const { runId, arnOrAckNote, expectedVersion } = parsed.data;
    const existing = await getGstr3bRunById(runId);

    if (!existing) {
      return { success: false, error: 'GSTR-3B run not found.' };
    }

    if (existing.run.version !== expectedVersion) {
      return {
        success: false,
        conflict: true,
        error: 'Version conflict: GSTR-3B run was modified by another user. Please refresh.',
      };
    }

    if (existing.run.status === 'filed_manually') {
      return {
        success: false,
        error: 'This GSTR-3B run is already marked as filed manually.',
      };
    }

    const cockpitState = evaluateGstr3bCockpitState(existing.run, undefined, {
      diffs: existing.diffs,
    });
    if (
      existing.run.status !== 'ready_to_file' &&
      !cockpitState.canMarkReadyToFile
    ) {
      return {
        success: false,
        error:
          'Resolve all blocking checks and portal differences before marking GSTR-3B as filed manually.',
      };
    }

    const nextVersion = expectedVersion + 1;
    const nowIso = new Date().toISOString();
    const ackNote = arnOrAckNote?.trim();
    const nextInputHashes: Record<string, string> = {
      ...existing.run.inputHashes,
      filedManuallyAt: nowIso,
      filedManuallyBy: session.user.id,
      ...(ackNote ? { manualFilingAckNote: ackNote } : {}),
    };

    const isDemo = checkIsDemoMode();

    const applyDemoUpdate = (): Gstr3bRunRecord => {
      const nextRun: Gstr3bRunRecord = {
        ...existing.run,
        status: 'filed_manually',
        inputHashes: nextInputHashes,
        version: nextVersion,
        updatedAt: nowIso,
      };
      upsertDemoGstr3bEntry({
        ...existing,
        run: nextRun,
      });
      return nextRun;
    };

    const runDbUpdate = async (): Promise<Gstr3bRunRecord | null> => {
      const supabase = await createServerClient();
      const { data, error } = await supabase
        .from('gstr3b_runs' as never)
        .update({
          status: 'filed_manually',
          input_hashes: nextInputHashes,
          version: nextVersion,
          updated_by: session.user.id,
        } as never)
        .eq('id', runId)
        .eq('version', expectedVersion)
        .is('deleted_at', null)
        .select('*')
        .maybeSingle();

      if (error) throw error;
      if (!data) return null;
      return mapRunDbRow(data as unknown as Parameters<typeof mapRunDbRow>[0]);
    };

    let updated: Gstr3bRunRecord | null;
    if (isDemo && getDemoGstr3bEntryByRunId(runId)) {
      updated = applyDemoUpdate();
    } else if (isDemo) {
      updated = await withDemoTimeout(runDbUpdate(), applyDemoUpdate, 1500);
    } else {
      updated = await runDbUpdate();
    }

    if (!updated) {
      return {
        success: false,
        conflict: true,
        error: 'Version conflict: GSTR-3B run was modified by another user. Please refresh.',
      };
    }

    revalidateGstr3bPaths(existing.run.clientId);
    return { success: true, data: updated };
  } catch (err: unknown) {
    rethrowIfNextControlFlow(err);
    const message =
      err instanceof Error ? err.message : 'Failed to mark GSTR-3B as filed manually.';
    return { success: false, error: message };
  }
}
