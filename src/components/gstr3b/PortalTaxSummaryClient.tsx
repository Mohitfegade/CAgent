'use client';

import React, { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { formatINR } from '@/lib/money';
import { formatFp, getGstr3bDueDate, parseFp } from '@/lib/period';
import { getGstr3bRulesConfig, sumTaxHeadsPaise } from '@/lib/gstr3b/rules';
import type { Gstr3bRunRecord } from '@/lib/gstr3b/types';
import type { Scheme } from '@/lib/domain/tenancy';
import { useTranslation } from '@/lib/i18n';
import type { SupportedLanguage } from '@/lib/i18n/types';
import { formatGstr3bMessage, getGstr3bDictionary } from '@/lib/i18n/gstr3b';

export interface PortalTaxSummaryClientProps {
  clientId: string;
  clientName: string;
  clientScheme: Scheme;
  clientStateCode: string;
  period: string;
  run: Gstr3bRunRecord | null;
}

function formatPaise(paise: number | bigint): string {
  const big = typeof paise === 'bigint' ? paise : BigInt(Math.trunc(paise));
  return formatINR(big);
}

function buildRecentPeriods(anchorPeriod: string, count = 6): string[] {
  const { month, year } = parseFp(anchorPeriod);
  const periods: string[] = [];
  let m = month;
  let y = year;
  for (let i = 0; i < count; i++) {
    periods.push(formatFp(m, y));
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return periods;
}

function formatPeriodDisplay(fp: string): string {
  try {
    const { monthName, year } = parseFp(fp);
    return `${monthName} ${year}`;
  } catch {
    return fp;
  }
}

function getDaysRemainingFromToday(dueDate: Date): number {
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const dueUtc = Date.UTC(
    dueDate.getFullYear(),
    dueDate.getMonth(),
    dueDate.getDate()
  );
  return Math.trunc((dueUtc - todayUtc) / 86_400_000);
}

export function PortalTaxSummaryClient({
  clientId,
  clientName,
  clientScheme,
  clientStateCode,
  period,
  run,
}: PortalTaxSummaryClientProps) {
  const router = useRouter();
  const { language, setLanguage } = useTranslation();
  const dict = useMemo(() => getGstr3bDictionary(language), [language]);
  const t = dict.portal;
  const rulesConfig = useMemo(() => getGstr3bRulesConfig(), []);

  const effectiveScheme: 'regular' | 'qrmp' =
    clientScheme === 'qrmp' ? 'qrmp' : 'regular';

  const dueDate = useMemo(
    () => getGstr3bDueDate(period, effectiveScheme, clientStateCode),
    [period, effectiveScheme, clientStateCode]
  );

  const dueDateFormatted = useMemo(
    () =>
      dueDate.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }),
    [dueDate]
  );

  const daysRemaining = useMemo(
    () => getDaysRemainingFromToday(dueDate),
    [dueDate]
  );

  const periodOptions = useMemo(() => buildRecentPeriods(period, 6), [period]);

  function handlePeriodChange(nextPeriod: string) {
    const params = new URLSearchParams();
    if (clientId) params.set('client', clientId);
    params.set('period', nextPeriod);
    router.push(`/portal/tax-summary?${params.toString()}`);
  }

  // Integer paise computations using BigInt ONLY (zero floats)
  const totals = useMemo(() => {
    if (!run) {
      return null;
    }
    const allocations = run.computed.setoffPlan.allocations;
    let grossLiabilityPaise = BigInt(0);
    let rcmCashTotalPaise = BigInt(0);
    for (const row of allocations) {
      grossLiabilityPaise += BigInt(row.grossLiabilityPaise);
      rcmCashTotalPaise += BigInt(row.rcmCashLiabilityPaise);
    }
    const paidViaCreditsPaise = BigInt(
      sumTaxHeadsPaise(run.computed.setoffPlan.utilizedCreditPaise)
    );
    const totalCashToPayPaise = BigInt(
      run.computed.setoffPlan.totalPmt06CashPaise
    );
    const pendingItcPaise = BigInt(
      sumTaxHeadsPaise(run.computed.itcAtRisk.pendingItcPaise)
    );
    return {
      grossLiabilityPaise,
      paidViaCreditsPaise,
      totalCashToPayPaise,
      rcmCashTotalPaise,
      pendingItcPaise,
    };
  }, [run]);

  const countdownBadge = useMemo(() => {
    if (daysRemaining > 0) {
      return {
        text: formatGstr3bMessage(t.daysLeftText, { days: daysRemaining }),
        classes:
          daysRemaining <= 5
            ? 'border-amber-200 bg-amber-50 text-amber-900'
            : 'border-emerald-200 bg-emerald-50 text-emerald-900',
      };
    }
    if (daysRemaining === 0) {
      return {
        text: t.dueTodayText,
        classes: 'border-amber-300 bg-amber-100 text-amber-950',
      };
    }
    return {
      text: formatGstr3bMessage(t.overdueDaysText, {
        days: Math.abs(daysRemaining),
      }),
      classes: 'border-red-200 bg-red-50 text-red-900',
    };
  }, [daysRemaining, t]);

  const dueDayNumber =
    effectiveScheme === 'qrmp'
      ? rulesConfig.rules.due_dates.qrmp_group_x_due_day
      : rulesConfig.rules.due_dates.monthly_due_day;

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      {/* Top Bar: Title + en/hi/mr Language Switcher */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            {clientName}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink">
            {t.pageTitle}
          </h1>
          <p className="text-sm text-muted">{t.pageSubtitle}</p>
        </div>

        <div
          className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface p-1 self-start"
          role="group"
          aria-label={t.languageLabel}
        >
          {(['en', 'hi', 'mr'] as SupportedLanguage[]).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setLanguage(code)}
              aria-pressed={language === code}
              className={`min-h-12 px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
                language === code
                  ? 'bg-ink text-surface'
                  : 'text-muted hover:text-ink'
              }`}
            >
              {dict.languageName[code]}
            </button>
          ))}
        </div>
      </header>

      {/* Period Selector */}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface p-3 sm:p-4">
        <label
          htmlFor="portal-tax-period"
          className="text-sm font-semibold text-ink"
        >
          {t.periodLabel}
        </label>
        <select
          id="portal-tax-period"
          value={period}
          onChange={(e) => handlePeriodChange(e.target.value)}
          className="min-h-12 rounded-lg border border-line bg-background px-3.5 py-2 text-sm font-semibold text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {periodOptions.map((fp) => (
            <option key={fp} value={fp}>
              {formatPeriodDisplay(fp)}
            </option>
          ))}
        </select>
      </div>

      {/* Empty State when Accountant has not computed yet */}
      {!run || !totals ? (
        <section className="rounded-2xl border border-line bg-background p-6 sm:p-8 text-center space-y-2">
          <h2 className="text-lg font-bold text-ink">{t.emptyTitle}</h2>
          <p className="text-sm text-muted max-w-md mx-auto">{t.emptyBody}</p>
        </section>
      ) : (
        /* Single Primary Zero-Jargon Card */
        <section
          aria-label={t.primaryCardTitle}
          className="rounded-2xl border border-line bg-background shadow-sm overflow-hidden"
        >
          {/* Hero Amount & Due Date Countdown */}
          <div className="bg-surface border-b border-line p-5 sm:p-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center rounded-full border border-line bg-background px-3 py-1 text-xs font-semibold text-ink">
                {t.statusLabel}: {t.statusPlain[run.status]}
              </span>
              <span
                className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold ${countdownBadge.classes}`}
              >
                {countdownBadge.text}
              </span>
            </div>

            <div className="space-y-1">
              <h2 className="text-lg sm:text-xl font-bold text-ink">
                {t.primaryCardTitle}
              </h2>
              <p className="text-xs sm:text-sm text-muted">
                {t.primaryCardSubtitle}
              </p>
            </div>

            <div className="pt-1">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted">
                {t.totalCashToDepositLabel}
              </div>
              <div className="text-4xl sm:text-5xl font-extrabold tracking-tight text-ink font-mono mt-1">
                {formatPaise(totals.totalCashToPayPaise)}
              </div>
              <p className="mt-2 text-sm font-medium text-muted">
                {formatGstr3bMessage(t.dueDateLabel, {
                  date: dueDateFormatted,
                })}{' '}
                <span className="text-xs">({dueDayNumber}th)</span>
              </p>
            </div>
          </div>

          {/* Plain-Language Split: Sales Tax vs Bill Credits vs Cash to Deposit */}
          <div className="p-5 sm:p-7 space-y-5">
            <h3 className="text-sm font-bold uppercase tracking-wide text-muted">
              {t.splitHeading}
            </h3>

            <div className="space-y-3">
              <div className="flex items-start justify-between gap-4 rounded-xl border border-line bg-surface/50 p-4">
                <div className="space-y-0.5">
                  <div className="text-sm sm:text-base font-semibold text-ink">
                    {t.grossTaxLabel}
                  </div>
                  <p className="text-xs text-muted">{t.grossTaxHelp}</p>
                </div>
                <div className="text-base sm:text-lg font-bold font-mono text-ink shrink-0">
                  {formatPaise(totals.grossLiabilityPaise)}
                </div>
              </div>

              <div className="flex items-start justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                <div className="space-y-0.5">
                  <div className="text-sm sm:text-base font-semibold text-emerald-950">
                    {t.paidViaCreditsLabel}
                  </div>
                  <p className="text-xs text-emerald-900">
                    {t.paidViaCreditsHelp}
                  </p>
                </div>
                <div className="text-base sm:text-lg font-bold font-mono text-emerald-900 shrink-0">
                  - {formatPaise(totals.paidViaCreditsPaise)}
                </div>
              </div>

              <div className="flex items-start justify-between gap-4 rounded-xl border-2 border-accent/30 bg-blue-50/50 p-4">
                <div className="space-y-0.5">
                  <div className="text-sm sm:text-base font-bold text-ink">
                    {t.cashToPayLabel}
                  </div>
                  <p className="text-xs text-muted">{t.cashToPayHelp}</p>
                  {totals.rcmCashTotalPaise > BigInt(0) && (
                    <p className="text-xs font-medium text-amber-900 pt-1">
                      {formatGstr3bMessage(t.rcmNote, {
                        amount: formatPaise(totals.rcmCashTotalPaise),
                      })}
                    </p>
                  )}
                </div>
                <div className="text-lg sm:text-xl font-extrabold font-mono text-accent shrink-0">
                  {formatPaise(totals.totalCashToPayPaise)}
                </div>
              </div>
            </div>

            {/* Pending supplier bills plain-language warning */}
            {run.computed.itcAtRisk.pendingCount > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-1">
                <div className="text-sm font-bold text-amber-950">
                  {formatGstr3bMessage(t.pendingBillsWarningTitle, {
                    count: run.computed.itcAtRisk.pendingCount,
                  })}
                </div>
                <p className="text-xs sm:text-sm text-amber-900">
                  {formatGstr3bMessage(t.pendingBillsWarningBody, {
                    amount: formatPaise(totals.pendingItcPaise),
                  })}
                </p>
              </div>
            )}

            {/* Estimate & No Auto-Filing Disclaimer */}
            <div className="rounded-xl border border-line bg-surface p-4 space-y-1">
              <div className="text-xs font-bold uppercase tracking-wide text-ink">
                {t.estimateDisclaimerTitle}
              </div>
              <p className="text-xs text-muted leading-relaxed">
                {t.estimateDisclaimerBody}
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
