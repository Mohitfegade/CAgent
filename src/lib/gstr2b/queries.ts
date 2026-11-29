import { createServerClient } from '@/lib/supabase/server';
import { checkIsDemoMode } from '@/lib/env';
import { withDemoTimeout } from '@/lib/auth/dev-mock';
import type { Database } from '@/lib/database.types';

export interface Gstr2bImportListItem {
  id: string;
  client_id: string;
  return_period_fp: string;
  generated_on: string;
  is_recompute: boolean;
  record_count: number;
  status: string;
  created_at: string;
  file_hash: string | null;
  error: string | null;
}

/**
 * Fetches all GSTR-2B imports for a client, sorted by newest first.
 */
export async function getGstr2bImports(clientId: string): Promise<Gstr2bImportListItem[]> {
  const demoMode = checkIsDemoMode();

  if (demoMode) {
    let hasAuthCookie = false;
    try {
      const { cookies } = await import('next/headers');
      const cookieStore = await cookies();
      hasAuthCookie = cookieStore
        .getAll()
        .some((c) => c.name.startsWith('sb-') && c.name.includes('-auth-token'));
    } catch {
      // outside request context
    }
    if (!hasAuthCookie) {
      return [];
    }
  }

  const fetchImports = async (): Promise<Gstr2bImportListItem[]> => {
    try {
      const supabase = await createServerClient<Database>();
      const { data, error } = await supabase
        .from('gstr2b_imports')
        .select('*')
        .eq('client_id', clientId)
        .is('deleted_at', null)
        .order('created_at', { ascending: false });

      if (error || !data) return [];
      return data as Gstr2bImportListItem[];
    } catch {
      return [];
    }
  };

  if (demoMode) {
    return withDemoTimeout(fetchImports(), [], 3000);
  }

  return fetchImports();
}
