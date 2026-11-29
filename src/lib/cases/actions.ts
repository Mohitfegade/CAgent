'use server';

import { createHash } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { createServerClient } from '@/lib/supabase/server';
import { requireFirmRole } from '@/lib/auth/roles';
import { renderCaseReminderDraft } from './templates';
import { verifyDraftText } from './verify-text';
import type {
  CaseLanguage,
  CaseTemplateContext,
  CaseTemplateInvoice,
  DraftActionItem,
} from './types';
import type { Database } from '@/lib/database.types';

export interface ActionResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  return fallback;
}

interface CaseItemQueryRow {
  id: string;
  invoice_id: string | null;
  result_id: string | null;
  invoices: {
    invoice_no: string | null;
    invoice_date: string | null;
    taxable_value: number | string | null;
    cgst: number | string | null;
    sgst: number | string | null;
    igst: number | string | null;
  } | null;
  reconciliation_results: {
    match_pass: string | null;
    itc_at_risk: number | string | null;
  } | null;
}

interface CaseQueryRow {
  id: string;
  firm_id: string;
  client_id: string;
  supplier_id: string;
  period_fp: string;
  total_itc_at_risk: number | string | null;
  clients: { name: string; gstin: string } | null;
  suppliers: { name: string; gstin: string } | null;
}

/**
 * Opens supplier cases for all unresolved discrepancies (missing_in_2b, mismatch)
 * from a reconciliation run.
 */
export async function openCasesFromRun(runId: string): Promise<ActionResponse<{ openedCasesCount: number }>> {
  try {
    const supabase = await createServerClient<Database>();
    await requireFirmRole('staff');

    const { data, error } = await supabase.rpc('open_cases_from_run', {
      p_run_id: runId,
    });

    if (error) {
      console.error('[cases/actions] open_cases_from_run error:', error.message);
      return { success: false, error: error.message };
    }

    const payload = data as { opened_cases_count?: number } | null;
    const openedCount = payload?.opened_cases_count ?? 0;

    revalidatePath('/app/cases');
    revalidatePath('/app/clients', 'layout');

    return {
      success: true,
      data: { openedCasesCount: openedCount },
    };
  } catch (err: unknown) {
    const message = getErrorMessage(err, 'Failed to open cases from run.');
    console.error('[cases/actions] openCasesFromRun error:', message);
    return { success: false, error: message };
  }
}

/**
 * Generates a deterministic reminder draft in the chosen language,
 * performs regex/grounding verification, and writes it to `draft_actions` with SHA-256 hash.
 */
