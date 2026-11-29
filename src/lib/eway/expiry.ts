import type { EwayBillRecord, EwayPartA, EwayPartB, EwayStatus } from './types';
import { getEwayRulesConfig } from './rules';

/**
 * Cockpit / calendar warning window before E-Way Bill expiry (hours).
 */
export const EWAY_EXPIRING_SOON_HOURS = 6;

export type EwayExpiryClassification =
  | 'expiring_soon'
  | 'expired_extensible'
  | 'expired_closed'
  | 'active'
  | 'not_applicable';

export interface EwayExpiryBillInput {
  id: string;
  clientId: string;
  status: EwayStatus;
  validUntil: string | null;
  ewbNumber?: string | null;
  distanceKm?: number | null;
  partA?: Partial<EwayPartA>;
  partB?: Partial<EwayPartB>;
  clientName?: string;
  clientGstin?: string;
}

export interface EwayExpiryDetails {
  classification: EwayExpiryClassification;
  hoursRemaining: number | null;
  extensionDeadlineIso: string | null;
}

export interface EwayCalendarItem {
  id: string;
  ewayBillId: string;
  clientId: string;
  clientName: string;
  gstin: string;
  event: 'E-Way Bill Expiry' | 'E-Way Bill Extension Window';
  eventDetail: string;
  statutoryDate: Date;
  statutoryDay: number;
  statutoryDateFormatted: string;
  daysRemaining: number;
  hoursRemaining: number;
  expiryStatus: Exclude<EwayExpiryClassification, 'not_applicable'>;
  ewbNumber: string | null;
  docNo: string | null;
  validUntil: string;
  extensionDeadlineIso: string;
}

export interface UrgentEwayBillSummary {
  id: string;
  clientId: string;
  ewbNumber: string | null;
  docNo: string | null;
  validUntil: string | null;
  expiryStatus: EwayExpiryClassification;
  needsPartB: boolean;
  hoursRemaining: number | null;
}

export interface CockpitEwayAlertsSummary {
  expiringWithin6hCount: number;
  expiredExtensibleCount: number;
  needsPartBCount: number;
  urgentBills: UrgentEwayBillSummary[];
}

const MONTH_NAMES_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function resolveNowDate(now?: Date | string): Date {
  if (!now) return new Date();
  return now instanceof Date ? now : new Date(now);
}

function formatDateShort(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = MONTH_NAMES_SHORT[date.getMonth()];
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
}

/**
 * Evaluates an E-Way Bill's expiry classification, hours remaining, and
 * statutory extension window deadline (read from src/lib/rules/eway.json).
 */
export function getEwayExpiryDetails(
  bill: Pick<EwayBillRecord, 'status' | 'validUntil'> | EwayExpiryBillInput,
  now?: Date | string
): EwayExpiryDetails {
  if (bill.status !== 'generated' && bill.status !== 'expired') {
    return {
      classification: 'not_applicable',
      hoursRemaining: null,
      extensionDeadlineIso: null,
    };
  }

  if (!bill.validUntil) {
    return {
      classification: bill.status === 'expired' ? 'expired_closed' : 'not_applicable',
      hoursRemaining: null,
      extensionDeadlineIso: null,
    };
  }

  const validUntilMs = Date.parse(bill.validUntil);
  const nowMs = resolveNowDate(now).getTime();
  if (Number.isNaN(validUntilMs) || Number.isNaN(nowMs)) {
    return {
      classification: 'not_applicable',
      hoursRemaining: null,
      extensionDeadlineIso: null,
    };
  }

  const cfg = getEwayRulesConfig();
  const afterExpiryHours = cfg.rules.extension_window.after_expiry_hours;
  const extensionAfterMs = afterExpiryHours * 60 * 60 * 1000;
  const expiringSoonMs = EWAY_EXPIRING_SOON_HOURS * 60 * 60 * 1000;

  const msRemaining = validUntilMs - nowMs;
  const hoursRemaining = Math.round((msRemaining / (60 * 60 * 1000)) * 100) / 100;
  const extensionDeadlineIso = new Date(validUntilMs + extensionAfterMs).toISOString();

  if (msRemaining > expiringSoonMs) {
    return {
      classification: bill.status === 'expired' ? 'expired_closed' : 'active',
      hoursRemaining,
      extensionDeadlineIso,
    };
  }

  if (msRemaining > 0) {
    return {
      classification: 'expiring_soon',
      hoursRemaining,
      extensionDeadlineIso,
    };
  }

  if (msRemaining >= -extensionAfterMs) {
    return {
      classification: 'expired_extensible',
      hoursRemaining,
      extensionDeadlineIso,
    };
  }

  return {
    classification: 'expired_closed',
    hoursRemaining,
    extensionDeadlineIso,
  };
}

/**
 * Classifies an E-Way Bill into:
 * - 'expiring_soon': valid and within 6 hours of expiry
 * - 'expired_extensible': expired, within statutory extension window (rules.extension_window.after_expiry_hours)
 * - 'expired_closed': expired past the extension window
 * - 'active': valid with more than 6 hours remaining
 * - 'not_applicable': draft/ready/needs_eway/cancelled or missing validity timestamp
 */
export function classifyEwayExpiry(
  bill: Pick<EwayBillRecord, 'status' | 'validUntil'> | EwayExpiryBillInput,
  now?: Date | string
): EwayExpiryClassification {
  return getEwayExpiryDetails(bill, now).classification;
}

/**
 * Determines whether an E-Way Bill is missing Part B transport/vehicle details,
 * respecting the intra-state short-distance exemption from rules.json.
 */
