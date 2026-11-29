import { calculateGstinChecksum, validateGstin } from '@/lib/gst/gstin';
import { getStateName } from '@/lib/gst/state-codes';
import { getEwayRulesConfig } from './rules';
import type {
  EwayPartB,
  EwayRulesConfig,
  EwayValidationFlag,
  EwayValidationResult,
} from './types';

// =============================================================================
// Vehicle Number Patterns (NIC E-Way Bill Specification)
// =============================================================================

/**
 * Supported Indian vehicle registration formats per NIC EWB spec (normalized uppercase, no spaces/hyphens):
 * - KA12KA1234  (2 letters, 2 digits, 2 letters, 4 digits)
 * - KA12K1234   (2 letters, 2 digits, 1 letter, 4 digits)
 * - KA12KAR1234 (2 letters, 2 digits, 3 letters, 4 digits)
 * - KA123456    (2 letters, 6 digits)
 * - KAR1234     (3 letters, 4 digits)
 * - KA123K1234  (2 letters, 3 digits, 1 letter, 4 digits)
 * - DFXXXXXX    (Defence: DF + 6 alphanumeric)
 * - TRXXXXXX    (Temporary: TR + 6 alphanumeric)
 * - BPXXXXXX    (Bhutan/foreign: BP + 6 alphanumeric)
 * - NPXXXXXX    (Nepal/foreign: NP + 6 alphanumeric)
 * - TMXXXXXXXXXXX (Temporary/Trade Mark: TM + 11 alphanumeric)
 */
const VEHICLE_NO_PATTERNS: RegExp[] = [
  /^[A-Z]{2}[0-9]{2}[A-Z]{1,3}[0-9]{4}$/, // KA12K1234, KA12KA1234, KA12KAR1234
  /^[A-Z]{2}[0-9]{6}$/,                  // KA123456
  /^[A-Z]{3}[0-9]{4}$/,                  // KAR1234
  /^[A-Z]{2}[0-9]{3}[A-Z]{1}[0-9]{4}$/,   // KA123K1234
  /^(DF|TR|BP|NP)[A-Z0-9]{6}$/,           // DFXXXXXX, TRXXXXXX, BPXXXXXX, NPXXXXXX
  /^TM[A-Z0-9]{11}$/,                     // TMXXXXXXXXXXX
];

/**
 * Normalizes a vehicle number by trimming, uppercasing, and stripping spaces/hyphens.
 */
export function normalizeVehicleNo(vehicleNo: string): string {
  return vehicleNo.trim().toUpperCase().replace(/[\s-]+/g, '');
}

/**
 * Validates a vehicle number against supported NIC E-Way Bill Indian vehicle formats.
 */
export function isValidIndianVehicleNo(vehicleNo: string): boolean {
  const normalized = normalizeVehicleNo(vehicleNo);
  if (!normalized) return false;
  return VEHICLE_NO_PATTERNS.some((pattern) => pattern.test(normalized));
}

// =============================================================================
// Transporter ID (GSTIN or TRANSIN) Validation
// =============================================================================

const TRANSIN_FORMAT_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}[A-Z0-9]{1}[0-9A-Z]{1}$/;

/**
 * Validates a 15-character Transporter ID:
 * - Either a valid 15-char GSTIN (`validateGstin`), OR
 * - A 15-char TRANSIN with valid 2-digit state code, alphanumeric format, and Luhn mod-36 checksum.
 */
export function isValidTransporterId(transporterId: string): boolean {
  const normalized = transporterId.trim().toUpperCase();
  if (normalized.length !== 15) return false;

  if (validateGstin(normalized).valid) {
    return true;
  }

  if (!TRANSIN_FORMAT_REGEX.test(normalized)) {
    return false;
  }

  const stateCode = normalized.slice(0, 2);
  if (!getStateName(stateCode)) {
    return false;
  }

  const expectedChecksum = calculateGstinChecksum(normalized.slice(0, 14));
  return normalized[14] === expectedChecksum;
}

// =============================================================================
// Part B Validation
// =============================================================================

export interface ValidatePartBContext {
  fromStateCode: number | string;
  toStateCode: number | string;
  config?: EwayRulesConfig;
}

const VALID_TRANS_MODES = new Set([1, 2, 3, 4, 6]);

function isValidDateString(dateStr: string): boolean {
  const trimmed = dateStr.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return false;
  }
  const [yStr, mStr, dStr] = trimmed.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

/**
 * Validates E-Way Bill Part B transport details against NIC rules and `eway.json` config.
 */
