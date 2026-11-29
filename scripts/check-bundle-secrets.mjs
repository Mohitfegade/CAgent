#!/usr/bin/env node
/**
 * Production Bundle Secrets Scanner
 *
 * Scans production build output (.next/static and .next/server) for accidentally exposed secrets:
 * - SUPABASE_SERVICE_ROLE_KEY or service_role JWT patterns
 * - CRON_SECRET values or variable names
 * - Private RSA/EC keys ('-----BEGIN PRIVATE KEY-----', etc.)
 * - High-entropy service keys like Google API keys (AIzaSy...)
 *
 * Exits with code 0 on clean scan, code 1 on findings with file & matched pattern.
 * Skips gracefully if .next build directory has not run yet.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCANNABLE_EXTENSIONS = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.map',
  '.html',
  '.json',
  '.css',
  '.txt',
]);

export const PUBLIC_BUNDLE_PATTERNS = [
  {
    id: 'supabase_service_role_assignment',
    name: 'SUPABASE_SERVICE_ROLE_KEY secret assignment',
    regex: /SUPABASE_SERVICE_ROLE_KEY\s*[:=]\s*['"][^'"]{8,}['"]/g,
    severity: 'critical',
  },
  {
    id: 'next_public_supabase_service_role_key',
    name: 'Exposed NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY identifier',
    regex: /\bNEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY\b/g,
    severity: 'critical',
  },
  {
    id: 'supabase_service_role_jwt',
    name: 'Supabase service_role JWT token pattern',
    regex: /(?:InJvbGUiOiJzZXJ2aWNlX3JvbGUi|"role"\s*:\s*"service_role"|eyJ[a-zA-Z0-9_-]{15,}\.[a-zA-Z0-9_-]{15,}\.[a-zA-Z0-9_-]{15,})/g,
    severity: 'critical',
  },
  {
    id: 'cron_secret_assignment',
    name: 'CRON_SECRET value assignment',
    regex: /CRON_SECRET\s*[:=]\s*['"][^'"]{4,}['"]/g,
    severity: 'critical',
  },
  {
    id: 'next_public_cron_secret',
    name: 'Exposed NEXT_PUBLIC_CRON_SECRET identifier',
    regex: /\bNEXT_PUBLIC_CRON_SECRET\b/g,
    severity: 'critical',
  },
  {
    id: 'private_key_block',
    name: 'Private RSA/EC/OpenSSH Key block',
    regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/g,
    severity: 'critical',
  },
  {
    id: 'google_api_key',
    name: 'Google API Key pattern (AIzaSy...)',
    regex: /\bAIzaSy[A-Za-z0-9_-]{33}\b/g,
    severity: 'high',
  },
  {
    id: 'anthropic_api_key',
    name: 'Anthropic API Key pattern (sk-ant-...)',
    regex: /\bsk-ant-api03-[A-Za-z0-9_-]{20,}\b/g,
    severity: 'critical',
  },
];

export const STRICT_PUBLIC_PATTERNS = [
  ...PUBLIC_BUNDLE_PATTERNS,
  {
    id: 'cron_secret_variable_strict',
    name: 'CRON_SECRET variable reference in public bundle',
    regex: /\bCRON_SECRET\b/g,
    severity: 'warning',
  },
  {
    id: 'supabase_service_role_variable_strict',
    name: 'SUPABASE_SERVICE_ROLE_KEY variable reference in public bundle',
    regex: /\bSUPABASE_SERVICE_ROLE_KEY\b/g,
    severity: 'warning',
  },
];

export const SERVER_BUNDLE_PATTERNS = [
  {
    id: 'server_private_key_block',
    name: 'Private RSA/EC/OpenSSH Key block in server bundle',
    regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/g,
    severity: 'critical',
  },
  {
    id: 'server_hardcoded_jwt_service_role',
    name: 'Hardcoded service_role JWT in server bundle',
    regex: /InJvbGUiOiJzZXJ2aWNlX3JvbGUi/g,
    severity: 'critical',
  },
  {
    id: 'server_hardcoded_service_role_key',
    name: 'Hardcoded SUPABASE_SERVICE_ROLE_KEY value in server bundle',
    regex: /SUPABASE_SERVICE_ROLE_KEY\s*[:=]\s*['"]ey[a-zA-Z0-9_-]{20,}['"]/g,
    severity: 'critical',
  },
];

/**
 * Scans a string content against a list of pattern definitions.
 */
export function scanContent(content, patterns = PUBLIC_BUNDLE_PATTERNS, filePath = '<inline>') {
  const findings = [];
  if (typeof content !== 'string' || content.length === 0) {
    return findings;
  }

  for (const pattern of patterns) {
    const regex = new RegExp(pattern.regex.source, pattern.regex.flags);
    let match;
    while ((match = regex.exec(content)) !== null) {
      // Find approximate line number and snippet
      const line = content.slice(0, match.index).split('\n').length;
      const snippetStart = Math.max(0, match.index - 20);
      const snippetEnd = Math.min(content.length, match.index + match[0].length + 20);
      const snippet = content.slice(snippetStart, snippetEnd).replace(/\r?\n/g, ' ');

      findings.push({
        patternId: pattern.id,
        patternName: pattern.name,
        severity: pattern.severity || 'high',
        file: filePath,
        line,
        match: match[0].slice(0, 50),
        snippet,
      });

      // Avoid infinite loop if regex matches empty string
      if (match.index === regex.lastIndex) {
        regex.lastIndex++;
      }
    }
  }

  return findings;
}

