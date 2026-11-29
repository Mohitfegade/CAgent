'use server';

import { connection } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createServerClient } from '@/lib/supabase/server';
import { requireClientAccess, requireFirmRole } from '@/lib/auth/roles';
import { withDemoTimeout } from '@/lib/auth/dev-mock';
import { checkIsDemoMode } from '@/lib/env';
import {
  EwayPartASchema,
  EwayPartBSchema,
  type EwayBillRecord,
  type EwayEventRecord,
  type EwayPartA,
  type EwayPartB,
  type EwayStatus,
} from './types';
import { calculateEwayValidity, checkExtensionWindow } from './validity';
import {
  appendDemoEwayEvent,
  getDemoEwayBillById,
  getEwayBillById,
  upsertDemoEwayBill,
} from './queries';

export interface EwayActionResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  conflict?: boolean;
}

// =============================================================================
// Input Schemas
// =============================================================================

const CreateEwayBillInputSchema = z.object({
  clientId: z.string().uuid(),
  salesInvoiceId: z.string().uuid().optional().nullable(),
  partA: EwayPartASchema.partial(),
  partB: EwayPartBSchema.partial().optional(),
  distanceKm: z.number().int().min(0).max(4000).optional().nullable(),
});

const UpdatePartAInputSchema = z.object({
  ewayBillId: z.string().uuid(),
  partA: EwayPartASchema.partial(),
  expectedVersion: z.number().int().positive(),
});

const UpdatePartBInputSchema = z.object({
  ewayBillId: z.string().uuid(),
  partB: EwayPartBSchema.partial(),
  expectedVersion: z.number().int().positive(),
});

const MarkGeneratedInputSchema = z.object({
  ewayBillId: z.string().uuid(),
  ewbNumber: z
    .string()
    .trim()
    .regex(/^\d{12}$/, 'E-Way Bill number must be exactly 12 digits'),
  generatedAtIso: z
    .string()
    .refine((val) => !Number.isNaN(Date.parse(val)), 'Invalid generatedAtIso timestamp'),
  expectedVersion: z.number().int().positive(),
});

const RecordExtensionInputSchema = z.object({
  ewayBillId: z.string().uuid(),
  newValidUntilIso: z
    .string()
    .refine((val) => !Number.isNaN(Date.parse(val)), 'Invalid newValidUntilIso timestamp')
    .optional(),
  distanceKm: z.number().int().min(0).max(4000).optional(),
  reason: z.string().trim().min(1, 'Extension reason is required').max(500),
  expectedVersion: z.number().int().positive(),
});

const CancelEwayBillInputSchema = z.object({
  ewayBillId: z.string().uuid(),
  reason: z.string().trim().min(1, 'Cancellation reason is required').max(500),
  expectedVersion: z.number().int().positive(),
});

const RecordBulkExportInputSchema = z.object({
  ewayBillIds: z.array(z.string().uuid()).min(1, 'Select at least one E-Way Bill'),
});

// =============================================================================
// Helpers
// =============================================================================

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

function hasPartATransportReadiness(partB?: Partial<EwayPartB>): boolean {
  if (!partB) return false;
  return Boolean(
    partB.vehicleNo?.trim() ||
      partB.transporterId?.trim() ||
      partB.transDocNo?.trim()
  );
}

function revalidateEwayPaths(clientId: string, ewayBillId?: string): void {
  try {
    revalidatePath(`/app/clients/${clientId}/eway`);
    if (ewayBillId) {
      revalidatePath(`/app/clients/${clientId}/eway/${ewayBillId}`);
    }
    revalidatePath('/app');
    revalidatePath('/portal');
  } catch {
    // Ignore revalidatePath failures outside Next.js request context (e.g. unit tests)
  }
}

async function insertSupabaseEvent(params: {
  firmId: string;
  clientId: string;
  ewayBillId: string;
  actorId: string | null;
  eventType: string;
  fromStatus: EwayStatus | null;
  toStatus: EwayStatus | null;
  payload: Record<string, unknown>;
}): Promise<void> {
  const supabase = await createServerClient();
  const { error } = await supabase.from('eway_events' as never).insert({
    firm_id: params.firmId,
    client_id: params.clientId,
    eway_bill_id: params.ewayBillId,
    actor_id: params.actorId,
    event_type: params.eventType,
    from_status: params.fromStatus,
    to_status: params.toStatus,
    payload: params.payload,
  } as never);

  if (error) {
    throw error;
  }
}

