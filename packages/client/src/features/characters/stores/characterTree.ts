import { itemKey } from '@client/components/Explorer/core/logic';
import { createExplorerStore, type ExplorerStore } from '@client/components/Explorer/core/store';
import { useRoomStore } from '@client/components/Room/RoomContext';
import { useStore } from 'zustand';
import type { CharacterEntry } from '../api/characters';

const createCharacterTreeStore = (roomId: string) =>
  createExplorerStore<CharacterEntry>(`CHARACTER_TREE:${roomId}`);

export type CharacterTreeStore = ExplorerStore<CharacterEntry>;

export function useCharacterTreeStore(): CharacterTreeStore {
  return useRoomStore(createCharacterTreeStore);
}

export function useCharacterTreeState<T>(
  selector: (state: ReturnType<CharacterTreeStore['getState']>) => T,
): T {
  return useStore(useCharacterTreeStore(), selector);
}

export function revealCharacter(
  store: CharacterTreeStore,
  playerId: string,
  entry: Pick<CharacterEntry, 'id' | 'path' | 'parentPath'>,
) {
  const state = store.getState();
  if (entry.parentPath) state.openFolder(playerId, entry.parentPath);
  state.select([itemKey(playerId, entry)]);
}
