import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DoThisNextCard, OwnerPrimaryActionCard } from '@/components/nav/DoThisNextCard';
import { OnboardingChecklistCard } from '@/components/nav/OnboardingChecklistCard';
import { ContextualEmptyState } from '@/components/nav/ContextualEmptyState';
import { PortalMobileNav } from '@/components/nav/PortalMobileNav';

vi.mock('next/navigation', () => ({
  usePathname: () => '/portal',
  useSearchParams: () => new URLSearchParams('client=c1'),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/lib/i18n', () => ({
  useTranslation: () => ({
    language: 'en' as const,
    setLanguage: vi.fn(),
    t: (k: string) => k,
  }),
}));

describe('Discoverability UI Accessibility & Layout Invariants', () => {
  it('renders DoThisNextCard with semantic region, 48px targets, and top 3 cap', () => {
    const html = renderToStaticMarkup(
      <DoThisNextCard
        actions={[1, 2, 3, 4].map((n) => ({
          id: `act-${n}`,
          clientId: `c-${n}`,
          clientName: `Client ${n}`,
          featureId: 'bill-review',
          urgency: 'high',
          score: 700 - n,
          title: { en: `Action ${n}`, hi: `कार्य ${n}`, mr: `काम ${n}` },
          reason: { en: 'Reason', hi: 'कारण', mr: 'कारण' },
          ctaLabel: { en: 'Open', hi: 'खोलें', mr: 'उघडा' },
          href: `/app/clients/c-${n}/bills`,
        }))}
      />
    );

    expect(html).toContain('aria-label="Do This Next"');
    expect(html).toContain('min-h-12');
    expect(html).toContain('Action 3');
    expect(html).not.toContain('Action 4');
  });

  it('renders OwnerPrimaryActionCard with plain language CTA', () => {
    const html = renderToStaticMarkup(
      <OwnerPrimaryActionCard
        action={{
          id: 'owner-1',
          clientId: 'c1',
          clientName: '',
          featureId: 'portal-bills',
          urgency: 'medium',
          score: 500,
          title: { en: 'Send a new purchase bill photo', hi: 'बिल भेजें', mr: 'बिल पाठवा' },
          reason: { en: 'Snap supplier bill', hi: 'फ़ोटो भेजें', mr: 'फोटो पाठवा' },
          ctaLabel: { en: 'Upload Bill Photo', hi: 'बिल भेजें', mr: 'बिल पाठवा' },
          href: '/portal/bills?client=c1',
        }}
      />
    );

    expect(html).toContain('Send a new purchase bill photo');
    expect(html).toContain('min-h-12');
  });

  it('renders OnboardingChecklistCard showing partial progress', () => {
    const html = renderToStaticMarkup(
      <OnboardingChecklistCard
        signals={{
          clientsCount: 1,
          invitedOwnersCount: 1,
          billsUploadedCount: 2,
          billsReviewedCount: 0,
          gstr2bImportedCount: 0,
          reconRunsCount: 0,
          exportsOr3bCount: 0,
          supplierCasesCount: 0,
          activeClientId: 'c1',
        }}
      />
    );

    expect(html).toContain('3/8 completed (38%)');
    expect(html).toContain('min-h-12');
  });

  it('renders ContextualEmptyState with prerequisite hint and CTA', () => {
    const html = renderToStaticMarkup(
      <ContextualEmptyState
        featureId="itc-reconciliation"
        clientId="c1"
        clientContext={{ hasClient: true, gstr2bCount: 0, reviewedBillsCount: 0 }}
        lang="en"
      />
    );

    expect(html).toContain('Prerequisite needed first:');
    expect(html).toContain('/app/clients/c1/gstr2b');
  });

  it('renders PortalMobileNav with max 4 bottom tabs, aria-labels, and 48px targets', () => {
    const html = renderToStaticMarkup(<PortalMobileNav defaultClientId="c1" />);
    expect(html).toContain('aria-label="Owner quick navigation"');
    expect(html).toContain('Upload');
    expect(html).toContain('My Bills');
    expect(html).toContain('To Pay');
    expect(html).toContain('Transport');
    expect(html).toContain('grid-cols-4');
    expect(html).toContain('min-h-12');
  });
});
