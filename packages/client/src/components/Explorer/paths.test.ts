import { describe, expect, test } from 'bun:test';
import { folderAncestry, followPath } from './paths';

describe('shared explorer paths', () => {
  test('relocation follows descendants without changing sibling prefixes', () => {
    expect(followPath('/A/B/Inside.md', '/A', '/Moved')).toBe('/Moved/B/Inside.md');
    expect(followPath('/A', '/A', '/Moved')).toBe('/Moved');
    expect(followPath('/Another/Inside.md', '/A', '/Moved')).toBe('/Another/Inside.md');
  });

  test('folder expansion includes the folder and all of its ancestors', () => {
    expect(folderAncestry('/A/B')).toEqual(['/A', '/A/B']);
    expect(folderAncestry('/A')).toEqual(['/A']);
  });
});
