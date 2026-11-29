import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CockpitOverview } from '../CockpitOverview';
import type { FirmCockpitOverview, TimeTrialItem } from '@/lib/cockpit/types';

describe('components/cockpit/CockpitOverview', () => {
  const mockOverview: FirmCockpitOverview = {
    summary: {
      totalRupeesAtRisk: 12500,
      casesDueToday: 1,
      billsAwaitingReview: 3,
      activeClientsCount: 2,
      daysToNextGstr2b: 5,
      daysToNextGstr3b: 11,
    },
    clients: [
      {
        clientId: 'c1',
        clientName: 'Test Client 1',
        clientGstin: '27AAPFU0939F1ZV',
        filingScheme: 'regular',
        documentsWaiting: 0,
        billsNeedingReview: 3,
        unreconciledPeriods: 0,
        openCases: 1,
        rupeesAtRisk: 12500,
        nextDeadline: '2026-11-20',
        lastActivity: null,
        status: 'Issues found',
        urgencyScore: 150,
      },
    ],
    capacitySavings: null,
  };

  const mockTrials: TimeTrialItem[] = [
    {
      id: 'tt-1',
      firmId: 'f1',
      billsCount: 50,
      manualMinutes: 120,
      platformMinutes: 20,
      createdAt: '2026-11-01T00:00:00.000Z',
    },
  ];

  it('renders DeadlineCountdownStrip and ClientUrgencyList', () => {
    const html = renderToStaticMarkup(
      <CockpitOverview overview={mockOverview} trials={[]} />
    );
    expect(html).toContain('GSTR-2B (14th)');
    expect(html).toContain('GSTR-3B (20th)');
    expect(html).toContain('Test Client 1');
    expect(html).toContain('₹12,500.00');
  });

  it('hides CapacityBanner when trials array is empty', () => {
    const html = renderToStaticMarkup(
      <CockpitOverview overview={mockOverview} trials={[]} />
    );
    expect(html).not.toContain('Empirical Capacity Benchmark');
    expect(html).not.toContain('data-testid="capacity-banner"');
  });

  it('renders CapacityBanner when trials are present', () => {
    const html = renderToStaticMarkup(
      <CockpitOverview overview={mockOverview} trials={mockTrials} />
    );
    expect(html).toContain('Empirical Capacity Benchmark');
    expect(html).toContain('data-testid="capacity-banner"');
    expect(html).toContain('Based on 1 trial');
  });
});
