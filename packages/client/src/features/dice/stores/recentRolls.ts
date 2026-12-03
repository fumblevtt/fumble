import { useRoomStore } from '@client/components/Room/RoomContext';
import type { Roll } from '@fumblevtt/sdk';
import { createStore, type StoreApi, useStore } from 'zustand';
import { persist } from 'zustand/middleware';

const KEEP = 100;
const KEEP_SAVED = 12;

export type SavedRoll = { formula: string; label: string };
export type RecentRoll = SavedRoll & {
  total: number | null;
} & Partial<Pick<Roll, 'id' | 'dice' | 'dropped' | 'exploded' | 'whisper'>>;

type RecentRollsState = {
  rolls: RecentRoll[];
  saved: SavedRoll[];
  remember: (roll: RecentRoll) => void;
  forget: (roll: RecentRoll) => void;
  pin: (roll: SavedRoll) => void;
  unpin: (roll: SavedRoll) => void;
  replaceSaved: (roll: SavedRoll, next: SavedRoll) => void;
};

const sameRoll = (a: SavedRoll, b: SavedRoll) => a.formula === b.formula && a.label === b.label;

export const isSaved = (saved: readonly SavedRoll[], roll: SavedRoll) =>
  saved.some((other) => sameRoll(other, roll));

function migrate(persisted: unknown): Pick<RecentRollsState, 'rolls' | 'saved'> {
  const formulas: unknown =
    typeof persisted === 'object' && persisted !== null
      ? Reflect.get(persisted, 'formulas')
      : undefined;
  const rolls = Array.isArray(formulas)
    ? formulas.flatMap((formula: unknown) =>
        typeof formula === 'string' ? [{ formula, label: '', total: null }] : [],
      )
    : [];
  return { rolls, saved: [] };
}

export function createRecentRollsStore(roomId: string): StoreApi<RecentRollsState> {
  return createStore<RecentRollsState>()(
    persist(
      (set) => ({
        rolls: [],
        saved: [],
        remember: (roll) => set((state) => ({ rolls: [roll, ...state.rolls].slice(0, KEEP) })),
        forget: (roll) =>
          set((state) => ({ rolls: state.rolls.filter((other) => other !== roll) })),
        pin: (roll) =>
          set((state) =>
            isSaved(state.saved, roll)
              ? state
              : { saved: [...state.saved, roll].slice(-KEEP_SAVED) },
          ),
        unpin: (roll) =>
          set((state) => ({ saved: state.saved.filter((other) => !sameRoll(other, roll)) })),
        replaceSaved: (roll, next) =>
          set((state) => ({
            saved: state.saved
              .filter((other) => sameRoll(other, roll) || !sameRoll(other, next))
              .map((other) => (sameRoll(other, roll) ? next : other)),
          })),
      }),
      {
        name: `RECENT_ROLLS:${roomId}`,
        version: 1,
        migrate,
        partialize: (state) => ({ rolls: state.rolls, saved: state.saved }),
      },
    ),
  );
}

export function useRecentRolls<T>(selector: (state: RecentRollsState) => T): T {
  return useStore(useRoomStore(createRecentRollsStore), selector);
}
