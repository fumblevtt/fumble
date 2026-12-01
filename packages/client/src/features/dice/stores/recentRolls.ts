import { useRoomStore } from '@client/components/Room/RoomContext';
import { createStore, type StoreApi, useStore } from 'zustand';
import { persist } from 'zustand/middleware';

const KEEP = 6;

type RecentRollsState = {
  formulas: string[];
  remember: (formula: string) => void;
  forget: (formula: string) => void;
};

export function createRecentRollsStore(roomId: string): StoreApi<RecentRollsState> {
  return createStore<RecentRollsState>()(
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
      { name: `RECENT_ROLLS:${roomId}` },
    ),
  );
}

export function useRecentRolls<T>(selector: (state: RecentRollsState) => T): T {
  return useStore(useRoomStore(createRecentRollsStore), selector);
}
