import { describe, expect, it } from 'vitest';
import { calculateEwayValidity, checkExtensionWindow } from '../validity';

describe('calculateEwayValidity', () => {
  const baseGeneratedAt = '2026-11-29T10:00:00+05:30';

  describe('Regular vehicle (200 km/day) distance boundaries', () => {
    it.each([
      { distanceKm: 0, expectedDays: 1 },
      { distanceKm: 1, expectedDays: 1 },
      { distanceKm: 199, expectedDays: 1 },
      { distanceKm: 200, expectedDays: 1 },
      { distanceKm: 201, expectedDays: 2 },
      { distanceKm: 400, expectedDays: 2 },
      { distanceKm: 401, expectedDays: 3 },
    ])('distance $distanceKm km -> $expectedDays day(s)', ({ distanceKm, expectedDays }) => {
      const res = calculateEwayValidity({
        generatedAt: baseGeneratedAt,
        distanceKm,
        vehicleType: 'R',
      });
      expect(res.validityDays).toBe(expectedDays);
    });
  });

  describe('ODC vehicle (20 km/day) distance boundaries', () => {
    it.each([
      { distanceKm: 0, expectedDays: 1 },
      { distanceKm: 1, expectedDays: 1 },
      { distanceKm: 19, expectedDays: 1 },
      { distanceKm: 20, expectedDays: 1 },
      { distanceKm: 21, expectedDays: 2 },
      { distanceKm: 40, expectedDays: 2 },
      { distanceKm: 41, expectedDays: 3 },
    ])('distance $distanceKm km -> $expectedDays day(s)', ({ distanceKm, expectedDays }) => {
      const res = calculateEwayValidity({
        generatedAt: baseGeneratedAt,
        distanceKm,
        vehicleType: 'O',
      });
      expect(res.validityDays).toBe(expectedDays);
    });
  });

  describe('IST (UTC+05:30) midnight edge cases', () => {
    it('23:55 IST (18:25 UTC) stays on same IST day before midnight', () => {
      const res = calculateEwayValidity({
        generatedAt: '2026-11-29T18:25:00.000Z', // 2026-11-29 23:55:00 IST
        distanceKm: 100,
        vehicleType: 'R',
      });

      expect(res.validityDays).toBe(1);
      // Expires 2026-11-30 23:59:59 IST = 2026-11-30T18:29:59.000Z
      expect(res.validUntilIso).toBe('2026-11-30T18:29:59.000Z');
      expect(res.istExpiryDisplay).toBe('30/11/2026 23:59 IST');
    });

    it('00:05 IST (18:35 UTC) rolls to next IST day', () => {
      const res = calculateEwayValidity({
        generatedAt: '2026-11-29T18:35:00.000Z', // 2026-11-30 00:05:00 IST
        distanceKm: 100,
        vehicleType: 'R',
      });

      expect(res.validityDays).toBe(1);
      // Expires 2026-12-01 23:59:59 IST = 2026-12-01T18:29:59.000Z
      expect(res.validUntilIso).toBe('2026-12-01T18:29:59.000Z');
      expect(res.istExpiryDisplay).toBe('01/12/2026 23:59 IST');
    });

    it('handles year rollover correctly in IST', () => {
      const res = calculateEwayValidity({
        generatedAt: '2026-12-31T10:00:00+05:30',
        distanceKm: 250,
        vehicleType: 'R',
      });

      expect(res.validityDays).toBe(2);
      expect(res.validUntilIso).toBe('2027-01-02T18:29:59.000Z');
      expect(res.istExpiryDisplay).toBe('02/01/2027 23:59 IST');
    });
  });

  it('throws RangeError on negative or non-finite distanceKm', () => {
    expect(() =>
      calculateEwayValidity({
        generatedAt: baseGeneratedAt,
        distanceKm: -1,
        vehicleType: 'R',
      })
    ).toThrow(RangeError);
  });
});

describe('checkExtensionWindow', () => {
  // 2026-11-30 23:59:59 IST = 2026-11-30T18:29:59.000Z
  const validUntil = '2026-11-30T18:29:59.000Z';

  it.each([
    {
      label: '1 ms before -8h window opens -> too_early',
      now: '2026-11-30T10:29:58.999Z',
      expectedCanExtend: false,
      expectedStatus: 'too_early',
    },
    {
      label: 'exact -8h boundary -> open',
      now: '2026-11-30T10:29:59.000Z',
      expectedCanExtend: true,
      expectedStatus: 'open',
    },
    {
      label: 'at exact expiry -> open',
      now: '2026-11-30T18:29:59.000Z',
      expectedCanExtend: true,
      expectedStatus: 'open',
    },
    {
      label: 'exact +8h boundary -> open',
      now: '2026-12-01T02:29:59.000Z',
      expectedCanExtend: true,
      expectedStatus: 'open',
    },
    {
      label: '1 ms after +8h window closes -> closed',
      now: '2026-12-01T02:29:59.001Z',
      expectedCanExtend: false,
      expectedStatus: 'closed',
    },
  ])('$label', ({ now, expectedCanExtend, expectedStatus }) => {
    const res = checkExtensionWindow({ validUntil, now });

    expect(res.canExtend).toBe(expectedCanExtend);
    expect(res.status).toBe(expectedStatus);
    expect(res.windowOpensAtIso).toBe('2026-11-30T10:29:59.000Z');
    expect(res.windowClosesAtIso).toBe('2026-12-01T02:29:59.000Z');
  });
});
