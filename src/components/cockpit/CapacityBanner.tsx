import React from 'react';
import Link from 'next/link';

export interface TimeTrialItem {
  id?: string;
  billCount?: number;
  bill_count?: number;
  billsCount?: number;
  bills_count?: number;
  bills?: number;
  totalBills?: number;
  total_bills?: number;

  manualMinutes?: number;
  manual_minutes?: number;
  manualTimeMinutes?: number;
  manual_time_minutes?: number;
  manualDurationMinutes?: number;
  manual_duration_minutes?: number;
  manualSeconds?: number;
  manual_seconds?: number;

  platformMinutes?: number;
  platform_minutes?: number;
  platformTimeMinutes?: number;
  platform_time_minutes?: number;
  platformDurationMinutes?: number;
  platform_duration_minutes?: number;
  platformSeconds?: number;
  platform_seconds?: number;

  createdAt?: string;
  created_at?: string;
  notes?: string;
}

export interface CapacityMetrics {
  totalTrials: number;
  totalBills: number;
  totalManualMinutes: number;
  totalPlatformMinutes: number;
  totalSavedMinutes?: number;
  avgManualMinutes?: number;
  avgPlatformMinutes?: number;
  reductionPercent?: number;
  capacityMultiplier?: number;
}

export interface CapacityBannerProps {
  trials?: TimeTrialItem[] | null;
  capacity?: CapacityMetrics | null;
  className?: string;
}

export function formatCapacityNumber(val: number): string {
  if (Number.isInteger(val)) {
    return val.toString();
  }
  return Number(val.toFixed(1)).toString();
}

export function formatCapacityDuration(minutes: number): string {
  if (minutes < 60) {
    const formatted = formatCapacityNumber(minutes);
    return `${formatted} ${minutes === 1 ? 'minute' : 'minutes'}`;
  }
  const hours = Math.floor(minutes / 60);
  const remainingMins = Math.round(minutes % 60);
  const totalMinsStr = formatCapacityNumber(minutes);
  const hoursLabel = hours === 1 ? 'hour' : 'hours';

  if (remainingMins === 0) {
    return `${hours} ${hoursLabel} (${totalMinsStr} minutes)`;
  }
  const minsLabel = remainingMins === 1 ? 'minute' : 'minutes';
  return `${hours} ${hoursLabel} ${remainingMins} ${minsLabel} (${totalMinsStr} minutes)`;
}

export function computeCapacityMetrics(trials: TimeTrialItem[]): CapacityMetrics {
  const totalTrials = trials.length;
  let totalBills = 0;
  let totalManualMinutes = 0;
  let totalPlatformMinutes = 0;

  for (const trial of trials) {
    const bills =
      trial.billCount ??
      trial.bill_count ??
      trial.billsCount ??
      trial.bills_count ??
      trial.bills ??
      trial.totalBills ??
      trial.total_bills ??
      0;
    totalBills += bills;

    const manual =
      trial.manualMinutes ??
      trial.manual_minutes ??
      trial.manualTimeMinutes ??
      trial.manual_time_minutes ??
      trial.manualDurationMinutes ??
      trial.manual_duration_minutes ??
      (trial.manualSeconds !== undefined ? trial.manualSeconds / 60 : undefined) ??
      (trial.manual_seconds !== undefined ? trial.manual_seconds / 60 : undefined) ??
      0;
    totalManualMinutes += manual;

    const platform =
      trial.platformMinutes ??
      trial.platform_minutes ??
      trial.platformTimeMinutes ??
      trial.platform_time_minutes ??
      trial.platformDurationMinutes ??
      trial.platform_duration_minutes ??
      (trial.platformSeconds !== undefined ? trial.platformSeconds / 60 : undefined) ??
      (trial.platform_seconds !== undefined ? trial.platform_seconds / 60 : undefined) ??
      0;
    totalPlatformMinutes += platform;
  }

  const avgManualMinutes = totalTrials > 0 ? totalManualMinutes / totalTrials : 0;
  const avgPlatformMinutes = totalTrials > 0 ? totalPlatformMinutes / totalTrials : 0;
  const totalSavedMinutes = Math.max(0, totalManualMinutes - totalPlatformMinutes);

  const reductionPercent =
    totalManualMinutes > 0
      ? Math.max(0, Math.min(100, ((totalManualMinutes - totalPlatformMinutes) / totalManualMinutes) * 100))
      : 0;

  const capacityMultiplier =
    totalPlatformMinutes > 0
      ? totalManualMinutes / totalPlatformMinutes
      : totalManualMinutes > 0
        ? 1
        : 1;

  return {
    totalTrials,
    totalBills,
    totalManualMinutes,
    totalPlatformMinutes,
    totalSavedMinutes,
    avgManualMinutes,
    avgPlatformMinutes,
    reductionPercent,
    capacityMultiplier,
  };
}

export function buildCapacityExplanation(metrics: CapacityMetrics): string {
  const N = metrics.totalTrials;
  const trialWord = N === 1 ? 'trial' : 'trials';
  const totalBills = formatCapacityNumber(metrics.totalBills);
  const avgManual = formatCapacityNumber(metrics.avgManualMinutes ?? 0);
  const avgPlatform = formatCapacityNumber(metrics.avgPlatformMinutes ?? 0);
  const reductionPercent = formatCapacityNumber(metrics.reductionPercent ?? 0);
  const capacityMultiplier = formatCapacityNumber(metrics.capacityMultiplier ?? 1);

  return `Empirical Capacity Benchmark: Based on ${N} recorded batch ${trialWord} (${totalBills} bills), review and reconciliation time dropped from an average of ${avgManual} minutes to ${avgPlatform} minutes per batch — a measured time reduction of ${reductionPercent}%. This expands your practice's capacity to manage approximately ${capacityMultiplier}x more client inward volume without additional headcount.`;
}

