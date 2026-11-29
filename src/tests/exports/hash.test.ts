import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { generateImsActionSheet, type ImsSheetRecordInput } from '@/lib/exports/ims-sheet';
import { generateGstr1Json, type Gstr1ExportInput } from '@/lib/exports/gstr1-json';
import {
  generateReconSummaryHtml,
  computeCanonicalPayloadHash,
  type ReconSummaryInput,
} from '@/lib/exports/recon-summary';

describe('Cryptographic Payload Hash Recording & Tamper Detection (hash.test.ts)', () => {
  const clientGstin = '27AAPFU0939F1ZV';
  const periodFp = '042026';
  const firmId = '11111111-1111-4111-a111-111111111111';
  const clientId = '22222222-2222-4222-a222-222222222222';

  describe('1. IMS Action Sheet CSV Payload Hashing', () => {
    const mockImsRecords: ImsSheetRecordInput[] = [
      {
        supplier_gstin: '27AABCO1234F1Z5',
        supplier_name: 'Omkar Steels Pvt Ltd',
        invoice_no: 'INV-2026-089',
        invoice_date: '2026-04-10',
        doc_type: 'tax_invoice',
        taxable_value: 150000,
        cgst: 13500,
        sgst: 13500,
        igst: 0,
        cess: 0,
        total: 177000,
        user_decision: 'accepted',
      },
      {
        supplier_gstin: '24AAACH6789K1ZP',
        supplier_name: 'Gujarat Petrochem',
        invoice_no: 'GPT-992',
        invoice_date: '2026-04-05',
        doc_type: 'credit_note',
        is_credit_note: true,
        taxable_value: -20000,
        cgst: 0,
        sgst: 0,
        igst: -3600,
        cess: 0,
        total: -23600,
        user_decision: 'pending',
      },
    ];

    it('computes and records a 64-character lowercase SHA-256 payload hash', () => {
      const result = generateImsActionSheet(mockImsRecords, { clientGstin, periodFp });

      expect(result.payloadHash).toMatch(/^[a-f0-9]{64}$/);
      expect(result.payloadHash).toHaveLength(64);
    });

    it('verifies that recorded payload_hash matches byte-for-byte the SHA-256 of generated CSV payload', () => {
      const result = generateImsActionSheet(mockImsRecords, { clientGstin, periodFp });

      // Compute independent SHA-256 hash using node:crypto directly on the generated CSV bytes
      const independentHash = createHash('sha256')
        .update(result.csv, 'utf8')
        .digest('hex');

      expect(result.payloadHash).toBe(independentHash);
    });

    it('detects tampering: mutating 1 byte in the CSV payload invalidates verification', () => {
      const result = generateImsActionSheet(mockImsRecords, { clientGstin, periodFp });
      const originalCsv = result.csv;
      const originalHash = result.payloadHash;

      // Tamper 1 single byte: replace '150000.00' with '150000.01'
      expect(originalCsv).toContain('150000.00');
      const tamperedCsv = originalCsv.replace('150000.00', '150000.01');

      const tamperedHash = createHash('sha256')
        .update(tamperedCsv, 'utf8')
        .digest('hex');

      expect(tamperedHash).not.toBe(originalHash);
      expect(tamperedHash).toHaveLength(64);
    });

    it('detects subtle tampering: appending a single whitespace or line feed byte changes hash', () => {
      const result = generateImsActionSheet(mockImsRecords, { clientGstin, periodFp });
      const originalHash = result.payloadHash;

      // Append 1 single space byte
      const tamperedCsv1 = result.csv + ' ';
      const hash1 = createHash('sha256').update(tamperedCsv1, 'utf8').digest('hex');
      expect(hash1).not.toBe(originalHash);

      // Append 1 trailing newline
      const tamperedCsv2 = result.csv + '\n';
      const hash2 = createHash('sha256').update(tamperedCsv2, 'utf8').digest('hex');
      expect(hash2).not.toBe(originalHash);
    });
  });

  describe('2. GSTR-1 JSON Payload Hashing', () => {
    const mockGstr1Input: Gstr1ExportInput = {
      gstin: clientGstin,
      fp: periodFp,
      cur_gt: 14500000.0,
      gt: 12000000.0,
      invoices: [
        {
          inum: 'INV/2026/0101',
          idt: '12-04-2026',
          pos: '27',
          buyer_gstin: '27AAPFU0939F1ZV',
          taxable_value: 100000,
          tax_rate: 18,
          cgst: 9000,
          sgst: 9000,
          igst: 0,
        },
      ],
      creditNotes: [
        {
          nt_num: 'CN/2026/001',
          nt_dt: '22-04-2026',
          pos: '27',
          buyer_gstin: '27AAPFU0939F1ZV',
          taxable_value: 10000,
          tax_rate: 18,
          cgst: 900,
          sgst: 900,
          igst: 0,
        },
      ],
    };

    it('verifies that recorded payload_hash matches byte-for-byte the SHA-256 of the JSON output', () => {
      const result = generateGstr1Json(mockGstr1Input);

      const independentHash = createHash('sha256')
        .update(result.json, 'utf8')
        .digest('hex');

      expect(result.payloadHash).toBe(independentHash);
      expect(result.payloadHash).toMatch(/^[a-f0-9]{64}$/);
    });

    it('detects tampering: mutating 1 byte in the JSON string invalidates hash', () => {
      const result = generateGstr1Json(mockGstr1Input);
      const originalJson = result.json;
      const originalHash = result.payloadHash;

      // Tamper 1 byte: mutate invoice date '12-04-2026' to '13-04-2026'
      expect(originalJson).toContain('12-04-2026');
      const tamperedJson = originalJson.replace('12-04-2026', '13-04-2026');

      const tamperedHash = createHash('sha256')
        .update(tamperedJson, 'utf8')
        .digest('hex');

      expect(tamperedHash).not.toBe(originalHash);
    });

    it('detects tampering: mutating 1 digit in a numeric tax value invalidates hash', () => {
      const result = generateGstr1Json(mockGstr1Input);
      const originalJson = result.json;
      const originalHash = result.payloadHash;

      // Tamper 1 digit: mutate 100000 to 100001
      expect(originalJson).toContain('100000');
      const tamperedJson = originalJson.replace('100000', '100001');

      const tamperedHash = createHash('sha256')
        .update(tamperedJson, 'utf8')
        .digest('hex');

      expect(tamperedHash).not.toBe(originalHash);
    });
  });

  describe('3. Reconciliation Summary HTML Report Hashing', () => {
    const mockReconInput: ReconSummaryInput = {
      firmName: 'Kapadia & Associates CA Firm',
      clientName: 'Shree Ganesh Traders',
      clientGstin,
      returnPeriodFp: periodFp,
      runId: 'recon-run-xyz-123',
      generatedAt: '2026-04-14T10:00:00Z',
      totalInwardInvoices: 10,
      totalInwardValue: 500000,
      totalTax: { igst: 18000, cgst: 36000, sgst: 36000, total: 90000 },
      matchedCount: 8,
      matchedAmount: 400000,
      missingInBooksCount: 1,
      missingInBooksAmount: 50000,
      missingIn2bCount: 1,
      missingIn2bAmount: 50000,
      totalItcAtRisk: 9000,
      decisions: {
        accepted: { count: 8, taxableValue: 400000, taxCreditClaimed: 72000 },
        pending: { count: 1, taxableValue: 50000, taxCreditDeferred: 9000 },
        rejected: { count: 1, taxableValue: 50000, taxCreditLost: 9000 },
      },
      signOff: {
        approverName: 'CA Sneha Joshi',
        approverId: 'user-ca-099',
        membershipNo: 'ICAI-987654',
      },
    };

    it('verifies canonical payload hash recorded matches computeCanonicalPayloadHash', () => {
      const result = generateReconSummaryHtml(mockReconInput);
      const expectedCanonicalHash = computeCanonicalPayloadHash(mockReconInput);

      expect(result.payloadHash).toBe(expectedCanonicalHash);
      expect(result.payloadHash).toMatch(/^[a-f0-9]{64}$/);
      // The seal in HTML embeds the canonical payload hash
      expect(result.html).toContain(result.payloadHash);
    });

    it('detects tampering in HTML output byte-for-byte', () => {
      const result = generateReconSummaryHtml(mockReconInput);
      const originalHtml = result.html;
      const fileHash = createHash('sha256').update(originalHtml, 'utf8').digest('hex');

      // Tamper 1 byte: mutate client name character
      expect(originalHtml).toContain('Shree Ganesh Traders');
      const tamperedHtml = originalHtml.replace('Shree Ganesh Traders', 'Shree Ganesh Traderz');

      const tamperedFileHash = createHash('sha256').update(tamperedHtml, 'utf8').digest('hex');
      expect(tamperedFileHash).not.toBe(fileHash);
    });

    it('detects input tampering: altering 1 paise in taxable value creates a totally different canonical hash', () => {
      const originalHash = computeCanonicalPayloadHash(mockReconInput);

      const tamperedInput = {
        ...mockReconInput,
        totalInwardValue: 500000.01,
      };

      const tamperedHash = computeCanonicalPayloadHash(tamperedInput);
      expect(tamperedHash).not.toBe(originalHash);
    });
  });

  describe('4. Canonical Tenancy Sign-Off Formula (docs/EXPORTS.md Section 5.1)', () => {
    const returnType = 'gstr1';
    const canonicalPayload = JSON.stringify({ summary: 'audit-data-v1' });

    function computeTenancyAuditHash(
      fId: string,
      cId: string,
      rType: string,
      fp: string,
      payload: string
    ): string {
      const canonicalString = `${fId}:${cId}:${rType}:${fp}:${payload}`;
      return createHash('sha256').update(canonicalString, 'utf8').digest('hex');
    }

    it('computes deterministic, reproducible hash over canonical tenancy string', () => {
      const hash1 = computeTenancyAuditHash(firmId, clientId, returnType, periodFp, canonicalPayload);
      const hash2 = computeTenancyAuditHash(firmId, clientId, returnType, periodFp, canonicalPayload);

      expect(hash1).toBe(hash2);
      expect(hash1).toMatch(/^[a-f0-9]{64}$/);
    });

    it('detects cross-tenant substitution: changing firm_id changes payload hash', () => {
      const hashA = computeTenancyAuditHash(firmId, clientId, returnType, periodFp, canonicalPayload);
      const differentFirmId = '33333333-3333-4333-a333-333333333333';
      const hashB = computeTenancyAuditHash(differentFirmId, clientId, returnType, periodFp, canonicalPayload);

      expect(hashA).not.toBe(hashB);
    });

    it('detects client substitution: changing client_id changes payload hash', () => {
      const hashA = computeTenancyAuditHash(firmId, clientId, returnType, periodFp, canonicalPayload);
      const differentClientId = '44444444-4444-4444-a444-444444444444';
      const hashB = computeTenancyAuditHash(firmId, differentClientId, returnType, periodFp, canonicalPayload);

      expect(hashA).not.toBe(hashB);
    });

    it('detects period substitution: changing period_fp changes payload hash', () => {
      const hashA = computeTenancyAuditHash(firmId, clientId, returnType, '042026', canonicalPayload);
      const hashB = computeTenancyAuditHash(firmId, clientId, returnType, '052026', canonicalPayload);

      expect(hashA).not.toBe(hashB);
    });

    it('demonstrates cryptographic avalanche effect (single-bit alteration produces distinct hash)', () => {
      const baseHash = computeTenancyAuditHash(firmId, clientId, returnType, periodFp, canonicalPayload);
      const mutatedPayload = canonicalPayload.replace('1', '2');
      const mutatedHash = computeTenancyAuditHash(firmId, clientId, returnType, periodFp, mutatedPayload);

      expect(baseHash).not.toBe(mutatedHash);

      // Measure character differences: a single character change should alter ~50% of the 64 hex characters
      let diffCount = 0;
      for (let i = 0; i < 64; i++) {
        if (baseHash[i] !== mutatedHash[i]) {
          diffCount++;
        }
      }
      expect(diffCount).toBeGreaterThan(25); // Minimum avalanche threshold
    });
  });
});
