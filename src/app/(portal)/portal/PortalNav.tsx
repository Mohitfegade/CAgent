'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import type { AuthClient } from '@/lib/auth/types';
import { useTranslation } from '@/lib/i18n';

interface PortalNavContentProps {
  brandName: string;
  businessName: string;
  clientQuery: string;
  pathname: string | null;
}

function PortalNavContent({
  brandName,
  businessName,
  clientQuery,
  pathname,
}: PortalNavContentProps) {
  const { t, language, setLanguage } = useTranslation();
  const homeHref = `/portal${clientQuery}`;
  const billsHref = `/portal/bills${clientQuery}`;
  const ewayHref = `/portal/eway${clientQuery}`;
  const taxSummaryHref = `/portal/tax-summary${clientQuery}`;

  const isHomeActive = pathname === '/portal';
  const isBillsActive = pathname?.startsWith('/portal/bills') ?? false;
  const isEwayActive = pathname?.startsWith('/portal/eway') ?? false;
  const isTaxSummaryActive = pathname?.startsWith('/portal/tax-summary') ?? false;

  return (
    <>
      {/* Left: Brand + Selected Business Pill */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <Link
          href={homeHref}
          className="text-lg sm:text-xl font-bold tracking-tight text-ink hover:text-accent transition-colors shrink-0 min-h-[48px] inline-flex items-center focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-lg"
        >
          {brandName}
        </Link>
        {businessName ? (
          <span
            className="inline-flex items-center rounded-full bg-surface px-3 py-1 text-xs sm:text-sm font-medium text-ink border border-line truncate max-w-[180px] sm:max-w-[260px] md:max-w-xs"
            title={businessName}
          >
            {businessName}
          </span>
        ) : null}
      </div>

      {/* Center: Navigation Links with 48px tap targets */}
      <nav
        aria-label="Portal Navigation"
        className="flex items-center gap-1 sm:gap-2"
      >
        <Link
          href={homeHref}
          data-tour-id="tour-portal-home"
          aria-current={isHomeActive ? 'page' : undefined}
          className={`inline-flex items-center justify-center min-h-[48px] px-4 py-2 rounded-lg text-sm sm:text-base transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
            isHomeActive
              ? 'bg-surface border border-line text-ink font-semibold'
              : 'border border-transparent text-ink font-medium hover:bg-surface hover:border-line'
          }`}
        >
          {t('nav.home')}
        </Link>
        <Link
          href={billsHref}
          data-tour-id="tour-portal-bills"
          aria-current={isBillsActive ? 'page' : undefined}
          className={`inline-flex items-center justify-center min-h-[48px] px-4 py-2 rounded-lg text-sm sm:text-base transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
            isBillsActive
              ? 'bg-surface border border-line text-ink font-semibold'
              : 'border border-transparent text-ink font-medium hover:bg-surface hover:border-line'
          }`}
        >
          {t('nav.bills')}
        </Link>
        <Link
          href={ewayHref}
          data-tour-id="tour-portal-eway"
          aria-current={isEwayActive ? 'page' : undefined}
          className={`inline-flex items-center justify-center min-h-[48px] px-4 py-2 rounded-lg text-sm sm:text-base transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
            isEwayActive
              ? 'bg-surface border border-line text-ink font-semibold'
              : 'border border-transparent text-ink font-medium hover:bg-surface hover:border-line'
          }`}
        >
          E-Way
        </Link>
        <Link
          href={taxSummaryHref}
          data-tour-id="tour-portal-tax-summary"
          aria-current={isTaxSummaryActive ? 'page' : undefined}
          className={`inline-flex items-center justify-center min-h-[48px] px-4 py-2 rounded-lg text-sm sm:text-base transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
            isTaxSummaryActive
              ? 'bg-surface border border-line text-ink font-semibold'
              : 'border border-transparent text-ink font-medium hover:bg-surface hover:border-line'
          }`}
        >
          Tax Summary
        </Link>
      </nav>

      {/* Language Selector with 48px tap targets */}
      <div
        className="flex items-center gap-1 border border-line rounded-lg p-0.5 bg-surface"
        role="group"
        aria-label="Language selection"
      >
        <button
          type="button"
          onClick={() => setLanguage('en')}
          className={`min-h-[48px] px-3 py-1 text-xs sm:text-sm rounded-md font-medium transition-colors ${
            language === 'en' ? 'bg-ink text-surface' : 'text-muted hover:text-ink'
          }`}
          aria-pressed={language === 'en'}
          aria-label="Switch language to English"
        >
          EN
        </button>
        <button
          type="button"
          onClick={() => setLanguage('hi')}
          className={`min-h-[48px] px-3 py-1 text-xs sm:text-sm rounded-md font-medium transition-colors ${
            language === 'hi' ? 'bg-ink text-surface' : 'text-muted hover:text-ink'
          }`}
          aria-pressed={language === 'hi'}
          aria-label="Switch language to Hindi"
        >
          हिन्दी
        </button>
        <button
          type="button"
          onClick={() => setLanguage('mr')}
          className={`min-h-[48px] px-3 py-1 text-xs sm:text-sm rounded-md font-medium transition-colors ${
            language === 'mr' ? 'bg-ink text-surface' : 'text-muted hover:text-ink'
          }`}
          aria-pressed={language === 'mr'}
          aria-label="Switch language to Marathi"
        >
          मराठी
        </button>
      </div>
    </>
  );
}

export interface PortalNavProps {
  clients: AuthClient[];
  brandName: string;
}

export function PortalNav({ clients, brandName }: PortalNavProps) {
  const searchParams = useSearchParams();
  const pathname = usePathname();

  const clientParam = searchParams.get('client');
  const selectedClient = clientParam
    ? clients.find((c) => c.id === clientParam)
    : undefined;

  const businessName = selectedClient?.name || clients[0]?.name || '';
  const clientQuery = selectedClient
    ? `?client=${encodeURIComponent(selectedClient.id)}`
    : '';

  return (
    <PortalNavContent
      brandName={brandName}
      businessName={businessName}
      clientQuery={clientQuery}
      pathname={pathname}
    />
  );
}

export function PortalNavFallback({
  brandName,
  defaultBusinessName,
}: {
  brandName: string;
  defaultBusinessName: string;
}) {
  return (
    <PortalNavContent
      brandName={brandName}
      businessName={defaultBusinessName}
      clientQuery=""
      pathname={null}
    />
  );
}