function buildDemoEvent(params: {
  firmId: string;
  clientId: string;
  ewayBillId: string;
  actorId: string | null;
  eventType: string;
  fromStatus: EwayStatus | null;
  toStatus: EwayStatus | null;
  payload: Record<string, unknown>;
}): EwayEventRecord {
  return {
    id: crypto.randomUUID(),
    firmId: params.firmId,
    clientId: params.clientId,
    ewayBillId: params.ewayBillId,
    actorId: params.actorId,
    eventType: params.eventType,
    fromStatus: params.fromStatus,
    toStatus: params.toStatus,
    payload: params.payload,
    createdAt: new Date().toISOString(),
  };
}

// =============================================================================
// Server Actions
// =============================================================================

export async function createEwayBillAction(
  rawInput: z.input<typeof CreateEwayBillInputSchema>
): Promise<EwayActionResponse<EwayBillRecord>> {
  try {
    await connection();
    const session = await requireFirmRole('staff');
    const parsed = CreateEwayBillInputSchema.safeParse(rawInput);

    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid E-Way Bill input',
      };
    }

    const { clientId, salesInvoiceId, partA, partB, distanceKm } = parsed.data;
    const initialPartB = partB ?? {};
    const resolvedDistance = distanceKm ?? initialPartB.transDistanceKm ?? null;
    const initialStatus: EwayStatus = hasPartATransportReadiness(initialPartB)
      ? 'ready'
      : 'draft';

    const nowIso = new Date().toISOString();
    const newId = crypto.randomUUID();
    const isDemo = checkIsDemoMode();

    const demoRecord: EwayBillRecord = {
      id: newId,
      firmId: session.firm.id,
      clientId,
      salesInvoiceId: salesInvoiceId ?? null,
      status: initialStatus,
      partA,
      partB: initialPartB,
      distanceKm: resolvedDistance,
      ewbNumber: null,
      generatedAt: null,
      validUntil: null,
      extensionCount: 0,
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const runInsert = async (): Promise<EwayBillRecord> => {
      const supabase = await createServerClient();
      const { data, error } = await supabase
        .from('eway_bills' as never)
        .insert({
          id: newId,
          firm_id: session.firm.id,
          client_id: clientId,
          sales_invoice_id: salesInvoiceId ?? null,
          status: initialStatus,
          part_a: partA,
          part_b: initialPartB,
          distance_km: resolvedDistance,
          version: 1,
          created_by: session.user.id,
          updated_by: session.user.id,
        } as never)
        .select('*')
        .single();

      if (error || !data) {
        throw error ?? new Error('Failed to create E-Way Bill');
      }

      await insertSupabaseEvent({
        firmId: session.firm.id,
        clientId,
        ewayBillId: newId,
        actorId: session.user.id,
        eventType: 'created',
        fromStatus: null,
        toStatus: initialStatus,
        payload: { salesInvoiceId: salesInvoiceId ?? null },
      });

      const row = data as unknown as {
        id: string;
        firm_id: string;
        client_id: string;
        sales_invoice_id: string | null;
        status: EwayStatus;
        part_a: Partial<EwayPartA>;
        part_b: Partial<EwayPartB>;
        distance_km: number | null;
        ewb_number: string | null;
        generated_at: string | null;
        valid_until: string | null;
        extension_count: number;
        version: number;
        created_at: string;
        updated_at: string;
      };

      return {
        id: row.id,
        firmId: row.firm_id,
        clientId: row.client_id,
        salesInvoiceId: row.sales_invoice_id ?? null,
        status: row.status,
        partA: row.part_a ?? {},
        partB: row.part_b ?? {},
        distanceKm: row.distance_km ?? null,
        ewbNumber: row.ewb_number ?? null,
        generatedAt: row.generated_at ?? null,
        validUntil: row.valid_until ?? null,
        extensionCount: Number(row.extension_count ?? 0),
        version: Number(row.version ?? 1),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    };

    let created: EwayBillRecord;
    if (isDemo) {
      created = await withDemoTimeout(
        runInsert(),
        () => {
          upsertDemoEwayBill(demoRecord);
          appendDemoEwayEvent(
            buildDemoEvent({
              firmId: session.firm.id,
              clientId,
              ewayBillId: newId,
              actorId: session.user.id,
              eventType: 'created',
              fromStatus: null,
              toStatus: initialStatus,
              payload: { salesInvoiceId: salesInvoiceId ?? null },
            })
          );
          return demoRecord;
        },
        1500
      );
      upsertDemoEwayBill(created);
    } else {
      created = await runInsert();
    }

    revalidateEwayPaths(clientId, created.id);
    return { success: true, data: created };
  } catch (err: unknown) {
    rethrowIfNextControlFlow(err);
    const message = err instanceof Error ? err.message : 'Failed to create E-Way Bill';
    return { success: false, error: message };
  }
}

