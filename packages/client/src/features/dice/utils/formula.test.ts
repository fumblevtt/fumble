import { describe, expect, test } from 'bun:test';
import {
  advantageOf,
  changePick,
  formatTerm,
  formulaError,
  keptDice,
  withAdvantage,
  addDie,
  diceInPool,
  formatPool,
  parsePool,
  poolStats,
  setModifier,
  setTerm,
} from './formula';

const tidy = (formula: string) => {
  const pool = parsePool(formula);
  return pool && formatPool(pool);
};

describe('dice formulas', () => {
  test.each([
    ['2d6+1d20-2', '2d6 + 1d20 - 2'],
    ['-1d4+1d7', '-1d4 + 1d7'],
    ['4D6KH3 + 2d20kl', '4d6kh3 + 2d20kl1'],
    ['5d10r1!dl2+0', '5d10r1!dl2'],
    ['3', '3'],
    ['-3', '-3'],
    ['', ''],
    ['lots', null],
    ['2d6 +', null],
  ])('writes "%s" as "%s"', (formula, expected) => {
    expect(tidy(formula)).toBe(expected);
  });

  test('add and remove dice', () => {
    expect(addDie('', 6, 1)).toBe('1d6');
    expect(addDie('1d6 + 2', 6, 1)).toBe('2d6 + 2');
    expect(addDie('2d6', 6, -1)).toBe('1d6');
    expect(addDie('1d6', 6, -1)).toBe('');
    expect(addDie('1d20', 6, -1)).toBe('1d20');
    expect(addDie('1d7 - 1d6', 6, 1)).toBe('1d7 - 1d6 + 1d6');
  });

  test('keep a term and its rules valid while its dice change', () => {
    expect(addDie('4d6!kh3', 6, 1)).toBe('5d6!kh3');
    expect(addDie('3d6kh3', 6, -1)).toBe('2d6kh2');
    expect(addDie('2d6dl1', 6, -1)).toBe('1d6');
    expect(addDie('100d6', 20, 1)).toBe('100d6');
    expect(addDie('100d6', 6, -1)).toBe('99d6');
  });

  test('set the modifier and keep every rule', () => {
    expect(setModifier('1d20', -2)).toBe('1d20 - 2');
    expect(setModifier('2d20kh1 + 5', 0)).toBe('2d20kh1');
    expect(setModifier('lots', 3)).toBe('lots');
  });

  test('change one term and leave the others', () => {
    const term = { count: 2, sides: 6, sign: 1, explode: true } as const;
    expect(setTerm('2d6 + 1d20 + 3', 0, term)).toBe('2d6! + 1d20 + 3');
  });

  test('count the dice on a tile', () => {
    expect(diceInPool(parsePool('1d6 + 4d6kh3 - 2d6'), 6)).toBe(5);
    expect(diceInPool(null, 6)).toBe(0);
  });
});

describe('pool stats', () => {
  test.each([
    ['2d6 + 1d20 + 2', 5, 34, 19.5],
    ['1d4 - 3', -2, 1, -0.5],
    ['3d100', 3, 300, 151.5],
    ['1d20 - 1d4', -3, 19, 8],
    ['2d20kh1', 1, 20, 13.8],
    ['2d20kl1', 1, 20, 7.2],
    ['4d6kh3', 3, 18, 12.2],
    ['4d6dl1', 3, 18, 12.2],
    ['4d6dh1', 3, 18, 8.8],
    ['2d6r2', 2, 12, 8.3],
    ['1d6!', 1, Infinity, 4.2],
    ['10 - 1d6!', -Infinity, 9, 5.8],
    ['2d6!kh1', 1, 6, null],
    ['2d6!kl1', 1, 5, null],
    ['3d6!dl1 + 1d4', 3, Infinity, null],
  ])('%s: %d to %d, average %p', (formula, min, max, average) => {
    expect(poolStats(parsePool(formula))).toEqual({ min, max, average });
  });

  test('nothing to say without dice or a readable formula', () => {
    expect(poolStats(parsePool(''))).toBeNull();
    expect(poolStats(parsePool('5'))).toBeNull();
    expect(poolStats(null)).toBeNull();
  });
});

describe('rules in plain words', () => {
  const term = (formula: string) => {
    const [first] = parsePool(formula)?.terms ?? [];
    if (!first) throw new Error(`no dice in ${formula}`);
    return first;
  };

  test('dropping dice reads as keeping the others', () => {
    expect(keptDice(term('4d6'))).toBeNull();
    expect(keptDice(term('4d6kh3'))).toEqual({ mode: 'kh', count: 3 });
    expect(keptDice(term('4d6dl1'))).toEqual({ mode: 'kh', count: 3 });
    expect(keptDice(term('4d6dh3'))).toEqual({ mode: 'kl', count: 1 });
  });

  test('advantage is for a single d20', () => {
    expect(advantageOf(term('1d20'))).toBeNull();
    expect(advantageOf(term('2d20kh1'))).toBe('kh');
    expect(advantageOf(term('2d20dh1'))).toBe('kl');
    expect(advantageOf(term('2d20'))).toBeUndefined();
    expect(advantageOf(term('3d20kh1'))).toBeUndefined();
    expect(advantageOf(term('1d6'))).toBeUndefined();
    const advantage = withAdvantage(term('1d20r1'), 'kh');
    expect(setTerm('1d20r1 + 5', 0, advantage)).toBe('2d20r1kh1 + 5');
    expect(setTerm('2d20kh1 + 5', 0, withAdvantage(advantage, null))).toBe('1d20r1 + 5');
  });

  test('choosing which dice count always leaves a valid roll', () => {
    expect(formatTerm(changePick(term('4d6'), 'kh'))).toBe('4d6kh3');
    expect(formatTerm(changePick(term('4d6kh2'), 'kl'))).toBe('4d6kl2');
    expect(formatTerm(changePick(term('4d6kh3'), 'dl'))).toBe('4d6dl1');
    expect(formatTerm(changePick(term('1d100'), 'kh'))).toBe('2d100kh1');
    expect(formatTerm(changePick(term('1d6'), 'dh'))).toBe('2d6dh1');
    expect(formatTerm(changePick(term('4d6!dl1'), null))).toBe('4d6!');
    expect(setTerm('99d6 + 1d20', 1, changePick(term('1d20'), 'kh'))).toBe('99d6 + 1d20');
  });

  test('a mistake has a reason, an empty formula has none', () => {
    expect(formulaError('')).toBeNull();
    expect(formulaError('2d6')).toBeNull();
    expect(formulaError('2d6kh3')).toBe('keep');
    expect(formulaError('2d')).toBe('syntax');
  });
});
