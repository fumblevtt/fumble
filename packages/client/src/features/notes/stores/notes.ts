import type { Note } from '@client/api/notes';
import { itemKey } from '@client/components/Explorer/core/logic';
import { createExplorerStore, type ExplorerStore } from '@client/components/Explorer/core/store';
import { useRoomStore } from '@client/components/Room/RoomContext';
import { useStore } from 'zustand';

const createNotesStore = (roomId: string) => createExplorerStore<Note>(`NOTES_TREE:${roomId}`);

export type NotesStore = ExplorerStore<Note>;

export function useNotesStore(): NotesStore {
  return useRoomStore(createNotesStore);
}

export function useNotesState<T>(selector: (state: ReturnType<NotesStore['getState']>) => T): T {
  return useStore(useNotesStore(), selector);
}

export function revealNote(
  store: NotesStore,
  note: Pick<Note, 'id' | 'path' | 'parentPath' | 'playerId'>,
) {
  const state = store.getState();
  if (note.parentPath) state.openFolder(note.playerId, note.parentPath);
  state.select([itemKey(note.playerId, note)]);
}
