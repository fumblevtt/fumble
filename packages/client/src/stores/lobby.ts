import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type LobbySection = 'own' | 'joined';

type LobbyState = {
  collapsed: LobbySection[];
  toggle: (section: LobbySection) => void;
};

export const useLobbyStore = create<LobbyState>()(
  persist(
    (set) => ({
      collapsed: [],
      toggle: (section) =>
        set((state) => ({
          collapsed: state.collapsed.includes(section)
            ? state.collapsed.filter((other) => other !== section)
            : [...state.collapsed, section],
        })),
    }),
    {
      name: 'LOBBY',
      partialize: (state) => ({ collapsed: state.collapsed }),
    },
  ),
);
