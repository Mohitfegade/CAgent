import { z } from 'zod';

// =============================================================================
// 1. Core Integer-Paise Money Structure (ZERO floats for money)
// =============================================================================

export const TaxHeadsPaiseSchema = z.object({
  igstPaise: z.number().int(),
  cgstPaise: z.number().int(),
  sgstPaise: z.number().int(),
  cessPaise: z.number().int(),
});
export type TaxHeadsPaise = z.infer<typeof TaxHeadsPaiseSchema>;

export const TaxLiabilityRowPaiseSchema = TaxHeadsPaiseSchema.extend({
  taxableValuePaise: z.number().int(),
});
export type TaxLiabilityRowPaise = z.infer<typeof TaxLiabilityRowPaiseSchema>;

// =============================================================================
// 2. Run Status & Diff Categories
// =============================================================================

export const Gstr3bRunStatusSchema = z.enum([
  'draft',
  'imported',
  'diff_review',
  'ready_to_file',
  'filed_manually',
]);
export type Gstr3bRunStatus = z.infer<typeof Gstr3bRunStatusSchema>;

export const Gstr3bDiffCategorySchema = z.enum([
  'missing_in_gstr1',
  'ims_action_differs',
  'period_shift',
  'rounding',
  'rcm_mismatch',
  'unknown',
]);
export type Gstr3bDiffCategory = z.infer<typeof Gstr3bDiffCategorySchema>;

// =============================================================================
// 3. Table 3.1 & Table 3.2 (Outward + RCM)
// =============================================================================

export const Gstr3bTable31Schema = z.object({
  /** 3.1(a): Outward taxable supplies (other than zero rated, nil rated and exempted) */
  outwardTaxable31a: TaxLiabilityRowPaiseSchema,
  /** 3.1(b): Outward taxable supplies (zero rated) */
  zeroRated31b: TaxLiabilityRowPaiseSchema,
  /** 3.1(c): Other outward supplies (Nil rated, exempted) */
  nilExempt31c: TaxLiabilityRowPaiseSchema,
  /** 3.1(d): Inward supplies (liable to reverse charge) */
  inwardRcm31d: TaxLiabilityRowPaiseSchema,
  /** 3.1(e): Non-GST outward supplies */
  nonGst31e: TaxLiabilityRowPaiseSchema,
});
export type Gstr3bTable31 = z.infer<typeof Gstr3bTable31Schema>;

export const Gstr3bTable32RowSchema = z.object({
  placeOfSupply: z.string().length(2),
  placeOfSupplyName: z.string(),
  unregisteredTaxablePaise: z.number().int(),
  unregisteredIgstPaise: z.number().int(),
  compositionTaxablePaise: z.number().int(),
  compositionIgstPaise: z.number().int(),
  uinTaxablePaise: z.number().int(),
  uinIgstPaise: z.number().int(),
});
export type Gstr3bTable32Row = z.infer<typeof Gstr3bTable32RowSchema>;

// =============================================================================
// 4. Table 4 (ITC Available, Reversed, Net, Ineligible & ITC at Risk)
// =============================================================================

export const Gstr3bTable4Schema = z.object({
  /** 4(A)(1)-(5) ITC Available */
  itc4A1ImportGoods: TaxHeadsPaiseSchema,
  itc4A2ImportServices: TaxHeadsPaiseSchema,
  itc4A3InwardRcm: TaxHeadsPaiseSchema,
  itc4A4Isd: TaxHeadsPaiseSchema,
  itc4A5AllOther: TaxHeadsPaiseSchema,
  /** 4(B)(1)-(2) ITC Reversed */
  itc4B1Rule38_42_43: TaxHeadsPaiseSchema,
  itc4B2Others: TaxHeadsPaiseSchema,
  /** 4(C) Net ITC Available = 4(A) - 4(B) */
  itc4CNet: TaxHeadsPaiseSchema,
  /** 4(D)(1)-(2) Ineligible ITC (Sec 17(5) / Sec 16(4) / others) */
  itc4D1Sec17_5: TaxHeadsPaiseSchema,
  itc4D2Others: TaxHeadsPaiseSchema,
});
export type Gstr3bTable4 = z.infer<typeof Gstr3bTable4Schema>;