export async function generateDraft(
  caseId: string,
  language: CaseLanguage
): Promise<ActionResponse<DraftActionItem>> {
  try {
    const supabase = await createServerClient<Database>();
    await requireFirmRole('staff');

    // 1. Fetch case, client, supplier info
    const { data: caseRow, error: caseErr } = await supabase
      .from('cases')
      .select(
        `
        id,
        firm_id,
        client_id,
        supplier_id,
        period_fp,
        total_itc_at_risk,
        clients ( name, gstin ),
        suppliers ( name, gstin )
      `
      )
      .eq('id', caseId)
      .is('deleted_at', null)
      .single();

    if (caseErr || !caseRow) {
      return { success: false, error: caseErr?.message || 'Case not found.' };
    }

    // 2. Fetch items with invoice details
    const { data: items, error: itemsErr } = await supabase
      .from('case_items')
      .select(
        `
        id,
        invoice_id,
        result_id,
        invoices (
          invoice_no,
          invoice_date,
          taxable_value,
          cgst,
          sgst,
          igst
        ),
        reconciliation_results (
          match_pass,
          itc_at_risk
        )
      `
      )
      .eq('case_id', caseId);

    if (itemsErr) {
      return { success: false, error: itemsErr.message };
    }

    const typedItems = (items || []) as unknown as CaseItemQueryRow[];
    const templateInvoices: CaseTemplateInvoice[] = typedItems.map((item) => {
      const inv = item.invoices;
      const res = item.reconciliation_results;
      const tax = inv ? Number(inv.cgst || 0) + Number(inv.sgst || 0) + Number(inv.igst || 0) : 0;
      const discType =
        res?.match_pass === 'mismatch' ? 'tax_mismatch' : 'missing_in_2b';

      return {
        invoiceNumber: inv?.invoice_no || 'UNKNOWN',
        invoiceDate: inv?.invoice_date || '2026-10-01',
        taxableAmount: inv?.taxable_value != null ? Number(inv.taxable_value) : 0,
        taxAmount: tax,
        discrepancyType: discType,
        differenceAmount: res?.itc_at_risk != null ? Number(res.itc_at_risk) : undefined,
      };
    });

    const rawCase = caseRow as unknown as CaseQueryRow;
    const context: CaseTemplateContext = {
      supplierName: rawCase.suppliers?.name || 'Valued Supplier',
      supplierGstin: rawCase.suppliers?.gstin || '',
      clientName: rawCase.clients?.name || 'Taxpayer',
      clientGstin: rawCase.clients?.gstin || '',
      periodFp: rawCase.period_fp,
      totalItcAtRisk: Number(rawCase.total_itc_at_risk || 0),
      invoices: templateInvoices,
    };

    // 3. Render deterministic draft
    const body = renderCaseReminderDraft(language, context);

    // 4. Grounding & Anti-Hallucination verification
    const verification = verifyDraftText(body, context);
    if (!verification.valid) {
      return {
        success: false,
        error: `Draft verification failed: ${verification.errors.join('; ')}`,
      };
    }

    // 5. Compute SHA-256 Canonical Hash
    const canonicalPayload = `${caseId}:${language}:${body}`;
    const payloadHash = createHash('sha256').update(canonicalPayload, 'utf8').digest('hex');

    // 6. Insert draft row
    const { data: draftRow, error: draftErr } = await supabase
      .from('draft_actions')
      .insert({
        case_id: caseId,
        language,
        body,
        payload_hash: payloadHash,
        status: 'draft_requires_approval',
      })
      .select('*')
      .single();

    if (draftErr) {
      return { success: false, error: draftErr.message };
    }

    // 7. Log append-only code event
    await supabase.from('case_events').insert({
      case_id: caseId,
      actor_kind: 'code',
      action: 'draft_generated',
      detail: {
        language,
        draft_id: draftRow.id,
        payload_hash: payloadHash,
      },
    });

    revalidatePath(`/app/clients/${rawCase.client_id}/cases/${caseId}`);

    return {
      success: true,
      data: {
        id: draftRow.id,
        caseId: draftRow.case_id,
        language: draftRow.language as CaseLanguage,
        body: draftRow.body,
        payloadHash: draftRow.payload_hash,
        status: draftRow.status,
        createdBy: draftRow.created_by,
        approvedBy: draftRow.approved_by,
        approvedAt: draftRow.approved_at,
        createdAt: draftRow.created_at,
        updatedAt: draftRow.updated_at,
      },
    };
  } catch (err: unknown) {
    const message = getErrorMessage(err, 'Failed to generate draft.');
    console.error('[cases/actions] generateDraft error:', message);
    return { success: false, error: message };
  }
}

/**
 * Human accountant approves a reminder draft before sending.
 * Requires cryptographic verification of payload_hash.
 */
export async function approveDraft(
  draftId: string,
  expectedHash: string
): Promise<ActionResponse<{ status: string }>> {
  try {
    const supabase = await createServerClient<Database>();
    await requireFirmRole('staff');

    const { data, error } = await supabase.rpc('approve_draft', {
      p_draft_id: draftId,
      p_expected_hash: expectedHash,
    });

    if (error) {
      console.error('[cases/actions] approve_draft error:', error.message);
      return { success: false, error: error.message };
    }

    const payload = data as { status?: string } | null;

    revalidatePath('/app/cases');
    revalidatePath('/app/clients', 'layout');

    return {
      success: true,
      data: { status: payload?.status || 'approved' },
    };
  } catch (err: unknown) {
    const message = getErrorMessage(err, 'Failed to approve draft.');
    console.error('[cases/actions] approveDraft error:', message);
    return { success: false, error: message };
  }
}

