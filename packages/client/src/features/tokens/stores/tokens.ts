import { createExplorerStore, type ExplorerStore } from '@client/components/Explorer/core/store';
import { useRoomStore } from '@client/components/Room/RoomContext';
import type { TokenLibraryEntry } from '@fumblevtt/shared';
import { useStore } from 'zustand';

export const TOKENS_TREE = 'tokens';

const createTokensStore = (roomId: string) =>
  createExplorerStore<TokenLibraryEntry>(`TOKENS_TREE:${roomId}`);

export type TokensStore = ExplorerStore<TokenLibraryEntry>;

export function useTokensStore(): TokensStore {
  return useRoomStore(createTokensStore);
}

export function useTokensState<T>(selector: (state: ReturnType<TokensStore['getState']>) => T): T {
  return useStore(useTokensStore(), selector);
}
