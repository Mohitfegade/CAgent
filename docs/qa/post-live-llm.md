# Post-Fix Audit Lane H — Live LLM Provider Test & Inspection (Gemini / Anthropic)

**Audit Date:** 2026-11-15  
**Audit Lane:** Lane H (Live Provider & VLM Pipeline Audit)  
**Target Repository:** `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main`  
**Report Destination:** `docs/qa/post-live-llm.md`  
**Scope:** Extraction Providers (`gemini.ts`, `anthropic.ts`, `index.ts`), Pipeline Fallback (`pipeline.ts`), Environment Configuration (`.env.local`, `.env`, `process.env`), Provider Unit & Integration Tests.

---

## 1. Environment & API Key Audit

An automated inspection of the runtime environment, shell variables, and on-disk environment configuration files was executed.

> [!IMPORTANT]
> **Security Compliance:** In strict adherence to security guidelines, secret values are never printed or logged. Only presence and naming status are reported.

### 1.1 Variable Presence Matrix

| Variable Name | `process.env` / Shell | `.env.local` | `.env` | Effective Status |
| :--- | :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | NOT SET | NOT SET (Not Found) | (File does not exist) | **NOT SET** |
| `ANTHROPIC_API_KEY` | NOT SET | NOT SET (Not Found) | (File does not exist) | **NOT SET** |
| `EXTRACTION_PROVIDER` | NOT SET | NOT SET (Not Found) | (File does not exist) | **NOT SET** |
| `EXTRACTION_MODEL` | NOT SET | NOT SET (Not Found) | (File does not exist) | **NOT SET** |

### 1.2 Inspection Files Checked
- `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main\.env.local` — Present (contains Supabase client configuration; zero LLM provider keys).
- `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main\.env` — Not present on disk.
- `C:\Users\aksha\Downloads\GST-Sathi-main\.env.local` — Not present on disk.
- `C:\Users\aksha\Downloads\GST-Sathi-main\.env` — Not present on disk.
- `C:\Users\aksha\Downloads\GST-Sathi-main\GST-Sathi-main\.env.example` — Contains template keys (`EXTRACTION_PROVIDER=mock`, `EXTRACTION_MODEL=`, `GEMINI_API_KEY=`, `ANTHROPIC_API_KEY=`).

### 1.3 Live LLM Execution Result

```text
NOT RUN: Live LLM extraction blocked because neither GEMINI_API_KEY nor ANTHROPIC_API_KEY is configured in the environment.
```

Because neither live vision API key is configured, live API roundtrips against external Google Gemini and Anthropic endpoints were blocked as instructed. A detailed structural code audit and test suite verification of the provider implementations and fallback mechanisms was conducted.

---

## 2. Gemini Provider Architecture & Schema Construction

**File Inspected:** `src/server/extraction/providers/gemini.ts`  
**Associated Unit Tests:** `src/server/extraction/providers/__tests__/providers.test.ts` (lines 201–496)

### 2.1 Construction of `responseSchema` (Zod vs Plain JSON Schema)

Gemini 1.5 Flash/Pro endpoints support structured outputs via `generationConfig.responseSchema`. However, Gemini's schema parser strictly enforces an OpenAPI 3.0 subset and throws HTTP 400 errors if passed raw Zod metadata (`_zod`, `_def`) or standard JSON Schema keywords such as `$schema`, `additionalProperties`, `anyOf`, `oneOf`, `$ref`, or `$defs`.

**Audit Finding: VERIFIED — Plain OpenAPI JSON Schema is used; Raw Zod AST is NEVER sent.**

1. **Detection & Serialization:**  
   In `convertToGeminiSchema(schema: unknown)` (`src/server/extraction/providers/gemini.ts:222-238`), the provider checks if the input is a Zod schema via `isZodSchema()`:
   ```typescript
   function isZodSchema(schema: unknown): schema is z.ZodTypeAny {
     return (
       typeof schema === 'object' &&
       schema !== null &&
       ('_zod' in schema || '_def' in schema)
     );
   }
   ```
   If it is a Zod schema, it calls:
   ```typescript
   const rawJsonSchema = isZodSchema(schema)
     ? z.toJSONSchema(schema, { unrepresentable: 'any', io: 'input' })
     : (schema as Record<string, unknown>);
   ```
   This converts the Zod AST into a plain standard JSON Schema object before any provider processing.

