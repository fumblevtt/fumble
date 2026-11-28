import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type Theme = 'light' | 'dark';
export type ThemePreference = Theme | 'system';

type ThemeState = {
  theme: ThemePreference;
  systemTheme: Theme;
  setTheme: (theme: ThemePreference) => void;
};

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)');
const systemTheme = (): Theme => (darkQuery().matches ? 'dark' : 'light');

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      theme: 'system',
      systemTheme: systemTheme(),
      setTheme: (theme) => set({ theme }),
    }),
    { name: 'THEME', partialize: ({ theme }) => ({ theme }) },
  ),
);

export const resolveTheme = ({ theme, systemTheme }: ThemeState): Theme =>
  theme === 'system' ? systemTheme : theme;

export const useResolvedTheme = () => useThemeStore(resolveTheme);

/** Follows the system's theme; modules style their dark variant with `:root[data-theme='dark']` (see @fumblevtt/sdk). */
export function syncThemeAttribute() {
  const apply = (state: ThemeState) => {
    document.documentElement.dataset.theme = resolveTheme(state);
  };
  apply(useThemeStore.getState());
  const query = darkQuery();
  const onSystemChange = () => useThemeStore.setState({ systemTheme: systemTheme() });
  query.addEventListener('change', onSystemChange);
  const unsubscribe = useThemeStore.subscribe(apply);
  return () => {
    query.removeEventListener('change', onSystemChange);
    unsubscribe();
  };
}
