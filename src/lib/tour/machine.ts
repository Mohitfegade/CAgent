import {
  REGISTRY_VERSION,
  visibleFor,
  type FeatureRegistryEntry,
  type FeatureRole,
} from '@/lib/nav/registry';

export type TourProgressStatus =
  | 'not_started'
  | 'in_progress'
  | 'completed'
  | 'skipped';

export type TourMode = 'full' | 'whats_new';

export interface TourProgressRecord {
  userId: string;
  firmId: string | null;
  tourId: string;
  role: FeatureRole;
  status: TourProgressStatus;
  lastStepId: string | null;
  registryVersionSeen: string | null;
  remindAfter: string | null;
  updatedAt: string;
}

export interface TourMachineState {
  tourId: string;
  role: FeatureRole;
  mode: TourMode;
  stops: FeatureRegistryEntry[];
  currentIndex: number;
  status: TourProgressStatus;
  confirmingSkip: boolean;
  detailOpen: boolean;
  showSkipHint: boolean;
  registryVersion: string;
}

export function getTourIdForRole(role: FeatureRole, mode: TourMode = 'full'): string {
  if (mode === 'whats_new') return `whats-new-${role}`;
  if (role === 'owner') return 'owner-onboarding';
  if (role === 'intake') return 'intake-onboarding';
  return 'ca-onboarding';
}

/**
 * Compares dotted version strings (e.g. '2026.11.29.2' > '2026.11.29.1').
 */
export function isVersionNewer(candidate: string, baseline: string | null | undefined): boolean {
  if (!baseline) return false;
  const a = candidate.split('.').map((n) => parseInt(n, 10) || 0);
  const b = baseline.split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av !== bv) return av > bv;
  }
  return false;
}

/**
 * Builds ordered tour stops for a role.
 * - `intake` strictly receives ONLY intake-allowed stops (never financial screens).
 * - `owner` receives the 4 plain-language Shop Owner Portal stops.
 * - `admin` / `staff` receive workflow-ordered CA stops (`tourOrder`).
 * - `mode === 'whats_new'` filters strictly to features added after `registryVersionSeen`.
 */
export function buildTourStopsForRole(params: {
  role: FeatureRole;
  mode?: TourMode;
  registryVersionSeen?: string | null;
}): FeatureRegistryEntry[] {
  const mode = params.mode ?? 'full';
  const roleItems = visibleFor(params.role).sort((a, b) => a.tourOrder - b.tourOrder);

  if (mode === 'whats_new') {
    if (!params.registryVersionSeen) return [];
    return roleItems
      .filter((item) => isVersionNewer(item.addedInVersion, params.registryVersionSeen))
      .slice(0, 3);
  }

  return roleItems;
}

export function createTourState(params: {
  role: FeatureRole;
  mode?: TourMode;
  registryVersionSeen?: string | null;
  initialStepId?: string | null;
  status?: TourProgressStatus;
}): TourMachineState {
  const mode = params.mode ?? 'full';
  const stops = buildTourStopsForRole({
    role: params.role,
    mode,
    registryVersionSeen: params.registryVersionSeen,
  });

  let startIndex = 0;
  if (params.initialStepId) {
    const found = stops.findIndex((s) => s.id === params.initialStepId);
    if (found >= 0) startIndex = found;
  }

  return {
    tourId: getTourIdForRole(params.role, mode),
    role: params.role,
    mode,
    stops,
    currentIndex: startIndex,
    status: params.status ?? (stops.length > 0 ? 'in_progress' : 'completed'),
    confirmingSkip: false,
    detailOpen: false,
    showSkipHint: false,
    registryVersion: REGISTRY_VERSION,
  };
}

export function getCurrentStop(state: TourMachineState): FeatureRegistryEntry | null {
  return state.stops[state.currentIndex] ?? null;
}

export function nextStop(state: TourMachineState): TourMachineState {
  if (state.stops.length === 0) return { ...state, status: 'completed' };
  if (state.currentIndex + 1 >= state.stops.length) {
    return {
      ...state,
      status: 'completed',
      confirmingSkip: false,
      detailOpen: false,
    };
  }
  return {
    ...state,
    currentIndex: state.currentIndex + 1,
    status: 'in_progress',
    confirmingSkip: false,
    detailOpen: false,
  };
}

export function prevStop(state: TourMachineState): TourMachineState {
  if (state.stops.length === 0) return state;
  return {
    ...state,
    currentIndex: Math.max(0, state.currentIndex - 1),
    status: 'in_progress',
    confirmingSkip: false,
    detailOpen: false,
  };
}

export function skipToFeature(
  state: TourMachineState,
  featureId: string
): TourMachineState {
  const idx = state.stops.findIndex((s) => s.id === featureId);
  if (idx < 0) return state;
  return {
    ...state,
    currentIndex: idx,
    status: 'in_progress',
    confirmingSkip: false,
    detailOpen: false,
  };
}

export function requestSkip(state: TourMachineState): TourMachineState {
  return { ...state, confirmingSkip: true };
}

export function cancelSkip(state: TourMachineState): TourMachineState {
  return { ...state, confirmingSkip: false };
}

export function confirmSkip(state: TourMachineState): TourMachineState {
  return {
    ...state,
    status: 'skipped',
    confirmingSkip: false,
    detailOpen: false,
    showSkipHint: true,
  };
}

export function completeTour(state: TourMachineState): TourMachineState {
  return {
    ...state,
    status: 'completed',
    confirmingSkip: false,
    detailOpen: false,
  };
}

export function resumeTour(
  role: FeatureRole,
  progress: Pick<TourProgressRecord, 'lastStepId' | 'status' | 'registryVersionSeen'> | null
): TourMachineState {
  return createTourState({
    role,
    mode: 'full',
    initialStepId: progress?.lastStepId ?? null,
    status:
      progress?.status === 'completed' || progress?.status === 'skipped'
        ? 'in_progress'
        : progress?.status ?? 'in_progress',
    registryVersionSeen: progress?.registryVersionSeen ?? null,
  });
}

export function openDetailDrawer(state: TourMachineState): TourMachineState {
  return { ...state, detailOpen: true, confirmingSkip: false };
}

export function closeDetailDrawer(state: TourMachineState): TourMachineState {
  return { ...state, detailOpen: false };
}
