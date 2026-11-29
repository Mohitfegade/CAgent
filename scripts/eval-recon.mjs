#!/usr/bin/env node

/**
 * scripts/eval-recon.mjs
 *
 * Evaluation harness for the GST Saathi deterministic multi-pass reconciliation engine.
 * Imports and executes the REAL reconciliation, classification, normalization, and ITC-risk
 * modules from `src/` via a lightweight Node ESM TypeScript loader.
 *
 * Evaluates performance on the synthetic ground-truth invoices in `supabase/fixtures/synthetic/`
 * plus a deterministic synthetic `period_shift` slice if absent from the manifest.
 *
 * Outputs:
 * - Writes `eval/results/eval-recon.json`
 * - Prints clean ASCII summary table to console
 *
 * Usage:
 *   node scripts/eval-recon.mjs
 *   node scripts/eval-recon.mjs --verbose
 *   node scripts/eval-recon.mjs --out eval/results/eval-recon.json
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire, register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// ============================================================================
// Node ESM Loader for TypeScript `src/` Modules, `@/*` Aliases & `server-only`
// ============================================================================

function registerSrcLoader(repoRoot) {
  const require = createRequire(import.meta.url);
  const tsModulePath = pathToFileURL(require.resolve('typescript')).href;

  const loaderSource = `
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from ${JSON.stringify(tsModulePath)};

const SRC_DIR = ${JSON.stringify(path.join(repoRoot, 'src'))};

function resolveTsTarget(candidate) {
  const exts = ['', '.ts', '.tsx', '.mts', '.js', '.mjs', '.json'];
  for (const ext of exts) {
    const full = candidate + ext;
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      return full;
    }
  }
  if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
    for (const idx of ['index.ts', 'index.tsx', 'index.mts', 'index.js', 'index.mjs']) {
      const full = path.join(candidate, idx);
      if (fs.existsSync(full) && fs.statSync(full).isFile()) {
        return full;
      }
    }
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'server-only') {
    return { url: 'data:text/javascript,export default {};', shortCircuit: true };
  }
  if (specifier.startsWith('@/')) {
    const resolved = resolveTsTarget(path.join(SRC_DIR, specifier.slice(2)));
    if (resolved) {
      return { url: pathToFileURL(resolved).href, shortCircuit: true };
    }
  }
  if (
    (specifier.startsWith('./') || specifier.startsWith('../')) &&
    context.parentURL &&
    context.parentURL.startsWith('file:') &&
    !context.parentURL.includes('/node_modules/')
  ) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    const resolved = resolveTsTarget(path.resolve(parentDir, specifier));
    if (resolved) {
      return { url: pathToFileURL(resolved).href, shortCircuit: true };
    }
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.startsWith('data:')) {
    return nextLoad(url, context);
  }
  if (url.startsWith('file:')) {
    const filePath = fileURLToPath(url);
    if (!filePath.includes(path.sep + 'node_modules' + path.sep)) {
      if (filePath.endsWith('.json')) {
        const json = fs.readFileSync(filePath, 'utf8');
        return { format: 'module', source: 'export default ' + json + ';', shortCircuit: true };
      }
      if (filePath.endsWith('.ts') || filePath.endsWith('.tsx') || filePath.endsWith('.mts')) {
        const source = fs.readFileSync(filePath, 'utf8');
        const result = ts.transpileModule(source, {
          fileName: filePath,
          compilerOptions: {
            module: ts.ModuleKind.ESNext,
            target: ts.ScriptTarget.ES2022,
            jsx: ts.JsxEmit.ReactJSX,
            esModuleInterop: true,
          },
        });
        return { format: 'module', source: result.outputText, shortCircuit: true };
      }
    }
  }
  return nextLoad(url, context);
}
`;

  register(
    `data:text/javascript,${encodeURIComponent(loaderSource)}`,
    pathToFileURL(path.join(repoRoot, 'package.json')).href
  );
}

registerSrcLoader(rootDir);

// ============================================================================
// Import REAL Reconciliation, Classification & Risk Modules from `src/`
// ============================================================================

const { normalizeInvoiceNo, normalizeGstin, parsePortalDate } = await import(
  '@/lib/gstr2b/normalize'
);
const { matchInvoices } = await import('@/lib/recon/matcher');
const { classifyReconciliationResults } = await import('@/lib/recon/classifier');
const { calculateItcAtRiskReport } = await import('@/lib/recon/itc-risk');
const { clearRulesCache } = await import('@/lib/rules/lookup');
const { getRule } = await import('@/lib/rules/engine');

// Rules test-loader backed by rules/*.json on disk (src/lib/rules/test-loader.ts)
let testRulesClient = undefined;
const testLoaderPath = path.join(rootDir, 'src', 'lib', 'rules', 'test-loader.ts');
if (fs.existsSync(testLoaderPath)) {
  const testLoaderMod = await import('@/lib/rules/test-loader');
  const factory =
    testLoaderMod.createRulesTestSupabaseClient ||
    testLoaderMod.createTestRulesClient ||
    testLoaderMod.createRulesTestClient ||
    testLoaderMod.createTestSupabaseClient ||
    testLoaderMod.getTestRulesClient ||
    testLoaderMod.default;
  if (typeof factory === 'function') {
    testRulesClient = factory({ rulesDir: path.join(rootDir, 'rules') });
  } else if (testLoaderMod.testRulesClient) {
    testRulesClient = testLoaderMod.testRulesClient;
  } else {
    throw new Error('src/lib/rules/test-loader.ts exists but no known client factory export was found.');
  }
}

// ============================================================================
// CLI Argument Parsing
// ============================================================================

const args = process.argv.slice(2);
const verbose = args.includes('--verbose') || args.includes('-v');

function getArgValue(name, defaultValue) {
  const idx = args.indexOf(name);
  if (idx !== -1 && idx + 1 < args.length) {
    return args[idx + 1];
  }
  return defaultValue;
}

const fixturesDir = getArgValue(
  '--fixtures',
  path.join(rootDir, 'supabase', 'fixtures', 'synthetic')
);
const outPath = getArgValue(
  '--out',
  path.join(rootDir, 'eval', 'results', 'eval-recon.json')
);

// ============================================================================
// Deterministic Synthetic Period-Shift Slice
// ============================================================================

const SYNTHETIC_PS_VENDORS = [
  { gstin: '27AAPFU9391F1ZF', name: 'National Paper Mills Ltd', state: '27' },
  { gstin: '27AAGCB2221C1ZC', name: 'Apex Stationery & Supplies', state: '27' },
  { gstin: '24DDEPK9012C1Z0', name: 'Gujarat Print & Pack Hub', state: '24' },
  { gstin: '29EEFPK3456D1ZG', name: 'Bangalore Tech Consumables', state: '29' },
  { gstin: '07FFGPK7890E1Z2', name: 'Delhi Wholesale Depot', state: '07' },
];

function buildSyntheticPeriodShiftSlice(returnPeriodFp, count = 10) {
  // For returnPeriodFp '042026' (April 2026), adjacent prior month is March 2026 ('2026-03-XX')
  const mm = parseInt(returnPeriodFp.slice(0, 2), 10) || 4;
  const yyyy = parseInt(returnPeriodFp.slice(2), 10) || 2026;
  const prevMonth = mm === 1 ? 12 : mm - 1;
  const prevYear = mm === 1 ? yyyy - 1 : yyyy;
  const prevMmStr = String(prevMonth).padStart(2, '0');

  const books = [];
  const gstr2b = [];
  const manifestItems = [];

  for (let i = 0; i < count; i++) {
    const vendor = SYNTHETIC_PS_VENDORS[i % SYNTHETIC_PS_VENDORS.length];
    const docNo = `INV-PS-${101 + i}`;
    const day = String(20 + i).padStart(2, '0');
    const docDate = `${prevYear}-${prevMmStr}-${day}`;
    const taxable = 3200 + i * 250;
    const isInterState = vendor.state !== '27';
    const igst = isInterState ? Math.round(taxable * 0.18 * 100) / 100 : 0;
    const cgst = !isInterState ? Math.round(taxable * 0.09 * 100) / 100 : 0;
    const sgst = !isInterState ? Math.round(taxable * 0.09 * 100) / 100 : 0;
    const total = taxable + igst + cgst + sgst;

    books.push({
      id: `pr-ps-${i + 1}`,
      invoice_no: docNo,
      invoice_no_norm: normalizeInvoiceNo(docNo),
      supplier_id: null,
      supplier_gstin: vendor.gstin,
      supplier_name: vendor.name,
      invoice_date: docDate,
      taxable_value: taxable,
      cgst,
      sgst,
      igst,
      cess: 0,
      total,
      is_credit_note: false,
      source: 'synthetic',
    });

    gstr2b.push({
      id: `rec-ps-${i + 1}`,
      doc_no: docNo,
      doc_no_norm: normalizeInvoiceNo(docNo),
      supplier_gstin: vendor.gstin,
      supplier_name: vendor.name,
      doc_date: docDate,
      taxable_value: taxable,
      cgst,
      sgst,
      igst,
      cess: 0,
      total,
      is_credit_note: false,
      section: 'b2b',
      return_period_fp: returnPeriodFp,
      source: 'synthetic',
    });

    manifestItems.push({
      invoice_no: docNo,
      supplier_gstin: vendor.gstin,
      defect_type: 'period_shift',
      expected_pass: 'P3_PERIOD_SHIFT',
      source: 'synthetic',
    });
  }

  return { books, gstr2b, manifestItems };
}

// ============================================================================
// Category Mapping & Ground Truth Predicates
// ============================================================================

function normalizeCategory(rawDefectType) {
  if (rawDefectType === 'none') return 'exact_match';
  if (rawDefectType === 'credit_note') return 'credit_notes';
  return rawDefectType;
}

function predictCategory(res) {
  if (res.suggestion === 'reject') return 'duplicate_in_books';
  if (res.record?.is_credit_note || res.invoice?.is_credit_note) return 'credit_notes';
  if (res.status === 'period_shift') return 'period_shift';
  if (res.status === 'fuzzy_match') return 'char_swap_o0';
  if (res.status === 'missing_in_books') return 'missing_in_books';
  if (res.status === 'missing_in_2b') return 'missing_in_2b';
  if (res.status === 'mismatch' || (res.status === 'matched' && res.match_pass === 2)) {
    return 'rounding_diff';
  }
  if (res.status === 'matched' && res.match_pass === 1) {
    if (res.invoice && res.record && res.invoice.invoice_no !== res.record.doc_no) {
      return 'format_variant';
    }
    return 'exact_match';
  }
  return 'unknown';
}

function matchesGroundTruth(cat, item, r) {
  switch (cat) {
    case 'missing_in_books':
      return r.status === 'missing_in_books' && r.suggestion === 'pending';
    case 'duplicate_in_books':
      return r.suggestion === 'reject';
    case 'credit_notes':
      return r.suggestion === 'pending' && r.deadline !== null;
    case 'exact_match':
      return r.status === 'matched' && r.match_pass === 1 && r.suggestion === 'accept';
    case 'format_variant':
      return r.status === 'matched' && r.suggestion === 'accept';
    case 'char_swap_o0':
      return r.status === 'fuzzy_match' && r.match_pass === 4 && r.suggestion === 'accept';
    case 'rounding_diff':
      if (item.diff_amount <= 1.0) {
        return r.match_pass === 2 && r.status === 'matched' && r.suggestion === 'accept';
      }
      return r.match_pass === 2 && r.status === 'mismatch' && r.suggestion === 'pending';
    case 'period_shift':
      return r.status === 'period_shift' && r.match_pass === 3 && r.suggestion === 'accept';
    case 'missing_in_2b':
      return r.status === 'missing_in_2b' && r.suggestion === 'none';
    default:
      return false;
  }
}

// ============================================================================
// Main Evaluation Runner
// ============================================================================

async function runEvaluation() {
  const startTime = Date.now();
  clearRulesCache();

  console.log('='.repeat(78));
  console.log('GST SAATHI - RECONCILIATION & IMS CLASSIFICATION EVALUATION HARNESS');
  console.log('='.repeat(78));
  console.log(`Fixtures Directory : ${path.relative(rootDir, fixturesDir)}`);

  const prPath = path.join(fixturesDir, 'purchase_register_042026.json');
  const gstr2bPath = path.join(fixturesDir, 'gstr2b_portal_042026.json');
  const manifestPath = path.join(fixturesDir, 'defects_manifest.json');

  if (!fs.existsSync(prPath) || !fs.existsSync(gstr2bPath) || !fs.existsSync(manifestPath)) {
    console.error('ERROR: Synthetic test fixtures not found. Run scripts/gen-synthetic.mjs first.');
    process.exit(1);
  }

  const purchaseRegister = JSON.parse(fs.readFileSync(prPath, 'utf8'));
  const gstr2bPortal = JSON.parse(fs.readFileSync(gstr2bPath, 'utf8'));
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const returnPeriodFp = gstr2bPortal.fp || gstr2bPortal.data?.fp || '042026';

  // Ingest Purchase Invoices using real normalizeInvoiceNo from src/lib/gstr2b/normalize.ts
  const booksInvoices = purchaseRegister.map((p, idx) => ({
    id: `pr-${idx + 1}`,
    invoice_no: p.invoice_no,
    invoice_no_norm: normalizeInvoiceNo(p.invoice_no),
    supplier_id: null,
    supplier_gstin: p.supplier_gstin,
    supplier_name: p.supplier_name,
    invoice_date: p.invoice_date,
    taxable_value: p.taxable_value,
    cgst: p.cgst,
    sgst: p.sgst,
    igst: p.igst,
    cess: p.cess,
    total: p.total,
    is_credit_note: p.is_credit_note ?? p.invoice_no.startsWith('CN-'),
  }));

  // Ingest GSTR-2B Records using real normalizeInvoiceNo & parsePortalDate
  const records = [];
  let recIdx = 1;
  for (const s of gstr2bPortal.data?.docdata?.b2b || []) {
    for (const inv of s.inv) {
      let tx = 0, cg = 0, sg = 0, ig = 0, cs = 0;
      for (const it of inv.items || []) {
        tx += it.txval || 0;
        cg += it.camt || 0;
        sg += it.samt || 0;
        ig += it.iamt || 0;
        cs += it.csamt || 0;
      }
      records.push({
        id: `rec-b2b-${recIdx++}`,
        doc_no: inv.inum,
        doc_no_norm: normalizeInvoiceNo(inv.inum),
        supplier_gstin: s.ctin,
        supplier_name: s.trdnm,
        doc_date: parsePortalDate(inv.idt),
        taxable_value: Math.round(tx * 100) / 100,
        cgst: Math.round(cg * 100) / 100,
        sgst: Math.round(sg * 100) / 100,
        igst: Math.round(ig * 100) / 100,
        cess: Math.round(cs * 100) / 100,
        total: inv.val,
        is_credit_note: false,
        section: 'b2b',
        return_period_fp: returnPeriodFp,
      });
    }
  }

  for (const s of gstr2bPortal.data?.docdata?.cdnr || []) {
    for (const nt of s.nt) {
      let tx = 0, cg = 0, sg = 0, ig = 0, cs = 0;
      for (const it of nt.items || []) {
        tx += it.txval || 0;
        cg += it.camt || 0;
        sg += it.samt || 0;
        ig += it.iamt || 0;
        cs += it.csamt || 0;
      }
      records.push({
        id: `rec-cdnr-${recIdx++}`,
        doc_no: nt.nt_num,
        doc_no_norm: normalizeInvoiceNo(nt.nt_num),
        supplier_gstin: s.ctin,
        supplier_name: s.trdnm,
        doc_date: parsePortalDate(nt.nt_dt),
        taxable_value: Math.round(tx * 100) / 100,
        cgst: Math.round(cg * 100) / 100,
        sgst: Math.round(sg * 100) / 100,
        igst: Math.round(ig * 100) / 100,
        cess: Math.round(cs * 100) / 100,
        total: nt.val,
        is_credit_note: nt.ntty === 'C',
        section: 'cdnr',
        return_period_fp: returnPeriodFp,
      });
    }
  }

  // Append synthetic period_shift test slice if manifest does not include period_shift cases
  const hasExistingPeriodShift = manifest.items.some(
    (it) => it.defect_type === 'period_shift'
  );
  let periodShiftSliceInfo = { appended: false, count: 0, source: 'fixtures' };
  const groundTruthItems = [...manifest.items];

  if (!hasExistingPeriodShift) {
    const psSlice = buildSyntheticPeriodShiftSlice(returnPeriodFp, 10);
    booksInvoices.push(...psSlice.books);
    records.push(...psSlice.gstr2b);
    groundTruthItems.push(...psSlice.manifestItems);
    periodShiftSliceInfo = {
      appended: true,
      count: psSlice.manifestItems.length,
      source: 'synthetic',
    };
  }

  console.log(`Purchase Register   : ${booksInvoices.length} invoices`);
  console.log(
    `GSTR-2B Records     : ${records.length} (${records.filter((r) => !r.is_credit_note).length} B2B + ${records.filter((r) => r.is_credit_note).length} CDNR)`
  );
  console.log(
    `Ground Truth Items  : ${groundTruthItems.length} (${periodShiftSliceInfo.appended ? `includes ${periodShiftSliceInfo.count} synthetic period_shift cases` : 'from manifest'})`
  );

  // Load tolerance from real rules registry (rules/*.json or test-loader)
  const evalDate = new Date('2026-05-15T00:00:00Z');
  const amountTolRule = await getRule('amount_tolerance', evalDate, {
    supabase: testRulesClient,
  });
  const taxableTolerance =
    typeof amountTolRule?.value === 'number' ? amountTolRule.value : 1.0;

  // Execute REAL Multi-Pass Matcher (src/lib/recon/matcher.ts)
  const matchResults = matchInvoices(booksInvoices, records, {
    taxableTolerance,
    taxTolerance: 2.0,
  });

  // Execute REAL Statutory IMS Classifier (src/lib/recon/classifier.ts)
  const classifiedResults = await classifyReconciliationResults(matchResults, {
    onDate: evalDate,
    ...(testRulesClient ? { supabase: testRulesClient } : {}),
  });

  // Execute REAL ITC-at-Risk Engine (src/lib/recon/itc-risk.ts)
  const riskReport = calculateItcAtRiskReport(matchResults);

  // ============================================================================
  // Evaluation Metric Calculation Against Ground Truth (with proper FP tracking)
  // ============================================================================

  const categories = [
    'exact_match',
    'format_variant',
    'char_swap_o0',
    'rounding_diff',
    'period_shift',
    'missing_in_2b',
    'missing_in_books',
    'duplicate_in_books',
    'credit_notes',
  ];

  const stats = {};
  for (const cat of categories) {
    stats[cat] = { tp: 0, fp: 0, fn: 0, total_ground_truth: 0 };
  }

  for (const item of groundTruthItems) {
    const cat = normalizeCategory(item.defect_type);
    if (stats[cat]) {
      stats[cat].total_ground_truth++;
    }
  }

  // Index classifiedResults by books invoice key and 2B record key
  const indexedResults = classifiedResults.map((res, idx) => ({ res, idx }));
  const booksResultsByKey = new Map();
  const recordsResultsByKey = new Map();

  for (const entry of indexedResults) {
    const { res } = entry;
    if (res.invoice) {
      const key = `${res.invoice.supplier_gstin_norm || normalizeGstin(res.invoice.supplier_gstin)}_${res.invoice.invoice_no}`;
      if (!booksResultsByKey.has(key)) booksResultsByKey.set(key, []);
      booksResultsByKey.get(key).push(entry);
    }
    if (res.record) {
      const key = `${res.record.supplier_gstin_norm || normalizeGstin(res.record.supplier_gstin)}_${res.record.doc_no}`;
      if (!recordsResultsByKey.has(key)) recordsResultsByKey.set(key, []);
      recordsResultsByKey.get(key).push(entry);
    }
  }

  const consumedResultIndices = new Set();

  // Evaluate exact_match before duplicate_in_books so duplicate keys consume matched first, reject second
  const evalOrder = [
    ...groundTruthItems.filter((it) => normalizeCategory(it.defect_type) !== 'duplicate_in_books'),
    ...groundTruthItems.filter((it) => normalizeCategory(it.defect_type) === 'duplicate_in_books'),
  ];

  for (const item of evalOrder) {
    const cat = normalizeCategory(item.defect_type);
    if (!stats[cat]) continue;

    const gstinNorm = normalizeGstin(item.supplier_gstin);
    const docNo =
      cat === 'missing_in_books'
        ? item.invoice_no || item.gstr2b_no
        : item.books_no || item.invoice_no;
    const key = `${gstinNorm}_${docNo}`;

    const candidates =
      cat === 'missing_in_books'
        ? (recordsResultsByKey.get(key) || []).filter(
            (e) => !consumedResultIndices.has(e.idx)
          )
        : (booksResultsByKey.get(key) || []).filter(
            (e) => !consumedResultIndices.has(e.idx)
          );

    // Prefer a candidate that matches the ground truth predicate
    const matchingEntry = candidates.find((e) => matchesGroundTruth(cat, item, e.res));

    if (matchingEntry) {
      consumedResultIndices.add(matchingEntry.idx);
      stats[cat].tp++;
    } else {
      stats[cat].fn++;
      // Attribute FP to whatever wrong category was emitted for this item
      const wrongEntry = candidates[0];
      if (wrongEntry) {
        consumedResultIndices.add(wrongEntry.idx);
        const predCat = predictCategory(wrongEntry.res);
        if (stats[predCat]) {
          stats[predCat].fp++;
        }
        if (verbose) {
          console.warn(
            `[MISMATCH] expected=${cat}, predicted=${predCat} (status=${wrongEntry.res.status}, pass=${wrongEntry.res.match_pass}, suggestion=${wrongEntry.res.suggestion}): ${item.supplier_gstin} ${docNo}`
          );
        }
      } else if (verbose) {
        console.warn(`[MISSING RESULT] expected=${cat}: ${item.supplier_gstin} ${docNo}`);
      }
    }
  }

  // Any remaining unconsumed results in classifiedResults are false positives
  let unlinkedFpCount = 0;
  for (const entry of indexedResults) {
    if (!consumedResultIndices.has(entry.idx)) {
      const predCat = predictCategory(entry.res);
      if (stats[predCat]) {
        stats[predCat].fp++;
      }
      unlinkedFpCount++;
      if (verbose) {
        console.warn(
          `[EXTRA FP] unlinked predicted=${predCat} (status=${entry.res.status}, suggestion=${entry.res.suggestion}) inv=${entry.res.invoice?.invoice_no ?? 'null'} rec=${entry.res.record?.doc_no ?? 'null'}`
        );
      }
    }
  }

  // Calculate Precision, Recall, and F1
  let sumP = 0,
    sumR = 0,
    sumF1 = 0;
  let totalTp = 0,
    totalFp = 0,
    totalFn = 0;

  const categoryMetrics = {};
  for (const cat of categories) {
    const { tp, fp, fn, total_ground_truth } = stats[cat];
    const precision = tp + fp > 0 ? tp / (tp + fp) : fn === 0 ? 1.0 : 0.0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 1.0;
    const f1 =
      precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

    categoryMetrics[cat] = {
      ground_truth: total_ground_truth,
      tp,
      fp,
      fn,
      precision: Math.round(precision * 1000) / 1000,
      recall: Math.round(recall * 1000) / 1000,
      f1: Math.round(f1 * 1000) / 1000,
    };

    sumP += precision;
    sumR += recall;
    sumF1 += f1;
    totalTp += tp;
    totalFp += fp;
    totalFn += fn;
  }

  const macroPrecision = sumP / categories.length;
  const macroRecall = sumR / categories.length;
  const macroF1 = sumF1 / categories.length;

  const microPrecision = totalTp + totalFp > 0 ? totalTp / (totalTp + totalFp) : 0.0;
  const microRecall = totalTp + totalFn > 0 ? totalTp / (totalTp + totalFn) : 1.0;
  const microF1 =
    microPrecision + microRecall > 0
      ? (2 * microPrecision * microRecall) / (microPrecision + microRecall)
      : 0;

  const durationMs = Date.now() - startTime;

  // Print Summary Table
  console.log('\n' + '-'.repeat(90));
  console.log(
    'Defect Category'.padEnd(22) +
      'Target'.padStart(8) +
      'TP'.padStart(7) +
      'FP'.padStart(7) +
      'FN'.padStart(7) +
      'Precision'.padStart(13) +
      'Recall'.padStart(13) +
      'F1 Score'.padStart(13)
  );
  console.log('-'.repeat(90));

  for (const cat of categories) {
    const m = categoryMetrics[cat];
    console.log(
      cat.padEnd(22) +
        String(m.ground_truth).padStart(8) +
        String(m.tp).padStart(7) +
        String(m.fp).padStart(7) +
        String(m.fn).padStart(7) +
        (m.precision * 100).toFixed(1).padStart(12) +
        '%' +
        (m.recall * 100).toFixed(1).padStart(12) +
        '%' +
        (m.f1 * 100).toFixed(1).padStart(12) +
        '%'
    );
  }

  console.log('-'.repeat(90));
  console.log(
    'OVERALL (Micro)'.padEnd(22) +
      String(groundTruthItems.length).padStart(8) +
      String(totalTp).padStart(7) +
      String(totalFp).padStart(7) +
      String(totalFn).padStart(7) +
      (microPrecision * 100).toFixed(1).padStart(12) +
      '%' +
      (microRecall * 100).toFixed(1).padStart(12) +
      '%' +
      (microF1 * 100).toFixed(1).padStart(12) +
      '%'
  );
  console.log(
    'OVERALL (Macro)'.padEnd(22) +
      String(groundTruthItems.length).padStart(8) +
      String(totalTp).padStart(7) +
      String(totalFp).padStart(7) +
      String(totalFn).padStart(7) +
      (macroPrecision * 100).toFixed(1).padStart(12) +
      '%' +
      (macroRecall * 100).toFixed(1).padStart(12) +
      '%' +
      (macroF1 * 100).toFixed(1).padStart(12) +
      '%'
  );
  console.log('-'.repeat(90));

  console.log('\nITC RISK QUANTIFICATION (from src/lib/recon/itc-risk.ts):');
  console.log(`  Total Invoices at Risk : ${riskReport.total_invoices_at_risk}`);
  console.log(
    `  Missing in 2B Risk     : ₹${riskReport.missing_in_2b_risk.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
  );
  console.log(
    `  Amount Mismatch Risk   : ₹${riskReport.mismatch_risk.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
  );
  console.log(
    `  Total ITC at Risk      : ₹${riskReport.total_itc_at_risk.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
  );
  console.log(`Execution Time           : ${durationMs}ms`);

  const report = {
    date: new Date().toISOString(),
    dataset: 'synthetic',
    execution_time_ms: durationMs,
    period_shift_slice: periodShiftSliceInfo,
    total_ground_truth_records: groundTruthItems.length,
    total_purchase_invoices: booksInvoices.length,
    total_gstr2b_records: records.length,
    unlinked_false_positives: unlinkedFpCount,
    src_modules_executed: [
      'src/lib/gstr2b/normalize.ts',
      'src/lib/recon/matcher.ts',
      'src/lib/recon/classifier.ts',
      'src/lib/recon/itc-risk.ts',
      'src/lib/rules/engine.ts',
      'src/lib/rules/lookup.ts',
      ...(testRulesClient ? ['src/lib/rules/test-loader.ts'] : []),
    ],
    overall_micro: {
      tp: totalTp,
      fp: totalFp,
      fn: totalFn,
      precision: Math.round(microPrecision * 1000) / 1000,
      recall: Math.round(microRecall * 1000) / 1000,
      f1: Math.round(microF1 * 1000) / 1000,
    },
    overall_macro: {
      precision: Math.round(macroPrecision * 1000) / 1000,
      recall: Math.round(macroRecall * 1000) / 1000,
      f1: Math.round(macroF1 * 1000) / 1000,
    },
    itc_risk: {
      total_itc_at_risk: riskReport.total_itc_at_risk,
      missing_in_2b_risk: riskReport.missing_in_2b_risk,
      mismatch_risk: riskReport.mismatch_risk,
      total_invoices_at_risk: riskReport.total_invoices_at_risk,
    },
    by_category: categoryMetrics,
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');
  console.log(`\nMachine-readable evaluation saved to: ${path.relative(rootDir, outPath)}`);
  console.log('='.repeat(78));

  return report;
}

runEvaluation().catch((err) => {
  console.error('Evaluation run failed:', err);
  process.exit(1);
});
