import { describe, it, expect } from 'vitest';
import { normalizeInvoiceNo } from '../normalize';
import { normalizeInvoiceNo as extractionNormalizeInvoiceNo } from '@/lib/extraction/normalize/text';
import { normalizeInvoiceNo as domainNormalizeInvoiceNo } from '@/lib/domain/purchases';

describe('Canonical normalizeInvoiceNo', () => {
  it('re-exports the exact same canonical function across gstr2b, extraction, and domain modules', () => {
    expect(extractionNormalizeInvoiceNo).toBe(normalizeInvoiceNo);
    expect(domainNormalizeInvoiceNo).toBe(normalizeInvoiceNo);
  });

  it('normalizes uppercase, lowercase, and mixed case consistently', () => {
    expect(normalizeInvoiceNo('inv-2026-088')).toBe('INV202688');
    expect(normalizeInvoiceNo('InV/aBc/12')).toBe('INVABC12');
    expect(normalizeInvoiceNo('BILL123')).toBe('BILL123');
  });

  it('strips leading zeros cleanly per segment and across zero-only prefixes', () => {
    expect(normalizeInvoiceNo('000123')).toBe('123');
    expect(normalizeInvoiceNo('INV/0045/26')).toBe('INV4526');
    expect(normalizeInvoiceNo('INV / 2024 - 001')).toBe('INV20241');
    expect(normalizeInvoiceNo('INV-00100')).toBe('INV100');
    expect(normalizeInvoiceNo('000/123')).toBe('123');
    expect(normalizeInvoiceNo('000')).toBe('0');
    expect(normalizeInvoiceNo('00000')).toBe('0');
    expect(normalizeInvoiceNo('000/000')).toBe('0');
  });

  it('strips whitespace and separator characters (/ - _ \\ . : # ,)', () => {
    expect(normalizeInvoiceNo('  INV / 2026 / 088  ')).toBe('INV202688');
    expect(normalizeInvoiceNo('INV_0012')).toBe('INV12');
    expect(normalizeInvoiceNo('INV\\0012\\26')).toBe('INV1226');
    expect(normalizeInvoiceNo('INV.0012.26')).toBe('INV1226');
    expect(normalizeInvoiceNo('INV:0012:26')).toBe('INV1226');
    expect(normalizeInvoiceNo('BILL#0099')).toBe('BILL99');
    expect(normalizeInvoiceNo('INV,007,26')).toBe('INV726');
  });

  it('maps Devanagari digits (०-९) to ASCII (0-9)', () => {
    expect(normalizeInvoiceNo('INV/२०२४/००५')).toBe('INV20245');
    expect(normalizeInvoiceNo('बिल-१२३')).toBe('123');
    expect(normalizeInvoiceNo('०००४५')).toBe('45');
    expect(normalizeInvoiceNo('०००')).toBe('0');
  });

  it('returns empty string for null, undefined, empty, whitespace-only, or punctuation-only inputs', () => {
    expect(normalizeInvoiceNo(null)).toBe('');
    expect(normalizeInvoiceNo(undefined)).toBe('');
    expect(normalizeInvoiceNo('')).toBe('');
    expect(normalizeInvoiceNo('   ')).toBe('');
    expect(normalizeInvoiceNo('---///___')).toBe('');
  });
});
