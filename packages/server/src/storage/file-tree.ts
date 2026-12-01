import type { TreeEntry } from '@fumblevtt/shared';
import { db } from '@server/db/client';
import { BadRequestError, ResourceNotFoundError } from '@server/exceptions';
import { validatePath } from '@server/utils/path';
import { Trash, TRASH_FOLDER } from './trash';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { readdir, rm } from 'node:fs/promises';
import { basename, dirname, join, relative, sep } from 'node:path';

/** File system changes run as the last step of a DB transaction, so the rows roll back if they fail. */

export type TreeRow = { id: string; file: string };

export interface FileTreeOptions<K = string> {
  kind: string;
  root: (key: K) => string;
  extension: string | readonly string[];
  emptyContent: string;
  nameRule?: { forbidden: RegExp; message: string };
  rows: {
    list: (key: K) => TreeRow[];
    insert: (key: K, row: TreeRow & { name: string }) => void;
    relocate: (key: K, row: TreeRow & { name: string }) => void;
    delete: (key: K, ids: string[]) => void;
  };
  pruneRows?: boolean;
  beforeCopy?: (key: K, ids: string[]) => Promise<void>;
  beforeDelete?: (key: K, ids: string[]) => void;
  beforeTrash?: (key: K, ids: string[]) => void;
  afterDelete?: (key: K, ids: string[]) => Promise<void>;
}

const isHidden = (name: string) => name.startsWith('.');
const isTrash = (name: string) => name.toLowerCase() === TRASH_FOLDER;

const isWithin = (path: string, folder: string) => path === folder || path.startsWith(folder + sep);

