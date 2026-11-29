import { z } from 'zod';

// =============================================================================
// 1. E-Way Bill Status & Master Code Enums
// =============================================================================

export const EwayStatusSchema = z.enum([
  'needs_eway',
  'draft',
  'ready',
  'generated',
  'expired',
  'cancelled',
]);
export type EwayStatus = z.infer<typeof EwayStatusSchema>;

export const EwaySupplyTypeSchema = z.enum(['O', 'I']);
export type EwaySupplyType = z.infer<typeof EwaySupplyTypeSchema>;

/** 1=Supply, 2=Import, 3=Export, 4=Job Work, 5=For Own Use, 6=Job work Returns, 7=Sales Return, 8=Others, 9=SKD/CKD/Lots, 10=Line Sales, 11=Recipient Not Known, 12=Exhibition or Fairs */
export const EwaySubSupplyTypeSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
  z.literal(7),
  z.literal(8),
  z.literal(9),
  z.literal(10),
  z.literal(11),
  z.literal(12),
]);
export type EwaySubSupplyType = z.infer<typeof EwaySubSupplyTypeSchema>;

export const EwayDocTypeSchema = z.enum(['INV', 'BIL', 'BOE', 'CHL', 'OTH']);
export type EwayDocType = z.infer<typeof EwayDocTypeSchema>;

/** 1=Regular, 2=Bill To-Ship To, 3=Bill From-Dispatch From, 4=Combination of 2 and 3 */
export const EwayTransTypeSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);
export type EwayTransType = z.infer<typeof EwayTransTypeSchema>;

/** 1=Road, 2=Rail, 3=Air, 4=Ship/Road cum Ship, 6=Metro Rail */
export const EwayTransModeSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(6),
]);
export type EwayTransMode = z.infer<typeof EwayTransModeSchema>;

/** R=Regular, O=ODC (Over Dimensional Cargo) */
export const EwayVehicleTypeSchema = z.enum(['R', 'O']);
export type EwayVehicleType = z.infer<typeof EwayVehicleTypeSchema>;

// =============================================================================
// 2. Part A & Item Schemas (All money fields in integer paise)
// =============================================================================

export const EwayItemSchema = z.object({
  itemNo: z.number().int().positive().default(1),
  productName: z.string().max(100).default('Goods'),
  productDesc: z.string().max(100).default('Goods'),
  hsnCode: z.string().min(4).max(8),
  quantity: z.number().nonnegative().default(1),
  qtyUnit: z.string().length(3).default('NOS'),
  taxableAmountPaise: z.number().int().nonnegative(),
  cgstRate: z.number().nonnegative().default(0),
  sgstRate: z.number().nonnegative().default(0),
  igstRate: z.number().nonnegative().default(0),
  cessRate: z.number().nonnegative().default(0),
  cessNonAdvolPaise: z.number().int().nonnegative().default(0),
});
export type EwayItem = z.infer<typeof EwayItemSchema>;

export const EwayPartASchema = z.object({
  userGstin: z.string().min(15).max(15),
  supplyType: EwaySupplyTypeSchema.default('O'),
  subSupplyType: EwaySubSupplyTypeSchema.default(1),
  subSupplyDesc: z.string().max(100).default(''),
  docType: EwayDocTypeSchema.default('INV'),
  docNo: z.string().min(1).max(16),
  /** ISO YYYY-MM-DD internally; formatted to DD/MM/YYYY on bulk JSON export */
  docDate: z.string().min(8).max(10),
  transType: EwayTransTypeSchema.default(1),

  fromGstin: z.string().min(3).max(15),
  fromTrdName: z.string().max(100).default(''),
  fromAddr1: z.string().max(120).default(''),
  fromAddr2: z.string().max(120).default(''),
  fromPlace: z.string().max(50).default(''),
  fromPincode: z.number().int().min(100000).max(999999),
  fromStateCode: z.number().int().min(1).max(99),
  actualFromStateCode: z.number().int().min(1).max(99),

  /** 'URP' for unregistered recipient, else 15-char GSTIN */
  toGstin: z.string().min(3).max(15),
  toTrdName: z.string().max(100).default(''),
  toAddr1: z.string().max(120).default(''),
  toAddr2: z.string().max(120).default(''),
  toPlace: z.string().max(50).default(''),
  toPincode: z.number().int().min(100000).max(999999),
  toStateCode: z.number().int().min(1).max(99),
  actualToStateCode: z.number().int().min(1).max(99),

  /** Integer paise totals */
  totalValuePaise: z.number().int().nonnegative(),
  cgstValuePaise: z.number().int().nonnegative().default(0),
  sgstValuePaise: z.number().int().nonnegative().default(0),
  igstValuePaise: z.number().int().nonnegative().default(0),
  cessValuePaise: z.number().int().nonnegative().default(0),
  totNonAdvolValPaise: z.number().int().nonnegative().default(0),
  othValuePaise: z.number().int().default(0),
  totInvValuePaise: z.number().int().nonnegative(),

  mainHsnCode: z.string().min(4).max(8),
  itemList: z.array(EwayItemSchema).min(1),
});
export type EwayPartA = z.infer<typeof EwayPartASchema>;

