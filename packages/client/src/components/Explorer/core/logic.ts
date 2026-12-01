import type { TreeEntry } from '@fumblevtt/shared';
import { isInFolder } from '../paths';

export type Located<T extends TreeEntry> = { tree: string; item: T };
export type ClipboardAction = 'cut' | 'copy';
export type ExplorerClipboard<T extends TreeEntry> = {
  action: ClipboardAction;
  items: Located<T>[];
};

export type Op = () => Promise<Op>;
export type BatchResult<A = unknown> = {
  op: Op;
  failures: { name: string; error: Error; item: A }[];
};

export const itemKey = (tree: string, item: Pick<TreeEntry, 'id' | 'path'>) =>
  item.id ? `${tree}#${item.id}` : `${tree}${item.path}`;

export const keyOf = <T extends TreeEntry>({ tree, item }: Located<T>) => itemKey(tree, item);

export function rangeKeys(visible: readonly string[], anchor: string | null, target: string) {
  const from = anchor === null ? -1 : visible.indexOf(anchor);
  const to = visible.indexOf(target);
  if (from < 0 || to < 0) return [target];
  return visible.slice(Math.min(from, to), Math.max(from, to) + 1);
}

export function toggleKey(selection: readonly string[], key: string) {
  return selection.includes(key)
    ? selection.filter((selected) => selected !== key)
    : [...selection, key];
}

export function topLevel<T extends TreeEntry>(items: readonly Located<T>[]) {
  return items.filter(
    ({ tree, item }) =>
      !items.some(
        (other) =>
          other.tree === tree &&
          other.item.isFolder &&
          other.item.path !== item.path &&
          isInFolder(item.path, other.item.path),
      ),
  );
}

export function canPlaceInto<T extends TreeEntry>(
  action: ClipboardAction,
  { tree, item }: Located<T>,
  target: { tree: string; folder: string | null },
) {
  const intoItself =
    item.isFolder && target.folder !== null && isInFolder(target.folder, item.path);
  if (tree !== target.tree) return true;
  if (intoItself) return action === 'copy';
  return action === 'copy' || item.parentPath !== target.folder;
}

export function copyTarget<T extends TreeEntry>(
  { tree, item }: Located<T>,
  target: { tree: string; folder: string | null },
) {
  const intoItself =
    tree === target.tree &&
    item.isFolder &&
    target.folder !== null &&
    isInFolder(target.folder, item.path);
  return intoItself ? { tree, folder: item.parentPath } : target;
}

export function canPaste<T extends TreeEntry>(
  clipboard: ExplorerClipboard<T> | null,
  target: { tree: string; folder: string | null },
) {
  return (
    !!clipboard &&
    clipboard.items.some((located) => canPlaceInto(clipboard.action, located, target))
  );
}

export function resolveClipboard<T extends TreeEntry>(
  clipboard: ExplorerClipboard<T> | null,
  items: readonly Located<T>[],
): ExplorerClipboard<T> | null {
  if (!clipboard) return null;
  const resolved = clipboard.items.flatMap(({ tree, item }) => {
    const current = item.id
      ? items.find((candidate) => candidate.item.id === item.id)
      : items.find((candidate) => candidate.tree === tree && candidate.item.path === item.path);
    return current ? [current] : [];
  });
  return resolved.length ? { action: clipboard.action, items: resolved } : null;
}

export const NO_OP: Op = async () => NO_OP;

export async function runBatch<A>(
  items: readonly A[],
  nameOf: (item: A) => string,
  run: (item: A) => Promise<Op>,
): Promise<BatchResult<A>> {
  const inverses: Op[] = [];
  const failures: BatchResult<A>['failures'] = [];
  for (const item of items) {
    try {
      inverses.push(await run(item));
    } catch (error) {
      failures.push({ name: nameOf(item), error: toError(error), item });
    }
  }
  return { op: combine(inverses.toReversed()), failures };
}

export function combine(ops: readonly Op[]): Op {
  if (ops.length === 1 && ops[0]) return ops[0];
  return async () => {
    const result = await runBatch(
      ops,
      () => '',
      (op) => op(),
    );
    const [failure] = result.failures;
    if (failure) throw failure.error;
    return result.op;
  };
}

export const toError = (error: unknown) =>
  error instanceof Error ? error : new Error(String(error));

export type FileOps<T extends TreeEntry> = {
  rename: (tree: string, item: T, name: string) => Promise<T>;
  move: (from: Located<T>, tree: string, parentPath: string | null) => Promise<T>;
  copy: (from: Located<T>, tree: string, parentPath: string | null) => Promise<T>;
  trash: (tree: string, item: T) => Promise<string>;
  restore: (tree: string, trashId: string) => Promise<T>;
};

export function opsOf<T extends TreeEntry>(
  files: FileOps<T>,
  nameOf: (item: T) => string = (item) => item.name,
) {
  const trashed =
    (tree: string, item: T): Op =>
    async () =>
      restored(tree, await files.trash(tree, item));
  const restored =
    (tree: string, trashId: string): Op =>
    async () =>
      trashed(tree, await files.restore(tree, trashId));
  const moved =
    (from: Located<T>, tree: string, parentPath: string | null): Op =>
    async () => {
      const item = await files.move(from, tree, parentPath);
      return moved({ tree, item }, from.tree, from.item.parentPath);
    };
  const renamed =
    (tree: string, item: T, name: string): Op =>
    async () => {
      const result = await files.rename(tree, item, name);
      return renamed(tree, result, nameOf(item));
    };
  const copied =
    (from: Located<T>, tree: string, parentPath: string | null): Op =>
    async () =>
      trashed(tree, await files.copy(from, tree, parentPath));
  return { trashed, restored, moved, renamed, copied, created: trashed };
}
