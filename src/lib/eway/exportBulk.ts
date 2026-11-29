import { toRupees } from '@/lib/money';
import { normalizeVehicleNo } from './partB';
import { getEwayRulesConfig } from './rules';
import {
  EwayBulkJsonPayloadSchema,
  type EwayBulkBillJson,
  type EwayBulkJsonPayload,
  type EwayPartA,
  type EwayPartB,
  type EwayRulesConfig,
} from './types';

export interface BulkEwayRecordInput {
  partA: EwayPartA;
  partB: EwayPartB;
}

/**
 * Converts integer paise to rupees ONLY at the final JSON serialization boundary
 * using exact bigint division (`toRupees` from `@/lib/money`) — zero float arithmetic.
 */
function paiseToRupees(paise: number): number {
  if (!Number.isInteger(paise)) {
    throw new TypeError(`Expected integer paise for bulk JSON export, got ${paise}`);
  }
  return toRupees(BigInt(paise));
}

/**
 * Formats an ISO `YYYY-MM-DD` date string to NIC `DD/MM/YYYY` format.
 * Empty strings are preserved as `""` (for optional `transDocDate`).
 */
export function formatIsoToDdmmyyyy(dateStr: string): string {
  const trimmed = dateStr.trim();
  if (trimmed === '') return '';
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) {
    return trimmed;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid date format '${dateStr}'; expected YYYY-MM-DD`);
  }
  const [, year, month, day] = match;
  return `${day}/${month}/${year}`;
}

/**
 * Builds and validates a NIC E-Way Bill Bulk Generate JSON payload (`EwayBulkJsonPayload`).
 *
 * Spec note: There is a known version discrepancy in the official NIC documentation:
 * the NIC Attributes sheet header reads `EWB JSON ATTRIBUTES - Version (1.1.1026)`
 * (`attributes_doc_version: "1.1.1026"` in `src/lib/rules/eway.json`), whereas the
 * official Bulk E-waybill Sample JSON uses `"version": "1.0.1118"`.
 * This builder reads `rules.bulk_json_schema.version` from `getEwayRulesConfig()`.
 */
export function buildBulkEwayJson(
  records: BulkEwayRecordInput[],
  config?: EwayRulesConfig
): EwayBulkJsonPayload {
  const cfg = config ?? getEwayRulesConfig();

  // Official NIC Bulk Sample JSON uses "1.0.1118" while Attributes doc header says "1.1.1026"
  const version = cfg.rules.bulk_json_schema.version;

  const billLists: EwayBulkBillJson[] = records.map(({ partA, partB }) => ({
    userGstin: partA.userGstin.trim().toUpperCase(),
    supplyType: partA.supplyType,
    subSupplyType: partA.subSupplyType,
    subSupplyDesc: partA.subSupplyDesc,
    docType: partA.docType,
    docNo: partA.docNo,
    docDate: formatIsoToDdmmyyyy(partA.docDate),
    transType: partA.transType,

    fromGstin: partA.fromGstin.trim().toUpperCase(),
    fromTrdName: partA.fromTrdName,
    fromAddr1: partA.fromAddr1,
    fromAddr2: partA.fromAddr2,
    fromPlace: partA.fromPlace,
    fromPincode: partA.fromPincode,
    fromStateCode: partA.fromStateCode,
    actualFromStateCode: partA.actualFromStateCode,

    toGstin: partA.toGstin.trim().toUpperCase(),
    toTrdName: partA.toTrdName,
    toAddr1: partA.toAddr1,
    toAddr2: partA.toAddr2,
    toPlace: partA.toPlace,
    toPincode: partA.toPincode,
    toStateCode: partA.toStateCode,
    actualToStateCode: partA.actualToStateCode,

    totalValue: paiseToRupees(partA.totalValuePaise),
    cgstValue: paiseToRupees(partA.cgstValuePaise),
    sgstValue: paiseToRupees(partA.sgstValuePaise),
    igstValue: paiseToRupees(partA.igstValuePaise),
    cessValue: paiseToRupees(partA.cessValuePaise),
    TotNonAdvolVal: paiseToRupees(partA.totNonAdvolValPaise),
    OthValue: paiseToRupees(partA.othValuePaise),
    totInvValue: paiseToRupees(partA.totInvValuePaise),

    transMode: partB.transMode,
    transDistance: partB.transDistanceKm,
    transporterName: partB.transporterName,
    transporterId: partB.transporterId.trim().toUpperCase(),
    transDocNo: partB.transDocNo,
    transDocDate: formatIsoToDdmmyyyy(partB.transDocDate),
    vehicleNo: normalizeVehicleNo(partB.vehicleNo),
    vehicleType: partB.vehicleType,

    mainHsnCode: partA.mainHsnCode,
    itemList: partA.itemList.map((item) => ({
      itemNo: item.itemNo,
      productName: item.productName,
      productDesc: item.productDesc,
      hsnCode: item.hsnCode,
      quantity: item.quantity,
      qtyUnit: item.qtyUnit,
      taxableAmount: paiseToRupees(item.taxableAmountPaise),
      sgstRate: item.sgstRate,
      cgstRate: item.cgstRate,
      igstRate: item.igstRate,
      cessRate: item.cessRate,
      cessNonAdvol: paiseToRupees(item.cessNonAdvolPaise),
    })),
  }));

  return EwayBulkJsonPayloadSchema.parse({
    version,
    billLists,
  });
}
