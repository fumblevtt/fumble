import type { TreeEntry } from '@fumblevtt/shared';
import { folderAncestry, followPath } from '@client/components/Explorer/paths';
import { useRoomId } from '@client/components/Room/RoomContext';
import { createStore, type StoreApi, useStore } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Clipboard } from '../utils/clipboard';

export type DraggedEntry = TreeEntry & { playerId: string };
export type DropTarget = { playerId: string; folder: string | null };
export type TreeLocation = { playerId: string; path: string };

export type PendingCreate = {
  itemType: 'character' | 'folder';
  parentPath: string | null;
  playerId: string;
  moduleId?: string;
};

export const folderKey = (playerId: string, path: string) => `${playerId}${path}`;

export const openFoldersOf = (openFolders: readonly string[], playerId: string) =>
  openFolders.flatMap((key) =>
    key.startsWith(`${playerId}/`) ? [key.slice(playerId.length)] : [],
  );

export type CharacterTreeState = {
  openFolders: string[];
  selected: TreeLocation | null;
  clipboard: Clipboard | null;
  pendingCreate: PendingCreate | null;
  dragged: DraggedEntry | null;
  dropTarget: DropTarget | undefined;
  search: string;

  setOpenFolders: (update: (openFolders: ReadonlySet<string>) => Iterable<string>) => void;
  openFolder: (playerId: string, folder: string) => void;
  followPath: (playerId: string, from: string, to: string) => void;
  select: (selected: TreeLocation | null) => void;
  setClipboard: (clipboard: Clipboard | null) => void;
  beginCreate: (pending: PendingCreate) => void;
  endCreate: () => void;
  setDragged: (dragged: DraggedEntry | null) => void;
  setDropTarget: (target: DropTarget | undefined) => void;
  setSearch: (search: string) => void;
};

function createCharacterTreeStore(roomId: string): StoreApi<CharacterTreeState> {
  return createStore<CharacterTreeState>()(
    persist(
      (set, get) => ({
        openFolders: [],
        selected: null,
        clipboard: null,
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
            clipboard:
              state.clipboard?.playerId === playerId
                ? { ...state.clipboard, path: follow(state.clipboard.path) }
                : state.clipboard,
          }));
        },
        select: (selected) => set({ selected }),
        setClipboard: (clipboard) => set({ clipboard }),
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
        name: `CHARACTER_TREE:${roomId}`,
        version: 1,
        migrate: () => ({ openFolders: [] }),
        partialize: (state) => ({ openFolders: state.openFolders }),
      },
    ),
  );
}

/** One store per room, so nothing carries over between rooms. */
const stores = new Map<string, StoreApi<CharacterTreeState>>();

export function getCharacterTreeStore(roomId: string): StoreApi<CharacterTreeState> {
  const existing = stores.get(roomId);
  if (existing) return existing;
  const store = createCharacterTreeStore(roomId);
  stores.set(roomId, store);
  return store;
}

export function useCharacterTreeStore(): StoreApi<CharacterTreeState> {
  return getCharacterTreeStore(useRoomId());
}

export function useCharacterTree<T>(selector: (state: CharacterTreeState) => T): T {
  return useStore(useCharacterTreeStore(), selector);
}

/** `playerId`'s tree as useExplorerDrag sees it; every tree shares the dragged entry. */
export function treeDragState(
  store: StoreApi<CharacterTreeState>,
  playerId: string,
  openFolders: string[],
  openFolder: (folder: string) => void,
) {
  const state = store.getState();
  return {
    dragged: state.dragged,
    dropFolder: state.dropTarget?.playerId === playerId ? state.dropTarget.folder : undefined,
    openFolders,
    openFolder,
    setDragged: state.setDragged,
    setDropFolder: (folder: string | null | undefined) =>
      state.setDropTarget(folder === undefined ? undefined : { playerId, folder }),
  };
}
