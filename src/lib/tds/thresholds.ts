import { findTdsNatureRule } from './rules';
import type { TdsRulesConfig } from './types';

const B_0 = BigInt(0);
const B_MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);
const B_MIN_SAFE = BigInt(Number.MIN_SAFE_INTEGER);

export type MoneyPaiseInput = number | bigint;

export type TdsThresholdStatus = 'below_threshold' | 'to_deduct';

export type TdsThresholdReasonCode =
  | 'BELOW_THRESHOLD'
  | 'SINGLE_THRESHOLD_CROSSED'
  | 'AGGREGATE_THRESHOLD_CROSSED_CUMULATIVE'
  | 'AGGREGATE_THRESHOLD_CROSSED'
  | 'AGGREGATE_ALREADY_EXCEEDED';

export interface EvaluateVendorNatureThresholdInput {
  priorEntriesBasePaise?: MoneyPaiseInput;
  currentBasePaise: MoneyPaiseInput;
  alreadyDeductedBasePaise?: MoneyPaiseInput;
  natureCode: string;
  config?: TdsRulesConfig;
}

export interface EvaluateVendorNatureThresholdResult {
  status: TdsThresholdStatus;
  crossedSingle: boolean;
  crossedAggregateNow: boolean;
  cumulativeBasePaise: number;
  tdsTaxableBasePaise: number;
  reasonCode: TdsThresholdReasonCode;
}

export function toNonNegativeBigIntPaise(
  value: MoneyPaiseInput,
  fieldName: string
): bigint {
  if (typeof value === 'bigint') {
    if (value < B_0) {
      throw new RangeError(`${fieldName} must be non-negative, got ${value.toString()}`);
    }
    return value;
  }

  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new TypeError(
      `${fieldName} must be a safe integer paise value, got ${String(value)}`
    );
  }
  if (value < 0) {
    throw new RangeError(`${fieldName} must be non-negative, got ${value}`);
  }
  return BigInt(value);
}

export function toSafePaiseNumber(value: bigint, fieldName: string): number {
  if (value < B_MIN_SAFE || value > B_MAX_SAFE) {
    throw new RangeError(
      `${fieldName} exceeds JavaScript safe integer range: ${value.toString()}`
    );
  }
  return Number(value);
}

/**
 * Evaluates Section 393 single-payment and FY-aggregate TDS thresholds for a vendor + nature.
 *
 * - Reads `single_threshold_paise`, `aggregate_threshold_paise`, and
 *   `aggregate_deducts_full_cumulative` dynamically from `findTdsNatureRule`.
 * - Uses exact BigInt integer paise arithmetic (zero floats).
 * - When `aggregate_deducts_full_cumulative` is true (e.g. 194C / Sec 393 contractor)
 *   and the current entry crosses the FY aggregate threshold (`prior <= agg && cumulative > agg`),
 *   `tdsTaxableBasePaise` catches up on the full cumulative base minus `alreadyDeductedBasePaise`
 *   (clamped >= 0).
 */
export function evaluateVendorNatureThreshold(
  input: EvaluateVendorNatureThresholdInput
): EvaluateVendorNatureThresholdResult {
  const rule = findTdsNatureRule(input.natureCode, input.config);
  if (!rule) {
    throw new Error(`Unknown TDS nature code: "${input.natureCode}"`);
  }

  const prior = toNonNegativeBigIntPaise(
    input.priorEntriesBasePaise ?? 0,
    'priorEntriesBasePaise'
  );
  const current = toNonNegativeBigIntPaise(
    input.currentBasePaise,
    'currentBasePaise'
  );
  const alreadyDeducted = toNonNegativeBigIntPaise(
    input.alreadyDeductedBasePaise ?? 0,
    'alreadyDeductedBasePaise'
  );

  const singleThreshold =
    rule.single_threshold_paise !== null
      ? BigInt(rule.single_threshold_paise)
      : null;
  const aggregateThreshold =
    rule.aggregate_threshold_paise !== null
      ? BigInt(rule.aggregate_threshold_paise)
      : null;

  const cumulative = prior + current;

  const crossedSingle = singleThreshold !== null && current > singleThreshold;
  const crossedAggregateNow =
    aggregateThreshold !== null &&
    prior <= aggregateThreshold &&
    cumulative > aggregateThreshold;
  const wasAggregateAlreadyExceeded =
    aggregateThreshold !== null && prior > aggregateThreshold;

  if (current === B_0) {
    return {
      status: 'below_threshold',
      crossedSingle: false,
      crossedAggregateNow: false,
      cumulativeBasePaise: toSafePaiseNumber(cumulative, 'cumulativeBasePaise'),
      tdsTaxableBasePaise: 0,
      reasonCode: 'BELOW_THRESHOLD',
    };
  }

  let taxableBase = B_0;
  let status: TdsThresholdStatus = 'below_threshold';
  let reasonCode: TdsThresholdReasonCode = 'BELOW_THRESHOLD';

  if (crossedAggregateNow) {
    status = 'to_deduct';
    if (rule.aggregate_deducts_full_cumulative) {
      const catchUp = cumulative - alreadyDeducted;
      taxableBase = catchUp < B_0 ? B_0 : catchUp;
      reasonCode = 'AGGREGATE_THRESHOLD_CROSSED_CUMULATIVE';
    } else {
      taxableBase = current;
      reasonCode = 'AGGREGATE_THRESHOLD_CROSSED';
    }
  } else if (wasAggregateAlreadyExceeded) {
    status = 'to_deduct';
    taxableBase = current;
    reasonCode = 'AGGREGATE_ALREADY_EXCEEDED';
  } else if (crossedSingle) {
    status = 'to_deduct';
    taxableBase = current;
    reasonCode = 'SINGLE_THRESHOLD_CROSSED';
  }

  return {
    status,
    crossedSingle,
    crossedAggregateNow,
    cumulativeBasePaise: toSafePaiseNumber(cumulative, 'cumulativeBasePaise'),
    tdsTaxableBasePaise: toSafePaiseNumber(taxableBase, 'tdsTaxableBasePaise'),
    reasonCode,
  };
}
