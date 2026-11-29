import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { connection } from 'next/server';
import Link from 'next/link';
import { createServerClient } from '@/lib/supabase/server';
import { requirePlatformAdmin } from '@/lib/auth/roles';
import { checkIsDemoMode } from '@/lib/env';
import { withDemoTimeout } from '@/lib/auth/dev-mock';
import type { Database } from '@/lib/database.types';
import {
  getFallbackRuleParams,
  getFallbackRateRules,
  type RawRuleParamRow,
  type RawRateRuleRow,
} from '@/lib/rules/lookup';
import { RulesManager } from './RulesManager';
import { getFeatureUsageSummary } from '@/lib/nav/usage';
import { FeatureUsageTelemetry } from '@/components/nav/FeatureUsageTelemetry';

export const metadata = {
  title: 'Statutory Rules & Tariffs | GST Saathi Platform Admin',
  description: 'Manage data-driven statutory parameters and GST rates with immutable effective dates.',
};

async function hasSupabaseAuthCookie(): Promise<boolean> {
  try {
    const cookieStore = await cookies();
    return cookieStore
      .getAll()
      .some((c) => c.name.startsWith('sb-') && c.name.includes('-auth-token'));
  } catch {
    return false;
  }
}

function AdminRulesSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading statutory rules registry"
      className="space-y-6 text-ink animate-pulse"
    >
      <span className="sr-only">Loading...</span>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-2">
          <div className="h-8 w-72 max-w-full rounded-md bg-line" />
          <div className="h-4 w-96 max-w-full rounded bg-line" />
        </div>
        <div className="h-12 w-52 rounded-lg bg-line" />
      </div>

      <div className="flex border-b border-line gap-4 pb-2">
        <div className="h-10 w-44 rounded-md bg-line" />
        <div className="h-10 w-40 rounded-md bg-line" />
      </div>

      <div className="rounded-lg border border-line bg-surface divide-y divide-line overflow-hidden">
        <div className="p-4 flex items-center justify-between gap-4">
          <div className="h-4 w-28 rounded bg-line" />
          <div className="h-4 w-24 rounded bg-line" />
          <div className="h-4 w-28 rounded bg-line hidden sm:block" />
          <div className="h-4 w-36 rounded bg-line hidden md:block" />
        </div>
        {[1, 2, 3, 4, 5].map((row) => (
          <div key={row} className="p-4 flex items-center justify-between gap-4">
            <div className="space-y-2 flex-1">
              <div className="h-5 w-44 rounded bg-line" />
              <div className="h-4 w-64 max-w-full rounded bg-line" />
            </div>
            <div className="h-6 w-28 rounded-full bg-line shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
}

async function AdminRulesContent() {
  await connection();
  await requirePlatformAdmin();

  const isDemo = checkIsDemoMode();
  const hasAuthCookie = isDemo ? await hasSupabaseAuthCookie() : true;

  let params: RawRuleParamRow[] = [];
  let rates: RawRateRuleRow[] = [];

  if (isDemo && !hasAuthCookie) {
    params = getFallbackRuleParams();
    rates = getFallbackRateRules();
    const usageRows = await getFeatureUsageSummary();

    return (
      <div className="space-y-10">
        <RulesManager initialParams={params} initialRates={rates} />
        <FeatureUsageTelemetry rows={usageRows} />
      </div>
    );
  }

  try {
    const fetchRules = async () => {
      const supabase = await createServerClient<Database>();
      return Promise.all([
        supabase
          .from('rule_params')
          .select('*')
          .is('deleted_at', null)
          .order('key', { ascending: true })
          .order('effective_from', { ascending: false }),
        supabase
          .from('gst_rate_rules')
          .select('*')
          .is('deleted_at', null)
          .order('hsn_prefix', { ascending: true })
          .order('effective_from', { ascending: false }),
      ]);
    };

    const result = isDemo
      ? await withDemoTimeout(fetchRules(), null, 1500)
      : await fetchRules();

    if (!result) {
      params = getFallbackRuleParams();
      rates = getFallbackRateRules();
    } else {
      const [paramsRes, ratesRes] = result;

      if (paramsRes.error) {
        if (isDemo) {
          params = getFallbackRuleParams();
        } else {
          throw new Error(`Failed to load rule_params: ${paramsRes.error.message}`);
        }
      } else if (paramsRes.data && paramsRes.data.length > 0) {
        params = paramsRes.data as unknown as RawRuleParamRow[];
      } else if (isDemo) {
        params = getFallbackRuleParams();
      }

      if (ratesRes.error) {
        if (isDemo) {
          rates = getFallbackRateRules();
        } else {
          throw new Error(`Failed to load gst_rate_rules: ${ratesRes.error.message}`);
        }
      } else if (ratesRes.data && ratesRes.data.length > 0) {
        rates = ratesRes.data as unknown as RawRateRuleRow[];
      } else if (isDemo) {
        rates = getFallbackRateRules();
      }
    }
  } catch (err) {
    if (isDemo) {
      params = getFallbackRuleParams();
      rates = getFallbackRateRules();
    } else {
      throw err instanceof Error
        ? err
        : new Error('Unable to load statutory rules registry from database.');
    }
  }

  const usageRows = await getFeatureUsageSummary();

  return (
    <div className="space-y-10">
      <RulesManager initialParams={params} initialRates={rates} />
      <FeatureUsageTelemetry rows={usageRows} />
    </div>
  );
}

export default function AdminRulesPage() {
  return (
    <div className="max-w-7xl mx-auto py-8 px-4 sm:px-6 lg:px-8 space-y-6">
      <div>
        <Link
          href="/app"
          className="inline-flex items-center text-sm font-medium text-muted hover:text-ink transition-colors min-h-[48px] py-2"
        >
          ← Back to workspace
        </Link>
      </div>

      <Suspense fallback={<AdminRulesSkeleton />}>
        <AdminRulesContent />
      </Suspense>
    </div>
  );
}