2. **Sanitization to Gemini OpenAPI Subset:**  
   The helper `sanitizeGeminiSchemaNode()` (`src/server/extraction/providers/gemini.ts:41-216`) processes the resulting schema tree recursively:
   - **Inlines `$ref` references:** Resolves `#/$defs/...` or `#/definitions/...` inline while maintaining cycle prevention via a `seenRefs` Set.
   - **Flattens Unions:** Converts `anyOf` / `oneOf` unions into standard nullable types (`nullable: true`) or picks the primary non-null branch.
   - **Normalizes Types and Literals:** Infers types from `const` or `enum` members.
   - **Strict Allow-List Enforcement:** Only the following schema keys are retained:
     ```typescript
     const ALLOWED_GEMINI_SCHEMA_KEYS = new Set([
       'type',
       'format',
       'description',
       'nullable',
       'enum',
       'properties',
       'required',
       'items',
     ]);
     ```
     Any unsupported keyword (including `$schema`, `additionalProperties`, `propertyNames`, `const`, `default`, `examples`, `$id`, `$defs`, `$ref`, `_zod`, `_def`) is deleted from each schema node before payload construction.

3. **HTTP Payload Packaging:**  
   The sanitized schema is embedded in the POST request body under:
   ```typescript
   generationConfig: {
     responseMimeType: 'application/json',
     ...(responseSchema ? { responseSchema } : {}),
   }
   ```
   Direct unit tests in `src/server/extraction/providers/__tests__/providers.test.ts:299-388` verify that `extractedInvoiceRawSchema` passes recursive assertion against forbidden keys with zero leaks.

---

## 3. Fallback Mechanics: Gemini to Anthropic

**File Inspected:** `src/server/extraction/pipeline.ts` (lines 337–375)  
**Associated Unit Tests:** `src/server/extraction/__tests__/pipeline-fixes.test.ts` (lines 254–338)

### 3.1 Fallback Implementation Flow

In `processDocument()` inside `src/server/extraction/pipeline.ts`:
```typescript
    try {
      const primaryRun = await runExtractorWithParseRetry(extractor, {
        buffer,
        mimeType,
        fileName,
        prompt,
        model: options?.model,
      });
      raw = primaryRun.raw;
      runProvider = primaryRun.provider;
      runModel = primaryRun.model;
      tokens = primaryRun.tokens;
      latencyMs = primaryRun.latencyMs;
    } catch (primaryErr) {
      const primaryMsg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);

      if (effectiveProvider === 'gemini' && Boolean(process.env.ANTHROPIC_API_KEY)) {
        console.warn(
          `[pipeline] Gemini extraction failed for document ${doc.id}; falling back to anthropic: ${primaryMsg}`
        );
        const fallbackExtractor = getExtractionProvider('anthropic');
        try {
          const fallbackRun = await runExtractorWithParseRetry(fallbackExtractor, {
            buffer,
            mimeType,
            fileName,
            prompt,
          });
          raw = fallbackRun.raw;
          runProvider = fallbackRun.provider;
          runModel = fallbackRun.model;
          tokens = fallbackRun.tokens;
          latencyMs = fallbackRun.latencyMs;
        } catch (fallbackErr) {
          if (fallbackErr instanceof Error && fallbackErr.name === 'ExtractionParseError') {
            throw fallbackErr;
          }
          const fallbackMsg =
            fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
          throw new Error(
            `Extraction failed for document ${doc.id}: gemini failed (${primaryMsg}); anthropic fallback failed (${fallbackMsg})`
          );
        }
      } else {
        if (primaryErr instanceof Error && primaryErr.name === 'ExtractionParseError') {
          throw primaryErr;
        }
        throw new Error(
          `Extraction failed with provider '${effectiveProvider}' for document ${doc.id}: ${primaryMsg}`
        );
      }
    }
```

### 3.2 Audit Verification Checklist

| Requirement | Implementation Detail | Audit Status |
| :--- | :--- | :--- |
| **Trigger condition** | Triggers only if `effectiveProvider === 'gemini'` AND `ANTHROPIC_API_KEY` is present in `process.env`. | **PASS** |
| **Model isolation** | Does NOT pass Gemini-specific model strings (e.g. `gemini-1.5-pro`) to Anthropic; Anthropic defaults cleanly to `claude-3-5-sonnet-20241022`. | **PASS** |
| **Audit trail** | Emits `console.warn('[pipeline] Gemini extraction failed for document <id>; falling back to anthropic: <msg>')`. | **PASS** |
| **Composite diagnostics** | If Anthropic fallback also fails, throws a composite error detailing both Gemini's failure reason and Anthropic's failure reason. | **PASS** |
| **No infinite loop** | If Anthropic is the primary provider and fails, it does NOT fall back to Gemini (even if `GEMINI_API_KEY` is set); it throws cleanly. | **PASS** |
| **No mock degradation** | If Gemini extraction fails and `ANTHROPIC_API_KEY` is absent, it throws immediately. It NEVER silently degrades to `'mock'`. | **PASS** |

---

## 4. Error Handling When Provider Keys Are Missing

