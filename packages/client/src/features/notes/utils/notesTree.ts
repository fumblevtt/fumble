export function folderNames(path: string): string[] {
  return path.split('/').slice(1, -1);
}