export function isEwayMissingPartB(bill: EwayExpiryBillInput): boolean {
  if (bill.status === 'cancelled' || bill.status === 'expired') {
    return false;
  }

  const hasVehicle = Boolean(bill.partB?.vehicleNo && bill.partB.vehicleNo.trim().length > 0);
  const hasTransDoc = Boolean(bill.partB?.transDocNo && bill.partB.transDocNo.trim().length > 0);
  if (hasVehicle || hasTransDoc) {
    return false;
  }

  const cfg = getEwayRulesConfig();
  const shortDistRule = cfg.rules.part_b_short_distance;
  const distanceKm = bill.distanceKm ?? bill.partB?.transDistanceKm ?? null;
  const fromState = bill.partA?.actualFromStateCode ?? bill.partA?.fromStateCode;
  const toState = bill.partA?.actualToStateCode ?? bill.partA?.toStateCode;

  if (
    distanceKm !== null &&
    distanceKm <= shortDistRule.max_distance_km &&
    (!shortDistRule.requires_same_state || (fromState !== undefined && toState !== undefined && fromState === toState))
  ) {
    return false;
  }

  return true;
}

/**
 * Maps E-Way bills with validity timestamps to deadline/calendar items
 * compatible with /app/calendar and cockpit deadline views.
 */
export function toEwayCalendarItems(
  bills: EwayExpiryBillInput[],
  now?: Date | string
): EwayCalendarItem[] {
  const refDate = resolveNowDate(now);
  const items: EwayCalendarItem[] = [];

  for (const bill of bills) {
    const details = getEwayExpiryDetails(bill, refDate);
    if (
      details.classification === 'not_applicable' ||
      !bill.validUntil ||
      details.hoursRemaining === null ||
      !details.extensionDeadlineIso
    ) {
      continue;
    }

    const validDate = new Date(bill.validUntil);
    const refMidnight = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate()).getTime();
    const validMidnight = new Date(validDate.getFullYear(), validDate.getMonth(), validDate.getDate()).getTime();
    const daysRemaining = Math.round((validMidnight - refMidnight) / (1000 * 60 * 60 * 24));

    const docNo = bill.partA?.docNo ?? null;
    const ewbLabel = bill.ewbNumber ? `EWB ${bill.ewbNumber}` : docNo ? `Invoice ${docNo}` : 'E-Way Bill';

    const isExtensionWindow = details.classification === 'expired_extensible';
    const eventDetail = isExtensionWindow
      ? `${ewbLabel} expired — extension window open until ${formatDateShort(new Date(details.extensionDeadlineIso))}`
      : details.classification === 'expiring_soon'
        ? `${ewbLabel} expires within ${Math.max(0, Math.ceil(details.hoursRemaining))}h`
        : details.classification === 'expired_closed'
          ? `${ewbLabel} expired (extension window closed)`
          : `${ewbLabel} valid until ${formatDateShort(validDate)}`;

    items.push({
      id: `eway-${bill.id}`,
      ewayBillId: bill.id,
      clientId: bill.clientId,
      clientName: bill.clientName ?? bill.partA?.fromTrdName ?? 'Client',
      gstin: bill.clientGstin ?? bill.partA?.userGstin ?? '',
      event: isExtensionWindow ? 'E-Way Bill Extension Window' : 'E-Way Bill Expiry',
      eventDetail,
      statutoryDate: validDate,
      statutoryDay: validDate.getDate(),
      statutoryDateFormatted: formatDateShort(validDate),
      daysRemaining,
      hoursRemaining: details.hoursRemaining,
      expiryStatus: details.classification,
      ewbNumber: bill.ewbNumber ?? null,
      docNo,
      validUntil: bill.validUntil,
      extensionDeadlineIso: details.extensionDeadlineIso,
    });
  }

  return items.sort((a, b) => a.statutoryDate.getTime() - b.statutoryDate.getTime());
}

/**
 * Summarizes E-Way Bill alerts for the practitioner cockpit overview.
 */
export function summarizeCockpitEwayAlerts(
  bills: EwayExpiryBillInput[],
  now?: Date | string
): CockpitEwayAlertsSummary {
  let expiringWithin6hCount = 0;
  let expiredExtensibleCount = 0;
  let needsPartBCount = 0;
  const urgentBills: UrgentEwayBillSummary[] = [];

  for (const bill of bills) {
    const details = getEwayExpiryDetails(bill, now);
    const needsPartB = isEwayMissingPartB(bill);

    if (details.classification === 'expiring_soon') {
      expiringWithin6hCount += 1;
    } else if (details.classification === 'expired_extensible') {
      expiredExtensibleCount += 1;
    }

    if (needsPartB) {
      needsPartBCount += 1;
    }

    if (
      details.classification === 'expiring_soon' ||
      details.classification === 'expired_extensible' ||
      needsPartB
    ) {
      urgentBills.push({
        id: bill.id,
        clientId: bill.clientId,
        ewbNumber: bill.ewbNumber ?? null,
        docNo: bill.partA?.docNo ?? null,
        validUntil: bill.validUntil,
        expiryStatus: details.classification,
        needsPartB,
        hoursRemaining: details.hoursRemaining,
      });
    }
  }

  const priorityOrder: Record<EwayExpiryClassification, number> = {
    expired_extensible: 0,
    expiring_soon: 1,
    active: 2,
    not_applicable: 3,
    expired_closed: 4,
  };

  urgentBills.sort((a, b) => {
    const diff = priorityOrder[a.expiryStatus] - priorityOrder[b.expiryStatus];
    if (diff !== 0) return diff;
    return (a.hoursRemaining ?? Infinity) - (b.hoursRemaining ?? Infinity);
  });

  return {
    expiringWithin6hCount,
    expiredExtensibleCount,
    needsPartBCount,
    urgentBills,
  };
}
