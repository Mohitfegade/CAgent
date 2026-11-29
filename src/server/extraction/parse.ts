import 'server-only';

import { extractedInvoiceRawSchema } from './schema';
import { CRITICAL_SAFETY_INSTRUCTION } from './prompt';
import type { ExtractedInvoiceRaw } from '@/lib/extraction/types';

/**
 * Custom error thrown when model extraction output fails JSON parsing or schema validation.
 */
export class ExtractionParseError extends Error {
  readonly rawText?: string;
  readonly cause?: unknown;
  readonly zodIssues?: Array<{ path: string; message: string }>;

  constructor(
    message: string,
    options?: {
      rawText?: string;
      cause?: unknown;
      zodIssues?: Array<{ path: string; message: string }>;
    }
  ) {
    super(message);
    this.name = 'ExtractionParseError';
    this.rawText = options?.rawText;
    this.cause = options?.cause;
    this.zodIssues = options?.zodIssues;
    Object.setPrototypeOf(this, ExtractionParseError.prototype);
  }
}

/**
 * Strips markdown code fences (```json ... ``` or ``` ... ```) and extracts raw JSON.
 */
export function stripJsonFences(text: string): string {
  if (!text || typeof text !== 'string') {
    throw new ExtractionParseError('Empty or blank extraction output received');
  }

  const trimmed = text.trim();
  if (trimmed.length === 0) {
    throw new ExtractionParseError('Empty or blank extraction output received');
  }

  // 1. Try matching markdown code fence
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)\s*```/i;
  const match = trimmed.match(fenceRegex);
  const candidate = match ? match[1].trim() : trimmed;

  // 2. Isolate outermost JSON object bounds if conversational preamble/postscript exists
  const firstBrace = candidate.indexOf('{');
  if (firstBrace === -1) {
    throw new ExtractionParseError('No JSON object structure found in model output', {
      rawText: text,
    });
  }

  const lastBrace = candidate.lastIndexOf('}');
  if (lastBrace !== -1 && lastBrace > firstBrace) {
    return candidate.slice(firstBrace, lastBrace + 1).trim();
  }

  return candidate.slice(firstBrace).trim();
}

/**
 * Parses raw model output string into validated ExtractedInvoiceRaw.
 *
 * Pipeline:
 * 1. Strips markdown fences
 * 2. JSON.parse
 * 3. Zod safeParse against extractedInvoiceRawSchema
 * 4. Returns validated ExtractedInvoiceRaw or throws ExtractionParseError
 */
export function parseExtractionResponse(rawText: string): ExtractedInvoiceRaw {
  const cleanJson = stripJsonFences(rawText);

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleanJson);
  } catch (err) {
    throw new ExtractionParseError(
      `Failed to parse model output as JSON: ${err instanceof Error ? err.message : String(err)}`,
      { rawText, cause: err }
    );
  }

  const result = extractedInvoiceRawSchema.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));

    const formattedSummary = issues
      .map((i) => `Field '${i.path || 'root'}': ${i.message}`)
      .join('; ');

    throw new ExtractionParseError(
      `Model output failed schema validation: ${formattedSummary}`,
      { rawText, cause: result.error, zodIssues: issues }
    );
  }

  return result.data as ExtractedInvoiceRaw;
}

/**
 * Safe retry formatting helper to construct a targeted corrective prompt when extraction fails.
 */
export function formatExtractionRetryPrompt(
  rawResponse: string,
  error: ExtractionParseError | Error | string
): string {
  const errorMessage = typeof error === 'string' ? error : error.message;
  const issuesList =
    error instanceof ExtractionParseError && error.zodIssues && error.zodIssues.length > 0
      ? `\nValidation issues identified:\n${error.zodIssues.map((i) => `  - ${i.path || 'root'}: ${i.message}`).join('\n')}`
      : '';

  return [
    'Your previous JSON response could not be parsed or failed schema validation.',
    `Reason: ${errorMessage}${issuesList}`,
    '',
    'CRITICAL SAFETY INSTRUCTION:',
    CRITICAL_SAFETY_INSTRUCTION,
    '',
    'CORRECTIVE REQUIREMENTS:',
    '1. Output strictly valid JSON conforming to the schema.',
    '2. The root object MUST contain a "line_items" array, where each item has "item_description", "taxable_value", "gst_rate", and "total_amount".',
    '3. Do not include markdown commentary, thoughts, or text outside the JSON.',
    '4. Wrap the JSON payload in a single ```json ... ``` code fence.',
  ].join('\n');
}
