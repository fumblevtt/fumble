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
