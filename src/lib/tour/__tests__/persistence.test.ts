import { describe, it, expect, vi, beforeEach } from 'vitest';
import { REGISTRY_VERSION } from '@/lib/nav/registry';
import { DEMO_FIRM_ID, DEMO_USER_ID } from '@/lib/auth/dev-mock';
import {
  buildDemoTourSeed,
  getDemoTourStoreRecord,
  getUserTourProgress,
  setDemoTourStoreRecord,
} from '../queries';
import { saveTourProgressAction } from '../actions';

const mockCheckIsDemoMode = vi.fn(() => true);
const mockGetSessionContext = vi.fn();

vi.mock('next/server', () => ({
  connection: vi.fn(async () => undefined),
}));

vi.mock('@/lib/env', () => ({
  checkIsDemoMode: () => mockCheckIsDemoMode(),
}));

vi.mock('@/lib/auth/session', () => ({
  getSessionContext: () => mockGetSessionContext(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: vi.fn(),
}));

describe('Tour Persistence, Demo Seeds & Resume Behavior', () => {
  beforeEach(() => {
    mockCheckIsDemoMode.mockReturnValue(true);
    mockGetSessionContext.mockResolvedValue({
      user: { id: 'tour-test-user-1', email: 'ca@example.com' },
      firm: { id: DEMO_FIRM_ID, name: 'Demo Firm', role: 'staff' },
      clients: [],
      home: '/app',
    });
  });

  it('builds accurate fresh, mid-tour (stop 4), and whats_new demo seeds', () => {
    const fresh = buildDemoTourSeed(DEMO_USER_ID, DEMO_FIRM_ID, 'staff', 'fresh');
    expect(fresh.status).toBe('not_started');
    expect(fresh.lastStepId).toBeNull();
    expect(fresh.registryVersionSeen).toBeNull();

    const midCa = buildDemoTourSeed('user-mid', DEMO_FIRM_ID, 'staff', 'mid');
    expect(midCa.status).toBe('in_progress');
    expect(midCa.lastStepId).toBe('bill-review');
    expect(midCa.registryVersionSeen).toBe('2026.11.29.1');

    const midOwner = buildDemoTourSeed('owner-mid', DEMO_FIRM_ID, 'owner', 'mid');
    expect(midOwner.status).toBe('in_progress');
    expect(midOwner.lastStepId).toBe('portal-bills');

    const whatsNew = buildDemoTourSeed('user-wn', DEMO_FIRM_ID, 'staff', 'whats_new');
    expect(whatsNew.status).toBe('completed');
    expect(whatsNew.registryVersionSeen).toBe('2026.11.29.1');
  });

  it('round-trips demo store records via setDemoTourStoreRecord and getDemoTourStoreRecord', () => {
    const record = buildDemoTourSeed('roundtrip-user', DEMO_FIRM_ID, 'staff', 'mid');
    setDemoTourStoreRecord(record);

    const fetched = getDemoTourStoreRecord('roundtrip-user', 'ca-onboarding');
    expect(fetched).not.toBeNull();
    expect(fetched?.lastStepId).toBe('bill-review');
    expect(fetched?.status).toBe('in_progress');
  });

  it('returns not_started for fresh user in getUserTourProgress', async () => {
    const progress = await getUserTourProgress({
      userId: 'brand-new-demo-user',
      firmId: DEMO_FIRM_ID,
      role: 'staff',
      demoPreset: 'fresh',
    });

    expect(progress.status).toBe('not_started');
    expect(progress.lastStepId).toBeNull();
    expect(progress.tourId).toBe('ca-onboarding');
  });

  it('persists skip, resume step, completion version, and remindLaterMinutes in saveTourProgressAction', async () => {
    // 1. Save in_progress at stop 4 (bill-review)
    const stepSave = await saveTourProgressAction({
      role: 'staff',
      status: 'in_progress',
      lastStepId: 'bill-review',
    });
    expect(stepSave.success).toBe(true);
    expect(stepSave.data?.lastStepId).toBe('bill-review');

    // 2. Skip preserves lastStepId so user resumes at exact stop
    const skipSave = await saveTourProgressAction({
      role: 'staff',
      status: 'skipped',
      lastStepId: 'bill-review',
    });
    expect(skipSave.success).toBe(true);
    expect(skipSave.data?.status).toBe('skipped');
    expect(skipSave.data?.lastStepId).toBe('bill-review');

    const loadedAfterSkip = await getUserTourProgress({
      userId: 'tour-test-user-1',
      firmId: DEMO_FIRM_ID,
      role: 'staff',
    });
    expect(loadedAfterSkip.status).toBe('skipped');
    expect(loadedAfterSkip.lastStepId).toBe('bill-review');

    // 3. Remind later sets remindAfter in the future
    const beforeMs = Date.now();
    const remindSave = await saveTourProgressAction({
      role: 'staff',
      status: 'not_started',
      lastStepId: null,
      remindLaterMinutes: 60 * 24,
    });
    expect(remindSave.success).toBe(true);
    expect(remindSave.data?.remindAfter).toBeTruthy();
    expect(Date.parse(remindSave.data!.remindAfter!)).toBeGreaterThan(beforeMs);

    // 4. Complete records REGISTRY_VERSION
    const completeSave = await saveTourProgressAction({
      role: 'staff',
      status: 'completed',
      lastStepId: 'time-trials',
    });
    expect(completeSave.success).toBe(true);
    expect(completeSave.data?.status).toBe('completed');
    expect(completeSave.data?.registryVersionSeen).toBe(REGISTRY_VERSION);
  });

  it('rejects unauthenticated or invalid payloads cleanly', async () => {
    const invalid = await saveTourProgressAction({
      // @ts-expect-error testing runtime Zod rejection
      role: 'invalid-role',
      status: 'in_progress',
    });
    expect(invalid.success).toBe(false);

    mockGetSessionContext.mockResolvedValueOnce(null);
    const unauth = await saveTourProgressAction({
      role: 'staff',
      status: 'in_progress',
    });
    expect(unauth.success).toBe(false);
    expect(unauth.error).toContain('Authentication required');
  });
});
