import type { SceneEntry } from '@client/features/scenes/api/scenes';
import { itemKey } from '@client/components/Explorer/core/logic';
import { createExplorerStore, type ExplorerStore } from '@client/components/Explorer/core/store';
import { useRoomStore } from '@client/components/Room/RoomContext';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const SCENE_TREE = '';

const createSceneTreeStore = (roomId: string) =>
  createExplorerStore<SceneEntry>(`SCENES_TREE:${roomId}`);

export type SceneTreeStore = ExplorerStore<SceneEntry>;

export function useSceneTreeStore(): SceneTreeStore {
  return useRoomStore(createSceneTreeStore);
}

export function revealScene(
  store: SceneTreeStore,
  scene: Pick<SceneEntry, 'id' | 'path' | 'parentPath'>,
) {
  const state = store.getState();
  if (scene.parentPath) state.openFolder(SCENE_TREE, scene.parentPath);
  state.select([itemKey(SCENE_TREE, scene)]);
}

export const useSceneAudioOpen = create<{ open: boolean; setOpen: (open: boolean) => void }>()(
  persist((set) => ({ open: true, setOpen: (open) => set({ open }) }), {
    name: 'SCENE_AUDIO_OPEN',
  }),
);
