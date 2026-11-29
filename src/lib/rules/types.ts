/**
 * Statutory Rules Engine Types & Contracts
 */

export interface RuleResult<T = unknown> {
  key: string;
  value: T;
  rule_id: string | null;
  citation: string;
  source_ref: string;
  description: string | null;
  effective_from: string;
  effective_to: string | null;
  verified_by_ca: boolean;
}

export interface RateResult {
  rate: number;
  rule_id: string | null;
  rule_key: string | null;
  citation: string;
  source_ref: string;
  description: string | null;
  notes: string | null;
  hsn: string | null;
  matched_pattern: string | null;
  effective_from: string;
  effective_to: string | null;
  verified_by_ca: boolean;
}

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';

export interface SupabaseQueryResult<T = Record<string, unknown>> {
  data: T[] | null;
  error: { message: string } | null;
}

export interface SupabaseFilterBuilderLike<T = Record<string, unknown>>
  extends PromiseLike<SupabaseQueryResult<T>> {
  select: (columns?: string) => SupabaseFilterBuilderLike<T>;
  eq: (column: string, value: unknown) => SupabaseFilterBuilderLike<T>;
  is: (column: string, value: unknown) => SupabaseFilterBuilderLike<T>;
  order: (
    column: string,
    options?: { ascending?: boolean }
  ) => SupabaseFilterBuilderLike<T>;
}

export interface SupabaseClientLike {
  from: (table: string) => {
    select: (columns?: string) => SupabaseFilterBuilderLike<Record<string, unknown>>;
  };
}

export type RuleSupabaseClient = SupabaseClient<Database> | SupabaseClientLike;

export interface RuleLookupOptions {
  supabase?: RuleSupabaseClient;
  bypassCache?: boolean;
}
