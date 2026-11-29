/**
 * Normalization utilities for numbers and currency amounts in Indian invoices.
 * Pure, deterministic functions without external side-effects.
 */

/**
 * Rounds a number to exactly 2 decimal places using symmetric half-up rounding.
 */
export function round2(num: number): number {
  if (!Number.isFinite(num)) {
    return 0;
  }
  const sign = num < 0 ? -1 : 1;
  return sign * (Math.round((Math.abs(num) + Number.EPSILON) * 100) / 100);
}

/**
 * Parses an Indian currency or numeric string / number into a standardized number.
 * - Maps Devanagari digits (०-९) to ASCII (0-9).
 * - Handles Indian comma notation (e.g. "1,00,000.50").
 * - Strips currency signs ("₹", "Rs.", "Rs", "INR", "/-").
 * - Handles negative amounts including accounting parentheses e.g. "(1,000.00)".
 * - Rounds result to 2 decimal places.
 */
export function parseIndianNumber(str: string | number | null | undefined): number {
  if (str === null || str === undefined) {
    return 0;
  }

  if (typeof str === 'number') {
    return round2(str);
  }

  let s = String(str).trim();
  if (s.length === 0) {
    return 0;
  }

  // 1. Map Devanagari digits (०-९) to ASCII (0-9)
  s = s.replace(/[०-९]/g, (ch) => String(ch.charCodeAt(0) - 0x0966));

  // 2. Check for accounting parentheses for negative values: (1,234.50)
  let isNegative = false;
  const parenMatch = s.match(/^\((.*)\)$/);
  if (parenMatch) {
    isNegative = true;
    s = parenMatch[1].trim();
  }

  // 3. Strip currency words, signs, and paise suffixes: ₹, Rs., Rs, INR, /-
  s = s.replace(/₹|INR|Rs\.?|\bRupees\b|\bRupee\b/gi, ' ');
  s = s.replace(/\/[-=]/g, ' ');

  // 4. Handle leading minus or plus
  s = s.trim();
  if (s.startsWith('-')) {
    isNegative = true;
    s = s.slice(1).trim();
  } else if (s.startsWith('+')) {
    s = s.slice(1).trim();
  }

  // 5. Remove commas and internal whitespace
  s = s.replace(/,/g, '').replace(/\s+/g, '');

  if (s.length === 0) {
    return 0;
  }

  const parsed = parseFloat(s);
  if (Number.isNaN(parsed)) {
    return 0;
  }

  const finalVal = isNegative ? -parsed : parsed;
  return round2(finalVal);
}