export async function updateEwayPartAAction(
  rawInput: z.input<typeof UpdatePartAInputSchema>
): Promise<EwayActionResponse<EwayBillRecord>> {
  try {
    await connection();
    const session = await requireFirmRole('staff');
    const parsed = UpdatePartAInputSchema.safeParse(rawInput);

    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid Part A input',
      };
    }

    const { ewayBillId, partA, expectedVersion } = parsed.data;
    const existingWithEvents = await getEwayBillById(ewayBillId);

    if (!existingWithEvents) {
      return { success: false, error: 'E-Way Bill not found' };
    }

    const existing = existingWithEvents.bill;
    if (existing.version !== expectedVersion) {
      return {
        success: false,
        conflict: true,
        error: 'Version conflict: E-Way Bill was modified by another user. Please refresh.',
      };
    }

    const mergedPartA: Partial<EwayPartA> = { ...existing.partA, ...partA };
    const nextVersion = expectedVersion + 1;
    const nowIso = new Date().toISOString();
    const isDemo = checkIsDemoMode();

    const demoUpdated: EwayBillRecord = {
      ...existing,
      partA: mergedPartA,
      version: nextVersion,
      updatedAt: nowIso,
    };

    const runUpdate = async (): Promise<EwayBillRecord | null> => {
      const supabase = await createServerClient();
      const { data, error } = await supabase
        .from('eway_bills' as never)
        .update({
          part_a: mergedPartA,
          version: nextVersion,
          updated_by: session.user.id,
        } as never)
        .eq('id', ewayBillId)
        .eq('version', expectedVersion)
        .is('deleted_at', null)
        .select('*')
        .maybeSingle();

      if (error) {
        throw error;
      }

      if (!data) {
        return null;
      }

      await insertSupabaseEvent({
        firmId: existing.firmId,
        clientId: existing.clientId,
        ewayBillId,
        actorId: session.user.id,
        eventType: 'part_a_updated',
        fromStatus: existing.status,
        toStatus: existing.status,
        payload: { version: nextVersion },
      });

      return {
        ...demoUpdated,
        updatedAt: (data as unknown as { updated_at: string }).updated_at ?? nowIso,
      };
    };

    let updated: EwayBillRecord | null;
    if (isDemo && getDemoEwayBillById(ewayBillId)) {
      upsertDemoEwayBill(demoUpdated);
      appendDemoEwayEvent(
        buildDemoEvent({
          firmId: existing.firmId,
          clientId: existing.clientId,
          ewayBillId,
          actorId: session.user.id,
          eventType: 'part_a_updated',
          fromStatus: existing.status,
          toStatus: existing.status,
          payload: { version: nextVersion },
        })
      );
      updated = demoUpdated;
    } else if (isDemo) {
      updated = await withDemoTimeout(runUpdate(), () => {
        upsertDemoEwayBill(demoUpdated);
        appendDemoEwayEvent(
          buildDemoEvent({
            firmId: existing.firmId,
            clientId: existing.clientId,
            ewayBillId,
            actorId: session.user.id,
            eventType: 'part_a_updated',
            fromStatus: existing.status,
            toStatus: existing.status,
            payload: { version: nextVersion },
          })
        );
        return demoUpdated;
      }, 1500);
    } else {
      updated = await runUpdate();
    }

    if (!updated) {
      return {
        success: false,
        conflict: true,
        error: 'Version conflict: E-Way Bill was modified by another user. Please refresh.',
      };
    }

    revalidateEwayPaths(existing.clientId, ewayBillId);
    return { success: true, data: updated };
  } catch (err: unknown) {
    rethrowIfNextControlFlow(err);
    const message = err instanceof Error ? err.message : 'Failed to update Part A';
    return { success: false, error: message };
  }
}

