import { z } from 'zod';

// =============================================================================
// 1. Enums & Master Types
// =============================================================================

export const TdsPanStatusSchema = z.enum([
  'valid',
  'missing',
  'invalid',
  'inoperative',
]);
export type TdsPanStatus = z.infer<typeof TdsPanStatusSchema>;

export const TdsEntityTypeSchema = z.enum([
  'individual',
  'huf',
  'company',
  'firm',
  'aop',
  'boi',
  'trust',
  'local_authority',
  'govt',
  'unknown',
]);
export type TdsEntityType = z.infer<typeof TdsEntityTypeSchema>;

export const TdsEntryStatusSchema = z.enum([
  'not_applicable',
  'below_threshold',
  'to_deduct',
  'deducted',
  'deposited',
]);
export type TdsEntryStatus = z.infer<typeof TdsEntryStatusSchema>;

// =============================================================================
// 2. Lower Deduction Certificate (Form 121) & Vendor
// =============================================================================

export const LowerDeductionCertSchema = z.object({
  certificateNo: z.string().min(1),
  formName: z.string().default('Form 121'),
  natureCode: z.string().min(1),
  reducedRateBps: z.number().int().min(0).max(10000),
  validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  validTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  maxAggregatePaise: z.number().int().nonnegative().nullable().optional(),
});
export type LowerDeductionCert = z.infer<typeof LowerDeductionCertSchema>;

export const VendorRecordSchema = z.object({
  id: z.string().uuid(),
  firmId: z.string().uuid(),
  clientId: z.string().uuid(),
  name: z.string().min(1),
  pan: z.string().length(10).nullable(),
  panStatus: TdsPanStatusSchema,
  entityType: TdsEntityTypeSchema,
  lowerDeductionCert: LowerDeductionCertSchema.nullable(),
  phone: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type VendorRecord = z.infer<typeof VendorRecordSchema>;

export const TdsDeductorProfileSchema = z.object({
  id: z.string().uuid().optional(),
  firmId: z.string().uuid(),
  clientId: z.string().uuid(),
  tan: z.string().length(10).nullable(),
  entityType: TdsEntityTypeSchema,
  prevFyTurnoverPaise: z.number().int().nonnegative().nullable(),
  taxAuditApplicable: z.boolean().nullable(),
});
export type TdsDeductorProfile = z.infer<typeof TdsDeductorProfileSchema>;

// =============================================================================
// 3. TDS Entry, Deposit & Audit Log Records (Integer Paise ONLY)
// =============================================================================

export const TdsEntryRecordSchema = z.object({
  id: z.string().uuid(),
  firmId: z.string().uuid(),
  clientId: z.string().uuid(),
  billId: z.string().uuid().nullable(),
  vendorId: z.string().uuid().nullable(),
  vendorName: z.string().optional(),
  vendorPan: z.string().nullable().optional(),
  vendorPanStatus: TdsPanStatusSchema.optional(),
  fy: z.string().regex(/^20\d{2}-\d{2}$/),
  period: z.string().regex(/^(0[1-9]|1[0-2])20\d{2}$/),
  natureCode: z.string(),
  paymentCode: z.string(),
  natureConfirmed: z.boolean(),
  grossPaise: z.number().int().nonnegative(),
  gstPaise: z.number().int().nonnegative(),
  basePaise: z.number().int().nonnegative(),
  rateBps: z.number().int().min(0).max(10000),
  tdsPaise: z.number().int().nonnegative(),
  netPayablePaise: z.number().int().nonnegative(),
  creditDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  deductDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: TdsEntryStatusSchema,
  blockerCodes: z.array(z.string()),
  version: z.number().int().positive(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type TdsEntryRecord = z.infer<typeof TdsEntryRecordSchema>;

export const TdsDepositRecordSchema = z.object({
  id: z.string().uuid(),
  firmId: z.string().uuid(),
  clientId: z.string().uuid(),
  fy: z.string().regex(/^20\d{2}-\d{2}$/),
  period: z.string().regex(/^(0[1-9]|1[0-2])20\d{2}$/),
  paymentCode: z.string(),
  bsrCode: z.string().nullable(),
  challanRef: z.string(),
  amountPaise: z.number().int().nonnegative(),
  interestPaise: z.number().int().nonnegative(),
  lateFeePaise: z.number().int().nonnegative(),
  depositedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  createdAt: z.string(),
});
export type TdsDepositRecord = z.infer<typeof TdsDepositRecordSchema>;

export const TdsAuditLogRecordSchema = z.object({
  id: z.string().uuid(),
  firmId: z.string().uuid(),
  clientId: z.string().uuid(),
  entityType: z.string(),
  entityId: z.string().uuid(),
  actorId: z.string().uuid().nullable(),
  action: z.string(),
  payload: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
});
export type TdsAuditLogRecord = z.infer<typeof TdsAuditLogRecordSchema>;

// =============================================================================
// 4. Rules Config Schema (matches src/lib/rules/tds.json)
// =============================================================================

const TdsRuleMetaSchema = z.object({
  citation: z.string(),
  last_verified: z.string(),
  note: z.string(),
});

export const TdsNatureRuleSchema = TdsRuleMetaSchema.extend({
  nature_code: z.string(),
  label: z.string(),
  old_section: z.string(),
  new_section: z.string(),
  payment_code: z.string(),
  rate_bps_with_pan: z.number().int().min(0).max(10000),
  rate_bps_no_pan: z.number().int().min(0).max(10000),
  single_threshold_paise: z.number().int().positive().nullable(),
  aggregate_threshold_paise: z.number().int().positive().nullable(),
  aggregate_deducts_full_cumulative: z.boolean(),
  keywords: z.array(z.string()),
});
export type TdsNatureRule = z.infer<typeof TdsNatureRuleSchema>;

export const TdsRulesConfigSchema = z.object({
  version: z.string(),
  schema_version: z.string(),
  applicability_limits: TdsRuleMetaSchema.extend({
    business_turnover_audit_threshold_paise: z.number().int().positive(),
    profession_receipts_audit_threshold_paise: z.number().int().positive(),
    always_applicable_entity_types: z.array(TdsEntityTypeSchema),
    audit_dependent_entity_types: z.array(TdsEntityTypeSchema),
  }),
  natures: z.array(TdsNatureRuleSchema).min(1),
  due_dates: TdsRuleMetaSchema.extend({
    monthly_deposit_day: z.number().int().min(1).max(31),
    march_deposit_month: z.number().int().min(1).max(12),
    march_deposit_day: z.number().int().min(1).max(31),
    quarterly_statements: z.record(
      z.string(),
      z.object({
        months: z.array(z.number().int().min(1).max(12)),
        due_month: z.number().int().min(1).max(12),
        due_day: z.number().int().min(1).max(31),
        next_calendar_year: z.boolean(),
      })
    ),
  }),
  interest_and_late_fee: TdsRuleMetaSchema.extend({
    late_deduction_bps_per_month: z.number().int().nonnegative(),
    late_deposit_bps_per_month: z.number().int().nonnegative(),
    statement_late_fee_per_day_paise: z.number().int().nonnegative(),
    estimate_disclaimer: z.string(),
  }),
  rounding: TdsRuleMetaSchema.extend({
    tds_per_entry_nearest_rupee: z.boolean(),
    challan_round_to_rupee: z.boolean(),
  }),
  forms: TdsRuleMetaSchema.extend({
    lower_deduction_certificate: z.string(),
    tds_certificate: z.string(),
    quarterly_statement: z.string(),
  }),
});
export type TdsRulesConfig = z.infer<typeof TdsRulesConfigSchema>;
