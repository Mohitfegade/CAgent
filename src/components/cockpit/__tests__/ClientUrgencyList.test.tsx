import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ClientUrgencyList } from '../ClientUrgencyList';
import type { ClientOverviewItem } from '@/lib/cockpit/types';

describe('components/cockpit/ClientUrgencyList', () => {
  const mockClients: ClientOverviewItem[] = [
    {
      clientId: 'c1',
      clientName: 'Shree Ganesh Provisions',
      clientGstin: '27AAPFU0939F1ZV',
      filingScheme: 'regular',
      documentsWaiting: 0,
      billsNeedingReview: 0,
      unreconciledPeriods: 0,
      openCases: 0,
      rupeesAtRisk: 0,
      nextDeadline: '2026-11-20',
      lastActivity: null,
      status: 'No activity yet',
      urgencyScore: 10,
    },
    {
      clientId: 'c2',
      clientName: 'Bharat Hardware Stores',
      clientGstin: '27FAKEC1234E1ZE',
      filingScheme: 'regular',
      documentsWaiting: 3,
      billsNeedingReview: 4,
      unreconciledPeriods: 1,
      openCases: 2,
      rupeesAtRisk: 24500.75,
      nextDeadline: '2026-11-20',
      lastActivity: '2026-11-16T10:00:00.000Z',
      status: 'Issues found',
      urgencyScore: 500,
    },
    {
      clientId: 'c3',
      clientName: 'Saraswati Supermarket',
      clientGstin: '27FAKEK5678G1ZG',
      filingScheme: 'qrmp',
      documentsWaiting: 2,
      billsNeedingReview: 0,
      unreconciledPeriods: 0,
      openCases: 0,
      rupeesAtRisk: 0,
      nextDeadline: '2026-11-22',
      lastActivity: '2026-11-15T08:00:00.000Z',
      status: 'Documents waiting',
      urgencyScore: 25,
    },
    {
      clientId: 'c4',
      clientName: 'Pawar Textile Mills',
      clientGstin: '27FAKEP7890J1ZJ',
      filingScheme: 'regular',
      documentsWaiting: 0,
      billsNeedingReview: 3,
      unreconciledPeriods: 0,
      openCases: 0,
      rupeesAtRisk: 0,
      nextDeadline: '2026-11-20',
      lastActivity: '2026-11-16T12:00:00.000Z',
      status: 'Needs review',
      urgencyScore: 80,
    },
    {
      clientId: 'c5',
      clientName: 'Deshmukh Auto Spares',
      clientGstin: '27FAKED1234F1ZF',
      filingScheme: 'regular',
      documentsWaiting: 0,
      billsNeedingReview: 0,
      unreconciledPeriods: 0,
      openCases: 0,
      rupeesAtRisk: 0,
      nextDeadline: '2026-11-20',
      lastActivity: '2026-11-16T14:00:00.000Z',
      status: 'Ready for review',
      urgencyScore: 30,
    },
    {
      clientId: 'c6',
      clientName: 'Marwar Spices Wholesale',
      clientGstin: '08FAKEM1234L1Z2',
      filingScheme: 'regular',
      documentsWaiting: 0,
      billsNeedingReview: 0,
      unreconciledPeriods: 0,
      openCases: 0,
      rupeesAtRisk: 0,
      nextDeadline: '2026-12-20',
      lastActivity: '2026-11-14T11:00:00.000Z',
      status: 'Exported',
      urgencyScore: 5,
    },
  ];

  it('renders all 6 real row-based status labels accurately', () => {
    const html = renderToStaticMarkup(<ClientUrgencyList clients={mockClients} />);
    expect(html).toContain('No activity yet');
    expect(html).toContain('Documents waiting');
    expect(html).toContain('Needs review');
    expect(html).toContain('Issues found');
    expect(html).toContain('Ready for review');
    expect(html).toContain('Exported');
  });

  it('formats ITC at risk in exact paise using formatINR', () => {
    const html = renderToStaticMarkup(<ClientUrgencyList clients={mockClients} />);
    expect(html).toContain('₹24,500.75');
    expect(html).toContain('₹0.00');
  });

  it('renders client names, GSTINs, and scheme badges', () => {
    const html = renderToStaticMarkup(<ClientUrgencyList clients={mockClients} />);
    expect(html).toContain('Shree Ganesh Provisions');
    expect(html).toContain('27AAPFU0939F1ZV');
    expect(html).toContain('Bharat Hardware Stores');
    expect(html).toContain('regular');
    expect(html).toContain('qrmp');
  });

  it('renders action links pointing to /app/clients/[id]', () => {
    const html = renderToStaticMarkup(<ClientUrgencyList clients={mockClients} />);
    expect(html).toContain('/app/clients/c1');
    expect(html).toContain('/app/clients/c2');
    expect(html).toContain('/app/clients/c3');
    expect(html).toContain('/app/clients/c4');
    expect(html).toContain('/app/clients/c5');
    expect(html).toContain('/app/clients/c6');
  });

  it('displays empty state when client list is empty', () => {
    const html = renderToStaticMarkup(<ClientUrgencyList clients={[]} />);
    expect(html).toContain('No clients onboarded yet');
    expect(html).toContain('/app/clients/new');
    expect(html).toContain('Add client');
  });
});
