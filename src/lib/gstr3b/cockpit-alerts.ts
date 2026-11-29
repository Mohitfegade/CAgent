import { parseFp } from '@/lib/period';
import { getGstr3bRulesConfig } from './rules';
import type {
  Gstr3bBlockerFlag,
  Gstr3bComputedSummary,
  Gstr3bDiffRow,
  Gstr3bRunRecord,
  Gstr3bRunStatus,
} from './types';

const MS_PER_DAY = 1000 * 60 * 60 * 24;

const MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/**
 * Category 1 States for QRMP staggered GSTR-3B due date (mirrors src/lib/period.ts).
 */
const QRMP_CAT1_STATE_CODES = new Set([
  '22', '23', '24', '25', '26', '27', '29', '30',
  '31', '32', '33', '34', '35', '36', '37',
]);

export interface EvaluateGstr3bCockpitOptions {
  now?: Date | string;
  diffs?: Gstr3bDiffRow[];
  unresolvedBlockingDiffs?: number;
  scheme?: 'regular' | 'qrmp';
  stateCode?: string;
}

export interface Gstr3bCockpitState {
  period: string;
  status: Gstr3bRunStatus;
  dueDay: number;
  dueDateIso: string;
  dueDateLabel: string;
  daysToDueDate: number;
  countdownDays: number;
  nextMonthlyDueDayCountdown: number;
  isOverdue: boolean;
  isDueToday: boolean;
  isDueSoon: boolean;
  totalPmt06CashPaise: number;
  paymentPendingWarning: boolean;
  unresolvedBlockingDiffs: number;
  blockingFlags: Gstr3bBlockerFlag[];
  warningFlags: Gstr3bBlockerFlag[];
  canMarkReadyToFile: boolean;
  alertLevel: 'critical' | 'warning' | 'ready' | 'filed';
}

export interface Gstr3bRunLike {
  period: string;
  status: Gstr3bRunStatus;
  computed: Gstr3bComputedSummary;
  diffs?: Gstr3bDiffRow[];
  unresolvedBlockingDiffs?: number;
  scheme?: 'regular' | 'qrmp';
  stateCode?: string;
}

function toUtcDayEpoch(input?: Date | string): {
  year: number;
  month: number; // 1-12
  day: number;
  epochMs: number;
} {
  if (typeof input === 'string') {
    const isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
    if (isoDateOnly) {
      const year = Number(isoDateOnly[1]);
      const month = Number(isoDateOnly[2]);
      const day = Number(isoDateOnly[3]);
      return { year, month, day, epochMs: Date.UTC(year, month - 1, day) };
    }
    const parsed = new Date(input);
    if (Number.isNaN(parsed.getTime())) {
      throw new Error(`Invalid reference date: "${input}"`);
    }
    const year = parsed.getUTCFullYear();
    const month = parsed.getUTCMonth() + 1;
    const day = parsed.getUTCDate();
    return { year, month, day, epochMs: Date.UTC(year, month - 1, day) };
  }

  const d = input ?? new Date();
  if (Number.isNaN(d.getTime())) {
    throw new Error('Invalid Date instance passed to evaluateGstr3bCockpitState');
  }
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  const day = d.getDate();
  return { year, month, day, epochMs: Date.UTC(year, month - 1, day) };
}

function getDueDatePartsForPeriod(
  period: string,
  scheme: 'regular' | 'qrmp',
  stateCode?: string
): { dueYear: number; dueMonth: number; dueDay: number } {
  const cfg = getGstr3bRulesConfig();
  const dueDatesCfg = cfg.rules.due_dates;
  const { month, year } = parseFp(period);

  if (scheme === 'qrmp') {
    let dueMonth: number;
    let dueYear: number;
    if (month >= 4 && month <= 6) {
      dueMonth = 7;
      dueYear = year;
    } else if (month >= 7 && month <= 9) {
      dueMonth = 10;
      dueYear = year;
    } else if (month >= 10 && month <= 12) {
      dueMonth = 1;
      dueYear = year + 1;
    } else {
      dueMonth = 4;
      dueYear = year;
    }

    let dueDay = dueDatesCfg.qrmp_group_x_due_day;
    if (stateCode && stateCode.trim() !== '') {
      const normalizedCode = stateCode.trim().slice(0, 2).padStart(2, '0');
      dueDay = QRMP_CAT1_STATE_CODES.has(normalizedCode)
        ? dueDatesCfg.qrmp_group_x_due_day
        : dueDatesCfg.qrmp_group_y_due_day;
    }
    return { dueYear, dueMonth, dueDay };
  }

  // Regular monthly return: due on `monthly_due_day` (20th) of the subsequent month
  if (month === 12) {
    return { dueYear: year + 1, dueMonth: 1, dueDay: dueDatesCfg.monthly_due_day };
  }
  return { dueYear: year, dueMonth: month + 1, dueDay: dueDatesCfg.monthly_due_day };
}

