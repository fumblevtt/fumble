import type { Note } from '@client/api/notes';

export function folderNames(path: string): string[] {
  return path.split('/').slice(1, -1);
}

/** Case-insensitive, as in Obsidian; a link may name folders ('Lore/Gods') to disambiguate. */
export function resolveNoteLink(notes: readonly Note[], target: string): Note | undefined {
  const segments = target
    .trim()
    .replace(/\.md$/i, '')
    .split('/')
    .map((segment) => segment.trim().toLowerCase());
  const name = segments.pop();
  const folders = segments.filter(Boolean);
  if (!name) return undefined;

  return notes.find((note) => {
    if (note.isFolder || note.name.toLowerCase() !== name) return false;
    const path = folderNames(note.path).map((folder) => folder.toLowerCase());
    return folders.every((folder, index) => path.at(index - folders.length) === folder);
  });
}
