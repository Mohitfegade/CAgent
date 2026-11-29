import { getEwayRulesConfig } from './rules';
import type { EwayRulesConfig, EwayVehicleType } from './types';

/** IST is fixed at UTC+05:30 with no Daylight Saving Time. */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const MS_PER_HOUR = 3_600_000;

export interface CalculateEwayValidityInput {
  generatedAt: Date | string;
  distanceKm: number;
  vehicleType: EwayVehicleType;
  config?: EwayRulesConfig;
}

export interface EwayValidityResult {
  validityDays: number;
  validUntilIso: string;
  istExpiryDisplay: string;
}

export interface CheckExtensionWindowInput {
  validUntil: Date | string;
  now?: Date | string;
  config?: EwayRulesConfig;
}

export type EwayExtensionWindowStatus = 'too_early' | 'open' | 'closed';

export interface EwayExtensionWindowResult {
  canExtend: boolean;
  windowOpensAtIso: string;
  windowClosesAtIso: string;
  status: EwayExtensionWindowStatus;
}

function toValidDate(value: Date | string, label: string): Date {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid ${label} timestamp`);
  }
  return date;
}

/**
 * Calculates E-Way Bill validity days and expiry timestamp in IST (UTC+05:30).
 *
 * Under CGST Rule 138(10), 1 day is granted for every 200 km (Regular) or 20 km (ODC),
 * or part thereof, with a minimum of 1 day. An E-Way Bill generated on IST day D with
 * N days of validity expires at 23:59:59 IST on IST day (D + N).
 */
export function calculateEwayValidity(
  input: CalculateEwayValidityInput
): EwayValidityResult {
  if (!Number.isFinite(input.distanceKm) || input.distanceKm < 0) {
    throw new RangeError('distanceKm must be a non-negative finite number');
  }

  const cfg = input.config ?? getEwayRulesConfig();
  const {
    regular_km_per_day,
    odc_km_per_day,
    first_day_minimum_days,
    expiry_time_ist,
  } = cfg.rules.validity_km_per_day;

  const kmPerDay =
    input.vehicleType === 'O' ? odc_km_per_day : regular_km_per_day;

  const computedDays =
    input.distanceKm === 0
      ? first_day_minimum_days
      : Math.ceil(input.distanceKm / kmPerDay);
  const validityDays = Math.max(first_day_minimum_days, computedDays);

  const genDate = toValidDate(input.generatedAt, 'generatedAt');
  const istShifted = new Date(genDate.getTime() + IST_OFFSET_MS);

  const istYear = istShifted.getUTCFullYear();
  const istMonth = istShifted.getUTCMonth();
  const istDay = istShifted.getUTCDate();

  // Expiry is 23:59:59.000 IST on (istDay + validityDays)
  const expiryIstShiftedMs = Date.UTC(
    istYear,
    istMonth,
    istDay + validityDays,
    23,
    59,
    59,
    0
  );
  const expiryUtcMs = expiryIstShiftedMs - IST_OFFSET_MS;
  const expiryIstDate = new Date(expiryIstShiftedMs);

  const dd = String(expiryIstDate.getUTCDate()).padStart(2, '0');
  const mm = String(expiryIstDate.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = String(expiryIstDate.getUTCFullYear());

  return {
    validityDays,
    validUntilIso: new Date(expiryUtcMs).toISOString(),
    istExpiryDisplay: `${dd}/${mm}/${yyyy} ${expiry_time_ist} IST`,
  };
}

/**
 * Checks whether the E-Way Bill validity extension window is currently open.
 * Under CGST Rule 138(10) third proviso, an EWB can be extended within
 * `before_expiry_hours` (8h) before expiry and `after_expiry_hours` (8h) after expiry.
 */
export function checkExtensionWindow(
  input: CheckExtensionWindowInput
): EwayExtensionWindowResult {
  const cfg = input.config ?? getEwayRulesConfig();
  const { before_expiry_hours, after_expiry_hours } =
    cfg.rules.extension_window;

  const validUntilDate = toValidDate(input.validUntil, 'validUntil');
  const nowDate = input.now ? toValidDate(input.now, 'now') : new Date();

  const windowOpensAtMs =
    validUntilDate.getTime() - before_expiry_hours * MS_PER_HOUR;
  const windowClosesAtMs =
    validUntilDate.getTime() + after_expiry_hours * MS_PER_HOUR;
  const nowMs = nowDate.getTime();

  let status: EwayExtensionWindowStatus;
  if (nowMs < windowOpensAtMs) {
    status = 'too_early';
  } else if (nowMs <= windowClosesAtMs) {
    status = 'open';
  } else {
    status = 'closed';
  }

  return {
    canExtend: status === 'open',
    windowOpensAtIso: new Date(windowOpensAtMs).toISOString(),
    windowClosesAtIso: new Date(windowClosesAtMs).toISOString(),
    status,
  };
}
