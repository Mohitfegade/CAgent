import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BenchmarkDashboard } from '@/components/benchmark/BenchmarkDashboard';
import { DatasetBadge } from '@/components/benchmark/DatasetBadge';
import { ExtractionTable } from '@/components/benchmark/ExtractionTable';
import { ReconTable } from '@/components/benchmark/ReconTable';
import { RulesSummary } from '@/components/benchmark/RulesSummary';
import type { BenchmarkRun } from '@/lib/domain/benchmark';

describe('Benchmark Dashboard UI & Components', () => {
  it('renders honest empty state when no benchmark runs exist', () => {
    const html = renderToStaticMarkup(
      <BenchmarkDashboard
        data={{
          extraction: null,
          recon: null,
          rules: null,
          allRuns: [],
          isEmpty: true,
        }}
      />
    );

    expect(html).toContain('No benchmark run yet');
    expect(html).toContain('node scripts/import-eval-results.mjs');
  });

  it('renders dataset kind badge in plain words ("synthetic" vs "real masked") without mixing', () => {
    const syntheticHtml = renderToStaticMarkup(<DatasetBadge kind="synthetic" />);
    expect(syntheticHtml).toContain('synthetic');
    expect(syntheticHtml).not.toContain('real masked');

    const realMaskedHtml = renderToStaticMarkup(<DatasetBadge kind="real_masked" />);
    expect(realMaskedHtml).toContain('real masked');
    expect(realMaskedHtml).not.toContain('synthetic');
  });

  it('renders extraction table with field exact match rates and 0.00% silent-error rate', () => {
    const mockExtractionRun: BenchmarkRun = {
      id: 'ext-run-1',
      firm_id: '11111111-1111-4111-8111-111111111111',
      kind: 'extraction',
      label: 'Synthetic 12-bill extraction eval',
      dataset_kind: 'synthetic',
      dataset_description: 'Synthetic test invoices across typical Indian SME formats',
      metrics: {
        total_bills: 12,
        silent_error_rate: 0,
        review_routing_rate: 33.33,
        avg_cost_inr_per_bill: 0.0363,
        total_cost_inr: 0.4353,
        field_exact_match_rates: {
          supplier_gstin: 91.67,
          invoice_no: 100,
          invoice_date: 100,
          taxable_value: 100,
          total: 100,
        },
      },
      created_by: null,
      created_at: '2026-11-17T10:00:00.000Z',
      deleted_at: null,
    };

    const html = renderToStaticMarkup(<ExtractionTable run={mockExtractionRun} />);

    expect(html).toContain('Document Extraction Benchmark');
    expect(html).toContain('0.00%'); // Silent-error rate
    expect(html).toContain('33.3%'); // Review routing rate
    expect(html).toContain('₹0.0363/bill');
    expect(html).toContain('Supplier GSTIN');
    expect(html).toContain('91.7%');
  });

  it('renders recon table with micro metrics and defect categories breakdown', () => {
    const mockReconRun: BenchmarkRun = {
      id: 'recon-run-1',
      firm_id: '11111111-1111-4111-8111-111111111111',
      kind: 'recon',
      label: 'Reconciliation 50-bill benchmark',
      dataset_kind: 'synthetic',
      dataset_description: '50 synthetic test pairs',
      metrics: {
        overall_micro: {
          precision: 1.0,
          recall: 1.0,
          f1: 1.0,
        },
        by_category: {
          exact_match: {
            ground_truth: 350,
            tp: 350,
            fp: 0,
            fn: 0,
            precision: 1,
            recall: 1,
            f1: 1,
          },
        },
      },
      created_by: null,
      created_at: '2026-11-17T10:00:00.000Z',
      deleted_at: null,
    };

    const html = renderToStaticMarkup(<ReconTable run={mockReconRun} />);

    expect(html).toContain('Reconciliation Matching Engine Benchmark');
    expect(html).toContain('100.0%');
    expect(html).toContain('Exact Match');
    expect(html).toContain('350');
  });

  it('renders rules summary with passed tests count and 0 failures', () => {
    const mockRulesRun: BenchmarkRun = {
      id: 'rules-run-1',
      firm_id: '11111111-1111-4111-8111-111111111111',
      kind: 'rules',
      label: 'Statutory rules vitest suite',
      dataset_kind: 'synthetic',
      dataset_description: 'Statutory rules test suite',
      metrics: {
        total_tests: 25,
        passed_tests: 25,
        failed_tests: 0,
        failing_rules: [],
        duration_ms: 798,
      },
      created_by: null,
      created_at: '2026-11-17T10:00:00.000Z',
      deleted_at: null,
    };

    const html = renderToStaticMarkup(<RulesSummary run={mockRulesRun} />);

    expect(html).toContain('Statutory Rules Verification Suite');
    expect(html).toContain('25 / 25 Passed');
    expect(html).toContain('All Statutory GST Rules Passed:');
  });
});
