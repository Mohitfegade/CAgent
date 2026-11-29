import { getTdsRulesConfig } from './rules';
import {
  toNonNegativeBigIntPaise,
  toSafePaiseNumber,
  type MoneyPaiseInput,
} from './thresholds';
import type { TdsRulesConfig } from './types';

const B_0 = BigInt(0);
const B_5000 = BigInt(5000);
const B_10000 = BigInt(10000);

const IST_OFFSET_MS = 330 * 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const FY_RE = /^(20\d{2})-(\d{2})$/;

export type TdsQuarter = 'Q1' | 'Q2' | 'Q3' | 'Q4';

interface CalendarDateParts {
  year: number;
  month: number;
  day: number;
}

export interface GetTdsDepositDueDateInput {
  deductDate: string | Date;
  config?: TdsRulesConfig;
}

export interface GetQuarterlyStatementDueDateInput {
  fy: string;
  quarter: TdsQuarter;
  config?: TdsRulesConfig;
}

export interface EstimateLateTdsInterestAndFeeInput {
  tdsPaise: MoneyPaiseInput;
  deductDate: string | Date;
  actualDeductedOn?: string | Date | null;
  depositedOn?: string | Date | null;
  statementDueDate?: string | Date | null;
  statementFiledOn?: string | Date | null;
  config?: TdsRulesConfig;
}

