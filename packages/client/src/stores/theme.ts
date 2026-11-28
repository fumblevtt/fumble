import { create } from 'zustand';
import { persist } from 'zustand/middleware';

type Theme = 'light' | 'dark';

type ThemeState = {
  theme: Theme;
  setTheme: (theme: Theme) => void;
};

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      theme: 'light',
      setTheme: (theme) => set({ theme }),
    }),
    {
      name: 'THEME',
    },
  ),
);

/** Modules style their dark variant with `:root[data-theme='dark']` (see @fumblevtt/sdk). */
export function syncThemeAttribute() {
  const apply = ({ theme }: ThemeState) => {
    document.documentElement.dataset.theme = theme;
  };
  apply(useThemeStore.getState());
  return useThemeStore.subscribe(apply);
}
