import { describe, expect, test } from 'bun:test';
import {
  fileSafeName,
  folderLabel,
  getStickyFolders,
  searchTreeItems,
  STICKY_ROW_HEIGHT,
  type StickyTreeItem,
  uniqueName,
} from './tree';

const entry = (path: string, isFolder = false) => ({
  name: path.split('/').at(-1) ?? '',
  path,
  isFolder,
});

describe('searchTreeItems', () => {
  test('finds items and folders at any depth by name, folders first, as a flat list', () => {
    const items = [
      entry('/Lore', true),
      entry('/Lore/Gods', true),
      entry('/Lore/Gods/Goblin King'),
      entry('/Goblin'),
      entry('/Goblins', true),
      entry('/Orc'),
    ];
    expect(searchTreeItems(items, ' gob ')).toEqual([
      { ...entry('/Goblins', true), level: 1, siblingPos: 1, siblingCount: 3 },
      { ...entry('/Goblin'), level: 1, siblingPos: 2, siblingCount: 3 },
      { ...entry('/Lore/Gods/Goblin King'), level: 1, siblingPos: 3, siblingCount: 3 },
    ]);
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
