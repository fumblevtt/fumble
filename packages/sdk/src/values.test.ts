import { expect, test } from 'bun:test';
import { clamp, formulaConstant, isRecord, patchAt, signed, wholeNumber } from './values';

test('only plain objects are records', () => {
  expect(isRecord({})).toBe(true);
  for (const value of [null, [], 'text', 1, undefined]) expect(isRecord(value)).toBe(false);
});

test('clamp keeps a value inside its range', () => {
  expect([clamp(-3, 0, 5), clamp(3, 0, 5), clamp(9, 0, 5)]).toEqual([0, 3, 5]);
});

test('signed is for display, formulaConstant for the dice server', () => {
  expect([signed(2), signed(0), signed(-1)]).toEqual(['+2', '+0', '−1']);
  expect([formulaConstant(2), formulaConstant(0), formulaConstant(-1)]).toEqual(['+2', '', '-1']);
});

test('patchAt changes one row and leaves the others as they are', () => {
  const rows = [
    { name: 'a', n: 1 },
    { name: 'b', n: 2 },
  ];
  const next = patchAt(rows, 1, { n: 3 });
  expect(next).toEqual([
    { name: 'a', n: 1 },
    { name: 'b', n: 3 },
  ]);
  expect(next[0]).toBe(rows[0]);
  expect(patchAt(rows, 5, { n: 9 })).toEqual(rows);
});

test('typed text becomes a whole number inside the range', () => {
  expect(wholeNumber('7.9', 0, 10)).toBe(7);
  expect(wholeNumber('70', 0, 10)).toBe(10);
  expect(wholeNumber('-7', -5, 10)).toBe(-5);
  expect(wholeNumber('', 0, 10)).toBe(0);
  expect(wholeNumber('', 1, 10)).toBe(1);
  expect(wholeNumber('-')).toBe(0);
});
