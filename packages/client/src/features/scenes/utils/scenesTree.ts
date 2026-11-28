import type { TreeEntry } from '@fumblevtt/shared';
import { isInFolder } from '@client/components/Explorer/paths';
import { compareEntries } from '@client/components/Explorer/tree';

export interface FlatSceneTreeItem {
  id: string;
  name: string;
  path: string;
  roomId: string;
  value: string;
  isFolder: boolean;
  parentId: string | null;
  level: number;
  siblingPos: number;
  siblingCount: number;
}

export function toSceneTreeItems(
  entries: readonly TreeEntry[],
  roomId: string,
): FlatSceneTreeItem[] {
  const childrenByParent = Map.groupBy(entries, (entry) => entry.parentPath);
  const visit = (parentPath: string | null, level: number): FlatSceneTreeItem[] => {
    const children = (childrenByParent.get(parentPath) ?? []).toSorted(compareEntries);
    return children.flatMap((entry, index) => {
      const value = entry.id ?? entry.path;
      const item: FlatSceneTreeItem = {
        id: value,
        name: entry.name,
        path: entry.path,
        roomId,
        value,
        isFolder: entry.isFolder,
        parentId: parentPath,
        level,
        siblingPos: index + 1,
        siblingCount: children.length,
      };
      return [item, ...(entry.isFolder ? visit(entry.path, level + 1) : [])];
    });
  };
  return visit(null, 1);
}

/** FlatTree takes its order from the DOM, so every child has to directly follow its parent. */
export function getVisibleSceneItems(
  items: readonly FlatSceneTreeItem[],
  openItems: ReadonlySet<string | number>,
): FlatSceneTreeItem[] {
  const childrenByParent = Map.groupBy(items, (item) => item.parentId);
  const visit = (parentId: string | null): FlatSceneTreeItem[] =>
    (childrenByParent.get(parentId) ?? [])
      .toSorted((a, b) => a.siblingPos - b.siblingPos)
      .flatMap((item) => [item, ...(openItems.has(item.value) ? visit(item.value) : [])]);
  return visit(null);
}

export function getTargetFolder(target: FlatSceneTreeItem | undefined): string | null {
  if (!target) return null;
  return target.isFolder ? target.id : target.parentId;
}

export function canCopyInto(item: FlatSceneTreeItem, folderId: string | null): boolean {
  return !item.isFolder || folderId === null || !isInFolder(folderId, item.path);
}

export function canMoveInto(item: FlatSceneTreeItem, folderId: string | null): boolean {
  return item.parentId !== folderId && canCopyInto(item, folderId);
}
