import { describe, expect, it } from 'vitest';
import { parseAndValidatePan } from '../pan';
import type { TdsEntityType } from '../types';

describe('parseAndValidatePan', () => {
  it.each([null, undefined, '', '   '])(
    'returns status="missing" for empty input (%j)',
    (pan) => {
      const result = parseAndValidatePan({ pan });
      expect(result).toEqual({
        validFormat: false,
        normalizedPan: null,
        status: 'missing',
        fourthChar: null,
        derivedEntityType: 'unknown',
        entityMismatch: false,
        flags: ['PAN_MISSING'],
      });
    }
  );

  it.each([
    'ABCDE1234', // too short
    'ABCDE1234FG', // too long
    '1BCDE1234F', // digit in first 5 chars
    'ABCD11234F', // digit in 4th char
    'ABCDE123AF', // letter in 4-digit block
    'ABCDE12345', // digit in last char
    'ABCDE-1234', // punctuation
  ])('returns status="invalid" for malformed PAN %s', (pan) => {
    const result = parseAndValidatePan({ pan });
    expect(result).toEqual({
      validFormat: false,
      normalizedPan: pan.trim().toUpperCase(),
      status: 'invalid',
      fourthChar: null,
      derivedEntityType: 'unknown',
      entityMismatch: false,
      flags: ['INVALID_PAN_FORMAT'],
    });
  });

  it('normalizes whitespace and lowercase letters', () => {
    const result = parseAndValidatePan({ pan: '  aaapa1234a  ' });
    expect(result.validFormat).toBe(true);
    expect(result.normalizedPan).toBe('AAAPA1234A');
    expect(result.status).toBe('valid');
    expect(result.fourthChar).toBe('P');
    expect(result.derivedEntityType).toBe('individual');
  });

  it.each<{
    fourthChar: string;
    expectedEntity: TdsEntityType;
  }>([
    { fourthChar: 'P', expectedEntity: 'individual' },
    { fourthChar: 'H', expectedEntity: 'huf' },
    { fourthChar: 'C', expectedEntity: 'company' },
    { fourthChar: 'F', expectedEntity: 'firm' },
    { fourthChar: 'A', expectedEntity: 'aop' },
    { fourthChar: 'B', expectedEntity: 'boi' },
    { fourthChar: 'T', expectedEntity: 'trust' },
    { fourthChar: 'L', expectedEntity: 'local_authority' },
    { fourthChar: 'G', expectedEntity: 'govt' },
  ])(
    'maps 4th character "$fourthChar" to entity type "$expectedEntity"',
    ({ fourthChar, expectedEntity }) => {
      const pan = `AAA${fourthChar}A1234Z`;
      const result = parseAndValidatePan({ pan });

      expect(result).toEqual({
        validFormat: true,
        normalizedPan: pan,
        status: 'valid',
        fourthChar,
        derivedEntityType: expectedEntity,
        entityMismatch: false,
        flags: [],
      });
    }
  );

  it('flags entity mismatch when declaredEntityType disagrees with 4th-char entity type', () => {
    const result = parseAndValidatePan({
      pan: 'AAACC1234D',
      declaredEntityType: 'individual',
    });

    expect(result).toEqual({
      validFormat: true,
      normalizedPan: 'AAACC1234D',
      status: 'valid',
      fourthChar: 'C',
      derivedEntityType: 'company',
      entityMismatch: true,
      flags: ['ENTITY_TYPE_MISMATCH'],
    });
  });

  it('does not flag mismatch when declaredEntityType matches or is unknown/omitted', () => {
    expect(
      parseAndValidatePan({
        pan: 'AAAFA1234D',
        declaredEntityType: 'firm',
      })
    ).toMatchObject({
      entityMismatch: false,
      flags: [],
    });

    expect(
      parseAndValidatePan({
        pan: 'AAAFA1234D',
        declaredEntityType: 'unknown',
      })
    ).toMatchObject({
      entityMismatch: false,
      flags: [],
    });

    expect(parseAndValidatePan({ pan: 'AAAFA1234D' })).toMatchObject({
      entityMismatch: false,
      flags: [],
    });
  });

  it('handles unmapped valid 4th character (e.g. J) without false mismatch', () => {
    const result = parseAndValidatePan({
      pan: 'AAAJA1234D',
      declaredEntityType: 'trust',
    });

    expect(result.validFormat).toBe(true);
    expect(result.status).toBe('valid');
    expect(result.fourthChar).toBe('J');
    expect(result.derivedEntityType).toBe('unknown');
    expect(result.entityMismatch).toBe(false);
    expect(result.flags).toEqual(['UNMAPPED_FOURTH_CHAR']);
  });

  it('marks PAN as inoperative when isInoperative is true', () => {
    const result = parseAndValidatePan({
      pan: 'AAAPA1234D',
      declaredEntityType: 'company',
      isInoperative: true,
    });

    expect(result.validFormat).toBe(true);
    expect(result.status).toBe('inoperative');
    expect(result.entityMismatch).toBe(true);
    expect(result.flags).toEqual(['ENTITY_TYPE_MISMATCH', 'PAN_INOPERATIVE']);
  });
});
