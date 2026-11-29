#!/usr/bin/env node

/**
 * scripts/cleanup-uploads.mjs
 *
 * Standalone Node 20+ ESM CLI script to clean up stale, unconfirmed document uploads.
 * Finds unconfirmed documents in public.documents where status = 'uploaded',
 * deleted_at IS NULL, and created_at < cutoff, removes corresponding storage objects
 * from the 'documents' bucket, and soft-deletes the document rows in batches.
 *
 * Usage:
 *   node scripts/cleanup-uploads.mjs
 *   node scripts/cleanup-uploads.mjs --client <uuid> --hours 2
 *   node scripts/cleanup-uploads.mjs --dry-run
 *   node scripts/cleanup-uploads.mjs --help
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const STORAGE_BUCKET = 'documents';
const DEFAULT_STALE_UPLOAD_TIMEOUT_HOURS = 1;
const BATCH_SIZE = 100;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Loads environment variables from .env.local and .env if present,
 * preserving any variables already set in process.env.
 */
function loadEnv() {
  const envFiles = ['.env.local', '.env'];
  for (const file of envFiles) {
    const fullPath = path.join(rootDir, file);
    if (!fs.existsSync(fullPath)) continue;

    const content = fs.readFileSync(fullPath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;

      const normalized = trimmed.startsWith('export ')
        ? trimmed.slice('export '.length).trim()
        : trimmed;

      const eqIdx = normalized.indexOf('=');
      if (eqIdx <= 0) continue;

      const key = normalized.slice(0, eqIdx).trim();
      let val = normalized.slice(eqIdx + 1).trim();

      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }

      if (process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  }
}

function printHelp() {
  console.log(`
GST Saathi - Stale Uploads Cleanup
==================================
Soft-deletes unconfirmed document rows (status = 'uploaded', deleted_at IS NULL)
older than the configured age threshold and removes their objects from the
'${STORAGE_BUCKET}' storage bucket.

Usage:
  node scripts/cleanup-uploads.mjs [options]
  npm run uploads:cleanup -- [options]

Options:
  --client <uuid>   Limit cleanup to a specific client UUID
  --hours <n>       Stale age threshold in hours (default: ${DEFAULT_STALE_UPLOAD_TIMEOUT_HOURS})
  --dry-run         Report matching rows and storage objects without modifying data
  --help, -h        Show this help message and exit

Required Environment Variables (.env.local, .env, or process.env):
  NEXT_PUBLIC_SUPABASE_URL
  SUPABASE_SERVICE_ROLE_KEY
`);
}

function parsePositiveOrZeroHours(rawValue, flagName) {
  if (!rawValue || rawValue.trim() === '') {
    throw new Error(`Missing value for ${flagName}. Expected a non-negative number of hours.`);
  }
  const parsed = Number(rawValue.trim());
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`Invalid value for ${flagName}: "${rawValue}". Expected a non-negative number.`);
  }
  return parsed;
}

function validateClientId(rawValue, flagName) {
  if (!rawValue || rawValue.trim() === '') {
    throw new Error(`Missing value for ${flagName}. Expected a client UUID.`);
  }
  const trimmed = rawValue.trim();
  if (!UUID_REGEX.test(trimmed)) {
    throw new Error(`Invalid UUID for ${flagName}: "${trimmed}".`);
  }
  return trimmed;
}

function parseArgs(argv) {
  const options = {
    clientId: undefined,
    hours: DEFAULT_STALE_UPLOAD_TIMEOUT_HOURS,
    dryRun: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];

    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (
      arg === '--client' ||
      arg === '-c' ||
      arg === '--client-id' ||
      arg === '--clientId'
    ) {
      const next = argv[i + 1];
      if (!next || next.startsWith('-')) {
        throw new Error(`Missing UUID argument after ${arg}.`);
      }
      options.clientId = validateClientId(next, arg);
      i++;
    } else if (arg.startsWith('--client=')) {
      options.clientId = validateClientId(arg.slice('--client='.length), '--client');
    } else if (arg.startsWith('--client-id=')) {
      options.clientId = validateClientId(arg.slice('--client-id='.length), '--client-id');
    } else if (arg.startsWith('--clientId=')) {
      options.clientId = validateClientId(arg.slice('--clientId='.length), '--clientId');
    } else if (
      arg === '--hours' ||
      arg === '--maxAgeHours' ||
      arg === '--max-age-hours' ||
      arg === '--age'
    ) {
      const next = argv[i + 1];
      if (!next || next.startsWith('-')) {
        throw new Error(`Missing numeric argument after ${arg}.`);
      }
      options.hours = parsePositiveOrZeroHours(next, arg);
      i++;
    } else if (arg.startsWith('--hours=')) {
      options.hours = parsePositiveOrZeroHours(arg.slice('--hours='.length), '--hours');
    } else if (arg.startsWith('--maxAgeHours=')) {
      options.hours = parsePositiveOrZeroHours(arg.slice('--maxAgeHours='.length), '--maxAgeHours');
    } else if (arg.startsWith('--max-age-hours=')) {
      options.hours = parsePositiveOrZeroHours(
        arg.slice('--max-age-hours='.length),
        '--max-age-hours'
      );
    } else if (arg.startsWith('--age=')) {
      options.hours = parsePositiveOrZeroHours(arg.slice('--age='.length), '--age');
    } else {
      throw new Error(`Unknown argument "${arg}". Run with --help for usage.`);
    }
  }

  return options;
}

