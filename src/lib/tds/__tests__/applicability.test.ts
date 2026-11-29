import { describe, expect, it } from 'vitest';
import {
  checkDeductorApplicability,
  checkPaymentApplicability,
} from '../applicability';
import { getTdsRulesConfig } from '../rules';
import type { TdsEntityType } from '../types';

const cfg = getTdsRulesConfig();
const BIZ_LIMIT = cfg.applicability_limits.business_turnover_audit_threshold_paise;
const PROF_LIMIT = cfg.applicability_limits.profession_receipts_audit_threshold_paise;

describe('checkDeductorApplicability', () => {
  it.each<TdsEntityType>(cfg.applicability_limits.always_applicable_entity_types)(
    'returns applicable (ENTITY_ALWAYS_LIABLE) for %s regardless of turnover',
    (entityType) => {
      const result = checkDeductorApplicability({
        entityType,
        prevFyTurnoverPaise: null,
        taxAuditApplicable: null,
      });

      expect(result).toEqual({
        decision: 'applicable',
        reasonCode: 'ENTITY_ALWAYS_LIABLE',
        reason: expect.stringContaining(entityType),
        citation: cfg.applicability_limits.citation,
      });
    }
  );

  it.each([
    {
      label: 'individual with taxAuditApplicable=true and null turnover',
      entityType: 'individual' as const,
      prevFyTurnoverPaise: null,
      taxAuditApplicable: true,
      isProfessionalPractice: false,
      expectedDecision: 'applicable' as const,
      expectedReasonCode: 'IND_HUF_TAX_AUDIT_APPLICABLE',
    },
    {
      label: 'huf with taxAuditApplicable=true even below turnover limit',
      entityType: 'huf' as const,
      prevFyTurnoverPaise: 100_000_000,
      taxAuditApplicable: true,
      isProfessionalPractice: false,
      expectedDecision: 'applicable' as const,
      expectedReasonCode: 'IND_HUF_TAX_AUDIT_APPLICABLE',
    },
    {
      label: 'individual business at exact Rs 1 Cr limit with taxAuditApplicable=false',
      entityType: 'individual' as const,
      prevFyTurnoverPaise: BIZ_LIMIT,
      taxAuditApplicable: false,
      isProfessionalPractice: false,
      expectedDecision: 'not_applicable' as const,
      expectedReasonCode: 'IND_HUF_BELOW_AUDIT_LIMIT',
    },
    {
      label: 'huf business below Rs 1 Cr limit with taxAuditApplicable=false',
      entityType: 'huf' as const,
      prevFyTurnoverPaise: BIZ_LIMIT - 1,
      taxAuditApplicable: false,
      isProfessionalPractice: false,
      expectedDecision: 'not_applicable' as const,
      expectedReasonCode: 'IND_HUF_BELOW_AUDIT_LIMIT',
    },
    {
      label: 'individual business 1 paisa above Rs 1 Cr limit with taxAuditApplicable=false',
      entityType: 'individual' as const,
      prevFyTurnoverPaise: BIZ_LIMIT + 1,
      taxAuditApplicable: false,
      isProfessionalPractice: false,
      expectedDecision: 'applicable' as const,
      expectedReasonCode: 'IND_HUF_TURNOVER_ABOVE_AUDIT_LIMIT',
    },
    {
      label: 'individual business above Rs 1 Cr limit with taxAuditApplicable=null',
      entityType: 'individual' as const,
      prevFyTurnoverPaise: BIZ_LIMIT + 50_000,
      taxAuditApplicable: null,
      isProfessionalPractice: false,
      expectedDecision: 'applicable' as const,
      expectedReasonCode: 'IND_HUF_TURNOVER_ABOVE_AUDIT_LIMIT',
    },
    {
      label: 'individual professional practice at exact Rs 50L limit with taxAuditApplicable=false',
      entityType: 'individual' as const,
      prevFyTurnoverPaise: PROF_LIMIT,
      taxAuditApplicable: false,
      isProfessionalPractice: true,
      expectedDecision: 'not_applicable' as const,
      expectedReasonCode: 'IND_HUF_BELOW_AUDIT_LIMIT',
    },
    {
      label: 'individual professional practice 1 paisa above Rs 50L limit',
      entityType: 'individual' as const,
      prevFyTurnoverPaise: PROF_LIMIT + 1,
      taxAuditApplicable: false,
      isProfessionalPractice: true,
      expectedDecision: 'applicable' as const,
      expectedReasonCode: 'IND_HUF_TURNOVER_ABOVE_AUDIT_LIMIT',
    },
    {
      label: 'individual with null turnover and null taxAuditApplicable',
      entityType: 'individual' as const,
      prevFyTurnoverPaise: null,
      taxAuditApplicable: null,
      isProfessionalPractice: false,
      expectedDecision: 'needs_ca_confirmation' as const,
      expectedReasonCode: 'MISSING_AUDIT_OR_TURNOVER_INFO',
    },
    {
      label: 'huf with taxAuditApplicable=false but null turnover',
      entityType: 'huf' as const,
      prevFyTurnoverPaise: null,
      taxAuditApplicable: false,
      isProfessionalPractice: false,
      expectedDecision: 'needs_ca_confirmation' as const,
      expectedReasonCode: 'MISSING_AUDIT_OR_TURNOVER_INFO',
    },
    {
      label: 'individual with turnover below limit but taxAuditApplicable=null',
      entityType: 'individual' as const,
      prevFyTurnoverPaise: BIZ_LIMIT - 10_000,
      taxAuditApplicable: null,
      isProfessionalPractice: false,
      expectedDecision: 'needs_ca_confirmation' as const,
      expectedReasonCode: 'MISSING_AUDIT_OR_TURNOVER_INFO',
    },
  ])(
    '$label -> $expectedDecision ($expectedReasonCode)',
    ({
      entityType,
      prevFyTurnoverPaise,
      taxAuditApplicable,
      isProfessionalPractice,
      expectedDecision,
      expectedReasonCode,
    }) => {
      const result = checkDeductorApplicability({
        entityType,
        prevFyTurnoverPaise,
        taxAuditApplicable,
        isProfessionalPractice,
      });

      expect(result.decision).toBe(expectedDecision);
      expect(result.reasonCode).toBe(expectedReasonCode);
      expect(result.citation).toBe(cfg.applicability_limits.citation);
    }
  );

  it('supports bigint turnover values using BigInt comparison', () => {
    const result = checkDeductorApplicability({
      entityType: 'individual',
      prevFyTurnoverPaise: BigInt(BIZ_LIMIT) + BigInt(1),
      taxAuditApplicable: false,
    });

    expect(result.decision).toBe('applicable');
    expect(result.reasonCode).toBe('IND_HUF_TURNOVER_ABOVE_AUDIT_LIMIT');
  });

  it('rejects floating-point or negative turnover paise values', () => {
    expect(() =>
      checkDeductorApplicability({
        entityType: 'individual',
        prevFyTurnoverPaise: 100.5,
        taxAuditApplicable: false,
      })
    ).toThrow();

    expect(() =>
      checkDeductorApplicability({
        entityType: 'individual',
        prevFyTurnoverPaise: -100,
        taxAuditApplicable: false,
      })
    ).toThrow();
  });

  it('returns needs_ca_confirmation for unknown entityType', () => {
    const result = checkDeductorApplicability({
      entityType: 'unknown',
      prevFyTurnoverPaise: BIZ_LIMIT + 100,
      taxAuditApplicable: true,
    });

    expect(result.decision).toBe('needs_ca_confirmation');
    expect(result.reasonCode).toBe('UNKNOWN_DEDUCTOR_ENTITY_TYPE');
  });

  it('reads thresholds from custom config rather than hardcoded constants', () => {
    const customConfig = {
      ...cfg,
      applicability_limits: {
        ...cfg.applicability_limits,
        business_turnover_audit_threshold_paise: 200_000_000,
        citation: 'Custom Test Citation',
      },
    };

    const result = checkDeductorApplicability({
      entityType: 'individual',
      prevFyTurnoverPaise: 250_000_000,
      taxAuditApplicable: false,
      config: customConfig,
    });

    expect(result.decision).toBe('applicable');
    expect(result.reasonCode).toBe('IND_HUF_TURNOVER_ABOVE_AUDIT_LIMIT');
    expect(result.citation).toBe('Custom Test Citation');
  });
});

