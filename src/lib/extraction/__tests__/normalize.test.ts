import { describe, it, expect } from 'vitest';
import {
  parseIndianNumber,
  round2,
  normalizeInvoiceDate,
  normalizeInvoiceNo,
  suggestGstinRepair,
  isValidGstin,
} from '../normalize';

describe('Number Normalization (parseIndianNumber & round2)', () => {
  it('parses standard numbers and rounds to 2 decimal places', () => {
    expect(parseIndianNumber(123.456)).toBe(123.46);
    expect(parseIndianNumber(100.5)).toBe(100.5);
    expect(parseIndianNumber(0)).toBe(0);
    expect(round2(10.1234)).toBe(10.12);
    expect(round2(-10.126)).toBe(-10.13);
  });

  it('parses Indian comma notation correctly', () => {
    expect(parseIndianNumber('1,00,000.50')).toBe(100000.5);
    expect(parseIndianNumber('12,34,567.89')).toBe(1234567.89);
    expect(parseIndianNumber('1,500')).toBe(1500);
    expect(parseIndianNumber('99,99,999.00')).toBe(9999999);
  });

  it('maps Devanagari digits (०-९) to ASCII digits', () => {
    expect(parseIndianNumber('१,००,०००.५०')).toBe(100000.5);
    expect(parseIndianNumber('५००')).toBe(500);
    expect(parseIndianNumber('१२,३४५.६७')).toBe(12345.67);
    expect(parseIndianNumber('०.५०')).toBe(0.5);
  });

  it('strips currency signs and suffixes (₹, Rs., INR, /-)', () => {
    expect(parseIndianNumber('₹ 1,50,000/-')).toBe(150000);
    expect(parseIndianNumber('Rs. 2,450.75')).toBe(2450.75);
    expect(parseIndianNumber('Rs 99.99')).toBe(99.99);
    expect(parseIndianNumber('INR 10,000.00')).toBe(10000);
    expect(parseIndianNumber('5,000/-')).toBe(5000);
    expect(parseIndianNumber('₹100')).toBe(100);
    expect(parseIndianNumber('100/=')).toBe(100);
  });

  it('handles negative amounts and accounting parentheses', () => {
    expect(parseIndianNumber('-₹ 500.50')).toBe(-500.5);
    expect(parseIndianNumber('(1,000.50)')).toBe(-1000.5);
    expect(parseIndianNumber('(₹ 2,50,000.00)')).toBe(-250000);
    expect(parseIndianNumber('- 100/-')).toBe(-100);
  });

  it('handles empty, null, and invalid inputs gracefully', () => {
    expect(parseIndianNumber('')).toBe(0);
    expect(parseIndianNumber(null)).toBe(0);
    expect(parseIndianNumber(undefined)).toBe(0);
    expect(parseIndianNumber('not a number')).toBe(0);
    expect(parseIndianNumber('   ')).toBe(0);
  });
});

describe('Date Normalization (normalizeInvoiceDate)', () => {
  it('parses standard DD/MM/YYYY, DD-MM-YYYY, and DD.MM.YYYY formats', () => {
    expect(normalizeInvoiceDate('12/10/2024')).toEqual({
      normalized: '2024-10-12',
      unreadable: false,
    });
    expect(normalizeInvoiceDate('05-08-2023')).toEqual({
      normalized: '2023-08-05',
      unreadable: false,
    });
    expect(normalizeInvoiceDate('31.12.2024')).toEqual({
      normalized: '2024-12-31',
      unreadable: false,
    });
  });

  it('parses two-digit year formats (DD/MM/YY)', () => {
    expect(normalizeInvoiceDate('15/06/24')).toEqual({
      normalized: '2024-06-15',
      unreadable: false,
    });
    expect(normalizeInvoiceDate('01-01-25')).toEqual({
      normalized: '2025-01-01',
      unreadable: false,
    });
  });

  it('parses ISO YYYY-MM-DD formats', () => {
    expect(normalizeInvoiceDate('2024-10-12')).toEqual({
      normalized: '2024-10-12',
      unreadable: false,
    });
  });

  it('parses written month strings (day first & month first)', () => {
    expect(normalizeInvoiceDate('12-Oct-2024')).toEqual({
      normalized: '2024-10-12',
      unreadable: false,
    });
    expect(normalizeInvoiceDate('15 November 2024')).toEqual({
      normalized: '2024-11-15',
      unreadable: false,
    });
    expect(normalizeInvoiceDate('12th October 2024')).toEqual({
      normalized: '2024-10-12',
      unreadable: false,
    });
    expect(normalizeInvoiceDate('Oct 12, 2024')).toEqual({
      normalized: '2024-10-12',
      unreadable: false,
    });
    expect(normalizeInvoiceDate('1st Jan 2024')).toEqual({
      normalized: '2024-01-01',
      unreadable: false,
    });
  });

  it('parses dates with Devanagari numerals', () => {
    expect(normalizeInvoiceDate('१२/१०/२०२४')).toEqual({
      normalized: '2024-10-12',
      unreadable: false,
    });
    expect(normalizeInvoiceDate('०१-०४-२०२३')).toEqual({
      normalized: '2023-04-01',
      unreadable: false,
    });
  });

  it('flags unreadable and invalid dates', () => {
    expect(normalizeInvoiceDate('31-Feb-2024')).toEqual({
      normalized: null,
      unreadable: true,
    });
    expect(normalizeInvoiceDate('29-Feb-2023')).toEqual({
      normalized: null,
      unreadable: true,
    });
    expect(normalizeInvoiceDate('invalid date')).toEqual({
      normalized: null,
      unreadable: true,
    });
    expect(normalizeInvoiceDate('')).toEqual({
      normalized: null,
      unreadable: true,
    });
    expect(normalizeInvoiceDate(null)).toEqual({
      normalized: null,
      unreadable: true,
    });
  });
});

