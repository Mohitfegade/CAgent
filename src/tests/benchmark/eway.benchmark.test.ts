import { describe, expect, it } from 'vitest';
import {
  checkEwayApplicability,
  type EwayApplicabilityInput,
  type EwayApplicabilityReason,
} from '@/lib/eway/applicability';
import { getEwayRulesConfig } from '@/lib/eway/rules';
import {
  calculateEwayValidity,
  checkExtensionWindow,
  type EwayExtensionWindowStatus,
} from '@/lib/eway/validity';
import type { EwayVehicleType } from '@/lib/eway/types';

interface ApplicabilityFixture {
  id: string;
  description: string;
  input: EwayApplicabilityInput;
  expected: {
    applicable: boolean;
    reason: EwayApplicabilityReason;
    isStateOverride: boolean;
    blockingFlagCodes: string[];
  };
}

interface ValidityFixture {
  id: string;
  description: string;
  generatedAt: string;
  distanceKm: number;
  vehicleType: EwayVehicleType;
  expected: {
    validityDays: number;
    validUntilIso: string;
    istExpiryDisplay: string;
  };
}

interface ExtensionFixture {
  id: string;
  description: string;
  validUntil: string;
  now: string;
  expected: {
    canExtend: boolean;
    status: EwayExtensionWindowStatus;
  };
}

