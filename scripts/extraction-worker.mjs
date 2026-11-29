#!/usr/bin/env node

/**
 * scripts/extraction-worker.mjs
 *
 * Local CLI polling loop and runner for the GST Saathi extraction pipeline.
 * Triggers batch extraction processing via the internal Next.js worker route
 * or direct worker invocation with configurable interval and concurrency.
 *
 * Usage:
 *   node scripts/extraction-worker.mjs
 *   node scripts/extraction-worker.mjs --once
 *   node scripts/extraction-worker.mjs --interval 10 --concurrency 5
 *   node scripts/extraction-worker.mjs --url http://localhost:3000
 *   node scripts/extraction-worker.mjs --help
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

/**
 * Loads environment variables from .env.local and .env if present.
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

      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  }
}

loadEnv();

function parseArgs() {
  const args = process.argv.slice(2);
  const options = {
    interval: 5,
    concurrency: 3,
    once: false,
    url: process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000',
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') {
      console.log(`
GST Saathi Extraction Worker CLI

Options:
  --interval <sec>     Polling interval in seconds between batches (default: 5)
  --concurrency <n>    Maximum documents to process concurrently (default: 3)
  --once               Process a single batch and exit immediately
  --url <url>          Base URL of the running Next.js application (default: http://localhost:3000)
  --help, -h           Show this help message
`);
      process.exit(0);
    } else if (arg === '--interval' && i + 1 < args.length) {
      options.interval = Math.max(1, parseInt(args[++i], 10) || 5);
    } else if (arg === '--concurrency' && i + 1 < args.length) {
      options.concurrency = Math.max(1, parseInt(args[++i], 10) || 3);
    } else if (arg === '--once') {
      options.once = true;
    } else if (arg === '--url' && i + 1 < args.length) {
      options.url = args[++i].replace(/\/+$/, '');
    }
  }

  return options;
}

const config = parseArgs();

const CRON_SECRET = process.env.CRON_SECRET || '';

async function triggerBatch() {
  const targetUrl = `${config.url}/api/extraction/run`;
  const headers = {
    'Content-Type': 'application/json',
  };

  if (CRON_SECRET) {
    headers['x-cron-secret'] = CRON_SECRET;
  }

  const timestamp = new Date().toISOString();

  try {
    const res = await fetch(targetUrl, {
      method: 'POST',
      headers,
    });

    if (res.status === 401) {
      console.error(`[${timestamp}] Unauthorized: CRON_SECRET mismatch with ${targetUrl}`);
      return { success: false, unauthorized: true };
    }

    if (!res.ok) {
      const errorText = await res.text().catch(() => '');
      console.error(`[${timestamp}] Worker request failed with status ${res.status}: ${errorText}`);
      return { success: false, status: res.status };
    }

    const data = await res.json();
    if (data.processed > 0) {
      console.log(
        `[${timestamp}] Batch processed ${data.processed} bill(s): ${data.succeeded} succeeded, ${data.failed} failed.`
      );
      if (Array.isArray(data.results)) {
        for (const item of data.results) {
          const detail = item.status === 'fulfilled' ? `outcome=${item.outcome}` : `error=${item.error}`;
          console.log(`  - Document ${item.id}: [${item.status}] ${detail}`);
        }
      }
    } else {
      process.stdout.write(`[${timestamp}] Idle (0 jobs in queue)\r`);
    }

    return { success: true, processed: data.processed };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`\n[${timestamp}] Failed to connect to server at ${targetUrl}: ${msg}`);
    console.error(`Ensure Next.js is running ('npm run dev') or specify --url.`);
    return { success: false, connectionError: true };
  }
}

async function main() {
  console.log('='.repeat(70));
  console.log('GST Saathi Extraction Worker');
  console.log(`Target:      ${config.url}/api/extraction/run`);
  console.log(`Mode:        ${config.once ? 'Single run (--once)' : `Continuous (polling every ${config.interval}s)`}`);
  console.log(`Concurrency: ${config.concurrency}`);
  console.log('='.repeat(70));

  let running = true;

  const handleShutdown = () => {
    console.log('\nWorker received shutdown signal. Stopping...');
    running = false;
    process.exit(0);
  };

  process.on('SIGINT', handleShutdown);
  process.on('SIGTERM', handleShutdown);

  if (config.once) {
    const result = await triggerBatch();
    console.log('\nSingle run completed.');
    process.exit(result.success ? 0 : 1);
  }

  while (running) {
    await triggerBatch();
    await new Promise((resolve) => setTimeout(resolve, config.interval * 1000));
  }
}

main().catch((err) => {
  console.error('Fatal worker error:', err);
  process.exit(1);
});