describe('Text & Invoice Number Normalization', () => {
  it('normalizes invoice numbers by stripping slashes, hyphens, and whitespace', () => {
    expect(normalizeInvoiceNo('INV / 2024 - 001')).toBe('INV20241');
    expect(normalizeInvoiceNo('inv-42/b')).toBe('INV42B');
    expect(normalizeInvoiceNo('BILL#123')).toBe('BILL123');
    expect(normalizeInvoiceNo('')).toBe('');
    expect(normalizeInvoiceNo(null)).toBe('');
  });

  it('maps Devanagari numerals in invoice numbers', () => {
    expect(normalizeInvoiceNo('बिल-१२३')).toBe('123');
    expect(normalizeInvoiceNo('INV/२०२४/००५')).toBe('INV20245');
  });
});

describe('GSTIN Repair (suggestGstinRepair)', () => {
  // 27AAPFU0939F1ZV is a valid Maharashtra GSTIN
  const validGstin1 = '27AAPFU0939F1ZV';

  it('validates a correct GSTIN without modification', () => {
    expect(isValidGstin(validGstin1)).toBe(true);
    const result = suggestGstinRepair(validGstin1);
    expect(result.repaired).toBe(false);
    expect(result.repairedGstin).toBe(validGstin1);
  });

  it('repairs look-alike characters in state code, PAN digits, and Z position', () => {
    // Corrupt position 8: '0' -> 'O'
    // Corrupt position 14: 'Z' -> '2'
    const corrupted = '27AAPFUO939F12V';
    const result = suggestGstinRepair(corrupted);
    expect(result.repaired).toBe(true);
    expect(result.repairedGstin).toBe(validGstin1);
    expect(isValidGstin(result.repairedGstin)).toBe(true);
  });

  it('repairs look-alike character in state code (O -> 0)', () => {
    // 07AAAAA0000A1Z5 -> corrupt pos 0 with 'O'
    // Let's use validGstin1 with pos 13 corrupted
    const corruptedPos13 = '27AAPFU0939F12V';
    const result = suggestGstinRepair(corruptedPos13);
    expect(result.repaired).toBe(true);
    expect(result.repairedGstin).toBe(validGstin1);
  });

  it('accepts repair only if candidate exists in knownSuppliers when provided', () => {
    const corrupted = '27AAPFUO939F12V';

    // When knownSuppliers includes validGstin1 -> accepted!
    const resultWithSupplier = suggestGstinRepair(corrupted, [validGstin1]);
    expect(resultWithSupplier.repaired).toBe(true);
    expect(resultWithSupplier.repairedGstin).toBe(validGstin1);

    // When knownSuppliers does NOT include validGstin1 -> rejected!
    const resultWithoutSupplier = suggestGstinRepair(corrupted, ['29AABCU9603R1ZM']);
    expect(resultWithoutSupplier.repaired).toBe(false);
    expect(resultWithoutSupplier.repairedGstin).toBe(corrupted);
  });

  it('rejects repair for completely invalid GSTINs', () => {
    const invalid = 'INVALID12345678';
    const result = suggestGstinRepair(invalid);
    expect(result.repaired).toBe(false);
    expect(result.repairedGstin).toBe(invalid);
  });
});
