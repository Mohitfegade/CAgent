#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// Hex colour regex: 3 to 8 hex digits preceded by '#' and followed by word boundary
const HEX_COLOR_REGEX = /#[0-9a-fA-F]{3,8}\b/g;

// CSS colour function regex: rgb(, rgba(, hsl(, hsla( (case-insensitive)
const CSS_COLOR_FUNC_REGEX = /\b(?:rgba?|hsla?)\s*\(/gi;

// Scan only source/stylesheet extensions (skip binary assets such as .ico)
const SCANNED_EXTENSIONS = new Set(['.ts', '.tsx', '.css', '.js', '.jsx']);

function getFilesRecursively(dir) {
  const results = [];
  if (!fs.existsSync(dir)) {
    return results;
  }
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...getFilesRecursively(fullPath));
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (SCANNED_EXTENSIONS.has(ext)) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

/**
 * Computes which 1-based line numbers in `src/app/globals.css` are inside a top-level
 * `@theme { ... }` or `:root { ... }` block and declare a semantic CSS custom property.
 * Any hex colour outside those token declarations still fails.
 */
function getAllowedGlobalsCssLines(content) {
  const allowedLines = new Set();
  const lines = content.split(/\r?\n/);

  let inComment = false;
  let braceDepth = 0;
  let prelude = '';
  let currentTopBlock = 'other';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const startingDepth = braceDepth;
    const startingTopBlock = currentTopBlock;
    let strippedLine = '';

    for (let j = 0; j < line.length; j++) {
      const ch = line[j];
      const next = line[j + 1];

      if (inComment) {
        if (ch === '*' && next === '/') {
          inComment = false;
          j++;
        }
        continue;
      }

      if (ch === '/' && next === '*') {
        inComment = true;
        j++;
        continue;
      }

      strippedLine += ch;

      if (ch === '{') {
        if (braceDepth === 0) {
          const normalized = prelude.trim().toLowerCase();
          if (normalized === '@theme' || normalized === ':root') {
            currentTopBlock = normalized;
          } else {
            currentTopBlock = 'other';
          }
          prelude = '';
        }
        braceDepth++;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
        if (braceDepth === 0) {
          currentTopBlock = 'other';
          prelude = '';
        }
      } else if (ch === ';' && braceDepth === 0) {
        prelude = '';
      } else if (braceDepth === 0) {
        prelude += ch;
      }
    }

    const activeTokenBlock =
      startingDepth === 1 &&
      (startingTopBlock === '@theme' || startingTopBlock === ':root');

    if (
      activeTokenBlock &&
      /^\s*--(?:color-)?[a-zA-Z0-9-]+\s*:\s*#[0-9a-fA-F]{3,8}\s*;?\s*$/.test(
        strippedLine
      )
    ) {
      allowedLines.add(i + 1);
    }
  }

  return allowedLines;
}

/**
 * Allows hardcoded hex colours ONLY for Satori ImageResponse inline style properties
 * inside `src/app/icon.tsx` (Satori cannot resolve CSS custom properties).
 */
function getAllowedIconLines(relativePath, content) {
  const allowedLines = new Set();
  if (relativePath !== 'src/app/icon.tsx') {
    return allowedLines;
  }
  const hasNextOgImport = /from\s+['"]next\/og['"]/.test(content);
  const hasImageResponse = /\bnew\s+ImageResponse\s*\(/.test(content);
  if (!hasNextOgImport || !hasImageResponse) {
    return allowedLines;
  }

  const lines = content.split(/\r?\n/);
  let inImageResponse = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/\bnew\s+ImageResponse\s*\(/.test(line)) {
      inImageResponse = true;
    }
    if (
      inImageResponse &&
      /^\s*(?:backgroundColor|color)\s*:\s*['"]#[0-9a-fA-F]{3,8}['"]\s*,?\s*$/.test(
        line
      )
    ) {
      allowedLines.add(i + 1);
    }
  }

  return allowedLines;
}

function checkTokens() {
  const scanRoots = [
    path.join(rootDir, 'src', 'app'),
    path.join(rootDir, 'src', 'components'),
  ];

  const targetFiles = [];
  for (const dir of scanRoots) {
    targetFiles.push(...getFilesRecursively(dir));
  }

  // Deduplicate and sort for deterministic output
  const uniqueFiles = Array.from(new Set(targetFiles)).sort();

  let totalMatchCount = 0;
  let allowlistedCount = 0;
  const violationsByFile = [];

  for (const filePath of uniqueFiles) {
    const relativePath = path.relative(rootDir, filePath).replace(/\\/g, '/');
    let content;
    try {
      content = fs.readFileSync(filePath, 'utf-8');
    } catch (err) {
      console.error(`Error reading ${relativePath}: ${err.message}`);
      continue;
    }

    let allowedLineNumbers = new Set();
    if (relativePath === 'src/app/globals.css') {
      allowedLineNumbers = getAllowedGlobalsCssLines(content);
    } else if (relativePath === 'src/app/icon.tsx') {
      allowedLineNumbers = getAllowedIconLines(relativePath, content);
    }

    const lines = content.split(/\r?\n/);
    const fileViolations = [];

    lines.forEach((line, index) => {
      const lineNumber = index + 1;
      const hexMatches = line.match(HEX_COLOR_REGEX) || [];
      const funcMatches = line.match(CSS_COLOR_FUNC_REGEX) || [];

      const disallowedHexMatches = allowedLineNumbers.has(lineNumber) ? [] : hexMatches;
      if (allowedLineNumbers.has(lineNumber) && hexMatches.length > 0) {
        allowlistedCount += hexMatches.length;
      }

      const matches = [...disallowedHexMatches, ...funcMatches];
      if (matches.length > 0) {
        fileViolations.push({
          line: lineNumber,
          matches,
          text: line.trim(),
        });
        totalMatchCount += matches.length;
      }
    });

    if (fileViolations.length > 0) {
      violationsByFile.push({
        file: relativePath,
        violations: fileViolations,
      });
    }
  }

  if (totalMatchCount > 0) {
    console.error(
      `\x1b[31m[check-tokens] FAILED: Found ${totalMatchCount} hardcoded colour literal(s) (hex / rgb / rgba / hsl / hsla) across ${violationsByFile.length} file(s) (scanned ${uniqueFiles.length} files):\x1b[0m\n`
    );
    for (const { file, violations } of violationsByFile) {
      console.error(`  \x1b[33m${file}\x1b[0m:`);
      for (const v of violations) {
        console.error(`    Line ${v.line}: ${v.matches.join(', ')} -> "${v.text}"`);
      }
      console.error('');
    }
    console.error(
      'Hardcoded hex and rgb/rgba/hsl/hsla colours are prohibited outside @theme/:root token declarations in src/app/globals.css and Satori ImageResponse in src/app/icon.tsx. Please use semantic design tokens or Tailwind utility classes.\n'
    );
    process.exit(1);
  } else {
    console.log(
      `\x1b[32m[check-tokens] SUCCESS: Scanned ${uniqueFiles.length} files under src/app and src/components; no disallowed hex or rgb/rgba/hsl/hsla colour patterns found (${allowlistedCount} allowlisted semantic token/icon entries).\x1b[0m`
    );
    process.exit(0);
  }
}

checkTokens();
