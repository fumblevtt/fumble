import { folderAncestry, followPath } from '@client/components/Explorer/paths';
import { useRoomStore } from '@client/components/Room/RoomContext';
import type { AudioLibraryEntry } from '@fumblevtt/shared';
import { createStore, type StoreApi, useStore } from 'zustand';
import { persist } from 'zustand/middleware';

export type AudioTreeState = {
  openFolders: string[];
  selectedPath: string | null;
  dragged: AudioLibraryEntry | null;
  dropFolder: string | null | undefined;
  pendingFolder: { parentPath: string | null } | null;
  search: string;
  playbackOpen: boolean;

  setOpenFolders: (update: (openFolders: ReadonlySet<string>) => Iterable<string>) => void;
  openFolder: (folder: string) => void;
  followPath: (from: string, to: string) => void;
  select: (path: string | null) => void;
  setDragged: (dragged: AudioLibraryEntry | null) => void;
  setDropFolder: (folder: string | null | undefined) => void;
  beginCreateFolder: (parentPath: string | null) => void;
  endCreateFolder: () => void;
  setPlaybackOpen: (open: boolean) => void;
  setSearch: (search: string) => void;
};

function createAudioTreeStore(roomId: string): StoreApi<AudioTreeState> {
  return createStore<AudioTreeState>()(
    persist(
      (set, get) => ({
        openFolders: [],
        selectedPath: null,
        dragged: null,
        dropFolder: undefined,
        pendingFolder: null,
        search: '',
        playbackOpen: true,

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
        setPlaybackOpen: (playbackOpen) => set({ playbackOpen }),
        setSearch: (search) => set({ search }),
      }),
      {
        name: `AUDIO_TREE:${roomId}`,
        partialize: (state) => ({
          openFolders: state.openFolders,
          playbackOpen: state.playbackOpen,
        }),
      },
    ),
  );
}

export function useAudioTreeStore(): StoreApi<AudioTreeState> {
  return useRoomStore(createAudioTreeStore);
}

export function useAudioTreeState<T>(selector: (state: AudioTreeState) => T): T {
  return useStore(useAudioTreeStore(), selector);
}
