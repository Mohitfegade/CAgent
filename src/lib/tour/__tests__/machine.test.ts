import { describe, it, expect } from 'vitest';
import { REGISTRY_VERSION } from '@/lib/nav/registry';
import {
  buildTourStopsForRole,
  cancelSkip,
  closeDetailDrawer,
  completeTour,
  confirmSkip,
  createTourState,
  getCurrentStop,
  getTourIdForRole,
  isVersionNewer,
  nextStop,
  openDetailDrawer,
  prevStop,
  requestSkip,
  resumeTour,
  skipToFeature,
} from '../machine';

describe('Interactive App Tour State Machine & Role Stop Builders', () => {
  it('builds exact workflow-ordered stop counts per role and isolates intake/owner', () => {
    const adminStops = buildTourStopsForRole({ role: 'admin', mode: 'full' });
    const staffStops = buildTourStopsForRole({ role: 'staff', mode: 'full' });
    const ownerStops = buildTourStopsForRole({ role: 'owner', mode: 'full' });
    const intakeStops = buildTourStopsForRole({ role: 'intake', mode: 'full' });

    expect(adminStops).toHaveLength(16);
    expect(staffStops).toHaveLength(15);
    expect(ownerStops).toHaveLength(4);
    expect(intakeStops).toHaveLength(2);

    // Stops strictly sorted by tourOrder ascending
    for (let i = 1; i < adminStops.length; i++) {
      expect(adminStops[i].tourOrder).toBeGreaterThanOrEqual(adminStops[i - 1].tourOrder);
    }

    // Strict role isolation: intake MUST NEVER see financial/regulatory screens
    const intakeIds = new Set(intakeStops.map((s) => s.id));
    expect(intakeIds).toEqual(new Set(['intake-queue', 'all-features']));
    expect(intakeIds.has('gstr3b-prefiling')).toBe(false);
    expect(intakeIds.has('itc-reconciliation')).toBe(false);
    expect(intakeIds.has('eway-bill-prep')).toBe(false);
    expect(intakeIds.has('bill-review')).toBe(false);
    expect(intakeIds.has('rules-registry')).toBe(false);

    // Owner stops stay strictly inside /portal
    expect(ownerStops.every((s) => s.route.startsWith('/portal'))).toBe(true);
  });

  it('compares dotted version strings accurately via isVersionNewer', () => {
    expect(isVersionNewer('2026.11.29.2', '2026.11.29.1')).toBe(true);
    expect(isVersionNewer('2026.12.0.0', '2026.11.29.9')).toBe(true);
    expect(isVersionNewer('2026.11.29.1', '2026.11.29.1')).toBe(false);
    expect(isVersionNewer('2026.11.29.0', '2026.11.29.1')).toBe(false);
    expect(isVersionNewer('2026.11.29.2', null)).toBe(false);
    expect(isVersionNewer('2026.11.29.2', undefined)).toBe(false);
  });

  it('builds Whats New mini-tour (1-3 stops) only for features newer than registryVersionSeen', () => {
    const caWhatsNew = buildTourStopsForRole({
      role: 'staff',
      mode: 'whats_new',
      registryVersionSeen: '2026.11.29.1',
    });
    expect(caWhatsNew.length).toBeGreaterThanOrEqual(1);
    expect(caWhatsNew.length).toBeLessThanOrEqual(3);
    expect(caWhatsNew.map((s) => s.id)).toEqual(['eway-bill-prep', 'gstr3b-prefiling']);

    const ownerWhatsNew = buildTourStopsForRole({
      role: 'owner',
      mode: 'whats_new',
      registryVersionSeen: '2026.11.29.1',
    });
    expect(ownerWhatsNew.map((s) => s.id)).toEqual(['portal-tax-summary', 'portal-eway']);

    // Already up to date -> 0 stops
    expect(
      buildTourStopsForRole({
        role: 'staff',
        mode: 'whats_new',
        registryVersionSeen: REGISTRY_VERSION,
      })
    ).toEqual([]);

    // No baseline seen (brand new user gets full tour, not whats_new) -> 0 stops
    expect(
      buildTourStopsForRole({
        role: 'staff',
        mode: 'whats_new',
        registryVersionSeen: null,
      })
    ).toEqual([]);
  });

  it('returns canonical role and mode tour IDs', () => {
    expect(getTourIdForRole('admin')).toBe('ca-onboarding');
    expect(getTourIdForRole('staff')).toBe('ca-onboarding');
    expect(getTourIdForRole('owner')).toBe('owner-onboarding');
    expect(getTourIdForRole('intake')).toBe('intake-onboarding');
    expect(getTourIdForRole('staff', 'whats_new')).toBe('whats-new-staff');
  });

  it('advances, goes back, skips to feature, opens/closes detail drawer, and completes cleanly', () => {
    let state = createTourState({ role: 'owner', status: 'in_progress' });
    expect(state.currentIndex).toBe(0);
    expect(getCurrentStop(state)?.id).toBe('portal-home');

    // Back at index 0 stays at 0
    state = prevStop(state);
    expect(state.currentIndex).toBe(0);

    // Advance next
    state = nextStop(state);
    expect(state.currentIndex).toBe(1);
    expect(getCurrentStop(state)?.id).toBe('portal-bills');

    // Detail drawer preserves currentIndex on close
    state = openDetailDrawer(state);
    expect(state.detailOpen).toBe(true);
    expect(getCurrentStop(state)?.id).toBe('portal-bills');
    state = closeDetailDrawer(state);
    expect(state.detailOpen).toBe(false);
    expect(state.currentIndex).toBe(1);

    // Skip to specific feature
    state = skipToFeature(state, 'portal-eway');
    expect(state.currentIndex).toBe(3);
    expect(getCurrentStop(state)?.id).toBe('portal-eway');

    // Non-existent feature leaves state unchanged
    const unchanged = skipToFeature(state, 'gstr3b-prefiling');
    expect(unchanged.currentIndex).toBe(3);

    // Next on last stop marks completed
    state = nextStop(state);
    expect(state.status).toBe('completed');

    // Explicit completeTour works at any stop
    const mid = createTourState({ role: 'staff', initialStepId: 'bill-review' });
    expect(completeTour(mid).status).toBe('completed');
  });

  it('supports resumeTour from paused or skipped stepId', () => {
    const resumedMid = resumeTour('staff', {
      status: 'in_progress',
      lastStepId: 'bill-review',
      registryVersionSeen: '2026.11.29.1',
    });
    expect(resumedMid.status).toBe('in_progress');
    expect(resumedMid.currentIndex).toBe(3); // Stop 4 of 15
    expect(getCurrentStop(resumedMid)?.id).toBe('bill-review');

    const resumedAfterSkip = resumeTour('owner', {
      status: 'skipped',
      lastStepId: 'portal-tax-summary',
      registryVersionSeen: '2026.11.29.1',
    });
    expect(resumedAfterSkip.status).toBe('in_progress');
    expect(getCurrentStop(resumedAfterSkip)?.id).toBe('portal-tax-summary');
  });

  it('handles light skip confirmation workflow (requestSkip -> cancelSkip / confirmSkip)', () => {
    let state = createTourState({ role: 'staff', initialStepId: 'bill-review' });
    state = requestSkip(state);
    expect(state.confirmingSkip).toBe(true);
    expect(state.status).toBe('in_progress');

    state = cancelSkip(state);
    expect(state.confirmingSkip).toBe(false);
    expect(state.status).toBe('in_progress');

    state = requestSkip(state);
    state = confirmSkip(state);
    expect(state.confirmingSkip).toBe(false);
    expect(state.status).toBe('skipped');
    expect(state.showSkipHint).toBe(true);
  });
});