describe('E-Way Bill Rules Benchmark Suite (100% deterministic accuracy)', () => {
  const cfg = getEwayRulesConfig();
  const defaultThreshold = cfg.rules.value_threshold.default_paise;
  const mhThreshold = cfg.rules.value_threshold.state_overrides_paise['27'];
  const regularKmPerDay = cfg.rules.validity_km_per_day.regular_km_per_day;
  const odcKmPerDay = cfg.rules.validity_km_per_day.odc_km_per_day;
  const maxDocAgeDays = cfg.rules.max_document_age.max_days;
  const beforeExtHours = cfg.rules.extension_window.before_expiry_hours;
  const afterExtHours = cfg.rules.extension_window.after_expiry_hours;

  const applicabilityFixtures: ApplicabilityFixture[] = [
    {
      id: 'APP-01',
      description: 'Inter-state goods supply exceeding default Rs 50,000 threshold',
      input: {
        totalValueInclTaxPaise: defaultThreshold + 1,
        fromStateCode: '27',
        toStateCode: '29',
        mainHsnCode: '7208',
        supplyKind: 'goods',
        docDate: '2026-11-10',
        referenceDate: '2026-11-12',
      },
      expected: {
        applicable: true,
        reason: 'EXCEEDS_THRESHOLD',
        isStateOverride: false,
        blockingFlagCodes: [],
      },
    },
    {
      id: 'APP-02',
      description: 'Inter-state goods supply at exact default threshold (not exceeding)',
      input: {
        totalValueInclTaxPaise: defaultThreshold,
        fromStateCode: '27',
        toStateCode: '29',
        mainHsnCode: '7208',
        supplyKind: 'goods',
      },
      expected: {
        applicable: false,
        reason: 'BELOW_THRESHOLD',
        isStateOverride: false,
        blockingFlagCodes: [],
      },
    },
    {
      id: 'APP-03',
      description: 'Services SAC 998314 exempt even above threshold',
      input: {
        totalValueInclTaxPaise: defaultThreshold * 10,
        fromStateCode: '27',
        toStateCode: '29',
        mainHsnCode: '998314',
        supplyKind: 'goods',
      },
      expected: {
        applicable: false,
        reason: 'SERVICES_EXEMPT',
        isStateOverride: false,
        blockingFlagCodes: [],
      },
    },
    {
      id: 'APP-04',
      description: 'Explicit supplyKind=services exempt regardless of HSN',
      input: {
        totalValueInclTaxPaise: mhThreshold + 500_000,
        fromStateCode: '27',
        toStateCode: '27',
        mainHsnCode: '8471',
        supplyKind: 'services',
      },
      expected: {
        applicable: false,
        reason: 'SERVICES_EXEMPT',
        isStateOverride: true,
        blockingFlagCodes: [],
      },
    },
    {
      id: 'APP-05',
      description: 'Intra-state Maharashtra below Rs 1,00,000 state override',
      input: {
        totalValueInclTaxPaise: mhThreshold,
        fromStateCode: '27',
        toStateCode: '27',
        mainHsnCode: '8504',
        supplyKind: 'goods',
      },
      expected: {
        applicable: false,
        reason: 'BELOW_THRESHOLD',
        isStateOverride: true,
        blockingFlagCodes: [],
      },
    },
    {
      id: 'APP-06',
      description: 'Intra-state Maharashtra exceeding Rs 1,00,000 state override',
      input: {
        totalValueInclTaxPaise: mhThreshold + 1,
        fromStateCode: '27',
        toStateCode: '27',
        mainHsnCode: '8504',
        supplyKind: 'mixed',
        docDate: '2026-11-01',
        referenceDate: '2026-11-12',
      },
      expected: {
        applicable: true,
        reason: 'EXCEEDS_THRESHOLD',
        isStateOverride: true,
        blockingFlagCodes: [],
      },
    },
    {
      id: 'APP-07',
      description: 'Intra-state Karnataka (no override) exceeding default Rs 50,000',
      input: {
        totalValueInclTaxPaise: defaultThreshold + 100_000,
        fromStateCode: '29',
        toStateCode: '29',
        mainHsnCode: '3923',
        supplyKind: 'goods',
        docDate: '2026-11-10',
        referenceDate: '2026-11-12',
      },
      expected: {
        applicable: true,
        reason: 'EXCEEDS_THRESHOLD',
        isStateOverride: false,
        blockingFlagCodes: [],
      },
    },
    {
      id: 'APP-08',
      description: 'Active generated EWB already exists -> not applicable',
      input: {
        totalValueInclTaxPaise: defaultThreshold * 2,
        fromStateCode: '27',
        toStateCode: '29',
        mainHsnCode: '7208',
        existingEwbNumber: '141009876543',
        existingEwbStatus: 'generated',
      },
      expected: {
        applicable: false,
        reason: 'ALREADY_HAS_EWB',
        isStateOverride: false,
        blockingFlagCodes: [],
      },
    },
    {
      id: 'APP-09',
      description: 'Cancelled EWB allows fresh applicability',
      input: {
        totalValueInclTaxPaise: defaultThreshold * 2,
        fromStateCode: '27',
        toStateCode: '29',
        mainHsnCode: '7208',
        existingEwbNumber: '141009876545',
        existingEwbStatus: 'cancelled',
        docDate: '2026-11-10',
        referenceDate: '2026-11-12',
      },
      expected: {
        applicable: true,
        reason: 'EXCEEDS_THRESHOLD',
        isStateOverride: false,
        blockingFlagCodes: [],
      },
    },
    {
      id: 'APP-10',
      description: 'Document age exactly 180 days -> allowed without DOC_TOO_OLD flag',
      input: {
        totalValueInclTaxPaise: defaultThreshold + 10_000,
        fromStateCode: '27',
        toStateCode: '29',
        mainHsnCode: '7208',
        docDate: '2026-05-14',
        referenceDate: '2026-11-10', // 180 days after 2026-05-14
      },
      expected: {
        applicable: true,
        reason: 'EXCEEDS_THRESHOLD',
        isStateOverride: false,
        blockingFlagCodes: [],
      },
    },
    {
      id: 'APP-11',
      description: 'Document age 181 days -> applicable with DOC_TOO_OLD blocking flag',
      input: {
        totalValueInclTaxPaise: defaultThreshold + 10_000,
        fromStateCode: '27',
        toStateCode: '29',
        mainHsnCode: '7208',
        docDate: '2026-05-13',
        referenceDate: '2026-11-10', // 181 days (> max_document_age.max_days = 180)
      },
      expected: {
        applicable: true,
        reason: 'EXCEEDS_THRESHOLD',
        isStateOverride: false,
        blockingFlagCodes: ['DOC_TOO_OLD'],
      },
    },
    {
      id: 'APP-12',
      description: 'Missing HSN code -> applicable with MISSING_HSN blocking flag',
      input: {
        totalValueInclTaxPaise: defaultThreshold + 10_000,
        fromStateCode: '27',
        toStateCode: '29',
        mainHsnCode: '',
        docDate: '2026-11-10',
        referenceDate: '2026-11-12',
      },
      expected: {
        applicable: true,
        reason: 'EXCEEDS_THRESHOLD',
        isStateOverride: false,
        blockingFlagCodes: ['MISSING_HSN'],
      },
    },
  ];

  const validityFixtures: ValidityFixture[] = [
    {
      id: 'VAL-01',
      description: 'Regular cargo 0 km -> minimum 1 day validity',
      generatedAt: '2026-11-10T06:30:00.000Z', // 12:00 IST on 2026-11-10
      distanceKm: 0,
      vehicleType: 'R',
      expected: {
        validityDays: 1,
        validUntilIso: '2026-11-11T18:29:59.000Z',
        istExpiryDisplay: '11/11/2026 23:59 IST',
      },
    },
    {
      id: 'VAL-02',
      description: 'Regular cargo 199 km (below 200 km/day) -> 1 day',
      generatedAt: '2026-11-10T06:30:00.000Z',
      distanceKm: regularKmPerDay - 1,
      vehicleType: 'R',
      expected: {
        validityDays: 1,
        validUntilIso: '2026-11-11T18:29:59.000Z',
        istExpiryDisplay: '11/11/2026 23:59 IST',
      },
    },
    {
      id: 'VAL-03',
      description: 'Regular cargo 200 km (exact 200 km/day) -> 1 day',
      generatedAt: '2026-11-10T06:30:00.000Z',
      distanceKm: regularKmPerDay,
      vehicleType: 'R',
      expected: {
        validityDays: 1,
        validUntilIso: '2026-11-11T18:29:59.000Z',
        istExpiryDisplay: '11/11/2026 23:59 IST',
      },
    },
    {
      id: 'VAL-04',
      description: 'Regular cargo 201 km (just over 200 km/day) -> 2 days',
      generatedAt: '2026-11-10T06:30:00.000Z',
      distanceKm: regularKmPerDay + 1,
      vehicleType: 'R',
      expected: {
        validityDays: 2,
        validUntilIso: '2026-11-12T18:29:59.000Z',
        istExpiryDisplay: '12/11/2026 23:59 IST',
      },
    },
    {
      id: 'VAL-05',
      description: 'ODC cargo 20 km (exact 20 km/day) -> 1 day',
      generatedAt: '2026-11-10T06:30:00.000Z',
      distanceKm: odcKmPerDay,
      vehicleType: 'O',
      expected: {
        validityDays: 1,
        validUntilIso: '2026-11-11T18:29:59.000Z',
        istExpiryDisplay: '11/11/2026 23:59 IST',
      },
    },
    {
      id: 'VAL-06',
      description: 'ODC cargo 21 km (just over 20 km/day) -> 2 days',
      generatedAt: '2026-11-10T06:30:00.000Z',
      distanceKm: odcKmPerDay + 1,
      vehicleType: 'O',
      expected: {
        validityDays: 2,
        validUntilIso: '2026-11-12T18:29:59.000Z',
        istExpiryDisplay: '12/11/2026 23:59 IST',
      },
    },
    {
      id: 'VAL-07',
      description: 'Midnight IST edge: 23:59:59 IST on 10 Nov -> counts as 10 Nov, expires 11 Nov 23:59 IST',
      generatedAt: '2026-11-10T18:29:59.000Z',
      distanceKm: 150,
      vehicleType: 'R',
      expected: {
        validityDays: 1,
        validUntilIso: '2026-11-11T18:29:59.000Z',
        istExpiryDisplay: '11/11/2026 23:59 IST',
      },
    },
    {
      id: 'VAL-08',
      description: 'Midnight IST edge: 00:00:00 IST on 11 Nov -> counts as 11 Nov, expires 12 Nov 23:59 IST',
      generatedAt: '2026-11-10T18:30:00.000Z',
      distanceKm: 150,
      vehicleType: 'R',
      expected: {
        validityDays: 1,
        validUntilIso: '2026-11-12T18:29:59.000Z',
        istExpiryDisplay: '12/11/2026 23:59 IST',
      },
    },
  ];

  const validUntilBase = '2026-11-11T18:29:59.000Z';
  const validUntilMs = new Date(validUntilBase).getTime();

  const extensionFixtures: ExtensionFixture[] = [
    {
      id: 'EXT-01',
      description: '1 minute before 8h pre-expiry window opens -> too_early',
      validUntil: validUntilBase,
      now: new Date(validUntilMs - beforeExtHours * 3_600_000 - 60_000).toISOString(),
      expected: { canExtend: false, status: 'too_early' },
    },
    {
      id: 'EXT-02',
      description: 'Exactly 8h before expiry -> open',
      validUntil: validUntilBase,
      now: new Date(validUntilMs - beforeExtHours * 3_600_000).toISOString(),
      expected: { canExtend: true, status: 'open' },
    },
    {
      id: 'EXT-03',
      description: '3h after expiry (within 8h post-expiry window) -> open',
      validUntil: validUntilBase,
      now: new Date(validUntilMs + 3 * 3_600_000).toISOString(),
      expected: { canExtend: true, status: 'open' },
    },
    {
      id: 'EXT-04',
      description: 'Exactly 8h after expiry -> open',
      validUntil: validUntilBase,
      now: new Date(validUntilMs + afterExtHours * 3_600_000).toISOString(),
      expected: { canExtend: true, status: 'open' },
    },
    {
      id: 'EXT-05',
      description: '1 minute after 8h post-expiry window closes -> closed',
      validUntil: validUntilBase,
      now: new Date(validUntilMs + afterExtHours * 3_600_000 + 60_000).toISOString(),
      expected: { canExtend: false, status: 'closed' },
    },
  ];

  it('has max_document_age configured to 180 days in rules config', () => {
    expect(maxDocAgeDays).toBe(180);
  });

  it.each(applicabilityFixtures)(
    '$id: $description',
    ({ input, expected }) => {
      const result = checkEwayApplicability({ ...input, config: cfg });
      expect(result.applicable).toBe(expected.applicable);
      expect(result.reason).toBe(expected.reason);
      expect(result.isStateOverride).toBe(expected.isStateOverride);
      const blockingCodes = result.flags
        .filter((f) => f.severity === 'blocking')
        .map((f) => f.code);
      expect(blockingCodes).toEqual(expected.blockingFlagCodes);
    }
  );

  it.each(validityFixtures)(
    '$id: $description',
    ({ generatedAt, distanceKm, vehicleType, expected }) => {
      const result = calculateEwayValidity({
        generatedAt,
        distanceKm,
        vehicleType,
        config: cfg,
      });
      expect(result.validityDays).toBe(expected.validityDays);
      expect(result.validUntilIso).toBe(expected.validUntilIso);
      expect(result.istExpiryDisplay).toBe(expected.istExpiryDisplay);
    }
  );

  it.each(extensionFixtures)(
    '$id: $description',
    ({ validUntil, now, expected }) => {
      const result = checkExtensionWindow({ validUntil, now, config: cfg });
      expect(result.canExtend).toBe(expected.canExtend);
      expect(result.status).toBe(expected.status);
    }
  );

  it('achieves 100% accuracy across all 25 benchmark fixtures', () => {
    const totalCases =
      applicabilityFixtures.length +
      validityFixtures.length +
      extensionFixtures.length;
    expect(totalCases).toBe(25);

    let passed = 0;

    for (const f of applicabilityFixtures) {
      const res = checkEwayApplicability({ ...f.input, config: cfg });
      const codes = res.flags
        .filter((flag) => flag.severity === 'blocking')
        .map((flag) => flag.code);
      if (
        res.applicable === f.expected.applicable &&
        res.reason === f.expected.reason &&
        res.isStateOverride === f.expected.isStateOverride &&
        JSON.stringify(codes) === JSON.stringify(f.expected.blockingFlagCodes)
      ) {
        passed += 1;
      }
    }

    for (const f of validityFixtures) {
      const res = calculateEwayValidity({
        generatedAt: f.generatedAt,
        distanceKm: f.distanceKm,
        vehicleType: f.vehicleType,
        config: cfg,
      });
      if (
        res.validityDays === f.expected.validityDays &&
        res.validUntilIso === f.expected.validUntilIso &&
        res.istExpiryDisplay === f.expected.istExpiryDisplay
      ) {
        passed += 1;
      }
    }

    for (const f of extensionFixtures) {
      const res = checkExtensionWindow({
        validUntil: f.validUntil,
        now: f.now,
        config: cfg,
      });
      if (
        res.canExtend === f.expected.canExtend &&
        res.status === f.expected.status
      ) {
        passed += 1;
      }
    }

    expect(passed / totalCases).toBe(1);
  });
});
