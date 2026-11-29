import { z } from 'zod';

// =============================================================================
// Time Trials (Empirical Benchmarks)
// =============================================================================

export const timeTrialSchema = z.object({
  id: z.string().uuid(),
  firm_id: z.string().uuid(),
  client_id: z.string().uuid().nullable().optional(),
  batch_label: z.string().min(1, 'Batch label is required'),
  bills_count: z.number().int().positive('Bills count must be greater than 0'),
  manual_minutes: z.number().min(0, 'Manual minutes must be non-negative'),
  platform_minutes: z.number().min(0, 'Platform minutes must be non-negative'),
  notes: z.string().nullable().optional(),
  measured_by: z.string().uuid().nullable().optional(),
  created_at: z.string().optional(),
  updated_at: z.string().optional(),
  deleted_at: z.string().nullable().optional(),
});

// Synonym to guarantee schema parity detection
export const timeTrialsSchema = timeTrialSchema;

export const timeTrialInsertSchema = timeTrialSchema.omit({
  id: true,
  created_at: true,
  updated_at: true,
  deleted_at: true,
}).extend({
  id: z.string().uuid().optional(),
});

export const timeTrialUpdateSchema = timeTrialInsertSchema.partial().extend({
  deleted_at: z.string().nullable().optional(),
});

export type TimeTrial = z.infer<typeof timeTrialSchema>;
export type TimeTrialInsert = z.infer<typeof timeTrialInsertSchema>;
export type TimeTrialUpdate = z.infer<typeof timeTrialUpdateSchema>;

// =============================================================================
// Firm Overview (Cockpit RPC Row)
// =============================================================================

export const firmOverviewRowSchema = z.object({
  client_id: z.string().uuid(),
  client_name: z.string(),
  client_gstin: z.string(),
  filing_scheme: z.string(),
  documents_waiting: z.number().int().nonnegative(),
  bills_needing_review: z.number().int().nonnegative(),
  unreconciled_periods: z.number().int().nonnegative(),
  open_cases: z.number().int().nonnegative(),
  rupees_at_risk: z.number().nonnegative(),
  next_deadline: z.string(),
  last_activity: z.string(),
});

export type FirmOverviewRow = z.infer<typeof firmOverviewRowSchema>;
