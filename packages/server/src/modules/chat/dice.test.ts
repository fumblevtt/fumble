import { describe, expect, spyOn, test } from 'bun:test';
import { rollDice } from './dice';

describe('rollDice', () => {
  test('accepts a constant, e.g. a fixed SAN loss', () => {
    expect(rollDice('3')).toEqual({ dice: [], total: 3, dropped: [], exploded: [] });
  });

  test('rejects an invalid formula', () => {
    expect(() => rollDice('2d6kh3')).toThrow('Keep between 1 and the number of dice');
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
      exploded: [],
    });
    expect(rollDice('3d6kl2', rolls([2, 6, 2]))).toEqual({
      dice: [2, 6, 2],
      total: 4,
      dropped: [1],
      exploded: [],
    });
    expect(rollDice('1d4 + 2d6kh', rolls([3, 1, 4]))).toEqual({
      dice: [3, 1, 4],
      total: 7,
      dropped: [1],
      exploded: [],
    });
    expect(rollDice('2d6', rolls([3, 4]))).toEqual({
      dice: [3, 4],
      total: 7,
      dropped: [],
      exploded: [],
    });
  });

  test('exploding dice roll again on the maximum, right after the die, and keep applies to all', () => {
    const rolls = (values: number[]) => () => values.shift() ?? 1;
    expect(rollDice('2d6!', rolls([6, 6, 1, 4]))).toEqual({
      dice: [6, 6, 1, 4],
      total: 17,
      dropped: [],
      exploded: [0, 1],
    });
    expect(rollDice('2d6!kh1', rolls([6, 3, 4]))).toEqual({
      dice: [6, 3, 4],
      total: 6,
      dropped: [1, 2],
      exploded: [0],
    });
  });

  test('drops the lowest or highest dice, the later one of equals', () => {
    const rolls = (values: number[]) => () => values.shift() ?? 1;
    expect(rollDice('4d6dl1', rolls([2, 6, 2, 5]))).toMatchObject({ total: 13, dropped: [2] });
    expect(rollDice('3d6dh2', rolls([2, 6, 5]))).toMatchObject({ total: 2, dropped: [1, 2] });
    expect(rollDice('2d6!dl1', rolls([6, 3, 4]))).toMatchObject({ total: 10, dropped: [1] });
  });

  test('rerolls low dice once and keeps the second result', () => {
    const rolls = (values: number[]) => () => values.shift() ?? 1;
    expect(rollDice('2d6r2', rolls([2, 1, 5]))).toEqual({
      dice: [2, 1, 5],
      total: 6,
      dropped: [0],
      exploded: [],
    });
    expect(rollDice('2d6r1!kh1', rolls([1, 6, 1, 4, 5]))).toEqual({
      dice: [1, 6, 1, 4, 5],
      total: 6,
      dropped: [0, 2, 3, 4],
      exploded: [1],
    });
  });

  test('explosions stop at the dice limit', () => {
    expect(rollDice('3d2!', () => 2).dice).toHaveLength(100);
  });
});

// Wilson–Hilferty: the chi-square a fair die exceeds with probability 1e-4, so each check fails about once in 10,000 runs.
const critical = (df: number) => df * (1 - 2 / (9 * df) + 3.719 * Math.sqrt(2 / (9 * df))) ** 3;
const chiSquare = (counts: number[], expected: number[]) =>
  counts.reduce((sum, count, index) => {
    const wanted = expected[index] ?? 0;
    return sum + (count - wanted) ** 2 / wanted;
  }, 0);
const rollMany = (sides: number, count: number) =>
  Array.from({ length: count / 100 }, () => rollDice(`100d${sides}`).dice).flat();

describe('fairness', () => {
  test.each([4, 6, 7, 8, 10, 12, 20, 100])(
    'every face of a d%i comes up equally often',
    (sides) => {
      const rolls = rollMany(sides, sides * 2000);
      const counts = Array.from({ length: sides }, () => 0);
      for (const die of rolls) counts[die - 1] = (counts[die - 1] ?? 0) + 1;
      expect(
        chiSquare(
          counts,
          counts.map(() => 2000),
        ),
      ).toBeLessThan(critical(sides - 1));
    },
  );

  test('a roll does not depend on the one before', () => {
    const rolls = rollMany(6, 144_000);
    const pairs = Array.from({ length: 36 }, () => 0);
    for (let at = 0; at + 1 < rolls.length; at += 2) {
      const index = ((rolls[at] ?? 1) - 1) * 6 + (rolls[at + 1] ?? 1) - 1;
      pairs[index] = (pairs[index] ?? 0) + 1;
    }
    expect(
      chiSquare(
        pairs,
        pairs.map(() => 2000),
      ),
    ).toBeLessThan(critical(35));
  });

  test('2d6 totals follow the real-life triangle, 7 the most common', () => {
    const totals = Array.from({ length: 11 }, () => 0);
    for (let roll = 0; roll < 36_000; roll += 1) {
      const index = rollDice('2d6').total - 2;
      totals[index] = (totals[index] ?? 0) + 1;
    }
    const expected = totals.map((_, index) => 1000 * (6 - Math.abs(index + 2 - 7)));
    expect(chiSquare(totals, expected)).toBeLessThan(critical(10));
  });

  test('discards raw values that would favour low faces', () => {
    const values = [0xffff_ffff, 0xffff_fffc, 5];
    const random = spyOn(crypto, 'getRandomValues').mockImplementation(((array: Uint32Array) => {
      array[0] = values.shift() ?? 0;
      return array;
    }) as typeof crypto.getRandomValues);
    try {
      // 2^32 is not a multiple of 6: the top 4 values would make faces 1 to 4 more likely.
      expect(rollDice('1d6').dice).toEqual([6]);
      expect(values).toEqual([]);
    } finally {
      random.mockRestore();
    }
  });
});
