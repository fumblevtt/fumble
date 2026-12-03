import { describe, expect, test } from 'bun:test';
import {
  countMatches,
  fileSafeName,
  folderLabel,
  getStickyFolders,
  filterTreeItems,
  STICKY_ROW_HEIGHT,
  splitMatch,
  type StickyTreeItem,
  uniqueName,
} from './tree';

describe('filterTreeItems', () => {
  const node = (path: string, isFolder = false) => ({
    id: isFolder ? null : path,
    path,
    parentPath: path.slice(0, path.lastIndexOf('/')) || null,
    name: path.split('/').at(-1) ?? '',
    isFolder,
    updatedAt: 0,
  });

  test('keeps matches at any depth with their ancestor folders', () => {
    const items = [
      node('/Lore', true),
      node('/Lore/Gods', true),
      node('/Lore/Gods/Goblin King'),
      node('/Lore/Places', true),
      node('/Goblin'),
      node('/Orc'),
    ];
    expect(filterTreeItems(items, ' gob ').map((item) => item.path)).toEqual([
      '/Lore',
      '/Lore/Gods',
      '/Lore/Gods/Goblin King',
      '/Goblin',
    ]);
    expect(filterTreeItems(items, '')).toHaveLength(items.length);
  });
});

describe('getStickyFolders', () => {
  test('sticks folders as their rows cross each sticky slot', () => {
    type PositionedStickyItem = StickyTreeItem & { top: number };
    const scene: PositionedStickyItem = {
      value: '/Scenes',
      name: 'Scenes',
      level: 1,
      parentValue: null,
      isFolder: true,
      open: true,
      top: -1,
    };
    const caves: PositionedStickyItem = {
      value: '/Scenes/Caves',
      name: 'Caves',
      level: 2,
      parentValue: '/Scenes',
      isFolder: true,
      open: true,
      top: STICKY_ROW_HEIGHT - 1,
    };
    const entrance: PositionedStickyItem = {
      value: '/Scenes/Caves/Entrance',
      name: 'Entrance',
      level: 3,
      parentValue: '/Scenes/Caves',
      isFolder: false,
      open: false,
      top: STICKY_ROW_HEIGHT * 2 - 1,
    };
    const items = new Map<string | null, PositionedStickyItem[]>([
      [null, [scene]],
      ['/Scenes', [caves]],
      ['/Scenes/Caves', [entrance]],
    ]);

    expect(getStickyFolders(items, (item) => item.top, 0)).toEqual([
      { name: 'Scenes', level: 1 },
      { name: 'Caves', level: 2 },
    ]);

    const atBoundary = new Map(items);
    atBoundary.set('/Scenes', [{ ...caves, top: STICKY_ROW_HEIGHT }]);
    expect(getStickyFolders(atBoundary, (item) => item.top, 0)).toEqual([
      { name: 'Scenes', level: 1 },
    ]);
  });
});

describe('folderLabel', () => {
  test('names the containing folder without the leading slash, and nothing for the root', () => {
    expect(folderLabel('/Lore/Gods')).toBe('Lore/Gods');
    expect(folderLabel(null)).toBeUndefined();
  });
});

describe('uniqueName', () => {
  test('numbers a name that is already taken, ignoring case', () => {
    expect(uniqueName('New folder', ['Goblin'])).toBe('New folder');
    expect(uniqueName('New folder', ['new folder', 'New folder 2'])).toBe('New folder 3');
  });
});

describe('fileSafeName', () => {
  test('replaces path separators and leading dots, falling back when nothing is left', () => {
    expect(fileSafeName('Ari/Bo\\Cy', 'Token')).toBe('Ari-Bo-Cy');
    expect(fileSafeName('..hidden', 'Token')).toBe('hidden');
    expect(fileSafeName(' . ', 'Token')).toBe('Token');
  });
});

describe('splitMatch', () => {
  test('splits around the first match, ignoring case and surrounding spaces', () => {
    expect(splitMatch('Mill cellar', '  MILL ')).toEqual({
      before: '',
      match: 'Mill',
      after: ' cellar',
    });
    expect(splitMatch('The miller’s letter', 'mill')).toEqual({
      before: 'The ',
      match: 'mill',
      after: 'er’s letter',
    });
    expect(splitMatch('Bandit', 'dit')).toEqual({ before: 'Ban', match: 'dit', after: '' });
  });

  test('keeps the original spelling of the match', () => {
    expect(splitMatch('ÄRGER', 'ärg')?.match).toBe('ÄRG');
  });

  test('has nothing to split without a query or a match', () => {
    expect(splitMatch('Mill', '')).toBeNull();
    expect(splitMatch('Mill', '   ')).toBeNull();
    expect(splitMatch('Mill', 'tavern')).toBeNull();
  });
});

describe('countMatches', () => {
  const named = (name: string, isFolder = false) => ({ name, isFolder });

  test('counts every matching name, folders included', () => {
    const items = [named('Act I — The Mill', true), named('Mill cellar'), named('Bridge')];
    expect(countMatches(items, 'mill')).toBe(2);
    expect(countMatches(items, 'BRIDGE')).toBe(1);
    expect(countMatches(items, 'tavern')).toBe(0);
  });

  test('counts nothing while not searching', () => {
    expect(countMatches([named('Mill')], '')).toBe(0);
    expect(countMatches([named('Mill')], '  ')).toBe(0);
    expect(countMatches([], 'mill')).toBe(0);
  });
});
