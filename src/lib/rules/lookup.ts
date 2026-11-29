/**
 * Statutory Rules Lookup & Offline Fixture Fallback
 *
 * Rules live in data fixtures (rules/*.json) and the database (rule_params, gst_rate_rules).
 * This module provides cached retrieval with database priority and deterministic offline fallback.
 */

import imsRulesFixture from '../../../rules/ims_rules.json';
import tolerancesFixture from '../../../rules/tolerances.json';
import deadlinesFixture from '../../../rules/statutory_deadlines.json';
import plausibleRatesFixture from '../../../rules/plausible_rates.json';
import gstRatesFixture from '../../../rules/gst_rates.json';
import { checkIsDemoMode } from '@/lib/env';
import type { RuleLookupOptions, SupabaseClientLike } from './types';

export interface RawRuleParamRow {
  id?: string;
  key: string;
  value: unknown;
  effective_from: string;
  effective_to: string | null;
  source_ref: string;
  citation: string | null;
  description: string | null;
  verified_by_ca: boolean;
}

export interface RawRateRuleRow {
  id?: string;
  hsn_prefix: string;
  description_pattern: string | null;
  rate: number;
  effective_from: string;
  effective_to: string | null;
  rule_key: string | null;
  source_ref: string;
  citation: string | null;
  description: string | null;
  notes: string | null;
  verified_by_ca: boolean;
}

// In-memory cache per process/request (isolated per Supabase client instance vs offline fixtures)
const paramCache = new Map<string, RawRuleParamRow[]>();
const rateCache = new Map<string, RawRateRuleRow[]>();
let clientParamCache = new WeakMap<object, Map<string, RawRuleParamRow[]>>();
let clientRateCache = new WeakMap<object, RawRateRuleRow[]>();

function getClientParamMap(client: object): Map<string, RawRuleParamRow[]> {
  let map = clientParamCache.get(client);
  if (!map) {
    map = new Map<string, RawRuleParamRow[]>();
    clientParamCache.set(client, map);
  }
  return map;
}

function assertValidSupabaseClient(supabase: unknown, contextLabel: string): SupabaseClientLike {
  if (
    !supabase ||
    typeof supabase !== 'object' ||
    typeof (supabase as { from?: unknown }).from !== 'function'
  ) {
    throw new Error(
      `Invalid Supabase client passed to ${contextLabel}. Expected a valid Supabase client or omit options.supabase to use local rule fixtures.`
    );
  }
  return supabase as SupabaseClientLike;
}

/**
 * Returns all static fallback rule_params from JSON fixtures.
 */
export function getFallbackRuleParams(): RawRuleParamRow[] {
  return [
    ...(imsRulesFixture as RawRuleParamRow[]),
    ...(tolerancesFixture as RawRuleParamRow[]),
    ...(deadlinesFixture as RawRuleParamRow[]),
    ...(plausibleRatesFixture as RawRuleParamRow[]),
  ];
}

/**
 * Returns all static fallback gst_rate_rules from JSON fixtures.
 */
export function getFallbackRateRules(): RawRateRuleRow[] {
  return gstRatesFixture as RawRateRuleRow[];
}

/**
 * Normalizes Date or YYYY-MM-DD string to canonical YYYY-MM-DD.
 */
export function normalizeDate(dateVal?: string | Date | null): string {
  if (!dateVal) {
    const today = new Date();
    return today.toISOString().split('T')[0];
  }
  if (dateVal instanceof Date) {
    return dateVal.toISOString().split('T')[0];
  }
  const str = String(dateVal).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString().split('T')[0];
  }
  return str;
}

/**
 * Evaluates whether an onDate falls within [effective_from, effective_to] (inclusive).
 */
export function isDateEffective(
  onDate: string,
  effectiveFrom: string,
  effectiveTo: string | null | undefined
): boolean {
  if (onDate < effectiveFrom) return false;
  if (effectiveTo && onDate > effectiveTo) return false;
  return true;
}

/**
 * Loads rule parameters for a specific key.
 */
export async function loadRuleParamRows(
  key: string,
  options?: RuleLookupOptions
): Promise<RawRuleParamRow[]> {
  const cacheKey = `param:${key}`;

  // 1. Use Supabase DB when a client is provided
  if (options && options.supabase !== undefined) {
    const client = assertValidSupabaseClient(options.supabase, `loadRuleParamRows('${key}')`);
    const perClientCache = getClientParamMap(client);

    if (!options.bypassCache && perClientCache.has(cacheKey)) {
      return perClientCache.get(cacheKey)!;
    }

    const { data, error } = await client
      .from('rule_params')
      .select('*')
      .eq('key', key)
      .is('deleted_at', null)
      .order('effective_from', { ascending: false });

    if (error) {
      throw new Error(
        `Failed to load statutory rule parameter '${key}' from Supabase: ${error.message}`
      );
    }

    const rows = (Array.isArray(data) ? data : []) as unknown as RawRuleParamRow[];
    perClientCache.set(cacheKey, rows);
    return rows;
  }

  // 2. Offline fixtures are permitted ONLY in explicit Demo Mode or test suites
  if (!checkIsDemoMode() && process.env.NODE_ENV !== 'test') {
    throw new Error(
      `Statutory rule parameter '${key}' requires an explicit Supabase client outside test/demo mode.`
    );
  }

  if (!options?.bypassCache && paramCache.has(cacheKey)) {
    return paramCache.get(cacheKey)!;
  }

  const fallbacks = getFallbackRuleParams().filter((p) => p.key === key);
  paramCache.set(cacheKey, fallbacks);
  return fallbacks;
}

/**
 * Loads rate rule rows.
 */
export async function loadRateRuleRows(
  options?: RuleLookupOptions
): Promise<RawRateRuleRow[]> {
  const cacheKey = 'rates:all';

  // 1. Use Supabase DB when a client is provided
  if (options && options.supabase !== undefined) {
    const client = assertValidSupabaseClient(options.supabase, 'loadRateRuleRows()');

    if (!options.bypassCache && clientRateCache.has(client)) {
      return clientRateCache.get(client)!;
    }

    const { data, error } = await client
      .from('gst_rate_rules')
      .select('*')
      .is('deleted_at', null)
      .order('effective_from', { ascending: false });

    if (error) {
      throw new Error(`Failed to load GST rate rules from Supabase: ${error.message}`);
    }

    const rows = (Array.isArray(data) ? data : []) as unknown as RawRateRuleRow[];
    clientRateCache.set(client, rows);
    return rows;
  }

  // 2. Offline fixtures are permitted ONLY in explicit Demo Mode or test suites
  if (!checkIsDemoMode() && process.env.NODE_ENV !== 'test') {
    throw new Error(
      'GST rate rules lookup requires an explicit Supabase client outside test/demo mode.'
    );
  }

  if (!options?.bypassCache && rateCache.has(cacheKey)) {
    return rateCache.get(cacheKey)!;
  }

  const fallbacks = getFallbackRateRules();
  rateCache.set(cacheKey, fallbacks);
  return fallbacks;
}

/**
 * Clears in-memory rules cache (useful for testing or after admin mutations).
 */
export function clearRulesCache(): void {
  paramCache.clear();
  rateCache.clear();
  clientParamCache = new WeakMap<object, Map<string, RawRuleParamRow[]>>();
  clientRateCache = new WeakMap<object, RawRateRuleRow[]>();
}
