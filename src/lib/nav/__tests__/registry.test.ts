import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  FEATURE_REGISTRY,
  FeatureRegistryEntrySchema,
  findFeatureByRoute,
  getAllFeatures,
  groupedByWorkflow,
  prerequisitesMet,
  searchFeatures,
  visibleFor,
} from '../registry';

function collectAppRoutes(dir: string, segments: string[] = []): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const routes: string[] = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      // Skip route groups `(app)`, `(auth)`, `(portal)` from URL segments
      const isRouteGroup = entry.name.startsWith('(') && entry.name.endsWith(')');
      if (entry.name === 'api' || entry.name === '__tests__') continue;
      const nextSegments = isRouteGroup ? segments : [...segments, entry.name];
      routes.push(...collectAppRoutes(fullPath, nextSegments));
    } else if (entry.isFile() && entry.name === 'page.tsx') {
      const routePath = '/' + segments.join('/');
      routes.push(routePath === '/' ? '/' : routePath.replace(/\/+$/, ''));
    }
  }

  return routes;
}

describe('Feature Registry & Route Coverage', () => {
  it('validates every registry entry against Zod schema and en/hi/mr completeness', () => {
    expect(FEATURE_REGISTRY.length).toBeGreaterThan(10);

    const ids = new Set<string>();
    for (const entry of FEATURE_REGISTRY) {
      FeatureRegistryEntrySchema.parse(entry);
      expect(ids.has(entry.id)).toBe(false);
      ids.add(entry.id);

      expect(entry.labels.en.trim().length).toBeGreaterThan(0);
      expect(entry.labels.hi.trim().length).toBeGreaterThan(0);
      expect(entry.labels.mr.trim().length).toBeGreaterThan(0);
      expect(entry.whatItDoes.en.trim().length).toBeGreaterThan(0);
      expect(entry.whatItDoes.hi.trim().length).toBeGreaterThan(0);
      expect(entry.whatItDoes.mr.trim().length).toBeGreaterThan(0);
      expect(entry.whenToUse.en.trim().length).toBeGreaterThan(0);
      expect(entry.whenToUse.hi.trim().length).toBeGreaterThan(0);
      expect(entry.whenToUse.mr.trim().length).toBeGreaterThan(0);
    }
  });

  it('ROUTE-COVERAGE: fails if any page.tsx under src/app is not registered or explicitly hidden', () => {
    const appDir = path.resolve(process.cwd(), 'src/app');
    const diskRoutes = collectAppRoutes(appDir);
    const registeredRoutes = new Set(FEATURE_REGISTRY.flatMap((entry) => entry.routes));

    const unregistered = diskRoutes.filter((r) => !registeredRoutes.has(r));
    expect(
      unregistered,
      `Unregistered page routes found! Add them to FEATURE_REGISTRY in src/lib/nav/registry.ts: ${unregistered.join(', ')}`
    ).toEqual([]);
  });

  it('verifies every registered live route resolves back via findFeatureByRoute', () => {
    for (const entry of getAllFeatures()) {
      for (const route of entry.routes) {
        const concrete = route
          .replace('[id]', '11111111-1111-4111-8111-111111111111')
          .replace('[docId]', '22222222-2222-4222-8222-222222222222')
          .replace('[caseId]', '33333333-3333-4333-8333-333333333333');
        const matched = findFeatureByRoute(concrete);
        expect(matched?.id).toBe(entry.id);
      }
    }
  });

  it('enforces depth <= 3 clicks from home for every live feature', () => {
    const liveFeatures = getAllFeatures();
    for (const entry of liveFeatures) {
      expect(entry.minClicksFromHome).toBeLessThanOrEqual(3);
    }

    // Also verify every live feature is grouped in sidebar/portal nav for at least one role
    const adminGroupedIds = new Set(
      groupedByWorkflow('admin').flatMap((g) => g.items.map((i) => i.id))
    );
    const ownerGroupedIds = new Set(
      groupedByWorkflow('owner').flatMap((g) => g.items.map((i) => i.id))
    );

    for (const entry of liveFeatures) {
      const reachable = adminGroupedIds.has(entry.id) || ownerGroupedIds.has(entry.id);
      expect(reachable, `Feature ${entry.id} is not reachable in groupedByWorkflow`).toBe(true);
    }
  });

  it('enforces strict role-based visibility for intake, staff, admin, and owner', () => {
    const intakeIds = new Set(visibleFor('intake').map((f) => f.id));
    expect(intakeIds.has('intake-queue')).toBe(true);
    expect(intakeIds.has('all-features')).toBe(true);
    expect(intakeIds.has('gstr3b-prefiling')).toBe(false);
    expect(intakeIds.has('rules-registry')).toBe(false);

    const staffIds = new Set(visibleFor('staff').map((f) => f.id));
    expect(staffIds.has('eway-bill-prep')).toBe(true);
    expect(staffIds.has('gstr3b-prefiling')).toBe(true);
    expect(staffIds.has('outward-sales')).toBe(true);
    expect(staffIds.has('rules-registry')).toBe(false);

    const ownerItems = visibleFor('owner');
    expect(ownerItems.length).toBe(4);
    expect(ownerItems.every((f) => f.route.startsWith('/portal'))).toBe(true);
  });

  it('evaluates prerequisitesMet accurately for reconciliation and eway', () => {
    const missingRecon = prerequisitesMet('itc-reconciliation', {
      hasClient: true,
      gstr2bCount: 0,
      reviewedBillsCount: 0,
    });
    expect(missingRecon.met).toBe(false);
    expect(missingRecon.missing.map((m) => m.id)).toEqual([
      'req-2b-recon',
      'req-bills-recon',
    ]);

    const readyRecon = prerequisitesMet('itc-reconciliation', {
      hasClient: true,
      gstr2bCount: 1,
      reviewedBillsCount: 3,
    });
    expect(readyRecon.met).toBe(true);
    expect(readyRecon.missing).toEqual([]);
  });

  it('supports English, Hindi, and Marathi search keywords', () => {
    expect(searchFeatures('ई-वे', 'staff').some((f) => f.id === 'eway-bill-prep')).toBe(true);
    expect(searchFeatures('जुळवणी', 'staff').some((f) => f.id === 'itc-reconciliation')).toBe(true);
    expect(searchFeatures('pmt-06', 'staff').some((f) => f.id === 'gstr3b-prefiling')).toBe(true);
  });
});