export async function updateEwayPartBAction(
  rawInput: z.input<typeof UpdatePartBInputSchema>
): Promise<EwayActionResponse<EwayBillRecord>> {
  try {
    await connection();
    const parsed = UpdatePartBInputSchema.safeParse(rawInput);

    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid Part B input',
      };
    }

    const { ewayBillId, partB, expectedVersion } = parsed.data;
    const existingWithEvents = await getEwayBillById(ewayBillId);

    if (!existingWithEvents) {
      return { success: false, error: 'E-Way Bill not found' };
    }

    const existing = existingWithEvents.bill;

    // Allow firm admin/staff AND client_owner; strictly block firm 'intake' role
    const session = await requireClientAccess(existing.clientId);
    if (session.firm && session.firm.role === 'intake') {
      return { success: false, error: 'Intake role cannot modify E-Way Bills' };
    }

    if (existing.version !== expectedVersion) {
      return {
        success: false,
        conflict: true,
        error: 'Version conflict: E-Way Bill was modified by another user. Please refresh.',
      };
    }

    const mergedPartB: Partial<EwayPartB> = { ...existing.partB, ...partB };
    const nextDistanceKm =
      partB.transDistanceKm !== undefined
        ? partB.transDistanceKm
        : existing.distanceKm;

    let nextStatus: EwayStatus = existing.status;
    if (
      existing.status === 'needs_eway' ||
      existing.status === 'draft' ||
      existing.status === 'ready'
    ) {
      nextStatus = hasPartATransportReadiness(mergedPartB) ? 'ready' : 'draft';
    }

    const nextVersion = expectedVersion + 1;
    const nowIso = new Date().toISOString();
    const isDemo = checkIsDemoMode();

    const demoUpdated: EwayBillRecord = {
      ...existing,
      partB: mergedPartB,
      distanceKm: nextDistanceKm,
      status: nextStatus,
      version: nextVersion,
      updatedAt: nowIso,
    };

    const runUpdate = async (): Promise<EwayBillRecord | null> => {
      const supabase = await createServerClient();
      const { data, error } = await supabase
        .from('eway_bills' as never)
        .update({
          part_b: mergedPartB,
          distance_km: nextDistanceKm,
          status: nextStatus,
          version: nextVersion,
          updated_by: session.user.id,
        } as never)
        .eq('id', ewayBillId)
        .eq('version', expectedVersion)
        .is('deleted_at', null)
        .select('*')
        .maybeSingle();

      if (error) {
        throw error;
      }

      if (!data) {
        return null;
      }

      await insertSupabaseEvent({
        firmId: existing.firmId,
        clientId: existing.clientId,
        ewayBillId,
        actorId: session.user.id,
        eventType: 'part_b_updated',
        fromStatus: existing.status,
        toStatus: nextStatus,
        payload: {
          version: nextVersion,
          distanceKm: nextDistanceKm,
        },
      });

      return {
        ...demoUpdated,
        updatedAt: (data as unknown as { updated_at: string }).updated_at ?? nowIso,
      };
    };

    let updated: EwayBillRecord | null;
    if (isDemo && getDemoEwayBillById(ewayBillId)) {
      upsertDemoEwayBill(demoUpdated);
      appendDemoEwayEvent(
        buildDemoEvent({
          firmId: existing.firmId,
          clientId: existing.clientId,
          ewayBillId,
          actorId: session.user.id,
          eventType: 'part_b_updated',
          fromStatus: existing.status,
          toStatus: nextStatus,
          payload: {
            version: nextVersion,
            distanceKm: nextDistanceKm,
          },
        })
      );
      updated = demoUpdated;
    } else if (isDemo) {
      updated = await withDemoTimeout(runUpdate(), () => {
        upsertDemoEwayBill(demoUpdated);
        appendDemoEwayEvent(
          buildDemoEvent({
            firmId: existing.firmId,
            clientId: existing.clientId,
            ewayBillId,
            actorId: session.user.id,
            eventType: 'part_b_updated',
            fromStatus: existing.status,
            toStatus: nextStatus,
            payload: {
              version: nextVersion,
              distanceKm: nextDistanceKm,
            },
          })
        );
        return demoUpdated;
      }, 1500);
    } else {
      updated = await runUpdate();
    }

    if (!updated) {
      return {
        success: false,
        conflict: true,
        error: 'Version conflict: E-Way Bill was modified by another user. Please refresh.',
      };
    }

    revalidateEwayPaths(existing.clientId, ewayBillId);
    return { success: true, data: updated };
  } catch (err: unknown) {
    rethrowIfNextControlFlow(err);
    const message = err instanceof Error ? err.message : 'Failed to update Part B';
    return { success: false, error: message };
  }
}

