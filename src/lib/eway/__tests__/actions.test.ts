import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockRequireFirmRole = vi.fn();
const mockRequireClientAccess = vi.fn();
const mockCheckIsDemoMode = vi.fn(() => true);

vi.mock('next/server', () => ({
  connection: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

vi.mock('@/lib/auth/roles', () => ({
  requireFirmRole: (...args: unknown[]) => mockRequireFirmRole(...args),
  requireClientAccess: (...args: unknown[]) => mockRequireClientAccess(...args),
}));

vi.mock('@/lib/env', () => ({
  checkIsDemoMode: () => mockCheckIsDemoMode(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: vi.fn().mockRejectedValue(new Error('Offline in unit test')),
}));

import {
  createEwayBillAction,
  updateEwayPartAAction,
  updateEwayPartBAction,
  markEwayGeneratedAction,
  recordEwayExtensionAction,
  cancelEwayBillAction,
  recordBulkExportAction,
} from '../actions';
import {
  clearDemoEwayStore,
  getEwayBillById,
  listEwayBillsForClient,
  listExpiringEwayBillsForFirm,
} from '../queries';
import { calculateEwayValidity } from '../validity';

const FIRM_ID = '11111111-1111-4111-8111-111111111111';
const CLIENT_ID = 'c1000000-0000-4000-a000-000000000001';
const USER_ID = '00000000-0000-4000-8000-000000000001';
const CLIENT_OWNER_ID = '00000000-0000-4000-8000-000000000099';

function setStaffSession() {
  const session = {
    user: { id: USER_ID },
    firm: { id: FIRM_ID, name: 'Test CA Firm', role: 'staff' as const },
    clients: [{ id: CLIENT_ID, name: 'Test Client', role: 'staff' as const }],
    home: '/app',
  };
  mockRequireFirmRole.mockResolvedValue(session);
  mockRequireClientAccess.mockResolvedValue({
    ...session,
    currentClient: session.clients[0],
  });
}

describe('E-Way Bill Server Actions & Data Layer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearDemoEwayStore();
    mockCheckIsDemoMode.mockReturnValue(true);
    setStaffSession();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('creates an E-Way Bill and records a created audit event', async () => {
    const res = await createEwayBillAction({
      clientId: CLIENT_ID,
      partA: {
        docNo: 'INV/2026/101',
        docDate: '2026-11-29',
        totalValuePaise: 6000000,
        totInvValuePaise: 7080000,
      },
      distanceKm: 150,
    });

    expect(res.success).toBe(true);
    expect(res.data).toBeDefined();
    expect(res.data?.status).toBe('draft');
    expect(res.data?.version).toBe(1);

    const fetched = await getEwayBillById(res.data!.id);
    expect(fetched).not.toBeNull();
    expect(fetched?.bill.id).toBe(res.data!.id);
    expect(fetched?.events).toHaveLength(1);
    expect(fetched?.events[0]?.eventType).toBe('created');
    expect(fetched?.events[0]?.toStatus).toBe('draft');

    const clientBills = await listEwayBillsForClient(CLIENT_ID);
    expect(clientBills).toHaveLength(1);
  });

  it('enforces optimistic version locking on Part A and Part B updates', async () => {
    const created = await createEwayBillAction({
      clientId: CLIENT_ID,
      partA: { docNo: 'INV/2026/102' },
    });
    const billId = created.data!.id;

    // First update succeeds (version 1 -> 2)
    const partARes = await updateEwayPartAAction({
      ewayBillId: billId,
      partA: { fromPlace: 'Pune', toPlace: 'Mumbai' },
      expectedVersion: 1,
    });
    expect(partARes.success).toBe(true);
    expect(partARes.data?.version).toBe(2);

    // Stale version 1 fails with conflict
    const staleRes = await updateEwayPartAAction({
      ewayBillId: billId,
      partA: { fromPlace: 'Nashik' },
      expectedVersion: 1,
    });
    expect(staleRes.success).toBe(false);
    expect(staleRes.conflict).toBe(true);

    // Part B update with correct version 2 succeeds (version 2 -> 3, status -> ready)
    const partBRes = await updateEwayPartBAction({
      ewayBillId: billId,
      partB: {
        transMode: 1,
        transDistanceKm: 180,
        vehicleNo: 'MH12AB1234',
        vehicleType: 'R',
      },
      expectedVersion: 2,
    });
    expect(partBRes.success).toBe(true);
    expect(partBRes.data?.version).toBe(3);
    expect(partBRes.data?.status).toBe('ready');
    expect(partBRes.data?.distanceKm).toBe(180);

    // Stale version 2 on Part B fails with conflict
    const stalePartB = await updateEwayPartBAction({
      ewayBillId: billId,
      partB: { vehicleNo: 'MH12CD9999' },
      expectedVersion: 2,
    });
    expect(stalePartB.success).toBe(false);
    expect(stalePartB.conflict).toBe(true);
  });

  it('allows client_owner to update Part B while blocking intake role', async () => {
    const created = await createEwayBillAction({
      clientId: CLIENT_ID,
      partA: { docNo: 'INV/2026/103' },
    });
    const billId = created.data!.id;

    // Client owner (no firm membership)
    mockRequireClientAccess.mockResolvedValueOnce({
      user: { id: CLIENT_OWNER_ID },
      firm: null,
      clients: [{ id: CLIENT_ID, name: 'Test Client', role: 'owner' }],
      home: '/portal',
      currentClient: { id: CLIENT_ID, name: 'Test Client', role: 'owner' },
    });

    const ownerUpdate = await updateEwayPartBAction({
      ewayBillId: billId,
      partB: { transDistanceKm: 90, vehicleNo: 'MH14XY5678' },
      expectedVersion: 1,
    });
    expect(ownerUpdate.success).toBe(true);
    expect(ownerUpdate.data?.status).toBe('ready');

    // Intake role is strictly blocked
    mockRequireClientAccess.mockResolvedValueOnce({
      user: { id: USER_ID },
      firm: { id: FIRM_ID, name: 'Test CA Firm', role: 'intake' },
      clients: [],
      home: '/app/intake',
      currentClient: { id: CLIENT_ID, name: 'Test Client', role: 'staff' },
    });

    const intakeUpdate = await updateEwayPartBAction({
      ewayBillId: billId,
      partB: { vehicleNo: 'MH14ZZ0000' },
      expectedVersion: 2,
    });
    expect(intakeUpdate.success).toBe(false);
    expect(intakeUpdate.error).toMatch(/intake/i);
  });

  it('validates 12-digit EWB number and computes valid_until on markEwayGeneratedAction', async () => {
    const created = await createEwayBillAction({
      clientId: CLIENT_ID,
      partA: { docNo: 'INV/2026/104' },
      partB: { transDistanceKm: 350, vehicleNo: 'MH12EF1111', vehicleType: 'R' },
      distanceKm: 350,
    });
    const billId = created.data!.id;

    // Invalid 11-digit EWB number
    const badShort = await markEwayGeneratedAction({
      ewayBillId: billId,
      ewbNumber: '12345678901',
      generatedAtIso: '2026-11-29T08:00:00.000Z',
      expectedVersion: 1,
    });
    expect(badShort.success).toBe(false);
    expect(badShort.error).toMatch(/12 digits/i);

    // Invalid non-numeric EWB number
    const badChars = await markEwayGeneratedAction({
      ewayBillId: billId,
      ewbNumber: '12345678901A',
      generatedAtIso: '2026-11-29T08:00:00.000Z',
      expectedVersion: 1,
    });
    expect(badChars.success).toBe(false);

    // Valid 12-digit EWB number
    const generatedAtIso = '2026-11-29T08:00:00.000Z';
    const expectedValidity = calculateEwayValidity({
      generatedAt: generatedAtIso,
      distanceKm: 350,
      vehicleType: 'R',
    });

    const genRes = await markEwayGeneratedAction({
      ewayBillId: billId,
      ewbNumber: '123456789012',
      generatedAtIso,
      expectedVersion: 1,
    });

    expect(genRes.success).toBe(true);
    expect(genRes.data?.status).toBe('generated');
    expect(genRes.data?.ewbNumber).toBe('123456789012');
    expect(genRes.data?.validUntil).toBe(expectedValidity.validUntilIso);
    expect(genRes.data?.version).toBe(2);

    const expiring = await listExpiringEwayBillsForFirm(FIRM_ID);
    expect(expiring).toHaveLength(1);
    expect(expiring[0]?.id).toBe(billId);
  });

  it('enforces the 8h before / 8h after extension window and logs extended event', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-29T06:00:00.000Z'));

    const created = await createEwayBillAction({
      clientId: CLIENT_ID,
      partA: { docNo: 'INV/2026/105' },
      partB: { transDistanceKm: 120, vehicleNo: 'MH12GH2222', vehicleType: 'R' },
      distanceKm: 120,
    });
    const billId = created.data!.id;

    const genRes = await markEwayGeneratedAction({
      ewayBillId: billId,
      ewbNumber: '987654321098',
      generatedAtIso: '2026-11-29T06:00:00.000Z',
      expectedVersion: 1,
    });
    const validUntilMs = new Date(genRes.data!.validUntil!).getTime();

    // 12 hours before expiry -> too early
    vi.setSystemTime(new Date(validUntilMs - 12 * 3_600_000));
    const tooEarly = await recordEwayExtensionAction({
      ewayBillId: billId,
      reason: 'Highway traffic delay',
      expectedVersion: 2,
    });
    expect(tooEarly.success).toBe(false);
    expect(tooEarly.error).toMatch(/not open yet/i);

    // 10 hours after expiry -> closed
    vi.setSystemTime(new Date(validUntilMs + 10 * 3_600_000));
    const tooLate = await recordEwayExtensionAction({
      ewayBillId: billId,
      reason: 'Late arrival',
      expectedVersion: 2,
    });
    expect(tooLate.success).toBe(false);
    expect(tooLate.error).toMatch(/closed/i);

    // 2 hours before expiry -> open!
    vi.setSystemTime(new Date(validUntilMs - 2 * 3_600_000));
    const extended = await recordEwayExtensionAction({
      ewayBillId: billId,
      distanceKm: 250,
      reason: 'Vehicle breakdown near Nashik',
      expectedVersion: 2,
    });
    expect(extended.success).toBe(true);
    expect(extended.data?.extensionCount).toBe(1);
    expect(extended.data?.version).toBe(3);
    expect(extended.data?.distanceKm).toBe(250);

    // Cancel and bulk export audit events
    const bulkRes = await recordBulkExportAction({ ewayBillIds: [billId] });
    expect(bulkRes.success).toBe(true);
    expect(bulkRes.data?.exportedCount).toBe(1);

    const cancelRes = await cancelEwayBillAction({
      ewayBillId: billId,
      reason: 'Order cancelled by buyer',
      expectedVersion: 3,
    });
    expect(cancelRes.success).toBe(true);
    expect(cancelRes.data?.status).toBe('cancelled');
    expect(cancelRes.data?.version).toBe(4);

    const withEvents = await getEwayBillById(billId);
    const eventTypes = withEvents?.events.map((e) => e.eventType) ?? [];
    expect(eventTypes).toContain('created');
    expect(eventTypes).toContain('generated');
    expect(eventTypes).toContain('extended');
    expect(eventTypes).toContain('bulk_exported');
    expect(eventTypes).toContain('cancelled');
  });
});
