import { folderAncestry, followPath } from '@client/components/Explorer/paths';
import { useRoomStore } from '@client/components/Room/RoomContext';
import type { TokenLibraryEntry } from '@fumblevtt/shared';
import { createStore, type StoreApi, useStore } from 'zustand';
import { persist } from 'zustand/middleware';

export type TokensState = {
  openFolders: string[];
  selectedPath: string | null;
  dragged: TokenLibraryEntry | null;
  dropFolder: string | null | undefined;
  pendingFolder: { parentPath: string | null } | null;
  search: string;
  playersOpen: boolean;

  setOpenFolders: (update: (openFolders: ReadonlySet<string>) => Iterable<string>) => void;
  openFolder: (folder: string) => void;
  followPath: (from: string, to: string) => void;
  select: (path: string | null) => void;
  setDragged: (dragged: TokenLibraryEntry | null) => void;
  setDropFolder: (folder: string | null | undefined) => void;
  beginCreateFolder: (parentPath: string | null) => void;
  endCreateFolder: () => void;
  setPlayersOpen: (open: boolean) => void;
  setSearch: (search: string) => void;
};

function createTokensStore(roomId: string): StoreApi<TokensState> {
  return createStore<TokensState>()(
    persist(
      (set, get) => ({
        openFolders: [],
        selectedPath: null,
        dragged: null,
        dropFolder: undefined,
        pendingFolder: null,
        search: '',
        playersOpen: true,

        setOpenFolders: (update) =>
          set((state) => ({ openFolders: [...new Set(update(new Set(state.openFolders)))] })),
        openFolder: (folder) =>
          get().setOpenFolders((open) => [...open, ...folderAncestry(folder)]),
        followPath: (from, to) => {
          const follow = (path: string) => followPath(path, from, to);
          get().setOpenFolders((open) => [...open, ...[...open].map(follow)]);
          set((state) => ({ selectedPath: state.selectedPath && follow(state.selectedPath) }));
        },
        select: (selectedPath) => set({ selectedPath }),
        setDragged: (dragged) => set({ dragged }),
        setDropFolder: (dropFolder) => set({ dropFolder }),
        beginCreateFolder: (parentPath) => {
          if (parentPath) get().openFolder(parentPath);
          set({ pendingFolder: { parentPath }, search: '' });
        },
        endCreateFolder: () => set({ pendingFolder: null }),
        setPlayersOpen: (playersOpen) => set({ playersOpen }),
        setSearch: (search) => set({ search }),
      }),
      {
        name: `TOKENS_TREE:${roomId}`,
        partialize: (state) => ({
          openFolders: state.openFolders,
          playersOpen: state.playersOpen,
        }),
      },
    ),
  );
}

export function useTokensStore(): StoreApi<TokensState> {
  return useRoomStore(createTokensStore);
}

export function useTokensState<T>(selector: (state: TokensState) => T): T {
  return useStore(useTokensStore(), selector);
}
