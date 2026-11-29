import { describe, it, expect } from 'vitest';
import { deriveClientStatus } from '@/lib/cockpit/status';
import type { StatusDerivationInput } from '@/lib/cockpit/types';

describe('Cockpit Status Derivation State Machine (Pure Deterministic Engine)', () => {
  // =========================================================================
  // 1. Every Single Status Branch
  // =========================================================================

  describe('Branch: "No activity yet"', () => {
    it('returns "No activity yet" when input is empty object (zero activity)', () => {
      const input: StatusDerivationInput = {};
      expect(deriveClientStatus(input)).toBe('No activity yet');
    });

    it('returns "No activity yet" when all counters are explicitly 0 and flags are false', () => {
      const input: StatusDerivationInput = {
        totalDocuments: 0,
        totalBills: 0,
        totalRuns: 0,
        totalCases: 0,
        documentsWaiting: 0,
        billsNeedingReview: 0,
        openCases: 0,
        unmatchedInvoices: 0,
        rupeesAtRisk: 0,
        hasExportedActivePeriod: false,
        hasReconciledRun: false,
      };
      expect(deriveClientStatus(input)).toBe('No activity yet');
    });

    it('returns "No activity yet" when input is null or undefined (fail-safe fallback, zero hallucination)', () => {
      expect(deriveClientStatus(null)).toBe('No activity yet');
      expect(deriveClientStatus(undefined)).toBe('No activity yet');
    });
  });

  describe('Branch: "Documents waiting"', () => {
    it('returns "Documents waiting" when documents waiting for extraction > 0', () => {
      const input: StatusDerivationInput = {
        documentsWaiting: 3,
        billsNeedingReview: 0,
        openCases: 0,
        unmatchedInvoices: 0,
        rupeesAtRisk: 0,
        hasExportedActivePeriod: false,
        hasReconciledRun: false,
      };
      expect(deriveClientStatus(input)).toBe('Documents waiting');
    });

    it('returns "Documents waiting" with a single newly uploaded document', () => {
      const input: StatusDerivationInput = {
        documentsWaiting: 1,
      };
      expect(deriveClientStatus(input)).toBe('Documents waiting');
    });
  });

  describe('Branch: "Needs review"', () => {
    it('returns "Needs review" when purchase bills need human accountant verification', () => {
      const input: StatusDerivationInput = {
        billsNeedingReview: 5,
        documentsWaiting: 0,
        openCases: 0,
        unmatchedInvoices: 0,
        rupeesAtRisk: 0,
        hasExportedActivePeriod: false,
        hasReconciledRun: false,
      };
      expect(deriveClientStatus(input)).toBe('Needs review');
    });

    it('returns "Needs review" when even 1 bill requires review', () => {
      const input: StatusDerivationInput = {
        billsNeedingReview: 1,
      };
      expect(deriveClientStatus(input)).toBe('Needs review');
    });
  });

  describe('Branch: "Issues found"', () => {
    it('returns "Issues found" when open supplier dispute cases > 0', () => {
      const input: StatusDerivationInput = {
        openCases: 2,
        unmatchedInvoices: 0,
        rupeesAtRisk: 0,
      };
      expect(deriveClientStatus(input)).toBe('Issues found');
    });

    it('returns "Issues found" when unmatched invoices > 0', () => {
      const input: StatusDerivationInput = {
        openCases: 0,
        unmatchedInvoices: 4,
        rupeesAtRisk: 0,
      };
      expect(deriveClientStatus(input)).toBe('Issues found');
    });

    it('returns "Issues found" when rupeesAtRisk > 0 even if openCases is 0', () => {
      const input: StatusDerivationInput = {
        openCases: 0,
        unmatchedInvoices: 0,
        rupeesAtRisk: 14500.5,
      };
      expect(deriveClientStatus(input)).toBe('Issues found');
    });

    it('returns "Issues found" with tiny fractional paise at risk (> 0)', () => {
      const input: StatusDerivationInput = {
        rupeesAtRisk: 0.5,
      };
      expect(deriveClientStatus(input)).toBe('Issues found');
    });
  });

  describe('Branch: "Ready for review"', () => {
    it('returns "Ready for review" when reconciliation is completed with zero open issues and no unreviewed items', () => {
      const input: StatusDerivationInput = {
        hasReconciledRun: true,
        hasExportedActivePeriod: false,
        openCases: 0,
        unmatchedInvoices: 0,
        rupeesAtRisk: 0,
        billsNeedingReview: 0,
        documentsWaiting: 0,
      };
      expect(deriveClientStatus(input)).toBe('Ready for review');
    });
  });

  describe('Branch: "Exported"', () => {
    it('returns "Exported" when active return period has an approved statutory export', () => {
      const input: StatusDerivationInput = {
        hasExportedActivePeriod: true,
        hasReconciledRun: true,
        openCases: 0,
        unmatchedInvoices: 0,
        rupeesAtRisk: 0,
        billsNeedingReview: 0,
        documentsWaiting: 0,
      };
      expect(deriveClientStatus(input)).toBe('Exported');
    });
  });

  // =========================================================================
  // 2. Strict Precedence Ordering Tests
  // =========================================================================

  describe('Precedence Ordering Hierarchy', () => {
    it('Precedence 1: "Exported" overrides "Issues found", "Needs review", and "Documents waiting"', () => {
      const input: StatusDerivationInput = {
        hasExportedActivePeriod: true,
        openCases: 5,
        unmatchedInvoices: 10,
        rupeesAtRisk: 150000,
        billsNeedingReview: 7,
        documentsWaiting: 3,
        hasReconciledRun: true,
      };
      expect(deriveClientStatus(input)).toBe('Exported');
    });

    it('Precedence 2: "Issues found" overrides "Needs review", "Documents waiting", and "Ready for review"', () => {
      const input: StatusDerivationInput = {
        hasExportedActivePeriod: false,
        openCases: 1, // Issues found triggers here
        billsNeedingReview: 8,
        documentsWaiting: 4,
        hasReconciledRun: true,
      };
      expect(deriveClientStatus(input)).toBe('Issues found');
    });

    it('Precedence 2b: "Issues found" triggered by rupeesAtRisk overrides "Needs review"', () => {
      const input: StatusDerivationInput = {
        rupeesAtRisk: 5000,
        billsNeedingReview: 2,
        documentsWaiting: 1,
      };
      expect(deriveClientStatus(input)).toBe('Issues found');
    });

    it('Precedence 2c: "Issues found" triggered by unmatchedInvoices overrides "Documents waiting"', () => {
      const input: StatusDerivationInput = {
        unmatchedInvoices: 1,
        documentsWaiting: 5,
      };
      expect(deriveClientStatus(input)).toBe('Issues found');
    });

    it('Precedence 3: "Needs review" overrides "Documents waiting" and "Ready for review"', () => {
      const input: StatusDerivationInput = {
        hasExportedActivePeriod: false,
        openCases: 0,
        unmatchedInvoices: 0,
        rupeesAtRisk: 0,
        billsNeedingReview: 3, // Needs review triggers here
        documentsWaiting: 6,
        hasReconciledRun: true,
      };
      expect(deriveClientStatus(input)).toBe('Needs review');
    });

    it('Precedence 4: "Documents waiting" overrides "Ready for review"', () => {
      const input: StatusDerivationInput = {
        hasExportedActivePeriod: false,
        openCases: 0,
        unmatchedInvoices: 0,
        rupeesAtRisk: 0,
        billsNeedingReview: 0,
        documentsWaiting: 2, // Documents waiting triggers here
        hasReconciledRun: true,
      };
      expect(deriveClientStatus(input)).toBe('Documents waiting');
    });

    it('Precedence 5: "Ready for review" requires hasReconciledRun and no upstream blocking states', () => {
      const input: StatusDerivationInput = {
        hasExportedActivePeriod: false,
        openCases: 0,
        unmatchedInvoices: 0,
        rupeesAtRisk: 0,
        billsNeedingReview: 0,
        documentsWaiting: 0,
        hasReconciledRun: true,
      };
      expect(deriveClientStatus(input)).toBe('Ready for review');
    });

    it('Precedence 6: Falls to "No activity yet" when no runs, no documents, no bills, no cases', () => {
      const input: StatusDerivationInput = {
        hasExportedActivePeriod: false,
        hasReconciledRun: false,
        openCases: 0,
        unmatchedInvoices: 0,
        rupeesAtRisk: 0,
        billsNeedingReview: 0,
        documentsWaiting: 0,
      };
      expect(deriveClientStatus(input)).toBe('No activity yet');
    });
  });

  // =========================================================================
  // 3. Edge Cases & Zero Fake Numbers Guard
  // =========================================================================

  describe('Edge cases and robustness', () => {
    it('treats negative counts as 0 via Math.max guard without breaking', () => {
      const input: StatusDerivationInput = {
        openCases: -1,
        unmatchedInvoices: -5,
        rupeesAtRisk: -100,
        billsNeedingReview: -2,
        documentsWaiting: -3,
      };
      expect(deriveClientStatus(input)).toBe('No activity yet');
    });

    it('handles NaN or undefined properties gracefully', () => {
      const input: StatusDerivationInput = {
        openCases: undefined,
        rupeesAtRisk: undefined,
        billsNeedingReview: undefined,
        documentsWaiting: undefined,
      };
      expect(deriveClientStatus(input)).toBe('No activity yet');
    });

    it('verifies that status never defaults to a hardcoded fake status (like "Active" or "Demo")', () => {
      const validStatuses = [
        'No activity yet',
        'Documents waiting',
        'Needs review',
        'Issues found',
        'Ready for review',
        'Exported',
      ];

      const testCases: StatusDerivationInput[] = [
        {},
        { documentsWaiting: 1 },
        { billsNeedingReview: 1 },
        { openCases: 1 },
        { hasReconciledRun: true },
        { hasExportedActivePeriod: true },
      ];

      for (const tc of testCases) {
        const result = deriveClientStatus(tc);
        expect(validStatuses).toContain(result);
        expect(result).not.toBe('Active');
        expect(result).not.toBe('Pending');
        expect(result).not.toBe('In Progress');
      }
    });

    it('is completely deterministic (100 runs yield identical output)', () => {
      const input: StatusDerivationInput = {
        billsNeedingReview: 2,
        documentsWaiting: 5,
        hasReconciledRun: true,
      };

      const firstResult = deriveClientStatus(input);
      for (let i = 0; i < 100; i++) {
        expect(deriveClientStatus(input)).toBe(firstResult);
      }
    });
  });
});
