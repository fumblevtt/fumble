import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type AudioOutput = { volume: number; muted: boolean };

type AudioOutputState = AudioOutput & {
  setVolume: (volume: number) => void;
  setMuted: (muted: boolean) => void;
};

export const useAudioOutputStore = create<AudioOutputState>()(
  persist(
    (set) => ({
      volume: 0.8,
      muted: false,
      setVolume: (volume) => set({ volume, muted: false }),
      setMuted: (muted) => set({ muted }),
    }),
    {
      name: 'AUDIO_OUTPUT',
      partialize: ({ volume, muted }) => ({ volume, muted }),
    },
  ),
);