**Files Inspected:**
- `src/server/extraction/providers/index.ts` (lines 28–77)
- `src/server/extraction/providers/gemini.ts` (lines 246–254)
- `src/server/extraction/providers/anthropic.ts` (lines 15–23)
- `src/lib/env.ts` (lines 66–76)

### 4.1 Behavior in Production (`NODE_ENV === 'production'`)

1. **Explicit Request for Provider without Key:**  
   In `resolveProvider()` (`src/server/extraction/providers/index.ts:40-54`):
   ```typescript
   if (configured === 'gemini') {
     const hasKey = Boolean(options?.apiKey || process.env.GEMINI_API_KEY);
     if (!hasKey) {
       throw new Error('GEMINI_API_KEY is missing for gemini provider');
     }
     return 'gemini';
   }

   if (configured === 'anthropic') {
     const hasKey = Boolean(options?.apiKey || process.env.ANTHROPIC_API_KEY);
     if (!hasKey) {
       throw new Error('ANTHROPIC_API_KEY is missing for anthropic provider');
     }
     return 'anthropic';
   }
   ```
   **Result:** Throws an explicit error immediately. It does NOT fall back to mock.

2. **Unconfigured Environment (No keys and no provider set):**  
   In `resolveProvider()` (`src/server/extraction/providers/index.ts:62-76`):
   ```typescript
   if (process.env.GEMINI_API_KEY) {
     return 'gemini';
   }

   if (process.env.ANTHROPIC_API_KEY) {
     return 'anthropic';
   }

   if (checkIsDemoMode()) {
     return 'mock';
   }

   throw new Error(
     'No extraction provider configured: set EXTRACTION_PROVIDER or enable demo mode in non-production'
   );
   ```
   `checkIsDemoMode()` (`src/lib/env.ts:71-76`) is strictly gated:
   ```typescript
   export function checkIsDemoMode(): boolean {
     return (
       process.env.NODE_ENV !== 'production' &&
       process.env.NEXT_PUBLIC_DEMO_MODE === 'true'
     );
   }
   ```
   In production (`NODE_ENV === 'production'`), `checkIsDemoMode()` returns `false` regardless of any flag.  
   **Result:** Throws `Error: No extraction provider configured: set EXTRACTION_PROVIDER or enable demo mode in non-production`. It does NOT default to mock.

3. **Direct Provider Function Invocation:**  
   If `extractGemini()` or `extractAnthropic()` is called directly without a key:
   - `gemini.ts:250-253`: `throw new Error('GEMINI_API_KEY is not configured and no apiKey was provided');`
   - `anthropic.ts:19-22`: `throw new Error('ANTHROPIC_API_KEY is not configured and no apiKey was provided');`  
   **Result:** Fail-fast with explicit exception.

---

## 5. Automated Test Suite Execution

The provider test suite and pipeline fix suite were executed directly inside the repository:
```bash
npm test src/server/extraction/providers/__tests__/providers.test.ts src/server/extraction/__tests__/pipeline-fixes.test.ts
```

### 5.1 Test Results Summary

```text
 RUN  v5.0.5 C:/Users/aksha/Downloads/GST-Sathi-main/GST-Sathi-main

 ✓ src/server/extraction/providers/__tests__/providers.test.ts (33 tests)
 ✓ src/server/extraction/__tests__/pipeline-fixes.test.ts (8 tests)

 Test Files  2 passed (2)
      Tests  41 passed (41)
   Duration  1.98s
```

All 41 unit and regression tests passed, verifying:
- Schema sanitization and OpenAPI compliance for Gemini (`responseSchema`).
- Provider resolution and strict key enforcement (preventing silent mock fallbacks).
- Gemini-to-Anthropic fallback on API failure (HTTP 429/503).
- Clean termination on Anthropic failure without circular fallback.
- Fail-closed behavior when credentials are missing.

---

## 6. Audit Conclusion & Sign-Off

- **Environment Status:** Neither `GEMINI_API_KEY` nor `ANTHROPIC_API_KEY` is present in the current execution environment.
- **Live Test Status:** `NOT RUN: Live LLM extraction blocked because neither GEMINI_API_KEY nor ANTHROPIC_API_KEY is configured in the environment.`
- **Codebase Quality:**
  1. `gemini.ts` constructs pure OpenAPI JSON Schema via `z.toJSONSchema()` and `sanitizeGeminiSchemaNode()`, safely stripping all Zod AST internals and forbidden keywords.
  2. `pipeline.ts` implements robust, bounded fallback from Gemini to Anthropic with proper model de-escalation and warning logs.
  3. All provider paths fail-closed and throw explicit errors in production when keys are missing, strictly preventing silent degradation to mock extraction.
- **Audit Result:** **PASS (Codebase Verified & Structurally Sound)**.