/**
 * Human marks a previously approved draft as sent (e.g. after sending via WhatsApp).
 * Transitions case to 'awaiting_supplier' with next_action_at = now + 3 days.
 */
export async function markSent(
  draftId: string
): Promise<ActionResponse<{ status: string; nextActionAt: string }>> {
  try {
    const supabase = await createServerClient<Database>();
    await requireFirmRole('staff');

    const { data, error } = await supabase.rpc('mark_sent', {
      p_draft_id: draftId,
    });

    if (error) {
      console.error('[cases/actions] mark_sent error:', error.message);
      return { success: false, error: error.message };
    }

    const payload = data as { status?: string; next_action_at?: string } | null;

    revalidatePath('/app/cases');
    revalidatePath('/app/clients', 'layout');

    return {
      success: true,
      data: {
        status: payload?.status || 'sent_marked',
        nextActionAt: payload?.next_action_at || '',
      },
    };
  } catch (err: unknown) {
    const message = getErrorMessage(err, 'Failed to mark draft sent.');
    console.error('[cases/actions] markSent error:', message);
    return { success: false, error: message };
  }
}

/**
 * Closes an open or awaiting_supplier case to 'resolved'.
 */
export async function closeCase(
  caseId: string,
  note?: string
): Promise<ActionResponse<{ status: string }>> {
  try {
    const supabase = await createServerClient<Database>();
    await requireFirmRole('staff');

    const { data, error } = await supabase.rpc('close_case', {
      p_case_id: caseId,
      p_note: note || null,
    });

    if (error) {
      console.error('[cases/actions] close_case error:', error.message);
      return { success: false, error: error.message };
    }

    const payload = data as { status?: string } | null;

    revalidatePath('/app/cases');
    revalidatePath('/app/clients', 'layout');

    return {
      success: true,
      data: { status: payload?.status || 'resolved' },
    };
  } catch (err: unknown) {
    const message = getErrorMessage(err, 'Failed to close case.');
    console.error('[cases/actions] closeCase error:', message);
    return { success: false, error: message };
  }
}

/**
 * Marks an unresolvable discrepancy as 'abandoned'.
 */
export async function abandonCase(
  caseId: string,
  note?: string
): Promise<ActionResponse<{ status: string }>> {
  try {
    const supabase = await createServerClient<Database>();
    await requireFirmRole('staff');

    // Update case state
    const { error: updErr } = await supabase
      .from('cases')
      .update({
        state: 'abandoned',
        closed_at: new Date().toISOString(),
        close_note: note || 'Abandoned by staff',
        next_action_at: null,
      })
      .eq('id', caseId);

    if (updErr) {
      return { success: false, error: updErr.message };
    }

    // Log append-only event
    await supabase.from('case_events').insert({
      case_id: caseId,
      actor_kind: 'human',
      action: 'case_abandoned',
      detail: { note: note || null },
    });

    revalidatePath('/app/cases');
    revalidatePath('/app/clients', 'layout');

    return {
      success: true,
      data: { status: 'abandoned' },
    };
  } catch (err: unknown) {
    const message = getErrorMessage(err, 'Failed to abandon case.');
    console.error('[cases/actions] abandonCase error:', message);
    return { success: false, error: message };
  }
}

/**
 * Appends a human note into the immutable case_events timeline.
 */
export async function addCaseNote(
  caseId: string,
  note: string
): Promise<ActionResponse<{ success: boolean }>> {
  try {
    const supabase = await createServerClient<Database>();
    await requireFirmRole('staff');

    if (!note || !note.trim()) {
      return { success: false, error: 'Note cannot be empty.' };
    }

    const { error } = await supabase.from('case_events').insert({
      case_id: caseId,
      actor_kind: 'human',
      action: 'note_added',
      detail: { note: note.trim() },
    });

    if (error) {
      return { success: false, error: error.message };
    }

    revalidatePath('/app/cases');
    revalidatePath('/app/clients', 'layout');

    return { success: true };
  } catch (err: unknown) {
    const message = getErrorMessage(err, 'Failed to add case note.');
    console.error('[cases/actions] addCaseNote error:', message);
    return { success: false, error: message };
  }
}
