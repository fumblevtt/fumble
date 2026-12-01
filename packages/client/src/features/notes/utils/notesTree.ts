import { isNoteMarkdown } from '@fumblevtt/shared';

export function folderNames(path: string): string[] {
  return path.split('/').slice(1, -1);
}

export const noteLabel = (note: { isFolder: boolean; path: string; name: string }) =>
  note.isFolder || isNoteMarkdown(note.path)
    ? note.name
    : note.path.slice(note.path.lastIndexOf('/') + 1);