// =============================================================================
// Tour content coverage
// =============================================================================

import { REGISTRY_VERSION } from '../registry';
import { isVersionNewer } from '@/lib/tour/machine';

describe('Tour content coverage', () => {
  const liveTourEntries = FEATURE_REGISTRY.filter(
    (entry) => entry.status === 'live' && typeof entry.tourOrder === 'number'
  );

  it.each(liveTourEntries.map((e) => [e.id, e] as [string, typeof e]))(
    'live entry "%s" has non-empty tourSummary (en/hi/mr), stepByStep (en/hi/mr), and anchorId',
    (_id, entry) => {
      expect(entry.tourSummary.en.trim().length).toBeGreaterThan(0);
      expect(entry.tourSummary.hi.trim().length).toBeGreaterThan(0);
      expect(entry.tourSummary.mr.trim().length).toBeGreaterThan(0);

      expect(entry.detail.stepByStep.en.length).toBeGreaterThan(0);
      expect(entry.detail.stepByStep.hi.length).toBeGreaterThan(0);
      expect(entry.detail.stepByStep.mr.length).toBeGreaterThan(0);
      for (const step of entry.detail.stepByStep.en) {
        expect(step.trim().length).toBeGreaterThan(0);
      }
      for (const step of entry.detail.stepByStep.hi) {
        expect(step.trim().length).toBeGreaterThan(0);
      }
      for (const step of entry.detail.stepByStep.mr) {
        expect(step.trim().length).toBeGreaterThan(0);
      }

      expect(entry.anchorId.trim().length).toBeGreaterThan(0);
    }
  );

  it('there are at least 10 live tour entries (guard against empty registry)', () => {
    expect(liveTourEntries.length).toBeGreaterThanOrEqual(10);
  });

  it('at least 2 CA stops have addedInVersion = 2026.11.29.2', () => {
    const caNewStops = visibleFor('admin').filter(
      (e) => e.addedInVersion === '2026.11.29.2'
    );
    expect(caNewStops.length).toBeGreaterThanOrEqual(2);
  });

  it('at least 2 Owner stops have addedInVersion = 2026.11.29.2', () => {
    const ownerNewStops = visibleFor('owner').filter(
      (e) => e.addedInVersion === '2026.11.29.2'
    );
    expect(ownerNewStops.length).toBeGreaterThanOrEqual(2);
  });

  it('CA new stops are detected by isVersionNewer vs 2026.11.29.1', () => {
    const caNewStops = visibleFor('admin').filter((e) =>
      isVersionNewer(e.addedInVersion, '2026.11.29.1')
    );
    expect(caNewStops.length).toBeGreaterThanOrEqual(2);
  });

  it('REGISTRY_VERSION is 2026.11.29.2', () => {
    expect(REGISTRY_VERSION).toBe('2026.11.29.2');
  });
});
