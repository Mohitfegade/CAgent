import { findTdsNatureRule, getTdsRulesConfig } from './rules';
import {
  evaluateVendorNatureThreshold,
  toNonNegativeBigIntPaise,
  toSafePaiseNumber,
  type EvaluateVendorNatureThresholdResult,
  type MoneyPaiseInput,
  type TdsThresholdStatus,
} from './thresholds';
import type {
  LowerDeductionCert,
  TdsEntityType,
  TdsPanStatus,
  TdsRulesConfig,
} from './types';

const B_0 = BigInt(0);
const B_50 = BigInt(50);
const B_100 = BigInt(100);
const B_5000 = BigInt(5000);
const B_10000 = BigInt(10000);

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface CalculateTdsDeductionInput {
  grossPaise: MoneyPaiseInput;
  gstPaise?: MoneyPaiseInput;
  gstShownSeparately?: boolean;
  natureCode: string;
  panStatus: TdsPanStatus;
  vendorEntityType?: TdsEntityType;
  deductDate?: string;
  creditDate?: string;
  paymentDate?: string | null;
  lowerDeductionCert?: LowerDeductionCert | null;
  priorDeductedBasePaise?: MoneyPaiseInput;
  priorEntriesBasePaise?: MoneyPaiseInput;
  config?: TdsRulesConfig;
}

export interface CalculateTdsDeductionResult {
  basePaise: number;
  tdsTaxableBasePaise: number;
  rateBps: number;
  tdsPaise: number;
  netPayablePaise: number;
  deductDate: string;
  status: TdsThresholdStatus;
  appliedForm121: boolean;
  thresholdResult: EvaluateVendorNatureThresholdResult;
}

function assertIsoDate(value: string, fieldName: string): string {
  if (!ISO_DATE_RE.test(value)) {
    throw new Error(`${fieldName} must be in YYYY-MM-DD format, got "${value}"`);
  }
  const [yStr, mStr, dStr] = value.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (
    probe.getUTCFullYear() !== y ||
    probe.getUTCMonth() !== m - 1 ||
    probe.getUTCDate() !== d
  ) {
    throw new Error(`${fieldName} is not a valid calendar date: "${value}"`);
  }
  return value;
}

function resolveDeductDate(
  creditDate?: string,
  paymentDate?: string | null,
  explicitDeductDate?: string
): string {
  if (creditDate) {
    const validCredit = assertIsoDate(creditDate, 'creditDate');
    if (paymentDate) {
      const validPayment = assertIsoDate(paymentDate, 'paymentDate');
      return validPayment < validCredit ? validPayment : validCredit;
    }
    return validCredit;
  }

  if (explicitDeductDate) {
    return assertIsoDate(explicitDeductDate, 'deductDate');
  }

  throw new Error('Either creditDate or deductDate must be provided');
}

function roundNearestRupeeHalfUp(paise: bigint): bigint {
  if (paise <= B_0) return B_0;
  return ((paise + B_50) / B_100) * B_100;
}

/**
 * Computes deterministic Income-tax Act 2025 (Section 393) TDS deduction for a single bill/entry.
 *
 * - Excludes GST from base when `gstShownSeparately` is true (clamped >= 0).
 * - Deduct date is the earlier of `creditDate` and `paymentDate`.
 * - Evaluates single and FY aggregate thresholds via `evaluateVendorNatureThreshold`.
 * - Selects rate in basis points: missing/invalid/inoperative PAN -> `rate_bps_no_pan`;
 *   else valid Form 121 matching nature and deductDate window -> `reducedRateBps`;
 *   else `rate_bps_with_pan`.
 * - Uses exact BigInt half-up rounding (`(base * rateBps + 5000) / 10000`), optionally
 *   rounded to nearest rupee if `config.rounding.tds_per_entry_nearest_rupee` is true.
 */
export function calculateTdsDeduction(
  input: CalculateTdsDeductionInput
): CalculateTdsDeductionResult {
  const cfg = input.config ?? getTdsRulesConfig();
  const rule = findTdsNatureRule(input.natureCode, cfg);
  if (!rule) {
    throw new Error(`Unknown TDS nature code: "${input.natureCode}"`);
  }

  const gross = toNonNegativeBigIntPaise(input.grossPaise, 'grossPaise');
  const gst = toNonNegativeBigIntPaise(input.gstPaise ?? 0, 'gstPaise');
  const gstShownSeparately = input.gstShownSeparately ?? false;

  const rawBase = gstShownSeparately ? gross - gst : gross;
  const base = rawBase < B_0 ? B_0 : rawBase;

  const effectiveDeductDate = resolveDeductDate(
    input.creditDate,
    input.paymentDate,
    input.deductDate
  );

  const thresholdResult = evaluateVendorNatureThreshold({
    priorEntriesBasePaise: input.priorEntriesBasePaise ?? 0,
    currentBasePaise: base,
    alreadyDeductedBasePaise: input.priorDeductedBasePaise ?? 0,
    natureCode: input.natureCode,
    config: cfg,
  });

  const basePaiseNum = toSafePaiseNumber(base, 'basePaise');

  if (thresholdResult.status === 'below_threshold') {
    return {
      basePaise: basePaiseNum,
      tdsTaxableBasePaise: thresholdResult.tdsTaxableBasePaise,
      rateBps: 0,
      tdsPaise: 0,
      netPayablePaise: toSafePaiseNumber(gross, 'netPayablePaise'),
      deductDate: effectiveDeductDate,
      status: 'below_threshold',
      appliedForm121: false,
      thresholdResult,
    };
  }

  let rateBpsNum: number;
  let appliedForm121 = false;

  if (input.panStatus !== 'valid') {
    rateBpsNum = rule.rate_bps_no_pan;
  } else if (
    input.lowerDeductionCert &&
    input.lowerDeductionCert.natureCode === input.natureCode &&
    effectiveDeductDate >= assertIsoDate(input.lowerDeductionCert.validFrom, 'lowerDeductionCert.validFrom') &&
    effectiveDeductDate <= assertIsoDate(input.lowerDeductionCert.validTo, 'lowerDeductionCert.validTo')
  ) {
    if (
      !Number.isInteger(input.lowerDeductionCert.reducedRateBps) ||
      input.lowerDeductionCert.reducedRateBps < 0 ||
      input.lowerDeductionCert.reducedRateBps > 10000
    ) {
      throw new RangeError(
        `lowerDeductionCert.reducedRateBps must be an integer between 0 and 10000, got ${input.lowerDeductionCert.reducedRateBps}`
      );
    }
    rateBpsNum = input.lowerDeductionCert.reducedRateBps;
    appliedForm121 = true;
  } else {
    rateBpsNum = rule.rate_bps_with_pan;
  }

  const taxableBase = BigInt(thresholdResult.tdsTaxableBasePaise);
  const rateBpsBig = BigInt(rateBpsNum);

  let tds = (taxableBase * rateBpsBig + B_5000) / B_10000;
  if (cfg.rounding.tds_per_entry_nearest_rupee) {
    tds = roundNearestRupeeHalfUp(tds);
  }

  const netPayable = gross - tds;

  return {
    basePaise: basePaiseNum,
    tdsTaxableBasePaise: thresholdResult.tdsTaxableBasePaise,
    rateBps: rateBpsNum,
    tdsPaise: toSafePaiseNumber(tds, 'tdsPaise'),
    netPayablePaise: toSafePaiseNumber(netPayable, 'netPayablePaise'),
    deductDate: effectiveDeductDate,
    status: 'to_deduct',
    appliedForm121,
    thresholdResult,
  };
}