export function validatePartB(
  partB: EwayPartB,
  context: ValidatePartBContext
): EwayValidationResult {
  const cfg = context.config ?? getEwayRulesConfig();
  const flags: EwayValidationFlag[] = [];

  // 1. Transport Mode: 1 (Road), 2 (Rail), 3 (Air), 4 (Ship), 6 (Metro Rail)
  if (!VALID_TRANS_MODES.has(partB.transMode)) {
    flags.push({
      code: 'INVALID_TRANS_MODE',
      severity: 'blocking',
      field: 'transMode',
      message: `Invalid transport mode '${partB.transMode}'. Allowed: 1 (Road), 2 (Rail), 3 (Air), 4 (Ship), 6 (Metro Rail)`,
    });
  }

  // 2. Distance: integer 0..max_distance_km (4000 from config)
  const maxDist = cfg.rules.bulk_json_schema.max_distance_km;
  if (
    !Number.isInteger(partB.transDistanceKm) ||
    partB.transDistanceKm < 0 ||
    partB.transDistanceKm > maxDist
  ) {
    flags.push({
      code: 'INVALID_DISTANCE_KM',
      severity: 'blocking',
      field: 'transDistanceKm',
      message: `Distance must be an integer between 0 and ${maxDist} km`,
    });
  }

  // 3. Vehicle Number format (if provided)
  const normalizedVehicle = normalizeVehicleNo(partB.vehicleNo ?? '');
  if (normalizedVehicle.length > 0 && !isValidIndianVehicleNo(normalizedVehicle)) {
    flags.push({
      code: 'INVALID_VEHICLE_NO',
      severity: 'blocking',
      field: 'vehicleNo',
      message: `Vehicle number '${partB.vehicleNo}' does not match supported Indian registration formats`,
    });
  }

  // 4. Transporter ID (if provided)
  const normalizedTransId = (partB.transporterId ?? '').trim().toUpperCase();
  if (normalizedTransId.length > 0 && !isValidTransporterId(normalizedTransId)) {
    flags.push({
      code: 'INVALID_TRANSPORTER_ID',
      severity: 'blocking',
      field: 'transporterId',
      message: `Transporter ID '${partB.transporterId}' must be a valid 15-character GSTIN or TRANSIN`,
    });
  }

  // 5. Mode-specific rules
  const trimmedDocNo = (partB.transDocNo ?? '').trim();
  const trimmedDocDate = (partB.transDocDate ?? '').trim();

  if (partB.transMode === 1) {
    const hasVehicle = normalizedVehicle.length > 0;
    const hasTransporterId = normalizedTransId.length > 0;

    if (!hasVehicle && !hasTransporterId) {
      const fromCode = String(context.fromStateCode).padStart(2, '0');
      const toCode = String(context.toStateCode).padStart(2, '0');
      const sameState = fromCode === toCode;
      const shortDistRule = cfg.rules.part_b_short_distance;

      const qualifiesShortDistance =
        Number.isInteger(partB.transDistanceKm) &&
        partB.transDistanceKm >= 0 &&
        partB.transDistanceKm <= shortDistRule.max_distance_km &&
        (!shortDistRule.requires_same_state || sameState);

      if (qualifiesShortDistance) {
        flags.push({
          code: 'PART_B_OPTIONAL_SHORT_DISTANCE',
          severity: 'warning',
          field: 'vehicleNo',
          message: `Part B (vehicle/transporter details) is optional for intra-state movement up to ${shortDistRule.max_distance_km} km (${shortDistRule.citation})`,
        });
      } else {
        flags.push({
          code: 'MISSING_ROAD_VEHICLE_OR_TRANSPORTER',
          severity: 'blocking',
          field: 'vehicleNo',
          message: 'For Road transport, either Vehicle Number or Transporter ID is required',
        });
      }
    }
  } else if (VALID_TRANS_MODES.has(partB.transMode)) {
    // Rail (2), Air (3), Ship (4), Metro Rail (6): transDocNo and transDocDate are mandatory
    if (trimmedDocNo.length === 0) {
      flags.push({
        code: 'MISSING_TRANS_DOC_NO',
        severity: 'blocking',
        field: 'transDocNo',
        message: 'Transport document number (RR/AWB/BL) is mandatory for non-road transport',
      });
    } else if (trimmedDocNo.length > 16) {
      flags.push({
        code: 'INVALID_TRANS_DOC_NO',
        severity: 'blocking',
        field: 'transDocNo',
        message: 'Transport document number must not exceed 16 characters',
      });
    }

    if (trimmedDocDate.length === 0) {
      flags.push({
        code: 'MISSING_TRANS_DOC_DATE',
        severity: 'blocking',
        field: 'transDocDate',
        message: 'Transport document date is mandatory for non-road transport',
      });
    } else if (!isValidDateString(trimmedDocDate)) {
      flags.push({
        code: 'INVALID_TRANS_DOC_DATE',
        severity: 'blocking',
        field: 'transDocDate',
        message: `Invalid transport document date '${partB.transDocDate}'; expected YYYY-MM-DD`,
      });
    }
  }

  const hasBlocking = flags.some((f) => f.severity === 'blocking');
  return {
    valid: !hasBlocking,
    flags,
  };
}
