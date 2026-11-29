/**
 * Normalization utilities for invoice text, numbers, and GSTIN identifiers.
 * Pure, deterministic functions without external side-effects.
 */

import { validateGstin, calculateGstinChecksum } from '@/lib/gst/gstin';

/**
 * Validates whether a candidate GSTIN string is valid under GSTN rules.
 */
export function isValidGstin(gstin: string): boolean {
  if (!gstin || typeof gstin !== 'string') return false;
  return validateGstin(gstin).valid;
}

export { normalizeInvoiceNo } from '@/lib/gstr2b/normalize';

const LOOKALIKE_TO_DIGIT: Record<string, string> = {
  O: '0',
  o: '0',
  Q: '0',
  D: '0',
  I: '1',
  l: '1',
  i: '1',
  L: '1',
  Z: '2',
  z: '2',
  S: '5',
  s: '5',
  B: '8',
  b: '8',
  G: '6',
  T: '7',
};

const LOOKALIKE_TO_ALPHA: Record<string, string> = {
  '0': 'O',
  '1': 'I',
  '2': 'Z',
  '5': 'S',
  '8': 'B',
  '6': 'G',
};

const LOOKALIKE_SETS: string[][] = [
  ['0', 'O', 'Q', 'D'],
  ['1', 'I', 'L'],
  ['2', 'Z'],
  ['5', 'S'],
  ['8', 'B'],
  ['6', 'G'],
];

function isLookAlike(c1: string, c2: string): boolean {
  const u1 = c1.toUpperCase();
  const u2 = c2.toUpperCase();
  if (u1 === u2) return true;
  for (const set of LOOKALIKE_SETS) {
    if (set.includes(u1) && set.includes(u2)) {
      return true;
    }
  }
  return false;
}

export interface GstinRepairResult {
  repairedGstin: string;
  repaired: boolean;
}

/**
 * Repairs look-alike OCR character errors in a GSTIN string:
 * - Pos 1-2 (state code): must be digits (0/O, 1/I, 8/B, 5/S, 2/Z)
 * - Pos 3-7 (PAN letters): must be uppercase alpha
 * - Pos 8-11 (PAN digits): must be digits
 * - Pos 12 (PAN letter): must be alpha
 * - Pos 13 (entity count): must be 1-9 or A-Z
 * - Pos 14: must be 'Z'
 * - Pos 15: checksum character
 *
 * Rules:
 * - A repair is ONLY accepted if isValidGstin(candidate) passes Luhn Mod-36 checksum.
 * - If knownSuppliers is supplied and non-empty, the candidate must exist in knownSuppliers.
 */
export function suggestGstinRepair(
  rawGstin: string | null | undefined,
  knownSuppliers?: string[]
): GstinRepairResult {
  if (!rawGstin || typeof rawGstin !== 'string') {
    return { repairedGstin: '', repaired: false };
  }

  const cleaned = rawGstin.trim().replace(/[\s-]/g, '').toUpperCase();
  if (cleaned.length !== 15) {
    return { repairedGstin: cleaned, repaired: false };
  }

  // 1. If knownSuppliers is provided, check against known suppliers
  if (knownSuppliers && knownSuppliers.length > 0) {
    const normalizedSuppliers = knownSuppliers
      .map((s) => s.trim().toUpperCase())
      .filter((s) => s.length === 15 && isValidGstin(s));

    // If already exactly matching a known supplier
    if (normalizedSuppliers.includes(cleaned)) {
      return { repairedGstin: cleaned, repaired: false };
    }

    // Find if any known supplier matches cleaned via look-alikes
    let bestSupplier: string | null = null;
    let minDiffs = Infinity;

    for (const supp of normalizedSuppliers) {
      let diffs = 0;
      let match = true;
      for (let i = 0; i < 15; i++) {
        if (cleaned[i] !== supp[i]) {
          if (isLookAlike(cleaned[i], supp[i])) {
            diffs++;
          } else {
            match = false;
            break;
          }
        }
      }
      if (match && diffs > 0 && diffs < minDiffs) {
        minDiffs = diffs;
        bestSupplier = supp;
      }
    }

    if (bestSupplier) {
      return { repairedGstin: bestSupplier, repaired: true };
    }

    // If knownSuppliers was provided but none matched, do not repair
    return { repairedGstin: cleaned, repaired: false };
  }

  // 2. If no knownSuppliers provided:
  if (isValidGstin(cleaned)) {
    return { repairedGstin: cleaned, repaired: false };
  }

  // Attempt look-alike repairs based on positional rules
  const chars = cleaned.split('');

  // Pos 0, 1: State code digits (0/O, 1/I, 8/B, 5/S, 2/Z)
  for (let i = 0; i <= 1; i++) {
    if (!/[0-9]/.test(chars[i]) && LOOKALIKE_TO_DIGIT[chars[i]]) {
      chars[i] = LOOKALIKE_TO_DIGIT[chars[i]];
    }
  }

  // Pos 2-6: PAN letters (0->O, 1->I, 8->B, 5->S, 2->Z, 6->G)
  for (let i = 2; i <= 6; i++) {
    if (!/[A-Z]/.test(chars[i]) && LOOKALIKE_TO_ALPHA[chars[i]]) {
      chars[i] = LOOKALIKE_TO_ALPHA[chars[i]];
    }
  }

  // Pos 7-10: PAN digits
  for (let i = 7; i <= 10; i++) {
    if (!/[0-9]/.test(chars[i]) && LOOKALIKE_TO_DIGIT[chars[i]]) {
      chars[i] = LOOKALIKE_TO_DIGIT[chars[i]];
    }
  }

  // Pos 11: PAN letter
  if (!/[A-Z]/.test(chars[11]) && LOOKALIKE_TO_ALPHA[chars[11]]) {
    chars[11] = LOOKALIKE_TO_ALPHA[chars[11]];
  }

  // Pos 12: Entity count (1-9 or A-Z)
  if (chars[12] === '0') {
    chars[12] = 'O';
  }

  // Pos 13: Must be 'Z'
  if (chars[13] !== 'Z') {
    chars[13] = 'Z';
  }

  // Check candidate with original 15th character
  const candidate1 = chars.join('');
  if (candidate1 !== cleaned && isValidGstin(candidate1)) {
    return { repairedGstin: candidate1, repaired: true };
  }

  // Also check if 15th character (checksum) was misread as a look-alike
  const first14 = candidate1.slice(0, 14);
  try {
    const expectedChecksum = calculateGstinChecksum(first14);
    if (isLookAlike(chars[14], expectedChecksum)) {
      const candidate2 = first14 + expectedChecksum;
      if (candidate2 !== cleaned && isValidGstin(candidate2)) {
        return { repairedGstin: candidate2, repaired: true };
      }
    }
  } catch {
    // Ignore checksum calculation failures
  }

  return { repairedGstin: cleaned, repaired: false };
}
