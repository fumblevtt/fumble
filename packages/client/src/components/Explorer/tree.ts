import type { TreeEntry } from '@fumblevtt/shared';
import { folderAncestry, isInFolder } from './paths';

type Named = { name: string; isFolder: boolean };

export type TreeItemPosition = { level: number; siblingPos: number; siblingCount: number };

export type StickyFolder = { name: string; level: number };
export type StickyTreeItem = StickyFolder & {
  value: string;
  parentValue: string | null;
  isFolder: boolean;
  open: boolean;
};

export const STICKY_ROW_HEIGHT = 22;

export const compareEntries = (a: Named, b: Named) =>
  Number(b.isFolder) - Number(a.isFolder) ||
  a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

export function getStickyFolders<T extends StickyTreeItem>(
  items: ReadonlyMap<string | null, readonly T[]>,
  getTop: (item: T) => number,
  viewportTop: number,
): StickyFolder[] {
  const folders: StickyFolder[] = [];
  let parentValue: string | null = null;
  let stickyTop = viewportTop;
  while (true) {
    const siblings: readonly T[] = items.get(parentValue) ?? [];
    let firstBelowTop = 0;
    let lastAboveTop = siblings.length;
    while (firstBelowTop < lastAboveTop) {
      const middle = Math.floor((firstBelowTop + lastAboveTop) / 2);
      const item = siblings[middle];
      if (item && getTop(item) < stickyTop) firstBelowTop = middle + 1;
      else lastAboveTop = middle;
    }
    const item: T | undefined = siblings[firstBelowTop - 1];
    if (!item?.isFolder || !item.open || !item.name) break;
    folders.push({ name: item.name, level: item.level });
    parentValue = item.value;
    stickyTop += STICKY_ROW_HEIGHT;
  }
  return folders;
}

export function getVisibleTreeItems<T extends TreeEntry>(
  items: readonly T[],
  openFolders: ReadonlySet<string>,
): (T & TreeItemPosition)[] {
  const childrenByParent = Map.groupBy(items, (item) => item.parentPath);
  const visit = (parentPath: string | null, level: number): (T & TreeItemPosition)[] => {
    const children = (childrenByParent.get(parentPath) ?? []).toSorted(compareEntries);
    return children.flatMap((item, index) => [
      { ...item, level, siblingPos: index + 1, siblingCount: children.length },
      ...(item.isFolder && openFolders.has(item.path) ? visit(item.path, level + 1) : []),
    ]);
  };
  return visit(null, 1);
}

export const isSearching = (search: string) => search.trim() !== '';

export const matchesSearch = (name: string, search: string) =>
  name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());

export type NameMatch = { before: string; match: string; after: string };

export function splitMatch(name: string, search: string): NameMatch | null {
  const query = search.trim().toLocaleLowerCase();
  if (!query) return null;
  const start = name.toLocaleLowerCase().indexOf(query);
  if (start < 0) return null;
  const end = start + query.length;
  return { before: name.slice(0, start), match: name.slice(start, end), after: name.slice(end) };
}

export const countMatches = (items: readonly Named[], search: string) =>
  isSearching(search) ? items.filter((item) => matchesSearch(item.name, search)).length : 0;

export function filterTreeItems<T extends TreeEntry>(items: readonly T[], search: string): T[] {
  if (!isSearching(search)) return [...items];
  const kept = new Set<string>();
  for (const item of items) {
    if (!matchesSearch(item.name, search)) continue;
    kept.add(item.path);
    for (const folder of folderAncestry(item.parentPath ?? '')) kept.add(folder);
  }
  return items.filter((item) => kept.has(item.path));
}

export function folderLabel(parentPath: string | null): string | undefined {
  return parentPath?.slice(1) || undefined;
}

export function fileSafeName(name: string, fallback: string): string {
  return name.trim().replace(/[/\\]/g, '-').replace(/^\.+/, '').trim() || fallback;
}

export function uniqueName(base: string, taken: Iterable<string>): string {
  const names = new Set([...taken].map((name) => name.toLocaleLowerCase()));
  let name = base;
  for (let count = 2; names.has(name.toLocaleLowerCase()); count++) name = `${base} ${count}`;
  return name;
}

export function getTargetFolder(target: TreeEntry | undefined): string | null {
  return target ? (target.isFolder ? target.path : target.parentPath) : null;
}

export function toggleItem(items: ReadonlySet<string>, value: string, open: boolean): string[] {
  return open ? [...items, value] : [...items].filter((item) => item !== value);
}

export function pendingCreateIndex(
  visible: readonly Pick<TreeEntry, 'path' | 'parentPath' | 'isFolder'>[],
  { isFolder, parentPath }: { isFolder: boolean; parentPath: string | null },
) {
  const start = parentPath === null ? 0 : visible.findIndex((item) => item.path === parentPath) + 1;
  if (isFolder) return start;
  const index = visible.findIndex(
    (item, position) =>
      position >= start &&
      ((item.parentPath === parentPath && !item.isFolder) ||
        (parentPath !== null && !isInFolder(item.path, parentPath))),
  );
  return index < 0 ? visible.length : index;
}
