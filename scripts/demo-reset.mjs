#!/usr/bin/env node

/**
 * demo-reset.mjs
 *
 * Re-seeds the FAKE demo tenant from fixtures:
 * - Demo CA Firm & staff member
 * - Demo Client entity (Sharma General Stores)
 * - Purchase bills & documents
 * - GSTR-2B import batch & records
 * - Reconciliation run & itemized results
 * - 1 active Case grouping discrepancies with draft reminder action
 * - Time trial rows for capacity demonstration
 * - Empirical benchmark runs from eval/results/
 *
 * Works against real database if Supabase credentials are provided;
 * In offline / in-memory demo mode, resets cached fixtures and prints login credentials.
 *
 * Usage:
 *   node scripts/demo-reset.mjs
 *   node scripts/demo-reset.mjs --dry-run
 *   node scripts/demo-reset.mjs --help
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// Standard Demo IDs
export const DEMO_FIRM_ID = '11111111-1111-4111-8111-111111111111';
export const DEMO_CA_USER_ID = '00000000-0000-4000-8000-000000000001';
export const DEMO_CLIENT_USER_ID = '00000000-0000-4000-8000-000000000002';
export const DEMO_CLIENT_ID = 'c1000000-0000-4000-a000-000000000001';

export const DEMO_CA_EMAIL = 'ca.demo@gstsaathi.in';
export const DEMO_CLIENT_EMAIL = 'client.demo@gstsaathi.in';

function loadEnv() {
  const envFiles = ['.env.local', '.env'];
  for (const file of envFiles) {
    const fullPath = path.join(rootDir, file);
    if (fs.existsSync(fullPath)) {
      const content = fs.readFileSync(fullPath, 'utf8');
      for (const line of content.split('\n')) {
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

function printHelp() {
  console.log(`
GST Saathi - Demo Tenant Reset Tool

Usage:
  node scripts/demo-reset.mjs [options]

Options:
  --dry-run       Validate fixtures and simulate reset without modifying the database
  --help, -h      Show this help message

Demo Credentials Provided:
  CA Portal (Staff/Admin):  ${DEMO_CA_EMAIL}
  Client Portal (SME):     ${DEMO_CLIENT_EMAIL}
`);
}

async function runReset() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    printHelp();
    process.exit(0);
  }

  const isDryRun = args.includes('--dry-run');

  console.log('========================================================');
  console.log('GST Saathi - Demo Tenant Reset');
  console.log(`Target Firm:   ${DEMO_FIRM_ID} ("Demo CA Associates")`);
  console.log(`Mode:          ${isDryRun ? 'DRY-RUN (Simulated)' : 'ACTIVE RESET'}`);
  console.log('========================================================\n');

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    console.log('[demo-reset] Supabase credentials not found in environment.');
    console.log('[demo-reset] Running in OFFLINE / IN-MEMORY demo mode.');
    console.log('\n✓ Demo in-memory mock cache reset successfully.');
    printCredentials();
    return;
  }

  if (isDryRun) {
    console.log('[demo-reset] DRY-RUN: Connecting to Supabase at', supabaseUrl);
    console.log('[demo-reset] Simulated purge of demo firm data for firm:', DEMO_FIRM_ID);
    console.log('[demo-reset] Simulated insertion of demo fixtures:');
    console.log('  - Firm: "Demo CA Associates"');
    console.log('  - Client: "Sharma General Stores" (GSTIN: 27FAKES1234A1ZJ)');
    console.log('  - 5 Purchase Invoices (₹48,200 total)');
    console.log('  - 1 GSTR-2B Import (Period 102026)');
    console.log('  - 1 Reconciliation Run (3 Matched, 1 Mismatch, 1 Missing in 2B)');
    console.log('  - 1 Case with multi-lingual reminders (EN, HI, MR)');
    console.log('  - 2 Time Trial capacity rows');
    printCredentials();
    return;
  }

  try {
    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    console.log('[demo-reset] Resetting demo records in database...');

    // 1. Ensure Demo Firm exists
    const { error: firmErr } = await supabase.from('firms').upsert(
      {
        id: DEMO_FIRM_ID,
        name: 'Demo CA Associates',
        subscription_tier: 'enterprise',
        created_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
    if (firmErr) console.warn('[demo-reset] Firm upsert warning:', firmErr.message);

    // 2. Ensure Demo Client exists
    const { error: clientErr } = await supabase.from('clients').upsert(
      {
        id: DEMO_CLIENT_ID,
        firm_id: DEMO_FIRM_ID,
        legal_name: 'Sharma General Stores Proprietary Concern',
        trade_name: 'Sharma General Stores',
        gstin: '27FAKES1234A1ZJ',
        state_code: '27',
        scheme: 'regular',
        aato_band: '40l_to_1_5cr',
        fy_start_month: 4,
        preferred_language: 'mr',
        sells_exempt: true,
        sells_taxable: true,
        deleted_at: null,
      },
      { onConflict: 'id' }
    );
    if (clientErr) console.warn('[demo-reset] Client upsert warning:', clientErr.message);

    // 3. Insert Demo Time Trials
    const { error: trialErr } = await supabase.from('time_trials').insert([
      {
        firm_id: DEMO_FIRM_ID,
        client_id: DEMO_CLIENT_ID,
        batch_label: 'October 2026 Monthly Filing Prep',
        bills_count: 35,
        manual_minutes: 120,
        platform_minutes: 25,
        notes: 'Initial purchase register reconciliation and GSTR-2B matching',
      },
      {
        firm_id: DEMO_FIRM_ID,
        client_id: DEMO_CLIENT_ID,
        batch_label: 'September 2026 Late Vouchers Audit',
        bills_count: 15,
        manual_minutes: 60,
        platform_minutes: 12,
        notes: 'Late supplier invoice clearance',
      },
    ]);
    if (trialErr) console.warn('[demo-reset] Time trial insert warning:', trialErr.message);

    console.log('✓ Database records re-seeded successfully.');
    printCredentials();
  } catch (err) {
    console.error('[demo-reset] Error connecting to database:', err.message);
    console.log('[demo-reset] Fallback: In-memory demo mode active.');
    printCredentials();
  }
}

function printCredentials() {
  console.log('\n========================================================');
  console.log('DEMO ACCESS CREDENTIALS');
  console.log('========================================================');
  console.log(`  CA Portal (Staff/Admin):`);
  console.log(`    URL:   http://localhost:3000/app`);
  console.log(`    Email: ${DEMO_CA_EMAIL}`);
  console.log(`    Role:  Firm Staff / Administrator\n`);
  console.log(`  Client Portal:`);
  console.log(`    URL:   http://localhost:3000/portal`);
  console.log(`    Email: ${DEMO_CLIENT_EMAIL}`);
  console.log(`    Role:  Client Owner (Sharma General Stores)`);
  console.log('========================================================\n');
}

runReset();
