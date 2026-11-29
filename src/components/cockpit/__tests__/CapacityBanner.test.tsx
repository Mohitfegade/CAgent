import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  CapacityBanner,
  computeCapacityMetrics,
  formatCapacityDuration,
  buildCapacityExplanation,
  type TimeTrialItem,
  type CapacityMetrics,
} from '../CapacityBanner';

describe('components/cockpit/CapacityBanner', () => {
  const singleTrial: TimeTrialItem[] = [
    {
      id: 'trial-1',
      billCount: 50,
      manualMinutes: 60,
      platformMinutes: 12,
    },
  ];

  const fiveTrials: TimeTrialItem[] = [
    { id: 't1', billCount: 40, manualMinutes: 50, platformMinutes: 10 },
    { id: 't2', billCount: 60, manualMinutes: 70, platformMinutes: 14 },
    { id: 't3', billCount: 50, manualMinutes: 60, platformMinutes: 12 },
    { id: 't4', billCount: 30, manualMinutes: 40, platformMinutes: 8 },
    { id: 't5', billCount: 70, manualMinutes: 80, platformMinutes: 16 },
  ];

  // Test 1: returns null (renders nothing) when trials = []
  it('returns null (renders nothing) when trials = []', () => {
    const html = renderToStaticMarkup(<CapacityBanner trials={[]} />);
    expect(html).toBe('');
  });

  // Test 2: returns null when trials = undefined
  it('returns null when trials = undefined', () => {
    const html = renderToStaticMarkup(<CapacityBanner trials={undefined} />);
    expect(html).toBe('');

    // Also null when no props or trials is null
    const htmlNull = renderToStaticMarkup(<CapacityBanner trials={null} />);
    expect(htmlNull).toBe('');

    const htmlEmptyProps = renderToStaticMarkup(<CapacityBanner />);
    expect(htmlEmptyProps).toBe('');
  });

  // Test 3: renders full banner with exact plain-English arithmetic when trials array has 1 trial
  it('renders full banner with exact plain-English arithmetic when trials array has 1 trial', () => {
    const html = renderToStaticMarkup(<CapacityBanner trials={singleTrial} />);

    // Verify it is not empty
    expect(html).not.toBe('');

    // Verify section semantics
    expect(html).toContain('aria-label="Empirical Capacity Benchmark"');
    expect(html).toContain('data-testid="capacity-banner"');

    // Verify badge
    expect(html).toContain('Based on 1 trial');
    expect(html).toContain('Empirical Time-Trial Measurement');

    // Verify exact plain-English explanation wording
    expect(html).toContain(
      'Empirical Capacity Benchmark: Based on 1 recorded batch trial (50 bills)'
    );
    expect(html).toContain(
      'review and reconciliation time dropped from an average of 60 minutes to 12 minutes per batch — a measured time reduction of 80%.'
    );
    expect(html).toContain(
      'manage approximately 5x more client inward volume without additional headcount.'
    );

    // Verify breakdown details labels and values
    expect(html).toContain('Total recorded trials count');
    expect(html).toContain('Total bills measured');
    expect(html).toContain('Total manual hours/minutes');
    expect(html).toContain('Total platform hours/minutes');
    expect(html).toContain('Total hours/minutes saved');

    // 1 hour (60 minutes) for manual, 12 minutes for platform, 48 minutes saved
    expect(html).toContain('1 hour (60 minutes)');
    expect(html).toContain('12 minutes');
    expect(html).toContain('48 minutes');

    // Verify call to action link
    expect(html).toContain('href="/app/trials"');
    expect(html).toContain('Record new batch trial →');
  });

  // Test 4: renders correct cumulative metrics and "based on N trials" badge when trials array has 5 trials
  it('renders correct cumulative metrics and "based on N trials" badge when trials array has 5 trials', () => {
    const html = renderToStaticMarkup(<CapacityBanner trials={fiveTrials} />);

    // Total bills: 40 + 60 + 50 + 30 + 70 = 250
    // Total manual: 50 + 70 + 60 + 40 + 80 = 300 mins (5 hours)
    // Total platform: 10 + 14 + 12 + 8 + 16 = 60 mins (1 hour)
    // Total saved: 240 mins (4 hours)
    // Average manual: 300 / 5 = 60 mins
    // Average platform: 60 / 5 = 12 mins
    // Reduction: (300 - 60) / 300 = 80%
    // Capacity multiplier: 300 / 60 = 5x

    // Explicit badge: "Based on 5 trials"
    expect(html).toContain('Based on 5 trials');

    // Exact plain-English explanation wording with cumulative numbers
    expect(html).toContain(
      'Empirical Capacity Benchmark: Based on 5 recorded batch trials (250 bills)'
    );
    expect(html).toContain(
      'review and reconciliation time dropped from an average of 60 minutes to 12 minutes per batch — a measured time reduction of 80%.'
    );
    expect(html).toContain(
      'manage approximately 5x more client inward volume without additional headcount.'
    );

    // Breakdown details
    expect(html).toContain('5');
    expect(html).toContain('250');
    expect(html).toContain('5 hours (300 minutes)');
    expect(html).toContain('1 hour (60 minutes)');
    expect(html).toContain('4 hours (240 minutes)');
  });

  // Test 5: link to /app/trials has >= 48px min height and correct href
  it('link to /app/trials has >= 48px min height and correct href', () => {
    const html = renderToStaticMarkup(<CapacityBanner trials={singleTrial} />);

    // Verify href
    expect(html).toContain('href="/app/trials"');

    // Verify touch target class >= 48px height
    expect(html).toContain('min-h-[48px]');

    // Verify label
    expect(html).toContain('Record new batch trial →');
  });

  // Additional test: handles snake_case properties
  it('supports snake_case property names from database payloads', () => {
    const snakeCaseTrials: TimeTrialItem[] = [
      {
        id: 'trial-snake',
        bill_count: 75,
        manual_minutes: 90,
        platform_minutes: 15,
      },
    ];

    const html = renderToStaticMarkup(<CapacityBanner trials={snakeCaseTrials} />);

    expect(html).toContain('Based on 1 recorded batch trial (75 bills)');
    expect(html).toContain('average of 90 minutes to 15 minutes per batch');
    // Reduction: (90 - 15) / 90 * 100 = 83.3%
    expect(html).toContain('measured time reduction of 83.3%');
    // Multiplier: 90 / 15 = 6x
    expect(html).toContain('approximately 6x more client inward volume');
    expect(html).toContain('1 hour 30 minutes (90 minutes)');
    expect(html).toContain('15 minutes');
    expect(html).toContain('1 hour 15 minutes (75 minutes)');
  });

  // Additional test: capacity prop directly
  it('supports direct capacity metrics object', () => {
    const directCapacity: CapacityMetrics = {
      totalTrials: 3,
      totalBills: 150,
      totalManualMinutes: 180,
      totalPlatformMinutes: 36,
      totalSavedMinutes: 144,
      avgManualMinutes: 60,
      avgPlatformMinutes: 12,
      reductionPercent: 80,
      capacityMultiplier: 5,
    };

    const html = renderToStaticMarkup(<CapacityBanner capacity={directCapacity} />);

    expect(html).toContain('Based on 3 trials');
    expect(html).toContain('Based on 3 recorded batch trials (150 bills)');
    expect(html).toContain('3 hours (180 minutes)');
    expect(html).toContain('36 minutes');
    expect(html).toContain('2 hours 24 minutes (144 minutes)');
  });

  // Pure helper tests
  describe('pure arithmetic helpers', () => {
    it('computes metrics accurately with computeCapacityMetrics', () => {
      const metrics = computeCapacityMetrics(fiveTrials);
      expect(metrics.totalTrials).toBe(5);
      expect(metrics.totalBills).toBe(250);
      expect(metrics.totalManualMinutes).toBe(300);
      expect(metrics.totalPlatformMinutes).toBe(60);
      expect(metrics.totalSavedMinutes).toBe(240);
      expect(metrics.avgManualMinutes).toBe(60);
      expect(metrics.avgPlatformMinutes).toBe(12);
      expect(metrics.reductionPercent).toBe(80);
      expect(metrics.capacityMultiplier).toBe(5);
    });

    it('formats duration correctly with formatCapacityDuration', () => {
      expect(formatCapacityDuration(1)).toBe('1 minute');
      expect(formatCapacityDuration(45)).toBe('45 minutes');
      expect(formatCapacityDuration(60)).toBe('1 hour (60 minutes)');
      expect(formatCapacityDuration(120)).toBe('2 hours (120 minutes)');
      expect(formatCapacityDuration(150)).toBe('2 hours 30 minutes (150 minutes)');
    });

    it('builds explanation string matching exact specifications', () => {
      const explanation = buildCapacityExplanation({
        totalTrials: 1,
        totalBills: 50,
        totalManualMinutes: 60,
        totalPlatformMinutes: 12,
        totalSavedMinutes: 48,
        avgManualMinutes: 60,
        avgPlatformMinutes: 12,
        reductionPercent: 80,
        capacityMultiplier: 5,
      });

      expect(explanation).toBe(
        "Empirical Capacity Benchmark: Based on 1 recorded batch trial (50 bills), review and reconciliation time dropped from an average of 60 minutes to 12 minutes per batch — a measured time reduction of 80%. This expands your practice's capacity to manage approximately 5x more client inward volume without additional headcount."
      );
    });
  });
});
