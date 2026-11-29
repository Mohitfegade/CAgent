import type { AatoBand } from '@/lib/domain/tenancy';
import { getGstr3bRulesConfig } from './rules';
import type {
  Gstr3bEstimateSummary,
  Gstr3bRulesConfig,
  TaxHeadsPaise,
} from './types';

export type TurnoverSlab = keyof Gstr3bRulesConfig['rules']['late_fee']['caps_paise'];

export interface EstimateInterestAndLateFeeInput {
  netCashTaxLiabilityPaise: TaxHeadsPaise;
  daysLate: number;
  isNilReturn: boolean;
  turnoverSlab?: TurnoverSlab;
  config?: Gstr3bRulesConfig;
}

const B_0 = BigInt(0);
const B_1 = BigInt(1);
const B_2 = BigInt(2);
const BPS_DENOMINATOR = BigInt(10000);

function toBigIntPaise(value: number, label: string): bigint {
  if (!Number.isInteger(value)) {
    throw new TypeError(`${label} must be an integer paise value, got ${value}`);
  }
  return BigInt(value);
}

function clampNonNegative(value: bigint): bigint {
  return value < B_0 ? B_0 : value;
}

/**
 * Exact BigInt half-up division for non-negative numerator and positive denominator.
 */
function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (numerator <= B_0 || denominator <= B_0) {
    return B_0;
  }
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  return remainder * B_2 >= denominator ? quotient + B_1 : quotient;
}

/**
 * Maps a client's AATO band to the statutory Notification 19/2021-CT late-fee cap slab.
 */
export function mapAatoBandToTurnoverSlab(aatoBand: AatoBand): TurnoverSlab {
  switch (aatoBand) {
    case 'below_40l':
    case '40l_to_1_5cr':
      return 'upto_1_5cr';
    case '1_5cr_to_5cr':
      return 'upto_5cr';
    case 'above_5cr':
      return 'above_5cr';
  }
}

/**
 * Estimates GSTR-3B Section 50(1) interest on net cash tax liability and Section 47 late fee.
 *
 * Always reads rates, days-in-year, per-day late fee, caps, and disclaimers from
 * `getGstr3bRulesConfig()`. Marked `isEstimated: true` because portal-computed values
 * in Table 5.1 / payment screen are final.
 */
export function estimateInterestAndLateFee(
  input: EstimateInterestAndLateFeeInput
): Gstr3bEstimateSummary {
  if (!Number.isInteger(input.daysLate) || input.daysLate < 0) {
    throw new RangeError(
      `daysLate must be a non-negative integer, got ${input.daysLate}`
    );
  }

  const cfg = input.config ?? getGstr3bRulesConfig();
  const interestCfg = cfg.rules.interest;
  const lateFeeCfg = cfg.rules.late_fee;

  const days = BigInt(input.daysLate);
  const rateBps = BigInt(interestCfg.annual_rate_bps);
  const daysInYear = BigInt(interestCfg.days_in_year);
  const interestDenom = BPS_DENOMINATOR * daysInYear;

  const cashIgst = clampNonNegative(
    toBigIntPaise(input.netCashTaxLiabilityPaise.igstPaise, 'netCashTaxLiabilityPaise.igstPaise')
  );
  const cashCgst = clampNonNegative(
    toBigIntPaise(input.netCashTaxLiabilityPaise.cgstPaise, 'netCashTaxLiabilityPaise.cgstPaise')
  );
  const cashSgst = clampNonNegative(
    toBigIntPaise(input.netCashTaxLiabilityPaise.sgstPaise, 'netCashTaxLiabilityPaise.sgstPaise')
  );
  const cashCess = clampNonNegative(
    toBigIntPaise(input.netCashTaxLiabilityPaise.cessPaise, 'netCashTaxLiabilityPaise.cessPaise')
  );

  // Section 50(1) Proviso interest per head on net cash tax liability
  const igstInterest = divRoundHalfUp(cashIgst * rateBps * days, interestDenom);
  const cgstInterest = divRoundHalfUp(cashCgst * rateBps * days, interestDenom);
  const sgstInterest = divRoundHalfUp(cashSgst * rateBps * days, interestDenom);
  const cessInterest = divRoundHalfUp(cashCess * rateBps * days, interestDenom);

  // Section 47 late fee split CGST/SGST and capped by turnover slab
  const slab: TurnoverSlab =
    input.turnoverSlab ?? (input.isNilReturn ? 'nil' : 'above_5cr');
  const perDayTotal = BigInt(
    input.isNilReturn
      ? lateFeeCfg.nil_per_day_total_paise
      : lateFeeCfg.non_nil_per_day_total_paise
  );
  const capTotal = BigInt(lateFeeCfg.caps_paise[slab]);

  const uncappedLateFee = perDayTotal * days;
  const cappedLateFee =
    uncappedLateFee < capTotal ? uncappedLateFee : capTotal;

  const cgstShareBps = BigInt(lateFeeCfg.cgst_share_bps);
  const sgstShareBps = BigInt(lateFeeCfg.sgst_share_bps);

  const cgstLateFee = divRoundHalfUp(
    cappedLateFee * cgstShareBps,
    BPS_DENOMINATOR
  );
  const sgstLateFee =
    cgstShareBps + sgstShareBps === BPS_DENOMINATOR
      ? cappedLateFee - cgstLateFee
      : divRoundHalfUp(cappedLateFee * sgstShareBps, BPS_DENOMINATOR);

  const totalCharges =
    igstInterest +
    cgstInterest +
    sgstInterest +
    cessInterest +
    cgstLateFee +
    sgstLateFee;

  const disclaimer =
    interestCfg.estimate_disclaimer === lateFeeCfg.estimate_disclaimer
      ? interestCfg.estimate_disclaimer
      : `${interestCfg.estimate_disclaimer} ${lateFeeCfg.estimate_disclaimer}`;

  return {
    isEstimated: true,
    disclaimer,
    daysLate: input.daysLate,
    isNilReturn: input.isNilReturn,
    interestPaise: {
      igstPaise: Number(igstInterest),
      cgstPaise: Number(cgstInterest),
      sgstPaise: Number(sgstInterest),
      cessPaise: Number(cessInterest),
    },
    lateFeePaise: {
      igstPaise: 0,
      cgstPaise: Number(cgstLateFee),
      sgstPaise: Number(sgstLateFee),
      cessPaise: 0,
    },
    totalEstimatedChargesPaise: Number(totalCharges),
    citations: [interestCfg.citation, lateFeeCfg.citation],
  };
}
