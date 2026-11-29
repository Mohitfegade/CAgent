'use server';

import { revalidatePath } from 'next/cache';
import { createServerClient } from '@/lib/supabase/server';
import type { Database } from '@/lib/database.types';
import { checkIsDemoMode } from '@/lib/env';
import { requireFirmRole } from '@/lib/auth/roles';

export interface IntakeActionResult {
  success: boolean;
  error?: string;
}

/**
 * Marks a document as "Looks Complete", confirming it is ready for the standard OCR/extraction pipeline.
 */
export async function markLooksCompleteAction(documentId: string): Promise<IntakeActionResult> {
  await requireFirmRole('intake');

  if (checkIsDemoMode()) {
    revalidatePath('/app/intake');
    return { success: true };
  }

  try {
    const supabase = await createServerClient<Database>();
    const { error } = await supabase
      .from('documents')
      .update({
        status: 'queued',
        updated_at: new Date().toISOString(),
      })
      .eq('id', documentId);

    if (error) {
      return { success: false, error: error.message };
    }

    revalidatePath('/app/intake');
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to update document' };
  }
}

/**
 * Requests the client owner to resend a clearer photo or bill scan, recording a communication note.
 */
export async function requestResendAction(
  documentId: string,
  note: string
): Promise<IntakeActionResult> {
  await requireFirmRole('intake');

  if (!note || !note.trim()) {
    return { success: false, error: 'A note explaining why the document needs resending is required.' };
  }

  if (checkIsDemoMode()) {
    revalidatePath('/app/intake');
    return { success: true };
  }

  try {
    const supabase = await createServerClient<Database>();
    const { error } = await supabase
      .from('documents')
      .update({
        status: 'needs_review',
        owner_note: note.trim(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', documentId);

    if (error) {
      return { success: false, error: error.message };
    }

    revalidatePath('/app/intake');
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to request resend' };
  }
}
