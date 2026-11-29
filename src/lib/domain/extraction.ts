import { z } from 'zod';

// ============================================================================
// Bounding Box & Confidence Schemas
// ============================================================================

/**
 * 2D normalized or pixel-space bounding box coordinates of an extracted token or field.
 * x: horizontal offset
 * y: vertical offset
 * w: bounding box width
 * h: bounding box height
 * page: optional page number (1-indexed) in multi-page documents
 */
export const boundingBoxSchema = z.object({
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
  page: z.number().int().positive().optional(),
});
export type BoundingBox = z.infer<typeof boundingBoxSchema>;

/**
 * OCR / Vision LLM confidence score between 0.000 and 1.000 (numeric(4,3)).
 * Accepts numbers or strings with at most 3 decimal places.
 */
export const confidenceSchema = z.union([
  z.number().min(0).max(1),
  z
    .string()
    .trim()
    .regex(
      /^(0(\.\d{1,3})?|1(\.0{1,3})?)$/,
      'Confidence must be between 0.000 and 1.000 with at most 3 decimal places'
    ),
]);
export type Confidence = z.infer<typeof confidenceSchema>;

// ============================================================================
// Extraction Fields
// ============================================================================

export const extractionFieldSchema = z.object({
  id: z.string().uuid(),
  document_id: z.string().uuid(),
  invoice_id: z.string().uuid().nullable().optional(),
  field_path: z.string().min(1, 'field_path is required (e.g., "header.invoice_no")'),
  ai_initial_value: z.string().nullable().optional(),
  confidence: confidenceSchema.nullable().optional(),
  bbox: boundingBoxSchema.nullable().optional(),
  final_value: z.string().nullable().optional(),
  modified_by: z.string().uuid().nullable().optional(),
  modified_at: z.string().nullable().optional(),
  model_version: z.string().nullable().optional(),
  rule_snapshot_id: z.string().uuid().nullable().optional(),
  created_at: z.string().optional(),
  updated_at: z.string().optional(),
  deleted_at: z.string().nullable().optional(),
});
export type ExtractionField = z.infer<typeof extractionFieldSchema>;

export const extractionFieldInsertSchema = z.object({
  id: z.string().uuid().optional(),
  document_id: z.string().uuid(),
  invoice_id: z.string().uuid().nullable().optional(),
  field_path: z.string().min(1, 'field_path is required'),
  ai_initial_value: z.string().nullable().optional(),
  confidence: confidenceSchema.nullable().optional(),
  bbox: boundingBoxSchema.nullable().optional(),
  final_value: z.string().nullable().optional(),
  modified_by: z.string().uuid().nullable().optional(),
  modified_at: z.string().nullable().optional(),
  model_version: z.string().nullable().optional(),
  rule_snapshot_id: z.string().uuid().nullable().optional(),
});
export type ExtractionFieldInsert = z.infer<typeof extractionFieldInsertSchema>;

export const extractionFieldUpdateSchema = extractionFieldInsertSchema
  .omit({ id: true, document_id: true })
  .partial()
  .extend({
    deleted_at: z.string().nullable().optional(),
  });
export type ExtractionFieldUpdate = z.infer<typeof extractionFieldUpdateSchema>;

// ============================================================================
// Extraction Runs (Telemetry)
// ============================================================================

export const extractionRunOutcomeSchema = z.enum(['success', 'failed', 'cached']);
export type ExtractionRunOutcome = z.infer<typeof extractionRunOutcomeSchema>;

export const extractionRunSchema = z.object({
  id: z.string().uuid(),
  firm_id: z.string().uuid(),
  client_id: z.string().uuid(),
  document_id: z.string().uuid(),
  provider: z.string().min(1),
  model: z.string().min(1),
  tokens: z.number().int().nonnegative().default(0),
  latency_ms: z.number().int().nonnegative().default(0),
  cost_estimate_inr: z.union([
    z.number().nonnegative(),
    z.string().regex(/^\d+(\.\d{1,4})?$/),
  ]).default(0),
  outcome: extractionRunOutcomeSchema,
  created_at: z.string().optional(),
});
export type ExtractionRun = z.infer<typeof extractionRunSchema>;

// ============================================================================
// Extraction Cache
// ============================================================================

export const extractionCacheSchema = z.object({
  sha256: z.string().length(64),
  provider: z.string().min(1),
  model: z.string().min(1),
  payload: z.record(z.string(), z.any()),
  created_at: z.string().optional(),
});
export type ExtractionCache = z.infer<typeof extractionCacheSchema>;
