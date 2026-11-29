import { describe, expect, it } from 'vitest';
import { suggestTdsNature } from '../classify';
import type { TdsEntityType } from '../types';

describe('suggestTdsNature', () => {
  it('matches existingNatureMap by vendorName first (case-insensitive) and overrides keywords', () => {
    const result = suggestTdsNature({
      vendorName: '  Acme Solutions Pvt Ltd ',
      lineDescriptions: ['Monthly office rent'],
      existingNatureMap: {
        'Acme Solutions Pvt Ltd': 'TECHNICAL_FEES',
      },
      vendorEntityType: 'company',
    });

    expect(result).toEqual({
      suggestedNatureCode: 'TECHNICAL_FEES',
      paymentCode: '94J',
      label: 'Fees for Technical Services / Call Centre',
      confidence: 'high',
      matchedKeyword: 'Acme Solutions Pvt Ltd',
      requiresHumanConfirmation: true,
    });
  });

  it('matches existingNatureMap by billCategory and resolves contractor entity type', () => {
    const result = suggestTdsNature({
      billCategory: 'freight',
      existingNatureMap: {
        freight: 'CONTRACTOR_IND_HUF',
      },
      vendorEntityType: 'company',
    });

    expect(result.suggestedNatureCode).toBe('CONTRACTOR_OTHER');
    expect(result.paymentCode).toBe('94C');
    expect(result.confidence).toBe('high');
    expect(result.matchedKeyword).toBe('freight');
    expect(result.requiresHumanConfirmation).toBe(true);
  });

  it('ignores invalid nature codes in existingNatureMap and falls back to keywords', () => {
    const result = suggestTdsNature({
      vendorName: 'Test Vendor',
      lineDescriptions: ['Statutory audit fees for FY 2025-26'],
      existingNatureMap: {
        'Test Vendor': 'INVALID_NATURE_CODE',
      },
    });

    expect(result.suggestedNatureCode).toBe('PROFESSIONAL_FEES');
    expect(result.paymentCode).toBe('94J');
    expect(result.matchedKeyword).toBe('audit');
    expect(result.requiresHumanConfirmation).toBe(true);
  });

  it.each([
    {
      label: 'professional fees (chartered accountant / audit)',
      input: {
        lineDescriptions: ['Statutory audit and tax filing fee'],
        billCategory: 'Professional Services',
      },
      expectedNature: 'PROFESSIONAL_FEES',
      expectedPaymentCode: '94J',
      expectedKeyword: 'audit',
    },
    {
      label: 'technical fees (software / it support)',
      input: {
        lineDescriptions: ['Annual cloud support and SaaS subscription'],
      },
      expectedNature: 'TECHNICAL_FEES',
      expectedPaymentCode: '94J',
      expectedKeyword: 'cloud support',
    },
    {
      label: 'rent land/building (office rent)',
      input: {
        lineDescriptions: ['Monthly office rent for Pune branch'],
      },
      expectedNature: 'RENT_LAND_BLDG',
      expectedPaymentCode: '94I',
      expectedKeyword: 'office rent',
    },
    {
      label: 'rent plant/machinery (equipment rent beats generic rent)',
      input: {
        lineDescriptions: ['Monthly equipment rent for DG set'],
      },
      expectedNature: 'RENT_PLANT_MACHINERY',
      expectedPaymentCode: '94I',
      expectedKeyword: 'equipment rent',
    },
    {
      label: 'commission / brokerage',
      input: {
        lineDescriptions: ['Sales brokerage on Q3 orders'],
      },
      expectedNature: 'COMMISSION_BROKERAGE',
      expectedPaymentCode: '94H',
      expectedKeyword: 'brokerage',
    },
    {
      label: 'interest other than securities',
      input: {
        lineDescriptions: ['Unsecured loan interest for October'],
      },
      expectedNature: 'INTEREST_OTHER',
      expectedPaymentCode: '94A',
      expectedKeyword: 'unsecured loan',
    },
  ])(
    'matches $label deterministically',
    ({ input, expectedNature, expectedPaymentCode, expectedKeyword }) => {
      const result = suggestTdsNature(input);

      expect(result.suggestedNatureCode).toBe(expectedNature);
      expect(result.paymentCode).toBe(expectedPaymentCode);
      expect(result.matchedKeyword).toBe(expectedKeyword);
      expect(result.confidence).toBe('high');
      expect(result.requiresHumanConfirmation).toBe(true);
    }
  );

  it.each<{
    vendorEntityType: TdsEntityType;
    expectedNature: string;
  }>([
    { vendorEntityType: 'individual', expectedNature: 'CONTRACTOR_IND_HUF' },
    { vendorEntityType: 'huf', expectedNature: 'CONTRACTOR_IND_HUF' },
    { vendorEntityType: 'company', expectedNature: 'CONTRACTOR_OTHER' },
    { vendorEntityType: 'firm', expectedNature: 'CONTRACTOR_OTHER' },
    { vendorEntityType: 'aop', expectedNature: 'CONTRACTOR_OTHER' },
    { vendorEntityType: 'trust', expectedNature: 'CONTRACTOR_OTHER' },
  ])(
    'selects $expectedNature for contractor keyword when vendorEntityType is $vendorEntityType',
    ({ vendorEntityType, expectedNature }) => {
      const result = suggestTdsNature({
        lineDescriptions: ['Job work and security services for plant'],
        vendorEntityType,
      });

      expect(result.suggestedNatureCode).toBe(expectedNature);
      expect(result.paymentCode).toBe('94C');
      expect(result.confidence).toBe('high');
      expect(result.requiresHumanConfirmation).toBe(true);
    }
  );

  it('returns medium confidence when contractor matches without known vendorEntityType', () => {
    const result = suggestTdsNature({
      lineDescriptions: ['Freight charges from Pune to Mumbai'],
      vendorEntityType: 'unknown',
    });

    expect(result.paymentCode).toBe('94C');
    expect(result.confidence).toBe('medium');
    expect(result.requiresHumanConfirmation).toBe(true);
  });

  it('returns medium confidence when keyword matches only in vendorName', () => {
    const result = suggestTdsNature({
      vendorName: 'Deshmukh Legal Associates',
      lineDescriptions: ['Retainer invoice #42'],
      vendorEntityType: 'firm',
    });

    expect(result.suggestedNatureCode).toBe('PROFESSIONAL_FEES');
    expect(result.confidence).toBe('medium');
    expect(result.requiresHumanConfirmation).toBe(true);
  });

  it('returns medium confidence when multiple distinct TDS natures match', () => {
    const result = suggestTdsNature({
      lineDescriptions: ['Legal consultant fee and office rent reimbursement'],
    });

    expect(result.suggestedNatureCode).not.toBeNull();
    expect(result.confidence).toBe('medium');
    expect(result.requiresHumanConfirmation).toBe(true);
  });

  it('avoids false substring matches such as "rent" inside "current" or "parent"', () => {
    const result = suggestTdsNature({
      vendorName: 'Parent Trading Co',
      lineDescriptions: ['Current account statement charges and steel rods'],
    });

    expect(result).toEqual({
      suggestedNatureCode: null,
      paymentCode: null,
      label: null,
      confidence: 'low',
      matchedKeyword: null,
      requiresHumanConfirmation: true,
    });
  });

  it('returns low confidence and requiresHumanConfirmation=true when no keyword matches', () => {
    const result = suggestTdsNature({
      vendorName: 'Bharat Hardware Supply',
      lineDescriptions: ['50 bags OPC cement and TMT bars'],
      billCategory: 'Raw Material Purchase',
    });

    expect(result).toEqual({
      suggestedNatureCode: null,
      paymentCode: null,
      label: null,
      confidence: 'low',
      matchedKeyword: null,
      requiresHumanConfirmation: true,
    });
  });
});
