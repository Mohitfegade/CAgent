/**
 * Statutory GST Rules & Rate Computation Engine
 *
 * Evaluates statutory parameters and GST rates using effective-date boundaries and
 * description-level disambiguation. Pure and deterministic.
 */

import {
  loadRuleParamRows,
  loadRateRuleRows,
  normalizeDate,
  isDateEffective,
} from './lookup';
import type { RuleResult, RateResult, RuleLookupOptions } from './types';

function testDescriptionPattern(pattern: string, description: string): boolean {
  try {
    const sanitized = pattern.replace(/^\(\?[a-zA-Z]+\)/, '');
    const regex = new RegExp(sanitized, 'i');
    return regex.test(description);
  } catch {
    return false;
  }
}

/**
 * Retrieves an effective statutory rule parameter for a given date.
 *
 * @param key - The unique parameter key (e.g. 'ims_deemed_acceptance_day', 'rule_37_days')
 * @param onDate - Statutory reference date (defaults to current date)
 * @param options - Cache and DB options
 */
export async function getRule<T = unknown>(
  key: string,
  onDate?: string | Date | null,
  options?: RuleLookupOptions
): Promise<RuleResult<T>> {
  const targetDate = normalizeDate(onDate);
  const rows = await loadRuleParamRows(key, options);

  if (rows.length === 0) {
    throw new Error(`Statutory rule parameter '${key}' not found in rules registry`);
  }

  // Find effective version on targetDate (rows ordered by effective_from DESC)
  const matched = rows.find((r) =>
    isDateEffective(targetDate, r.effective_from, r.effective_to)
  );

  if (!matched) {
    // If no exact interval matched, pick the earliest or latest active
    const fallback = rows[0];
    return {
      key: fallback.key,
      value: fallback.value as T,
      rule_id: fallback.id ?? null,
      citation: fallback.citation || fallback.source_ref,
      source_ref: fallback.source_ref,
      description: fallback.description,
      effective_from: fallback.effective_from,
      effective_to: fallback.effective_to,
      verified_by_ca: fallback.verified_by_ca,
    };
  }

  return {
    key: matched.key,
    value: matched.value as T,
    rule_id: matched.id ?? null,
    citation: matched.citation || matched.source_ref,
    source_ref: matched.source_ref,
    description: matched.description,
    effective_from: matched.effective_from,
    effective_to: matched.effective_to,
    verified_by_ca: matched.verified_by_ca,
  };
}

/**
 * Retrieves the canonical statutory rupee rounding/amount tolerance from `rule_params` ('amount_tolerance').
 */
export async function getAmountTolerance(
  onDate?: string | Date | null,
  options?: RuleLookupOptions
): Promise<number> {
  const rule = await getRule<number>('amount_tolerance', onDate, options);
  if (typeof rule.value !== 'number' || !Number.isFinite(rule.value) || rule.value < 0) {
    throw new Error(
      "Invalid statutory rule value for 'amount_tolerance': expected a non-negative number."
    );
  }
  return rule.value;
}

/**
 * Determines statutory GST rate for an item based on its description, HSN code, and invoice date.
 *
 * Handles:
 * - HSN Chapter 4820 disambiguation (exercise books vs commercial registers/diaries)
 * - Date boundary for student exercise books (12% before 2025-09-22, 0% Nil from 2025-09-22 onwards)
 * - HSN Chapter 4901 printed books (Nil 0%)
 * - HSN 9608 pens (18%) and HSN 9609 pencils (12%)
 *
 * @param description - Itemized invoice description
 * @param hsn - Optional HSN/SAC code
 * @param onDate - Invoice transaction date
 * @param options - Lookup options
 */
export async function getRateForItem(
  description: string,
  hsn?: string | null,
  onDate?: string | Date | null,
  options?: RuleLookupOptions
): Promise<RateResult> {
  const targetDate = normalizeDate(onDate);
  const cleanDesc = (description || '').trim();
  const cleanHsn = (hsn || '').replace(/\D/g, '').trim();

  const allRules = await loadRateRuleRows(options);

  // 1. Filter by date validity
  const dateValidRules = allRules.filter((r) =>
    isDateEffective(targetDate, r.effective_from, r.effective_to)
  );

  // 2. If HSN is provided, match HSN prefix first
  if (cleanHsn.length >= 2) {
    const hsnMatches = dateValidRules.filter((r) => {
      const prefix = r.hsn_prefix.replace(/\D/g, '');
      return cleanHsn.startsWith(prefix) || prefix.startsWith(cleanHsn);
    });

    if (hsnMatches.length > 0) {
      // Check description pattern among HSN matches
      for (const rule of hsnMatches) {
        if (rule.description_pattern && cleanDesc) {
          if (testDescriptionPattern(rule.description_pattern, cleanDesc)) {
            return {
              rate: rule.rate,
              rule_id: rule.id ?? null,
              rule_key: rule.rule_key,
              citation: rule.citation || rule.source_ref,
              source_ref: rule.source_ref,
              description: rule.description,
              notes: rule.notes,
              hsn: cleanHsn,
              matched_pattern: rule.description_pattern,
              effective_from: rule.effective_from,
              effective_to: rule.effective_to,
              verified_by_ca: rule.verified_by_ca,
            };
          }
        }
      }

      // If no pattern matched description, use the first HSN match without pattern or first available
      const defaultHsnRule =
        hsnMatches.find((r) => !r.description_pattern) || hsnMatches[0];

      return {
        rate: defaultHsnRule.rate,
        rule_id: defaultHsnRule.id ?? null,
        rule_key: defaultHsnRule.rule_key,
        citation: defaultHsnRule.citation || defaultHsnRule.source_ref,
        source_ref: defaultHsnRule.source_ref,
        description: defaultHsnRule.description,
        notes: defaultHsnRule.notes,
        hsn: cleanHsn,
        matched_pattern: null,
        effective_from: defaultHsnRule.effective_from,
        effective_to: defaultHsnRule.effective_to,
        verified_by_ca: defaultHsnRule.verified_by_ca,
      };
    }
  }

  // 3. If no HSN or no HSN match, match description pattern across all active rules
  if (cleanDesc) {
    for (const rule of dateValidRules) {
      if (rule.description_pattern) {
        if (testDescriptionPattern(rule.description_pattern, cleanDesc)) {
          return {
            rate: rule.rate,
            rule_id: rule.id ?? null,
            rule_key: rule.rule_key,
            citation: rule.citation || rule.source_ref,
            source_ref: rule.source_ref,
            description: rule.description,
            notes: rule.notes,
            hsn: rule.hsn_prefix,
            matched_pattern: rule.description_pattern,
            effective_from: rule.effective_from,
            effective_to: rule.effective_to,
            verified_by_ca: rule.verified_by_ca,
          };
        }
      }
    }
  }

  // 4. Default standard rate fallback (18% standard Indian GST rate)
  return {
    rate: 18.0,
    rule_id: null,
    rule_key: 'standard_goods_fallback',
    citation: 'Section 9 CGST Act, 2017 (Standard Goods Schedule 18%)',
    source_ref: 'RULE-04: Standard residual rate fallback',
    description: 'Residual standard rate for goods where no specific concession applies.',
    notes: 'Default unclassified goods rate.',
    hsn: cleanHsn || null,
    matched_pattern: null,
    effective_from: '2017-07-01',
    effective_to: null,
    verified_by_ca: false,
  };
}
