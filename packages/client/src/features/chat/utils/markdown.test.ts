import { describe, expect, test } from 'bun:test';
import { mentions } from './markdown';

describe('mentions', () => {
  test('matches the mention syntax regardless of case', () => {
    expect(mentions('look @[alice]!', 'Alice')).toBe(true);
    expect(mentions('look alice', 'Alice')).toBe(false);
    expect(mentions('@[Alicia]', 'Alice')).toBe(false);
  });
});