export async function markEwayGeneratedAction(
  rawInput: z.input<typeof MarkGeneratedInputSchema>
): Promise<EwayActionResponse<EwayBillRecord>> {
  try {
    await connection();
    const session = await requireFirmRole('staff');
    const parsed = MarkGeneratedInputSchema.safeParse(rawInput);

    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid EWB generation details',
      };
    }

    const { ewayBillId, ewbNumber, generatedAtIso, expectedVersion } = parsed.data;
    const existingWithEvents = await getEwayBillById(ewayBillId);

    if (!existingWithEvents) {
      return { success: false, error: 'E-Way Bill not found' };
    }

    const existing = existingWithEvents.bill;
    if (existing.version !== expectedVersion) {
      return {
        success: false,
        conflict: true,
        error: 'Version conflict: E-Way Bill was modified by another user. Please refresh.',
      };
    }

    const distanceKm = existing.distanceKm ?? existing.partB.transDistanceKm ?? 0;
    const vehicleType = existing.partB.vehicleType ?? 'R';
    const validity = calculateEwayValidity({
      generatedAt: generatedAtIso,
      distanceKm,
      vehicleType,
    });

    const nextVersion = expectedVersion + 1;
    const nowIso = new Date().toISOString();
    const isDemo = checkIsDemoMode();

    const demoUpdated: EwayBillRecord = {
      ...existing,
      status: 'generated',
      ewbNumber,
      generatedAt: generatedAtIso,
      validUntil: validity.validUntilIso,
      version: nextVersion,
      updatedAt: nowIso,
    };

    const eventPayload = {
      ewbNumber,
      generatedAtIso,
      validUntilIso: validity.validUntilIso,
      validityDays: validity.validityDays,
      version: nextVersion,
    };

    const runUpdate = async (): Promise<EwayBillRecord | null> => {
      const supabase = await createServerClient();
      const { data, error } = await supabase
        .from('eway_bills' as never)
        .update({
          status: 'generated',
          ewb_number: ewbNumber,
          generated_at: generatedAtIso,
          valid_until: validity.validUntilIso,
          version: nextVersion,
          updated_by: session.user.id,
        } as never)
        .eq('id', ewayBillId)
        .eq('version', expectedVersion)
        .is('deleted_at', null)
        .select('*')
        .maybeSingle();

      if (error) {
        throw error;
      }

      if (!data) {
        return null;
      }

      await insertSupabaseEvent({
        firmId: existing.firmId,
        clientId: existing.clientId,
        ewayBillId,
        actorId: session.user.id,
        eventType: 'generated',
        fromStatus: existing.status,
        toStatus: 'generated',
        payload: eventPayload,
      });

      return {
        ...demoUpdated,
        updatedAt: (data as unknown as { updated_at: string }).updated_at ?? nowIso,
      };
    };

    let updated: EwayBillRecord | null;
    if (isDemo && getDemoEwayBillById(ewayBillId)) {
      upsertDemoEwayBill(demoUpdated);
      appendDemoEwayEvent(
        buildDemoEvent({
          firmId: existing.firmId,
          clientId: existing.clientId,
          ewayBillId,
          actorId: session.user.id,
          eventType: 'generated',
          fromStatus: existing.status,
          toStatus: 'generated',
          payload: eventPayload,
        })
      );
      updated = demoUpdated;
    } else if (isDemo) {
      updated = await withDemoTimeout(runUpdate(), () => {
        upsertDemoEwayBill(demoUpdated);
        appendDemoEwayEvent(
          buildDemoEvent({
            firmId: existing.firmId,
            clientId: existing.clientId,
            ewayBillId,
            actorId: session.user.id,
            eventType: 'generated',
            fromStatus: existing.status,
            toStatus: 'generated',
            payload: eventPayload,
          })
        );
        return demoUpdated;
      }, 1500);
    } else {
      updated = await runUpdate();
    }

    if (!updated) {
      return {
        success: false,
        conflict: true,
        error: 'Version conflict: E-Way Bill was modified by another user. Please refresh.',
      };
    }

    revalidateEwayPaths(existing.clientId, ewayBillId);
    return { success: true, data: updated };
  } catch (err: unknown) {
    rethrowIfNextControlFlow(err);
    const message = err instanceof Error ? err.message : 'Failed to mark E-Way Bill generated';
    return { success: false, error: message };
  }
}

