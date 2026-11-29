# Benchmark Honesty Review (R1)

**Review Date:** 2026-11-17  
**Reviewer:** Automated Benchmark Honesty Reviewer  
**Scope:** `src/app/(app)/app/benchmark/`, `src/components/benchmark/`, `src/lib/benchmark/`, `scripts/import-eval-results.mjs`

---

## 1. Zero Hardcoded Metrics Verification

An exhaustive source scan was conducted on all benchmark UI components and pages to confirm that **no hardcoded accuracy figures, fabricated percentages, or synthetic pass metrics** exist in presentation code.

| Component / File | Dynamic Metric Sources | Hardcoded Metrics Found? | Status |
| :--- | :--- | :--- | :--- |
| `src/app/(app)/app/benchmark/page.tsx` | `session.firm.id`, `getBenchmarkDashboardData` | **None** | PASS |
| `src/lib/benchmark/queries.ts` | `benchmark_runs` table / `eval/results/*.json` disk fallback | **None** | PASS |
| `src/components/benchmark/BenchmarkDashboard.tsx` | Props from `BenchmarkDashboardData` | **None** | PASS |
| `src/components/benchmark/ExtractionTable.tsx` | `run.metrics.field_exact_match_rates`, `silent_error_rate`, `review_routing_rate`, `avg_cost_inr_per_bill` | **None** | PASS |
| `src/components/benchmark/ReconTable.tsx` | `run.metrics.overall_micro`, `run.metrics.by_category` | **None** | PASS |
| `src/components/benchmark/RulesSummary.tsx` | `run.metrics.total_tests`, `run.metrics.passed_tests`, `run.metrics.failing_rules` | **None** | PASS |
| `src/components/benchmark/DatasetBadge.tsx` | `run.dataset_kind` ('synthetic' \| 'real_masked') | **None** | PASS |
| `src/components/benchmark/DemoSafeBadge.tsx` | `isDemoSafeModeActive()` environment check | **None** | PASS |

---

## 2. Empty State Verification

When zero benchmark runs are present in `public.benchmark_runs` (and not in demo mock mode), the dashboard strictly displays:
- Title: **"No benchmark run yet"**
- Call to Action / Command:
  ```bash
  node scripts/import-eval-results.mjs
  ```
- Subtext clearly informing the user that metrics reflect actual ground truth runs, not marketing claims.
- **Verification Proof:** `src/tests/benchmark/benchmark-page.test.tsx` line 12:
  ```tsx
  expect(html).toContain('No benchmark run yet');
  expect(html).toContain('node scripts/import-eval-results.mjs');
  ```

---

## 3. Dataset Kind Provenance Isolation

Section 2.5 of `AGENT_HEADER.md` requires that synthetic and real masked evaluations are never mixed or conflated:
- `DatasetBadge.tsx` evaluates `kind` strictly:
  - If `kind === 'real_masked'`, renders `"real masked"` with semantic emerald styling.
  - Otherwise, renders `"synthetic"` with semantic blue styling.
- `src/tests/benchmark/benchmark-page.test.tsx` proves mutual exclusivity:
  ```tsx
  const syntheticHtml = renderToStaticMarkup(<DatasetBadge kind="synthetic" />);
  expect(syntheticHtml).toContain('synthetic');
  expect(syntheticHtml).not.toContain('real masked');

  const realMaskedHtml = renderToStaticMarkup(<DatasetBadge kind="real_masked" />);
  expect(realMaskedHtml).toContain('real masked');
  expect(realMaskedHtml).not.toContain('synthetic');
  ```

---

## 4. Silent-Error Rate Prominence

For Chartered Accountants, silent errors (wrongly parsed values with passing syntax checks) are the most dangerous failure mode under Sections 16(2)(c) and 50 of the CGST Act.
- Displayed prominently in `ExtractionTable.tsx` header with dedicated color coding (emerald if `0.00%`, destructive if `> 0`).
- Accompanied by statutory guardrail callout explaining that zero silent errors prevents tax demand notices.

---

## 5. Review Conclusion

**Verdict: FULLY COMPLIANT (PASS)**  
All displayed benchmark numbers are strictly backed by stored rows in `public.benchmark_runs` (or the underlying empirical JSON evaluations in `eval/results/*.json`). Zero invented numbers exist.
