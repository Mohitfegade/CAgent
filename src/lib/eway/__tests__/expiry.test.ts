import { describe, it, expect } from 'vitest';
import {
  classifyEwayExpiry,
  toEwayCalendarItems,
  summarizeCockpitEwayAlerts,
  type EwayExpiryBillInput,
} from '../expiry';
import { getEwayRulesConfig } from '../rules';

const BASE_NOW = new Date('2026-11-29T12:00:00.000Z');

function makeBill(overrides: Partial<EwayExpiryBillInput> = {}): EwayExpiryBillInput {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    clientId: '00000000-0000-4000-8000-000000000010',
    status: 'generated',
    validUntil: new Date(BASE_NOW.getTime() + 12 * 60 * 60 * 1000).toISOString(),
    ewbNumber: '123456789012',
    distanceKm: 250,
    partA: {
      docNo: 'INV-2026-001',
      fromTrdName: 'Alpha Traders',
      userGstin: '27ABCDE1234F1Z5',
      fromStateCode: 27,
      toStateCode: 27,
    },
    partB: {
      vehicleNo: 'MH12AB1234',
      transDistanceKm: 250,
    },
    clientName: 'Alpha Traders',
    clientGstin: '27ABCDE1234F1Z5',
    ...overrides,
  };
}

describe('classifyEwayExpiry', () => {
  const afterExpiryHours = getEwayRulesConfig().rules.extension_window.after_expiry_hours;

  it('returns active when more than 6 hours remain', () => {
    const bill = makeBill({
      validUntil: new Date(BASE_NOW.getTime() + (6 * 60 + 1) * 60 * 1000).toISOString(),
    });
    expect(classifyEwayExpiry(bill, BASE_NOW)).toBe('active');
  });

  it('returns expiring_soon when within 6 hours of expiry (including exact 6h boundary)', () => {
    const exact6h = makeBill({
      validUntil: new Date(BASE_NOW.getTime() + 6 * 60 * 60 * 1000).toISOString(),
    });
    const oneMinLeft = makeBill({
      validUntil: new Date(BASE_NOW.getTime() + 60 * 1000).toISOString(),
    });
    expect(classifyEwayExpiry(exact6h, BASE_NOW)).toBe('expiring_soon');
    expect(classifyEwayExpiry(oneMinLeft, BASE_NOW)).toBe('expiring_soon');
  });

  it('returns expired_extensible when expired within the configured extension window', () => {
    const justExpired = makeBill({
      status: 'expired',
      validUntil: new Date(BASE_NOW.getTime() - 60 * 1000).toISOString(),
    });
    const atBoundary = makeBill({
      status: 'generated',
      validUntil: new Date(BASE_NOW.getTime() - afterExpiryHours * 60 * 60 * 1000).toISOString(),
    });
    expect(classifyEwayExpiry(justExpired, BASE_NOW)).toBe('expired_extensible');
    expect(classifyEwayExpiry(atBoundary, BASE_NOW)).toBe('expired_extensible');
  });

  it('returns expired_closed when expired past the extension window', () => {
    const pastWindow = makeBill({
      status: 'expired',
      validUntil: new Date(
        BASE_NOW.getTime() - (afterExpiryHours * 60 + 1) * 60 * 1000
      ).toISOString(),
    });
    expect(classifyEwayExpiry(pastWindow, BASE_NOW)).toBe('expired_closed');
  });

  it('returns not_applicable for non-generated statuses or missing validUntil', () => {
    expect(classifyEwayExpiry(makeBill({ status: 'draft' }), BASE_NOW)).toBe('not_applicable');
    expect(classifyEwayExpiry(makeBill({ status: 'ready' }), BASE_NOW)).toBe('not_applicable');
    expect(classifyEwayExpiry(makeBill({ status: 'needs_eway' }), BASE_NOW)).toBe('not_applicable');
    expect(classifyEwayExpiry(makeBill({ status: 'cancelled' }), BASE_NOW)).toBe('not_applicable');
    expect(
      classifyEwayExpiry(makeBill({ status: 'generated', validUntil: null }), BASE_NOW)
    ).toBe('not_applicable');
  });
});

describe('toEwayCalendarItems', () => {
  it('maps applicable bills to sorted calendar items and skips not_applicable bills', () => {
    const bills: EwayExpiryBillInput[] = [
      makeBill({
        id: '00000000-0000-4000-8000-000000000001',
        validUntil: new Date(BASE_NOW.getTime() + 20 * 60 * 60 * 1000).toISOString(),
      }),
      makeBill({
        id: '00000000-0000-4000-8000-000000000002',
        status: 'draft',
        validUntil: null,
      }),
      makeBill({
        id: '00000000-0000-4000-8000-000000000003',
        status: 'expired',
        validUntil: new Date(BASE_NOW.getTime() - 2 * 60 * 60 * 1000).toISOString(),
      }),
    ];

    const items = toEwayCalendarItems(bills, BASE_NOW);
    expect(items).toHaveLength(2);
    expect(items[0].ewayBillId).toBe('00000000-0000-4000-8000-000000000003');
    expect(items[0].event).toBe('E-Way Bill Extension Window');
    expect(items[0].expiryStatus).toBe('expired_extensible');
    expect(items[1].ewayBillId).toBe('00000000-0000-4000-8000-000000000001');
    expect(items[1].event).toBe('E-Way Bill Expiry');
    expect(items[1].expiryStatus).toBe('active');
  });
});

describe('summarizeCockpitEwayAlerts', () => {
  it('counts expiring within 6h, expired extensible, and missing Part B bills', () => {
    const bills: EwayExpiryBillInput[] = [
      // Expiring within 6h
      makeBill({
        id: '00000000-0000-4000-8000-000000000001',
        validUntil: new Date(BASE_NOW.getTime() + 3 * 60 * 60 * 1000).toISOString(),
      }),
      // Expired within 8h extension window
      makeBill({
        id: '00000000-0000-4000-8000-000000000002',
        status: 'expired',
        validUntil: new Date(BASE_NOW.getTime() - 4 * 60 * 60 * 1000).toISOString(),
      }),
      // Draft missing Part B (> 50km)
      makeBill({
        id: '00000000-0000-4000-8000-000000000003',
        status: 'draft',
        validUntil: null,
        distanceKm: 120,
        partB: { vehicleNo: '', transDocNo: '', transDistanceKm: 120 },
      }),
      // Draft intra-state <= 50km (exempt from Part B)
      makeBill({
        id: '00000000-0000-4000-8000-000000000004',
        status: 'draft',
        validUntil: null,
        distanceKm: 35,
        partA: { fromStateCode: 27, toStateCode: 27 },
        partB: { vehicleNo: '', transDocNo: '', transDistanceKm: 35 },
      }),
    ];

    const summary = summarizeCockpitEwayAlerts(bills, BASE_NOW);
    expect(summary.expiringWithin6hCount).toBe(1);
    expect(summary.expiredExtensibleCount).toBe(1);
    expect(summary.needsPartBCount).toBe(1);
    expect(summary.urgentBills).toHaveLength(3);
    expect(summary.urgentBills[0].expiryStatus).toBe('expired_extensible');
    expect(summary.urgentBills[1].expiryStatus).toBe('expiring_soon');
    expect(summary.urgentBills[2].needsPartB).toBe(true);
  });
});