export async function recordEwayExtensionAction(
  rawInput: z.input<typeof RecordExtensionInputSchema>
): Promise<EwayActionResponse<EwayBillRecord>> {
  try {
    await connection();
    const session = await requireFirmRole('staff');
    const parsed = RecordExtensionInputSchema.safeParse(rawInput);

    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid extension input',
      };
    }

    const { ewayBillId, newValidUntilIso, distanceKm, reason, expectedVersion } =
      parsed.data;
    const existingWithEvents = await getEwayBillById(ewayBillId);

    if (!existingWithEvents) {
      return { success: false, error: 'E-Way Bill not found' };
    }

    const existing = existingWithEvents.bill;
    if (!existing.validUntil) {
      return {
        success: false,
        error: 'Cannot extend an E-Way Bill without an existing validity timestamp',
      };
    }

    if (existing.version !== expectedVersion) {
      return {
        success: false,
        conflict: true,
        error: 'Version conflict: E-Way Bill was modified by another user. Please refresh.',
      };
    }

    const windowCheck = checkExtensionWindow({ validUntil: existing.validUntil });
    if (!windowCheck.canExtend) {
      return {
        success: false,
        error:
          windowCheck.status === 'too_early'
            ? `Extension window is not open yet (opens at ${windowCheck.windowOpensAtIso})`
            : `Extension window has closed (closed at ${windowCheck.windowClosesAtIso})`,
      };
    }

    const effectiveDistance =
      distanceKm ?? existing.distanceKm ?? existing.partB.transDistanceKm ?? 0;
    const vehicleType = existing.partB.vehicleType ?? 'R';
    const computedValidUntil =
      newValidUntilIso ??
      calculateEwayValidity({
        generatedAt: new Date().toISOString(),
        distanceKm: effectiveDistance,
        vehicleType,
      }).validUntilIso;

    const nextExtensionCount = existing.extensionCount + 1;
    const nextVersion = expectedVersion + 1;
    const nowIso = new Date().toISOString();
    const isDemo = checkIsDemoMode();

    const demoUpdated: EwayBillRecord = {
      ...existing,
      status: 'generated',
      distanceKm: effectiveDistance,
      validUntil: computedValidUntil,
      extensionCount: nextExtensionCount,
      version: nextVersion,
      updatedAt: nowIso,
    };

    const eventPayload = {
      previousValidUntil: existing.validUntil,
      newValidUntil: computedValidUntil,
      distanceKm: effectiveDistance,
      reason,
      extensionCount: nextExtensionCount,
      version: nextVersion,
    };

    const runUpdate = async (): Promise<EwayBillRecord | null> => {
      const supabase = await createServerClient();
      const { data, error } = await supabase
        .from('eway_bills' as never)
        .update({
          status: 'generated',
          distance_km: effectiveDistance,
          valid_until: computedValidUntil,
          extension_count: nextExtensionCount,
          version: nextVersion,
          updated_by: session.user.id,
        } as never)
        .eq('id', ewayBillId)
        .eq('version', expectedVersion)
        .is('deleted_at', null)
        .select('*')
        .maybeSingle();

      if (error) {
        throw error;
      }

      if (!data) {
        return null;
      }

      await insertSupabaseEvent({
        firmId: existing.firmId,
        clientId: existing.clientId,
        ewayBillId,
        actorId: session.user.id,
        eventType: 'extended',
        fromStatus: existing.status,
        toStatus: 'generated',
        payload: eventPayload,
      });

      return {
        ...demoUpdated,
        updatedAt: (data as unknown as { updated_at: string }).updated_at ?? nowIso,
      };
    };

    let updated: EwayBillRecord | null;
    if (isDemo && getDemoEwayBillById(ewayBillId)) {
      upsertDemoEwayBill(demoUpdated);
      appendDemoEwayEvent(
        buildDemoEvent({
          firmId: existing.firmId,
          clientId: existing.clientId,
          ewayBillId,
          actorId: session.user.id,
          eventType: 'extended',
          fromStatus: existing.status,
          toStatus: 'generated',
          payload: eventPayload,
        })
      );
      updated = demoUpdated;
    } else if (isDemo) {
      updated = await withDemoTimeout(runUpdate(), () => {
        upsertDemoEwayBill(demoUpdated);
        appendDemoEwayEvent(
          buildDemoEvent({
            firmId: existing.firmId,
            clientId: existing.clientId,
            ewayBillId,
            actorId: session.user.id,
            eventType: 'extended',
            fromStatus: existing.status,
            toStatus: 'generated',
            payload: eventPayload,
          })
        );
        return demoUpdated;
      }, 1500);
    } else {
      updated = await runUpdate();
    }

    if (!updated) {
      return {
        success: false,
        conflict: true,
        error: 'Version conflict: E-Way Bill was modified by another user. Please refresh.',
      };
    }

    revalidateEwayPaths(existing.clientId, ewayBillId);
    return { success: true, data: updated };
  } catch (err: unknown) {
    rethrowIfNextControlFlow(err);
    const message = err instanceof Error ? err.message : 'Failed to extend E-Way Bill';
    return { success: false, error: message };
  }
}