export interface EstimateLateTdsInterestAndFeeResult {
  isEstimated: true;
  disclaimer: string;
  lateDeductionInterestPaise: number;
  lateDepositInterestPaise: number;
  statementLateFeePaise: number;
  totalEstimatedPaise: number;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function formatCalendarDate(parts: CalendarDateParts): string {
  return `${String(parts.year).padStart(4, '0')}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

/**
 * Extracts IST (UTC+05:30) calendar year, month (1-12), and day (1-31).
 * Plain YYYY-MM-DD strings are treated as IST calendar dates directly.
 * Full ISO timestamps and Date instances are shifted by +05:30 before reading UTC parts.
 */
function toIstCalendarParts(
  input: string | Date,
  fieldName: string
): CalendarDateParts {
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (ISO_DATE_RE.test(trimmed)) {
      const [yStr, mStr, dStr] = trimmed.split('-');
      const year = Number(yStr);
      const month = Number(mStr);
      const day = Number(dStr);
      const probe = new Date(Date.UTC(year, month - 1, day));
      if (
        probe.getUTCFullYear() !== year ||
        probe.getUTCMonth() !== month - 1 ||
        probe.getUTCDate() !== day
      ) {
        throw new Error(`${fieldName} is not a valid calendar date: "${input}"`);
      }
      return { year, month, day };
    }

    const parsedMs = Date.parse(trimmed);
    if (Number.isNaN(parsedMs)) {
      throw new Error(`${fieldName} is not a valid date: "${input}"`);
    }
    const istDate = new Date(parsedMs + IST_OFFSET_MS);
    return {
      year: istDate.getUTCFullYear(),
      month: istDate.getUTCMonth() + 1,
      day: istDate.getUTCDate(),
    };
  }

  if (input instanceof Date) {
    const ms = input.getTime();
    if (Number.isNaN(ms)) {
      throw new Error(`${fieldName} is an invalid Date instance`);
    }
    const istDate = new Date(ms + IST_OFFSET_MS);
    return {
      year: istDate.getUTCFullYear(),
      month: istDate.getUTCMonth() + 1,
      day: istDate.getUTCDate(),
    };
  }

  throw new TypeError(`${fieldName} must be a date string or Date`);
}

function calendarPartsToEpochDay(parts: CalendarDateParts): number {
  return Math.floor(Date.UTC(parts.year, parts.month - 1, parts.day) / MS_PER_DAY);
}

/**
 * Counts calendar months (or part of month) between two IST dates when `end > start`.
 * Returns 0 if `end <= start`.
 * E.g. 2026-04-15 to 2026-04-20 -> 1 month; 2026-04-15 to 2026-05-08 -> 2 months.
 */
function countCalendarMonthsLate(
  start: CalendarDateParts,
  end: CalendarDateParts
): number {
  if (calendarPartsToEpochDay(end) <= calendarPartsToEpochDay(start)) {
    return 0;
  }
  return (end.year - start.year) * 12 + (end.month - start.month) + 1;
}

/**
 * Computes the statutory TDS challan deposit due date (YYYY-MM-DD in IST)
 * from `src/lib/rules/tds.json`:
 * - March deductions (`month === 3`): April 30 of the same year (`march_deposit_month/day`).
 * - All other months: `monthly_deposit_day` (7th) of the following month (Dec -> Jan 7 next year).
 */
export function getTdsDepositDueDate(
  input: GetTdsDepositDueDateInput
): string {
  const cfg = input.config ?? getTdsRulesConfig();
  const { year, month } = toIstCalendarParts(input.deductDate, 'deductDate');

  if (month === 3) {
    return formatCalendarDate({
      year,
      month: cfg.due_dates.march_deposit_month,
      day: cfg.due_dates.march_deposit_day,
    });
  }

  const dueMonth = month === 12 ? 1 : month + 1;
  const dueYear = month === 12 ? year + 1 : year;

  return formatCalendarDate({
    year: dueYear,
    month: dueMonth,
    day: cfg.due_dates.monthly_deposit_day,
  });
}

/**
 * Computes the statutory quarterly TDS statement due date (YYYY-MM-DD)
 * from `config.due_dates.quarterly_statements`.
 */
export function getQuarterlyStatementDueDate(
  input: GetQuarterlyStatementDueDateInput
): string {
  const cfg = input.config ?? getTdsRulesConfig();
  const match = FY_RE.exec(input.fy.trim());
  if (!match) {
    throw new Error(`Invalid FY format "${input.fy}". Expected "YYYY-YY" (e.g. "2026-27").`);
  }

  const fyStartYear = Number(match[1]);
  const fyEndSuffix = Number(match[2]);
  if ((fyStartYear + 1) % 100 !== fyEndSuffix) {
    throw new Error(`Invalid FY range "${input.fy}".`);
  }

  const qRule = cfg.due_dates.quarterly_statements[input.quarter];
  if (!qRule) {
    throw new Error(`Unknown TDS quarter "${input.quarter}"`);
  }

  const firstQuarterMonth = qRule.months[0];
  const quarterCalendarYear =
    firstQuarterMonth >= 4 ? fyStartYear : fyStartYear + 1;
  const dueYear = quarterCalendarYear + (qRule.next_calendar_year ? 1 : 0);

  return formatCalendarDate({
    year: dueYear,
    month: qRule.due_month,
    day: qRule.due_day,
  });
}

function calcMonthlyBpsInterest(
  tdsBig: bigint,
  bpsPerMonth: number,
  months: number
): bigint {
  if (tdsBig === B_0 || months <= 0 || bpsPerMonth <= 0) {
    return B_0;
  }
  const totalBps = BigInt(bpsPerMonth) * BigInt(months);
  return (tdsBig * totalBps + B_5000) / B_10000;
}

/**
 * Estimates late TDS deduction interest (1% per month/part), late deposit interest
 * (1.5% per month/part when deposited after deposit due date), and quarterly statement
 * late fee (Rs 200/day capped at `tdsPaise`).
 *
 * Always returns `isEstimated: true` and the statutory disclaimer from `tds.json`.
 */
export function estimateLateTdsInterestAndFee(
  input: EstimateLateTdsInterestAndFeeInput
): EstimateLateTdsInterestAndFeeResult {
  const cfg = input.config ?? getTdsRulesConfig();
  const {
    late_deduction_bps_per_month,
    late_deposit_bps_per_month,
    statement_late_fee_per_day_paise,
    estimate_disclaimer,
  } = cfg.interest_and_late_fee;

  const tdsBig = toNonNegativeBigIntPaise(input.tdsPaise, 'tdsPaise');
  const deductibleParts = toIstCalendarParts(input.deductDate, 'deductDate');
  const deductibleEpoch = calendarPartsToEpochDay(deductibleParts);

  let actualDeductedParts = deductibleParts;
  let lateDeductionMonths = 0;

  if (input.actualDeductedOn) {
    const candidateParts = toIstCalendarParts(
      input.actualDeductedOn,
      'actualDeductedOn'
    );
    if (calendarPartsToEpochDay(candidateParts) > deductibleEpoch) {
      actualDeductedParts = candidateParts;
      lateDeductionMonths = countCalendarMonthsLate(
        deductibleParts,
        candidateParts
      );
    }
  }

  const lateDeductionInterest = calcMonthlyBpsInterest(
    tdsBig,
    late_deduction_bps_per_month,
    lateDeductionMonths
  );

  let lateDepositMonths = 0;
  if (input.depositedOn) {
    const depositedParts = toIstCalendarParts(input.depositedOn, 'depositedOn');
    const dueDateStr = getTdsDepositDueDate({
      deductDate: formatCalendarDate(deductibleParts),
      config: cfg,
    });
    const dueParts = toIstCalendarParts(dueDateStr, 'depositDueDate');

    if (
      calendarPartsToEpochDay(depositedParts) > calendarPartsToEpochDay(dueParts)
    ) {
      // Sec 201(1A)(ii) / Sec 398 runs from actual deduction date to deposit date
      const interestStartParts =
        calendarPartsToEpochDay(depositedParts) >
        calendarPartsToEpochDay(actualDeductedParts)
          ? actualDeductedParts
          : deductibleParts;
      lateDepositMonths = countCalendarMonthsLate(
        interestStartParts,
        depositedParts
      );
    }
  }

  const lateDepositInterest = calcMonthlyBpsInterest(
    tdsBig,
    late_deposit_bps_per_month,
    lateDepositMonths
  );

  let statementLateFee = B_0;
  if (input.statementDueDate && input.statementFiledOn) {
    const stmtDueParts = toIstCalendarParts(
      input.statementDueDate,
      'statementDueDate'
    );
    const stmtFiledParts = toIstCalendarParts(
      input.statementFiledOn,
      'statementFiledOn'
    );
    const daysLate =
      calendarPartsToEpochDay(stmtFiledParts) -
      calendarPartsToEpochDay(stmtDueParts);

    if (daysLate > 0) {
      const rawFee =
        BigInt(daysLate) * BigInt(statement_late_fee_per_day_paise);
      statementLateFee = rawFee > tdsBig ? tdsBig : rawFee;
    }
  }

  const totalEstimated =
    lateDeductionInterest + lateDepositInterest + statementLateFee;

  return {
    isEstimated: true,
    disclaimer: estimate_disclaimer,
    lateDeductionInterestPaise: toSafePaiseNumber(
      lateDeductionInterest,
      'lateDeductionInterestPaise'
    ),
    lateDepositInterestPaise: toSafePaiseNumber(
      lateDepositInterest,
      'lateDepositInterestPaise'
    ),
    statementLateFeePaise: toSafePaiseNumber(
      statementLateFee,
      'statementLateFeePaise'
    ),
    totalEstimatedPaise: toSafePaiseNumber(totalEstimated, 'totalEstimatedPaise'),
  };
}
