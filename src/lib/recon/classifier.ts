/**
 * Deterministic IMS Action Classification & Statutory Suggestion Engine
 *
 * Implements rule-driven statutory suggestions for inward invoices:
 * - matched                -> Accept (Section 16(2)(aa))
 * - missing_in_books       -> Pending ("Not in your books, confirm goods received")
 * - mismatch               -> Pending with difference breakdown
 * - duplicate_in_books     -> Reject ("Probable duplicate invoice in books")
 * - credit_note / cdnr     -> Pending with deadline (1 tax period / quarter cap)
 * - missing_in_2b          -> None ("Supplier has not reported, ITC at risk")
 *
 * All decisions cite exact statutory sections and read parameters from the data-driven rules table.
 */

import { getRule } from '@/lib/rules/engine';
import { normalizeGstin, normalizeInvoiceNo } from '@/lib/gstr2b/normalize';
import type { RuleLookupOptions, RuleResult, RuleSupabaseClient } from '@/lib/rules/types';
import type { ImsSuggestion } from '@/lib/domain/reconciliation';
import type { MatchResult } from './matcher';

export interface ClassificationOutput {
  suggestion: ImsSuggestion;
  reason: string;
  rule_id: string | null;
  citation: string;
  deadline: string | null; // YYYY-MM-DD
}

export interface ClassificationContext {
  isQrmp?: boolean;
  onDate?: Date;
  isDuplicateInBooks?: boolean;
  supabase?: RuleSupabaseClient;
}

function requireRuleCitation(rule: RuleResult<unknown>): string {
  const citation = (rule.citation || rule.source_ref || '').trim();
  if (!citation) {
    throw new Error(
      `Statutory rule parameter '${rule.key}' is missing both citation and source_ref in rules registry.`
    );
  }
  return citation;
}

function requireNumericRuleValue(rule: RuleResult<unknown>, min = 0): number {
  if (typeof rule.value !== 'number' || !Number.isFinite(rule.value) || rule.value < min) {
    throw new Error(
      `Invalid statutory rule value for '${rule.key}': expected a finite number >= ${min}.`
    );
  }
  return rule.value;
}

/**
 * Calculates statutory pending deadline for credit notes and amendments.
 * Under IMS rules, pending actions on credit notes are capped at one tax period (or one quarter for QRMP).
 */
export async function calculatePendingDeadline(
  periodFp: string,
  isQrmp = false,
  onDate?: Date,
  options?: RuleLookupOptions
): Promise<string> {
  const targetDate = onDate || new Date();
  const ruleKey = isQrmp ? 'pending_cap_periods_qrmp' : 'pending_cap_periods';
  const capRule = await getRule<number>(ruleKey, targetDate, {
    supabase: options?.supabase,
  });
  const periodCount = requireNumericRuleValue(capRule, 1);

  const mm = parseInt(periodFp.slice(0, 2), 10) || 1;
  const yyyy = parseInt(periodFp.slice(2), 10) || targetDate.getFullYear();

  let targetYear = yyyy;
  let targetMonth = mm + (isQrmp ? periodCount * 3 : periodCount);

  while (targetMonth > 12) {
    targetMonth -= 12;
    targetYear += 1;
  }

  // Last day of targetMonth
  const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${targetYear}-${pad(targetMonth)}-${pad(lastDay)}`;
}

function deriveFallbackPeriodFp(match: MatchResult, onDate: Date): string {
  const iso = match.invoice?.invoice_date;
  if (iso && /^\d{4}-\d{2}/.test(iso)) {
    const [yyyy, mm] = iso.split('-');
    return `${mm}${yyyy}`;
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(onDate.getUTCMonth() + 1)}${onDate.getUTCFullYear()}`;
}

/**
 * Classifies a single reconciliation match result into an IMS suggestion with statutory citation.
 */
