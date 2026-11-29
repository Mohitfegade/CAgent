'use server';

import { revalidatePath } from 'next/cache';
import { createServerClient } from '@/lib/supabase/server';
import { requirePlatformAdmin } from '@/lib/auth/roles';
import { clearRulesCache } from './lookup';
import type { Database } from '@/lib/database.types';
import { z } from 'zod';

const addRuleParamSchema = z.object({
  key: z.string().min(1, 'Key is required').regex(/^[a-z0-9_]+$/, 'Key must be snake_case'),
  value: z.string().min(1, 'Value JSON is required'),
  effective_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Effective from must be YYYY-MM-DD'),
  effective_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Effective to must be YYYY-MM-DD').nullable().optional(),
  source_ref: z.string().min(1, 'Source reference is required'),
  citation: z.string().min(1, 'Statutory citation is required'),
  description: z.string().min(1, 'Description is required'),
});

const addRateRuleSchema = z.object({
  hsn_prefix: z.string().regex(/^[0-9]{2,8}$/, 'HSN prefix must be 2 to 8 digits'),
  description_pattern: z.string().nullable().optional(),
  rate: z.number().min(0).max(100, 'Rate must be between 0 and 100'),
  effective_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Effective from must be YYYY-MM-DD'),
  effective_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Effective to must be YYYY-MM-DD').nullable().optional(),
  rule_key: z.string().nullable().optional(),
  source_ref: z.string().min(1, 'Source reference is required'),
  citation: z.string().min(1, 'Statutory citation is required'),
  description: z.string().min(1, 'Description is required'),
  notes: z.string().nullable().optional(),
});

export async function addRuleParamVersion(rawInput: z.infer<typeof addRuleParamSchema>) {
  await requirePlatformAdmin();
  const parsed = addRuleParamSchema.parse(rawInput);

  let jsonValue: unknown;
  try {
    jsonValue = JSON.parse(parsed.value);
  } catch {
    return { success: false, error: 'Value must be valid JSON (or a valid JSON number/string/object).' };
  }

  const supabase = await createServerClient<Database>();
  const { error } = await supabase.from('rule_params').insert({
    key: parsed.key,
    value: jsonValue as Database['public']['Tables']['rule_params']['Insert']['value'],
    effective_from: parsed.effective_from,
    effective_to: parsed.effective_to || null,
    source_ref: parsed.source_ref,
    citation: parsed.citation,
    description: parsed.description,
    verified_by_ca: false, // Invariant: starts unverified until explicit CA review
  });

  if (error) {
    if (error.code === '23505') {
      return { success: false, error: 'A rule version with this key and effective_from already exists.' };
    }
    return { success: false, error: error.message };
  }

  clearRulesCache();
  revalidatePath('/app/admin/rules');
  return { success: true };
}

export async function addRateRuleVersion(rawInput: z.infer<typeof addRateRuleSchema>) {
  await requirePlatformAdmin();
  const parsed = addRateRuleSchema.parse(rawInput);

  const supabase = await createServerClient<Database>();
  const { error } = await supabase.from('gst_rate_rules').insert({
    hsn_prefix: parsed.hsn_prefix,
    description_pattern: parsed.description_pattern || null,
    rate: parsed.rate,
    effective_from: parsed.effective_from,
    effective_to: parsed.effective_to || null,
    rule_key: parsed.rule_key || null,
    source_ref: parsed.source_ref,
    citation: parsed.citation,
    description: parsed.description,
    notes: parsed.notes || null,
    verified_by_ca: false, // Invariant: starts unverified until explicit CA review
  });

  if (error) {
    return { success: false, error: error.message };
  }

  clearRulesCache();
  revalidatePath('/app/admin/rules');
  return { success: true };
}
