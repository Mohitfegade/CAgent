#!/usr/bin/env node

/**
 * scripts/run-rule-tests.mjs
 *
 * Statutory Rules Test Benchmark Runner for GST Saathi.
 *
 * Runs the statutory rules vitest test suite (`src/lib/rules/__tests__`)
 * using vitest with the JSON reporter, formats the results according to the
 * benchmark specification, and writes the structured output to
 * `eval/results/rules.json`.
 *
 * Usage:
 *   node scripts/run-rule-tests.mjs
 *   node scripts/run-rule-tests.mjs --verbose
 *   node scripts/run-rule-tests.mjs --out eval/results/rules.json
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// -----------------------------------------------------------------------------
// 1. Resolve Project Root
// -----------------------------------------------------------------------------
function resolveProjectRoot() {
  const candidates = [
    path.resolve(__dirname, '..'),
    path.resolve(process.cwd()),
    path.resolve(process.cwd(), 'GST-Sathi-main'),
    path.resolve(__dirname, '../GST-Sathi-main'),
  ];
  for (const candidate of candidates) {
    if (
      fs.existsSync(path.join(candidate, 'package.json')) &&
      fs.existsSync(path.join(candidate, 'src', 'lib', 'rules'))
    ) {
      return candidate;
    }
  }
  return path.resolve(__dirname, '..');
}

const projectRoot = resolveProjectRoot();

// -----------------------------------------------------------------------------
// 2. Parse CLI Arguments
// -----------------------------------------------------------------------------
const args = process.argv.slice(2);
let customOutPath = null;
let verbose = false;

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out' && args[i + 1]) {
    customOutPath = args[++i];
  } else if (args[i] === '--verbose' || args[i] === '-v') {
    verbose = true;
  } else if (args[i] === '--help' || args[i] === '-h') {
    console.log(`
GST Saathi - Statutory Rules Benchmark Runner

Usage:
  node scripts/run-rule-tests.mjs [options]

Options:
  --out <path>    Custom output destination for rules.json (default: eval/results/rules.json)
  --verbose, -v   Print detailed per-test execution results
  --help, -h      Show this help message
`);
    process.exit(0);
  }
}

const outputPath = customOutPath
  ? path.resolve(process.cwd(), customOutPath)
  : path.join(projectRoot, 'eval', 'results', 'rules.json');

// -----------------------------------------------------------------------------
// 3. Rule ID & Statutory Citation Extraction
// -----------------------------------------------------------------------------
function extractRuleId(test) {
  const fullText = [
    ...(test.ancestorTitles || []),
    test.title || '',
    test.fullName || '',
  ].join(' ').toLowerCase();

  // 1. Direct match for RULE-XX
  const ruleMatch = fullText.match(/\b(rule-\d+)\b/i);
  if (ruleMatch) {
    return ruleMatch[1].toUpperCase();
  }

  // 2. Specific rule key & functional matches
  if (fullText.includes('ims_deemed_acceptance_day') || fullText.includes('deemed acceptance')) return 'RULE-10';
  if (fullText.includes('pending_cap_periods_qrmp') || fullText.includes('qrmp credit notes')) return 'RULE-11';
  if (fullText.includes('pending_cap_periods') || fullText.includes('pending deadline')) return 'RULE-11';
  if (fullText.includes('amount_tolerance') || fullText.includes('money_tolerance') || fullText.includes('tolerance')) return 'RULE-07';
  if (fullText.includes('rule_37') || fullText.includes('rule 37') || fullText.includes('180')) return 'RULE-06';
  if (fullText.includes('section_43bh') || fullText.includes('43b(h)') || fullText.includes('43bh')) return 'RULE-13';
  if (
    fullText.includes('plausible_rate') ||
    fullText.includes('rateforitem') ||
    fullText.includes('rate for item') ||
    fullText.includes('hsn') ||
    fullText.includes('printed books') ||
    fullText.includes('exercise books') ||
    fullText.includes('pens') ||
    fullText.includes('pencils')
  ) {
    return 'RULE-04';
  }
  if (fullText.includes('reconciliation') && fullText.includes('classif')) return 'RULE-10';
  if (fullText.includes('rule_params') || fullText.includes('rules registry')) return 'RULE-REGISTRY';

  // 3. Section or Rule pattern
  const sectionMatch = fullText.match(/\b(section\s+\d+[\w()]*|rule\s+\d+[\w()]*)\b/i);
  if (sectionMatch) {
    return sectionMatch[1].toUpperCase();
  }

  return null;
}

// -----------------------------------------------------------------------------
// 4. Vitest Execution Command Resolution
// -----------------------------------------------------------------------------
function resolveVitestInvocation(root) {
  const vitestMjs = path.join(root, 'node_modules', 'vitest', 'vitest.mjs');
  if (fs.existsSync(vitestMjs)) {
    return {
      executable: process.execPath,
      args: [vitestMjs],
      shell: false,
    };
  }

  const isWindows = process.platform === 'win32';
  const binVitest = path.join(root, 'node_modules', '.bin', isWindows ? 'vitest.cmd' : 'vitest');
  if (fs.existsSync(binVitest)) {
    return {
      executable: binVitest,
      args: [],
      shell: isWindows,
    };
  }

  return {
    executable: isWindows ? 'npx.cmd' : 'npx',
    args: ['vitest'],
    shell: isWindows,
  };
}

// -----------------------------------------------------------------------------
// 5. Run Vitest & Collect JSON Output
// -----------------------------------------------------------------------------
const tempJsonPath = path.join(
  os.tmpdir(),
  `vitest-rules-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
);

const vitestTarget = 'src/lib/rules/__tests__';
const invocation = resolveVitestInvocation(projectRoot);
const vitestArgs = [
  ...invocation.args,
  'run',
  vitestTarget,
  '--reporter=json',
  `--outputFile=${tempJsonPath}`,
];

const startTime = Date.now();
let proc;
try {
  proc = spawnSync(invocation.executable, vitestArgs, {
    cwd: projectRoot,
    encoding: 'utf-8',
    shell: invocation.shell,
    maxBuffer: 50 * 1024 * 1024,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      CI: 'true',
    },
  });
} catch (err) {
  console.error(`[rules-benchmark] Failed to spawn vitest process: ${err.message}`);
  process.exit(1);
}
const durationMs = Date.now() - startTime;

// -----------------------------------------------------------------------------
// 6. Parse Vitest JSON Report
// -----------------------------------------------------------------------------
let rawData = null;
try {
  if (fs.existsSync(tempJsonPath)) {
    const rawContent = fs.readFileSync(tempJsonPath, 'utf-8');
    rawData = JSON.parse(rawContent);
  } else {
    // Fallback: check projectRoot/.vitest/json/output.json
    const defaultVitestJson = path.join(projectRoot, '.vitest', 'json', 'output.json');
    if (fs.existsSync(defaultVitestJson)) {
      const rawContent = fs.readFileSync(defaultVitestJson, 'utf-8');
      rawData = JSON.parse(rawContent);
    }
  }
} catch (err) {
  console.error(`[rules-benchmark] Error parsing vitest JSON output: ${err.message}`);
} finally {
  if (fs.existsSync(tempJsonPath)) {
    try {
      fs.unlinkSync(tempJsonPath);
    } catch {
      // Ignore temporary file cleanup failure
    }
  }
}

if (!rawData) {
  console.error('[rules-benchmark] Could not read vitest JSON output.');
  if (proc?.stdout) console.log(proc.stdout);
  if (proc?.stderr) console.error(proc.stderr);
  process.exit(1);
}

// -----------------------------------------------------------------------------
// 7. Format Output Schema
// -----------------------------------------------------------------------------
const suites = (rawData.testResults || []).map((fileResult) => {
  const relativeFilePath = path.relative(projectRoot, fileResult.name).replace(/\\/g, '/');
  const fileName = path.basename(fileResult.name);

  const tests = (fileResult.assertionResults || []).map((test) => {
    const ruleId = extractRuleId(test);
    return {
      name: test.fullName || test.title,
      title: test.title,
      ancestor_titles: test.ancestorTitles || [],
      status: test.status,
      duration_ms: typeof test.duration === 'number' ? Math.round(test.duration * 100) / 100 : 0,
      rule_id: ruleId,
      failure_messages: test.failureMessages || [],
    };
  });

  const passedTests = tests.filter((t) => t.status === 'passed').length;
  const failedTests = tests.filter((t) => t.status === 'failed').length;

  return {
    name: fileName,
    file: relativeFilePath,
    status: fileResult.status || (failedTests > 0 ? 'failed' : 'passed'),
    duration_ms:
      fileResult.endTime && fileResult.startTime
        ? Math.round(fileResult.endTime - fileResult.startTime)
        : Math.round(tests.reduce((acc, t) => acc + (t.duration_ms || 0), 0)),
    total_tests: tests.length,
    passed_tests: passedTests,
    failed_tests: failedTests,
    tests,
  };
});

const totalTests = suites.reduce((acc, s) => acc + s.total_tests, 0);
const passedTests = suites.reduce((acc, s) => acc + s.passed_tests, 0);
const failedTests = suites.reduce((acc, s) => acc + s.failed_tests, 0);

// Extract failing rule IDs / test names
const failingRulesSet = new Set();
for (const suite of suites) {
  for (const test of suite.tests) {
    if (test.status === 'failed') {
      const failingId = test.rule_id || test.title || test.name;
      failingRulesSet.add(failingId);
    }
  }
}
const failingRules = Array.from(failingRulesSet);

const outputData = {
  timestamp: new Date().toISOString(),
  total_tests: totalTests,
  passed_tests: passedTests,
  failed_tests: failedTests,
  failing_rules: failingRules,
  duration_ms: durationMs,
  suites,
};

// -----------------------------------------------------------------------------
// 8. Write Output to eval/results/rules.json
// -----------------------------------------------------------------------------
try {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(outputData, null, 2) + '\n', 'utf-8');

  // If running from outer workspace directory, mirror to cwd/eval/results/rules.json
  const cwdOutPath = path.resolve(process.cwd(), 'eval', 'results', 'rules.json');
  if (path.resolve(outputPath) !== cwdOutPath && fs.existsSync(path.resolve(process.cwd(), 'scripts'))) {
    fs.mkdirSync(path.dirname(cwdOutPath), { recursive: true });
    fs.writeFileSync(cwdOutPath, JSON.stringify(outputData, null, 2) + '\n', 'utf-8');
  }
} catch (err) {
  console.error(`[rules-benchmark] Failed to write results to ${outputPath}: ${err.message}`);
  process.exit(1);
}

// -----------------------------------------------------------------------------
// 9. Verbose and Summary Reporting
// -----------------------------------------------------------------------------
const displayOutPath = path.relative(process.cwd(), outputPath).replace(/\\/g, '/') || outputPath;

if (verbose) {
  console.log('\n--- Statutory Rules Test Suites ---');
  for (const suite of suites) {
    console.log(
      `\nSuite: ${suite.name} (${suite.passed_tests}/${suite.total_tests} passed, ${suite.duration_ms}ms)`
    );
    for (const t of suite.tests) {
      const mark = t.status === 'passed' ? '✓' : '✗';
      const ruleTag = t.rule_id ? ` [${t.rule_id}]` : '';
      console.log(`  ${mark} ${t.title}${ruleTag} (${t.duration_ms}ms)`);
      if (t.status === 'failed' && t.failure_messages?.length) {
        for (const msg of t.failure_messages) {
          console.log(`    Error: ${msg.split('\n')[0]}`);
        }
      }
    }
  }
  console.log('------------------------------------\n');
}

if (failedTests === 0) {
  console.log(
    `[rules-benchmark] ${passedTests}/${totalTests} tests passed. 0 failing rules. Output saved to ${displayOutPath}`
  );
  process.exit(0);
} else {
  console.error(
    `[rules-benchmark] ${passedTests}/${totalTests} tests passed. ${failedTests} failing tests (${failingRules.length} failing rules). Output saved to ${displayOutPath}`
  );
  console.error('[rules-benchmark] Failing rules / tests:');
  for (const rule of failingRules) {
    console.error(`  - ${rule}`);
  }
  process.exit(1);
}