export function createFileTree<K = string>(options: FileTreeOptions<K>) {
  const { kind } = options;
  const extensions =
    typeof options.extension === 'string' ? [options.extension] : options.extension;
  const [extension = ''] = extensions;

  const getRoot = (key: K) => {
    const root = options.root(key);
    mkdirSync(root, { recursive: true });
    return root;
  };

  const validateName = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) throw new BadRequestError('Name cannot be empty');
    if (isTrash(trimmed)) throw new BadRequestError(`"${TRASH_FOLDER}" is reserved`);
    if (/[/\\]/.test(trimmed) || isHidden(trimmed)) {
      throw new BadRequestError('Name cannot start with "." or contain / or \\');
    }
    if (options.nameRule?.forbidden.test(trimmed)) {
      throw new BadRequestError(options.nameRule.message);
    }
    return trimmed;
  };

  const resolve = (key: K, path: string) => {
    const segments = validatePath(path);
    if (segments.some(isHidden) || isTrash(segments[0] ?? '')) {
      throw new BadRequestError('Invalid path');
    }
    return join(getRoot(key), ...segments);
  };

  const extensionOf = (name: string) =>
    extensions.find((candidate) => name.endsWith(candidate)) ?? '';

  const isTreeFile = (name: string) => extensionOf(name) !== '';

  const toEntry = (key: K, file: string, id: string | null): TreeEntry => {
    const stats = statSync(file);
    const path = `/${relative(options.root(key), file).split(sep).join('/')}`;
    const parent = dirname(path);
    const isFolder = stats.isDirectory();
    return {
      id: isFolder ? null : id,
      path,
      parentPath: parent === '/' ? null : parent,
      name: isFolder ? basename(path) : basename(path, extensionOf(path)),
      isFolder,
      updatedAt: Math.round(stats.mtimeMs),
    };
  };

  const resolveFolder = (key: K, path: string) => {
    const folder = resolve(key, path);
    if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory()) {
      throw new ResourceNotFoundError('Folder not found');
    }
    return folder;
  };

  const resolveEntry = (key: K, path: string) => {
    const file = resolve(key, path);
    const stats = statSync(file, { throwIfNoEntry: false });
    const isFile = stats?.isFile() && isTreeFile(file);
    if (file === getRoot(key) || !stats || (!isFile && !stats.isDirectory())) {
      throw new ResourceNotFoundError(`No ${kind} or folder at ${path}`);
    }
    return file;
  };

  const trashDir = (key: K) => join(options.root(key), TRASH_FOLDER);

  const liveRows = (key: K) =>
    options.rows.list(key).filter((row) => !isWithin(row.file, trashDir(key)));

  const rowsWithin = (key: K, file: string) =>
    options.rows.list(key).filter((row) => isWithin(row.file, file));

  const idOf = (key: K, file: string) =>
    options.rows.list(key).find((row) => row.file === file)?.id ?? null;

  const trashed = new Map<string, { root: string; path: string }>();

  const purge = async (key: K, trashId: string) => {
    trashed.delete(trashId);
    const folder = join(trashDir(key), trashId);
    const ids = rowsWithin(key, folder).map((row) => row.id);
    options.beforeDelete?.(key, ids);
    db.transaction(() => options.rows.delete(key, ids))();
    try {
      await options.afterDelete?.(key, ids);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  };

  const sweepTrash = async (key: K) => {
    const folder = trashDir(key);
    if (!existsSync(folder)) return;
    const stale = readdirSync(folder).filter((trashId) => !Trash.has(trashId));
    for (const trashId of stale) await purge(key, trashId);
  };

  /** Ignores case, so names stay distinct on case-insensitive file systems and in links. */
  const isNameTaken = (folder: string, fileName: string, except?: string) => {
    const lower = fileName.toLowerCase();
    return readdirSync(folder).some(
      (entry) => entry.toLowerCase() === lower && join(folder, entry) !== except,
    );
  };

  const assertNameIsFree = (folder: string, fileName: string, except?: string) => {
    if (isNameTaken(folder, fileName, except)) {
      throw new BadRequestError(`A ${kind} or folder with that name already exists here`);
    }
  };

  const copyName = (folder: string, name: string, fileExtension: string) => {
    for (let index = 0; ; index++) {
      const candidate = index === 0 ? name : `${name} copy${index > 1 ? ` ${index}` : ''}`;
      if (!isNameTaken(folder, candidate + fileExtension)) return candidate;
    }
  };

  const nameOf = (file: string) => basename(file, extensionOf(file));

  const relocate = (key: K, from: string, to: string, toKey: K = key) => {
    const rows = rowsWithin(key, from);
    db.transaction(() => {
      for (const row of rows) {
        const file = to + row.file.slice(from.length);
        options.rows.relocate(toKey, { id: row.id, file, name: nameOf(file) });
      }
      renameSync(from, to);
    })();
  };

  const reconcile = (key: K, files: readonly string[]) => {
    const rows = liveRows(key);
    const known = new Set(rows.map((row) => row.file));
    const present = new Set(files);
    const missing = files.filter((file) => !known.has(file));
    const gone = options.pruneRows ? rows.filter((row) => !present.has(row.file)) : [];
    if (missing.length === 0 && gone.length === 0) return;

    db.transaction(() => {
      for (const file of missing) {
        options.rows.insert(key, { id: crypto.randomUUID(), file, name: nameOf(file) });
      }
      if (gone.length > 0)
        options.rows.delete(
          key,
          gone.map((row) => row.id),
        );
    })();
  };

  return {
    kind,
    extension,
    getRoot,

    freeName(
      key: K,
      name: string,
      {
        parentPath = null,
        fileExtension = extension,
      }: { parentPath?: string | null; fileExtension?: string } = {},
    ): string {
      return copyName(resolveFolder(key, parentPath ?? '/'), name, fileExtension);
    },

    async list(key: K): Promise<TreeEntry[]> {
      const root = getRoot(key);
      await sweepTrash(key);
      const dirents = await readdir(root, { recursive: true, withFileTypes: true });
      const paths = dirents
        .filter((dirent) => {
          const path = relative(root, join(dirent.parentPath, dirent.name));
          const segments = path.split(sep);
          if (segments.some(isHidden) || isTrash(segments[0] ?? '')) return false;
          return dirent.isDirectory() || (dirent.isFile() && isTreeFile(dirent.name));
        })
        .map((dirent) => join(dirent.parentPath, dirent.name));

      reconcile(key, paths.filter(isTreeFile));
      const ids = new Map(liveRows(key).map((row) => [row.file, row.id]));
      return paths.flatMap((file) => {
        try {
          return [toEntry(key, file, ids.get(file) ?? null)];
        } catch {
          return [];
        }
      });
    },

    findFileById(key: K, id: string): string | null {
      const row = liveRows(key).find((candidate) => candidate.id === id);
      return row && statSync(row.file, { throwIfNoEntry: false })?.isFile() ? row.file : null;
    },

    getFileById(key: K, id: string): string {
      const file = this.findFileById(key, id);
      if (!file) throw new ResourceNotFoundError(`${kind} not found`);
      return file;
    },

    getEntryById(key: K, id: string): TreeEntry {
      return toEntry(key, this.getFileById(key, id), id);
    },

    create(
      key: K,
      {
        name,
        parentPath,
        isFolder = false,
        content = options.emptyContent,
        fileExtension = extension,
        id = crypto.randomUUID(),
      }: {
        name: string;
        parentPath?: string | null;
        isFolder?: boolean;
        content?: string | Uint8Array;
        fileExtension?: string;
        id?: string;
      },
    ): TreeEntry {
      const folder = resolveFolder(key, parentPath ?? '/');
      if (!extensions.includes(fileExtension)) throw new BadRequestError('Unsupported file type');
      const fileName = validateName(name) + (isFolder ? '' : fileExtension);
      assertNameIsFree(folder, fileName);
      const file = join(folder, fileName);

      if (isFolder) {
        mkdirSync(file);
        return toEntry(key, file, null);
      }
      db.transaction(() => {
        options.rows.insert(key, { id, file, name: nameOf(file) });
        writeFileSync(file, content, { flag: 'wx' });
      })();
      return toEntry(key, file, id);
    },

    /** Atomic, so a crash never leaves half a file. */
    write(key: K, id: string, content: string): TreeEntry {
      const file = this.getFileById(key, id);
      const temporary = join(dirname(file), `.${basename(file)}.${crypto.randomUUID()}.tmp`);
      writeFileSync(temporary, content, { flag: 'wx' });
      try {
        renameSync(temporary, file);
      } catch (error) {
        rmSync(temporary, { force: true });
        throw error;
      }
      return toEntry(key, file, id);
    },

    rename(
      key: K,
      { path, name, fileExtension }: { path: string; name: string; fileExtension?: string },
    ): TreeEntry {
      const file = resolveEntry(key, path);
      const isFolder = statSync(file).isDirectory();
      if (fileExtension !== undefined && !extensions.includes(fileExtension)) {
        throw new BadRequestError('Unsupported file type');
      }
      const target = join(
        dirname(file),
        validateName(name) + (isFolder ? '' : (fileExtension ?? extensionOf(file))),
      );
      if (target !== file) {
        assertNameIsFree(dirname(file), basename(target), file);
        relocate(key, file, target);
      }
      return toEntry(key, target, idOf(key, target));
    },

    renameFile(key: K, id: string, name: string): TreeEntry {
      const file = this.getFileById(key, id);
      const fileExtension = extensionOf(file);
      const wanted = validateName(name);
      if (wanted === nameOf(file)) return toEntry(key, file, id);
      const folder = dirname(file);
      const free = isNameTaken(folder, wanted + fileExtension, file)
        ? copyName(folder, wanted, fileExtension)
        : wanted;
      const target = join(folder, free + fileExtension);
      if (target !== file) relocate(key, file, target);
      return toEntry(key, target, id);
    },

    move(
      key: K,
      { path, parentPath }: { path: string; parentPath: string },
      toKey: K = key,
    ): TreeEntry {
      const file = resolveEntry(key, path);
      const parent = resolveFolder(toKey, parentPath);
      if (isWithin(parent, file)) throw new BadRequestError('Cannot move a folder into itself');

      const target = join(parent, basename(file));
      if (target !== file) {
        assertNameIsFree(parent, basename(file));
        relocate(key, file, target, toKey);
      }
      return toEntry(toKey, target, idOf(toKey, target));
    },

    async copy(
      key: K,
      { path, parentPath }: { path: string; parentPath: string },
      toKey: K = key,
    ): Promise<TreeEntry> {
      const file = resolveEntry(key, path);
      const parent = resolveFolder(toKey, parentPath);
      if (isWithin(parent, file)) throw new BadRequestError('Cannot copy a folder into itself');

      const rows = rowsWithin(key, file);
      await options.beforeCopy?.(
        key,
        rows.map((row) => row.id),
      );

      const isFolder = statSync(file).isDirectory();
      const fileExtension = isFolder ? '' : extensionOf(file);
      const target = join(
        parent,
        copyName(parent, basename(file, fileExtension), fileExtension) + fileExtension,
      );
      db.transaction(() => {
        for (const row of rows) {
          const copied = target + row.file.slice(file.length);
          options.rows.insert(toKey, {
            id: crypto.randomUUID(),
            file: copied,
            name: nameOf(copied),
          });
        }
        cpSync(file, target, { recursive: true, errorOnExist: true, force: false });
      })();
      return toEntry(toKey, target, idOf(toKey, target));
    },

    trash(key: K, { path }: { path: string }, owner: string): string {
      const file = resolveEntry(key, path);
      options.beforeTrash?.(
        key,
        rowsWithin(key, file).map((row) => row.id),
      );
      const trashId = crypto.randomUUID();
      const folder = join(trashDir(key), trashId);
      mkdirSync(folder, { recursive: true });
      relocate(key, file, join(folder, basename(file)));
      trashed.set(trashId, { root: options.root(key), path });
      Trash.add(trashId, { owner, purge: () => purge(key, trashId) });
      return trashId;
    },

    restore(key: K, trashId: string): TreeEntry {
      const item = trashed.get(trashId);
      if (!item || item.root !== options.root(key) || !Trash.take(trashId)) {
        throw new ResourceNotFoundError(`No deleted ${kind} to restore`);
      }
      trashed.delete(trashId);
      const folder = join(trashDir(key), trashId);
      const [name = ''] = readdirSync(folder);
      const source = join(folder, name);
      const parent = resolve(key, dirname(item.path));
      mkdirSync(parent, { recursive: true });
      const fileExtension = statSync(source).isDirectory() ? '' : extensionOf(name);
      const target = join(
        parent,
        copyName(parent, basename(name, fileExtension), fileExtension) + fileExtension,
      );
      relocate(key, source, target);
      rmSync(folder, { recursive: true, force: true });
      return toEntry(key, target, idOf(key, target));
    },

    async delete(key: K, { path }: { path: string }): Promise<void> {
      const file = resolveEntry(key, path);
      const ids = rowsWithin(key, file).map((row) => row.id);
      options.beforeDelete?.(key, ids);

      // Renaming is atomic, removing a folder's contents is not.
      const trash = join(dirname(getRoot(key)), `.deleted-${crypto.randomUUID()}`);
      db.transaction(() => {
        options.rows.delete(key, ids);
        renameSync(file, trash);
      })();
      try {
        await options.afterDelete?.(key, ids);
      } finally {
        await rm(trash, { recursive: true, force: true });
      }
    },
  };
}

export type FileTree<K = string> = ReturnType<typeof createFileTree<K>>;
