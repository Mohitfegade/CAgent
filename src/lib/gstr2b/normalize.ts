/**
 * GSTR-2B & Invoice Normalization Utilities
 *
 * Canonical implementation of invoice number normalization used across
 * GSTR-2B ingestion, purchase register matching, and multi-pass reconciliation.
 */

/**
 * Normalizes an invoice or credit/debit note number:
 * 1. Maps Devanagari digits (०-९) to ASCII (0-9).
 * 2. Trims whitespace and converts to uppercase.
 * 3. Strips whitespace and separator characters (/ - _ \ . : # ,).
 * 4. Removes leading zeros per segment (e.g. '00123' -> '123', 'INV/0045/26' -> 'INV4526',
 *    'INV / 2024 - 001' -> 'INV20241', '000' -> '0').
 * 5. Retains only alphanumeric characters (A-Z, 0-9).
 * 6. Returns '' if input is null, undefined, empty, or contains no alphanumeric characters.
 *
 * @param raw - Raw document/invoice number string
 * @returns Canonical normalized document number
 */
export function normalizeInvoiceNo(raw: string | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  const str = typeof raw === 'string' ? raw : String(raw);

  // 1. Map Devanagari digits (०-९) to ASCII (0-9)
  const mapped = str.replace(/[०-९]/g, (ch) => String(ch.charCodeAt(0) - 0x0966));
  const upper = mapped.trim().toUpperCase();
  if (!upper) return '';

  // 2. Split by common punctuation separators and whitespace
  const segments = upper.split(/[\s/\-_\\.:#,]+/);

  // 3. Clean each segment: keep alphanumerics, strip leading zeros
  const cleanedSegments = segments
    .map((seg) => {
      const alphaNum = seg.replace(/[^A-Z0-9]/g, '');
      if (!alphaNum) return '';
      const withoutLeading = alphaNum.replace(/^0+/, '');
      return withoutLeading.length > 0 ? withoutLeading : '0';
    })
    .filter((seg) => seg.length > 0);

  if (cleanedSegments.length === 0) return '';

  const joined = cleanedSegments.join('');
  const finalNorm = joined.replace(/^0+/, '');
  return finalNorm.length > 0 ? finalNorm : '0';
}

/**
 * Normalizes a 15-character GSTIN to canonical uppercase trimmed format.
 */
export function normalizeGstin(raw: string | null | undefined): string {
  if (!raw) return '';
  return String(raw).trim().toUpperCase();
}

/**
 * Parses Indian portal dates in formats:
 * - DD-MM-YYYY (e.g. 14-05-2026)
 * - DD/MM/YYYY (e.g. 14/05/2026)
 * - YYYY-MM-DD (e.g. 2026-05-14)
 * Returns canonical ISO YYYY-MM-DD string.
 */
export function parsePortalDate(raw: string | null | undefined): string {
  if (!raw) return '';
  const str = String(raw).trim();

  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const ddmmyyyy = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (ddmmyyyy) {
    const day = ddmmyyyy[1].padStart(2, '0');
    const month = ddmmyyyy[2].padStart(2, '0');
    const year = ddmmyyyy[3];
    return `${year}-${month}-${day}`;
  }

  // Fallback ISO parse
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString().split('T')[0];
  }

  return str;
}
