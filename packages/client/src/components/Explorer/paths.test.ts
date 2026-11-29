import { describe, expect, test } from 'bun:test';
import { activeGuideLevel, folderAncestry, followPath } from './paths';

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

  test('the active guide is the selected open folder, or the folder of the selected item', () => {
    expect(activeGuideLevel('/A/B/x', '/A/B/y', [])).toBe(2);
    expect(activeGuideLevel('/A/B/x', '/A/B', ['/A', '/A/B'])).toBe(2);
    expect(activeGuideLevel('/A/B/x', '/A/B', ['/A'])).toBe(1);
    expect(activeGuideLevel('/A/B', '/A/B', ['/A/B'])).toBeUndefined();
    expect(activeGuideLevel('/C/x', '/A/y', [])).toBeUndefined();
    expect(activeGuideLevel('/x', '/y', [])).toBeUndefined();
    expect(activeGuideLevel('/A/x', null, [])).toBeUndefined();
  });
});
