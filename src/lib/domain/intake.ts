import { z } from 'zod';
import { langSchema } from './tenancy';

// =============================================================================
// Intake Enums
// =============================================================================

export const documentSourceSchema = z.enum([
  'upload',
  'camera',
  'voice_note',
  'cafe',
]);
export type DocumentSource = z.infer<typeof documentSourceSchema>;

export const transcriptStatusSchema = z.enum([
  'pending',
  'processing',
  'completed',
  'failed',
]);
export type TranscriptStatus = z.infer<typeof transcriptStatusSchema>;

// =============================================================================
// Voice Notes Entity (Notes for Humans, Never Used for Tax Math)
// =============================================================================

export const voiceNoteSchema = z.object({
  id: z.string().uuid(),
  document_id: z.string().uuid(),
  client_id: z.string().uuid(),
  firm_id: z.string().uuid(),
  language: langSchema.default('en'),
  storage_path: z.string().min(1, 'storage_path is required'),
  duration_seconds: z
    .union([
      z.number().nonnegative(),
      z.string().regex(/^\d+(\.\d{1,2})?$/, 'duration_seconds must be a valid numeric value'),
    ])
    .nullable()
    .optional(),
  transcript: z.string().nullable().optional(),
  transcript_status: transcriptStatusSchema.default('pending'),
  created_by: z.string().uuid().nullable().optional(),
  created_at: z.string().optional(),
  updated_at: z.string().optional(),
  deleted_at: z.string().nullable().optional(),
});

// Synonym to guarantee schema parity detection
export const voiceNotesSchema = voiceNoteSchema;

export const voiceNoteInsertSchema = voiceNoteSchema
  .omit({
    id: true,
    created_at: true,
    updated_at: true,
    deleted_at: true,
  })
  .extend({
    id: z.string().uuid().optional(),
  });

export const voiceNoteUpdateSchema = voiceNoteInsertSchema
  .omit({
    document_id: true,
    client_id: true,
    firm_id: true,
  })
  .partial()
  .extend({
    deleted_at: z.string().nullable().optional(),
  });

export type VoiceNote = z.infer<typeof voiceNoteSchema>;
export type VoiceNoteInsert = z.infer<typeof voiceNoteInsertSchema>;
export type VoiceNoteUpdate = z.infer<typeof voiceNoteUpdateSchema>;
