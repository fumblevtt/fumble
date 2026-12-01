import { describe, expect, test } from 'bun:test';
import type { TreeEntry } from '@fumblevtt/shared';
import { pendingCreateIndex } from './tree';

const item = (path: string, isFolder = false): TreeEntry => ({
  id: isFolder ? null : path,
  path,
  parentPath: path.slice(0, path.lastIndexOf('/')) || null,
  name: path.slice(path.lastIndexOf('/') + 1),
  isFolder,
  updatedAt: 0,
});

const visible = [
  item('/_assets', true),
  item('/_assets/a.png'),
  item('/Lore', true),
  item('/Lore/Gods', true),
  item('/Lore/Intro.md'),
  item('/Empty', true),
  item('/Index.md'),
];

describe('pendingCreateIndex', () => {
  test('puts a new note after the folders, before the first file', () => {
    expect(pendingCreateIndex(visible, { isFolder: false, parentPath: null })).toBe(6);
    expect(pendingCreateIndex(visible, { isFolder: false, parentPath: '/Lore' })).toBe(4);
  });

  test('puts a new note at the end of a folder without files', () => {
    expect(pendingCreateIndex(visible, { isFolder: false, parentPath: '/Empty' })).toBe(6);
  });

  test('puts a new folder first', () => {
    expect(pendingCreateIndex(visible, { isFolder: true, parentPath: null })).toBe(0);
    expect(pendingCreateIndex(visible, { isFolder: true, parentPath: '/Lore' })).toBe(3);
  });
});
