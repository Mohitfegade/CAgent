#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const migrationsDir = path.join(rootDir, 'supabase', 'migrations');
const domainDir = path.join(rootDir, 'src', 'lib', 'domain');

const require = createRequire(import.meta.url);
const ts = require('typescript');
const { z } = require('zod');

/**
 * Strips SQL line and block comments while preserving string literals and dollar-quoted blocks.
 */
function stripSqlComments(sql) {
  let out = '';
  let i = 0;
  const n = sql.length;

  while (i < n) {
    const ch = sql[i];
    const next = sql[i + 1];

    // Single-quoted string literal
    if (ch === "'") {
      out += ch;
      i++;
      while (i < n) {
        out += sql[i];
        if (sql[i] === "'" && sql[i + 1] === "'") {
          out += sql[i + 1];
          i += 2;
          continue;
        }
        if (sql[i] === "'") {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    // Double-quoted identifier
    if (ch === '"') {
      out += ch;
      i++;
      while (i < n) {
        out += sql[i];
        if (sql[i] === '"' && sql[i + 1] === '"') {
          out += sql[i + 1];
          i += 2;
          continue;
        }
        if (sql[i] === '"') {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    // Dollar-quoted block ($$...$$ or $tag$...$tag$)
    if (ch === '$') {
      const tagMatch = sql.slice(i).match(/^\$([a-zA-Z_][a-zA-Z0-9_]*)?\$/);
      if (tagMatch) {
        const tag = tagMatch[0];
        const endIdx = sql.indexOf(tag, i + tag.length);
        if (endIdx !== -1) {
          out += sql.slice(i, endIdx + tag.length);
          i = endIdx + tag.length;
          continue;
        }
      }
    }

    // Line comment --
    if (ch === '-' && next === '-') {
      i += 2;
      while (i < n && sql[i] !== '\n') i++;
      out += ' ';
      continue;
    }

    // Block comment /* ... */
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(sql[i] === '*' && sql[i + 1] === '/')) i++;
      i += 2;
      out += ' ';
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

/**
 * Splits a SQL string on top-level commas (outside quotes and parentheses).
 */
function splitTopLevelComma(str) {
  const parts = [];
  let current = '';
  let depth = 0;
  let i = 0;
  const n = str.length;

  while (i < n) {
    const ch = str[i];

    if (ch === "'") {
      current += ch;
      i++;
      while (i < n) {
        current += str[i];
        if (str[i] === "'" && str[i + 1] === "'") {
          current += str[i + 1];
          i += 2;
          continue;
        }
        if (str[i] === "'") {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    if (ch === '"') {
      current += ch;
      i++;
      while (i < n) {
        current += str[i];
        if (str[i] === '"' && str[i + 1] === '"') {
          current += str[i + 1];
          i += 2;
          continue;
        }
        if (str[i] === '"') {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    if (ch === '(') {
      depth++;
      current += ch;
      i++;
      continue;
    }

    if (ch === ')') {
      depth = Math.max(0, depth - 1);
      current += ch;
      i++;
      continue;
    }

    if (ch === ',' && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = '';
      i++;
      continue;
    }

    current += ch;
    i++;
  }

  if (current.trim()) parts.push(current.trim());
  return parts;
}

/**
 * Finds the matching closing parenthesis index starting from an opening '(' index.
 */
function findMatchingParen(str, openIdx) {
  let depth = 0;
  let i = openIdx;
  const n = str.length;

  while (i < n) {
    const ch = str[i];

    if (ch === "'") {
      i++;
      while (i < n) {
        if (str[i] === "'" && str[i + 1] === "'") {
          i += 2;
          continue;
        }
        if (str[i] === "'") {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    if (ch === '"') {
      i++;
      while (i < n) {
        if (str[i] === '"' && str[i + 1] === '"') {
          i += 2;
          continue;
        }
        if (str[i] === '"') {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) return i;
    }
    i++;
  }

  return -1;
}

/**
 * Finds the index of the next top-level semicolon outside quotes and parentheses.
 */
function findStatementEnd(str, startIdx) {
  let depth = 0;
  let i = startIdx;
  const n = str.length;

  while (i < n) {
    const ch = str[i];

    if (ch === "'") {
      i++;
      while (i < n) {
        if (str[i] === "'" && str[i + 1] === "'") {
          i += 2;
          continue;
        }
        if (str[i] === "'") {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    if (ch === '"') {
      i++;
      while (i < n) {
        if (str[i] === '"' && str[i + 1] === '"') {
          i += 2;
          continue;
        }
        if (str[i] === '"') {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    if (ch === '$') {
      const tagMatch = str.slice(i).match(/^\$([a-zA-Z_][a-zA-Z0-9_]*)?\$/);
      if (tagMatch) {
        const tag = tagMatch[0];
        const endIdx = str.indexOf(tag, i + tag.length);
        if (endIdx !== -1) {
          i = endIdx + tag.length;
          continue;
        }
      }
    }

    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ';' && depth === 0) return i;

    i++;
  }

  return n;
}

/**
 * Removes parenthesized expressions and replaces single-quoted strings at top level
 * so constraint keywords like `check (... is null)` do not confuse NOT NULL detection.
 */
function stripParensAndQuoteContents(sql) {
  let out = '';
  let depth = 0;
  let i = 0;
  const n = sql.length;

  while (i < n) {
    const ch = sql[i];

    if (ch === "'") {
      let literal = "'";
      i++;
      while (i < n) {
        if (sql[i] === "'" && sql[i + 1] === "'") {
          literal += "''";
          i += 2;
          continue;
        }
        if (sql[i] === "'") {
          literal += "'";
          i++;
          break;
        }
        literal += sql[i];
        i++;
      }
      if (depth === 0) out += literal;
      continue;
    }

    if (ch === '"') {
      let ident = '"';
      i++;
      while (i < n) {
        if (sql[i] === '"' && sql[i + 1] === '"') {
          ident += '""';
          i += 2;
          continue;
        }
        if (sql[i] === '"') {
          ident += '"';
          i++;
          break;
        }
        ident += sql[i];
        i++;
      }
      if (depth === 0) out += ident;
      continue;
    }

    if (ch === '(') {
      depth++;
      i++;
      continue;
    }

    if (ch === ')') {
      depth = Math.max(0, depth - 1);
      out += ' ';
      i++;
      continue;
    }

    if (depth === 0) {
      out += ch;
    }
    i++;
  }

  return out;
}

/**
 * Extracts a literal scalar default (string, boolean, or number) from a column definition if present.
 */
function extractSqlLiteralDefault(topLevelRest) {
  // Replace single-quoted strings carefully when searching for DEFAULT keyword
  const defaultMatch = topLevelRest.match(/\bdefault\s+(.+)$/i);
  if (!defaultMatch) {
    return { hasDefault: false, defaultValue: undefined };
  }

  const afterDefault = defaultMatch[1].trim();

  // String literal: '...' (optionally followed by ::enum_type, but skip ::jsonb / ::json)
  const strMatch = afterDefault.match(/^'((?:[^']|'')*)'(?:\s*::\s*([a-zA-Z0-9_."]+))?/);
  if (strMatch) {
    const castType = (strMatch[2] || '').replace(/"/g, '').toLowerCase();
    if (castType === 'json' || castType === 'jsonb') {
      return { hasDefault: false, defaultValue: undefined };
    }
    return {
      hasDefault: true,
      defaultValue: strMatch[1].replace(/''/g, "'"),
    };
  }

  // Boolean literal
  const boolMatch = afterDefault.match(/^(true|false)\b/i);
  if (boolMatch) {
    return {
      hasDefault: true,
      defaultValue: boolMatch[1].toLowerCase() === 'true',
    };
  }

  // Numeric literal (only if not followed by something like `::interval` or `+` or identifier)
  const numMatch = afterDefault.match(/^(-?\d+(?:\.\d+)?)(?:\s*::\s*[a-zA-Z0-9_."]+)?(?=\s|$|,)/);
  if (numMatch) {
    return {
      hasDefault: true,
      defaultValue: Number(numMatch[1]),
    };
  }

  return { hasDefault: false, defaultValue: undefined };
}

/**
 * Parses a single SQL column definition into { name, notNull, hasDefault, defaultValue }.
 */
function parseSqlColumnDef(colDef) {
  const trimmed = colDef.trim();
  if (!trimmed) return null;

  // Skip table-level constraints
  if (/^(constraint|primary\s+key|unique|check|foreign\s+key|exclude|like)\b/i.test(trimmed)) {
    return null;
  }

  const nameMatch = trimmed.match(/^(?:"([^"]+)"|([a-zA-Z_][a-zA-Z0-9_$]*))\s+([\s\S]+)$/);
  if (!nameMatch) return null;

  const colName = (nameMatch[1] || nameMatch[2]).toLowerCase();
  const rest = nameMatch[3];
  const topLevelRest = stripParensAndQuoteContents(rest);

  // Strip string literals before keyword checks so string contents cannot trigger NOT NULL / PRIMARY KEY
  const keywordSafeRest = topLevelRest.replace(/'(?:[^']|'')*'/g, "''");

  const isNotNull =
    /\bnot\s+null\b/i.test(keywordSafeRest) ||
    /\bprimary\s+key\b/i.test(keywordSafeRest);

  const { hasDefault, defaultValue } = extractSqlLiteralDefault(topLevelRest);

  return {
    name: colName,
    notNull: isNotNull,
    hasDefault,
    defaultValue,
  };
}

/**
 * Parses all CREATE TABLE and ALTER TABLE statements across migration files in order.
 */
function parseTablesFromMigrations(migrationFiles) {
  const tables = new Map(); // tableName -> { name, source, columns: Map<colName, colMeta> }

  for (const file of migrationFiles) {
    const fullPath = path.join(migrationsDir, file);
    const rawSql = fs.readFileSync(fullPath, 'utf-8');
    const cleanSql = stripSqlComments(rawSql);

    // Collect both CREATE TABLE and ALTER TABLE statements in file order
    const stmtRegex = /\b(create\s+table(?:\s+if\s+not\s+exists)?|alter\s+table(?:\s+if\s+exists)?(?:\s+only)?)\s+(?:([a-zA-Z0-9_"]+)\.)?([a-zA-Z0-9_"]+)/gi;

    let match;
    while ((match = stmtRegex.exec(cleanSql)) !== null) {
      const stmtKind = match[1].toLowerCase();
      const rawSchema = match[2] ? match[2].replace(/"/g, '').toLowerCase() : 'public';
      const rawTable = match[3].replace(/"/g, '').toLowerCase();

      if (rawSchema !== 'public') continue;

      const afterTableIdx = match.index + match[0].length;

      if (stmtKind.startsWith('create')) {
        // Find opening '(' for column list
        const parenStart = cleanSql.indexOf('(', afterTableIdx);
        if (parenStart === -1) continue;

        // Ensure there's only whitespace between table name and '('
        const between = cleanSql.slice(afterTableIdx, parenStart).trim();
        if (between.length > 0) continue;

        const parenEnd = findMatchingParen(cleanSql, parenStart);
        if (parenEnd === -1) continue;

        const body = cleanSql.slice(parenStart + 1, parenEnd);
        const items = splitTopLevelComma(body);

        const columns = new Map();
        for (const item of items) {
          const parsedCol = parseSqlColumnDef(item);
          if (parsedCol) {
            columns.set(parsedCol.name, parsedCol);
          }
        }

        tables.set(rawTable, {
          name: rawTable,
          source: file,
          columns,
        });

        stmtRegex.lastIndex = parenEnd + 1;
      } else if (stmtKind.startsWith('alter')) {
        const stmtEnd = findStatementEnd(cleanSql, afterTableIdx);
        const alterBody = cleanSql.slice(afterTableIdx, stmtEnd).trim();
        stmtRegex.lastIndex = stmtEnd + 1;

        const tableEntry = tables.get(rawTable);
        if (!tableEntry) continue;

        const actions = splitTopLevelComma(alterBody);
        for (const action of actions) {
          const act = action.trim();

          // ADD [COLUMN] [IF NOT EXISTS] <col_def>
          const addColMatch = act.match(
            /^add\s+(?:column\s+)?(?:if\s+not\s+exists\s+)?([\s\S]+)$/i
          );
          if (addColMatch) {
            const candidate = addColMatch[1].trim();
            if (!/^(constraint|primary\s+key|unique|check|foreign\s+key|exclude)\b/i.test(candidate)) {
              const parsedCol = parseSqlColumnDef(candidate);
              if (parsedCol) {
                tableEntry.columns.set(parsedCol.name, parsedCol);
              }
            }
            continue;
          }

          // DROP [COLUMN] [IF EXISTS] <col_name>
          const dropColMatch = act.match(
            /^drop\s+(?:column\s+)?(?:if\s+exists\s+)?(?:"([^"]+)"|([a-zA-Z_][a-zA-Z0-9_$]*))(?:\s+(?:restrict|cascade))?$/i
          );
          if (dropColMatch) {
            const colName = (dropColMatch[1] || dropColMatch[2]).toLowerCase();
            tableEntry.columns.delete(colName);
            continue;
          }

          // RENAME [COLUMN] <old_col> TO <new_col>
          const renameColMatch = act.match(
            /^rename\s+(?:column\s+)?(?:"([^"]+)"|([a-zA-Z_][a-zA-Z0-9_$]*))\s+to\s+(?:"([^"]+)"|([a-zA-Z_][a-zA-Z0-9_$]*))$/i
          );
          if (renameColMatch) {
            const oldCol = (renameColMatch[1] || renameColMatch[2]).toLowerCase();
            const newCol = (renameColMatch[3] || renameColMatch[4]).toLowerCase();
            const existing = tableEntry.columns.get(oldCol);
            if (existing) {
              tableEntry.columns.delete(oldCol);
              tableEntry.columns.set(newCol, { ...existing, name: newCol });
            }
            continue;
          }

          // ALTER [COLUMN] <col_name> SET NOT NULL | DROP NOT NULL | SET DEFAULT ... | DROP DEFAULT
          const alterColMatch = act.match(
            /^alter\s+(?:column\s+)?(?:"([^"]+)"|([a-zA-Z_][a-zA-Z0-9_$]*))\s+([\s\S]+)$/i
          );
          if (alterColMatch) {
            const colName = (alterColMatch[1] || alterColMatch[2]).toLowerCase();
            const subAction = alterColMatch[3].trim();
            const existing = tableEntry.columns.get(colName);
            if (!existing) continue;

            if (/^set\s+not\s+null\b/i.test(subAction)) {
              existing.notNull = true;
            } else if (/^drop\s+not\s+null\b/i.test(subAction)) {
              existing.notNull = false;
            } else if (/^drop\s+default\b/i.test(subAction)) {
              existing.hasDefault = false;
              existing.defaultValue = undefined;
            } else if (/^set\s+default\b/i.test(subAction)) {
              const defInfo = extractSqlLiteralDefault(subAction.replace(/^set\s+/i, ''));
              existing.hasDefault = defInfo.hasDefault;
              existing.defaultValue = defInfo.defaultValue;
            }
          }
        }
      }
    }
  }

  return tables;
}

/**
 * Recursively gets all files in a directory.
 */
function getFilesRecursively(dir) {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...getFilesRecursively(fullPath));
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }
  return files;
}

/**
 * Transpiles and evaluates all TypeScript domain modules under src/lib/domain/
 * to inspect exported Zod z.object({...}) schemas at runtime.
 */
function loadDomainZodSchemas() {
  const domainFiles = getFilesRecursively(domainDir)
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.d.ts') && !f.endsWith('.test.ts'))
    .sort();

  const moduleCache = new Map(); // absPath -> exports

  function loadTsModule(absPath) {
    const normalizedPath = path.resolve(absPath);
    if (moduleCache.has(normalizedPath)) {
      return moduleCache.get(normalizedPath);
    }

    const source = fs.readFileSync(normalizedPath, 'utf-8');
    const transpiled = ts.transpileModule(source, {
      fileName: normalizedPath,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
        strict: true,
      },
    });

    const mod = { exports: {} };
    moduleCache.set(normalizedPath, mod.exports);

    const localRequire = (specifier) => {
      if (specifier === 'zod') return { z, ...z };
      if (specifier.startsWith('.')) {
        const base = path.resolve(path.dirname(normalizedPath), specifier);
        const candidates = [`${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), base];
        for (const cand of candidates) {
          if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
            return loadTsModule(cand);
          }
        }
      }
      return require(specifier);
    };

    const wrapperFn = vm.runInThisContext(
      `(function(exports, require, module, __filename, __dirname) {\n${transpiled.outputText}\n})`,
      { filename: normalizedPath }
    );
    wrapperFn(mod.exports, localRequire, mod, normalizedPath, path.dirname(normalizedPath));
    moduleCache.set(normalizedPath, mod.exports);
    return mod.exports;
  }

  const exportedSchemas = new Map(); // exportName -> { schema, file }

  for (const filePath of domainFiles) {
    if (path.basename(filePath) === 'index.ts') continue;
    const exportsObj = loadTsModule(filePath);
    const relPath = path.relative(rootDir, filePath).replace(/\\/g, '/');

    for (const [exportName, exportVal] of Object.entries(exportsObj)) {
      if (isZodObjectSchema(exportVal)) {
        exportedSchemas.set(exportName, {
          name: exportName,
          schema: exportVal,
          file: relPath,
        });
      }
    }
  }

  return exportedSchemas;
}

function isZodObjectSchema(val) {
  if (!val || typeof val !== 'object') return false;
  if (val instanceof z.ZodObject) return true;
  return val.def?.type === 'object' && val.shape && typeof val.shape === 'object';
}

/**
 * Unwraps Zod wrapper types (.default(), .prefault(), .optional(), .nullable(), .nullish(), .catch(), .readonly(), .pipe())
 * and determines exact nullability and literal defaults.
 */
function unwrapZodField(fieldSchema) {
  let current = fieldSchema;
  let hasOptional = false;
  let hasNullable = false;
  let hasDefault = false;
  let defaultValue = undefined;
  const wrappers = [];

  while (current && typeof current === 'object' && current.def) {
    const def = current.def;
    const type = def.type;

    if (type === 'optional') {
      hasOptional = true;
      wrappers.push('optional');
      current = def.innerType;
    } else if (type === 'nullable') {
      hasNullable = true;
      wrappers.push('nullable');
      current = def.innerType;
    } else if (type === 'default' || type === 'prefault') {
      hasDefault = true;
      hasOptional = true;
      if (defaultValue === undefined && 'defaultValue' in def) {
        defaultValue =
          typeof def.defaultValue === 'function' ? def.defaultValue() : def.defaultValue;
      }
      wrappers.push(type);
      current = def.innerType;
    } else if (type === 'catch' || type === 'readonly') {
      wrappers.push(type);
      current = def.innerType;
    } else if (type === 'pipe') {
      wrappers.push('pipe');
      current = def.in;
    } else {
      break;
    }
  }

  const acceptsNull =
    hasNullable ||
    (typeof fieldSchema?.isNullable === 'function' ? Boolean(fieldSchema.isNullable()) : false);

  return {
    wrappers,
    baseType: current?.def?.type ?? 'unknown',
    hasOptional,
    hasNullable,
    acceptsNull,
    hasDefault,
    defaultValue,
  };
}

function isScalar(val) {
  return typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean';
}

/**
 * Generates candidate Zod schema export names for a SQL table name.
 */
function getCandidateSchemaNames(tableName) {
  let singular = tableName;
  if (tableName.endsWith('ies')) {
    singular = tableName.slice(0, -3) + 'y';
  } else if (
    tableName.endsWith('ses') ||
    tableName.endsWith('xes') ||
    tableName.endsWith('shes') ||
    tableName.endsWith('ches')
  ) {
    singular = tableName.slice(0, -2);
  } else if (tableName.endsWith('s') && !tableName.endsWith('ss')) {
    singular = tableName.slice(0, -1);
  }

  const toCamel = (arr) =>
    arr
      .map((p, i) =>
        i === 0 ? p.toLowerCase() : p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()
      )
      .join('');

  const pluralCamel = toCamel(tableName.split('_'));
  const singularCamel = toCamel(singular.split('_'));

  return Array.from(
    new Set([
      `${singularCamel}Schema`,
      `${pluralCamel}Schema`,
    ])
  );
}

function checkSchemaSync() {
  console.log('\x1b[36m[check-schema-sync] Verifying Supabase migrations <-> domain Zod schemas...\x1b[0m\n');

  if (!fs.existsSync(migrationsDir)) {
    console.error(`\x1b[31m[check-schema-sync] Error: Migrations directory not found at ${migrationsDir}\x1b[0m`);
    process.exit(1);
  }

  if (!fs.existsSync(domainDir)) {
    console.error(`\x1b[31m[check-schema-sync] FAILED: Domain directory not found at ${domainDir}\x1b[0m\n`);
    process.exit(1);
  }

  const migrationFiles = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  const tables = parseTablesFromMigrations(migrationFiles);
  const tableList = Array.from(tables.keys()).sort();

  console.log(`Found ${tableList.length} table(s) defined across ${migrationFiles.length} migration file(s).`);

  const exportedSchemas = loadDomainZodSchemas();

  let totalColumns = 0;
  let verifiedColumns = 0;
  let verifiedTables = 0;
  const failures = [];
  const results = [];

  for (const tableName of tableList) {
    const tableInfo = tables.get(tableName);
    const sqlCols = tableInfo.columns;
    totalColumns += sqlCols.size;

    const candidates = getCandidateSchemaNames(tableName);
    let schemaMatch = null;
    for (const candidate of candidates) {
      if (exportedSchemas.has(candidate)) {
        schemaMatch = exportedSchemas.get(candidate);
        break;
      }
    }

    if (!schemaMatch) {
      failures.push({
        table: tableName,
        source: tableInfo.source,
        errors: [`Missing core Zod z.object({...}) schema (expected ${candidates.join(' or ')})`],
      });
      results.push({
        table: tableName,
        ok: false,
        sqlCount: sqlCols.size,
        verifiedCount: 0,
        schemaMatch: null,
        errors: [`Missing core Zod z.object({...}) schema (expected ${candidates.join(' or ')})`],
      });
      continue;
    }

    const zodShape = schemaMatch.schema.shape;
    const zodFields = new Map(Object.entries(zodShape));
    const tableErrors = [];
    let tableVerifiedCols = 0;

    // 1. Check every SQL column exists in Zod and matches nullability & literal defaults
    for (const [colName, sqlCol] of sqlCols.entries()) {
      if (!zodFields.has(colName)) {
        tableErrors.push(`Missing SQL column "${colName}" in ${schemaMatch.name}`);
        continue;
      }

      const zodInfo = unwrapZodField(zodFields.get(colName));
      let colOk = true;

      if (sqlCol.notNull && zodInfo.acceptsNull) {
        tableErrors.push(
          `Nullability mismatch on "${colName}": SQL is NOT NULL, but ${schemaMatch.name} allows null`
        );
        colOk = false;
      } else if (!sqlCol.notNull && !zodInfo.acceptsNull) {
        tableErrors.push(
          `Nullability mismatch on "${colName}": SQL is nullable, but ${schemaMatch.name} is non-nullable`
        );
        colOk = false;
      }

      if (
        sqlCol.hasDefault &&
        zodInfo.hasDefault &&
        isScalar(sqlCol.defaultValue) &&
        isScalar(zodInfo.defaultValue) &&
        sqlCol.defaultValue !== zodInfo.defaultValue
      ) {
        tableErrors.push(
          `Default mismatch on "${colName}": SQL default is ${JSON.stringify(sqlCol.defaultValue)}, but ${schemaMatch.name} default is ${JSON.stringify(zodInfo.defaultValue)}`
        );
        colOk = false;
      }

      if (colOk) {
        tableVerifiedCols++;
      }
    }

    // 2. Check for extra non-SQL fields in the core entity Zod schema
    for (const fieldName of zodFields.keys()) {
      if (!sqlCols.has(fieldName)) {
        tableErrors.push(`Extra non-SQL field "${fieldName}" in ${schemaMatch.name}`);
      }
    }

    verifiedColumns += tableVerifiedCols;

    if (tableErrors.length === 0) {
      verifiedTables++;
      results.push({
        table: tableName,
        ok: true,
        sqlCount: sqlCols.size,
        verifiedCount: tableVerifiedCols,
        schemaMatch,
        errors: [],
      });
    } else {
      failures.push({
        table: tableName,
        source: tableInfo.source,
        schema: schemaMatch,
        errors: tableErrors,
      });
      results.push({
        table: tableName,
        ok: false,
        sqlCount: sqlCols.size,
        verifiedCount: tableVerifiedCols,
        schemaMatch,
        errors: tableErrors,
      });
    }
  }

  console.log(`\nSchema verification (${verifiedTables}/${tableList.length} tables, ${verifiedColumns}/${totalColumns} columns verified):`);
  for (const r of results) {
    if (r.ok) {
      console.log(
        `  \x1b[32m✓\x1b[0m ${r.table.padEnd(25)} -> ${r.schemaMatch.file} (${r.schemaMatch.name}: ${r.verifiedCount}/${r.sqlCount} columns verified)`
      );
    } else if (r.schemaMatch) {
      console.error(
        `  \x1b[31m✗\x1b[0m ${r.table.padEnd(25)} -> ${r.schemaMatch.file} (${r.schemaMatch.name}: ${r.verifiedCount}/${r.sqlCount} columns verified)`
      );
      for (const err of r.errors) {
        console.error(`      - ${err}`);
      }
    } else {
      console.error(`  \x1b[31m✗\x1b[0m ${r.table.padEnd(25)} -> MISSING`);
      for (const err of r.errors) {
        console.error(`      - ${err}`);
      }
    }
  }

  if (failures.length > 0) {
    console.error(
      `\n\x1b[31m[check-schema-sync] FAILED: ${failures.length} table(s) out of sync (${verifiedTables}/${tableList.length} tables, ${verifiedColumns}/${totalColumns} columns verified).\x1b[0m\n`
    );
    process.exit(1);
  }

  console.log(
    `\n\x1b[32m[check-schema-sync] SUCCESS: ${verifiedTables}/${tableList.length} tables, ${verifiedColumns}/${totalColumns} columns verified.\x1b[0m\n`
  );
  process.exit(0);
}

checkSchemaSync();
