import type { TreeEntry } from '@fumblevtt/shared';
import { t } from 'elysia';

export namespace NoteModel {
  export const content = t.String({ maxLength: 2_000_000 });
}

export type NoteDTO = TreeEntry;
export type NoteWithContentDTO = Omit<TreeEntry, 'id'> & { id: string; content: string };