export const Gstr3bItcAtRiskSummarySchema = z.object({
  acceptedCount: z.number().int().nonnegative(),
  pendingCount: z.number().int().nonnegative(),
  rejectedCount: z.number().int().nonnegative(),
  pendingItcPaise: TaxHeadsPaiseSchema,
  rejectedItcPaise: TaxHeadsPaiseSchema,
  ineligibleItcPaise: TaxHeadsPaiseSchema,
  ruleCitations: z.array(z.string()),
});
export type Gstr3bItcAtRiskSummary = z.infer<typeof Gstr3bItcAtRiskSummarySchema>;

// =============================================================================
// 5. ITC Set-Off & Cash Payment Plan (PMT-06)
// =============================================================================

export const SetoffAllocationRowSchema = z.object({
  liabilityHead: z.enum(['igst', 'cgst', 'sgst', 'cess']),
  grossLiabilityPaise: z.number().int().nonnegative(),
  paidViaIgstCreditPaise: z.number().int().nonnegative(),
  paidViaCgstCreditPaise: z.number().int().nonnegative(),
  paidViaSgstCreditPaise: z.number().int().nonnegative(),
  paidViaCessCreditPaise: z.number().int().nonnegative(),
  rcmCashLiabilityPaise: z.number().int().nonnegative(),
  cashPayableTaxPaise: z.number().int().nonnegative(),
});
export type SetoffAllocationRow = z.infer<typeof SetoffAllocationRowSchema>;

export const Gstr3bSetoffPlanSchema = z.object({
  allocations: z.array(SetoffAllocationRowSchema),
  openingCreditPaise: TaxHeadsPaiseSchema,
  utilizedCreditPaise: TaxHeadsPaiseSchema,
  closingCreditPaise: TaxHeadsPaiseSchema,
  /** Cash tax payable (forward charge cash shortfall + mandatory RCM cash) */
  cashTaxPayablePaise: TaxHeadsPaiseSchema,
  /** Estimated interest & late fee (portal value is final) */
  estimatedInterestPaise: TaxHeadsPaiseSchema,
  estimatedLateFeePaise: TaxHeadsPaiseSchema,
  /** Total PMT-06 challan cash by head (tax + estimated interest + estimated late fee) */
  pmt06TotalPayablePaise: TaxHeadsPaiseSchema,
  totalPmt06CashPaise: z.number().int().nonnegative(),
});
export type Gstr3bSetoffPlan = z.infer<typeof Gstr3bSetoffPlanSchema>;

// =============================================================================
// 6. Interest & Late Fee Estimate
// =============================================================================

export const Gstr3bEstimateSummarySchema = z.object({
  isEstimated: z.literal(true),
  disclaimer: z.string(),
  daysLate: z.number().int().nonnegative(),
  isNilReturn: z.boolean(),
  interestPaise: TaxHeadsPaiseSchema,
  lateFeePaise: TaxHeadsPaiseSchema,
  totalEstimatedChargesPaise: z.number().int().nonnegative(),
  citations: z.array(z.string()),
});
export type Gstr3bEstimateSummary = z.infer<typeof Gstr3bEstimateSummarySchema>;

// =============================================================================
// 7. Blocker Flags & Complete Computed Payload
// =============================================================================

export const Gstr3bBlockerFlagSchema = z.object({
  code: z.string(),
  severity: z.enum(['blocking', 'warning']),
  tableRef: z.string().optional(),
  message: z.string(),
  citation: z.string().optional(),
});
export type Gstr3bBlockerFlag = z.infer<typeof Gstr3bBlockerFlagSchema>;

export const Gstr3bComputedSummarySchema = z.object({
  period: z.string().regex(/^(0[1-9]|1[0-2])20[0-9]{2}$/),
  clientGstin: z.string(),
  table31: Gstr3bTable31Schema,
  table32: z.array(Gstr3bTable32RowSchema),
  table4: Gstr3bTable4Schema,
  itcAtRisk: Gstr3bItcAtRiskSummarySchema,
  setoffPlan: Gstr3bSetoffPlanSchema,
  estimate: Gstr3bEstimateSummarySchema,
  blockers: z.array(Gstr3bBlockerFlagSchema),
});
export type Gstr3bComputedSummary = z.infer<typeof Gstr3bComputedSummarySchema>;