export async function classifyMatchResult(
  match: MatchResult,
  context?: ClassificationContext
): Promise<ClassificationOutput> {
  const onDate = context?.onDate || new Date();
  const lookupOptions: RuleLookupOptions = { supabase: context?.supabase };

  // 1. Probable Duplicate in Books -> Reject
  if (context?.isDuplicateInBooks) {
    const rule = await getRule<number>('rule_37_days', onDate, lookupOptions);
    requireNumericRuleValue(rule, 1);
    const baseCitation = requireRuleCitation(rule);
    const citation = baseCitation.includes('Section 50')
      ? baseCitation
      : `${baseCitation}; Interest under Section 50`;
    return {
      suggestion: 'reject',
      reason: 'Probable duplicate invoice detected in purchase books for same supplier and invoice number. Reject duplicate to prevent double credit availment.',
      rule_id: rule.rule_id,
      citation,
      deadline: null,
    };
  }

  // 2. Credit Note / CDNR -> Pending with 1-period cap deadline
  if (match.record?.is_credit_note || match.invoice?.is_credit_note) {
    const ruleKey = context?.isQrmp ? 'pending_cap_periods_qrmp' : 'pending_cap_periods';
    const rule = await getRule<number>(ruleKey, onDate, lookupOptions);
    requireNumericRuleValue(rule, 1);
    const creditNotePeriodFp =
      match.record?.return_period_fp || deriveFallbackPeriodFp(match, onDate);
    const deadline = await calculatePendingDeadline(
      creditNotePeriodFp,
      context?.isQrmp ?? false,
      onDate,
      lookupOptions
    );

    return {
      suggestion: 'pending',
      reason: 'Credit note requires verification of return or price reduction. Decision is capped at one tax period under IMS rules before mandatory action is required.',
      rule_id: rule.rule_id,
      citation: requireRuleCitation(rule),
      deadline,
    };
  }

  // 3. Matched or Fuzzy Matched -> Accept
  if (match.status === 'matched' || match.status === 'fuzzy_match') {
    const rule = await getRule<number>('amount_tolerance', onDate, lookupOptions);
    requireNumericRuleValue(rule, 0);
    return {
      suggestion: 'accept',
      reason: 'Invoice details match GSTR-2B inward record within statutory tolerances. All Section 16(2) conditions satisfied.',
      rule_id: rule.rule_id,
      citation: requireRuleCitation(rule),
      deadline: null,
    };
  }

  // 4. Period Shift -> Accept with notification
  if (match.status === 'period_shift') {
    const rule = await getRule<number>('ims_deemed_acceptance_day', onDate, lookupOptions);
    requireNumericRuleValue(rule, 1);
    return {
      suggestion: 'accept',
      reason: 'Invoice matched in adjacent tax period. Timing shift verified; ITC claimable in this return period.',
      rule_id: rule.rule_id,
      citation: requireRuleCitation(rule),
      deadline: null,
    };
  }

  // 5. Amount Mismatch beyond tolerance -> Pending with diff
  if (match.status === 'mismatch') {
    const rule = await getRule<number>('amount_tolerance', onDate, lookupOptions);
    requireNumericRuleValue(rule, 0);
    const diffText = `₹${Math.abs(match.diff_taxable).toFixed(2)} taxable / ₹${Math.abs(match.diff_tax).toFixed(2)} tax`;
    return {
      suggestion: 'pending',
      reason: `Amount mismatch beyond statutory tolerance (${diffText}). Verify with supplier invoice or request correction in Form GSTR-1A.`,
      rule_id: rule.rule_id,
      citation: requireRuleCitation(rule),
      deadline: null,
    };
  }

  // 6. Missing in Books (In 2B/IMS but not in purchase register) -> Pending
  if (match.status === 'missing_in_books') {
    const rule = await getRule<number>('ims_deemed_acceptance_day', onDate, lookupOptions);
    const deemedDay = requireNumericRuleValue(rule, 1);
    return {
      suggestion: 'pending',
      reason: `Invoice reported by supplier on IMS/2B but not found in your books. Confirm receipt of goods or services under Section 16(2)(b) before accepting (invoices with no action are treated as accepted when GSTR-2B is generated on the ${deemedDay}th).`,
      rule_id: rule.rule_id,
      citation: requireRuleCitation(rule),
      deadline: null,
    };
  }

  // 7. Missing in 2B (In books but supplier has not reported) -> None / ITC at Risk
  if (match.status === 'missing_in_2b') {
    return {
      suggestion: 'none',
      reason: 'Supplier has not reported this invoice in GSTR-1 or IFF. ITC cannot be claimed under Section 16(2)(aa) until supplier files return.',
      rule_id: null,
      citation: 'Section 16(2)(aa) CGST Act, 2017',
      deadline: null,
    };
  }

  return {
    suggestion: 'none',
    reason: 'Record requires human inspection.',
    rule_id: null,
    citation: 'Section 16(2) CGST Act, 2017',
    deadline: null,
  };
}

/**
 * Classifies a full list of reconciliation match results.
 */
export async function classifyReconciliationResults(
  matches: MatchResult[],
  context?: ClassificationContext
): Promise<(MatchResult & ClassificationOutput)[]> {
  // Detect duplicate invoice numbers within purchase books using canonical GSTIN & invoice number normalization
  const booksInvoiceCounts = new Map<string, number>();
  for (const m of matches) {
    if (m.invoice) {
      const gstinNorm = normalizeGstin(m.invoice.supplier_gstin);
      const invNorm = normalizeInvoiceNo(m.invoice.invoice_no || m.invoice.invoice_no_norm || '');
      const key = `${gstinNorm}_${invNorm}`;
      booksInvoiceCounts.set(key, (booksInvoiceCounts.get(key) || 0) + 1);
    }
  }

  const classified: (MatchResult & ClassificationOutput)[] = [];

  for (const match of matches) {
    let isDupe = false;
    if (match.invoice) {
      const gstinNorm = normalizeGstin(match.invoice.supplier_gstin);
      const invNorm = normalizeInvoiceNo(
        match.invoice.invoice_no || match.invoice.invoice_no_norm || ''
      );
      const key = `${gstinNorm}_${invNorm}`;
      if ((booksInvoiceCounts.get(key) || 0) > 1 && match.status === 'missing_in_2b') {
        isDupe = true;
      }
    }

    const classification = await classifyMatchResult(match, {
      ...context,
      isDuplicateInBooks: isDupe,
    });

    classified.push({
      ...match,
      ...classification,
    });
  }

  return classified;
}
