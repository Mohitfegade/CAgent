import rawEwayRules from '@/lib/rules/eway.json';
import { EwayRulesConfigSchema, type EwayRulesConfig } from './types';

let cachedRules: EwayRulesConfig | null = null;

/**
 * Loads and validates the E-Way Bill rules configuration from src/lib/rules/eway.json.
 * Never hardcode thresholds, km/day, extension windows, or JSON schema versions in code.
 */
export function getEwayRulesConfig(): EwayRulesConfig {
  if (!cachedRules) {
    cachedRules = EwayRulesConfigSchema.parse(rawEwayRules);
  }
  return cachedRules;
}

/**
 * Resolves the applicable consignment value threshold in integer paise.
 * Intra-state supplies check state_overrides_paise[fromStateCode] first;
 * inter-state supplies always use default_paise (Rs 50,000 = 5,000,000 paise).
 */
export function resolveEwayThresholdPaise(params: {
  fromStateCode: string | number;
  toStateCode: string | number;
  config?: EwayRulesConfig;
}): { thresholdPaise: number; isStateOverride: boolean; citation: string } {
  const cfg = params.config ?? getEwayRulesConfig();
  const { value_threshold } = cfg.rules;
  const fromCode = String(params.fromStateCode).padStart(2, '0');
  const toCode = String(params.toStateCode).padStart(2, '0');

  const isIntraState = fromCode === toCode;
  if (isIntraState && value_threshold.state_overrides_paise[fromCode] !== undefined) {
    return {
      thresholdPaise: value_threshold.state_overrides_paise[fromCode],
      isStateOverride: true,
      citation: value_threshold.citation,
    };
  }

  return {
    thresholdPaise: value_threshold.default_paise,
    isStateOverride: false,
    citation: value_threshold.citation,
  };
}
