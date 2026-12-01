import type { Note } from '@client/api/notes';
import { useRoomStore } from '@client/components/Room/RoomContext';
import {
  type DropTarget,
  folderAncestry,
  folderKey,
  followPath,
  openFoldersOf,
  type TreeLocation,
} from '@client/components/Explorer/paths';
import { createStore, type StoreApi, useStore } from 'zustand';
import { persist } from 'zustand/middleware';

export type PendingNoteCreate = {
  itemType: 'note' | 'folder';
  parentPath: string | null;
  playerId: string;
};

export type NotesState = {
  openFolders: string[];
  selected: TreeLocation | null;
  pendingCreate: PendingNoteCreate | null;
  dragged: Note | null;
  dropTarget: DropTarget | undefined;
  search: string;

  setOpenFolders: (update: (openFolders: ReadonlySet<string>) => Iterable<string>) => void;
  openFolder: (playerId: string, folder: string) => void;
  /** Old paths stay open, so nothing collapses before the refetched tree has the new ones. */
  followPath: (playerId: string, from: string, to: string) => void;
  select: (selected: TreeLocation | null) => void;
  beginCreate: (pending: PendingNoteCreate) => void;
  endCreate: () => void;
  setDragged: (dragged: Note | null) => void;
  setDropTarget: (target: DropTarget | undefined) => void;
  setSearch: (search: string) => void;
};

export const isSelected = (state: NotesState, playerId: string, path: string) =>
  state.selected?.playerId === playerId && state.selected.path === path;

function createNotesStore(roomId: string): StoreApi<NotesState> {
  return createStore<NotesState>()(
    persist(
      (set, get) => ({
        openFolders: [],
        selected: null,
        pendingCreate: null,
        dragged: null,
        dropTarget: undefined,
        search: '',

        setOpenFolders: (update) =>
          set((state) => ({ openFolders: [...new Set(update(new Set(state.openFolders)))] })),
        openFolder: (playerId, folder) =>
          get().setOpenFolders((open) => [
            ...open,
            ...folderAncestry(folder).map((path) => folderKey(playerId, path)),
          ]),
        followPath: (playerId, from, to) => {
          const follow = (path: string) => followPath(path, from, to);
          get().setOpenFolders((open) => [
            ...open,
            ...openFoldersOf([...open], playerId).map((path) => folderKey(playerId, follow(path))),
          ]);
          set((state) => ({
            selected:
              state.selected?.playerId === playerId
                ? { playerId, path: follow(state.selected.path) }
                : state.selected,
          }));
        },
        select: (selected) => set({ selected }),
        beginCreate: (pendingCreate) => {
          if (pendingCreate.parentPath) {
            get().openFolder(pendingCreate.playerId, pendingCreate.parentPath);
          }
          set({ pendingCreate, search: '' });
        },
        endCreate: () => set({ pendingCreate: null }),
        setDragged: (dragged) => set({ dragged }),
        setDropTarget: (dropTarget) => set({ dropTarget }),
        setSearch: (search) => set({ search }),
      }),
      {
        name: `NOTES_TREE:${roomId}`,
        version: 3,
        migrate: () => ({ openFolders: [] }),
        partialize: (state) => ({ openFolders: state.openFolders }),
      },
    ),
  );
}

export function useNotesStore(): StoreApi<NotesState> {
  return useRoomStore(createNotesStore);
}

export function useNotesState<T>(selector: (state: NotesState) => T): T {
  return useStore(useNotesStore(), selector);
}
