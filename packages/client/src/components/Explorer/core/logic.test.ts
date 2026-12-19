import type { TreeEntry } from '@fumblevtt/shared';
import { describe, expect, test } from 'bun:test';
import {
  canPaste,
  combine,
  copyTarget,
  type FileOps,
  type Located,
  opsOf,
  rangeKeys,
  resolveClipboard,
  runBatch,
  toggleKey,
  topLevel,
} from './logic';

const entry = (path: string, isFolder = false): TreeEntry => {
  const parent = path.slice(0, path.lastIndexOf('/'));
  return {
    id: isFolder ? null : `id:${path}`,
    path,
    parentPath: parent || null,
    name: path.slice(path.lastIndexOf('/') + 1),
    isFolder,
    updatedAt: 0,
  };
};
const at = (path: string, isFolder = false, tree = 'me'): Located<TreeEntry> => ({
  tree,
  item: entry(path, isFolder),
});

describe('selection', () => {
  const visible = ['a', 'b', 'c', 'd'];

  test('selects the range between the anchor and the target, in either direction', () => {
    expect(rangeKeys(visible, 'b', 'd')).toEqual(['b', 'c', 'd']);
    expect(rangeKeys(visible, 'c', 'a')).toEqual(['a', 'b', 'c']);
    expect(rangeKeys(visible, null, 'c')).toEqual(['c']);
  });

  test('toggles single items', () => {
    expect(toggleKey(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggleKey(['a', 'b'], 'a')).toEqual(['b']);
  });

  test('acts only on a selected folder, not on what is selected inside it', () => {
    const items = [
      at('/Lore', true),
      at('/Lore/Gods'),
      at('/Other'),
      at('/Lore/Gods', false, 'them'),
    ];
    expect(topLevel(items).map(({ tree, item }) => `${tree}${item.path}`)).toEqual([
      'me/Lore',
      'me/Other',
      'them/Lore/Gods',
    ]);
  });
});

describe('clipboard', () => {
  test('follows renamed and moved files by id, and drops what was deleted', () => {
    const moved = { tree: 'them', item: { ...entry('/Elsewhere/Deities'), id: 'id:/Lore/Gods' } };
    const clipboard = {
      action: 'cut' as const,
      items: [at('/Lore/Gods'), at('/Gone'), at('/Box', true), at('/Removed', true)],
    };
    expect(resolveClipboard(clipboard, [moved, at('/Box', true)])).toEqual({
      action: 'cut',
      items: [moved, at('/Box', true)],
    });
    expect(resolveClipboard({ action: 'copy', items: [at('/Gone')] }, [])).toBeNull();
  });
});

describe('paste rules', () => {
  test('pasting a cut item into its own folder does nothing', () => {
    const clipboard = { action: 'cut' as const, items: [at('/Lore/Gods')] };
    expect(canPaste(clipboard, { tree: 'me', folder: '/Lore' })).toBe(false);
    expect(canPaste(clipboard, { tree: 'me', folder: null })).toBe(true);
  });

  test('copies paste into their own folder', () => {
    const clipboard = { action: 'copy' as const, items: [at('/Lore/Gods')] };
    expect(canPaste(clipboard, { tree: 'me', folder: '/Lore' })).toBe(true);
  });

  test('a folder is never moved into itself; a copy pasted into itself lands next to it', () => {
    const clipboard = { action: 'copy' as const, items: [at('/Lore', true)] };
    expect(canPaste({ ...clipboard, action: 'cut' }, { tree: 'me', folder: '/Lore/Sub' })).toBe(
      false,
    );
    expect(canPaste(clipboard, { tree: 'me', folder: '/Lore/Sub' })).toBe(true);
    expect(copyTarget(at('/Lore/Old', true), { tree: 'me', folder: '/Lore/Old' })).toEqual({
      tree: 'me',
      folder: '/Lore',
    });
    expect(canPaste(clipboard, { tree: 'them', folder: '/Lore' })).toBe(true);
    expect(canPaste(null, { tree: 'me', folder: null })).toBe(false);
  });
});

function memoryTree() {
  const files = new Map<string, TreeEntry>();
  const trash = new Map<string, TreeEntry>();
  const add = (item: TreeEntry) => files.set(item.path, item);
  const relocate = (item: TreeEntry, path: string) => {
    if (!files.delete(item.path)) throw new Error(`${item.path} is gone`);
    const moved = { ...entry(path, item.isFolder), id: item.id };
    add(moved);
    return moved;
  };
  const ops: FileOps<TreeEntry> = {
    rename: async (_, item, name) => relocate(item, `${item.parentPath ?? ''}/${name}`),
    move: async ({ item }, _, parentPath) => relocate(item, `${parentPath ?? ''}/${item.name}`),
    copy: async ({ item }, _, parentPath) => {
      const copy = { ...entry(`${parentPath ?? ''}/${item.name} copy`), id: 'copy' };
      add(copy);
      return copy;
    },
    trash: async (_, item) => {
      if (!files.delete(item.path)) throw new Error(`${item.path} is gone`);
      const trashId = `trash:${trash.size}`;
      trash.set(trashId, item);
      return trashId;
    },
    restore: async (_, trashId) => {
      const item = trash.get(trashId);
      if (!item) throw new Error('not in trash');
      trash.delete(trashId);
      add(item);
      return item;
    },
  };
  return { files, add, ops: opsOf(ops) };
}

const paths = (files: Map<string, TreeEntry>) => [...files.keys()].toSorted();

describe('undo and redo', () => {
  test('reverses moves, renames, copies and deletes, and redoes them', async () => {
    const { files, add, ops } = memoryTree();
    const gods = entry('/Gods');
    add(gods);
    add(entry('/Lore', true));

    const undoMove = await ops.moved({ tree: 'me', item: gods }, 'me', '/Lore')();
    expect(paths(files)).toEqual(['/Lore', '/Lore/Gods']);
    const redoMove = await undoMove();
    expect(paths(files)).toEqual(['/Gods', '/Lore']);
    await redoMove();
    expect(paths(files)).toEqual(['/Lore', '/Lore/Gods']);

    const moved = files.get('/Lore/Gods') ?? gods;
    const undoRename = await ops.renamed('me', moved, 'Deities')();
    expect(paths(files)).toEqual(['/Lore', '/Lore/Deities']);
    await undoRename();
    expect(paths(files)).toEqual(['/Lore', '/Lore/Gods']);

    const undoCopy = await ops.copied({ tree: 'me', item: moved }, 'me', null)();
    expect(paths(files)).toContain('/Gods copy');
    const redoCopy = await undoCopy();
    expect(paths(files)).not.toContain('/Gods copy');
    await redoCopy();
    expect(files.get('/Gods copy')?.id).toBe('copy');

    const undoDelete = await ops.trashed('me', moved)();
    expect(paths(files)).not.toContain('/Lore/Gods');
    const redoDelete = await undoDelete();
    expect(files.get('/Lore/Gods')?.id).toBe(moved.id);
    await redoDelete();
    expect(paths(files)).not.toContain('/Lore/Gods');
  });

  test('a batch reports failures, and its undo reverts only what succeeded', async () => {
    const { files, add, ops } = memoryTree();
    const a = entry('/A');
    add(a);
    add(entry('/Box', true));
    const missing = entry('/Missing');

    const { op, failures } = await runBatch(
      [a, missing],
      (item) => item.name,
      (item) => ops.moved({ tree: 'me', item }, 'me', '/Box')(),
    );
    expect(failures.map((failure) => failure.name)).toEqual(['Missing']);
    expect(failures.map((failure) => failure.item)).toEqual([missing]);
    expect(paths(files)).toEqual(['/Box', '/Box/A']);
    await op();
    expect(paths(files)).toEqual(['/A', '/Box']);
  });

  test('a combined step fails when one of its parts fails', async () => {
    const failing = combine([
      async () => {
        throw new Error('changed meanwhile');
      },
      async () => failing,
    ]);
    await expect(failing()).rejects.toThrow('changed meanwhile');
  });
});
