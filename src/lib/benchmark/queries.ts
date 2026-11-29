import { createServerClient } from '@/lib/supabase/server';
import { checkIsDemoMode } from '@/lib/env';
import type { BenchmarkRun } from '@/lib/domain/benchmark';
import fs from 'node:fs';
import path from 'node:path';

export interface BenchmarkDashboardData {
  extraction: BenchmarkRun | null;
  recon: BenchmarkRun | null;
  rules: BenchmarkRun | null;
  allRuns: BenchmarkRun[];
  isEmpty: boolean;
}

/**
 * Loads eval results from local disk (eval/results/*.json) for demo fallback
 * when demo mode is active and database has no stored benchmark runs.
 */
function loadDemoBenchmarkRuns(firmId: string): BenchmarkRun[] {
  const runs: BenchmarkRun[] = [];
  const resultsDir = path.resolve(process.cwd(), 'eval', 'results');

  try {
    const extractionPath = path.join(resultsDir, 'eval-extraction.json');
    if (fs.existsSync(extractionPath)) {
      const data = JSON.parse(fs.readFileSync(extractionPath, 'utf8'));
      runs.push({
        id: 'demo-run-extraction',
        firm_id: firmId,
        kind: 'extraction',
        label: 'Synthetic 12-bill extraction eval',
        dataset_kind: 'synthetic',
        dataset_description: 'Synthetic test invoices across typical Indian SME formats',
        metrics: data.metrics || data,
        created_by: null,
        created_at: data.timestamp || new Date().toISOString(),
        deleted_at: null,
      });
    }

    const reconPath = path.join(resultsDir, 'eval-recon.json');
    if (fs.existsSync(reconPath)) {
      const data = JSON.parse(fs.readFileSync(reconPath, 'utf8'));
      runs.push({
        id: 'demo-run-recon',
        firm_id: firmId,
        kind: 'recon',
        label: 'Reconciliation 50-bill benchmark',
        dataset_kind: 'synthetic',
        dataset_description: '50 synthetic test pairs testing exact match, tolerance, period shift, and missing invoices',
        metrics: data.metrics || data,
        created_by: null,
        created_at: data.timestamp || new Date().toISOString(),
        deleted_at: null,
      });
    }

    const rulesPath = path.join(resultsDir, 'rules.json');
    if (fs.existsSync(rulesPath)) {
      const data = JSON.parse(fs.readFileSync(rulesPath, 'utf8'));
      runs.push({
        id: 'demo-run-rules',
        firm_id: firmId,
        kind: 'rules',
        label: 'Statutory rules vitest suite',
        dataset_kind: 'synthetic',
        dataset_description: 'Statutory GST rule verification vitest suite',
        metrics: data.metrics || data,
        created_by: null,
        created_at: data.timestamp || new Date().toISOString(),
        deleted_at: null,
      });
    }
  } catch (err) {
    console.warn('[benchmark-queries] Could not read demo eval files:', err);
  }

  return runs;
}

/**
 * Retrieves the latest benchmark runs for a firm across all three evaluation categories:
 * extraction, reconciliation, and statutory rules.
 */
export async function getBenchmarkDashboardData(firmId: string): Promise<BenchmarkDashboardData> {
  const supabase = await createServerClient();

  const { data } = await supabase
    .from('benchmark_runs')
    .select('*')
    .eq('firm_id', firmId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  let runs: BenchmarkRun[] = (data as BenchmarkRun[]) || [];

  // In demo mode, if database returns 0 rows, fallback to real eval JSON files on disk
  if (runs.length === 0 && checkIsDemoMode()) {
    runs = loadDemoBenchmarkRuns(firmId);
  }

  const extraction = runs.find((r) => r.kind === 'extraction') || null;
  const recon = runs.find((r) => r.kind === 'recon') || null;
  const rules = runs.find((r) => r.kind === 'rules') || null;

  return {
    extraction,
    recon,
    rules,
    allRuns: runs,
    isEmpty: runs.length === 0,
  };
}
