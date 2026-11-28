import {
  canCopyInto,
  canMoveInto,
  type FlatSceneTreeItem,
} from '@client/features/scenes/utils/scenesTree';
import { useRoomStore } from '@client/components/Room/RoomContext';
import { folderAncestry, followPath } from '@client/components/Explorer/paths';
import { createStore, type StoreApi, useStore } from 'zustand';
import { persist } from 'zustand/middleware';

export type PendingCreate = {
  itemType: 'scene' | 'folder';
  parentId: string | null;
};

export type Clipboard = { action: 'cut' | 'copy'; itemId: string };

export type SceneItems = ReadonlyMap<string, FlatSceneTreeItem>;

export type SceneTreeState = {
  openFolders: string[];
  selectedId: string | null;
  clipboard: Clipboard | null;
  pendingCreate: PendingCreate | null;
  dragged: FlatSceneTreeItem | null;
  dropFolder: string | null | undefined;
  search: string;
  audioOpen: boolean;

  setOpenFolders: (update: (openFolders: ReadonlySet<string>) => Iterable<string>) => void;
  openFolder: (folderId: string) => void;
  /** Old paths stay open, so nothing collapses before the refetched tree has the new ones. */
  followFolder: (from: string, to: string) => void;
  select: (id: string | null) => void;
  setClipboard: (clipboard: Clipboard | null) => void;
  beginCreate: (itemType: PendingCreate['itemType'], parentId: string | null) => void;
  endCreate: () => void;
  setDragged: (dragged: FlatSceneTreeItem | null) => void;
  setDropFolder: (folderId: string | null | undefined) => void;
  setSearch: (search: string) => void;
  setAudioOpen: (open: boolean) => void;
};

export function getCreateParentId(state: SceneTreeState, items: SceneItems): string | null {
  const selected = state.selectedId ? items.get(state.selectedId) : undefined;
  return selected?.isFolder ? selected.id : (selected?.parentId ?? null);
}

export function getActiveGuideFolder(
  state: SceneTreeState,
  items: SceneItems,
): FlatSceneTreeItem | undefined {
  const selected = state.selectedId ? items.get(state.selectedId) : undefined;
  const folderId =
    selected?.isFolder && state.openFolders.includes(selected.id)
      ? selected.id
      : selected?.parentId;
  return folderId ? items.get(folderId) : undefined;
}

export function getClipboardItem(
  state: SceneTreeState,
  items: SceneItems,
): FlatSceneTreeItem | undefined {
  return state.clipboard ? items.get(state.clipboard.itemId) : undefined;
}

export function canPasteInto(
  state: SceneTreeState,
  items: SceneItems,
  folderId: string | null,
): boolean {
  const item = getClipboardItem(state, items);
  if (!item) return false;
  return state.clipboard?.action === 'cut'
    ? canMoveInto(item, folderId)
    : canCopyInto(item, folderId);
}

function createSceneTreeStore(roomId: string): StoreApi<SceneTreeState> {
  return createStore<SceneTreeState>()(
    persist(
      (set, get) => ({
        openFolders: [],
        selectedId: null,
        clipboard: null,
        pendingCreate: null,
        dragged: null,
        dropFolder: undefined,
        search: '',
        audioOpen: true,

        setOpenFolders: (update) =>
          set((state) => ({ openFolders: [...new Set(update(new Set(state.openFolders)))] })),
        openFolder: (folderId) =>
          get().setOpenFolders((open) => [...open, ...folderAncestry(folderId)]),
        followFolder: (from, to) => {
          const follow = (path: string) => followPath(path, from, to);
          get().setOpenFolders((open) => [...open, ...[...open].map(follow)]);
          set((state) => ({
            selectedId: state.selectedId && follow(state.selectedId),
            clipboard: state.clipboard && {
              ...state.clipboard,
              itemId: follow(state.clipboard.itemId),
            },
          }));
        },
        select: (selectedId) => set({ selectedId }),
        setClipboard: (clipboard) => set({ clipboard }),
        beginCreate: (itemType, parentId) => {
          if (parentId) get().openFolder(parentId);
          set({ pendingCreate: { itemType, parentId }, search: '' });
        },
        endCreate: () => set({ pendingCreate: null }),
        setDragged: (dragged) => set({ dragged }),
        setDropFolder: (dropFolder) => set({ dropFolder }),
        setSearch: (search) => set({ search }),
        setAudioOpen: (audioOpen) => set({ audioOpen }),
      }),
      {
        name: `SCENES_TREE:${roomId}`,
        partialize: (state) => ({ openFolders: state.openFolders, audioOpen: state.audioOpen }),
      },
    ),
  );
}

export function useSceneTreeStore(): StoreApi<SceneTreeState> {
  return useRoomStore(createSceneTreeStore);
}

export function useSceneTree<T>(selector: (state: SceneTreeState) => T): T {
  return useStore(useSceneTreeStore(), selector);
}
