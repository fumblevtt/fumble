import { describe, expect, test } from 'bun:test';
import { isDeepEqual } from '@fumblevtt/shared';

describe('isDeepEqual', () => {
  test('compares copies of nested objects and arrays by value', () => {
    const token = { templateId: 'a', appearance: { crop: { x: 0.5, y: 0.5 }, ring: [1, 2] } };
    expect(isDeepEqual(token, structuredClone(token))).toBe(true);
    expect(isDeepEqual([1, [2, 3]], [1, [2, 3]])).toBe(true);
  });

  test('ignores the order of object keys', () => {
    expect(isDeepEqual({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
  });

  test('tells apart different values, shapes and missing keys', () => {
    expect(isDeepEqual({ a: { b: 1 } }, { a: { b: 2 } })).toBe(false);
    expect(isDeepEqual([], {})).toBe(false);
    expect(isDeepEqual([], null)).toBe(false);
    expect(isDeepEqual({ a: undefined }, { b: undefined })).toBe(false);
    expect(isDeepEqual([1, 2], [1, 2, 3])).toBe(false);
  });
});
