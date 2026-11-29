import { formatINR, roundToRupee, toRupees } from '@/lib/money';
import { parseFp } from '@/lib/period';
import { findTdsNatureRule, getTdsRulesConfig } from './rules';
import type {
  TdsDepositRecord,
  TdsEntryRecord,
  TdsRulesConfig,
  VendorRecord,
} from './types';

export const TDS_WORKINGS_NOTICE =
  'Pre-Filing Workings Only — Deposit & File Manually';
export const TDS_STATUTORY_FOOTER =
  'Prepared by software. Verified and deposited/filed by a person.';

const B_0 = BigInt(0);
const B_1 = BigInt(1);
const B_2 = BigInt(2);
const B_10000 = BigInt(10000);

const QUARTER_LABELS: Record<TdsQuarter, string> = {
  Q1: 'Q1 (Apr–Jun)',
  Q2: 'Q2 (Jul–Sep)',
  Q3: 'Q3 (Oct–Dec)',
  Q4: 'Q4 (Jan–Mar)',
};

const PAYMENT_CODE_LABELS: Record<string, string> = {
  '94C': 'Payment to Contractors (Sec 393 / legacy 194C)',
  '94J': 'Fees for Professional / Technical Services (Sec 393 / legacy 194J)',
  '94I': 'Rent (Sec 393 / legacy 194I)',
  '94H': 'Commission or Brokerage (Sec 393 / legacy 194H)',
  '94A': 'Interest other than Interest on Securities (Sec 393 / legacy 194A)',
};

export type TdsQuarter = 'Q1' | 'Q2' | 'Q3' | 'Q4';

export interface BuildTdsMonthlyChallanInput {
  clientName: string;
  tan?: string | null;
  period: string; // MMYYYY
  entries: TdsEntryRecord[];
  deposits?: TdsDepositRecord[];
  referenceDate?: Date | string;
  config?: TdsRulesConfig;
}

export interface TdsMonthlyChallanRow {
  paymentCode: string;
  description: string;
  entryCount: number;
  basePaise: number;
  tdsPaise: number;
  depositedTdsPaise: number;
  interestEstimatePaise: number;
  lateFeeEstimatePaise: number;
  preRoundingTotalPaise: number;
  challanRoundedTotalPaise: number;
  roundingAdjustmentPaise: number;
  netPayablePaise: number;
}

export interface TdsMonthlyChallanTotals {
  entryCount: number;
  basePaise: number;
  tdsPaise: number;
  depositedTdsPaise: number;
  interestEstimatePaise: number;
  lateFeeEstimatePaise: number;
  preRoundingTotalPaise: number;
  challanRoundedTotalPaise: number;
  roundingAdjustmentPaise: number;
  netPayablePaise: number;
}

export interface TdsMonthlyChallanWorkings {
  notice: string;
  clientName: string;
  tan: string;
  period: string;
  periodLabel: string;
  dueDateIso: string;
  disclaimer: string;
  rows: TdsMonthlyChallanRow[];
  totals: TdsMonthlyChallanTotals;
  csv: string;
}

export interface BuildTdsQuarterlyDataPackInput {
  clientName: string;
  tan?: string | null;
  fy: string;
  quarter: TdsQuarter;
  entries: TdsEntryRecord[];
  config?: TdsRulesConfig;
}

export interface Form131VendorInfo {
  id?: string;
  name: string;
  pan: string | null;
  panStatus?: VendorRecord['panStatus'];
}

export interface BuildForm131DataSheetInput {
  clientName: string;
  tan?: string | null;
  vendor: Form131VendorInfo;
  fy: string;
  quarter: TdsQuarter;
  entries: TdsEntryRecord[];
  deposits?: TdsDepositRecord[];
  config?: TdsRulesConfig;
}

export interface Form131CertificateDataSheet {
  header: Record<string, string>;
  rows: Array<Record<string, string | number>>;
  csv: string;
}

function assertIntegerPaise(value: number, label: string): bigint {
  if (!Number.isInteger(value)) {
    throw new TypeError(`${label} must be an integer paise value, got ${value}`);
  }
  return BigInt(value);
}

/**
 * Converts integer paise to a fixed 2-decimal rupee string using `toRupees`
 * strictly at the formatting boundary (zero floats in arithmetic).
 */
function formatPaiseDecimal(value: number | bigint, label = 'amount'): string {
  const paise =
    typeof value === 'bigint' ? value : assertIntegerPaise(value, label);
  return toRupees(paise).toFixed(2);
}

function formatPaiseInr(value: number | bigint, label = 'amount'): string {
  const paise =
    typeof value === 'bigint' ? value : assertIntegerPaise(value, label);
  return formatINR(paise, { showPaise: true });
}

function formatBpsPercent(rateBps: number): string {
  if (!Number.isInteger(rateBps) || rateBps < 0) {
    throw new TypeError(`rateBps must be a non-negative integer, got ${rateBps}`);
  }
  const whole = Math.trunc(rateBps / 100);
  const frac = String(rateBps % 100).padStart(2, '0');
  return `${whole}.${frac}%`;
}