/**
 * Scans a single file against a list of patterns.
 */
export function scanFile(filePath, patterns = PUBLIC_BUNDLE_PATTERNS) {
  try {
    if (!fs.existsSync(filePath)) {
      return [];
    }
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      return [];
    }
    const ext = path.extname(filePath).toLowerCase();
    if (!SCANNABLE_EXTENSIONS.has(ext)) {
      return [];
    }
    const content = fs.readFileSync(filePath, 'utf8');
    return scanContent(content, patterns, filePath);
  } catch (err) {
    return [
      {
        patternId: 'read_error',
        patternName: 'Failed to read file for secrets scanning',
        severity: 'high',
        file: filePath,
        line: 0,
        match: err.message,
        snippet: '',
      },
    ];
  }
}

/**
 * Recursively scans all files in a directory.
 */
export function scanDirectory(dirPath, patterns = PUBLIC_BUNDLE_PATTERNS, options = {}) {
  const findings = [];
  if (!fs.existsSync(dirPath)) {
    return findings;
  }

  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      // Skip cache and diagnostics directories
      if (entry.name === 'cache' || entry.name === 'diagnostics') {
        continue;
      }
      findings.push(...scanDirectory(fullPath, patterns, options));
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (SCANNABLE_EXTENSIONS.has(ext)) {
        findings.push(...scanFile(fullPath, patterns));
      }
    }
  }

  return findings;
}

/**
 * Runs the bundle scanner with configurable directory targets.
 */
export function runBundleScan(options = {}) {
  const rootDir = options.rootDir || process.cwd();
  const nextDir = options.nextDir || path.resolve(rootDir, '.next');
  const staticDir = options.staticDir || path.resolve(nextDir, 'static');
  const serverDir = options.serverDir || path.resolve(nextDir, 'server');
  const strict = Boolean(options.strict);
  const verbose = Boolean(options.verbose);

  const customDir = options.dir ? path.resolve(rootDir, options.dir) : null;

  // Custom directory scan (e.g. For mock fixtures or specific paths)
  if (customDir) {
    if (!fs.existsSync(customDir)) {
      return {
        success: true,
        skipped: true,
        reason: `Target directory not found: ${customDir}`,
        findings: [],
      };
    }
    const patterns = options.patterns || (strict ? STRICT_PUBLIC_PATTERNS : PUBLIC_BUNDLE_PATTERNS);
    const findings = scanDirectory(customDir, patterns, options);
    return {
      success: findings.length === 0,
      skipped: false,
      findings,
    };
  }

  // Next.js standard directory scan
  const staticExists = fs.existsSync(staticDir);
  const serverExists = fs.existsSync(serverDir);

  if (!staticExists && !serverExists) {
    return {
      success: true,
      skipped: true,
      reason: '.next build directory not found. Skipping check (build has not run yet).',
      findings: [],
    };
  }

  const allFindings = [];

  if (staticExists) {
    const publicPatterns = options.publicPatterns || (strict ? STRICT_PUBLIC_PATTERNS : PUBLIC_BUNDLE_PATTERNS);
    const staticFindings = scanDirectory(staticDir, publicPatterns, options);
    allFindings.push(...staticFindings);
  }

  if (serverExists && options.scanServer !== false) {
    const serverPatterns = options.serverPatterns || SERVER_BUNDLE_PATTERNS;
    const serverFindings = scanDirectory(serverDir, serverPatterns, options);
    allFindings.push(...serverFindings);
  }

  return {
    success: allFindings.length === 0,
    skipped: false,
    findings: allFindings,
  };
}

// CLI entry point
function parseCliArgs() {
  const args = process.argv.slice(2);
  const options = {
    strict: false,
    verbose: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--dir' || arg === '-d') {
      options.dir = args[++i];
    } else if (arg === '--static-dir') {
      options.staticDir = args[++i];
    } else if (arg === '--server-dir') {
      options.serverDir = args[++i];
    } else if (arg === '--strict') {
      options.strict = true;
    } else if (arg === '--verbose' || arg === '-v') {
      options.verbose = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(`
Production Bundle Secrets Scanner

Usage:
  node scripts/check-bundle-secrets.mjs [options]

Options:
  --dir, -d <path>      Scan a specific target directory (useful for fixtures or standalone checks)
  --static-dir <path>   Scan specific static assets directory
  --server-dir <path>   Scan specific server bundle directory
  --strict              Enforce strict variable-name checks in public bundles
  --verbose, -v         Print detailed scanning progress
  --help, -h            Show this help message
`);
      process.exit(0);
    }
  }

  return options;
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);

if (isDirectRun) {
  const options = parseCliArgs();
  const result = runBundleScan(options);

  if (result.skipped) {
    console.log(`[check-bundle-secrets] ${result.reason}`);
    process.exit(0);
  }

  if (result.success) {
    console.log('[check-bundle-secrets] Clean scan: Zero exposed secrets detected in public/server bundles.');
    process.exit(0);
  } else {
    console.error(`[check-bundle-secrets] FAILED: Detected ${result.findings.length} exposed secret pattern(s):\n`);
    for (const finding of result.findings) {
      console.error(
        `  [${finding.severity.toUpperCase()}] ${finding.patternName}\n` +
        `    File: ${finding.file}:${finding.line}\n` +
        `    Match: "${finding.match}"\n` +
        `    Snippet: "...${finding.snippet}..."\n`
      );
    }
    process.exit(1);
  }
}
