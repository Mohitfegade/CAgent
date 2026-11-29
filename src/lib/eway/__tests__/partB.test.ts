import { describe, it, expect } from 'vitest';
import { calculateGstinChecksum, generateFakeGstin } from '@/lib/gst/gstin';
import {
  isValidIndianVehicleNo,
  isValidTransporterId,
  normalizeVehicleNo,
  validatePartB,
} from '../partB';
import type { EwayPartB } from '../types';

function makePartB(overrides: Partial<EwayPartB> = {}): EwayPartB {
  return {
    transMode: 1,
    transDistanceKm: 120,
    transporterName: '',
    transporterId: '',
    transDocNo: '',
    transDocDate: '',
    vehicleNo: 'KA12KA1234',
    vehicleType: 'R',
    ...overrides,
  };
}

describe('partB: vehicle number & transporter ID & validatePartB', () => {
  it('supports all NIC EWB Indian vehicle number formats and normalizes spaces/hyphens', () => {
    const validFormats = [
      'KA12KA1234',
      'ka-12-ka-1234',
      'KA 12 K 1234',
      'KA123456',
      'KAR1234',
      'KA123K1234',
      'KA12KAR1234',
      'DF123456',
      'TR123456',
      'BP123456',
      'NP123456',
      'TM12345678901',
    ];

    for (const v of validFormats) {
      expect(isValidIndianVehicleNo(v), `Expected '${v}' to be valid`).toBe(true);
    }

    expect(normalizeVehicleNo(' mh-12 ab 1234 ')).toBe('MH12AB1234');
    expect(isValidIndianVehicleNo('INVALID123')).toBe(false);
    expect(isValidIndianVehicleNo('KA12')).toBe(false);
  });

  it('validates GSTIN and TRANSIN transporter IDs using Luhn mod-36 checksum', () => {
    const validGstin = generateFakeGstin('27');
    expect(isValidTransporterId(validGstin)).toBe(true);

    // Construct a synthetic valid TRANSIN (14th char 'T' instead of 'Z')
    const first14 = '29ABCDE1234F1T';
    const checkChar = calculateGstinChecksum(first14);
    const validTransin = `${first14}${checkChar}`;
    expect(isValidTransporterId(validTransin)).toBe(true);

    // Corrupt checksum
    const badCheck = checkChar === 'A' ? 'B' : 'A';
    expect(isValidTransporterId(`${first14}${badCheck}`)).toBe(false);
    expect(isValidTransporterId('SHORT')).toBe(false);
  });

  it('emits warning PART_B_OPTIONAL_SHORT_DISTANCE (non-blocking) for intra-state road <= 50 km without vehicle/transporter', () => {
    const res = validatePartB(
      makePartB({
        transMode: 1,
        transDistanceKm: 45,
        vehicleNo: '',
        transporterId: '',
      }),
      { fromStateCode: 27, toStateCode: 27 }
    );

    expect(res.valid).toBe(true);
    expect(res.flags).toHaveLength(1);
    expect(res.flags[0].code).toBe('PART_B_OPTIONAL_SHORT_DISTANCE');
    expect(res.flags[0].severity).toBe('warning');
  });

  it('blocks road transport > 50 km or inter-state without vehicleNo or transporterId', () => {
    const resIntraLong = validatePartB(
      makePartB({
        transMode: 1,
        transDistanceKm: 51,
        vehicleNo: '',
        transporterId: '',
      }),
      { fromStateCode: 27, toStateCode: 27 }
    );
    expect(resIntraLong.valid).toBe(false);
    expect(resIntraLong.flags.some((f) => f.code === 'MISSING_ROAD_VEHICLE_OR_TRANSPORTER')).toBe(true);

    const resInterShort = validatePartB(
      makePartB({
        transMode: 1,
        transDistanceKm: 30,
        vehicleNo: '',
        transporterId: '',
      }),
      { fromStateCode: 27, toStateCode: 29 }
    );
    expect(resInterShort.valid).toBe(false);
    expect(resInterShort.flags.some((f) => f.code === 'MISSING_ROAD_VEHICLE_OR_TRANSPORTER')).toBe(true);
  });

  it('requires transDocNo and transDocDate for Rail/Air/Ship/Metro modes (2, 3, 4, 6)', () => {
    for (const mode of [2, 3, 4, 6] as const) {
      const missingRes = validatePartB(
        makePartB({
          transMode: mode,
          vehicleNo: '',
          transDocNo: '',
          transDocDate: '',
        }),
        { fromStateCode: 27, toStateCode: 29 }
      );
      expect(missingRes.valid).toBe(false);
      expect(missingRes.flags.some((f) => f.code === 'MISSING_TRANS_DOC_NO')).toBe(true);
      expect(missingRes.flags.some((f) => f.code === 'MISSING_TRANS_DOC_DATE')).toBe(true);

      const validRes = validatePartB(
        makePartB({
          transMode: mode,
          vehicleNo: '',
          transDocNo: 'AWB-998877',
          transDocDate: '2026-11-15',
        }),
        { fromStateCode: 27, toStateCode: 29 }
      );
      expect(validRes.valid).toBe(true);
    }
  });

  it('blocks distance > 4000 km', () => {
    const res = validatePartB(makePartB({ transDistanceKm: 4001 }), {
      fromStateCode: 27,
      toStateCode: 29,
    });
    expect(res.valid).toBe(false);
    expect(res.flags.some((f) => f.code === 'INVALID_DISTANCE_KM')).toBe(true);
  });
});
