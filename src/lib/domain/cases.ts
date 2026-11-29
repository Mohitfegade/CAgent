import { z } from 'zod';
import { periodFpSchema } from './documents';
import { langSchema } from './tenancy';

// =============================================================================
// Enums
// =============================================================================

export const caseStateSchema = z.enum([
  'open',
  'awaiting_supplier',
  'resolved',
  'abandoned',
]);
export type CaseState = z.infer<typeof caseStateSchema>;

export const caseActorKindSchema = z.enum(['code', 'human']);
export type CaseActorKind = z.infer<typeof caseActorKindSchema>;

export const draftActionStatusSchema = z.enum([
  'draft_requires_approval',
  'approved',
  'rejected',
  'sent_marked',
]);
export type DraftActionStatus = z.infer<typeof draftActionStatusSchema>;

// =============================================================================
// Table: cases
// =============================================================================

export const caseSchema = z.object({
  id: z.string().uuid(),
  firm_id: z.string().uuid(),
  client_id: z.string().uuid(),
  supplier_id: z.string().uuid(),
  period_fp: periodFpSchema,
  state: caseStateSchema.default('open'),
  total_itc_at_risk: z.number().default(0),
  next_action_at: z.string().nullable().optional(),
  created_by: z.string().uuid().nullable().optional(),
  closed_at: z.string().nullable().optional(),
  close_note: z.string().nullable().optional(),
  created_at: z.string().optional(),
  updated_at: z.string().optional(),
  deleted_at: z.string().nullable().optional(),
});

// Candidate schema export for check-schema-sync.mjs (plural table 'cases')
export const casesSchema = caseSchema;

export const caseInsertSchema = caseSchema.omit({
  id: true,
  created_at: true,
  updated_at: true,
  deleted_at: true,
}).extend({
  id: z.string().uuid().optional(),
  state: caseStateSchema.default('open'),
  total_itc_at_risk: z.number().default(0),
});

export const caseUpdateSchema = caseInsertSchema.partial().extend({
  deleted_at: z.string().nullable().optional(),
});

export type Case = z.infer<typeof caseSchema>;
export type CaseInsert = z.infer<typeof caseInsertSchema>;
export type CaseUpdate = z.infer<typeof caseUpdateSchema>;

// =============================================================================
// Table: case_items
// =============================================================================

export const caseItemSchema = z.object({
  id: z.string().uuid(),
  case_id: z.string().uuid(),
  invoice_id: z.string().uuid().nullable().optional(),
  result_id: z.string().uuid().nullable().optional(),
  created_at: z.string().optional(),
});

export const caseItemInsertSchema = caseItemSchema.omit({
  id: true,
  created_at: true,
}).extend({
  id: z.string().uuid().optional(),
});

export type CaseItem = z.infer<typeof caseItemSchema>;
export type CaseItemInsert = z.infer<typeof caseItemInsertSchema>;

// =============================================================================
// Table: case_events (Append-only)
// =============================================================================

export const caseEventSchema = z.object({
  id: z.string().uuid(),
  case_id: z.string().uuid(),
  actor_kind: caseActorKindSchema,
  actor_id: z.string().uuid().nullable().optional(),
  action: z.string().min(1, 'Action is required'),
  detail: z.record(z.string(), z.unknown()).default({}),
  created_at: z.string().optional(),
});

export const caseEventInsertSchema = caseEventSchema.omit({
  id: true,
  created_at: true,
}).extend({
  id: z.string().uuid().optional(),
  detail: z.record(z.string(), z.unknown()).default({}),
});

export type CaseEvent = z.infer<typeof caseEventSchema>;
export type CaseEventInsert = z.infer<typeof caseEventInsertSchema>;

// =============================================================================
// Table: draft_actions
// =============================================================================

export const draftActionSchema = z.object({
  id: z.string().uuid(),
  case_id: z.string().uuid(),
  language: langSchema.default('en'),
  body: z.string().min(1, 'Body is required'),
  payload_hash: z.string().min(1, 'Payload hash is required'),
  status: draftActionStatusSchema.default('draft_requires_approval'),
  created_by: z.string().uuid().nullable().optional(),
  approved_by: z.string().uuid().nullable().optional(),
  approved_at: z.string().nullable().optional(),
  created_at: z.string().optional(),
  updated_at: z.string().optional(),
});

export const draftActionInsertSchema = draftActionSchema.omit({
  id: true,
  created_at: true,
  updated_at: true,
}).extend({
  id: z.string().uuid().optional(),
  language: langSchema.default('en'),
  status: draftActionStatusSchema.default('draft_requires_approval'),
});

export const draftActionUpdateSchema = draftActionInsertSchema.partial();

export type DraftAction = z.infer<typeof draftActionSchema>;
export type DraftActionInsert = z.infer<typeof draftActionInsertSchema>;
export type DraftActionUpdate = z.infer<typeof draftActionUpdateSchema>;
