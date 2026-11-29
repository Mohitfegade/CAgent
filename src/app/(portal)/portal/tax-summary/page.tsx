import type { Metadata } from 'next';
import React from 'react';
import { connection } from 'next/server';
import { checkIsDemoMode } from '@/lib/env';
import { RAW_DEV_CLIENTS, withDemoTimeout } from '@/lib/auth/dev-mock';
import { requireClientAccess } from '@/lib/auth/roles';
import { createServerClient } from '@/lib/supabase/server';
import { formatFp } from '@/lib/period';
import { getOrCreateGstr3bRunForClient } from '@/lib/gstr3b/queries';
import {
  Gstr3bComputedSummarySchema,
  type Gstr3bRunRecord,
  type Gstr3bRunStatus,
} from '@/lib/gstr3b/types';
import { PortalTaxSummaryClient } from '@/components/gstr3b/PortalTaxSummaryClient';

export const metadata: Metadata = {
  title: 'Kitna Tax Bharna Hai | GST Saathi',
  description:
    'Simple monthly GST payment summary showing tax on sales, purchase bill credits, and cash to deposit.',
};

interface PortalTaxSummaryPageProps {
  searchParams?: Promise<{ client?: string; period?: string }>;
}

interface DbGstr3bRunRow {
  id: string;
  firm_id: string;
  client_id: string;
  period: string;
  status: Gstr3bRunStatus;
  computed: unknown;
  input_hashes: Record<string, string> | null;
  version: number;
  created_at: string;
  updated_at: string;
}

function resolveReturnPeriod(rawPeriod: unknown): string {
  if (
    typeof rawPeriod === 'string' &&
    /^(0[1-9]|1[0-2])20[0-9]{2}$/.test(rawPeriod.trim())
  ) {
    return rawPeriod.trim();
  }
  const now = new Date();
  now.setMonth(now.getMonth() - 1);
  return formatFp(now.getMonth() + 1, now.getFullYear());
}

function mapDbRunRow(row: DbGstr3bRunRow): Gstr3bRunRecord | null {
  const parsedComputed = Gstr3bComputedSummarySchema.safeParse(row.computed);
  if (!parsedComputed.success) {
    return null;
  }
  return {
    id: row.id,
    firmId: row.firm_id,
    clientId: row.client_id,
    period: row.period,
    status: row.status,
    computed: parsedComputed.data,
    inputHashes: row.input_hashes ?? {},
    version: row.version ?? 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function loadClientMeta(
  clientId: string,
  fallbackName: string,
  demoMode: boolean
): Promise<{
  name: string;
  scheme: 'regular' | 'qrmp' | 'composition';
  stateCode: string;
}> {
  if (demoMode) {
    const devMatch = RAW_DEV_CLIENTS.find((c) => c.id === clientId);
    if (devMatch) {
      return {
        name: devMatch.trade_name || devMatch.legal_name || fallbackName,
        scheme: devMatch.scheme,
        stateCode: devMatch.state_code,
      };
    }
  }

  try {
    const supabase = await createServerClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const query = (supabase as any)
      .from('clients')
      .select('legal_name, trade_name, scheme, state_code')
      .eq('id', clientId)
      .is('deleted_at', null)
      .maybeSingle();

    const result = demoMode
      ? await withDemoTimeout(query, { data: null, error: null }, 1500)
      : await query;

    const row = result?.data as {
      legal_name?: string | null;
      trade_name?: string | null;
      scheme?: 'regular' | 'qrmp' | 'composition' | null;
      state_code?: string | null;
    } | null;

    if (row) {
      return {
        name: row.trade_name || row.legal_name || fallbackName,
        scheme: row.scheme ?? 'regular',
        stateCode: row.state_code ?? '27',
      };
    }
  } catch {
    // Fall back to session client name
  }

  return {
    name: fallbackName,
    scheme: 'regular',
    stateCode: '27',
  };
}

async function loadPortalTaxRun(
  clientId: string,
  period: string,
  demoMode: boolean
): Promise<Gstr3bRunRecord | null> {
  try {
    const supabase = await createServerClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const query = (supabase as any)
      .from('gstr3b_runs')
      .select(
        'id, firm_id, client_id, period, status, computed, input_hashes, version, created_at, updated_at'
      )
      .eq('client_id', clientId)
      .eq('period', period)
      .is('deleted_at', null)
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle();

    const result = demoMode
      ? await withDemoTimeout(query, { data: null, error: null }, 1500)
      : await query;

    if (result?.data) {
      const mapped = mapDbRunRow(result.data as DbGstr3bRunRow);
      if (mapped) {
        return mapped;
      }
    }
  } catch {
    // Fall through to demo fallback when demo mode is active
  }

  if (!demoMode) {
    return null;
  }

  try {
    const { run } = await getOrCreateGstr3bRunForClient(clientId, period);
    return run;
  } catch {
    return null;
  }
}

export default async function PortalTaxSummaryPage({
  searchParams,
}: PortalTaxSummaryPageProps) {
  await connection();
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const requestedClientId =
    typeof resolvedSearchParams.client === 'string'
      ? resolvedSearchParams.client
      : undefined;
  const period = resolveReturnPeriod(resolvedSearchParams.period);

  const session = await requireClientAccess(requestedClientId);
  const demoMode = checkIsDemoMode();

  const activeClient = session.currentClient ?? session.clients[0];
  const clientId = activeClient?.id ?? 'demo-client-1';
  const fallbackName = activeClient?.name ?? 'My Business';

  const [clientMeta, run] = await Promise.all([
    loadClientMeta(clientId, fallbackName, demoMode),
    loadPortalTaxRun(clientId, period, demoMode),
  ]);

  return (
    <PortalTaxSummaryClient
      clientId={clientId}
      clientName={clientMeta.name}
      clientScheme={clientMeta.scheme}
      clientStateCode={clientMeta.stateCode}
      period={period}
      run={run}
    />
  );
}