async function runCleanup(supabase, options) {
  const cutoffIso = new Date(Date.now() - options.hours * 60 * 60 * 1000).toISOString();

  let totalMatched = 0;
  let totalCleaned = 0;
  let storageObjectsRemoved = 0;
  let wouldRemoveStorageObjects = 0;
  let batchesProcessed = 0;
  let offset = 0;
  const errors = [];

  while (true) {
    let query = supabase
      .from('documents')
      .select('id, firm_id, client_id, storage_path, status, created_at, deleted_at')
      .eq('status', 'uploaded')
      .is('deleted_at', null)
      .lt('created_at', cutoffIso)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + BATCH_SIZE - 1);

    if (options.clientId) {
      query = query.eq('client_id', options.clientId);
    }

    const { data: batch, error: selectError } = await query;

    if (selectError) {
      throw new Error(`Failed to query stale documents: ${selectError.message}`);
    }

    if (!batch || batch.length === 0) {
      break;
    }

    batchesProcessed++;
    totalMatched += batch.length;

    const storagePaths = batch
      .map((doc) => (typeof doc.storage_path === 'string' ? doc.storage_path.trim() : ''))
      .filter((p) => p.length > 0);

    if (options.dryRun) {
      wouldRemoveStorageObjects += storagePaths.length;
      for (const doc of batch) {
        console.log(
          `[dry-run] Would clean document ${doc.id} (client=${doc.client_id}, created_at=${doc.created_at}, storage_path=${doc.storage_path || 'none'})`
        );
      }
      offset += batch.length;
      if (batch.length < BATCH_SIZE) {
        break;
      }
      continue;
    }

    // 1. Remove storage objects in the batch from the 'documents' bucket
    if (storagePaths.length > 0) {
      try {
        const { data: removeData, error: removeError } = await supabase.storage
          .from(STORAGE_BUCKET)
          .remove(storagePaths);

        if (removeError) {
          errors.push(
            `Batch ${batchesProcessed}: failed to remove ${storagePaths.length} storage object(s): ${removeError.message}`
          );
        } else if (Array.isArray(removeData)) {
          storageObjectsRemoved += removeData.length;
        }
      } catch (storageErr) {
        const msg = storageErr instanceof Error ? storageErr.message : String(storageErr);
        errors.push(`Batch ${batchesProcessed}: exception removing storage objects: ${msg}`);
      }
    }

    // 2. Batch soft-delete stale 'uploaded' rows
    const batchIds = batch.map((doc) => doc.id);
    const nowIso = new Date().toISOString();

    const { data: updatedRows, error: updateError } = await supabase
      .from('documents')
      .update({
        deleted_at: nowIso,
        updated_at: nowIso,
      })
      .in('id', batchIds)
      .eq('status', 'uploaded')
      .is('deleted_at', null)
      .select('id');

    if (updateError) {
      errors.push(
        `Batch ${batchesProcessed}: failed to soft-delete ${batchIds.length} document(s): ${updateError.message}`
      );
      break;
    }

    const cleanedInBatch = Array.isArray(updatedRows) ? updatedRows.length : batchIds.length;
    totalCleaned += cleanedInBatch;

    if (batch.length < BATCH_SIZE) {
      break;
    }
    // Keep offset at 0 on live runs since soft-deleted rows exit the deleted_at IS NULL set.
  }

  return {
    cutoffIso,
    totalMatched,
    totalCleaned,
    storageObjectsRemoved,
    wouldRemoveStorageObjects,
    batchesProcessed,
    errors,
  };
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Error: ${message}`);
    process.exit(1);
  }

  if (options.help) {
    printHelp();
    process.exit(0);
  }

  loadEnv();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceRoleKey) {
    const missing = [];
    if (!supabaseUrl) missing.push('NEXT_PUBLIC_SUPABASE_URL');
    if (!serviceRoleKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');
    console.error(
      `Missing required environment variable(s): ${missing.join(', ')}. ` +
        'Configure them in .env.local, .env, or process.env.'
    );
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const result = await runCleanup(supabase, options);

  if (options.dryRun) {
    console.log(
      `[dry-run] Checked stale uploads (cutoff=${result.cutoffIso}, hours=${options.hours}): ` +
        `${result.totalMatched} stale row(s) would be cleaned up, ` +
        `${result.wouldRemoveStorageObjects} storage object(s) would be removed ` +
        `across ${result.batchesProcessed} batch(es).`
    );
  } else {
    console.log(
      `Checked stale uploads (cutoff=${result.cutoffIso}, hours=${options.hours}): ` +
        `${result.totalCleaned} cleaned up.`
    );
    console.log(`Storage objects removed: ${result.storageObjectsRemoved}`);
    console.log(`Batches processed: ${result.batchesProcessed}`);
  }

  if (result.errors.length > 0) {
    console.error(`Errors encountered during cleanup (${result.errors.length}):`);
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Failed to run stale uploads cleanup: ${message}`);
  process.exit(1);
});
