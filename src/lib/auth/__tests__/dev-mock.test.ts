import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

describe('Demo Mode & Mock Guards', () => {
  const originalEnv = { ...process.env };

  function setEnv(key: string, value?: string) {
    const envRecord = process.env as Record<string, string | undefined>;
    if (value === undefined) {
      delete envRecord[key];
    } else {
      envRecord[key] = value;
    }
  }

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.resetModules();
  });

  describe('isDemoMode Guard Evaluation', () => {
    it('is false in production even if NEXT_PUBLIC_DEMO_MODE is true', async () => {
      setEnv('NODE_ENV', 'production');
      setEnv('NEXT_PUBLIC_DEMO_MODE', 'true');

      const { isDemoMode, checkIsDemoMode, env } = await import('@/lib/env');

      expect(checkIsDemoMode()).toBe(false);
      expect(isDemoMode).toBe(false);
      expect(env.isDemoMode).toBe(false);
    });

    it('is false in production when NEXT_PUBLIC_DEMO_MODE is undefined or false', async () => {
      setEnv('NODE_ENV', 'production');
      setEnv('NEXT_PUBLIC_DEMO_MODE', undefined);

      const { isDemoMode, checkIsDemoMode, env } = await import('@/lib/env');

      expect(checkIsDemoMode()).toBe(false);
      expect(isDemoMode).toBe(false);
      expect(env.isDemoMode).toBe(false);

      setEnv('NEXT_PUBLIC_DEMO_MODE', 'false');
      expect(checkIsDemoMode()).toBe(false);
      expect(env.isDemoMode).toBe(false);
    });

    it('is false in development when NEXT_PUBLIC_DEMO_MODE is undefined or false', async () => {
      setEnv('NODE_ENV', 'development');
      setEnv('NEXT_PUBLIC_DEMO_MODE', undefined);

      const { isDemoMode, checkIsDemoMode, env } = await import('@/lib/env');

      expect(checkIsDemoMode()).toBe(false);
      expect(isDemoMode).toBe(false);
      expect(env.isDemoMode).toBe(false);

      setEnv('NEXT_PUBLIC_DEMO_MODE', 'false');
      expect(checkIsDemoMode()).toBe(false);
      expect(env.isDemoMode).toBe(false);

      setEnv('NEXT_PUBLIC_DEMO_MODE', '');
      expect(checkIsDemoMode()).toBe(false);
      expect(env.isDemoMode).toBe(false);
    });

    it('is false in test when NEXT_PUBLIC_DEMO_MODE is undefined or false', async () => {
      setEnv('NODE_ENV', 'test');
      setEnv('NEXT_PUBLIC_DEMO_MODE', undefined);

      const { isDemoMode, checkIsDemoMode, env } = await import('@/lib/env');

      expect(checkIsDemoMode()).toBe(false);
      expect(isDemoMode).toBe(false);
      expect(env.isDemoMode).toBe(false);
    });

    it('does NOT activate merely because Supabase URL is 127.0.0.1 or placeholder or missing', async () => {
      setEnv('NODE_ENV', 'development');
      setEnv('NEXT_PUBLIC_DEMO_MODE', undefined);
      setEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');

      const { isDemoMode, checkIsDemoMode, env } = await import('@/lib/env');

      expect(checkIsDemoMode()).toBe(false);
      expect(isDemoMode).toBe(false);
      expect(env.isDemoMode).toBe(false);

      setEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://placeholder-project.supabase.co');
      expect(checkIsDemoMode()).toBe(false);
      expect(env.isDemoMode).toBe(false);

      setEnv('NEXT_PUBLIC_SUPABASE_URL', undefined);
      expect(checkIsDemoMode()).toBe(false);
      expect(env.isDemoMode).toBe(false);
    });

    it('is true ONLY when NODE_ENV is not production AND NEXT_PUBLIC_DEMO_MODE is "true"', async () => {
      // In development
      setEnv('NODE_ENV', 'development');
      setEnv('NEXT_PUBLIC_DEMO_MODE', 'true');

      const { isDemoMode: devDemo, checkIsDemoMode: checkDev, env: envDev } = await import('@/lib/env');

      expect(checkDev()).toBe(true);
      expect(devDemo).toBe(true);
      expect(envDev.isDemoMode).toBe(true);

      vi.resetModules();

      // In test
      setEnv('NODE_ENV', 'test');
      setEnv('NEXT_PUBLIC_DEMO_MODE', 'true');

      const { isDemoMode: testDemo, checkIsDemoMode: checkTest, env: envTest } = await import('@/lib/env');

      expect(checkTest()).toBe(true);
      expect(testDemo).toBe(true);
      expect(envTest.isDemoMode).toBe(true);
    });
  });

  describe('dev-mock Access Protection', () => {
    it('throws when accessing mock data or session if demo mode is disabled', async () => {
      setEnv('NODE_ENV', 'development');
      setEnv('NEXT_PUBLIC_DEMO_MODE', undefined);

      const {
        DEV_MOCK_SESSION,
        RAW_DEV_CLIENTS,
        getDevClientListItems,
        queryDevClients,
        getDevClientById,
        getDevRawClientById,
        assertDemoMode,
      } = await import('../dev-mock');

      expect(() => assertDemoMode()).toThrow(
        /Demo mode is not enabled\. Mock session and dev data cannot be supplied\./
      );

      expect(() => DEV_MOCK_SESSION.user).toThrow(
        /Demo mode is not enabled\. Mock session and dev data cannot be supplied\./
      );

      expect(() => RAW_DEV_CLIENTS[0]).toThrow(
        /Demo mode is not enabled\. Mock session and dev data cannot be supplied\./
      );

      expect(() => getDevClientListItems()).toThrow(
        /Demo mode is not enabled\. Mock session and dev data cannot be supplied\./
      );

      expect(() => queryDevClients()).toThrow(
        /Demo mode is not enabled\. Mock session and dev data cannot be supplied\./
      );

      expect(() => getDevClientById('c1000000-0000-4000-a000-000000000001')).toThrow(
        /Demo mode is not enabled\. Mock session and dev data cannot be supplied\./
      );

      expect(() => getDevRawClientById('c1000000-0000-4000-a000-000000000001')).toThrow(
        /Demo mode is not enabled\. Mock session and dev data cannot be supplied\./
      );
    });

    it('throws in production even if NEXT_PUBLIC_DEMO_MODE is set to true', async () => {
      setEnv('NODE_ENV', 'production');
      setEnv('NEXT_PUBLIC_DEMO_MODE', 'true');

      const {
        DEV_MOCK_SESSION,
        getDevClientListItems,
        queryDevClients,
        assertDemoMode,
      } = await import('../dev-mock');

      expect(() => assertDemoMode()).toThrow(
        /Demo mode is not enabled\. Mock session and dev data cannot be supplied\./
      );
      expect(() => DEV_MOCK_SESSION.user).toThrow();
      expect(() => getDevClientListItems()).toThrow();
      expect(() => queryDevClients()).toThrow();
    });

    it('successfully provides mock data when demo mode is explicitly enabled', async () => {
      setEnv('NODE_ENV', 'development');
      setEnv('NEXT_PUBLIC_DEMO_MODE', 'true');

      const {
        DEV_MOCK_SESSION,
        RAW_DEV_CLIENTS,
        getDevClientListItems,
        queryDevClients,
        getDevClientById,
        getDevRawClientById,
        assertDemoMode,
      } = await import('../dev-mock');

      expect(() => assertDemoMode()).not.toThrow();

      // Session context
      expect(DEV_MOCK_SESSION.user.email).toBe('ca.demo@gstsaathi.in');
      expect(DEV_MOCK_SESSION.firm?.name).toContain('[Demo]');
      expect(DEV_MOCK_SESSION.clients).toHaveLength(12);
      expect(DEV_MOCK_SESSION.clients.map((c) => c.id)).toEqual(
        RAW_DEV_CLIENTS.map((c) => c.id)
      );

      // Raw clients list
      expect(RAW_DEV_CLIENTS.length).toBe(12);

      // Client list items
      const items = getDevClientListItems();
      expect(items.length).toBe(12);
      expect(items[0].names.trade_name).toBe('Sharma General Stores');

      // Query dev clients
      const paged = queryDevClients({ scheme: 'composition' });
      expect(paged.totalCount).toBeGreaterThan(0);
      expect(paged.items.every((c) => c.scheme === 'composition')).toBe(true);

      // Single client lookup
      const client = getDevClientById('c1000000-0000-4000-a000-000000000001');
      expect(client).not.toBeNull();
      expect(client?.names.trade_name).toBe('Sharma General Stores');

      const rawClient = getDevRawClientById('c1000000-0000-4000-a000-000000000001');
      expect(rawClient).not.toBeNull();
      expect(rawClient?.trade_name).toBe('Sharma General Stores');
    });
  });
});
