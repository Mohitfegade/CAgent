/**
 * In-memory Supabase-compatible test rules loader.
 *
 * Reads statutory rule fixtures directly from `rules/*.json` on disk and exposes
 * a PostgREST-style query client for `rule_params` and `gst_rate_rules`.
 */

import fs from 'node:fs';
import path from 'node:path';
import type { RawRateRuleRow, RawRuleParamRow } from './lookup';
import type {
  SupabaseClientLike,
  SupabaseFilterBuilderLike,
  SupabaseQueryResult,
} from './types';

export interface RuleParamTestRow extends RawRuleParamRow {
  id: string;
  deleted_at: string | null;
  [key: string]: unknown;
}

export interface RateRuleTestRow extends RawRateRuleRow {
  id: string;
  deleted_at: string | null;
  [key: string]: unknown;
}

export interface LoadedRulesData {
  ruleParams: RuleParamTestRow[];
  rateRules: RateRuleTestRow[];
}

export interface RulesTestClientOptions {
  /** Override `rule_params` rows instead of reading from disk */
  ruleParams?: RuleParamTestRow[];
  /** Override `gst_rate_rules` rows instead of reading from disk */
  rateRules?: RateRuleTestRow[];
  /** Optional list of `rule_params.key` values to omit (for testing missing-rule errors) */
  excludeKeys?: string[];
  /** Optional override for the rules directory path */
  rulesDir?: string;
}

function resolveRulesDirectory(overrideDir?: string): string {
  if (overrideDir) return path.resolve(overrideDir);
  const fromCwd = path.resolve(process.cwd(), 'rules');
  if (fs.existsSync(fromCwd)) return fromCwd;
  return path.resolve(__dirname, '../../../rules');
}

/**
 * Loads all `rules/*.json` files from disk into `rule_params` and `gst_rate_rules` rows.
 */
export function loadRulesFromDisk(rulesDirOverride?: string): LoadedRulesData {
  const rulesDir = resolveRulesDirectory(rulesDirOverride);
  if (!fs.existsSync(rulesDir)) {
    throw new Error(`Rules directory not found at: ${rulesDir}`);
  }

  const files = fs
    .readdirSync(rulesDir)
    .filter((f) => f.endsWith('.json'))
    .sort();

  const ruleParams: RuleParamTestRow[] = [];
  const rateRules: RateRuleTestRow[] = [];

  for (const file of files) {
    const fullPath = path.join(rulesDir, file);
    const parsed: unknown = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    if (!Array.isArray(parsed)) {
      throw new Error(`Rule fixture '${file}' must contain a JSON array.`);
    }

    if (file === 'gst_rates.json') {
      parsed.forEach((rawItem, idx) => {
        const item = rawItem as RawRateRuleRow;
        rateRules.push({
          ...item,
          id: item.id ?? `gst_rate:${item.rule_key ?? item.hsn_prefix}:${item.effective_from}:${idx}`,
          deleted_at: null,
        });
      });
    } else {
      for (const rawItem of parsed) {
        const item = rawItem as RawRuleParamRow;
        ruleParams.push({
          ...item,
          id: item.id ?? `rule_param:${item.key}:${item.effective_from}`,
          deleted_at: null,
        });
      }
    }
  }

  return { ruleParams, rateRules };
}

function compareField(a: unknown, b: unknown, ascending: boolean): number {
  const aStr = a === null || a === undefined ? '' : String(a);
  const bStr = b === null || b === undefined ? '' : String(b);
  if (aStr === bStr) return 0;
  const cmp = aStr < bStr ? -1 : 1;
  return ascending ? cmp : -cmp;
}

function createTableQueryBuilder<T extends Record<string, unknown>>(
  initialRows: T[]
): SupabaseFilterBuilderLike<Record<string, unknown>> {
  let rows = initialRows.map((row) => ({ ...row })) as Record<string, unknown>[];

  const builder: SupabaseFilterBuilderLike<Record<string, unknown>> = {
    select(_columns?: string) {
      return builder;
    },
    eq(column: string, value: unknown) {
      rows = rows.filter((row) => row[column] === value);
      return builder;
    },
    is(column: string, value: unknown) {
      rows = rows.filter((row) =>
        value === null ? row[column] === null || row[column] === undefined : row[column] === value
      );
      return builder;
    },
    order(column: string, options?: { ascending?: boolean }) {
      const ascending = options?.ascending ?? true;
      rows = [...rows].sort((a, b) => compareField(a[column], b[column], ascending));
      return builder;
    },
    then<TResult1 = SupabaseQueryResult<Record<string, unknown>>, TResult2 = never>(
      onfulfilled?:
        | ((value: SupabaseQueryResult<Record<string, unknown>>) => TResult1 | PromiseLike<TResult1>)
        | null,
      onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
    ): Promise<TResult1 | TResult2> {
      return Promise.resolve({ data: rows, error: null }).then(onfulfilled, onrejected);
    },
  };

  return builder;
}

/**
 * Builds an in-memory Supabase-compatible mock client backed by `rules/*.json` on disk.
 */
export function createRulesTestSupabaseClient(
  options?: RulesTestClientOptions
): SupabaseClientLike {
  const loaded = loadRulesFromDisk(options?.rulesDir);
  const excluded = new Set(options?.excludeKeys ?? []);

  const ruleParams = (options?.ruleParams ?? loaded.ruleParams).filter(
    (row) => !excluded.has(row.key)
  );
  const rateRules = options?.rateRules ?? loaded.rateRules;

  return {
    from(table: string) {
      if (table === 'rule_params') {
        return createTableQueryBuilder(ruleParams);
      }
      if (table === 'gst_rate_rules') {
        return createTableQueryBuilder(rateRules);
      }
      return {
        select() {
          const emptyResult: SupabaseQueryResult<Record<string, unknown>> = {
            data: null,
            error: { message: `Unknown test rules table '${table}'` },
          };
          const errBuilder: SupabaseFilterBuilderLike<Record<string, unknown>> = {
            select: () => errBuilder,
            eq: () => errBuilder,
            is: () => errBuilder,
            order: () => errBuilder,
            then: (onfulfilled, onrejected) =>
              Promise.resolve(emptyResult).then(onfulfilled, onrejected),
          };
          return errBuilder;
        },
      };
    },
  };
}
