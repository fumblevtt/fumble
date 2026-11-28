import { createContext, type ReactNode, use, useMemo } from 'react';
import { uuidV4Pattern } from '@client/utils/uuid';

/** Doubles as the key the store is kept under. */
export type RoomStoreFactory<T> = (roomId: string) => T;

type RoomContextValue = {
  roomId: string;
  stores: Map<RoomStoreFactory<unknown>, unknown>;
};

const RoomContext = createContext<RoomContextValue | null>(null);

export interface RoomProviderProps {
  roomId: string;
  children?: ReactNode;
}

/** A different room gets new stores, so no state carries over between rooms. */
export function RoomProvider({ roomId, children }: RoomProviderProps) {
  if (!uuidV4Pattern.test(roomId)) {
    throw new Error('Invalid roomId: must be a valid UUIDv4');
  }
  const value = useMemo<RoomContextValue>(() => ({ roomId, stores: new Map() }), [roomId]);
  return <RoomContext value={value}>{children}</RoomContext>;
}

function useRoomContext(): RoomContextValue {
  const room = use(RoomContext);
  if (!room) throw new Error('Room hooks must be used within a RoomProvider');
  return room;
}

export function useRoomId(): string {
  return useRoomContext().roomId;
}

export function useRoomStore<T>(create: RoomStoreFactory<T>): T {
  const { roomId, stores } = useRoomContext();
  if (!stores.has(create)) stores.set(create, create(roomId));
  return stores.get(create) as T;
}
