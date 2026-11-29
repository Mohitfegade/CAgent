import { z } from 'zod';

// =============================================================================
// Tour Progress (Interactive App Tour)
// =============================================================================

export const tourStatusEnum = z.enum([
  'not_started',
  'in_progress',
  'completed',
  'skipped',
]);

export const tourProgressSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  firm_id: z.string().uuid().nullable().optional(),
  tour_id: z.string().min(1),
  role: z.enum(['admin', 'staff', 'intake', 'owner']),
  status: tourStatusEnum.default('not_started'),
  last_step_id: z.string().nullable().optional(),
  registry_version_seen: z.string().nullable().optional(),
  remind_after: z.string().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type TourProgressRow = z.infer<typeof tourProgressSchema>;