function formatPeriodLabel(period: string): string {
  try {
    const parsed = parseFp(period);
    return `${parsed.monthName} ${parsed.year}`;
  } catch {
    return period;
  }
}

/**
 * Neutralizes CSV formula injection (CWE-1236) while keeping pure numeric strings unprefixed.
 */
function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return '';
  }
  let str = String(value);

  if (/^[=+\-@\t\r]/.test(str)) {
    const isPureNumber = /^[+\-]?\d+(\.\d+)?$/.test(str.trim());
    if (!isPureNumber) {
      str = `'${str}`;
    }
  }

  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function csvRow(cells: Array<string | number | null | undefined>): string {
  return cells.map(escapeCsvCell).join(',');
}

function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function roundHalfUpBps(amountPaise: bigint, bps: bigint): bigint {
  if (amountPaise <= B_0 || bps <= B_0) return B_0;
  const prod = amountPaise * bps;
  let quotient = prod / B_10000;
  const remainder = prod % B_10000;
  if (remainder * B_2 >= B_10000) {
    quotient += B_1;
  }
  return quotient;
}

function parseIsoDateParts(
  isoDate: string
): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!m) return null;
  return {
    year: Number(m[1]),
    month: Number(m[2]),
    day: Number(m[3]),
  };
}

function toIsoDate(input?: Date | string): string {
  if (!input) {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      throw new Error(`Invalid referenceDate: "${input}"`);
    }
    return parsed.toISOString().slice(0, 10);
  }
  if (Number.isNaN(input.getTime())) {
    throw new Error('Invalid Date instance for referenceDate');
  }
  const y = input.getFullYear();
  const m = String(input.getMonth() + 1).padStart(2, '0');
  const d = String(input.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Counts months or part of a month elapsed between startIso and endIso (0 if endIso <= startIso).
 */
function countMonthsOrPart(startIso: string, endIso: string): number {
  if (endIso <= startIso) return 0;
  const start = parseIsoDateParts(startIso);
  const end = parseIsoDateParts(endIso);
  if (!start || !end) return 0;
  const monthsDiff = (end.year - start.year) * 12 + (end.month - start.month);
  if (end.day > start.day) {
    return monthsDiff + 1;
  }
  return Math.max(1, monthsDiff);
}

function getPeriodDepositDueDateIso(period: string, cfg: TdsRulesConfig): string {
  const { month, year } = parseFp(period);
  if (month === 3) {
    return `${year}-${String(cfg.due_dates.march_deposit_month).padStart(2, '0')}-${String(
      cfg.due_dates.march_deposit_day
    ).padStart(2, '0')}`;
  }
  const dueYear = month === 12 ? year + 1 : year;
  const dueMonth = month === 12 ? 1 : month + 1;
  return `${dueYear}-${String(dueMonth).padStart(2, '0')}-${String(
    cfg.due_dates.monthly_deposit_day
  ).padStart(2, '0')}`;
}

function getQuarterDueDateIso(
  fy: string,
  quarter: TdsQuarter,
  cfg: TdsRulesConfig
): string {
  const qCfg = cfg.due_dates.quarterly_statements[quarter];
  if (!qCfg) {
    throw new Error(`Invalid quarter "${quarter}" in TDS rules config.`);
  }
  const fyMatch = /^(20\d{2})-(\d{2})$/.exec(fy.trim());
  if (!fyMatch) {
    throw new Error(`Invalid FY format "${fy}". Expected YYYY-YY (e.g. "2026-27").`);
  }
  const fyStartYear = Number(fyMatch[1]);
  const quarterCalendarYear =
    Math.min(...qCfg.months) >= 4 ? fyStartYear : fyStartYear + 1;
  const dueYear = quarterCalendarYear + (qCfg.next_calendar_year ? 1 : 0);
  return `${dueYear}-${String(qCfg.due_month).padStart(2, '0')}-${String(
    qCfg.due_day
  ).padStart(2, '0')}`;
}

function getQuarterPeriodSet(fy: string, quarter: TdsQuarter, cfg: TdsRulesConfig): Set<string> {
  const qCfg = cfg.due_dates.quarterly_statements[quarter];
  const fyMatch = /^(20\d{2})-(\d{2})$/.exec(fy.trim());
  if (!fyMatch) {
    throw new Error(`Invalid FY format "${fy}". Expected YYYY-YY (e.g. "2026-27").`);
  }
  const fyStartYear = Number(fyMatch[1]);
  const set = new Set<string>();
  for (const m of qCfg.months) {
    const calYear = m >= 4 ? fyStartYear : fyStartYear + 1;
    set.add(`${String(m).padStart(2, '0')}${calYear}`);
  }
  return set;
}

function getOrderedPaymentCodes(
  entries: TdsEntryRecord[],
  deposits: TdsDepositRecord[],
  cfg: TdsRulesConfig
): string[] {
  const ordered: string[] = [];
  const seen = new Set<string>();

  for (const nature of cfg.natures) {
    if (!seen.has(nature.payment_code)) {
      seen.add(nature.payment_code);
      ordered.push(nature.payment_code);
    }
  }
  const extras = new Set<string>();
  for (const e of entries) {
    if (!seen.has(e.paymentCode)) extras.add(e.paymentCode);
  }
  for (const d of deposits) {
    if (!seen.has(d.paymentCode)) extras.add(d.paymentCode);
  }
  for (const code of Array.from(extras).sort()) {
    ordered.push(code);
  }
  return ordered;
}

function computeEntryInterestEstimatePaise(
  entry: TdsEntryRecord,
  refIso: string,
  cfg: TdsRulesConfig
): bigint {
  if (entry.status === 'deposited' || entry.tdsPaise <= 0) {
    return B_0;
  }
  const tdsBig = assertIntegerPaise(entry.tdsPaise, 'entry.tdsPaise');
  if (refIso <= entry.dueDate) {
    return B_0;
  }

  let totalInterest = B_0;
  // Late deduction: from creditDate to deductDate (or refIso if still to_deduct)
  if (entry.status === 'to_deduct') {
    const lateDeductionMonths = countMonthsOrPart(entry.creditDate, refIso);
    if (lateDeductionMonths > 0) {
      totalInterest += roundHalfUpBps(
        tdsBig,
        BigInt(cfg.interest_and_late_fee.late_deduction_bps_per_month) *
          BigInt(lateDeductionMonths)
      );
    }
  } else {
    // status === 'deducted' and past due date
    if (entry.deductDate > entry.creditDate) {
      const lateDeductionMonths = countMonthsOrPart(entry.creditDate, entry.deductDate);
      if (lateDeductionMonths > 0) {
        totalInterest += roundHalfUpBps(
          tdsBig,
          BigInt(cfg.interest_and_late_fee.late_deduction_bps_per_month) *
            BigInt(lateDeductionMonths)
        );
      }
    }
    const lateDepositMonths = countMonthsOrPart(entry.deductDate, refIso);
    if (lateDepositMonths > 0) {
      totalInterest += roundHalfUpBps(
        tdsBig,
        BigInt(cfg.interest_and_late_fee.late_deposit_bps_per_month) *
          BigInt(lateDepositMonths)
      );
    }
  }

  return totalInterest;
}

function applySec288bRounding(paise: bigint, cfg: TdsRulesConfig): bigint {
  return cfg.rounding.challan_round_to_rupee ? roundToRupee(paise) : paise;
}

/**
 * Computes structured Monthly Challan 281 workings grouped by paymentCode
 * using exact integer paise (BigInt) and Sec 288B rounding from `src/lib/rules/tds.json`.
 */
export function buildTdsMonthlyChallanWorkings(
  input: BuildTdsMonthlyChallanInput
): TdsMonthlyChallanWorkings {
  const cfg = input.config ?? getTdsRulesConfig();
  const period = input.period.trim();
  const periodLabel = formatPeriodLabel(period);
  const dueDateIso = getPeriodDepositDueDateIso(period, cfg);
  const tanLabel = input.tan?.trim() || 'PENDING_TAN';
  const refIso = toIsoDate(input.referenceDate);

  const periodEntries = input.entries.filter(
    (e) =>
      e.period === period &&
      (e.status === 'to_deduct' ||
        e.status === 'deducted' ||
        e.status === 'deposited')
  );
  const periodDeposits = (input.deposits ?? []).filter((d) => d.period === period);
  const paymentCodes = getOrderedPaymentCodes(periodEntries, periodDeposits, cfg);

  let totalEntries = 0;
  let totalBaseBig = B_0;
  let totalTdsBig = B_0;
  let totalDepositedBig = B_0;
  let totalInterestBig = B_0;
  let totalLateFeeBig = B_0;
  let totalPreRoundBig = B_0;
  let totalRoundedBig = B_0;
  let totalNetPayableBig = B_0;

  const rows: TdsMonthlyChallanRow[] = paymentCodes.map((paymentCode) => {
    const groupEntries = periodEntries.filter((e) => e.paymentCode === paymentCode);
    const groupDeposits = periodDeposits.filter((d) => d.paymentCode === paymentCode);

    let baseBig = B_0;
    let tdsBig = B_0;
    let estimatedUnpaidInterestBig = B_0;

    for (const entry of groupEntries) {
      baseBig += assertIntegerPaise(entry.basePaise, `${paymentCode}.basePaise`);
      tdsBig += assertIntegerPaise(entry.tdsPaise, `${paymentCode}.tdsPaise`);
      estimatedUnpaidInterestBig += computeEntryInterestEstimatePaise(
        entry,
        refIso,
        cfg
      );
    }

    let depositedBig = B_0;
    let depositedInterestBig = B_0;
    let depositedLateFeeBig = B_0;

    for (const dep of groupDeposits) {
      depositedBig += assertIntegerPaise(dep.amountPaise, `${paymentCode}.deposit.amountPaise`);
      depositedInterestBig += assertIntegerPaise(
        dep.interestPaise,
        `${paymentCode}.deposit.interestPaise`
      );
      depositedLateFeeBig += assertIntegerPaise(
        dep.lateFeePaise,
        `${paymentCode}.deposit.lateFeePaise`
      );
    }

    const interestBig =
      depositedBig >= tdsBig
        ? depositedInterestBig
        : depositedInterestBig + estimatedUnpaidInterestBig;
    const lateFeeBig = depositedLateFeeBig;

    const preRoundingTotalBig = tdsBig + interestBig + lateFeeBig;
    const challanRoundedTotalBig = applySec288bRounding(preRoundingTotalBig, cfg);
    const roundingAdjustmentBig = challanRoundedTotalBig - preRoundingTotalBig;

    const balanceTdsBig = tdsBig > depositedBig ? tdsBig - depositedBig : B_0;
    const balanceInterestBig =
      interestBig > depositedInterestBig ? interestBig - depositedInterestBig : B_0;
    const balanceLateFeeBig =
      lateFeeBig > depositedLateFeeBig ? lateFeeBig - depositedLateFeeBig : B_0;
    const netPayableBig = applySec288bRounding(
      balanceTdsBig + balanceInterestBig + balanceLateFeeBig,
      cfg
    );

    totalEntries += groupEntries.length;
    totalBaseBig += baseBig;
    totalTdsBig += tdsBig;
    totalDepositedBig += depositedBig;
    totalInterestBig += interestBig;
    totalLateFeeBig += lateFeeBig;
    totalPreRoundBig += preRoundingTotalBig;
    totalRoundedBig += challanRoundedTotalBig;
    totalNetPayableBig += netPayableBig;

    return {
      paymentCode,
      description:
        PAYMENT_CODE_LABELS[paymentCode] ??
        cfg.natures.find((n) => n.payment_code === paymentCode)?.new_section ??
        `Payment Code ${paymentCode}`,
      entryCount: groupEntries.length,
      basePaise: Number(baseBig),
      tdsPaise: Number(tdsBig),
      depositedTdsPaise: Number(depositedBig),
      interestEstimatePaise: Number(interestBig),
      lateFeeEstimatePaise: Number(lateFeeBig),
      preRoundingTotalPaise: Number(preRoundingTotalBig),
      challanRoundedTotalPaise: Number(challanRoundedTotalBig),
      roundingAdjustmentPaise: Number(roundingAdjustmentBig),
      netPayablePaise: Number(netPayableBig),
    };
  });

  const totals: TdsMonthlyChallanTotals = {
    entryCount: totalEntries,
    basePaise: Number(totalBaseBig),
    tdsPaise: Number(totalTdsBig),
    depositedTdsPaise: Number(totalDepositedBig),
    interestEstimatePaise: Number(totalInterestBig),
    lateFeeEstimatePaise: Number(totalLateFeeBig),
    preRoundingTotalPaise: Number(totalPreRoundBig),
    challanRoundedTotalPaise: Number(totalRoundedBig),
    roundingAdjustmentPaise: Number(totalRoundedBig - totalPreRoundBig),
    netPayablePaise: Number(totalNetPayableBig),
  };

  const lines: string[] = [
    csvRow([TDS_WORKINGS_NOTICE]),
    csvRow(['Client Name', input.clientName, 'TAN', tanLabel]),
    csvRow([
      'Period',
      `${periodLabel} (${period})`,
      'Deposit Due Date',
      dueDateIso,
    ]),
    csvRow(['Rules Version', cfg.version, 'Rounding Rule', cfg.rounding.citation]),
    csvRow(['Estimate Disclaimer', cfg.interest_and_late_fee.estimate_disclaimer]),
    '',
    csvRow([
      'Payment Code',
      'Description',
      'Entries',
      'Base Amount (INR)',
      'TDS Amount (INR)',
      'Deposited TDS (INR)',
      'Interest Estimate (INR)',
      'Late Fee Estimate (INR)',
      'Pre-Rounding Total (INR)',
      'Sec 288B Challan Total (INR)',
      'Sec 288B Rounding Adj (INR)',
      'Net Challan Payable (INR)',
    ]),
    ...rows.map((r) =>
      csvRow([
        r.paymentCode,
        r.description,
        r.entryCount,
        formatPaiseDecimal(r.basePaise, `${r.paymentCode}.basePaise`),
        formatPaiseDecimal(r.tdsPaise, `${r.paymentCode}.tdsPaise`),
        formatPaiseDecimal(r.depositedTdsPaise, `${r.paymentCode}.depositedTdsPaise`),
        formatPaiseDecimal(r.interestEstimatePaise, `${r.paymentCode}.interestEstimatePaise`),
        formatPaiseDecimal(r.lateFeeEstimatePaise, `${r.paymentCode}.lateFeeEstimatePaise`),
        formatPaiseDecimal(r.preRoundingTotalPaise, `${r.paymentCode}.preRoundingTotalPaise`),
        formatPaiseDecimal(
          r.challanRoundedTotalPaise,
          `${r.paymentCode}.challanRoundedTotalPaise`
        ),
        formatPaiseDecimal(
          r.roundingAdjustmentPaise,
          `${r.paymentCode}.roundingAdjustmentPaise`
        ),
        formatPaiseDecimal(r.netPayablePaise, `${r.paymentCode}.netPayablePaise`),
      ])
    ),
    csvRow([
      'TOTAL',
      'All Payment Codes',
      totals.entryCount,
      formatPaiseDecimal(totals.basePaise, 'totals.basePaise'),
      formatPaiseDecimal(totals.tdsPaise, 'totals.tdsPaise'),
      formatPaiseDecimal(totals.depositedTdsPaise, 'totals.depositedTdsPaise'),
      formatPaiseDecimal(totals.interestEstimatePaise, 'totals.interestEstimatePaise'),
      formatPaiseDecimal(totals.lateFeeEstimatePaise, 'totals.lateFeeEstimatePaise'),
      formatPaiseDecimal(totals.preRoundingTotalPaise, 'totals.preRoundingTotalPaise'),
      formatPaiseDecimal(
        totals.challanRoundedTotalPaise,
        'totals.challanRoundedTotalPaise'
      ),
      formatPaiseDecimal(totals.roundingAdjustmentPaise, 'totals.roundingAdjustmentPaise'),
      formatPaiseDecimal(totals.netPayablePaise, 'totals.netPayablePaise'),
    ]),
    '',
    csvRow([TDS_STATUTORY_FOOTER]),
  ];

  return {
    notice: TDS_WORKINGS_NOTICE,
    clientName: input.clientName,
    tan: tanLabel,
    period,
    periodLabel,
    dueDateIso,
    disclaimer: cfg.interest_and_late_fee.estimate_disclaimer,
    rows,
    totals,
    csv: lines.join('\r\n'),
  };
}

/**
 * Builds Monthly Challan 281 workings CSV grouped by paymentCode (`94C`, `94J`, `94I`, `94H`, `94A`).
 */
export function buildTdsMonthlyChallanCsv(input: BuildTdsMonthlyChallanInput): string {
  return buildTdsMonthlyChallanWorkings(input).csv;
}

/**
 * Builds printable light-theme HTML Monthly Challan 281 workings sheet
 * clearly labelled "Pre-Filing Workings Only — Deposit & File Manually".
 */
export function buildTdsMonthlyChallanHtml(input: BuildTdsMonthlyChallanInput): string {
  const cfg = input.config ?? getTdsRulesConfig();
  const workings = buildTdsMonthlyChallanWorkings(input);
  const periodDeposits = (input.deposits ?? []).filter(
    (d) => d.period === workings.period
  );

  const depositsHtml =
    periodDeposits.length === 0
      ? '<p class="muted-note">No Challan 281 deposits recorded for this period yet.</p>'
      : `<table>
          <thead>
            <tr>
              <th>Payment Code</th>
              <th>BSR Code</th>
              <th>Challan Ref / CIN</th>
              <th>Deposited On</th>
              <th class="num">TDS Deposited</th>
              <th class="num">Interest Paid</th>
              <th class="num">Late Fee Paid</th>
            </tr>
          </thead>
          <tbody>
            ${periodDeposits
              .map(
                (d) => `<tr>
                  <td><strong>${escapeHtml(d.paymentCode)}</strong></td>
                  <td><code>${escapeHtml(d.bsrCode || '—')}</code></td>
                  <td><code>${escapeHtml(d.challanRef)}</code></td>
                  <td>${escapeHtml(d.depositedOn)}</td>
                  <td class="num">${escapeHtml(formatPaiseInr(d.amountPaise))}</td>
                  <td class="num">${escapeHtml(formatPaiseInr(d.interestPaise))}</td>
                  <td class="num">${escapeHtml(formatPaiseInr(d.lateFeePaise))}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
  <title>${escapeHtml(TDS_WORKINGS_NOTICE)} — ${escapeHtml(workings.clientName)} (${escapeHtml(workings.periodLabel)})</title>
  <style>
    :root {
      color-scheme: light;
      --bg: rgb(255, 255, 255);
      --surface: rgb(248, 250, 252);
      --ink: rgb(15, 23, 42);
      --muted: rgb(71, 85, 105);
      --border: rgb(203, 213, 225);
      --accent: rgb(29, 78, 216);
      --accent-soft: rgb(239, 246, 255);
      --warn-bg: rgb(254, 243, 199);
      --warn-ink: rgb(146, 64, 14);
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 13px;
      line-height: 1.5;
      color: var(--ink);
      background-color: var(--bg);
      padding: 24px;
      max-width: 1120px;
      margin: 0 auto;
    }
    .notice-banner {
      background-color: var(--warn-bg);
      color: var(--warn-ink);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 12px 16px;
      font-weight: 700;
      text-align: center;
      margin-bottom: 18px;
      font-size: 14px;
    }
    .header-card {
      background-color: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 16px;
      margin-bottom: 20px;
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
    }
    .header-card h1 { font-size: 18px; margin-bottom: 4px; }
    .meta { color: var(--muted); font-size: 12px; }
    section { margin-bottom: 22px; break-inside: avoid; }
    h2 {
      font-size: 14px;
      font-weight: 700;
      padding-bottom: 6px;
      border-bottom: 2px solid var(--border);
      margin-bottom: 10px;
    }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid var(--border); padding: 7px 9px; text-align: left; vertical-align: top; }
    th { background-color: var(--surface); font-weight: 600; }
    td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    tr.highlight-row td { background-color: var(--accent-soft); font-weight: 700; }
    .muted-note { color: var(--muted); font-size: 12px; padding: 8px 0; }
    .disclaimer {
      margin-top: 8px;
      padding: 8px 12px;
      background-color: var(--surface);
      border-left: 3px solid var(--accent);
      font-size: 12px;
      color: var(--muted);
    }
    footer {
      margin-top: 28px;
      padding-top: 12px;
      border-top: 1px solid var(--border);
      display: flex;
      justify-content: space-between;
      font-size: 11px;
      color: var(--muted);
    }
    @media print {
      body { padding: 0; }
    }
  </style>
</head>
<body>
  <div class="notice-banner">${escapeHtml(TDS_WORKINGS_NOTICE)}</div>

  <div class="header-card">
    <div>
      <h1>Income-tax TDS Monthly Challan 281 Workings (Section 393)</h1>
      <div class="meta">Client: <strong>${escapeHtml(workings.clientName)}</strong> | TAN: <code>${escapeHtml(workings.tan)}</code></div>
    </div>
    <div style="text-align: right;">
      <div><strong>Period:</strong> ${escapeHtml(workings.periodLabel)} (<code>${escapeHtml(workings.period)}</code>)</div>
      <div class="meta">Statutory Deposit Due: <strong>${escapeHtml(workings.dueDateIso)}</strong> | Rules: ${escapeHtml(cfg.version)}</div>
    </div>
  </div>

  <section>
    <h2>Challan 281 Summary by Payment Code (Sec 288B Rounded)</h2>
    <table>
      <thead>
        <tr>
          <th>Code</th>
          <th>Section / Nature</th>
          <th class="num">Entries</th>
          <th class="num">Base Amount</th>
          <th class="num">TDS Amount</th>
          <th class="num">Deposited</th>
          <th class="num">Interest Est.</th>
          <th class="num">Late Fee Est.</th>
          <th class="num">Pre-Rounding</th>
          <th class="num">Sec 288B Challan</th>
          <th class="num">Net Payable</th>
        </tr>
      </thead>
      <tbody>
        ${workings.rows
          .map(
            (r) => `<tr>
              <td><strong>${escapeHtml(r.paymentCode)}</strong></td>
              <td>${escapeHtml(r.description)}</td>
              <td class="num">${r.entryCount}</td>
              <td class="num">${escapeHtml(formatPaiseInr(r.basePaise))}</td>
              <td class="num">${escapeHtml(formatPaiseInr(r.tdsPaise))}</td>
              <td class="num">${escapeHtml(formatPaiseInr(r.depositedTdsPaise))}</td>
              <td class="num">${escapeHtml(formatPaiseInr(r.interestEstimatePaise))}</td>
              <td class="num">${escapeHtml(formatPaiseInr(r.lateFeeEstimatePaise))}</td>
              <td class="num">${escapeHtml(formatPaiseInr(r.preRoundingTotalPaise))}</td>
              <td class="num"><strong>${escapeHtml(formatPaiseInr(r.challanRoundedTotalPaise))}</strong></td>
              <td class="num"><strong>${escapeHtml(formatPaiseInr(r.netPayablePaise))}</strong></td>
            </tr>`
          )
          .join('')}
        <tr class="highlight-row">
          <td colspan="2">TOTAL CHALLAN 281 WORKINGS</td>
          <td class="num">${workings.totals.entryCount}</td>
          <td class="num">${escapeHtml(formatPaiseInr(workings.totals.basePaise))}</td>
          <td class="num">${escapeHtml(formatPaiseInr(workings.totals.tdsPaise))}</td>
          <td class="num">${escapeHtml(formatPaiseInr(workings.totals.depositedTdsPaise))}</td>
          <td class="num">${escapeHtml(formatPaiseInr(workings.totals.interestEstimatePaise))}</td>
          <td class="num">${escapeHtml(formatPaiseInr(workings.totals.lateFeeEstimatePaise))}</td>
          <td class="num">${escapeHtml(formatPaiseInr(workings.totals.preRoundingTotalPaise))}</td>
          <td class="num">${escapeHtml(formatPaiseInr(workings.totals.challanRoundedTotalPaise))}</td>
          <td class="num">${escapeHtml(formatPaiseInr(workings.totals.netPayablePaise))}</td>
        </tr>
      </tbody>
    </table>
    <div class="disclaimer">${escapeHtml(workings.disclaimer)} ${escapeHtml(cfg.rounding.note)}</div>
  </section>

  <section>
    <h2>Recorded Challan 281 Deposits</h2>
    ${depositsHtml}
  </section>

  <footer>
    <span>${escapeHtml(TDS_STATUTORY_FOOTER)}</span>
    <span>${escapeHtml(TDS_WORKINGS_NOTICE)}</span>
  </footer>
</body>
</html>`;
}

/**
 * Builds Quarterly TDS statement data pack CSV (one row per deductee entry).
 * Produces CSV workings only (never NSDL .fvu / .txt filing files).
 */
export function buildTdsQuarterlyDataPackCsv(
  input: BuildTdsQuarterlyDataPackInput
): string {
  const cfg = input.config ?? getTdsRulesConfig();
  const tanLabel = input.tan?.trim() || 'PENDING_TAN';
  const quarterPeriods = getQuarterPeriodSet(input.fy, input.quarter, cfg);
  const statementDueDate = getQuarterDueDateIso(input.fy, input.quarter, cfg);

  const quarterEntries = input.entries.filter(
    (e) => e.fy === input.fy && quarterPeriods.has(e.period)
  );

  let totalBaseBig = B_0;
  let totalTdsBig = B_0;

  const entryRows = quarterEntries.map((entry, idx) => {
    const rule = findTdsNatureRule(entry.natureCode, cfg);
    const sectionLabel = rule?.new_section ?? entry.natureCode;
    const baseBig = assertIntegerPaise(entry.basePaise, `entry[${idx}].basePaise`);
    const tdsBig = assertIntegerPaise(entry.tdsPaise, `entry[${idx}].tdsPaise`);
    totalBaseBig += baseBig;
    totalTdsBig += tdsBig;

    return csvRow([
      idx + 1,
      entry.vendorName ?? entry.vendorId ?? 'Unknown Vendor',
      entry.vendorPan ?? 'PAN_MISSING',
      entry.vendorPanStatus ?? (entry.vendorPan ? 'valid' : 'missing'),
      entry.paymentCode,
      sectionLabel,
      entry.natureCode,
      entry.creditDate,
      entry.deductDate,
      formatPaiseDecimal(baseBig, `entry[${idx}].basePaise`),
      formatBpsPercent(entry.rateBps),
      formatPaiseDecimal(tdsBig, `entry[${idx}].tdsPaise`),
      entry.dueDate,
      entry.status,
      entry.blockerCodes.join('; '),
    ]);
  });

  const lines: string[] = [
    csvRow([TDS_WORKINGS_NOTICE, cfg.forms.quarterly_statement]),
    csvRow(['Client Name', input.clientName, 'TAN', tanLabel]),
    csvRow([
      'Financial Year',
      input.fy,
      'Quarter',
      QUARTER_LABELS[input.quarter],
      'Statement Due Date',
      statementDueDate,
    ]),
    csvRow(['Rules Version', cfg.version, 'Form Reference', cfg.forms.quarterly_statement]),
    '',
    csvRow([
      'Sr No',
      'Vendor Name',
      'PAN',
      'PAN Status',
      'Payment Code',
      'Section',
      'Nature Code',
      'Credit Date',
      'Deduct Date',
      'Base Amount (INR)',
      'Rate (%)',
      'TDS Deducted (INR)',
      'Due Date',
      'Status',
      'Blockers',
    ]),
    ...entryRows,
    csvRow([
      'TOTAL',
      `${quarterEntries.length} entries`,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      formatPaiseDecimal(totalBaseBig, 'totals.basePaise'),
      '',
      formatPaiseDecimal(totalTdsBig, 'totals.tdsPaise'),
      '',
      '',
      '',
    ]),
    '',
    csvRow([TDS_STATUTORY_FOOTER]),
  ];

  return lines.join('\r\n');
}

/**
 * Builds Form 131 (ITA 2025 TDS Certificate) data pack with structured header,
 * entry/challan rows, and CWE-1236 safe CSV export.
 */
export function buildForm131CertificateDataSheet(
  input: BuildForm131DataSheetInput
): Form131CertificateDataSheet {
  const cfg = input.config ?? getTdsRulesConfig();
  const tanLabel = input.tan?.trim() || 'PENDING_TAN';
  const quarterPeriods = getQuarterPeriodSet(input.fy, input.quarter, cfg);

  const matchingEntries = input.entries.filter((e) => {
    if (e.fy !== input.fy || !quarterPeriods.has(e.period)) return false;
    if (input.vendor.id && e.vendorId) {
      return e.vendorId === input.vendor.id;
    }
    if (e.vendorPan && input.vendor.pan) {
      return e.vendorPan === input.vendor.pan;
    }
    if (e.vendorName) {
      return e.vendorName.trim().toLowerCase() === input.vendor.name.trim().toLowerCase();
    }
    return false;
  });

  const deposits = input.deposits ?? [];
  let totalBaseBig = B_0;
  let totalTdsDeductedBig = B_0;
  let totalTdsDepositedBig = B_0;

  const rows: Array<Record<string, string | number>> = matchingEntries.map(
    (entry, idx) => {
      const rule = findTdsNatureRule(entry.natureCode, cfg);
      const section = rule?.new_section ?? entry.natureCode;
      const baseBig = assertIntegerPaise(entry.basePaise, `form131[${idx}].basePaise`);
      const tdsBig = assertIntegerPaise(entry.tdsPaise, `form131[${idx}].tdsPaise`);
      totalBaseBig += baseBig;
      totalTdsDeductedBig += tdsBig;

      const matchingDeposit = deposits.find(
        (d) =>
          d.fy === entry.fy &&
          d.period === entry.period &&
          d.paymentCode === entry.paymentCode
      );
      if (entry.status === 'deposited') {
        totalTdsDepositedBig += tdsBig;
      }

      return {
        srNo: idx + 1,
        period: entry.period,
        paymentCode: entry.paymentCode,
        section,
        creditDate: entry.creditDate,
        deductDate: entry.deductDate,
        basePaise: Number(baseBig),
        baseInr: formatPaiseDecimal(baseBig, `form131[${idx}].basePaise`),
        rateBps: entry.rateBps,
        ratePercent: formatBpsPercent(entry.rateBps),
        tdsPaise: Number(tdsBig),
        tdsInr: formatPaiseDecimal(tdsBig, `form131[${idx}].tdsPaise`),
        status: entry.status,
        bsrCode: matchingDeposit?.bsrCode ?? '',
        challanRef: matchingDeposit?.challanRef ?? '',
        depositedOn: matchingDeposit?.depositedOn ?? '',
      };
    }
  );

  const header: Record<string, string> = {
    formName: cfg.forms.tds_certificate,
    notice: TDS_WORKINGS_NOTICE,
    citation: cfg.forms.citation,
    deductorName: input.clientName,
    deductorTan: tanLabel,
    deducteeName: input.vendor.name,
    deducteePan: input.vendor.pan ?? 'PAN_NOT_AVAILABLE',
    deducteePanStatus:
      input.vendor.panStatus ?? (input.vendor.pan ? 'valid' : 'missing'),
    fy: input.fy,
    quarter: input.quarter,
    quarterLabel: QUARTER_LABELS[input.quarter],
    entryCount: String(rows.length),
    totalBaseInr: formatPaiseDecimal(totalBaseBig, 'form131.totalBasePaise'),
    totalTdsDeductedInr: formatPaiseDecimal(
      totalTdsDeductedBig,
      'form131.totalTdsDeductedPaise'
    ),
    totalTdsDepositedInr: formatPaiseDecimal(
      totalTdsDepositedBig,
      'form131.totalTdsDepositedPaise'
    ),
  };

  const csvLines: string[] = [
    csvRow([TDS_WORKINGS_NOTICE, header.formName]),
    csvRow(['Form', header.formName, 'Citation', header.citation]),
    csvRow(['Deductor Name', header.deductorName, 'Deductor TAN', header.deductorTan]),
    csvRow([
      'Deductee Name',
      header.deducteeName,
      'Deductee PAN',
      header.deducteePan,
      'PAN Status',
      header.deducteePanStatus,
    ]),
    csvRow(['Financial Year', header.fy, 'Quarter', header.quarterLabel]),
    '',
    csvRow([
      'Sr No',
      'Period',
      'Payment Code',
      'Section',
      'Credit Date',
      'Deduct Date',
      'Base Amount (INR)',
      'Rate (%)',
      'TDS Deducted (INR)',
      'Status',
      'BSR Code',
      'Challan Ref',
      'Deposited On',
    ]),
    ...rows.map((r) =>
      csvRow([
        r.srNo,
        r.period,
        r.paymentCode,
        r.section,
        r.creditDate,
        r.deductDate,
        r.baseInr,
        r.ratePercent,
        r.tdsInr,
        r.status,
        r.bsrCode,
        r.challanRef,
        r.depositedOn,
      ])
    ),
    csvRow([
      'TOTAL',
      '',
      '',
      '',
      '',
      '',
      header.totalBaseInr,
      '',
      header.totalTdsDeductedInr,
      `Deposited: ${header.totalTdsDepositedInr}`,
      '',
      '',
      '',
    ]),
    '',
    csvRow([TDS_STATUTORY_FOOTER]),
  ];

  return {
    header,
    rows,
    csv: csvLines.join('\r\n'),
  };
}
