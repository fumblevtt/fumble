import { describe, expect, test } from 'bun:test';
import { parseDiceFormula, rollDice } from './dice';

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

  test('parses keep highest, keep lowest and exploding dice', () => {
    expect(parseDiceFormula('4d6kh3 - 2D20KL + 3d10!').terms).toEqual([
      { count: 4, sides: 6, sign: 1, explode: false, keep: { mode: 'high', count: 3 } },
      { count: 2, sides: 20, sign: -1, explode: false, keep: { mode: 'low', count: 1 } },
      { count: 3, sides: 10, sign: 1, explode: true },
    ]);
    expect(parseDiceFormula('5d10!kh2').terms[0]).toMatchObject({
      explode: true,
      keep: { count: 2 },
    });
  });

  test('accepts a constant, e.g. a fixed SAN loss', () => {
    expect(rollDice('3')).toEqual({ dice: [], total: 3, dropped: [] });
  });

  test('rejects malformed terms and limits', () => {
    for (const formula of [
      '',
      'd6',
      '0d6',
      '1d1',
      '1d1001',
      '101d6',
      '1d6+',
      '2d6k',
      '2d6kh0',
      '2d6kh3',
      '2d6kx1',
      '2d6!!',
      '2d6kh1!',
    ]) {
      expect(() => parseDiceFormula(formula)).toThrow();
    }
  });

  test('rolls a bounded result for valid input', () => {
    const result = rollDice('2d6 + 1d4 - 3');
    expect(result.dice).toHaveLength(3);
    expect(result.dice.every((die) => die >= 1 && die <= 6)).toBe(true);
    expect(result.total).toBeGreaterThanOrEqual(0);
    expect(result.total).toBeLessThanOrEqual(13);
  });

  test('keeps the highest or lowest dice and reports the dropped ones', () => {
    const rolls = (values: number[]) => () => values.shift() ?? 1;
    expect(rollDice('3d6kh2 + 1', rolls([2, 6, 5]))).toEqual({
      dice: [2, 6, 5],
      total: 12,
      dropped: [0],
    });
    expect(rollDice('3d6kl2', rolls([2, 6, 2]))).toEqual({
      dice: [2, 6, 2],
      total: 4,
      dropped: [1],
    });
    expect(rollDice('1d4 + 2d6kh', rolls([3, 1, 4]))).toEqual({
      dice: [3, 1, 4],
      total: 7,
      dropped: [1],
    });
    expect(rollDice('2d6', rolls([3, 4]))).toEqual({ dice: [3, 4], total: 7, dropped: [] });
  });

  test('exploding dice roll again on the maximum, and keep applies to all of them', () => {
    const rolls = (values: number[]) => () => values.shift() ?? 1;
    expect(rollDice('2d6!', rolls([6, 3, 6, 2]))).toEqual({
      dice: [6, 3, 6, 2],
      total: 17,
      dropped: [],
    });
    expect(rollDice('2d6!kh1', rolls([6, 3, 4]))).toEqual({
      dice: [6, 3, 4],
      total: 6,
      dropped: [1, 2],
    });
  });

  test('explosions stop at the dice limit', () => {
    expect(rollDice('3d2!', () => 2).dice).toHaveLength(100);
  });
});
