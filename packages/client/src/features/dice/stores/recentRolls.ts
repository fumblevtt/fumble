import { create } from 'zustand';
import { persist } from 'zustand/middleware';

const KEEP = 6;

export const useRecentRolls = create<{
  formulas: string[];
  remember: (formula: string) => void;
  forget: (formula: string) => void;
}>()(
  persist(
    (set) => ({
      formulas: [],
      remember: (formula) =>
        set((state) => ({
          formulas: [formula, ...state.formulas.filter((other) => other !== formula)].slice(
            0,
            KEEP,
          ),
        })),
      forget: (formula) =>
        set((state) => ({ formulas: state.formulas.filter((other) => other !== formula) })),
    }),
    { name: 'RECENT_ROLLS' },
  ),
);
