import { z } from 'zod';

// =============================================================================
// Benchmark Enums
// =============================================================================

export const benchmarkKindSchema = z.enum(['extraction', 'recon', 'rules']);
export type BenchmarkKind = z.infer<typeof benchmarkKindSchema>;

export const benchmarkDatasetKindSchema = z.enum(['synthetic', 'real_masked']);
export type BenchmarkDatasetKind = z.infer<typeof benchmarkDatasetKindSchema>;

// =============================================================================
// Benchmark Runs (Empirical Engine Benchmarks)
// =============================================================================

export const benchmarkRunSchema = z.object({
  id: z.string().uuid(),
  firm_id: z.string().uuid(),
  kind: benchmarkKindSchema,
  label: z.string().min(1, 'Label is required'),
  dataset_kind: benchmarkDatasetKindSchema,
  dataset_description: z.string().nullable().optional(),
  metrics: z.record(z.string(), z.unknown()),
  created_by: z.string().uuid().nullable().optional(),
  created_at: z.string().optional(),
  updated_at: z.string().optional(),
  deleted_at: z.string().nullable().optional(),
});

// Synonym to guarantee schema parity detection
export const benchmarkRunsSchema = benchmarkRunSchema;

export const benchmarkRunInsertSchema = benchmarkRunSchema.omit({
  id: true,
  created_at: true,
  updated_at: true,
  deleted_at: true,
}).extend({
  id: z.string().uuid().optional(),
});

export const benchmarkRunUpdateSchema = benchmarkRunInsertSchema.partial().extend({
  deleted_at: z.string().nullable().optional(),
});

export type BenchmarkRun = z.infer<typeof benchmarkRunSchema>;
export type BenchmarkRunInsert = z.infer<typeof benchmarkRunInsertSchema>;
export type BenchmarkRunUpdate = z.infer<typeof benchmarkRunUpdateSchema>;
