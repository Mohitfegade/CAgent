#!/usr/bin/env node

/**
 * scripts/eval-extraction.mjs
 *
 * Evaluation harness for the GST Saathi invoice extraction pipeline.
 * Imports and executes the REAL extraction modules from `src/` via a lightweight
 * Node ESM TypeScript loader (`node:module` `register()` + `typescript`).
 *
 * Evaluates extraction performance across the synthetic ground-truth bills in `eval/fake/`.
 *
 * Usage:
 *   node scripts/eval-extraction.mjs
 *   node scripts/eval-extraction.mjs --provider mock
 *   node scripts/eval-extraction.mjs --provider gemini
 *   node scripts/eval-extraction.mjs --fixtures eval/fake
 *   node scripts/eval-extraction.mjs --out eval/results/eval-extraction.json
 *   node scripts/eval-extraction.mjs --verbose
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
// Import REAL Extraction Modules from `src/`
// ============================================================================

const { ACCEPT_CONFIDENCE } = await import('@/lib/extraction/thresholds');
const {
  normalizeInvoiceDate,
  normalizeInvoiceNo: normalizeInvoiceNoExtraction,
  parseIndianNumber,
  suggestGstinRepair,
} = await import('@/lib/extraction/normalize');
const { normalizeInvoiceNo } = await import('@/lib/gstr2b/normalize');
const {
  validateInvoice,
  deduplicateFlags,
  hasCriticalFlags,
} = await import('@/lib/extraction/validate');
const { calculateOverallConfidence } = await import('@/lib/extraction/confidence');
const { validateGstin, calculateGstinChecksum } = await import('@/lib/gst/gstin');
const { parseExtractionResponse } = await import('@/server/extraction/parse');
const { extractedInvoiceRawSchema } = await import('@/server/extraction/schema');
const { buildExtractionPrompt } = await import('@/server/extraction/prompt');
const { resolveProvider, getExtractionProvider } = await import('@/server/extraction/providers');
const { extractMock } = await import('@/server/extraction/providers/mock');

// ============================================================================
// Environment Variable Loader (.env.local / .env)
// ============================================================================

function loadEnv() {
  const envFiles = ['.env.local', '.env'];
  for (const file of envFiles) {
    const fullPath = path.join(rootDir, file);
    if (!fs.existsSync(fullPath)) continue;
    try {
      const content = fs.readFileSync(fullPath, 'utf8');
      for (const line of content.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx === -1) continue;
        const key = trimmed.slice(0, eqIdx).trim();
        let val = trimmed.slice(eqIdx + 1).trim();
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
    } catch {
      // Continue if unreadable
    }
  }
}
loadEnv();

// Pricing rate card in INR per 1,000 tokens (estimated for benchmark comparison)
const MODEL_PRICING = {
  mock: { inputPer1k: 0.0064, outputPer1k: 0.0255 },
  gemini: { inputPer1k: 0.0064, outputPer1k: 0.0255 },
  anthropic: { inputPer1k: 0.2550, outputPer1k: 1.2750 },
};

// ============================================================================
// Real Pipeline Execution Wrapper (Normalize -> Validate -> Confidence -> Route)
// ============================================================================

function runRealNormalizeValidateAndRoute(parsedRaw, tokens, providerUsed) {
  const rawForValidation = structuredClone(parsedRaw);

  // 1. Non-destructive supplier GSTIN repair suggestion matching pipeline.ts (never overwrite raw value)
  const rawSupplierGstin = rawForValidation.supplier_gstin?.value
    ? String(rawForValidation.supplier_gstin.value).trim().toUpperCase()
    : null;
  const supplierGstin = rawSupplierGstin;
  let suggestedSupplierGstin = null;
  if (supplierGstin && !validateGstin(supplierGstin).valid) {
    const repair = suggestGstinRepair(supplierGstin);
    if (repair.repaired && validateGstin(repair.repairedGstin).valid) {
      suggestedSupplierGstin = repair.repairedGstin;
    } else if (supplierGstin.length === 15) {
      try {
        const calculated =
          supplierGstin.slice(0, 14) + calculateGstinChecksum(supplierGstin.slice(0, 14));
        if (validateGstin(calculated).valid) {
          suggestedSupplierGstin = calculated;
        }
      } catch {
        // Ignore checksum calculation failures
      }
    }
  }

  // 2. Buyer GSTIN (non-destructive)
  const rawBuyerGstin = rawForValidation.buyer_gstin?.value
    ? String(rawForValidation.buyer_gstin.value).trim().toUpperCase()
    : null;
  const buyerGstin = rawBuyerGstin;

  // 3. Invoice number normalization via real src/lib/gstr2b/normalize.ts & src/lib/extraction/normalize/text.ts
  const rawInvoiceNo =
    rawForValidation.invoice_no?.value != null
      ? String(rawForValidation.invoice_no.value).trim()
      : null;
  const invoiceNoNorm = rawInvoiceNo ? normalizeInvoiceNo(rawInvoiceNo) : null;
  const invoiceNoNormExt = rawInvoiceNo ? normalizeInvoiceNoExtraction(rawInvoiceNo) : null;

  // 4. Date normalization via real src/lib/extraction/normalize/dates.ts
  const rawDate =
    rawForValidation.invoice_date?.value != null
      ? String(rawForValidation.invoice_date.value).trim()
      : '';
  let invoiceDate = null;
  let isDateMissing = false;
  let isDateUnreadable = false;
  if (!rawDate) {
    isDateMissing = true;
  } else {
    const dateRes = normalizeInvoiceDate(rawDate);
    if (dateRes.unreadable || !dateRes.normalized) {
      isDateUnreadable = true;
    } else {
      invoiceDate = dateRes.normalized;
    }
  }

  // 5. Numeric normalization via real src/lib/extraction/normalize/numbers.ts
  const parseNullableNumber = (field) =>
    field?.value !== null && field?.value !== undefined
      ? parseIndianNumber(field.value)
      : null;

  const header = {
    supplier_name: rawForValidation.supplier_name?.value ?? null,
    supplier_gstin: supplierGstin,
    suggested_supplier_gstin: suggestedSupplierGstin,
    supplier_address: rawForValidation.supplier_address?.value ?? null,
    buyer_name: rawForValidation.buyer_name?.value ?? null,
    buyer_gstin: buyerGstin,
    invoice_no: rawInvoiceNo,
    invoice_no_norm: invoiceNoNorm,
    invoice_no_norm_ext: invoiceNoNormExt,
    invoice_date: invoiceDate,
    place_of_supply: rawForValidation.place_of_supply?.value ?? null,
    is_tax_invoice: rawForValidation.is_tax_invoice?.value ?? true,
    is_bill_of_supply: rawForValidation.is_bill_of_supply?.value ?? false,
    is_credit_note: rawForValidation.is_credit_note?.value ?? false,
    taxable_value: parseNullableNumber(rawForValidation.taxable_value),
    cgst: parseNullableNumber(rawForValidation.cgst),
    sgst: parseNullableNumber(rawForValidation.sgst),
    igst: parseNullableNumber(rawForValidation.igst),
    cess: parseNullableNumber(rawForValidation.cess),
    round_off: parseNullableNumber(rawForValidation.round_off),
    total: parseNullableNumber(rawForValidation.total),
  };

  // 6. Real statutory & arithmetic validation via src/lib/extraction/validate/index.ts
  const rawFlags = validateInvoice(rawForValidation, rawForValidation.line_items, {
    currentDate: new Date(),
  });

  if (isDateMissing && !rawFlags.some((f) => f.code === 'date_missing')) {
    rawFlags.push({
      code: 'date_missing',
      severity: 'critical',
      field: 'invoice_date',
      message: 'Invoice issuance date is missing',
    });
  }
  if (isDateUnreadable && !rawFlags.some((f) => f.code === 'date_unreadable')) {
    rawFlags.push({
      code: 'date_unreadable',
      severity: 'critical',
      field: 'invoice_date',
      message: 'Invoice date could not be parsed into a calendar date',
      actual: rawDate,
    });
  }

  // 7. Real composite confidence via src/lib/extraction/confidence.ts
  const preLowConfFlags = deduplicateFlags(rawFlags);
  const overallConfidence = calculateOverallConfidence(rawForValidation, preLowConfFlags);

  if (
    overallConfidence < ACCEPT_CONFIDENCE &&
    !preLowConfFlags.some((f) => f.code === 'low_confidence')
  ) {
    preLowConfFlags.push({
      code: 'low_confidence',
      severity: 'warning',
      field: 'overall_confidence',
      message: `Overall extraction confidence (${overallConfidence}) is below threshold (${ACCEPT_CONFIDENCE})`,
      actual: overallConfidence,
      expected: ACCEPT_CONFIDENCE,
    });
  }

  const flags = deduplicateFlags(preLowConfFlags);

  // 8. Real routing rule matching pipeline.ts (ACCEPT_CONFIDENCE & !hasCriticalFlags)
  const status =
    overallConfidence >= ACCEPT_CONFIDENCE && !hasCriticalFlags(flags)
      ? 'draft'
      : 'needs_review';

  return {
    header,
    lines: rawForValidation.line_items || [],
    overallConfidence,
    flags,
    status,
    tokens,
    providerUsed,
  };
}

async function extractFixture(fixture, filename, requestedProvider) {
  const effectiveProvider = resolveProvider(requestedProvider);

  if (requestedProvider !== 'mock' && effectiveProvider === 'mock') {
    console.warn(
      `[WARN] Requested provider '${requestedProvider}' has no API key configured; resolveProvider() resolved to 'mock' for ${fixture.id}`
    );
  }

  if (effectiveProvider === 'mock') {
    // Feed fixture's raw_extracted JSON through real parseExtractionResponse() + Zod schema
    const rawJsonText = JSON.stringify(fixture.raw_extracted);
    const parsedRaw = parseExtractionResponse(rawJsonText);

    const simulatedInputTokens = Math.max(
      800,
      (fixture.raw_input?.ocr_text || '').length * 3 + 1200
    );
    const simulatedOutputTokens = Math.max(
      300,
      Math.round(rawJsonText.length / 3)
    );

    return runRealNormalizeValidateAndRoute(
      parsedRaw,
      { input: simulatedInputTokens, output: simulatedOutputTokens },
      effectiveProvider
    );
  }

  // Live provider path (gemini / anthropic) via real provider + parseExtractionResponse
  const extractor = getExtractionProvider(effectiveProvider);
  const ocrText = fixture.raw_input?.ocr_text || '';
  const prompt = buildExtractionPrompt({
    documentOriginalName: filename,
  });

  const providerResult = await extractor.extract({
    buffer: Buffer.from(ocrText, 'utf8'),
    mimeType: 'text/plain',
    fileName: filename,
    prompt,
    schema: extractedInvoiceRawSchema,
  });

  const parsedRaw = parseExtractionResponse(providerResult.rawText);

  return runRealNormalizeValidateAndRoute(
    parsedRaw,
    {
      input: providerResult.tokens?.prompt ?? 1500,
      output: providerResult.tokens?.completion ?? 400,
    },
    providerResult.provider
  );
}

// ============================================================================
// Evaluation Core & Metrics Computation
// ============================================================================

export function evaluateBill(fixture, extracted, modelPricing) {
  const gt = fixture.ground_truth;
  const ext = extracted.header;

  // 1. Exact Field Matches
  const fieldMatches = {
    supplier_gstin: gt.supplier_gstin === ext.supplier_gstin,
    invoice_no: gt.invoice_no === ext.invoice_no,
    invoice_date: gt.invoice_date === ext.invoice_date,
    taxable_value:
      gt.taxable_value === ext.taxable_value ||
      (gt.taxable_value !== null &&
        ext.taxable_value !== null &&
        Math.abs(gt.taxable_value - ext.taxable_value) < 0.01),
    total:
      gt.total === ext.total ||
      (gt.total !== null &&
        ext.total !== null &&
        Math.abs(gt.total - ext.total) < 0.01),
  };

  // Normalized invoice number check via src/lib/gstr2b/normalize.ts
  const normalizedInvoiceNoMatch =
    gt.invoice_no === null
      ? ext.invoice_no_norm === null
      : ext.invoice_no_norm === normalizeInvoiceNo(gt.invoice_no);

  // 2. Status Match
  const statusMatch = gt.expected_status === extracted.status;

  // 3. Flags Raised vs Expected
  const actualFlagCodes = extracted.flags.map((f) => f.code);
  const expectedFlagCodes = gt.expected_flags || [];

  // 4. Silent Error Detection
  const silentErrors = [];
  if (!fieldMatches.supplier_gstin && gt.supplier_gstin !== null) {
    const flagged =
      actualFlagCodes.includes('supplier_gstin_invalid') ||
      actualFlagCodes.includes('supplier_gstin_missing');
    if (!flagged && extracted.status === 'draft') {
      silentErrors.push(
        `Supplier GSTIN mismatch (${ext.supplier_gstin} vs expected ${gt.supplier_gstin}) without validation flag`
      );
    }
  }
  if (!fieldMatches.invoice_no && gt.invoice_no !== null) {
    const flagged = actualFlagCodes.includes('invoice_no_missing');
    if (!flagged && extracted.status === 'draft') {
      silentErrors.push(
        `Invoice No mismatch (${ext.invoice_no} vs expected ${gt.invoice_no}) without validation flag`
      );
    }
  }
  if (!fieldMatches.invoice_date && gt.invoice_date !== null) {
    const flagged =
      actualFlagCodes.includes('date_missing') ||
      actualFlagCodes.includes('date_unreadable');
    if (!flagged && extracted.status === 'draft') {
      silentErrors.push(
        `Invoice Date mismatch (${ext.invoice_date} vs expected ${gt.invoice_date}) without validation flag`
      );
    }
  }
  if (!fieldMatches.taxable_value && gt.taxable_value !== null) {
    const flagged =
      actualFlagCodes.includes('totals_mismatch') ||
      actualFlagCodes.includes('line_math_mismatch');
    if (!flagged && extracted.status === 'draft') {
      silentErrors.push(
        `Taxable value mismatch (${ext.taxable_value} vs expected ${gt.taxable_value}) without validation flag`
      );
    }
  }
  if (!fieldMatches.total && gt.total !== null) {
    const flagged =
      actualFlagCodes.includes('grand_total_mismatch') ||
      actualFlagCodes.includes('totals_mismatch');
    if (!flagged && extracted.status === 'draft') {
      silentErrors.push(
        `Total amount mismatch (${ext.total} vs expected ${gt.total}) without validation flag`
      );
    }
  }

  // 5. Cost in INR
  const costInr =
    (extracted.tokens.input / 1000) * modelPricing.inputPer1k +
    (extracted.tokens.output / 1000) * modelPricing.outputPer1k;

  return {
    id: fixture.id,
    title: fixture.title,
    category: fixture.category,
    expected_status: gt.expected_status,
    actual_status: extracted.status,
    status_match: statusMatch,
    confidence: extracted.overallConfidence,
    field_matches: fieldMatches,
    suggested_supplier_gstin: ext.suggested_supplier_gstin ?? null,
    suggested_supplier_gstin_matches_gt: ext.suggested_supplier_gstin
      ? ext.suggested_supplier_gstin === gt.supplier_gstin
      : null,
    normalized_invoice_no_match: normalizedInvoiceNoMatch,
    flags_raised: actualFlagCodes,
    expected_flags: expectedFlagCodes,
    has_silent_error: silentErrors.length > 0,
    silent_error_details: silentErrors,
    tokens: extracted.tokens,
    cost_inr: Number(costInr.toFixed(4)),
  };
}

// ============================================================================
// Main Evaluation Runner
// ============================================================================

export async function runEvaluation(options = {}) {
  const requestedProvider =
    options.provider || process.env.EXTRACTION_PROVIDER || 'mock';
  const effectiveProvider = resolveProvider(requestedProvider);
  const fixturesDir = options.fixturesDir || path.join(rootDir, 'eval', 'fake');
  const resultsFile =
    options.resultsFile || path.join(rootDir, 'eval', 'results', 'eval-extraction.json');
  const isVerbose = Boolean(options.verbose);

  if (!fs.existsSync(fixturesDir)) {
    throw new Error(`Fixtures directory not found: ${fixturesDir}`);
  }

  const fixtureFiles = fs
    .readdirSync(fixturesDir)
    .filter((f) => f.endsWith('.json'))
    .sort();

  if (fixtureFiles.length === 0) {
    throw new Error(`No fixture files found in ${fixturesDir}`);
  }

  // Smoke-verify mockProvider + parseExtractionResponse pipeline path when in mock mode
  if (effectiveProvider === 'mock') {
    const mockRes = await extractMock({
      buffer: Buffer.from('TAX INVOICE', 'utf8'),
      mimeType: 'text/plain',
      fileName: 'bill-01-standard.pdf',
      prompt: 'Extract invoice',
    });
    parseExtractionResponse(mockRes.rawText);
  }

  const modelPricing = MODEL_PRICING[effectiveProvider] || MODEL_PRICING.mock;
  const billResults = [];
  const startTime = Date.now();

  for (const filename of fixtureFiles) {
    const filePath = path.join(fixturesDir, filename);
    const fixture = JSON.parse(fs.readFileSync(filePath, 'utf8'));

    const extracted = await extractFixture(fixture, filename, requestedProvider);
    const evalResult = evaluateBill(fixture, extracted, modelPricing);
    billResults.push(evalResult);
  }

  const totalTimeMs = Date.now() - startTime;
  const totalBills = billResults.length;

  // Aggregate Metrics
  const matchSums = {
    supplier_gstin: 0,
    invoice_no: 0,
    invoice_date: 0,
    taxable_value: 0,
    total: 0,
  };

  let totalFieldChecks = 0;
  let totalFieldMatches = 0;
  let needsReviewCount = 0;
  let statusMatchCount = 0;
  let silentErrorCount = 0;
  let totalCostInr = 0;

  for (const res of billResults) {
    for (const [field, matched] of Object.entries(res.field_matches)) {
      totalFieldChecks++;
      if (matched) {
        totalFieldMatches++;
        matchSums[field]++;
      }
    }
    if (res.actual_status === 'needs_review') needsReviewCount++;
    if (res.status_match) statusMatchCount++;
    if (res.has_silent_error) silentErrorCount++;
    totalCostInr += res.cost_inr;
  }

  const fieldExactMatchRates = {
    supplier_gstin: Number(((matchSums.supplier_gstin / totalBills) * 100).toFixed(2)),
    invoice_no: Number(((matchSums.invoice_no / totalBills) * 100).toFixed(2)),
    invoice_date: Number(((matchSums.invoice_date / totalBills) * 100).toFixed(2)),
    taxable_value: Number(((matchSums.taxable_value / totalBills) * 100).toFixed(2)),
    total: Number(((matchSums.total / totalBills) * 100).toFixed(2)),
  };

  const normalizedMatchRate = Number(((totalFieldMatches / totalFieldChecks) * 100).toFixed(2));
  const reviewRoutingRate = Number(((needsReviewCount / totalBills) * 100).toFixed(2));
  const routingAccuracy = Number(((statusMatchCount / totalBills) * 100).toFixed(2));
  const silentErrorRate = Number(((silentErrorCount / totalBills) * 100).toFixed(2));
  const avgCostInr = Number((totalCostInr / totalBills).toFixed(4));

  const summary = {
    date: new Date().toISOString(),
    dataset: 'synthetic',
    provider: effectiveProvider,
    requested_provider: requestedProvider,
    total_bills: totalBills,
    processing_time_ms: totalTimeMs,
    src_modules_executed: [
      'src/lib/extraction/thresholds.ts',
      'src/lib/extraction/normalize/index.ts',
      'src/lib/gstr2b/normalize.ts',
      'src/lib/gst/gstin.ts',
      'src/lib/extraction/validate/index.ts',
      'src/lib/extraction/confidence.ts',
      'src/server/extraction/parse.ts',
      'src/server/extraction/schema.ts',
      'src/server/extraction/providers/index.ts',
      'src/server/extraction/providers/mock.ts',
    ],
    metrics: {
      field_exact_match_rates: fieldExactMatchRates,
      normalized_match_rate: normalizedMatchRate,
      review_routing_rate: reviewRoutingRate,
      review_routing_count: needsReviewCount,
      routing_accuracy: routingAccuracy,
      silent_error_rate: silentErrorRate,
      silent_errors_count: silentErrorCount,
      avg_cost_inr_per_bill: avgCostInr,
      total_cost_inr: Number(totalCostInr.toFixed(4)),
    },
    bill_results: billResults,
  };

  const resultsDir = path.dirname(resultsFile);
  if (!fs.existsSync(resultsDir)) {
    fs.mkdirSync(resultsDir, { recursive: true });
  }
  fs.writeFileSync(resultsFile, JSON.stringify(summary, null, 2), 'utf8');

  printAsciiSummary(summary, resultsFile, isVerbose);

  return summary;
}

function printAsciiSummary(summary, resultsFile, isVerbose) {
  console.log('\n========================================================================================');
  console.log('                          GST SAATHI EXTRACTION EVALUATION HARNESS                      ');
  console.log('========================================================================================');
  console.log(
    `Dataset: ${summary.dataset.toUpperCase()} | Provider: ${summary.provider.toUpperCase()} | Fixtures: ${summary.total_bills} bills | Elapsed: ${summary.processing_time_ms}ms`
  );
  console.log('----------------------------------------------------------------------------------------');

  console.log(
    'Bill ID'.padEnd(30) +
      'Exp Status'.padEnd(14) +
      'Act Status'.padEnd(14) +
      'GSTIN  Inv#   Date   Tax    Tot  ' +
      'Silent Err  Cost (₹)'
  );
  console.log('----------------------------------------------------------------------------------------');

  for (const b of summary.bill_results) {
    const idShort = b.id.replace(/^bill-/, '').slice(0, 28).padEnd(30);
    const expStat = b.expected_status.padEnd(14);
    const actStat = (b.actual_status + (b.status_match ? ' ✓' : ' ✗')).padEnd(14);

    const mGst = b.field_matches.supplier_gstin ? '✓' : '✗';
    const mInv = b.field_matches.invoice_no ? '✓' : '✗';
    const mDat = b.field_matches.invoice_date ? '✓' : '✗';
    const mTax = b.field_matches.taxable_value ? '✓' : '✗';
    const mTot = b.field_matches.total ? '✓' : '✗';
    const fieldsStr = `${mGst}      ${mInv}      ${mDat}      ${mTax}      ${mTot}   `;

    const silentStr = (b.has_silent_error ? 'FAIL ⚠️' : 'PASS ✓').padEnd(12);
    const costStr = `₹${b.cost_inr.toFixed(4)}`;

    console.log(`${idShort}${expStat}${actStat}${fieldsStr}${silentStr}${costStr}`);

    if (isVerbose && b.flags_raised.length > 0) {
      console.log(`   └─ Flags: [${b.flags_raised.join(', ')}] (conf=${b.confidence})`);
    }
  }

  console.log('========================================================================================');
  console.log('                                  AGGREGATE METRICS SUMMARY                             ');
  console.log('========================================================================================');
  console.log(` • Supplier GSTIN Exact Match Rate : ${summary.metrics.field_exact_match_rates.supplier_gstin.toFixed(1)}%`);
  console.log(` • Invoice No Exact Match Rate     : ${summary.metrics.field_exact_match_rates.invoice_no.toFixed(1)}%`);
  console.log(` • Invoice Date Exact Match Rate   : ${summary.metrics.field_exact_match_rates.invoice_date.toFixed(1)}%`);
  console.log(` • Taxable Value Exact Match Rate  : ${summary.metrics.field_exact_match_rates.taxable_value.toFixed(1)}%`);
  console.log(` • Total Amount Exact Match Rate   : ${summary.metrics.field_exact_match_rates.total.toFixed(1)}%`);
  console.log('----------------------------------------------------------------------------------------');
  console.log(` • Overall Normalized Match Rate   : ${summary.metrics.normalized_match_rate.toFixed(2)}%`);
  console.log(` • Review Routing Rate             : ${summary.metrics.review_routing_rate.toFixed(2)}% (${summary.metrics.review_routing_count} / ${summary.total_bills} bills flagged for review)`);
  console.log(` • Status Routing Accuracy         : ${summary.metrics.routing_accuracy.toFixed(2)}%`);
  console.log(` • SILENT-ERROR RATE               : ${summary.metrics.silent_error_rate === 0 ? '0.00% [SAFE / PASSED]' : `${summary.metrics.silent_error_rate}% [ALERT: UNFLAGGED DISCREPANCIES]`}`);
  console.log(` • Average Cost per Bill           : ₹${summary.metrics.avg_cost_inr_per_bill.toFixed(4)} INR`);
  console.log(` • Total Evaluation Cost           : ₹${summary.metrics.total_cost_inr.toFixed(4)} INR`);
  console.log('========================================================================================');
  console.log(`Summary report written to: ${path.relative(rootDir, resultsFile)}\n`);
}

// ============================================================================
// CLI Argument Parsing & Direct Execution Guard
// ============================================================================

const isDirectCli =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectCli) {
  const args = process.argv.slice(2);
  const options = {};

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--provider' && args[i + 1]) {
      options.provider = args[++i];
    } else if (arg === '--fixtures' && args[i + 1]) {
      options.fixturesDir = path.resolve(args[++i]);
    } else if (arg === '--out' && args[i + 1]) {
      options.resultsFile = path.resolve(args[++i]);
    } else if (arg === '--verbose' || arg === '-v') {
      options.verbose = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(`
GST Saathi Extraction Evaluation Harness

Usage:
  node scripts/eval-extraction.mjs [options]

Options:
  --provider <name>    Extraction provider to test ('mock' [default], 'gemini', 'anthropic')
  --fixtures <path>    Path to fixtures directory (default: eval/fake)
  --out <path>         Path to write summary JSON (default: eval/results/eval-extraction.json)
  --verbose, -v        Print detailed flags and extraction telemetry
  --help, -h           Show this help text
`);
      process.exit(0);
    }
  }

  runEvaluation(options).catch((err) => {
    console.error('\nEvaluation failed with error:\n', err);
    process.exit(1);
  });
}