describe('checkPaymentApplicability', () => {
  it.each([
    {
      label: 'deductor not applicable overrides payment nature',
      input: {
        deductorDecision: 'not_applicable' as const,
        natureCode: 'PROFESSIONAL_FEES',
      },
      expectedDecision: 'not_applicable' as const,
      expectedReasonCode: 'DEDUCTOR_NOT_APPLICABLE',
    },
    {
      label: 'personal expense is exempt from business TDS',
      input: {
        deductorDecision: 'applicable' as const,
        natureCode: 'CONTRACTOR_IND_HUF',
        isPersonalExpense: true,
      },
      expectedDecision: 'not_applicable' as const,
      expectedReasonCode: 'PERSONAL_EXPENSE_EXEMPT',
    },
    {
      label: 'valid zero-rate Form 121 exempts payment',
      input: {
        deductorDecision: 'applicable' as const,
        natureCode: 'TECHNICAL_FEES',
        hasValidForm121ZeroRate: true,
      },
      expectedDecision: 'not_applicable' as const,
      expectedReasonCode: 'FORM_121_ZERO_RATE_CERT',
    },
    {
      label: 'deductor needing CA confirmation propagates needs_ca_confirmation',
      input: {
        deductorDecision: 'needs_ca_confirmation' as const,
        natureCode: 'RENT_LAND_BLDG',
      },
      expectedDecision: 'needs_ca_confirmation' as const,
      expectedReasonCode: 'DEDUCTOR_NEEDS_CA_CONFIRMATION',
    },
    {
      label: 'unknown nature code requires CA confirmation',
      input: {
        deductorDecision: 'applicable' as const,
        natureCode: 'NON_EXISTENT_NATURE',
      },
      expectedDecision: 'needs_ca_confirmation' as const,
      expectedReasonCode: 'UNKNOWN_NATURE_CODE',
    },
    {
      label: 'applicable deductor with valid nature code returns applicable',
      input: {
        deductorDecision: 'applicable' as const,
        natureCode: 'PROFESSIONAL_FEES',
      },
      expectedDecision: 'applicable' as const,
      expectedReasonCode: 'PAYMENT_TDS_APPLICABLE',
    },
  ])('$label', ({ input, expectedDecision, expectedReasonCode }) => {
    const result = checkPaymentApplicability(input);
    expect(result.decision).toBe(expectedDecision);
    expect(result.reasonCode).toBe(expectedReasonCode);
    expect(result.reason.length).toBeGreaterThan(0);
  });

  it('references Form 121 label from rules config for zero-rate cert', () => {
    const result = checkPaymentApplicability({
      deductorDecision: 'applicable',
      natureCode: 'CONTRACTOR_OTHER',
      hasValidForm121ZeroRate: true,
    });
    expect(result.reason).toContain(cfg.forms.lower_deduction_certificate);
  });
});