// =============================================================================
// 3. Part B Schema
// =============================================================================

export const EwayPartBSchema = z.object({
  transMode: EwayTransModeSchema.default(1),
  transDistanceKm: z.number().int().min(0).max(4000),
  transporterName: z.string().max(100).default(''),
  transporterId: z.string().max(15).default(''),
  transDocNo: z.string().max(16).default(''),
  /** ISO YYYY-MM-DD or empty */
  transDocDate: z.string().max(10).default(''),
  vehicleNo: z.string().max(15).default(''),
  vehicleType: EwayVehicleTypeSchema.default('R'),
});
export type EwayPartB = z.infer<typeof EwayPartBSchema>;

// =============================================================================
// 4. DB Record & Event Schemas
// =============================================================================

export const EwayBillRecordSchema = z.object({
  id: z.string().uuid(),
  firmId: z.string().uuid(),
  clientId: z.string().uuid(),
  salesInvoiceId: z.string().uuid().nullable(),
  status: EwayStatusSchema,
  partA: EwayPartASchema.partial(),
  partB: EwayPartBSchema.partial(),
  distanceKm: z.number().int().nullable(),
  ewbNumber: z.string().length(12).nullable(),
  generatedAt: z.string().nullable(),
  validUntil: z.string().nullable(),
  extensionCount: z.number().int().nonnegative(),
  version: z.number().int().positive(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type EwayBillRecord = z.infer<typeof EwayBillRecordSchema>;

export const EwayEventRecordSchema = z.object({
  id: z.string().uuid(),
  firmId: z.string().uuid(),
  clientId: z.string().uuid(),
  ewayBillId: z.string().uuid(),
  actorId: z.string().uuid().nullable(),
  eventType: z.string(),
  fromStatus: EwayStatusSchema.nullable(),
  toStatus: EwayStatusSchema.nullable(),
  payload: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
});
export type EwayEventRecord = z.infer<typeof EwayEventRecordSchema>;

// =============================================================================
// 5. Validation & Flag Contracts
// =============================================================================

export type EwayFlagSeverity = 'blocking' | 'warning';

export interface EwayValidationFlag {
  code: string;
  severity: EwayFlagSeverity;
  field?: string;
  message: string;
}

export interface EwayValidationResult {
  valid: boolean;
  flags: EwayValidationFlag[];
}

// =============================================================================
// 6. Rules Config Schema (matches src/lib/rules/eway.json)
// =============================================================================

const RuleCitationMetaSchema = z.object({
  citation: z.string(),
  last_verified: z.string(),
  note: z.string(),
});

export const EwayRulesConfigSchema = z.object({
  schema_version: z.string(),
  rules: z.object({
    value_threshold: RuleCitationMetaSchema.extend({
      default_paise: z.number().int().positive(),
      default_rupees: z.number().int().positive(),
      applies_to: z.string(),
      state_overrides_paise: z.record(z.string(), z.number().int().positive()),
    }),
    validity_km_per_day: RuleCitationMetaSchema.extend({
      regular_km_per_day: z.number().int().positive(),
      odc_km_per_day: z.number().int().positive(),
      first_day_minimum_days: z.number().int().positive(),
      expiry_time_ist: z.string(),
    }),
    extension_window: RuleCitationMetaSchema.extend({
      before_expiry_hours: z.number().int().nonnegative(),
      after_expiry_hours: z.number().int().nonnegative(),
    }),
    max_document_age: RuleCitationMetaSchema.extend({
      max_days: z.number().int().positive(),
    }),
    part_b_short_distance: RuleCitationMetaSchema.extend({
      max_distance_km: z.number().int().nonnegative(),
      requires_same_state: z.boolean(),
    }),
    ship_to_gstin_requirement: RuleCitationMetaSchema.extend({
      unregistered_token: z.string(),
      bill_to_ship_to_uses_bill_to_gstin: z.boolean(),
    }),
    bulk_json_schema: RuleCitationMetaSchema.extend({
      version: z.string(),
      attributes_doc_version: z.string(),
      max_distance_km: z.number().int().positive(),
      invoice_total_tolerance_paise: z.number().int().nonnegative(),
    }),
  }),
});
export type EwayRulesConfig = z.infer<typeof EwayRulesConfigSchema>;

// =============================================================================
// 7. NIC Bulk JSON Export Schema
// =============================================================================

export const EwayBulkItemJsonSchema = z.object({
  itemNo: z.number().int().positive(),
  productName: z.string().max(100),
  productDesc: z.string().max(100),
  hsnCode: z.string(),
  quantity: z.number(),
  qtyUnit: z.string().length(3),
  taxableAmount: z.number(),
  sgstRate: z.number(),
  cgstRate: z.number(),
  igstRate: z.number(),
  cessRate: z.number(),
  cessNonAdvol: z.number(),
});

export const EwayBulkBillJsonSchema = z.object({
  userGstin: z.string().length(15),
  supplyType: EwaySupplyTypeSchema,
  subSupplyType: EwaySubSupplyTypeSchema,
  subSupplyDesc: z.string().max(100),
  docType: EwayDocTypeSchema,
  docNo: z.string().max(16),
  docDate: z.string().regex(/^\d{2}\/\d{2}\/\d{4}$/),
  transType: EwayTransTypeSchema,
  fromGstin: z.string().min(3).max(15),
  fromTrdName: z.string().max(100),
  fromAddr1: z.string().max(120),
  fromAddr2: z.string().max(120),
  fromPlace: z.string().max(50),
  fromPincode: z.number().int().min(100000).max(999999),
  fromStateCode: z.number().int().min(1).max(99),
  actualFromStateCode: z.number().int().min(1).max(99),
  toGstin: z.string().min(3).max(15),
  toTrdName: z.string().max(100),
  toAddr1: z.string().max(120),
  toAddr2: z.string().max(120),
  toPlace: z.string().max(50),
  toPincode: z.number().int().min(100000).max(999999),
  toStateCode: z.number().int().min(1).max(99),
  actualToStateCode: z.number().int().min(1).max(99),
  totalValue: z.number(),
  cgstValue: z.number(),
  sgstValue: z.number(),
  igstValue: z.number(),
  cessValue: z.number(),
  TotNonAdvolVal: z.number(),
  OthValue: z.number(),
  totInvValue: z.number(),
  transMode: EwayTransModeSchema,
  transDistance: z.number().int().min(0).max(4000),
  transporterName: z.string().max(100),
  transporterId: z.string(),
  transDocNo: z.string().max(16),
  transDocDate: z.string(),
  vehicleNo: z.string().max(15),
  vehicleType: EwayVehicleTypeSchema,
  mainHsnCode: z.string(),
  itemList: z.array(EwayBulkItemJsonSchema).min(1),
});

export const EwayBulkJsonPayloadSchema = z.object({
  version: z.string(),
  billLists: z.array(EwayBulkBillJsonSchema).min(1),
});
export type EwayBulkBillJson = z.infer<typeof EwayBulkBillJsonSchema>;
export type EwayBulkJsonPayload = z.infer<typeof EwayBulkJsonPayloadSchema>;
