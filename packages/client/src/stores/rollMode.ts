import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const useRollModeStore = create<{
  whisper: boolean;
  setWhisper: (whisper: boolean) => void;
}>()(
  persist((set) => ({ whisper: false, setWhisper: (whisper) => set({ whisper }) }), {
    name: 'ROLL_MODE',
  }),
);
