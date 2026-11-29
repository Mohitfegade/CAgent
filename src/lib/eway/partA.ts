import { validateGstin, stateFromGstin } from '@/lib/gst/gstin';
import { getStateName } from '@/lib/gst/state-codes';
import { addPaise, toPaise } from '@/lib/money';
import type { SalesInvoiceListItem } from '@/lib/sales/queries';
import type { SalesDocType } from '@/lib/sales/import-csv';
import { getEwayRulesConfig } from './rules';
import type {
  EwayDocType,
  EwayItem,
  EwayPartA,
  EwayRulesConfig,
  EwaySubSupplyType,
  EwaySupplyType,
  EwayTransType,
  EwayValidationFlag,
  EwayValidationResult,
} from './types';

// =============================================================================
// Input Types for Invoice -> Part A Mapping
// =============================================================================

export interface SalesInvoiceDbRowLike {
  id?: string;
  invoice_no: string;
  invoice_date: string;
  buyer_gstin: string | null;
  buyer_name: string | null;
  place_of_supply: string;
  taxable_value: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  total: number;
  doc_type?: SalesDocType | string;
}

export interface SalesInvoiceLineLike {
  lineNo?: number;
  line_no?: number;
  description?: string | null;
  hsn?: string | null;
  qty?: number | null;
  unit?: string | null;
  taxableValue?: number;
  taxable_value?: number;
  taxRate?: number;
  tax_rate?: number;
  cgst?: number;
  sgst?: number;
  igst?: number;
  cess?: number;
}

export interface EwayPartyAddress {
  gstin?: string | null;
  tradeName?: string;
  addr1?: string;
  addr2?: string;
  place?: string;
  pincode: number;
  stateCode?: number;
}

export interface MapInvoiceToPartAInput {
  invoice: SalesInvoiceListItem | SalesInvoiceDbRowLike;
  lines?: SalesInvoiceLineLike[];
  supplier: EwayPartyAddress & { gstin: string };
  recipient?: Partial<EwayPartyAddress>;
  dispatchFrom?: Omit<EwayPartyAddress, 'gstin'>;
  shipTo?: Omit<EwayPartyAddress, 'gstin'>;
  userGstin?: string;
  supplyType?: EwaySupplyType;
  subSupplyType?: EwaySubSupplyType;
  subSupplyDesc?: string;
  transType?: EwayTransType;
  defaultHsnCode?: string;
  config?: EwayRulesConfig;
}

// =============================================================================
// Internal Helpers
// =============================================================================

function isDbRow(
  inv: SalesInvoiceListItem | SalesInvoiceDbRowLike
): inv is SalesInvoiceDbRowLike {
  return 'invoice_no' in inv;
}

function mapDocType(docType?: string): EwayDocType {
  switch ((docType ?? 'INV').toUpperCase()) {
    case 'INV':
      return 'INV';
    case 'BOS':
    case 'BIL':
      return 'BIL';
    case 'BOE':
      return 'BOE';
    case 'CHL':
      return 'CHL';
    default:
      return 'OTH';
  }
}

function resolveStateCode(
  explicitCode: number | undefined,
  gstin: string | null | undefined,
  fallbackStr?: string
): number {
  if (explicitCode !== undefined && Number.isInteger(explicitCode) && explicitCode >= 1) {
    return explicitCode;
  }
  if (gstin) {
    const info = stateFromGstin(gstin);
    if (info) {
      return Number(info.code);
    }
  }
  if (fallbackStr) {
    const parsed = Number(fallbackStr.trim());
    if (Number.isInteger(parsed) && getStateName(String(parsed).padStart(2, '0'))) {
      return parsed;
    }
  }
  return 0;
}

function normalizeUnit(unit: string | null | undefined): string {
  const cleaned = (unit ?? 'NOS').trim().toUpperCase();
  if (cleaned.length === 3) return cleaned;
  if (cleaned.length > 3) return cleaned.slice(0, 3);
  return cleaned.padEnd(3, 'S');
}

function isValidIsoDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [yStr, mStr, dStr] = dateStr.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

// =============================================================================
// Mapper: Sales Invoice -> EwayPartA (Integer Paise Only)
// =============================================================================

/**
 * Maps a sales invoice (either `SalesInvoiceListItem` or DB `sales_invoices` row)
 * plus supplier/recipient/override address info into `EwayPartA`.
 * All monetary amounts are converted to exact integer paise via `toPaise` and `addPaise`.
 */