export async function cancelEwayBillAction(
  rawInput: z.input<typeof CancelEwayBillInputSchema>
): Promise<EwayActionResponse<EwayBillRecord>> {
  try {
    await connection();
    const session = await requireFirmRole('staff');
    const parsed = CancelEwayBillInputSchema.safeParse(rawInput);

    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid cancellation input',
      };
    }

    const { ewayBillId, reason, expectedVersion } = parsed.data;
    const existingWithEvents = await getEwayBillById(ewayBillId);

    if (!existingWithEvents) {
      return { success: false, error: 'E-Way Bill not found' };
    }

    const existing = existingWithEvents.bill;
    if (existing.version !== expectedVersion) {
      return {
        success: false,
        conflict: true,
        error: 'Version conflict: E-Way Bill was modified by another user. Please refresh.',
      };
    }

    const nextVersion = expectedVersion + 1;
    const nowIso = new Date().toISOString();
    const isDemo = checkIsDemoMode();

    const demoUpdated: EwayBillRecord = {
      ...existing,
      status: 'cancelled',
      version: nextVersion,
      updatedAt: nowIso,
    };

    const runUpdate = async (): Promise<EwayBillRecord | null> => {
      const supabase = await createServerClient();
      const { data, error } = await supabase
        .from('eway_bills' as never)
        .update({
          status: 'cancelled',
          version: nextVersion,
          updated_by: session.user.id,
        } as never)
        .eq('id', ewayBillId)
        .eq('version', expectedVersion)
        .is('deleted_at', null)
        .select('*')
        .maybeSingle();

      if (error) {
        throw error;
      }

      if (!data) {
        return null;
      }

      await insertSupabaseEvent({
        firmId: existing.firmId,
        clientId: existing.clientId,
        ewayBillId,
        actorId: session.user.id,
        eventType: 'cancelled',
        fromStatus: existing.status,
        toStatus: 'cancelled',
        payload: { reason, version: nextVersion },
      });

      return {
        ...demoUpdated,
        updatedAt: (data as unknown as { updated_at: string }).updated_at ?? nowIso,
      };
    };

    let updated: EwayBillRecord | null;
    if (isDemo && getDemoEwayBillById(ewayBillId)) {
      upsertDemoEwayBill(demoUpdated);
      appendDemoEwayEvent(
        buildDemoEvent({
          firmId: existing.firmId,
          clientId: existing.clientId,
          ewayBillId,
          actorId: session.user.id,
          eventType: 'cancelled',
          fromStatus: existing.status,
          toStatus: 'cancelled',
          payload: { reason, version: nextVersion },
        })
      );
      updated = demoUpdated;
    } else if (isDemo) {
      updated = await withDemoTimeout(runUpdate(), () => {
        upsertDemoEwayBill(demoUpdated);
        appendDemoEwayEvent(
          buildDemoEvent({
            firmId: existing.firmId,
            clientId: existing.clientId,
            ewayBillId,
            actorId: session.user.id,
            eventType: 'cancelled',
            fromStatus: existing.status,
            toStatus: 'cancelled',
            payload: { reason, version: nextVersion },
          })
        );
        return demoUpdated;
      }, 1500);
    } else {
      updated = await runUpdate();
    }

    if (!updated) {
      return {
        success: false,
        conflict: true,
        error: 'Version conflict: E-Way Bill was modified by another user. Please refresh.',
      };
    }

    revalidateEwayPaths(existing.clientId, ewayBillId);
    return { success: true, data: updated };
  } catch (err: unknown) {
    rethrowIfNextControlFlow(err);
    const message = err instanceof Error ? err.message : 'Failed to cancel E-Way Bill';
    return { success: false, error: message };
  }
}

