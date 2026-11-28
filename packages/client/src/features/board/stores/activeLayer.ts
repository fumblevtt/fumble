import { Layers } from '@fumblevtt/shared';
import { create } from 'zustand';

/** The layer new elements go to. */
export const useActiveLayer = create<{ layer: Layers; setLayer: (layer: Layers) => void }>()(
  (set) => ({ layer: Layers.Token, setLayer: (layer) => set({ layer }) }),
);
