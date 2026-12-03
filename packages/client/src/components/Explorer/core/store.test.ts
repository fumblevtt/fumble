import type { TreeEntry } from '@fumblevtt/shared';
import { describe, expect, test } from 'bun:test';
import { NO_OP } from './logic';
import { createExplorerStore } from './store';

const entry = (path: string, isFolder = false): TreeEntry => ({
  id: isFolder ? null : `id:${path}`,
  path,
  parentPath: path.slice(0, path.lastIndexOf('/')) || null,
  name: path.slice(path.lastIndexOf('/') + 1),
  isFolder,
  updatedAt: 0,
});

const store = () => createExplorerStore<TreeEntry>(`TEST:${crypto.randomUUID()}`);

describe('createExplorerStore', () => {
  test('opens a folder with all its ancestors, per tree', () => {
    const explorer = store();
    explorer.getState().openFolder('me', '/Lore/Gods/Old');
    expect(explorer.getState().openFolders).toEqual([
      'me/Lore',
      'me/Lore/Gods',
      'me/Lore/Gods/Old',
    ]);
  });

  test('follows a renamed folder in open folders, selection, anchor and clipboard', () => {
    const explorer = store();
    const state = explorer.getState();
    state.openFolder('me', '/Lore/Gods');
    state.openFolder('them', '/Lore');
    state.select(['me/Lore/Gods', 'me#id:/Lore/Gods/Zeus'], 'me/Lore/Gods');
    state.setClipboard({ action: 'cut', items: [{ tree: 'me', item: entry('/Lore/Gods', true) }] });

    explorer.getState().followPath('me', '/Lore', '/Myths');
    const next = explorer.getState();
    expect(next.openFolders).toContain('me/Myths/Gods');
    expect(next.openFolders).toContain('them/Lore');
    expect(next.selection).toEqual(['me/Myths/Gods', 'me#id:/Lore/Gods/Zeus']);
    expect(next.anchor).toBe('me/Myths/Gods');
    expect(next.clipboard?.items[0]?.item).toMatchObject({
      path: '/Myths/Gods',
      parentPath: '/Myths',
    });
  });

  test('beginning a create opens its folder and clears the search', () => {
    const explorer = store();
    explorer.getState().setSearch('gob');
    explorer.getState().beginCreate({ tree: 'me', parentPath: '/Lore', kind: 'note' });
    expect(explorer.getState().search).toBe('');
    expect(explorer.getState().openFolders).toContain('me/Lore');
    expect(explorer.getState().pendingCreate).toEqual({
      tree: 'me',
      parentPath: '/Lore',
      kind: 'note',
    });
  });

  test('a new step clears redo, and undo and redo hand steps back and forth', () => {
    const explorer = store();
    const first = async () => NO_OP;
    const second = async () => NO_OP;
    explorer.getState().record(first);
    explorer.getState().record(second);
    expect(explorer.getState().takeUndo()).toBe(second);
    explorer.getState().pushRedo(second);
    expect(explorer.getState().redo).toEqual([second]);
    explorer.getState().record(first);
    expect(explorer.getState().redo).toEqual([]);
    expect(explorer.getState().undo).toEqual([first, first]);
  });

  test('keeps at most a hundred steps', () => {
    const explorer = store();
    for (let index = 0; index < 120; index++) explorer.getState().record(async () => NO_OP);
    expect(explorer.getState().undo).toHaveLength(100);
  });

  test('tracks pending rows by key', () => {
    const explorer = store();
    explorer.getState().setPending(['a', 'b'], true);
    explorer.getState().setPending(['a'], false);
    expect(explorer.getState().pending).toEqual(['b']);
  });

  test('a selection without an anchor anchors on its last key', () => {
    const explorer = store();
    explorer.getState().select(['a', 'b']);
    expect(explorer.getState().anchor).toBe('b');
    explorer.getState().select([]);
    expect(explorer.getState().anchor).toBeNull();
  });

  test('tracks a file drag and keeps the same state when nothing changed', () => {
    const explorer = store();
    explorer.getState().setFileDrag({ count: 3, accepted: 2 });
    const first = explorer.getState();
    explorer.getState().setFileDrag({ count: 3, accepted: 2 });
    expect(explorer.getState()).toBe(first);
    explorer.getState().setFileDrag({ count: 3, accepted: 0 });
    expect(explorer.getState().fileDrag).toEqual({ count: 3, accepted: 0 });
    explorer.getState().setFileDrag(null);
    expect(explorer.getState().fileDrag).toBeNull();
  });
});
