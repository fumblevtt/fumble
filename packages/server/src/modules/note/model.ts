import type { TreeEntry } from '@fumblevtt/shared';
import { t } from 'elysia';

export namespace NoteModel {
  export const content = t.String({ maxLength: 2_000_000 });
  export const playerId = t.Optional(t.String({ minLength: 1, maxLength: 64 }));
  export const tabId = t.String({ minLength: 1, maxLength: 64 });
}

export type NoteDTO = TreeEntry;
export type NoteTreeDTO = { playerId: string; playerName: string; entries: NoteDTO[] };
export type NoteWithContentDTO = Omit<TreeEntry, 'id'> & {
  id: string;
  playerId: string;
  content: string;
};
