import { describe, expect, test } from 'bun:test';
import { parseDiceFormula } from '.';

const terms = (formula: string) => {
  const parsed = parseDiceFormula(formula);
  return 'error' in parsed ? parsed.error : parsed.terms;
};

describe('parseDiceFormula', () => {
  test('parses multiple dice terms and signed constants', () => {
    expect(parseDiceFormula('2d6 + 1D4 - 3')).toEqual({
      terms: [
        { count: 2, sides: 6, sign: 1, explode: false },
        { count: 1, sides: 4, sign: 1, explode: false },
      ],
      modifier: -3,
    });
  });

  test('parses keep, drop, reroll and exploding dice', () => {
    expect(terms('4d6kh3 - 2D20KL + 3d10!')).toEqual([
      { count: 4, sides: 6, sign: 1, explode: false, pick: { mode: 'kh', count: 3 } },
      { count: 2, sides: 20, sign: -1, explode: false, pick: { mode: 'kl', count: 1 } },
      { count: 3, sides: 10, sign: 1, explode: true },
    ]);
    expect(terms('4d6dl + 5d8dh2 + 2d6r2 + 1d20r')).toEqual([
      { count: 4, sides: 6, sign: 1, explode: false, pick: { mode: 'dl', count: 1 } },
      { count: 5, sides: 8, sign: 1, explode: false, pick: { mode: 'dh', count: 2 } },
      { count: 2, sides: 6, sign: 1, explode: false, reroll: 2 },
      { count: 1, sides: 20, sign: 1, explode: false, reroll: 1 },
    ]);
    expect(terms('5d10r1!kh2')).toEqual([
      { count: 5, sides: 10, sign: 1, explode: true, reroll: 1, pick: { mode: 'kh', count: 2 } },
    ]);
  });

  test.each([
    '',
    'd6',
    '0d6',
    '1d1',
    '1d1001',
    '101d6',
    '60d6+60d6',
    '1d6+',
    '2d6k',
    '2d6kh0',
    '2d6kh3',
    '2d6kx1',
    '2d6dl2',
    '1d6dh',
    '2d6r0',
    '2d6r6',
    '2d6!!',
    '2d6kh1!',
    '9'.repeat(40),
    '1+'.repeat(200),
  ])('rejects "%s"', (formula) => {
    expect(parseDiceFormula(formula)).toHaveProperty('error');
  });
});
