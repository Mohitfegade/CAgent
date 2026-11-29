import rawTdsRules from '@/lib/rules/tds.json';
import {
  TdsRulesConfigSchema,
  type TdsNatureRule,
  type TdsRulesConfig,
} from './types';

let cachedTdsRules: TdsRulesConfig | null = null;

/**
 * Loads and validates the Income-tax Act 2025 (Section 393) TDS rules config from src/lib/rules/tds.json.
 * Never hardcode rates, thresholds, due dates, or interest/late-fee constants in code.
 */
export function getTdsRulesConfig(): TdsRulesConfig {
  if (!cachedTdsRules) {
    cachedTdsRules = TdsRulesConfigSchema.parse(rawTdsRules);
  }
  return cachedTdsRules;
}

export function findTdsNatureRule(
  natureCode: string,
  config?: TdsRulesConfig
): TdsNatureRule | undefined {
  const cfg = config ?? getTdsRulesConfig();
  return cfg.natures.find((n) => n.nature_code === natureCode);
}
