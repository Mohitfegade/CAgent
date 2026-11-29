#!/usr/bin/env node

/**
 * seed-rules.mjs
 *
 * Seeds statutory GST rules and configuration parameters from rules/*.json fixtures
 * into `public.rule_params` and `public.gst_rate_rules`.
 *
 * Invariants:
 * - Rules live strictly in data fixtures (rules/*.json), NEVER hardcoded in app logic.
 * - Zero realistic company, GSTIN, PAN, or personal data in rules or seed scripts.
 * - Every row carries: key/hsn, value/rate, effective_from, effective_to, source_ref,
 *   citation, description, and verified_by_ca = false.
 * - Both SQL generation and live Supabase seeding are 100% idempotent.
 *
 * Usage:
 *   node scripts/seed-rules.mjs                      # Upsert via Supabase client (service role)
 *   node scripts/seed-rules.mjs --sql                # Print idempotent SQL statements to stdout
 *   node scripts/seed-rules.mjs --output <file.sql>  # Write idempotent SQL statements to a file
 *   node scripts/seed-rules.mjs --sync-seed-sql      # Sync rules block inside supabase/seed.sql
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const rulesDir = path.resolve(rootDir, 'rules');
const defaultSeedSqlPath = path.resolve(rootDir, 'supabase', 'seed.sql');

const RULES_BLOCK_START = '-- BEGIN GENERATED RULES SEED (scripts/seed-rules.mjs)';
const RULES_BLOCK_END = '-- END GENERATED RULES SEED (scripts/seed-rules.mjs)';

// Patterns prohibited in rule fixtures/scripts to enforce zero real PII/tax identifiers
const REALISTIC_GSTIN_PATTERN = /\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/;
const REALISTIC_PAN_PATTERN = /\b[A-Z]{5}[0-9]{4}[A-Z]\b/;
const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function loadEnv() {
  const envFiles = ['.env.local', '.env'];
  for (const file of envFiles) {
    const fullPath = path.join(rootDir, file);
    if (fs.existsSync(fullPath)) {
      const content = fs.readFileSync(fullPath, 'utf8');
      for (const line of content.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx !== -1) {
          const key = trimmed.slice(0, eqIdx).trim();
          const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
          if (!process.env[key]) {
            process.env[key] = val;
          }
        }
      }
    }
  }
}

loadEnv();

function escapeSqlString(str) {
  if (str === null || str === undefined) return 'NULL';
  return `'${String(str).replace(/'/g, "''")}'`;
}

function escapeSqlText(str) {
  if (str === null || str === undefined) return 'NULL::text';
  return `'${String(str).replace(/'/g, "''")}'::text`;
}

function escapeSqlDate(str) {
  if (str === null || str === undefined) return 'NULL::date';
  return `'${String(str).replace(/'/g, "''")}'::date`;
}

function escapeSqlJson(obj) {
  if (obj === null || obj === undefined) return 'NULL::jsonb';
  return `'${JSON.stringify(obj).replace(/'/g, "''")}'::jsonb`;
}

function assertNoRealisticData(value, contextLabel) {
  if (value === null || value === undefined) return;
  if (typeof value === 'string') {
    if (REALISTIC_GSTIN_PATTERN.test(value)) {
      throw new Error(`Disallowed GSTIN-like identifier found in ${contextLabel}`);
    }
    if (REALISTIC_PAN_PATTERN.test(value)) {
      throw new Error(`Disallowed PAN-like identifier found in ${contextLabel}`);
    }
    if (EMAIL_PATTERN.test(value)) {
      throw new Error(`Disallowed email address found in ${contextLabel}`);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry, idx) => assertNoRealisticData(entry, `${contextLabel}[${idx}]`));
    return;
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      assertNoRealisticData(v, `${contextLabel}.${k}`);
    }
  }
}

function assertValidDate(value, label) {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) {
    throw new Error(`Invalid YYYY-MM-DD date for ${label}: ${String(value)}`);
  }
}

export function loadAllRules() {
  if (!fs.existsSync(rulesDir)) {
    throw new Error(`Rules directory not found at: ${rulesDir}`);
  }

  const files = fs
    .readdirSync(rulesDir)
    .filter((f) => f.endsWith('.json'))
    .sort();

  if (files.length === 0) {
    throw new Error(`No *.json rule fixture files found in: ${rulesDir}`);
  }

  const ruleParams = [];
  const rateRules = [];

  for (const file of files) {
    const fullPath = path.join(rulesDir, file);
    const content = JSON.parse(fs.readFileSync(fullPath, 'utf8'));

    if (!Array.isArray(content)) {
      throw new Error(`Rule fixture in ${file} must be an array of rule objects`);
    }

    for (let idx = 0; idx < content.length; idx++) {
      const item = content[idx];
      const ctx = `${file}[${idx}]`;

      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw new Error(`Rule entry ${ctx} must be an object`);
      }

      assertNoRealisticData(item, ctx);

      if (item.verified_by_ca === true) {
        throw new Error(
          `Rule entry ${ctx} has verified_by_ca=true; fixtures must preserve verified_by_ca=false`
        );
      }

      if (!item.source_ref || typeof item.source_ref !== 'string') {
        throw new Error(`Rule entry ${ctx} is missing required source_ref`);
      }

      assertValidDate(item.effective_from, `${ctx}.effective_from`);
      if (item.effective_to !== null && item.effective_to !== undefined) {
        assertValidDate(item.effective_to, `${ctx}.effective_to`);
        if (item.effective_to < item.effective_from) {
          throw new Error(`Rule entry ${ctx} has effective_to < effective_from`);
        }
      }

      const isRateRule = file === 'gst_rates.json' || 'hsn_prefix' in item;

      if (isRateRule) {
        if (!item.hsn_prefix || typeof item.hsn_prefix !== 'string') {
          throw new Error(`Rate rule ${ctx} is missing required hsn_prefix`);
        }
        const numericRate = Number(item.rate);
        if (!Number.isFinite(numericRate) || numericRate < 0 || numericRate > 100) {
          throw new Error(`Rate rule ${ctx} has invalid rate: ${String(item.rate)}`);
        }

        rateRules.push({
          hsn_prefix: item.hsn_prefix,
          description_pattern: item.description_pattern ?? null,
          rate: numericRate,
          effective_from: item.effective_from,
          effective_to: item.effective_to ?? null,
          rule_key: item.rule_key ?? null,
          source_ref: item.source_ref,
          citation: item.citation ?? null,
          description: item.description ?? null,
          notes: item.notes ?? null,
          verified_by_ca: false,
        });
      } else {
        if (!item.key || typeof item.key !== 'string') {
          throw new Error(`Rule param ${ctx} is missing required key`);
        }
        if (item.value === undefined) {
          throw new Error(`Rule param ${ctx} is missing required value`);
        }

        ruleParams.push({
          key: item.key,
          value: item.value,
          effective_from: item.effective_from,
          effective_to: item.effective_to ?? null,
          source_ref: item.source_ref,
          citation: item.citation ?? null,
          description: item.description ?? null,
          verified_by_ca: false,
        });
      }
    }
  }

  return { ruleParams, rateRules };
}

export function generateRulesSqlBody({ ruleParams, rateRules }) {
  const lines = [];

  // rule_params
  lines.push('-- =============================================================================');
  lines.push('-- Seed: rule_params (idempotent upsert on (key, effective_from))');
  lines.push('-- =============================================================================');

  for (const p of ruleParams) {
    lines.push(`INSERT INTO public.rule_params (
  key, value, effective_from, effective_to, source_ref, citation, description, verified_by_ca
) VALUES (
  ${escapeSqlString(p.key)},
  ${escapeSqlJson(p.value)},
  ${escapeSqlDate(p.effective_from)},
  ${escapeSqlDate(p.effective_to)},
  ${escapeSqlString(p.source_ref)},
  ${escapeSqlString(p.citation)},
  ${escapeSqlString(p.description)},
  FALSE
)
ON CONFLICT (key, effective_from)
DO UPDATE SET
  value = EXCLUDED.value,
  effective_to = EXCLUDED.effective_to,
  source_ref = EXCLUDED.source_ref,
  citation = EXCLUDED.citation,
  description = EXCLUDED.description,
  verified_by_ca = EXCLUDED.verified_by_ca,
  deleted_at = NULL,
  updated_at = clock_timestamp();`);
    lines.push('');
  }

  // gst_rate_rules
  lines.push('-- =============================================================================');
  lines.push('-- Seed: gst_rate_rules (idempotent update + WHERE NOT EXISTS insert)');
  lines.push('-- =============================================================================');

  for (const r of rateRules) {
    const descMatchExpr =
      r.description_pattern === null || r.description_pattern === undefined
        ? 'NULL::text'
        : escapeSqlString(r.description_pattern);

    lines.push(`UPDATE public.gst_rate_rules
SET
  rate = ${r.rate}::numeric(5,2),
  effective_to = ${escapeSqlDate(r.effective_to)},
  rule_key = ${escapeSqlText(r.rule_key)},
  source_ref = ${escapeSqlText(r.source_ref)},
  citation = ${escapeSqlText(r.citation)},
  description = ${escapeSqlText(r.description)},
  notes = ${escapeSqlText(r.notes)},
  verified_by_ca = FALSE,
  updated_at = clock_timestamp()
WHERE hsn_prefix = ${escapeSqlString(r.hsn_prefix)}
  AND description_pattern IS NOT DISTINCT FROM ${descMatchExpr}
  AND effective_from = ${escapeSqlDate(r.effective_from)}
  AND deleted_at IS NULL;

INSERT INTO public.gst_rate_rules (
  hsn_prefix, description_pattern, rate, effective_from, effective_to, rule_key, source_ref, citation, description, notes, verified_by_ca
)
SELECT
  ${escapeSqlText(r.hsn_prefix)},
  ${escapeSqlText(r.description_pattern)},
  ${r.rate}::numeric(5,2),
  ${escapeSqlDate(r.effective_from)},
  ${escapeSqlDate(r.effective_to)},
  ${escapeSqlText(r.rule_key)},
  ${escapeSqlText(r.source_ref)},
  ${escapeSqlText(r.citation)},
  ${escapeSqlText(r.description)},
  ${escapeSqlText(r.notes)},
  FALSE
WHERE NOT EXISTS (
  SELECT 1
  FROM public.gst_rate_rules g
  WHERE g.hsn_prefix = ${escapeSqlString(r.hsn_prefix)}
    AND g.description_pattern IS NOT DISTINCT FROM ${descMatchExpr}
    AND g.effective_from = ${escapeSqlDate(r.effective_from)}
    AND g.deleted_at IS NULL
);`);
    lines.push('');
  }

  return lines.join('\n').trimEnd();
}

export function generateSql({ ruleParams, rateRules }) {
  const header = [
    '-- Auto-generated from rules/*.json via `node scripts/seed-rules.mjs --sql`',
    '-- Clearly labelled UNVERIFIED by default (verified_by_ca = false) pending empanelled CA review.',
    'BEGIN;',
    '',
  ].join('\n');

  const body = generateRulesSqlBody({ ruleParams, rateRules });
  return `${header}${body}\n\nCOMMIT;\n`;
}

export function syncSeedSqlFile({ ruleParams, rateRules, seedSqlPath = defaultSeedSqlPath }) {
  if (!fs.existsSync(seedSqlPath)) {
    throw new Error(`Seed SQL file not found at: ${seedSqlPath}`);
  }

  const existing = fs.readFileSync(seedSqlPath, 'utf8');
  const rulesBlock = [
    '-- 7. Seed Statutory GST Rules & Parameters (from rules/*.json via `node scripts/seed-rules.mjs --sql`, keeping verified_by_ca = false)',
    RULES_BLOCK_START,
    generateRulesSqlBody({ ruleParams, rateRules }),
    RULES_BLOCK_END,
  ].join('\n');

  const startIdx = existing.indexOf(RULES_BLOCK_START);
  const endIdx = existing.indexOf(RULES_BLOCK_END);

  let updated;
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    // Replace from the comment line immediately preceding RULES_BLOCK_START if present
    const lineStart = existing.lastIndexOf('\n', startIdx - 1);
    const prevLineStart = lineStart > 0 ? existing.lastIndexOf('\n', lineStart - 1) : -1;
    const prevLine =
      prevLineStart !== -1
        ? existing.slice(prevLineStart + 1, lineStart)
        : existing.slice(0, lineStart);
    const replaceStart = prevLine.startsWith('-- 7. Seed Statutory GST Rules')
      ? prevLineStart + 1
      : startIdx;
    const replaceEnd = endIdx + RULES_BLOCK_END.length;
    updated = `${existing.slice(0, replaceStart)}${rulesBlock}${existing.slice(replaceEnd)}`;
  } else {
    const commitMatch = existing.match(/\nCOMMIT;\s*$/);
    if (!commitMatch || commitMatch.index === undefined) {
      throw new Error(`Could not locate trailing COMMIT; in ${seedSqlPath}`);
    }
    updated = `${existing.slice(0, commitMatch.index)}\n\n${rulesBlock}\n${existing.slice(commitMatch.index)}`;
  }

  fs.writeFileSync(seedSqlPath, updated, 'utf8');
  return seedSqlPath;
}

async function seedViaSupabase(supabase, { ruleParams, rateRules }) {
  // 1. Idempotent upsert for rule_params on (key, effective_from)
  for (const p of ruleParams) {
    const { error } = await supabase.from('rule_params').upsert(
      {
        key: p.key,
        value: p.value,
        effective_from: p.effective_from,
        effective_to: p.effective_to,
        source_ref: p.source_ref,
        citation: p.citation,
        description: p.description,
        verified_by_ca: false,
        deleted_at: null,
      },
      { onConflict: 'key,effective_from' }
    );
    if (error) {
      console.error(
        `[seed-rules] ERROR: Failed to upsert rule_param '${p.key}' (${p.effective_from}): ${error.message}`
      );
      process.exit(1);
    }
  }

  // 2. Idempotent check-then-update-or-insert for gst_rate_rules
  for (const r of rateRules) {
    let query = supabase
      .from('gst_rate_rules')
      .select('id')
      .eq('hsn_prefix', r.hsn_prefix)
      .eq('effective_from', r.effective_from)
      .is('deleted_at', null);

    if (r.description_pattern === null || r.description_pattern === undefined) {
      query = query.is('description_pattern', null);
    } else {
      query = query.eq('description_pattern', r.description_pattern);
    }

    const { data: existingRows, error: selectError } = await query
      .order('created_at', { ascending: true })
      .limit(1);

    if (selectError) {
      console.error(
        `[seed-rules] ERROR: Failed to query gst_rate_rule '${r.hsn_prefix}' (${r.effective_from}): ${selectError.message}`
      );
      process.exit(1);
    }

    const payload = {
      hsn_prefix: r.hsn_prefix,
      description_pattern: r.description_pattern,
      rate: r.rate,
      effective_from: r.effective_from,
      effective_to: r.effective_to,
      rule_key: r.rule_key,
      source_ref: r.source_ref,
      citation: r.citation,
      description: r.description,
      notes: r.notes,
      verified_by_ca: false,
    };

    if (existingRows && existingRows.length > 0) {
      const { error: updateError } = await supabase
        .from('gst_rate_rules')
        .update(payload)
        .eq('id', existingRows[0].id);

      if (updateError) {
        console.error(
          `[seed-rules] ERROR: Failed to update gst_rate_rule '${r.hsn_prefix}' (${existingRows[0].id}): ${updateError.message}`
        );
        process.exit(1);
      }
    } else {
      const { error: insertError } = await supabase.from('gst_rate_rules').insert(payload);

      if (insertError) {
        console.error(
          `[seed-rules] ERROR: Failed to insert gst_rate_rule '${r.hsn_prefix}' (${r.effective_from}): ${insertError.message}`
        );
        process.exit(1);
      }
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log(`
seed-rules.mjs - Idempotently seed statutory GST rules from rules/*.json

Usage:
  node scripts/seed-rules.mjs                      Upsert via Supabase client (service role)
  node scripts/seed-rules.mjs --sql                Print idempotent SQL statements to stdout
  node scripts/seed-rules.mjs --output <file.sql>  Write idempotent SQL statements to a file
  node scripts/seed-rules.mjs --sync-seed-sql      Sync rules block inside supabase/seed.sql
`);
    return;
  }

  const isSqlOnly = args.includes('--sql');
  const isSyncSeedSql = args.includes('--sync-seed-sql');
  const outputIdx = args.indexOf('--output');
  const outputFile = outputIdx !== -1 && args[outputIdx + 1] ? args[outputIdx + 1] : null;

  const { ruleParams, rateRules } = loadAllRules();

  if (isSqlOnly) {
    process.stdout.write(generateSql({ ruleParams, rateRules }));
    return;
  }

  console.log(
    `[seed-rules] Loaded ${ruleParams.length} rule parameter(s) and ${rateRules.length} rate rule(s) from rules/*.json.`
  );

  if (isSyncSeedSql) {
    const syncedPath = syncSeedSqlFile({ ruleParams, rateRules });
    console.log(`[seed-rules] Synced idempotent rules block into ${syncedPath}`);
    return;
  }

  if (outputFile) {
    const sql = generateSql({ ruleParams, rateRules });
    fs.writeFileSync(path.resolve(process.cwd(), outputFile), sql, 'utf8');
    console.log(`[seed-rules] Successfully wrote SQL to ${outputFile}`);
    return;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    console.log(
      '[seed-rules] Supabase credentials not found in env. Emitting idempotent SQL to supabase/seed-rules.sql...'
    );
    const defaultSqlFile = path.resolve(rootDir, 'supabase', 'seed-rules.sql');
    fs.writeFileSync(defaultSqlFile, generateSql({ ruleParams, rateRules }), 'utf8');
    console.log(`[seed-rules] Wrote seed SQL to ${defaultSqlFile}`);
    return;
  }

  console.log('[seed-rules] Connecting to Supabase via service role key...');
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  await seedViaSupabase(supabase, { ruleParams, rateRules });

  console.log(
    `[seed-rules] Finished idempotent seeding of ${ruleParams.length} rule parameter(s) and ${rateRules.length} rate rule(s) (verified_by_ca = false).`
  );
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]).toLowerCase() ===
    path.resolve(fileURLToPath(import.meta.url)).toLowerCase();

if (isEntrypoint) {
  main().catch((err) => {
    console.error('[seed-rules] Fatal error:', err);
    process.exit(1);
  });
}