function computeNextMonthlyDueDayCountdown(
  nowParts: { year: number; month: number; day: number; epochMs: number },
  monthlyDueDay: number
): number {
  let targetYear = nowParts.year;
  let targetMonth = nowParts.month;
  if (nowParts.day > monthlyDueDay) {
    if (targetMonth === 12) {
      targetMonth = 1;
      targetYear += 1;
    } else {
      targetMonth += 1;
    }
  }
  const targetMs = Date.UTC(targetYear, targetMonth - 1, monthlyDueDay);
  return Math.max(0, Math.round((targetMs - nowParts.epochMs) / MS_PER_DAY));
}

function isPlainOptionsObject(
  value: unknown
): value is EvaluateGstr3bCockpitOptions {
  return (
    typeof value === 'object' &&
    value !== null &&
    !(value instanceof Date)
  );
}

/**
 * Evaluates GSTR-3B cockpit alerts, statutory due-date countdown (reading `monthly_due_day`
 * from `getGstr3bRulesConfig()`), PMT-06 payment pending warning, and `ready_to_file` gating.
 */
export function evaluateGstr3bCockpitState(
  run: Gstr3bRunRecord | Gstr3bRunLike,
  nowOrOptions?: Date | string | EvaluateGstr3bCockpitOptions,
  extraOptions?: Omit<EvaluateGstr3bCockpitOptions, 'now'>
): Gstr3bCockpitState {
  const cfg = getGstr3bRulesConfig();
  const monthlyDueDay = cfg.rules.due_dates.monthly_due_day;

  let nowInput: Date | string | undefined;
  let opts: EvaluateGstr3bCockpitOptions = {};

  if (isPlainOptionsObject(nowOrOptions)) {
    opts = nowOrOptions;
    nowInput = nowOrOptions.now;
  } else {
    nowInput = nowOrOptions;
    opts = extraOptions ?? {};
  }

  const nowParts = toUtcDayEpoch(nowInput);
  const runAsLike = run as Gstr3bRunLike;
  const scheme = opts.scheme ?? runAsLike.scheme ?? 'regular';
  const stateCode = opts.stateCode ?? runAsLike.stateCode ?? run.computed.clientGstin.slice(0, 2);

  const { dueYear, dueMonth, dueDay } = getDueDatePartsForPeriod(
    run.period,
    scheme,
    stateCode
  );
  const dueEpochMs = Date.UTC(dueYear, dueMonth - 1, dueDay);
  const daysToDueDate = Math.round((dueEpochMs - nowParts.epochMs) / MS_PER_DAY);
  const countdownDays = Math.max(0, daysToDueDate);
  const nextMonthlyDueDayCountdown = computeNextMonthlyDueDayCountdown(
    nowParts,
    monthlyDueDay
  );

  const dueDateIso = `${String(dueYear).padStart(4, '0')}-${String(dueMonth).padStart(
    2,
    '0'
  )}-${String(dueDay).padStart(2, '0')}`;
  const dueDateLabel = `${String(dueDay).padStart(2, '0')} ${
    MONTH_SHORT_NAMES[dueMonth - 1]
  } ${dueYear}`;

  const totalPmt06CashPaise = run.computed.setoffPlan.totalPmt06CashPaise;
  const paymentPendingWarning =
    totalPmt06CashPaise > 0 && run.status !== 'filed_manually';

  const blockingFlags = run.computed.blockers.filter(
    (flag) => flag.severity === 'blocking'
  );
  const warningFlags = run.computed.blockers.filter(
    (flag) => flag.severity === 'warning'
  );

  const diffs = opts.diffs ?? runAsLike.diffs ?? [];
  const unresolvedBlockingDiffs =
    opts.unresolvedBlockingDiffs ??
    runAsLike.unresolvedBlockingDiffs ??
    diffs.filter((d) => !d.resolved).length;

  const canMarkReadyToFile =
    unresolvedBlockingDiffs === 0 && blockingFlags.length === 0;

  const isOverdue = daysToDueDate < 0 && run.status !== 'filed_manually';
  const isDueToday = daysToDueDate === 0 && run.status !== 'filed_manually';
  const isDueSoon =
    daysToDueDate >= 0 && daysToDueDate <= 5 && run.status !== 'filed_manually';

  let alertLevel: Gstr3bCockpitState['alertLevel'];
  if (run.status === 'filed_manually') {
    alertLevel = 'filed';
  } else if (!canMarkReadyToFile || isOverdue || isDueToday) {
    alertLevel = 'critical';
  } else if (paymentPendingWarning || warningFlags.length > 0 || isDueSoon) {
    alertLevel = 'warning';
  } else {
    alertLevel = 'ready';
  }

  return {
    period: run.period,
    status: run.status,
    dueDay,
    dueDateIso,
    dueDateLabel,
    daysToDueDate,
    countdownDays,
    nextMonthlyDueDayCountdown,
    isOverdue,
    isDueToday,
    isDueSoon,
    totalPmt06CashPaise,
    paymentPendingWarning,
    unresolvedBlockingDiffs,
    blockingFlags,
    warningFlags,
    canMarkReadyToFile,
    alertLevel,
  };
}