export function mapSalesInvoiceToPartA(input: MapInvoiceToPartAInput): EwayPartA {
  const cfg = input.config ?? getEwayRulesConfig();
  const urpToken = cfg.rules.ship_to_gstin_requirement.unregistered_token;

  const inv = input.invoice;
  const docNo = isDbRow(inv) ? inv.invoice_no : inv.invoiceNo;
  const docDate = isDbRow(inv) ? inv.invoice_date : inv.invoiceDate;
  const rawBuyerGstin = isDbRow(inv) ? inv.buyer_gstin : inv.buyerGstin;
  const rawBuyerName = isDbRow(inv) ? inv.buyer_name : inv.buyerName;
  const placeOfSupply = isDbRow(inv) ? inv.place_of_supply : inv.placeOfSupply;
  const rawTaxable = isDbRow(inv) ? inv.taxable_value : inv.taxableValue;
  const rawCgst = inv.cgst;
  const rawSgst = inv.sgst;
  const rawIgst = inv.igst;
  const rawCess = inv.cess;
  const rawTotal = inv.total;
  const rawDocType = isDbRow(inv) ? inv.doc_type : inv.docType;

  // Determine transaction type if not explicitly provided
  const transType: EwayTransType =
    input.transType ??
    (input.shipTo && input.dispatchFrom
      ? 4
      : input.shipTo
        ? 2
        : input.dispatchFrom
          ? 3
          : 1);

  const fromGstin = input.supplier.gstin.trim().toUpperCase();
  const fromStateCode = resolveStateCode(input.supplier.stateCode, fromGstin);
  const actualFromStateCode = input.dispatchFrom
    ? resolveStateCode(input.dispatchFrom.stateCode, undefined, String(fromStateCode))
    : fromStateCode;

  const billToGstinRaw = (input.recipient?.gstin ?? rawBuyerGstin ?? '').trim().toUpperCase();
  const toGstin = billToGstinRaw.length > 0 ? billToGstinRaw : urpToken;

  // Bill-To state code (for transType 2 or 4, toGstin/toTrdName/toStateCode come from Bill-To party)
  const toStateCode = resolveStateCode(
    input.recipient?.stateCode,
    toGstin === urpToken ? null : toGstin,
    placeOfSupply
  );

  // Actual Ship-To state code (for transType 2 or 4, address/pincode/actualToStateCode come from Ship-To)
  const actualToStateCode = input.shipTo
    ? resolveStateCode(input.shipTo.stateCode, undefined, String(toStateCode))
    : toStateCode;

  // Exact integer paise conversions via bigint helpers
  const totalValueBig = toPaise(rawTaxable);
  const cgstValueBig = toPaise(rawCgst);
  const sgstValueBig = toPaise(rawSgst);
  const igstValueBig = toPaise(rawIgst);
  const cessValueBig = toPaise(rawCess);
  const totNonAdvolValBig = BigInt(0);

  const computedTotalBig = addPaise(
    totalValueBig,
    cgstValueBig,
    sgstValueBig,
    igstValueBig,
    cessValueBig,
    totNonAdvolValBig
  );
  const invoiceTotalBig = toPaise(rawTotal);
  const othValueBig = invoiceTotalBig - computedTotalBig;
  const totInvValueBig = addPaise(computedTotalBig, othValueBig);

  const isIntraState = fromStateCode === toStateCode;

  // Map item lines
  const itemList: EwayItem[] =
    input.lines && input.lines.length > 0
      ? input.lines.map((line, idx) => {
          const lineTaxableBig = toPaise(line.taxableValue ?? line.taxable_value ?? 0);
          const rate = line.taxRate ?? line.tax_rate ?? 0;
          const cgstRate = isIntraState ? rate / 2 : 0;
          const sgstRate = isIntraState ? rate / 2 : 0;
          const igstRate = isIntraState ? 0 : rate;
          const hsn = (line.hsn ?? input.defaultHsnCode ?? '').trim();

          return {
            itemNo: line.lineNo ?? line.line_no ?? idx + 1,
            productName: (line.description ?? 'Goods').slice(0, 100),
            productDesc: (line.description ?? 'Goods').slice(0, 100),
            hsnCode: hsn,
            quantity: line.qty ?? 1,
            qtyUnit: normalizeUnit(line.unit),
            taxableAmountPaise: Number(lineTaxableBig),
            cgstRate,
            sgstRate,
            igstRate,
            cessRate: 0,
            cessNonAdvolPaise: 0,
          };
        })
      : [
          {
            itemNo: 1,
            productName: 'Goods',
            productDesc: 'Goods',
            hsnCode: (input.defaultHsnCode ?? '').trim(),
            quantity: 1,
            qtyUnit: 'NOS',
            taxableAmountPaise: Number(totalValueBig),
            cgstRate: 0,
            sgstRate: 0,
            igstRate: 0,
            cessRate: 0,
            cessNonAdvolPaise: 0,
          },
        ];

  const mainHsnCode =
    itemList.find((item) => item.hsnCode.length >= 4)?.hsnCode ??
    (input.defaultHsnCode ?? '').trim();

  // For transType 3 or 4, address comes from Dispatch-From while GSTIN/tradeName/stateCode stay Bill-From
  const fromAddressSource =
    (transType === 3 || transType === 4) && input.dispatchFrom
      ? input.dispatchFrom
      : input.supplier;

  // For transType 2 or 4, toAddr1/toAddr2/toPlace/toPincode/actualToStateCode come from Ship-To
  // while toGstin/toTrdName/toStateCode stay Bill-To
  const toAddressSource =
    (transType === 2 || transType === 4) && input.shipTo
      ? input.shipTo
      : input.recipient;

  return {
    userGstin: (input.userGstin ?? fromGstin).trim().toUpperCase(),
    supplyType: input.supplyType ?? 'O',
    subSupplyType: input.subSupplyType ?? 1,
    subSupplyDesc: input.subSupplyDesc ?? '',
    docType: mapDocType(rawDocType),
    docNo: docNo.trim(),
    docDate: docDate.trim(),
    transType,

    fromGstin,
    fromTrdName: (input.supplier.tradeName ?? '').slice(0, 100),
    fromAddr1: (fromAddressSource.addr1 ?? '').slice(0, 120),
    fromAddr2: (fromAddressSource.addr2 ?? '').slice(0, 120),
    fromPlace: (fromAddressSource.place ?? '').slice(0, 50),
    fromPincode: fromAddressSource.pincode,
    fromStateCode,
    actualFromStateCode,

    toGstin,
    toTrdName: (input.recipient?.tradeName ?? rawBuyerName ?? '').slice(0, 100),
    toAddr1: (toAddressSource?.addr1 ?? '').slice(0, 120),
    toAddr2: (toAddressSource?.addr2 ?? '').slice(0, 120),
    toPlace: (toAddressSource?.place ?? '').slice(0, 50),
    toPincode: toAddressSource?.pincode ?? 100000,
    toStateCode,
    actualToStateCode,

    totalValuePaise: Number(totalValueBig),
    cgstValuePaise: Number(cgstValueBig),
    sgstValuePaise: Number(sgstValueBig),
    igstValuePaise: Number(igstValueBig),
    cessValuePaise: Number(cessValueBig),
    totNonAdvolValPaise: Number(totNonAdvolValBig),
    othValuePaise: Number(othValueBig),
    totInvValuePaise: Number(totInvValueBig),

    mainHsnCode,
    itemList,
  };
}

