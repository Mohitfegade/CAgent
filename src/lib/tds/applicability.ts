import { findTdsNatureRule, getTdsRulesConfig } from './rules';
import type { TdsEntityType, TdsRulesConfig } from './types';

export type TdsApplicabilityDecision =
  | 'applicable'
  | 'not_applicable'
  | 'needs_ca_confirmation';

export interface CheckDeductorApplicabilityInput {
  entityType: TdsEntityType;
  /** Prior financial year turnover / gross receipts in integer paise (no floats). */
  prevFyTurnoverPaise: number | bigint | null | undefined;
  /** Whether tax audit under Section 63 / 44AB was applicable in the preceding FY. */
  taxAuditApplicable: boolean | null | undefined;
  /** Set true for professional practices (uses profession receipts audit limit). */
  isProfessionalPractice?: boolean;
  config?: TdsRulesConfig;
}

export interface DeductorApplicabilityResult {
  decision: TdsApplicabilityDecision;
  reasonCode: string;
  reason: string;
  citation: string;
}

export interface CheckPaymentApplicabilityInput {
  deductorDecision: TdsApplicabilityDecision;
  natureCode: string;
  isPersonalExpense?: boolean;
  hasValidForm121ZeroRate?: boolean;
  config?: TdsRulesConfig;
}

export interface PaymentApplicabilityResult {
  decision: TdsApplicabilityDecision;
  reasonCode: string;
  reason: string;
}

const B_ZERO = BigInt(0);

function parseTurnoverPaise(
  value: number | bigint | null | undefined
): bigint | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'bigint') {
    if (value < B_ZERO) {
      throw new RangeError('prevFyTurnoverPaise must be non-negative');
    }
    return value;
  }
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new TypeError(
      'prevFyTurnoverPaise must be a non-negative integer paise value (or bigint)'
    );
  }
  return BigInt(value);
}

/**
 * Determines whether a deductor entity is liable to deduct Income-tax TDS under
 * Income-tax Act, 2025 (Section 393 / Section 63 audit thresholds).
 *
 * Uses integer paise (BigInt) comparisons only and reads all limits from rules config.
 */
export function checkDeductorApplicability(
  input: CheckDeductorApplicabilityInput
): DeductorApplicabilityResult {
  const cfg = input.config ?? getTdsRulesConfig();
  const limits = cfg.applicability_limits;
  const citation = limits.citation;

  if (limits.always_applicable_entity_types.includes(input.entityType)) {
    return {
      decision: 'applicable',
      reasonCode: 'ENTITY_ALWAYS_LIABLE',
      reason: `Entity type "${input.entityType}" is always liable for TDS deduction regardless of prior-year turnover.`,
      citation,
    };
  }

  if (limits.audit_dependent_entity_types.includes(input.entityType)) {
    const turnoverPaise = parseTurnoverPaise(input.prevFyTurnoverPaise);
    const taxAudit = input.taxAuditApplicable ?? null;
    const thresholdPaise = BigInt(
      input.isProfessionalPractice
        ? limits.profession_receipts_audit_threshold_paise
        : limits.business_turnover_audit_threshold_paise
    );

    if (taxAudit === true) {
      return {
        decision: 'applicable',
        reasonCode: 'IND_HUF_TAX_AUDIT_APPLICABLE',
        reason: `Entity type "${input.entityType}" was subject to tax audit in the preceding FY and is liable to deduct TDS.`,
        citation,
      };
    }

    if (turnoverPaise !== null && turnoverPaise > thresholdPaise) {
      return {
        decision: 'applicable',
        reasonCode: 'IND_HUF_TURNOVER_ABOVE_AUDIT_LIMIT',
        reason: `Preceding FY ${input.isProfessionalPractice ? 'professional gross receipts' : 'business turnover'} exceeds the audit threshold (${thresholdPaise.toString()} paise); TDS deduction applies.`,
        citation,
      };
    }

    if (
      taxAudit === false &&
      turnoverPaise !== null &&
      turnoverPaise <= thresholdPaise
    ) {
      return {
        decision: 'not_applicable',
        reasonCode: 'IND_HUF_BELOW_AUDIT_LIMIT',
        reason: `Entity type "${input.entityType}" is not under tax audit and preceding FY turnover/receipts are within the threshold (${thresholdPaise.toString()} paise).`,
        citation,
      };
    }

    return {
      decision: 'needs_ca_confirmation',
      reasonCode: 'MISSING_AUDIT_OR_TURNOVER_INFO',
      reason: `Preceding FY turnover/receipts and tax audit status are required to confirm TDS liability for "${input.entityType}".`,
      citation,
    };
  }

  return {
    decision: 'needs_ca_confirmation',
    reasonCode: 'UNKNOWN_DEDUCTOR_ENTITY_TYPE',
    reason: `Deductor entity type "${input.entityType}" is unknown; CA confirmation is required.`,
    citation,
  };
}

/**
 * Determines whether a specific payment requires TDS deduction given the
 * deductor's applicability status, nature of payment, and exemptions.
 */
export function checkPaymentApplicability(
  input: CheckPaymentApplicabilityInput
): PaymentApplicabilityResult {
  const cfg = input.config ?? getTdsRulesConfig();

  if (input.deductorDecision === 'not_applicable') {
    return {
      decision: 'not_applicable',
      reasonCode: 'DEDUCTOR_NOT_APPLICABLE',
      reason: 'Deductor is not liable to deduct TDS for this financial year.',
    };
  }

  if (input.isPersonalExpense === true) {
    return {
      decision: 'not_applicable',
      reasonCode: 'PERSONAL_EXPENSE_EXEMPT',
      reason:
        'Payment is for personal purposes and exempt from business/profession TDS deduction.',
    };
  }

  if (input.hasValidForm121ZeroRate === true) {
    const formName = cfg.forms.lower_deduction_certificate;
    return {
      decision: 'not_applicable',
      reasonCode: 'FORM_121_ZERO_RATE_CERT',
      reason: `Vendor holds a valid zero-rate ${formName} certificate for this nature of payment.`,
    };
  }

  if (input.deductorDecision === 'needs_ca_confirmation') {
    return {
      decision: 'needs_ca_confirmation',
      reasonCode: 'DEDUCTOR_NEEDS_CA_CONFIRMATION',
      reason:
        'Deductor TDS applicability is pending CA confirmation; payment TDS applicability cannot be finalized.',
    };
  }

  const natureRule = findTdsNatureRule(input.natureCode, cfg);
  if (!natureRule) {
    return {
      decision: 'needs_ca_confirmation',
      reasonCode: 'UNKNOWN_NATURE_CODE',
      reason: `Payment nature code "${input.natureCode}" is not mapped in TDS rules; CA confirmation is required.`,
    };
  }

  return {
    decision: 'applicable',
    reasonCode: 'PAYMENT_TDS_APPLICABLE',
    reason: `TDS is applicable under ${natureRule.new_section} (payment code ${natureRule.payment_code}) subject to threshold checks.`,
  };
}
