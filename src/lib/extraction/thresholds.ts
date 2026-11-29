/**
 * Thresholds and statutory tolerance constants for invoice extraction and validation.
 *
 * Rules:
 * - Statutory money tolerances and plausible GST rate slabs are sourced from rules/*.json
 *   to maintain a single source of truth with the rules registry.
 * - Accept confidence threshold governs automatic 'draft' vs 'needs_review' routing.
 * - Stale locks protect against worker node crashes during multi-page PDF processing.
 */

import tolerancesFixture from '../../../rules/tolerances.json';
import plausibleRatesFixture from '../../../rules/plausible_rates.json';

const amountToleranceEntry = tolerancesFixture.find((r) => r.key === 'amount_tolerance');
if (!amountToleranceEntry || typeof amountToleranceEntry.value !== 'number') {
  throw new Error("Missing or invalid 'amount_tolerance' entry in rules/tolerances.json");
}

const plausibleRateEntry = plausibleRatesFixture.find((r) => r.key === 'plausible_rate_list');
if (
  !plausibleRateEntry ||
  !Array.isArray(plausibleRateEntry.value) ||
  plausibleRateEntry.value.some((v) => typeof v !== 'number')
) {
  throw new Error("Missing or invalid 'plausible_rate_list' entry in rules/plausible_rates.json");
}

/** Minimum overall confidence score to qualify for automated 'draft' without human review */
export const ACCEPT_CONFIDENCE = 0.92;

/** Rupee tolerance for line-level arithmetic: abs(taxable * rate - tax) <= amount_tolerance (1.00 from rules/tolerances.json) */
export const MONEY_TOLERANCE_LINE: number = amountToleranceEntry.value;

/**
 * Rupee tolerance for document-level totals: abs(sum(taxable) - header.taxable) <= 2.00
 * Defined as 2 * MONEY_TOLERANCE_LINE to allow cumulative rounding across line items and header round-off.
 */
export const MONEY_TOLERANCE_TOTALS: number = MONEY_TOLERANCE_LINE * 2;

/** Maximum PDF pages processed for a single bill (pages beyond 5 are truncated with multipage_truncated flag) */
export const MAX_PDF_PAGES = 5;

/** Maximum retry attempts for a failed extraction job before routing to dead-letter queue */
export const MAX_EXTRACTION_ATTEMPTS = 3;

/** Duration in minutes after which an extraction lock is declared stale and eligible for recovery */
export const STALE_LOCK_MINUTES = 10;

/** Standard statutory GST tax rates recognized in India, sourced from rules/plausible_rates.json */
export const PLAUSIBLE_GST_RATES: readonly number[] = plausibleRateEntry.value;
export type PlausibleGstRate = (typeof PLAUSIBLE_GST_RATES)[number];
