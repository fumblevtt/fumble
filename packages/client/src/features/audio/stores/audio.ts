import { createExplorerStore, type ExplorerStore } from '@client/components/Explorer/core/store';
import { useRoomStore } from '@client/components/Room/RoomContext';
import type { AudioLibraryEntry } from '@fumblevtt/shared';
import { createStore, type StoreApi, useStore } from 'zustand';
import { persist } from 'zustand/middleware';

export const AUDIO_TREE = 'audio';

export type AudioStore = ExplorerStore<AudioLibraryEntry>;

const createAudioStore = (roomId: string) =>
  createExplorerStore<AudioLibraryEntry>(`AUDIO_TREE:${roomId}`);

export function useAudioStore(): AudioStore {
  return useRoomStore(createAudioStore);
}

export function useAudioState<T>(selector: (state: ReturnType<AudioStore['getState']>) => T): T {
  return useStore(useAudioStore(), selector);
}

type PlaybackState = { open: boolean; setOpen: (open: boolean) => void };

const createPlaybackStore = (roomId: string): StoreApi<PlaybackState> =>
  createStore<PlaybackState>()(
    persist((set) => ({ open: true, setOpen: (open) => set({ open }) }), {
      name: `AUDIO_PLAYBACK:${roomId}`,
    }),
  );

export function usePlaybackStore(): StoreApi<PlaybackState> {
  return useRoomStore(createPlaybackStore);
}

export function usePlaybackState<T>(selector: (state: PlaybackState) => T): T {
  return useStore(usePlaybackStore(), selector);
}
