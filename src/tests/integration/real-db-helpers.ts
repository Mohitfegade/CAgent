import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';
import { generateFakeGstin } from '@/lib/gst/gstin';

export interface RealDbEnv {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
}

export interface AuthenticatedTestUser {
  userId: string;
  email: string;
  client: SupabaseClient<Database>;
}

export interface RealDbFixtureContext {
  env: RealDbEnv;
  service: SupabaseClient<Database>;
  firmId: string;
  clientId: string;
  clientGstin: string;
  admin: AuthenticatedTestUser;
  crossFirmAdmin: AuthenticatedTestUser;
  crossFirmId: string;
  owner: AuthenticatedTestUser;
  createdUserIds: string[];
  createdFirmIds: string[];
}

/**
 * Probes local Supabase health with a strict 300ms timeout.
 * Returns null if local Supabase / Docker is offline or required keys are absent.
 * Never returns mock or fallback clients.
 */
export async function probeLocalSupabase(): Promise<RealDbEnv | null> {
  const url =
    process.env.SUPABASE_REALDB_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    'http://127.0.0.1:54321';
  const anonKey =
    process.env.SUPABASE_REALDB_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    '';
  const serviceRoleKey =
    process.env.SUPABASE_REALDB_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    '';

  if (!url || !anonKey || !serviceRoleKey) {
    return null;
  }

  // Only target local loopback endpoints for integration tests unless explicitly overridden
  const isLocalHost =
    url.startsWith('http://127.0.0.1') ||
    url.startsWith('http://localhost') ||
    Boolean(process.env.SUPABASE_REALDB_URL);
  if (!isLocalHost) {
    return null;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 300);

  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/`, {
      method: 'HEAD',
      headers: { apikey: anonKey },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok && res.status !== 401 && res.status !== 404) {
      return null;
    }
    return { url, anonKey, serviceRoleKey };
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

export function createServiceDbClient(env: RealDbEnv): SupabaseClient<Database> {
  return createClient<Database>(env.url, env.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function createAnonDbClient(env: RealDbEnv): SupabaseClient<Database> {
  return createClient<Database>(env.url, env.anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function createAuthenticatedTestUser(
  env: RealDbEnv,
  service: SupabaseClient<Database>,
  prefix: string
): Promise<AuthenticatedTestUser> {
  const unique = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `${unique}@example.invalid`;
  const password = `TestPass!${Math.random().toString(36).slice(2, 12)}`;

  const { data: created, error: createErr } = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });

  if (createErr || !created.user) {
    throw new Error(`Failed to create auth test user (${prefix}): ${createErr?.message}`);
  }

  const client = createAnonDbClient(env);
  const { error: signInErr } = await client.auth.signInWithPassword({
    email,
    password,
  });

  if (signInErr) {
    throw new Error(`Failed to sign in auth test user (${prefix}): ${signInErr.message}`);
  }

  return {
    userId: created.user.id,
    email,
    client,
  };
}

export async function setupTenancyFixture(
  env: RealDbEnv,
  tag: string
): Promise<RealDbFixtureContext> {
  const service = createServiceDbClient(env);
  const admin = await createAuthenticatedTestUser(env, service, `${tag}-admin`);
  const crossFirmAdmin = await createAuthenticatedTestUser(env, service, `${tag}-other`);
  const owner = await createAuthenticatedTestUser(env, service, `${tag}-owner`);

  const { data: firmId, error: firmErr } = await admin.client.rpc('create_firm_with_admin', {
    firm_name: `RealDB Firm ${tag}`,
  });
  if (firmErr || !firmId) {
    throw new Error(`create_firm_with_admin failed: ${firmErr?.message}`);
  }

  const { data: crossFirmId, error: crossErr } = await crossFirmAdmin.client.rpc(
    'create_firm_with_admin',
    { firm_name: `Cross Firm ${tag}` }
  );
  if (crossErr || !crossFirmId) {
    throw new Error(`cross create_firm_with_admin failed: ${crossErr?.message}`);
  }

  const clientGstin = generateFakeGstin('27');
  const { data: clientRow, error: clientErr } = await admin.client
    .from('clients')
    .insert({
      firm_id: firmId,
      legal_name: `RealDB Client ${tag}`,
      trade_name: `Client ${tag}`,
      gstin: clientGstin,
      state_code: clientGstin.slice(0, 2),
      scheme: 'regular',
    })
    .select('id')
    .single();

  if (clientErr || !clientRow) {
    throw new Error(`Failed to insert test client: ${clientErr?.message}`);
  }

  const { error: ownerAccessErr } = await service.from('client_access').insert({
    firm_id: firmId,
    client_id: clientRow.id,
    user_id: owner.userId,
    role: 'owner',
  });
  if (ownerAccessErr) {
    throw new Error(`Failed to grant owner client_access: ${ownerAccessErr.message}`);
  }

  return {
    env,
    service,
    firmId,
    clientId: clientRow.id,
    clientGstin,
    admin,
    crossFirmAdmin,
    crossFirmId,
    owner,
    createdUserIds: [admin.userId, crossFirmAdmin.userId, owner.userId],
    createdFirmIds: [firmId, crossFirmId],
  };
}

export async function teardownTenancyFixture(ctx: RealDbFixtureContext): Promise<void> {
  for (const firmId of ctx.createdFirmIds) {
    await ctx.service.from('firms').delete().eq('id', firmId);
  }
  for (const userId of ctx.createdUserIds) {
    await ctx.service.auth.admin.deleteUser(userId);
  }
}
