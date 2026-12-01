export function isInFolder(path: string, folder: string): boolean {
  return path === folder || path.startsWith(`${folder}/`);
}

export function followPath(path: string, from: string, to: string): string {
  return isInFolder(path, from) ? to + path.slice(from.length) : path;
}

export function folderAncestry(folder: string): string[] {
  const segments = folder.split('/').slice(1);
  return segments.map((_, index) => `/${segments.slice(0, index + 1).join('/')}`);
}

export function activeGuideLevel(
  path: string,
  selectedPath: string | null,
  openFolders: readonly string[],
): number | undefined {
  if (!selectedPath) return undefined;
  const folder = openFolders.includes(selectedPath)
    ? selectedPath
    : selectedPath.slice(0, selectedPath.lastIndexOf('/'));
  if (!folder || path === folder || !isInFolder(path, folder)) return undefined;
  return folderAncestry(folder).length;
}

export type TreeLocation = { playerId: string; path: string };
export type DropTarget = { playerId: string; folder: string | null };

export const folderKey = (playerId: string, path: string) => `${playerId}${path}`;

export const openFoldersOf = (openFolders: readonly string[], playerId: string) =>
  openFolders.flatMap((key) =>
    key.startsWith(`${playerId}/`) ? [key.slice(playerId.length)] : [],
  );