export function CapacityBanner({ trials, capacity, className = '' }: CapacityBannerProps) {
  // STRICT PRODUCT RULE:
  // "Capacity claims come ONLY from time_trials rows the user enters. No rows means show nothing about capacity."
  // If trials is empty (trials.length === 0), undefined, or null, return null immediately.
  // Absolutely ZERO text, zero banner, zero DOM nodes when 0 trials.
  if (trials !== undefined) {
    if (!trials || trials.length === 0) {
      return null;
    }
  } else if (!capacity || capacity.totalTrials <= 0) {
    return null;
  }

  const metrics: CapacityMetrics = trials
    ? computeCapacityMetrics(trials)
    : capacity
      ? {
          totalTrials: capacity.totalTrials,
          totalBills: capacity.totalBills,
          totalManualMinutes: capacity.totalManualMinutes,
          totalPlatformMinutes: capacity.totalPlatformMinutes,
          totalSavedMinutes:
            capacity.totalSavedMinutes ??
            Math.max(0, capacity.totalManualMinutes - capacity.totalPlatformMinutes),
          avgManualMinutes:
            capacity.avgManualMinutes ??
            (capacity.totalTrials > 0 ? capacity.totalManualMinutes / capacity.totalTrials : 0),
          avgPlatformMinutes:
            capacity.avgPlatformMinutes ??
            (capacity.totalTrials > 0 ? capacity.totalPlatformMinutes / capacity.totalTrials : 0),
          reductionPercent:
            capacity.reductionPercent ??
            (capacity.totalManualMinutes > 0
              ? Math.max(
                  0,
                  Math.min(
                    100,
                    ((capacity.totalManualMinutes - capacity.totalPlatformMinutes) /
                      capacity.totalManualMinutes) *
                      100
                  )
                )
              : 0),
          capacityMultiplier:
            capacity.capacityMultiplier ??
            (capacity.totalPlatformMinutes > 0
              ? capacity.totalManualMinutes / capacity.totalPlatformMinutes
              : 1),
        }
      : null!;

  if (!metrics || metrics.totalTrials <= 0) {
    return null;
  }

  const explanation = buildCapacityExplanation(metrics);
  const badgeLabel = `Based on ${metrics.totalTrials} ${metrics.totalTrials === 1 ? 'trial' : 'trials'}`;

  return (
    <section
      aria-label="Empirical Capacity Benchmark"
      data-testid="capacity-banner"
      className={`rounded-[12px] border border-line bg-surface p-6 space-y-4 ${className}`.trim()}
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3 flex-wrap">
          <span
            className="inline-flex items-center px-3 py-1 rounded-full text-[12px] font-semibold bg-accent text-on-accent"
            data-testid="capacity-badge"
          >
            {badgeLabel}
          </span>
          <span className="text-[12px] font-medium text-muted">
            Empirical Time-Trial Measurement
          </span>
        </div>
        <Link
          href="/app/trials"
          className="inline-flex items-center justify-center min-h-[48px] px-4 py-2 rounded-[8px] text-[14px] font-medium bg-accent text-on-accent hover:bg-accent-hover transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          data-testid="capacity-trials-link"
        >
          Record new batch trial &rarr;
        </Link>
      </div>

      <p
        className="text-[15px] leading-relaxed text-ink font-normal"
        data-testid="capacity-explanation"
      >
        {explanation}
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2">
        <div
          className="rounded-[8px] border border-line bg-background p-3"
          data-testid="capacity-trials-count"
        >
          <div className="text-[12px] font-medium text-muted">Total recorded trials count</div>
          <div className="text-[18px] font-bold text-ink mt-0.5">{metrics.totalTrials}</div>
        </div>

        <div
          className="rounded-[8px] border border-line bg-background p-3"
          data-testid="capacity-total-bills"
        >
          <div className="text-[12px] font-medium text-muted">Total bills measured</div>
          <div className="text-[18px] font-bold text-ink mt-0.5">
            {formatCapacityNumber(metrics.totalBills)}
          </div>
        </div>

        <div
          className="rounded-[8px] border border-line bg-background p-3"
          data-testid="capacity-manual-time"
        >
          <div className="text-[12px] font-medium text-muted">Total manual hours/minutes</div>
          <div className="text-[18px] font-bold text-ink mt-0.5">
            {formatCapacityDuration(metrics.totalManualMinutes)}
          </div>
        </div>

        <div
          className="rounded-[8px] border border-line bg-background p-3"
          data-testid="capacity-platform-time"
        >
          <div className="text-[12px] font-medium text-muted">Total platform hours/minutes</div>
          <div className="text-[18px] font-bold text-ink mt-0.5">
            {formatCapacityDuration(metrics.totalPlatformMinutes)}
          </div>
        </div>

        <div
          className="rounded-[8px] border border-line bg-background p-3"
          data-testid="capacity-saved-time"
        >
          <div className="text-[12px] font-medium text-muted">Total hours/minutes saved</div>
          <div className="text-[18px] font-bold text-ink mt-0.5">
            {formatCapacityDuration(metrics.totalSavedMinutes ?? 0)}
          </div>
        </div>
      </div>
    </section>
  );
}

export default CapacityBanner;
