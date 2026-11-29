import { describe, it, expect } from 'vitest';
import {
  generateReconSummaryHtml,
  escapeHtml,
  formatAmount,
  formatReturnPeriod,
  formatTimestamps,
  computeCanonicalPayloadHash,
  canonicalizePayload,
  type ReconSummaryInput,
} from '../recon-summary';

describe('recon-summary export engine', () => {
  const mockBaseInput: ReconSummaryInput = {
    firmName: 'M/s Sharma & Associates, CAs',
    clientName: 'Shree Ganesh Traders (Demo)',
    clientGstin: '27AAPFU0939F1ZV',
    returnPeriodFp: '042026',
    runId: 'recon-run-202604-001',
    generatedAt: '2026-11-15T18:45:00.000Z',
    totalInwardInvoices: 45,
    totalInwardValue: 1250000,
    totalTax: {
      igst: 90000,
      cgst: 67500,
      sgst: 67500,
      cess: 0,
      total: 225000,
    },
    matchedCount: 38,
    matchedAmount: 190000,
    missingInBooksCount: 3,
    missingInBooksAmount: 15000,
    missingIn2bCount: 4,
    missingIn2bAmount: 20000,
    totalItcAtRisk: 35000,
    decisions: {
      accepted: {
        count: 38,
        taxableValue: 1050000,
        taxCreditClaimed: 190000,
      },
      pending: {
        count: 4,
        taxableValue: 120000,
        taxCreditDeferred: 20000,
        reasons: ['Awaiting goods receipt verification under Section 16(2)(b)'],
      },
      rejected: {
        count: 3,
        taxableValue: 80000,
        reasons: ['Duplicate invoice entry in books'],
      },
    },
    signOff: {
      approverName: 'CA Rajesh Sharma',
      approverId: 'MEM-098765',
      designation: 'Partner, Tax & Regulatory',
      approvalTimestamp: '2026-11-15T18:50:00.000Z',
      notes: 'All Pass 1 exact matches verified. Section 16(2) compliance satisfied.',
    },
  };

  describe('Core Functionality & HTML Document Validation', () => {
    it('generates a self-contained, valid HTML document with print styles', () => {
      const result = generateReconSummaryHtml(mockBaseInput);

      expect(result).toBeDefined();
      expect(typeof result.html).toBe('string');
      expect(typeof result.payloadHash).toBe('string');
      expect(result.payloadHash).toMatch(/^[0-9a-f]{64}$/);

      // Self-contained structure
      expect(result.html).toContain('<!DOCTYPE html>');
      expect(result.html).toContain('<html lang="en">');
      expect(result.html).toContain('<meta charset="utf-8"');
      expect(result.html).toContain('</html>');

      // No external style or script dependencies
      expect(result.html).not.toMatch(/<link\s+[^>]*rel=["']stylesheet["']/i);
      expect(result.html).not.toMatch(/<script\s+[^>]*src=/i);

      // Embedded print styles
      expect(result.html).toContain('@media print');
      expect(result.html).toContain('page-break-inside: avoid');
      expect(result.html).toContain('break-inside: avoid');
      expect(result.html).toContain('.no-print');
      expect(result.html).toContain('window.print()');
    });

    it('contains the mandatory human verification footer', () => {
      const result = generateReconSummaryHtml(mockBaseInput);

      expect(result.html).toContain(
        '<footer class="recon-footer">Prepared by software. Verified and filed by a person.</footer>'
      );
    });
  });

  describe('Statutory Compliance & Legal Phrasing Invariants', () => {
    it('strictly satisfies the Section 50 interest phrasing invariant and forbids fixed percentage claims', () => {
      const result = generateReconSummaryHtml(mockBaseInput);

      // Mandatory phrase
      expect(result.html).toContain('Interest under Section 50');

      // Prohibited fixed interest rates
      expect(result.html).not.toContain('18%');
      expect(result.html).not.toContain('24%');
    });

    it('strictly satisfies the IMS cutoff date wording invariant and forbids outdated mandate claims', () => {
      const result = generateReconSummaryHtml(mockBaseInput);

      // Mandatory phrase
      expect(result.html).toContain(
        'Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.'
      );

      // Prohibited inaccurate wording
      expect(result.html).not.toContain('IMS is mandatory since April 2026');
    });

    it('includes all mandatory statutory citations for ITC eligibility and risk', () => {
      const result = generateReconSummaryHtml(mockBaseInput);

      expect(result.html).toContain('Section 16(2)');
      expect(result.html).toContain('Section 16(4)');
      expect(result.html).toContain('Rule 36(4)');
      expect(result.html).toContain('Rule 37A');
      expect(result.html).toContain('Section 50');
    });
  });

  describe('Financial Totals & Rupee/Paise Formatting', () => {
    it('formats currency values with Indian number grouping and two-decimal paise precision', () => {
      const result = generateReconSummaryHtml(mockBaseInput);

      // Format check: ₹35,000.00
      expect(result.html).toContain('₹35,000.00');
      // Total Inward Value: ₹12,50,000.00
      expect(result.html).toContain('₹12,50,000.00');
      // Matched: ₹1,90,000.00
      expect(result.html).toContain('₹1,90,000.00');
      // Tax Breakdown: ₹90,000.00 (IGST), ₹67,500.00 (CGST & SGST), ₹0.00 (Cess)
      expect(result.html).toContain('₹90,000.00');
      expect(result.html).toContain('₹67,500.00');
      expect(result.html).toContain('₹0.00');
      expect(result.html).toContain('₹2,25,000.00');
    });

    it('correctly formats BigInt paise or high-precision values', () => {
      expect(formatAmount(BigInt(5220000))).toBe('₹52,200.00');
      expect(formatAmount(0)).toBe('₹0.00');
      expect(formatAmount(null)).toBe('₹0.00');
      expect(formatAmount(undefined)).toBe('₹0.00');
      expect(formatAmount(1234567.89)).toBe('₹12,34,567.89');
    });
  });

  describe('Header & Metadata Information', () => {
    it('formats the return period from MMYYYY to Month YYYY', () => {
      expect(formatReturnPeriod('042026')).toBe('April 2026');
      expect(formatReturnPeriod('112026')).toBe('November 2026');
      expect(formatReturnPeriod('012027')).toBe('January 2027');

      const result = generateReconSummaryHtml(mockBaseInput);
      expect(result.html).toContain('April 2026');
      expect(result.html).toContain('fp: 042026');
    });

    it('formats generation timestamp in both UTC and IST', () => {
      const ts = formatTimestamps('2026-11-15T18:45:00.000Z');
      expect(ts.utc).toBe('2026-11-15 18:45:00 UTC');
      // 18:45 UTC + 5:30 = 00:15 IST on Nov 16
      expect(ts.ist).toBe('2026-11-16 00:15:00 IST');

      const result = generateReconSummaryHtml(mockBaseInput);
      expect(result.html).toContain('2026-11-15 18:45:00 UTC');
      expect(result.html).toContain('2026-11-16 00:15:00 IST');
    });

    it('displays client GSTIN and run ID accurately', () => {
      const result = generateReconSummaryHtml(mockBaseInput);
      expect(result.html).toContain('27AAPFU0939F1ZV');
      expect(result.html).toContain('recon-run-202604-001');
    });
  });

  describe('Decisions & IMS Breakdown Table', () => {
    it('renders Accepted, Pending, and Rejected summary rows with correct counts and values', () => {
      const result = generateReconSummaryHtml(mockBaseInput);

      expect(result.html).toContain('Accepted');
      expect(result.html).toContain('38');
      expect(result.html).toContain('₹10,50,000.00');
      expect(result.html).toContain('₹1,90,000.00 (Claimed)');

      expect(result.html).toContain('Pending');
      expect(result.html).toContain('4');
      expect(result.html).toContain('₹1,20,000.00');
      expect(result.html).toContain('₹20,000.00 (Deferred)');

      expect(result.html).toContain('Rejected');
      expect(result.html).toContain('3');
      expect(result.html).toContain('₹80,000.00');
      expect(result.html).toContain('Duplicate invoice entry in books');
    });
  });

  describe('Itemized Exceptions Table', () => {
    it('renders itemized records table when items array is provided', () => {
      const inputWithItems: ReconSummaryInput = {
        ...mockBaseInput,
        items: [
          {
            invoiceNo: 'INV-2026-001',
            invoiceDate: '2026-04-10',
            supplierGstin: '27AABCU9603R1ZM',
            supplierName: 'Bharat Steel Corp',
            taxableValue: 50000,
            taxAmount: 9000,
            status: 'mismatch',
            imsSuggestion: 'pending',
            itcAtRisk: 9000,
            notes: 'Rate mismatch between books (18%) and 2B (12%)',
          },
        ],
      };

      const result = generateReconSummaryHtml(inputWithItems);
      expect(result.html).toContain('Itemized Inward Invoice Exceptions &amp; Actions');
      expect(result.html).toContain('INV-2026-001');
      expect(result.html).toContain('27AABCU9603R1ZM');
      expect(result.html).toContain('Bharat Steel Corp');
      expect(result.html).toContain('₹50,000.00');
      expect(result.html).toContain('₹9,000.00');
    });

    it('omits itemized section cleanly when items is empty or omitted', () => {
      const result = generateReconSummaryHtml(mockBaseInput);
      expect(result.html).not.toContain('Itemized Inward Invoice Exceptions &amp; Actions');
    });
  });

  describe('XSS & Untrusted Input Sanitization', () => {
    it('escapes malicious HTML, scripts, and attributes in supplier name and notes', () => {
      const maliciousInput: ReconSummaryInput = {
        ...mockBaseInput,
        firmName: 'Trust CA <script>alert("firm")</script>',
        clientName: 'Attacker <img src=x onerror=alert(1)> Corp',
        clientNotes: 'Malicious <iframe src="evil.com"></iframe> comment',
        items: [
          {
            invoiceNo: '<script>evil()</script>',
            supplierName: '"><b onmouseover=alert(1)>Vendor</b>',
            notes: 'Special chars: & < > " \' done',
          },
        ],
      };

      const result = generateReconSummaryHtml(maliciousInput);

      // Verify dangerous tags are NEVER present raw
      expect(result.html).not.toContain('<script>alert("firm")</script>');
      expect(result.html).not.toContain('<img src=x onerror=alert(1)>');
      expect(result.html).not.toContain('<iframe src="evil.com"></iframe>');
      expect(result.html).not.toContain('<script>evil()</script>');
      expect(result.html).not.toContain('<b onmouseover=alert(1)>');

      // Verify properly escaped entity representations
      expect(result.html).toContain('Trust CA &lt;script&gt;alert(&quot;firm&quot;)&lt;/script&gt;');
      expect(result.html).toContain('Attacker &lt;img src=x onerror=alert(1)&gt; Corp');
      expect(result.html).toContain('&lt;script&gt;evil()&lt;/script&gt;');
      expect(result.html).toContain('&quot;&gt;&lt;b onmouseover=alert(1)&gt;Vendor&lt;/b&gt;');
      expect(result.html).toContain('Special chars: &amp; &lt; &gt; &quot; &#39; done');
    });

    it('escapeHtml helper handles all edge cases safely', () => {
      expect(escapeHtml(null)).toBe('');
      expect(escapeHtml(undefined)).toBe('');
      expect(escapeHtml(12345)).toBe('12345');
      expect(escapeHtml('A & B < C > D " E \' F')).toBe(
        'A &amp; B &lt; C &gt; D &quot; E &#39; F'
      );
    });
  });

  describe('Cryptographic Seal & SHA-256 Hash Determinism', () => {
    it('produces identical SHA-256 payload hash and HTML for identical inputs', () => {
      const run1 = generateReconSummaryHtml(mockBaseInput);
      const run2 = generateReconSummaryHtml(mockBaseInput);

      expect(run1.payloadHash).toBe(run2.payloadHash);
      expect(run1.html).toBe(run2.html);
      expect(run1.html).toContain(run1.payloadHash);
    });

    it('produces a different SHA-256 hash when payload contents change', () => {
      const hash1 = computeCanonicalPayloadHash(mockBaseInput);

      const modifiedInput: ReconSummaryInput = {
        ...mockBaseInput,
        totalItcAtRisk: 35001, // 1 rupee change
      };
      const hash2 = computeCanonicalPayloadHash(modifiedInput);

      expect(hash1).not.toBe(hash2);
      expect(hash1).toMatch(/^[0-9a-f]{64}$/);
      expect(hash2).toMatch(/^[0-9a-f]{64}$/);
    });

    it('canonicalizePayload handles key ordering, dates, and bigints deterministically', () => {
      const objA = { z: 1, a: 2, m: BigInt(500) };
      const objB = { a: 2, m: BigInt(500), z: 1 };

      const canonA = JSON.stringify(canonicalizePayload(objA));
      const canonB = JSON.stringify(canonicalizePayload(objB));

      expect(canonA).toBe(canonB);
      expect(canonA).toBe('{"a":2,"m":"500","z":1}');
    });

    it('displays the computed SHA-256 hash prominently inside the audit seal box', () => {
      const result = generateReconSummaryHtml(mockBaseInput);

      expect(result.html).toContain('Cryptographic Verification Seal');
      expect(result.html).toContain(`<code class="seal-hash">${result.payloadHash}</code>`);
    });
  });

  describe('Sign-off & Approver Metadata', () => {
    it('renders approver details and ISO 8601 approval timestamp', () => {
      const result = generateReconSummaryHtml(mockBaseInput);

      expect(result.html).toContain('CA Rajesh Sharma');
      expect(result.html).toContain('MEM-098765');
      expect(result.html).toContain('Partner, Tax &amp; Regulatory');
      expect(result.html).toContain('2026-11-15T18:50:00.000Z');
      expect(result.html).toContain('All Pass 1 exact matches verified');
    });

    it('handles top-level approver fields as fallback when signOff object is omitted', () => {
      const inputWithoutSignOffObj: ReconSummaryInput = {
        ...mockBaseInput,
        signOff: undefined,
        approverName: 'CA Sneha Patil',
        approverId: 'MEM-112233',
        approvalTimestamp: '2026-11-15T19:00:00.000Z',
        clientNotes: 'Top-level note check',
      };

      const result = generateReconSummaryHtml(inputWithoutSignOffObj);

      expect(result.html).toContain('CA Sneha Patil');
      expect(result.html).toContain('MEM-112233');
      expect(result.html).toContain('2026-11-15T19:00:00.000Z');
      expect(result.html).toContain('Top-level note check');
    });
  });
});
