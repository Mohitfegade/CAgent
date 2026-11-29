/**
 * Normalization utilities for invoice dates.
 * Pure, deterministic functions supporting standard Indian invoice formats.
 */

export interface NormalizedDateResult {
  normalized: string | null; // ISO YYYY-MM-DD or null
  unreadable: boolean;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function isValidDateParts(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2100) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;

  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const daysInMonth = [31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];

  return day <= daysInMonth;
}

function formatIso(year: number, month: number, day: number): string {
  const yyyy = String(year).padStart(4, '0');
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Normalizes an invoice date string to ISO format (YYYY-MM-DD).
 *
 * Supported formats:
 * - DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY
 * - DD/MM/YY, DD-MM-YY, DD.MM.YY
 * - YYYY-MM-DD, YYYY/MM/DD, YYYY.MM.DD
 * - Written month formats: "12-Oct-2024", "15 November 2024", "12th October 2024", "Oct 12, 2024"
 * - Devanagari numerals (e.g. १२/१०/२०२४)
 */
export function normalizeInvoiceDate(raw: string | null | undefined): NormalizedDateResult {
  if (!raw || typeof raw !== 'string') {
    return { normalized: null, unreadable: true };
  }

  let s = raw.trim();
  if (s.length === 0) {
    return { normalized: null, unreadable: true };
  }

  // 1. Map Devanagari numerals (०-९) to ASCII (0-9)
  s = s.replace(/[०-९]/g, (ch) => String(ch.charCodeAt(0) - 0x0966));

  // 2. Strip optional time components: e.g. "12/10/2024 10:30:00", "12-Oct-2024 at 2:00 PM"
  s = s.replace(/T\d{2}:\d{2}:\d{2}.*$/i, '');
  s = s.replace(/\s+(at\s+)?\d{1,2}:\d{2}(:\d{2})?(\s*(am|pm))?$/i, '');
  s = s.trim();

  // 3. Strip ordinal indicators: 1st, 2nd, 3rd, 4th -> 1, 2, 3, 4
  s = s.replace(/(\d+)(st|nd|rd|th)\b/gi, '$1');

  // Pattern 1: ISO YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD
  const isoMatch = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const month = parseInt(isoMatch[2], 10);
    const day = parseInt(isoMatch[3], 10);
    if (isValidDateParts(year, month, day)) {
      return { normalized: formatIso(year, month, day), unreadable: false };
    }
    return { normalized: null, unreadable: true };
  }

  // Pattern 2: Written month, Day first: "12-Oct-2024", "15 November 2024", "12 Oct, 2024"
  const dayMonthNameMatch = s.match(/^(\d{1,2})[-/.\s]+([A-Za-z]+)[-/.,\s]+(\d{2,4})$/);
  if (dayMonthNameMatch) {
    const day = parseInt(dayMonthNameMatch[1], 10);
    const monthStr = dayMonthNameMatch[2].toLowerCase();
    let year = parseInt(dayMonthNameMatch[3], 10);
    if (year < 100) {
      year += year <= 50 ? 2000 : 1900;
    }
    const month = MONTH_MAP[monthStr];
    if (month && isValidDateParts(year, month, day)) {
      return { normalized: formatIso(year, month, day), unreadable: false };
    }
    return { normalized: null, unreadable: true };
  }

  // Pattern 3: Written month, Month first: "Oct 12, 2024", "November 15 2024"
  const monthNameDayMatch = s.match(/^([A-Za-z]+)[-/.\s]+(\d{1,2})[-/.,\s]+(\d{2,4})$/);
  if (monthNameDayMatch) {
    const monthStr = monthNameDayMatch[1].toLowerCase();
    const day = parseInt(monthNameDayMatch[2], 10);
    let year = parseInt(monthNameDayMatch[3], 10);
    if (year < 100) {
      year += year <= 50 ? 2000 : 1900;
    }
    const month = MONTH_MAP[monthStr];
    if (month && isValidDateParts(year, month, day)) {
      return { normalized: formatIso(year, month, day), unreadable: false };
    }
    return { normalized: null, unreadable: true };
  }

  // Pattern 4: DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, DD/MM/YY
  const dmyMatch = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10);
    let year = parseInt(dmyMatch[3], 10);
    if (year < 100) {
      year += year <= 50 ? 2000 : 1900;
    }
    if (isValidDateParts(year, month, day)) {
      return { normalized: formatIso(year, month, day), unreadable: false };
    }
    return { normalized: null, unreadable: true };
  }

  return { normalized: null, unreadable: true };
}
