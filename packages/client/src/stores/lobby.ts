import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type LobbyFilter = 'all' | 'own' | 'joined';
export type LobbyView = 'grid' | 'list';

type LobbyState = {
  filter: LobbyFilter;
  view: LobbyView;
  setFilter: (filter: LobbyFilter) => void;
  setView: (view: LobbyView) => void;
};

export const useLobbyStore = create<LobbyState>()(
  persist(
    (set) => ({
      filter: 'all',
      view: 'grid',
      setFilter: (filter) => set({ filter }),
      setView: (view) => set({ view }),
    }),
    {
      name: 'LOBBY',
      partialize: (state) => ({ filter: state.filter, view: state.view }),
    },
  ),
);
