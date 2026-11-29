import 'server-only';

import { z } from 'zod';
import type {
  ExtractionProvider,
  ExtractionProviderOptions,
  ExtractionProviderResult,
} from './types';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const DEFAULT_GEMINI_MODEL = 'gemini-1.5-flash';
const DEFAULT_TIMEOUT_MS = 30000;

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

function isZodSchema(schema: unknown): schema is z.ZodTypeAny {
  return (
    typeof schema === 'object' &&
    schema !== null &&
    ('_zod' in schema || '_def' in schema)
  );
}

function inferTypeFromLiteral(value: unknown): string {
  if (typeof value === 'number') {
    return Number.isInteger(value) ? 'integer' : 'number';
  }
  if (typeof value === 'boolean') return 'boolean';
  return 'string';
}

function sanitizeGeminiSchemaNode(
  node: unknown,
  defs: Record<string, unknown>,
  seenRefs: Set<string>
): Record<string, unknown> {
  if (!node || typeof node !== 'object' || Array.isArray(node)) {
    return { type: 'string' };
  }

  const obj = node as Record<string, unknown>;

  if (typeof obj.$ref === 'string') {
    const refMatch = obj.$ref.match(/^#\/(?:\$defs|definitions)\/(.+)$/);
    const refKey = refMatch ? refMatch[1] : '';
    if (refKey && !seenRefs.has(refKey) && defs[refKey]) {
      const nextSeen = new Set(seenRefs);
      nextSeen.add(refKey);
      const resolved = sanitizeGeminiSchemaNode(defs[refKey], defs, nextSeen);
      if (typeof obj.description === 'string' && obj.description.length > 0 && !resolved.description) {
        resolved.description = obj.description;
      }
      return resolved;
    }
  }

  let nullable = obj.nullable === true;
  let resolvedType: string | undefined;

  if (Array.isArray(obj.type)) {
    if (obj.type.includes('null')) {
      nullable = true;
    }
    const nonNullTypes = obj.type.filter(
      (t): t is string => typeof t === 'string' && t !== 'null'
    );
    resolvedType = nonNullTypes[0];
    if (!resolvedType && nullable) {
      resolvedType = 'string';
    }
  } else if (obj.type === 'null') {
    nullable = true;
    resolvedType = 'string';
  } else if (typeof obj.type === 'string') {
    resolvedType = obj.type;
  }

  const unionBranches = Array.isArray(obj.anyOf)
    ? obj.anyOf
    : Array.isArray(obj.oneOf)
      ? obj.oneOf
      : null;

  if (unionBranches && unionBranches.length > 0) {
    const isNullBranch = (branch: unknown): boolean =>
      Boolean(
        branch &&
          typeof branch === 'object' &&
          ((branch as Record<string, unknown>).type === 'null' ||
            (branch as Record<string, unknown>).const === null)
      );

    if (unionBranches.some(isNullBranch)) {
      nullable = true;
    }

    const nonNullBranches = unionBranches.filter((b) => !isNullBranch(b));
    if (nonNullBranches.length > 0) {
      const primary = sanitizeGeminiSchemaNode(nonNullBranches[0], defs, seenRefs);
      if (nullable) {
        primary.nullable = true;
      }
      if (typeof obj.description === 'string' && obj.description.length > 0 && !primary.description) {
        primary.description = obj.description;
      }
      return primary;
    }

    return {
      type: 'string',
      nullable: true,
      ...(typeof obj.description === 'string' && obj.description.length > 0
        ? { description: obj.description }
        : {}),
    };
  }

  let enumValues: string[] | undefined;

  if ('const' in obj) {
    if (obj.const === null) {
      nullable = true;
      resolvedType = resolvedType ?? 'string';
    } else if (obj.const !== undefined) {
      enumValues = [String(obj.const)];
      resolvedType = resolvedType ?? inferTypeFromLiteral(obj.const);
    }
  } else if (Array.isArray(obj.enum)) {
    if (obj.enum.includes(null)) {
      nullable = true;
    }
    const nonNullEnum = obj.enum.filter((v) => v !== null && v !== undefined);
    if (nonNullEnum.length > 0) {
      resolvedType = resolvedType ?? inferTypeFromLiteral(nonNullEnum[0]);
      enumValues = nonNullEnum.map((v) => String(v));
    }
  }

  if (!resolvedType) {
    if (obj.properties && typeof obj.properties === 'object') {
      resolvedType = 'object';
    } else if (obj.items !== undefined) {
      resolvedType = 'array';
    } else {
      resolvedType = 'string';
    }
  }

  const sanitized: Record<string, unknown> = {
    type: resolvedType,
  };

  if (typeof obj.format === 'string' && obj.format.length > 0) {
    sanitized.format = obj.format;
  }

  if (typeof obj.description === 'string' && obj.description.length > 0) {
    sanitized.description = obj.description;
  }

  if (nullable) {
    sanitized.nullable = true;
  }

  if (enumValues && enumValues.length > 0) {
    sanitized.enum = enumValues;
  }

  if (resolvedType === 'object' && obj.properties && typeof obj.properties === 'object') {
    const cleanProperties: Record<string, Record<string, unknown>> = {};
    for (const [key, propSchema] of Object.entries(obj.properties as Record<string, unknown>)) {
      cleanProperties[key] = sanitizeGeminiSchemaNode(propSchema, defs, seenRefs);
    }
    sanitized.properties = cleanProperties;

    if (Array.isArray(obj.required)) {
      const cleanRequired = obj.required.filter(
        (key): key is string => typeof key === 'string' && key in cleanProperties
      );
      if (cleanRequired.length > 0) {
        sanitized.required = cleanRequired;
      }
    }
  }

  if (resolvedType === 'array') {
    if (Array.isArray(obj.items)) {
      sanitized.items =
        obj.items.length > 0
          ? sanitizeGeminiSchemaNode(obj.items[0], defs, seenRefs)
          : { type: 'string' };
    } else if (obj.items && typeof obj.items === 'object') {
      sanitized.items = sanitizeGeminiSchemaNode(obj.items, defs, seenRefs);
    } else {
      sanitized.items = { type: 'string' };
    }
  }

  // Strictly enforce only Gemini-supported Schema keys
  for (const key of Object.keys(sanitized)) {
    if (!ALLOWED_GEMINI_SCHEMA_KEYS.has(key)) {
      delete sanitized[key];
    }
  }

  return sanitized;
}

/**
 * Converts a Zod v4 schema or raw JSON Schema into a Gemini-compatible OpenAPI Schema object,
 * stripping all unsupported keywords ($schema, additionalProperties, _zod, _def, etc.).
 */
export function convertToGeminiSchema(schema: unknown): Record<string, unknown> | undefined {
  if (!schema || typeof schema !== 'object') {
    return undefined;
  }

  const rawJsonSchema = isZodSchema(schema)
    ? z.toJSONSchema(schema, { unrepresentable: 'any', io: 'input' })
    : (schema as Record<string, unknown>);

  const rawObj = rawJsonSchema as Record<string, unknown>;
  const defs: Record<string, unknown> = {
    ...((rawObj.definitions as Record<string, unknown> | undefined) ?? {}),
    ...(($defsFrom(rawObj)) ?? {}),
  };

  return sanitizeGeminiSchemaNode(rawObj, defs, new Set());
}

function $defsFrom(obj: Record<string, unknown>): Record<string, unknown> | undefined {
  return obj.$defs && typeof obj.$defs === 'object'
    ? (obj.$defs as Record<string, unknown>)
    : undefined;
}

export async function extractGemini(
  options: ExtractionProviderOptions
): Promise<ExtractionProviderResult> {
  const startTime = Date.now();
  const apiKey = options.apiKey || process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured and no apiKey was provided');
  }

  const model = options.model || process.env.EXTRACTION_MODEL || DEFAULT_GEMINI_MODEL;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const base64Data = options.buffer.toString('base64');
  const responseSchema = options.schema ? convertToGeminiSchema(options.schema) : undefined;

  const requestBody: Record<string, unknown> = {
    contents: [
      {
        parts: [
          {
            inlineData: {
              mimeType: options.mimeType,
              data: base64Data,
            },
          },
          {
            text: options.prompt,
          },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      ...(responseSchema ? { responseSchema } : {}),
    },
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Gemini API error (HTTP ${response.status}): ${errorText}`);
    }

    const data = await response.json();
    const candidate = data?.candidates?.[0];

    if (!candidate) {
      const blockReason = data?.promptFeedback?.blockReason;
      throw new Error(
        `Gemini API returned no candidates${blockReason ? ` (blocked: ${blockReason})` : ''}`
      );
    }

    const parts = candidate.content?.parts;
    const rawText = Array.isArray(parts)
      ? parts.map((part: { text?: string }) => part.text ?? '').join('')
      : '';

    const usage = data?.usageMetadata;
    const tokens = usage
      ? {
          prompt: Number(usage.promptTokenCount ?? 0),
          completion: Number(usage.candidatesTokenCount ?? 0),
        }
      : undefined;

    return {
      rawText,
      tokens,
      latencyMs: Math.max(1, Date.now() - startTime),
      model,
      provider: 'gemini',
    };
  } catch (error: unknown) {
    if (controller.signal.aborted || (error as Error)?.name === 'AbortError') {
      throw new Error(`Gemini extraction timed out after ${timeoutMs}ms`);
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

export const geminiProvider: ExtractionProvider = {
  extract: extractGemini,
};
