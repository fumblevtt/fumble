import { describe, expect, test } from 'bun:test';
import { applyMergePatch, createMergePatch } from '.';

const sheet = {
  name: 'Smith',
  stats: { STR: { score: 10, features: '' }, CON: { score: 12, features: '' } },
  bonds: [{ name: 'Sister', score: 10 }],
  notes: 'old',
};

describe('merge patches', () => {
  test('carry only what changed', () => {
    const next = {
      ...sheet,
      stats: { ...sheet.stats, STR: { score: 11, features: '' } },
      notes: undefined,
    };
    delete next.notes;
    expect(createMergePatch(sheet, next)).toEqual({ stats: { STR: { score: 11 } }, notes: null });
    expect(applyMergePatch(sheet, createMergePatch(sheet, next))).toEqual(next);
  });

  test('replace arrays whole and report no change as undefined', () => {
    const next = { ...sheet, bonds: [{ name: 'Sister', score: 9 }] };
    expect(createMergePatch(sheet, next)).toEqual({ bonds: next.bonds });
    expect(createMergePatch(sheet, structuredClone(sheet))).toBeUndefined();
  });

  test('apply onto missing objects', () => {
    expect(applyMergePatch(undefined, { a: { b: 1 } })).toEqual({ a: { b: 1 } });
    expect(applyMergePatch({ a: 1 }, 'x')).toBe('x');
  });
});
