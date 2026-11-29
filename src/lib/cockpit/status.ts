/**
 * GST Saathi — Cockpit Status Engine
 *
 * Pure, deterministic client status derivation and urgency scoring.
 * STRICT RULES: Status labels and urgency derive ONLY from real row counts,
 * never from fake fallbacks or arbitrary guesses.
 */

import type {
  ClientCockpitStatus,
  StatusDerivationInput,
  UrgencyScoreInput,
} from './types';

/**
 * Derives the statutory cockpit status for a client.
 *
 * Precedence Rules:
 * 1. If `hasExportedActivePeriod`: 'Exported' (return export approved and generated for the active cycle)
 * 2. If `openCases > 0` or `unmatchedInvoices > 0` or `rupeesAtRisk > 0`: 'Issues found' (statutory risk or active supplier dispute)
 * 3. If `billsNeedingReview > 0`: 'Needs review' (purchase bills awaiting human accountant review/verification)
 * 4. If `documentsWaiting > 0`: 'Documents waiting' (OCR/extraction queue pending)
 * 5. If `hasReconciledRun && !hasExportedActivePeriod`: 'Ready for review' (all invoices matched, ready for CA sign-off)
 * 6. If zero documents, zero bills, zero runs, zero cases: 'No activity yet'
 */
export function deriveClientStatus(
  input?: StatusDerivationInput | null
): ClientCockpitStatus {
  if (!input) {
    return 'No activity yet';
  }

  // 1. Exported: Return export approved and generated for the active cycle
  if (input.hasExportedActivePeriod) {
    return 'Exported';
  }

  // 2. Issues found: Statutory risk or active supplier dispute
  const openCases = Math.max(0, input.openCases ?? 0);
  const unmatchedInvoices = Math.max(0, input.unmatchedInvoices ?? 0);
  const rupeesAtRisk = Math.max(0, input.rupeesAtRisk ?? 0);
  if (openCases > 0 || unmatchedInvoices > 0 || rupeesAtRisk > 0) {
    return 'Issues found';
  }

  // 3. Needs review: Purchase bills awaiting human accountant review/verification
  const billsNeedingReview = Math.max(0, input.billsNeedingReview ?? 0);
  if (billsNeedingReview > 0) {
    return 'Needs review';
  }

  // 4. Documents waiting: OCR/extraction queue pending
  const documentsWaiting = Math.max(0, input.documentsWaiting ?? 0);
  if (documentsWaiting > 0) {
    return 'Documents waiting';
  }

  // 5. Ready for review: All invoices matched, ready for CA sign-off
  if (input.hasReconciledRun && !input.hasExportedActivePeriod) {
    return 'Ready for review';
  }

  // 6. No activity yet: Zero documents, zero bills, zero runs, zero cases
  return 'No activity yet';
}

/**
 * Calculates a deterministic urgency score for a client.
 *
 * High priority weights:
 * - `rupeesAtRisk`: 1 point per ₹1,000 at risk (Section 50 interest / Rule 37A exposure)
 * - `openCases`: 100 points per open dispute case (supplier blockages)
 * - `billsNeedingReview`: 20 points per bill needing verification
 * - `documentsWaiting`: 5 points per pending extraction document
 * - `nextDeadline`: Proximity weight based on days remaining until statutory deadline
 *
 * Orders clients so practitioners see critical action items first.
 */
export function calculateUrgencyScore(item: UrgencyScoreInput): number {
  if (!item) {
    return 0;
  }

  const rupeesAtRisk = Math.max(0, item.rupeesAtRisk ?? 0);
  const openCases = Math.max(0, item.openCases ?? 0);
  const billsNeedingReview = Math.max(0, item.billsNeedingReview ?? 0);
  const documentsWaiting = Math.max(0, item.documentsWaiting ?? 0);

  // Financial risk component: 1 point per 1,000 rupees
  const riskScore = Math.floor(rupeesAtRisk / 1000);

  // Dispute case component
  const casesScore = openCases * 100;

  // Bill review triage backlog
  const reviewScore = billsNeedingReview * 20;

  // Ingestion queue component
  const docsScore = documentsWaiting * 5;

  // Statutory deadline countdown factor
  let deadlineScore = 0;
  if (item.nextDeadline) {
    const ref = item.referenceDate ? new Date(item.referenceDate) : new Date();
    const deadline = new Date(item.nextDeadline);

    if (!isNaN(deadline.getTime()) && !isNaN(ref.getTime())) {
      const refMidnight = new Date(
        ref.getFullYear(),
        ref.getMonth(),
        ref.getDate()
      ).getTime();
      const deadlineMidnight = new Date(
        deadline.getFullYear(),
        deadline.getMonth(),
        deadline.getDate()
      ).getTime();
      const daysDiff = Math.round(
        (deadlineMidnight - refMidnight) / (1000 * 60 * 60 * 24)
      );

      if (daysDiff < 0) {
        // Overdue statutory return: emergency priority!
        deadlineScore = 300 + Math.min(200, Math.abs(daysDiff) * 20);
      } else if (daysDiff === 0) {
        // Due today!
        deadlineScore = 250;
      } else if (daysDiff <= 2) {
        deadlineScore = 150;
      } else if (daysDiff <= 5) {
        deadlineScore = 100;
      } else if (daysDiff <= 10) {
        deadlineScore = 50;
      } else if (daysDiff <= 15) {
        deadlineScore = 20;
      } else {
        deadlineScore = 0;
      }
    }
  }

  return Math.round(riskScore + casesScore + reviewScore + docsScore + deadlineScore);
}