// =============================================================================
// 8. Portal Auto-Populated Summary & Diffs
// =============================================================================

export const Gstr3bPortalSummarySchema = z.object({
  adapterVersion: z.string(),
  gstin: z.string(),
  retPeriod: z.string(),
  table31: Gstr3bTable31Schema,
  table32: z.array(Gstr3bTable32RowSchema),
  table4: Gstr3bTable4Schema,
  portalInterestPaise: TaxHeadsPaiseSchema.optional(),
  portalLateFeePaise: TaxHeadsPaiseSchema.optional(),
});
export type Gstr3bPortalSummary = z.infer<typeof Gstr3bPortalSummarySchema>;

export const Gstr3bDiffRowSchema = z.object({
  id: z.string(),
  runId: z.string(),
  tableRef: z.string(),
  ourPaise: z.number().int(),
  portalPaise: z.number().int(),
  deltaPaise: z.number().int(),
  category: Gstr3bDiffCategorySchema,
  explanationCode: z.string(),
  explanationDetail: z.string().nullable(),
  resolved: z.boolean(),
  resolutionNote: z.string().nullable(),
});
export type Gstr3bDiffRow = z.infer<typeof Gstr3bDiffRowSchema>;

export const Gstr3bRunRecordSchema = z.object({
  id: z.string().uuid(),
  firmId: z.string().uuid(),
  clientId: z.string().uuid(),
  period: z.string(),
  status: Gstr3bRunStatusSchema,
  computed: Gstr3bComputedSummarySchema,
  inputHashes: z.record(z.string(), z.string()),
  version: z.number().int().positive(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Gstr3bRunRecord = z.infer<typeof Gstr3bRunRecordSchema>;

// =============================================================================
// 9. Rules Config Schema (matches src/lib/rules/gstr3b.json)
// =============================================================================

const Gstr3bRuleMetaSchema = z.object({
  citation: z.string(),
  last_verified: z.string(),
  note: z.string(),
});

export const Gstr3bRulesConfigSchema = z.object({
  schema_version: z.string(),
  rules: z.object({
    itc_setoff_order: Gstr3bRuleMetaSchema.extend({
      steps: z.array(
        z.object({
          credit_head: z.enum(['igst', 'cgst', 'sgst', 'cess']),
          against_heads: z.array(z.enum(['igst', 'cgst', 'sgst', 'cess'])),
        })
      ),
      allow_cgst_sgst_cross_use: z.boolean(),
    }),
    interest: Gstr3bRuleMetaSchema.extend({
      annual_rate_bps: z.number().int().nonnegative(),
      days_in_year: z.number().int().positive(),
      applies_to: z.string(),
      estimate_disclaimer: z.string(),
    }),
    late_fee: Gstr3bRuleMetaSchema.extend({
      non_nil_per_day_total_paise: z.number().int().nonnegative(),
      nil_per_day_total_paise: z.number().int().nonnegative(),
      cgst_share_bps: z.number().int().nonnegative(),
      sgst_share_bps: z.number().int().nonnegative(),
      caps_paise: z.object({
        nil: z.number().int().nonnegative(),
        upto_1_5cr: z.number().int().nonnegative(),
        upto_5cr: z.number().int().nonnegative(),
        above_5cr: z.number().int().nonnegative(),
      }),
      estimate_disclaimer: z.string(),
    }),
    lock_flags: Gstr3bRuleMetaSchema.extend({
      table_3_1_locked: z.boolean(),
      table_3_2_locked: z.boolean(),
      table_4_auto_populated_from_ims: z.boolean(),
      table_4_manual_edit_removed: z.enum(['confirmed', 'unconfirmed', 'false']),
    }),
    due_dates: Gstr3bRuleMetaSchema.extend({
      monthly_due_day: z.number().int().min(1).max(31),
      qrmp_group_x_due_day: z.number().int().min(1).max(31),
      qrmp_group_y_due_day: z.number().int().min(1).max(31),
    }),
    portal_import_adapter: Gstr3bRuleMetaSchema.extend({
      adapter_version: z.string(),
      required_top_level_keys: z.array(z.string()),
    }),
  }),
});
export type Gstr3bRulesConfig = z.infer<typeof Gstr3bRulesConfigSchema>;
