import { findTdsNatureRule, getTdsRulesConfig } from './rules';
import type { TdsEntityType, TdsNatureRule, TdsRulesConfig } from './types';

export type TdsClassificationConfidence = 'high' | 'medium' | 'low';

export interface SuggestTdsNatureInput {
  vendorName?: string | null;
  lineDescriptions?: string[] | null;
  billCategory?: string | null;
  existingNatureMap?: Record<string, string> | null;
  vendorEntityType?: TdsEntityType | null;
  config?: TdsRulesConfig;
}

export interface TdsNatureSuggestion {
  suggestedNatureCode: string | null;
  paymentCode: string | null;
  label: string | null;
  confidence: TdsClassificationConfidence;
  matchedKeyword: string | null;
  requiresHumanConfirmation: true;
}

interface KeywordCandidate {
  rule: TdsNatureRule;
  keyword: string;
  matchTier: 1 | 2;
  sourceWeight: 1 | 3;
  keywordLength: number;
}

const CONTRACTOR_IND_HUF_CODE = 'CONTRACTOR_IND_HUF';
const CONTRACTOR_OTHER_CODE = 'CONTRACTOR_OTHER';

function normalizeText(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchKeywordTier(text: string, keyword: string): 0 | 1 | 2 {
  if (!text || !keyword) return 0;
  const normalizedKeyword = normalizeText(keyword);
  if (!normalizedKeyword) return 0;
  const escaped = escapeRegExp(normalizedKeyword);

  const exactRegex = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`);
  if (exactRegex.test(text)) {
    return 2;
  }

  const inflectedRegex = new RegExp(
    `(?:^|[^a-z0-9])${escaped}(?:s|es|al|als|ing|ed|er|ers|ation)?(?:$|[^a-z0-9])`
  );
  if (inflectedRegex.test(text)) {
    return 1;
  }

  return 0;
}

function isContractorRule(rule: TdsNatureRule): boolean {
  return (
    rule.nature_code === CONTRACTOR_IND_HUF_CODE ||
    rule.nature_code === CONTRACTOR_OTHER_CODE
  );
}

function resolveContractorRule(
  rule: TdsNatureRule,
  vendorEntityType: TdsEntityType | null | undefined,
  cfg: TdsRulesConfig
): { rule: TdsNatureRule; entityResolved: boolean } {
  if (!isContractorRule(rule)) {
    return { rule, entityResolved: true };
  }

  if (vendorEntityType === 'individual' || vendorEntityType === 'huf') {
    const indRule = findTdsNatureRule(CONTRACTOR_IND_HUF_CODE, cfg);
    return { rule: indRule ?? rule, entityResolved: true };
  }

  if (vendorEntityType && vendorEntityType !== 'unknown') {
    const otherRule = findTdsNatureRule(CONTRACTOR_OTHER_CODE, cfg);
    return { rule: otherRule ?? rule, entityResolved: true };
  }

  return { rule, entityResolved: false };
}

function matchExistingNatureMap(
  input: SuggestTdsNatureInput,
  cfg: TdsRulesConfig
): TdsNatureSuggestion | null {
  const map = input.existingNatureMap;
  if (!map) return null;

  const entries: Array<{ rawKey: string; normKey: string; rule: TdsNatureRule }> = [];
  for (const [rawKey, natureCode] of Object.entries(map)) {
    const normKey = normalizeText(rawKey);
    if (!normKey) continue;
    const rule = findTdsNatureRule(natureCode, cfg);
    if (rule) {
      entries.push({ rawKey, normKey, rule });
    }
  }
  if (entries.length === 0) return null;

  const normVendor = normalizeText(input.vendorName);
  if (normVendor) {
    const vendorMatch = entries.find((e) => e.normKey === normVendor);
    if (vendorMatch) {
      return {
        suggestedNatureCode: vendorMatch.rule.nature_code,
        paymentCode: vendorMatch.rule.payment_code,
        label: vendorMatch.rule.label,
        confidence: 'high',
        matchedKeyword: vendorMatch.rawKey,
        requiresHumanConfirmation: true,
      };
    }
  }

  const normCategory = normalizeText(input.billCategory);
  if (normCategory) {
    const categoryMatch = entries.find((e) => e.normKey === normCategory);
    if (categoryMatch) {
      const resolved = resolveContractorRule(
        categoryMatch.rule,
        input.vendorEntityType,
        cfg
      );
      return {
        suggestedNatureCode: resolved.rule.nature_code,
        paymentCode: resolved.rule.payment_code,
        label: resolved.rule.label,
        confidence: resolved.entityResolved ? 'high' : 'medium',
        matchedKeyword: categoryMatch.rawKey,
        requiresHumanConfirmation: true,
      };
    }
  }

  const normLines = (input.lineDescriptions ?? [])
    .map((d) => normalizeText(d))
    .filter(Boolean);
  for (const line of normLines) {
    const lineMatch = entries.find((e) => e.normKey === line);
    if (lineMatch) {
      const resolved = resolveContractorRule(
        lineMatch.rule,
        input.vendorEntityType,
        cfg
      );
      return {
        suggestedNatureCode: resolved.rule.nature_code,
        paymentCode: resolved.rule.payment_code,
        label: resolved.rule.label,
        confidence: resolved.entityResolved ? 'high' : 'medium',
        matchedKeyword: lineMatch.rawKey,
        requiresHumanConfirmation: true,
      };
    }
  }

  // Fallback: longest key word-boundary match in combined text
  const combinedText = [normCategory, ...normLines, normVendor]
    .filter(Boolean)
    .join(' ');
  const sortedByLen = [...entries].sort(
    (a, b) => b.normKey.length - a.normKey.length
  );
  for (const entry of sortedByLen) {
    if (matchKeywordTier(combinedText, entry.normKey) > 0) {
      const resolved = resolveContractorRule(
        entry.rule,
        input.vendorEntityType,
        cfg
      );
      return {
        suggestedNatureCode: resolved.rule.nature_code,
        paymentCode: resolved.rule.payment_code,
        label: resolved.rule.label,
        confidence: resolved.entityResolved ? 'high' : 'medium',
        matchedKeyword: entry.rawKey,
        requiresHumanConfirmation: true,
      };
    }
  }

  return null;
}

function getNatureGroupKey(rule: TdsNatureRule): string {
  return isContractorRule(rule) ? 'CONTRACTOR_94C' : rule.nature_code;
}

/**
 * Deterministically suggests a TDS nature of payment from plain-text invoice/vendor
 * metadata using `existingNatureMap` first and then `config.natures[].keywords`.
 *
 * Never performs LLM tax math and ALWAYS marks `requiresHumanConfirmation: true`.
 */
export function suggestTdsNature(
  input: SuggestTdsNatureInput
): TdsNatureSuggestion {
  const cfg = input.config ?? getTdsRulesConfig();

  const mapped = matchExistingNatureMap(input, cfg);
  if (mapped) {
    return mapped;
  }

  const categoryAndLineText = [
    normalizeText(input.billCategory),
    ...(input.lineDescriptions ?? []).map((d) => normalizeText(d)),
  ]
    .filter(Boolean)
    .join(' ');
  const vendorText = normalizeText(input.vendorName);

  const candidates: KeywordCandidate[] = [];

  for (const rule of cfg.natures) {
    for (const keyword of rule.keywords) {
      const primaryTier = matchKeywordTier(categoryAndLineText, keyword);
      if (primaryTier > 0) {
        candidates.push({
          rule,
          keyword,
          matchTier: primaryTier as 1 | 2,
          sourceWeight: 3,
          keywordLength: normalizeText(keyword).length,
        });
        continue;
      }

      const vendorTier = matchKeywordTier(vendorText, keyword);
      if (vendorTier > 0) {
        candidates.push({
          rule,
          keyword,
          matchTier: vendorTier as 1 | 2,
          sourceWeight: 1,
          keywordLength: normalizeText(keyword).length,
        });
      }
    }
  }

  if (candidates.length === 0) {
    return {
      suggestedNatureCode: null,
      paymentCode: null,
      label: null,
      confidence: 'low',
      matchedKeyword: null,
      requiresHumanConfirmation: true,
    };
  }

  candidates.sort((a, b) => {
    if (b.matchTier !== a.matchTier) return b.matchTier - a.matchTier;
    if (b.keywordLength !== a.keywordLength) {
      return b.keywordLength - a.keywordLength;
    }
    return b.sourceWeight - a.sourceWeight;
  });

  const best = candidates[0];
  const resolved = resolveContractorRule(
    best.rule,
    input.vendorEntityType,
    cfg
  );

  const bestNormalizedKeyword = normalizeText(best.keyword);
  const distinctGroups = new Set(
    candidates
      .filter((c) => {
        const kw = normalizeText(c.keyword);
        return kw === bestNormalizedKeyword || !bestNormalizedKeyword.includes(kw);
      })
      .map((c) => getNatureGroupKey(c.rule))
  );
  const hasCompetingNatures = distinctGroups.size > 1;

  const isHighConfidence =
    best.sourceWeight === 3 &&
    best.matchTier === 2 &&
    resolved.entityResolved &&
    !hasCompetingNatures;

  return {
    suggestedNatureCode: resolved.rule.nature_code,
    paymentCode: resolved.rule.payment_code,
    label: resolved.rule.label,
    confidence: isHighConfidence ? 'high' : 'medium',
    matchedKeyword: best.keyword,
    requiresHumanConfirmation: true,
  };
}
