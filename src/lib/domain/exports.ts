import { z } from 'zod';
import { periodFpSchema } from './documents';

// =============================================================================
// Export Kinds
// =============================================================================

export const exportKindSchema = z.enum([
  'ims_action_sheet',
  'recon_summary',
  'gstr1_json',
]);
export type ExportKind = z.infer<typeof exportKindSchema>;

// =============================================================================
// Export Records
// =============================================================================

export const exportRecordSchema = z.object({
  id: z.string().uuid(),
  firm_id: z.string().uuid(),
  client_id: z.string().uuid(),
  period_fp: periodFpSchema,
  kind: exportKindSchema,
  payload_hash: z.string().length(64, 'Payload hash must be 64-char SHA-256 hex string'),
  created_by: z.string().uuid().nullable().optional(),
  approved_by: z.string().uuid().nullable().optional(),
  approved_at: z.string().nullable().optional(),
  storage_path: z.string().nullable().optional(),
  deleted_at: z.string().nullable().optional(),
  created_at: z.string().optional(),
  updated_at: z.string().optional(),
});

// Synonyms to guarantee discovery by schema parity tools
export const exportSchema = exportRecordSchema;
export const exportsSchema = exportRecordSchema;

export const exportInsertSchema = exportRecordSchema.omit({
  id: true,
  created_at: true,
  updated_at: true,
  deleted_at: true,
}).extend({
  id: z.string().uuid().optional(),
});

export const exportUpdateSchema = exportInsertSchema.partial().extend({
  deleted_at: z.string().nullable().optional(),
});

export type ExportRecord = z.infer<typeof exportRecordSchema>;
export type ExportInsert = z.infer<typeof exportInsertSchema>;
export type ExportUpdate = z.infer<typeof exportUpdateSchema>;
