import { describe, expect, test } from 'bun:test';
import { addDie, formatPool, parsePool, setModifier } from './formula';

describe('dice pool formulas', () => {
  test('parse what the tiles can show', () => {
    expect(parsePool('2d6 + 1d20 - 2')).toEqual({ dice: { 6: 2, 20: 1 }, modifier: -2 });
    expect(parsePool('1d6+1d6')).toEqual({ dice: { 6: 2 }, modifier: 0 });
    expect(parsePool('')).toEqual({ dice: {}, modifier: 0 });
    expect(parsePool('1d7')).toBeNull();
    expect(parsePool('1d20-1d4')).toBeNull();
    expect(parsePool('lots')).toBeNull();
  });

  test('format in die order with the modifier last', () => {
    expect(formatPool({ dice: { 20: 1, 4: 2 }, modifier: 3 })).toBe('2d4 + 1d20 + 3');
    expect(formatPool({ dice: {}, modifier: -1 })).toBe('-1');
  });

  test('add and remove dice, and set the modifier', () => {
    expect(addDie('', 6, 1)).toBe('1d6');
    expect(addDie('1d6 + 2', 6, 1)).toBe('2d6 + 2');
    expect(addDie('2d6', 6, -1)).toBe('1d6');
    expect(addDie('1d6', 6, -1)).toBe('');
    expect(addDie('1d7', 6, 1)).toBe('1d7 + 1d6');
    expect(setModifier('1d20', -2)).toBe('1d20 - 2');
  });
});
