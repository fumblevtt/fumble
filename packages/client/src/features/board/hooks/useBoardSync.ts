import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { WebsocketEvents } from '@fumblevtt/shared';
import { useEffect, useMemo } from 'react';
import { createBoardSync } from '../utils/boardSync';

export type BoardSync = ReturnType<typeof createBoardSync>;

export function useBoardSync(): BoardSync {
  const { socket } = useRoomSocket();
  const boardSync = useMemo(
    () =>
      createBoardSync({
        sendElement: (action) => socket.emit(WebsocketEvents.ELEMENTS, action),
        // Not volatile: those are dropped while the socket is still writing a drag's changes.
        sendPointer: (pointer) => {
          if (socket.connected) socket.emit(WebsocketEvents.POINTER, pointer);
        },
      }),
    [socket],
  );
  useEffect(
    () => () => {
      boardSync.flush();
      boardSync.dispose();
    },
    [boardSync],
  );
  return boardSync;
}