// =============================================================================
// Part A Validation
// =============================================================================

export interface ValidatePartAOptions {
  config?: EwayRulesConfig;
  /** Optional reference date (ISO YYYY-MM-DD) to check max_document_age */
  referenceDate?: string;
}

/**
 * Validates E-Way Bill Part A fields against GSTN/NIC rules:
 * - Supplier (`fromGstin`) and `userGstin` valid GSTINs
 * - Recipient (`toGstin`) valid GSTIN or `'URP'` per config
 * - Bill-To / Ship-To (`transType` 2 or 4) state & address checks
 * - Intra-state vs inter-state tax split checks
 * - HSN 4-8 digits, docNo <= 16 chars, valid docDate & document age
 * - Integer paise total reconciliation within configured tolerance
 */
export function validatePartA(
  partA: EwayPartA,
  options?: ValidatePartAOptions
): EwayValidationResult {
  const cfg = options?.config ?? getEwayRulesConfig();
  const flags: EwayValidationFlag[] = [];
  const urpToken = cfg.rules.ship_to_gstin_requirement.unregistered_token;

  // 1. User GSTIN
  const userGstinCheck = validateGstin(partA.userGstin);
  if (!userGstinCheck.valid) {
    flags.push({
      code: 'INVALID_USER_GSTIN',
      severity: 'blocking',
      field: 'userGstin',
      message: userGstinCheck.error ?? 'Invalid user GSTIN',
    });
  }

  // 2. Supplier (fromGstin)
  const fromGstinCheck = validateGstin(partA.fromGstin);
  if (!fromGstinCheck.valid) {
    flags.push({
      code: 'INVALID_FROM_GSTIN',
      severity: 'blocking',
      field: 'fromGstin',
      message: fromGstinCheck.error ?? 'Invalid supplier GSTIN',
    });
  } else if (
    fromGstinCheck.stateCode &&
    Number(fromGstinCheck.stateCode) !== partA.fromStateCode
  ) {
    flags.push({
      code: 'FROM_STATE_MISMATCH',
      severity: 'blocking',
      field: 'fromStateCode',
      message: `Supplier state code (${partA.fromStateCode}) does not match fromGstin state code (${fromGstinCheck.stateCode})`,
    });
  }

  // 3. Recipient (toGstin: valid GSTIN or 'URP')
  const normalizedToGstin = partA.toGstin.trim().toUpperCase();
  if (normalizedToGstin === urpToken) {
    // Valid unregistered recipient token
    if (!getStateName(String(partA.toStateCode).padStart(2, '0'))) {
      flags.push({
        code: 'INVALID_TO_STATE_CODE',
        severity: 'blocking',
        field: 'toStateCode',
        message: `Invalid recipient state code: ${partA.toStateCode}`,
      });
    }
  } else {
    const toGstinCheck = validateGstin(normalizedToGstin);
    if (!toGstinCheck.valid) {
      flags.push({
        code: 'INVALID_TO_GSTIN',
        severity: 'blocking',
        field: 'toGstin',
        message: toGstinCheck.error ?? `Recipient GSTIN must be valid or '${urpToken}'`,
      });
    } else if (
      toGstinCheck.stateCode &&
      Number(toGstinCheck.stateCode) !== partA.toStateCode
    ) {
      // For transType 2 or 4 (Bill To - Ship To), toStateCode MUST reflect Bill-To party
      flags.push({
        code: 'BILL_TO_STATE_MISMATCH',
        severity: 'blocking',
        field: 'toStateCode',
        message: `Bill-To state code (${partA.toStateCode}) does not match toGstin state code (${toGstinCheck.stateCode})`,
      });
    }
  }

  // 4. Ship-To / Dispatch-From checks
  if (partA.transType === 2 || partA.transType === 4) {
    if (!getStateName(String(partA.actualToStateCode).padStart(2, '0'))) {
      flags.push({
        code: 'INVALID_ACTUAL_TO_STATE_CODE',
        severity: 'blocking',
        field: 'actualToStateCode',
        message: `Invalid Ship-To state code: ${partA.actualToStateCode}`,
      });
    }
    if (!partA.toAddr1.trim() || !partA.toPlace.trim()) {
      flags.push({
        code: 'MISSING_SHIP_TO_ADDRESS',
        severity: 'warning',
        field: 'toAddr1',
        message: 'Ship-To address and place should be provided for Bill-To Ship-To transactions',
      });
    }
  }

  // 5. Pincode checks
  if (!Number.isInteger(partA.fromPincode) || partA.fromPincode < 100000 || partA.fromPincode > 999999) {
    flags.push({
      code: 'INVALID_FROM_PINCODE',
      severity: 'blocking',
      field: 'fromPincode',
      message: 'Supplier pincode must be a valid 6-digit number',
    });
  }
  if (!Number.isInteger(partA.toPincode) || partA.toPincode < 100000 || partA.toPincode > 999999) {
    flags.push({
      code: 'INVALID_TO_PINCODE',
      severity: 'blocking',
      field: 'toPincode',
      message: 'Recipient pincode must be a valid 6-digit number',
    });
  }

  // 6. Document No & Date
  const trimmedDocNo = partA.docNo.trim();
  if (trimmedDocNo.length === 0 || trimmedDocNo.length > 16) {
    flags.push({
      code: 'INVALID_DOC_NO',
      severity: 'blocking',
      field: 'docNo',
      message: 'Document number must be between 1 and 16 characters',
    });
  }

  if (!isValidIsoDate(partA.docDate)) {
    flags.push({
      code: 'INVALID_DOC_DATE',
      severity: 'blocking',
      field: 'docDate',
      message: `Invalid document date '${partA.docDate}'; expected valid YYYY-MM-DD`,
    });
  } else if (options?.referenceDate && isValidIsoDate(options.referenceDate)) {
    const docMs = Date.parse(`${partA.docDate}T00:00:00Z`);
    const refMs = Date.parse(`${options.referenceDate}T00:00:00Z`);
    const diffDays = Math.floor((refMs - docMs) / 86_400_000);
    if (diffDays > cfg.rules.max_document_age.max_days) {
      flags.push({
        code: 'DOC_AGE_EXCEEDED',
        severity: 'blocking',
        field: 'docDate',
        message: `Document date is ${diffDays} days old, exceeding the ${cfg.rules.max_document_age.max_days}-day limit`,
      });
    }
  }

  // 7. Tax split check (intra-state vs inter-state)
  const isIntraState = partA.fromStateCode === partA.toStateCode;
  if (isIntraState) {
    if (partA.igstValuePaise > 0) {
      flags.push({
        code: 'INTRA_STATE_IGST_NON_ZERO',
        severity: 'blocking',
        field: 'igstValuePaise',
        message: 'IGST must be 0 for intra-state supply',
      });
    }
    if (partA.cgstValuePaise !== partA.sgstValuePaise) {
      flags.push({
        code: 'INTRA_STATE_CGST_SGST_MISMATCH',
        severity: 'warning',
        field: 'cgstValuePaise',
        message: 'CGST and SGST values are expected to be equal for intra-state supply',
      });
    }
  } else {
    if (partA.cgstValuePaise > 0 || partA.sgstValuePaise > 0) {
      flags.push({
        code: 'INTER_STATE_CGST_SGST_NON_ZERO',
        severity: 'blocking',
        field: 'cgstValuePaise',
        message: 'CGST and SGST must be 0 for inter-state supply',
      });
    }
  }

  // 8. HSN validation (4-8 digits)
  const hsnRegex = /^\d{4,8}$/;
  if (!hsnRegex.test(partA.mainHsnCode.trim())) {
    flags.push({
      code: 'INVALID_MAIN_HSN',
      severity: 'blocking',
      field: 'mainHsnCode',
      message: 'Main HSN code must be 4 to 8 digits',
    });
  }

  if (partA.itemList.length === 0) {
    flags.push({
      code: 'EMPTY_ITEM_LIST',
      severity: 'blocking',
      field: 'itemList',
      message: 'At least one item is required in Part A',
    });
  } else {
    partA.itemList.forEach((item, idx) => {
      if (!hsnRegex.test(item.hsnCode.trim())) {
        flags.push({
          code: 'INVALID_ITEM_HSN',
          severity: 'blocking',
          field: `itemList[${idx}].hsnCode`,
          message: `Item #${item.itemNo} HSN code '${item.hsnCode}' must be 4 to 8 digits`,
        });
      }
    });
  }

  // 9. Invoice total reconciliation in exact integer paise
  const expectedTotalPaise = addPaise(
    BigInt(partA.totalValuePaise),
    BigInt(partA.cgstValuePaise),
    BigInt(partA.sgstValuePaise),
    BigInt(partA.igstValuePaise),
    BigInt(partA.cessValuePaise),
    BigInt(partA.totNonAdvolValPaise),
    BigInt(partA.othValuePaise)
  );
  const diffPaise = BigInt(partA.totInvValuePaise) - expectedTotalPaise;
  const absDiffPaise = diffPaise < BigInt(0) ? -diffPaise : diffPaise;
  if (absDiffPaise > BigInt(cfg.rules.bulk_json_schema.invoice_total_tolerance_paise)) {
    flags.push({
      code: 'INVOICE_TOTAL_MISMATCH',
      severity: 'blocking',
      field: 'totInvValuePaise',
      message: `Total invoice value (${partA.totInvValuePaise} paise) differs from sum of taxable + taxes (${expectedTotalPaise} paise) by more than ${cfg.rules.bulk_json_schema.invoice_total_tolerance_paise} paise`,
    });
  }

  const hasBlocking = flags.some((f) => f.severity === 'blocking');
  return {
    valid: !hasBlocking,
    flags,
  };
}