export async function recordBulkExportAction(
  rawInput: z.input<typeof RecordBulkExportInputSchema>
): Promise<EwayActionResponse<{ exportedCount: number }>> {
  try {
    await connection();
    const session = await requireFirmRole('staff');
    const parsed = RecordBulkExportInputSchema.safeParse(rawInput);

    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid bulk export input',
      };
    }

    const { ewayBillIds } = parsed.data;
    const isDemo = checkIsDemoMode();
    let exportedCount = 0;

    for (const ewayBillId of ewayBillIds) {
      const record = await getEwayBillById(ewayBillId);
      if (!record) {
        continue;
      }

      const { bill } = record;
      const payload = { batchSize: ewayBillIds.length };

      if (isDemo && getDemoEwayBillById(ewayBillId)) {
        appendDemoEwayEvent(
          buildDemoEvent({
            firmId: bill.firmId,
            clientId: bill.clientId,
            ewayBillId,
            actorId: session.user.id,
            eventType: 'bulk_exported',
            fromStatus: bill.status,
            toStatus: bill.status,
            payload,
          })
        );
        exportedCount += 1;
      } else if (isDemo) {
        await withDemoTimeout(
          insertSupabaseEvent({
            firmId: bill.firmId,
            clientId: bill.clientId,
            ewayBillId,
            actorId: session.user.id,
            eventType: 'bulk_exported',
            fromStatus: bill.status,
            toStatus: bill.status,
            payload,
          }),
          () => {
            appendDemoEwayEvent(
              buildDemoEvent({
                firmId: bill.firmId,
                clientId: bill.clientId,
                ewayBillId,
                actorId: session.user.id,
                eventType: 'bulk_exported',
                fromStatus: bill.status,
                toStatus: bill.status,
                payload,
              })
            );
          },
          1500
        );
        exportedCount += 1;
      } else {
        await insertSupabaseEvent({
          firmId: bill.firmId,
          clientId: bill.clientId,
          ewayBillId,
          actorId: session.user.id,
          eventType: 'bulk_exported',
          fromStatus: bill.status,
          toStatus: bill.status,
          payload,
        });
        exportedCount += 1;
      }
    }

    return { success: true, data: { exportedCount } };
  } catch (err: unknown) {
    rethrowIfNextControlFlow(err);
    const message = err instanceof Error ? err.message : 'Failed to record bulk export';
    return { success: false, error: message };
  }
}
