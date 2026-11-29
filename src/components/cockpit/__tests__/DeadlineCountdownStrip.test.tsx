import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DeadlineCountdownStrip } from '../DeadlineCountdownStrip';
import type { CockpitSummaryMetrics } from '@/lib/cockpit/types';

describe('components/cockpit/DeadlineCountdownStrip', () => {
  const mockSummary: CockpitSummaryMetrics = {
    totalRupeesAtRisk: 54200.5,
    casesDueToday: 2,
    billsAwaitingReview: 5,
    activeClientsCount: 12,
    daysToNextGstr2b: 3,
    daysToNextGstr3b: 9,
  };

  it('renders statutory notice and filing calendar link', () => {
    const html = renderToStaticMarkup(<DeadlineCountdownStrip summary={mockSummary} />);
    expect(html).toContain('Statutory compliance schedule: verify dates on the GST portal.');
    expect(html).toContain('/app/calendar');
    expect(html).toContain('View filing calendar');
  });

  it('renders GSTR-2B countdown with mandatory statutory rule notice', () => {
    const html = renderToStaticMarkup(<DeadlineCountdownStrip summary={mockSummary} />);
    expect(html).toContain('GSTR-2B (14th)');
    expect(html).toContain('3 days remaining');
    expect(html).toContain(
      'Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.'
    );
  });

  it('renders GSTR-3B countdown on 20th', () => {
    const html = renderToStaticMarkup(<DeadlineCountdownStrip summary={mockSummary} />);
    expect(html).toContain('GSTR-3B (20th)');
    expect(html).toContain('9 days remaining');
  });

  it('formats total rupees of ITC at risk in exact paise', () => {
    const html = renderToStaticMarkup(<DeadlineCountdownStrip summary={mockSummary} />);
    expect(html).toContain('Total ITC at Risk');
    expect(html).toContain('₹54,200.50');
  });

  it('strictly enforces Section 50 interest invariant and never mentions 18% or 24%', () => {
    const html = renderToStaticMarkup(<DeadlineCountdownStrip summary={mockSummary} />);
    expect(html).toContain('Interest under Section 50');
    expect(html).not.toContain('18%');
    expect(html).not.toContain('24%');
  });

  it('renders cases due today and bills awaiting review counters with links', () => {
    const html = renderToStaticMarkup(<DeadlineCountdownStrip summary={mockSummary} />);
    expect(html).toContain('Cases Due Today');
    expect(html).toContain('2');
    expect(html).toContain('/app/cases');
    expect(html).toContain('Bills Awaiting Review');
    expect(html).toContain('5');
    expect(html).toContain('/app/clients');
  });

  it('handles zero risk and due today states gracefully', () => {
    const zeroSummary: CockpitSummaryMetrics = {
      totalRupeesAtRisk: 0,
      casesDueToday: 0,
      billsAwaitingReview: 0,
      activeClientsCount: 4,
      daysToNextGstr2b: 0,
      daysToNextGstr3b: 1,
    };
    const html = renderToStaticMarkup(<DeadlineCountdownStrip summary={zeroSummary} />);
    expect(html).toContain('Due today');
    expect(html).toContain('Due tomorrow (1 day)');
    expect(html).toContain('₹0.00');
    expect(html).toContain('Zero unaccepted ITC risk across all active clients.');
  });
});
