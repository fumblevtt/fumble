import type { Note } from '@client/api/notes';
import { useRoomStore } from '@client/components/Room/RoomContext';
import { folderAncestry, followPath } from '@client/components/Explorer/paths';
import { createStore, type StoreApi, useStore } from 'zustand';
import { persist } from 'zustand/middleware';

export type PendingNoteCreate = {
  itemType: 'note' | 'folder';
  parentPath: string | null;
};

export type NotesState = {
  openFolders: string[];
  selectedPath: string | null;
  pendingCreate: PendingNoteCreate | null;
  dragged: Note | null;
  dropFolder: string | null | undefined;
  search: string;

  setOpenFolders: (update: (openFolders: ReadonlySet<string>) => Iterable<string>) => void;
  openFolder: (folder: string) => void;
  /** Old paths stay open, so nothing collapses before the refetched tree has the new ones. */
  followPath: (from: string, to: string) => void;
  select: (path: string | null) => void;
  beginCreate: (itemType: PendingNoteCreate['itemType'], parentPath: string | null) => void;
  endCreate: () => void;
  setDragged: (dragged: Note | null) => void;
  setDropFolder: (folder: string | null | undefined) => void;
  setSearch: (search: string) => void;
};

function createNotesStore(roomId: string): StoreApi<NotesState> {
  return createStore<NotesState>()(
    persist(
      (set, get) => ({
        openFolders: [],
        selectedPath: null,
        pendingCreate: null,
        dragged: null,
        dropFolder: undefined,
        search: '',

        setOpenFolders: (update) =>
          set((state) => ({ openFolders: [...new Set(update(new Set(state.openFolders)))] })),
        openFolder: (folder) =>
          get().setOpenFolders((open) => [...open, ...folderAncestry(folder)]),
        followPath: (from, to) => {
          const follow = (path: string) => followPath(path, from, to);
          get().setOpenFolders((open) => [...open, ...[...open].map(follow)]);
          set((state) => ({
            selectedPath: state.selectedPath && follow(state.selectedPath),
          }));
        },
        select: (selectedPath) => set({ selectedPath }),
        beginCreate: (itemType, parentPath) => {
          if (parentPath) get().openFolder(parentPath);
          set({ pendingCreate: { itemType, parentPath }, search: '' });
        },
        endCreate: () => set({ pendingCreate: null }),
        setDragged: (dragged) => set({ dragged }),
        setDropFolder: (dropFolder) => set({ dropFolder }),
        setSearch: (search) => set({ search }),
      }),
      {
        name: `NOTES_TREE:${roomId}`,
        version: 2,
        partialize: (state) => ({ openFolders: state.openFolders }),
        // Version 0 stored database ids.
        migrate: (persisted, version) =>
          version === 1
            ? { openFolders: (persisted as NotesState).openFolders ?? [] }
            : { openFolders: [] },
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
