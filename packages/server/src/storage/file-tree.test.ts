import { STORAGE } from '@server/config/storage';
import { BadRequestError, ResourceNotFoundError } from '@server/exceptions';
import { cleanupTestStorage, getTestDatabase } from '@server/test/helpers';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createFileTree, type TreeRow } from './file-tree';
import { Trash } from './trash';

getTestDatabase();

type Row = TreeRow & { name: string };

function setup(options: { pruneRows?: boolean } = {}) {
  const rows = new Map<string, Row>();
  const deleted: string[][] = [];
  const trashedHook: string[][] = [];
  const root = join(STORAGE.getRootDir(), 'tree-test', crypto.randomUUID());
  const tree = createFileTree<string>({
    kind: 'thing',
    root: () => root,
    extension: ['.txt', '.md'],
    emptyContent: '',
    nameRule: { forbidden: /#/, message: 'No hashes' },
    pruneRows: options.pruneRows,
    rows: {
      list: () => [...rows.values()],
      insert: (_, row) => void rows.set(row.id, row),
      relocate: (_, row) => void rows.set(row.id, row),
      delete: (_, ids) => {
        for (const id of ids) rows.delete(id);
      },
    },
    beforeTrash: (_, ids) => void trashedHook.push(ids),
    afterDelete: async (_, ids) => void deleted.push(ids),
  });
  const paths = async () => (await tree.list('key')).map((entry) => entry.path).toSorted();
  return { tree, rows, root, deleted, trashedHook, paths };
}

beforeEach(() => Trash.clearForTesting());
afterEach(() => {
  Trash.clearForTesting();
  cleanupTestStorage();
});

describe('creating and naming', () => {
  test('creates files with rows and folders without', async () => {
    const { tree, rows, root, paths } = setup();
    const folder = tree.create('key', { name: 'Lore', isFolder: true });
    const file = tree.create('key', { name: 'Gods', parentPath: '/Lore', content: 'hi' });
    expect(folder).toMatchObject({ id: null, path: '/Lore', isFolder: true });
    expect(file).toMatchObject({ path: '/Lore/Gods.txt', parentPath: '/Lore', name: 'Gods' });
    expect(readFileSync(join(root, 'Lore', 'Gods.txt'), 'utf8')).toBe('hi');
    expect([...rows.keys()]).toEqual([file.id ?? '']);
    expect(await paths()).toEqual(['/Lore', '/Lore/Gods.txt']);
  });

  test('rejects empty, hidden, reserved and rule-breaking names', () => {
    const { tree } = setup();
    for (const name of ['  ', '.hidden', 'a/b', 'a\\b', 'x#y', '_trash', '_TRASH']) {
      expect(() => tree.create('key', { name })).toThrow(BadRequestError);
    }
  });

  test('treats names that differ only in case as taken', () => {
    const { tree } = setup();
    tree.create('key', { name: 'Gods' });
    expect(() => tree.create('key', { name: 'gods' })).toThrow(BadRequestError);
  });

  test('suggests free names with a copy suffix', () => {
    const { tree } = setup();
    tree.create('key', { name: 'Gods' });
    tree.create('key', { name: 'Gods copy' });
    expect(tree.freeName('key', 'Gods')).toBe('Gods copy 2');
    expect(tree.freeName('key', 'Other')).toBe('Other');
  });

  test('only accepts its own extensions', () => {
    const { tree } = setup();
    expect(tree.create('key', { name: 'Readme', fileExtension: '.md' }).path).toBe('/Readme.md');
    expect(() => tree.create('key', { name: 'Script', fileExtension: '.lua' })).toThrow(
      BadRequestError,
    );
  });
});

describe('listing', () => {
  test('skips hidden files, unknown extensions and the trash', async () => {
    const { tree, root, paths } = setup();
    tree.create('key', { name: 'Kept' });
    writeFileSync(join(root, 'image.png'), '');
    writeFileSync(join(root, '.hidden.txt'), '');
    mkdirSync(join(root, '.obsidian'));
    writeFileSync(join(root, '.obsidian', 'app.txt'), '');
    tree.trash('key', { path: '/Kept.txt' }, 'tab');
    expect(await paths()).toEqual([]);
  });

  test('gives files added outside the app a row, and prunes rows of removed files', async () => {
    const { tree, rows, root } = setup({ pruneRows: true });
    const gone = tree.create('key', { name: 'Gone' });
    writeFileSync(join(root, 'External.txt'), 'from outside');
    rmSync(join(root, 'Gone.txt'));
    const entries = await tree.list('key');
    expect(entries.map((entry) => entry.path)).toEqual(['/External.txt']);
    expect(rows.has(gone.id ?? '')).toBe(false);
    expect(entries[0]?.id).toBeString();
  });
});

describe('moving, renaming and copying', () => {
  test('renames keep the id and the extension', () => {
    const { tree } = setup();
    const file = tree.create('key', { name: 'Gods', fileExtension: '.md' });
    const renamed = tree.rename('key', { path: '/Gods.md', name: 'Deities' });
    expect(renamed).toMatchObject({ id: file.id, path: '/Deities.md' });
    expect(
      tree.rename('key', { path: '/Deities.md', name: 'Deities', fileExtension: '.txt' }).path,
    ).toBe('/Deities.txt');
    expect(() =>
      tree.rename('key', { path: '/Deities.txt', name: 'X', fileExtension: '.lua' }),
    ).toThrow(BadRequestError);
  });

  test('moving a folder moves the rows inside it', () => {
    const { tree, rows } = setup();
    tree.create('key', { name: 'Lore', isFolder: true });
    tree.create('key', { name: 'Archive', isFolder: true });
    const file = tree.create('key', { name: 'Gods', parentPath: '/Lore' });
    tree.move('key', { path: '/Lore', parentPath: '/Archive' });
    expect(rows.get(file.id ?? '')?.file).toEndWith(join('Archive', 'Lore', 'Gods.txt'));
  });

  test('never moves or copies a folder into itself', async () => {
    const { tree } = setup();
    tree.create('key', { name: 'Lore', isFolder: true });
    tree.create('key', { name: 'Old', isFolder: true, parentPath: '/Lore' });
    expect(() => tree.move('key', { path: '/Lore', parentPath: '/Lore/Old' })).toThrow(
      BadRequestError,
    );
    await expect(tree.copy('key', { path: '/Lore', parentPath: '/Lore/Old' })).rejects.toThrow(
      BadRequestError,
    );
  });

  test('copies get new ids and a free name', async () => {
    const { tree, rows } = setup();
    tree.create('key', { name: 'Lore', isFolder: true });
    const file = tree.create('key', { name: 'Gods', parentPath: '/Lore', content: 'x' });
    const copy = await tree.copy('key', { path: '/Lore', parentPath: '/' });
    expect(copy.path).toBe('/Lore copy');
    const copied = [...rows.values()].find((row) => row.file.includes('Lore copy'));
    expect(copied?.id).not.toBe(file.id);
    expect((await tree.copy('key', { path: '/Lore/Gods.txt', parentPath: '/Lore' })).path).toBe(
      '/Lore/Gods copy.txt',
    );
  });

  test('missing paths answer not found', () => {
    const { tree } = setup();
    expect(() => tree.rename('key', { path: '/Nope.txt', name: 'X' })).toThrow(
      ResourceNotFoundError,
    );
    expect(() => tree.create('key', { name: 'X', parentPath: '/Nope' })).toThrow(
      ResourceNotFoundError,
    );
  });
});

describe('trash', () => {
  test('moves items out of sight, keeps their rows and restores them with the same id', async () => {
    const { tree, rows, trashedHook, paths } = setup();
    tree.create('key', { name: 'Lore', isFolder: true });
    const file = tree.create('key', { name: 'Gods', parentPath: '/Lore' });
    const trashId = tree.trash('key', { path: '/Lore' }, 'tab');

    expect(await paths()).toEqual([]);
    expect(trashedHook).toEqual([[file.id ?? '']]);
    expect(rows.has(file.id ?? '')).toBe(true);
    expect(tree.findFileById('key', file.id ?? '')).toBeNull();

    const restored = tree.restore('key', trashId);
    expect(restored.path).toBe('/Lore');
    expect(await paths()).toEqual(['/Lore', '/Lore/Gods.txt']);
    expect(tree.findFileById('key', file.id ?? '')).toEndWith('Gods.txt');
    expect(() => tree.restore('key', trashId)).toThrow(ResourceNotFoundError);
  });

  test('restores next to a new item of the same name, and recreates missing parents', async () => {
    const { tree, paths } = setup();
    tree.create('key', { name: 'Lore', isFolder: true });
    tree.create('key', { name: 'Gods', parentPath: '/Lore' });
    const inner = tree.trash('key', { path: '/Lore/Gods.txt' }, 'tab');
    tree.create('key', { name: 'Gods', parentPath: '/Lore' });
    expect(tree.restore('key', inner).path).toBe('/Lore/Gods copy.txt');

    const nested = tree.trash('key', { path: '/Lore/Gods.txt' }, 'tab');
    const folder = tree.trash('key', { path: '/Lore' }, 'tab');
    expect(tree.restore('key', nested).path).toBe('/Lore/Gods.txt');
    expect(tree.restore('key', folder).path).toBe('/Lore copy');
    expect(await paths()).toContain('/Lore copy/Gods copy.txt');
  });

  test('purging deletes the files and rows and runs the delete hook', async () => {
    const { tree, rows, deleted, root } = setup();
    const file = tree.create('key', { name: 'Gods' });
    const trashId = tree.trash('key', { path: '/Gods.txt' }, 'tab');
    await Trash.purgeOwner('tab');
    expect(rows.size).toBe(0);
    expect(deleted).toEqual([[file.id ?? '']]);
    expect(existsSync(join(root, '_trash', trashId))).toBe(false);
    expect(() => tree.restore('key', trashId)).toThrow(ResourceNotFoundError);
  });

  test('sweeps trash left by an earlier run when listing', async () => {
    const { tree, rows, root } = setup();
    tree.create('key', { name: 'Gods' });
    tree.trash('key', { path: '/Gods.txt' }, 'tab');
    Trash.clearForTesting();
    await tree.list('key');
    expect(rows.size).toBe(0);
    expect(readdirSync(join(root, '_trash'))).toEqual([]);
  });

  test('does not restore into another tree', () => {
    const first = setup();
    const second = setup();
    first.tree.create('key', { name: 'Gods' });
    const trashId = first.tree.trash('key', { path: '/Gods.txt' }, 'tab');
    expect(() => second.tree.restore('key', trashId)).toThrow(ResourceNotFoundError);
  });

  test('the trash folder is not reachable by path', () => {
    const { tree } = setup();
    tree.create('key', { name: 'Gods' });
    const trashId = tree.trash('key', { path: '/Gods.txt' }, 'tab');
    expect(() => tree.rename('key', { path: `/_trash/${trashId}/Gods.txt`, name: 'X' })).toThrow(
      BadRequestError,
    );
  });
});
