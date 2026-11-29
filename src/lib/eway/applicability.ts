import { getEwayRulesConfig, resolveEwayThresholdPaise } from './rules';
import type {
  EwayRulesConfig,
  EwayStatus,
  EwayValidationFlag,
} from './types';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const MS_PER_DAY = 86_400_000;

export type EwaySupplyKind = 'goods' | 'services' | 'mixed';

export type EwayApplicabilityReason =
  | 'SERVICES_EXEMPT'
  | 'ALREADY_HAS_EWB'
  | 'BELOW_THRESHOLD'
  | 'EXCEEDS_THRESHOLD';

export interface EwayApplicabilityInput {
  /** Consignment total value including taxes, in integer paise. */
  totalValueInclTaxPaise: number;
  fromStateCode: string | number;
  toStateCode: string | number;
  mainHsnCode?: string | null;
  supplyKind?: EwaySupplyKind;
  existingEwbNumber?: string | null;
  existingEwbStatus?: EwayStatus | null;
  /** Document date in YYYY-MM-DD format. */
  docDate?: string | null;
  /** Reference date for document age check (defaults to today in IST). */
  referenceDate?: string | Date;
  config?: EwayRulesConfig;
}

export interface EwayApplicabilityResult {
  applicable: boolean;
  reason: EwayApplicabilityReason;
  thresholdPaise: number;
  isStateOverride: boolean;
  citation: string;
  flags: EwayValidationFlag[];
}

/**
 * Parses a YYYY-MM-DD date string into UTC midnight milliseconds.
 * Returns null if the string is not a valid calendar date.
 */
function parseIsoDateToUtcMidnightMs(dateStr: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return utcMs;
}

/**
 * Resolves a reference Date or ISO date string into an IST calendar date's UTC midnight ms.
 */
function resolveReferenceIstMidnightMs(referenceDate?: string | Date): number {
  if (typeof referenceDate === 'string') {
    const parsedDateOnly = parseIsoDateToUtcMidnightMs(referenceDate);
    if (parsedDateOnly !== null) {
      return parsedDateOnly;
    }
    const parsedTimestamp = new Date(referenceDate);
    if (!Number.isNaN(parsedTimestamp.getTime())) {
      const ist = new Date(parsedTimestamp.getTime() + IST_OFFSET_MS);
      return Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate());
    }
  }

  const base = referenceDate instanceof Date ? referenceDate : new Date();
  const ist = new Date(base.getTime() + IST_OFFSET_MS);
  return Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate());
}

/**
 * Checks whether an E-Way Bill is required for a consignment under CGST Rule 138(1),
 * and surfaces blocking validation flags (e.g. missing HSN or document age > 180 days).
 *
 * All monetary comparisons use integer paise.
 */
export function checkEwayApplicability(
  input: EwayApplicabilityInput
): EwayApplicabilityResult {
  const cfg = input.config ?? getEwayRulesConfig();
  const { thresholdPaise, isStateOverride, citation } =
    resolveEwayThresholdPaise({
      fromStateCode: input.fromStateCode,
      toStateCode: input.toStateCode,
      config: cfg,
    });

  const cleanHsn = (input.mainHsnCode ?? '').trim();

  // 1. Services (SAC starting with '99' or explicit supplyKind === 'services') are exempt
  if (input.supplyKind === 'services' || cleanHsn.startsWith('99')) {
    return {
      applicable: false,
      reason: 'SERVICES_EXEMPT',
      thresholdPaise,
      isStateOverride,
      citation,
      flags: [],
    };
  }

  // 2. Active E-Way Bill already exists
  const hasEwbNumber = Boolean(input.existingEwbNumber?.trim());
  const isInactiveStatus =
    input.existingEwbStatus === 'cancelled' ||
    input.existingEwbStatus === 'expired';
  if (hasEwbNumber && !isInactiveStatus) {
    return {
      applicable: false,
      reason: 'ALREADY_HAS_EWB',
      thresholdPaise,
      isStateOverride,
      citation,
      flags: [],
    };
  }

  // 3. Consignment value <= threshold does not require E-Way Bill (Rule 138(1): "exceeding")
  if (input.totalValueInclTaxPaise <= thresholdPaise) {
    return {
      applicable: false,
      reason: 'BELOW_THRESHOLD',
      thresholdPaise,
      isStateOverride,
      citation,
      flags: [],
    };
  }

  // 4. Value exceeds threshold -> E-Way Bill is applicable; check blocking flags
  const flags: EwayValidationFlag[] = [];

  if (!cleanHsn || cleanHsn.length < 4 || !/^\d+$/.test(cleanHsn)) {
    flags.push({
      code: 'MISSING_HSN',
      severity: 'blocking',
      field: 'mainHsnCode',
      message: 'A valid HSN code (at least 4 digits) is required for E-Way Bill generation.',
    });
  }

  if (input.docDate) {
    const docUtcMidnightMs = parseIsoDateToUtcMidnightMs(input.docDate);
    if (docUtcMidnightMs !== null) {
      const refUtcMidnightMs = resolveReferenceIstMidnightMs(input.referenceDate);
      const ageDays = Math.floor((refUtcMidnightMs - docUtcMidnightMs) / MS_PER_DAY);
      const maxDays = cfg.rules.max_document_age.max_days;
      if (ageDays > maxDays) {
        flags.push({
          code: 'DOC_TOO_OLD',
          severity: 'blocking',
          field: 'docDate',
          message: `Document date is ${ageDays} days old, exceeding the ${maxDays}-day limit (${cfg.rules.max_document_age.citation}).`,
        });
      }
    }
  }

  return {
    applicable: true,
    reason: 'EXCEEDS_THRESHOLD',
    thresholdPaise,
    isStateOverride,
    citation,
    flags,
  };
}
