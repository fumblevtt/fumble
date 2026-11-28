import { useRoomStore } from '@client/components/Room/RoomContext';
import { createStore, type StoreApi, useStore } from 'zustand';

type UserSettingsState = {
  userId: string | null;
  open: (userId: string) => void;
  close: () => void;
};

function createUserSettingsStore(): StoreApi<UserSettingsState> {
  return createStore<UserSettingsState>()((set) => ({
    userId: null,
    open: (userId) => set({ userId }),
    close: () => set({ userId: null }),
  }));
}

export function useUserSettingsStore(): StoreApi<UserSettingsState> {
  return useRoomStore(createUserSettingsStore);
}

export function useUserSettingsState<T>(selector: (state: UserSettingsState) => T): T {
  return useStore(useUserSettingsStore(), selector);
}
