export type TreeEntry = {
  /** Stable across renames and moves; null for folders. */
  id: string | null;
  path: string;
  /** e.g. '/Lore/Gods.md' or '/Lore'. */
  parentPath: string | null;
  name: string;
  isFolder: boolean;
  /** Without the extension. */
  /** Epoch milliseconds. */
  updatedAt: number;
};
