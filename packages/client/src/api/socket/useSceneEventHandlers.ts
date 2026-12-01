import {
  type EmitEventMap,
  type ListenEventMap,
  type ScenePresence,
  WebsocketEvents,
} from '@fumblevtt/shared';
import { queryKeys } from '@client/api/queryKeys';
import { roomUsersQueryOptions } from '@client/api/room/useRoomUsers';
import { queryClient } from '@client/lib/queryClient';
import { useEffect } from 'react';
import type { Socket } from 'socket.io-client';

export function useSceneEventHandlers(
  id: string,
  socket: Socket<EmitEventMap, ListenEventMap> | null,
) {
  useEffect(() => {
    if (!socket) return;

    const onPresence = ({ userId, sceneIds, focusedSceneId }: ScenePresence) => {
      queryClient.setQueryData(roomUsersQueryOptions(id).queryKey, (prev = []) => {
        const index = prev.findIndex((u) => u.id === userId);
        if (index === -1) return prev;
        return prev.with(index, { ...prev[index], sceneIds, focusedSceneId });
      });
    };
    const onSceneActivate = () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.room(id).detail });
      void queryClient.invalidateQueries({ queryKey: roomUsersQueryOptions(id).queryKey });
    };

    socket.on(WebsocketEvents.SCENE_PRESENCE, onPresence);
    socket.on(WebsocketEvents.SCENE_ACTIVATE, onSceneActivate);
    return () => {
      socket.off(WebsocketEvents.SCENE_PRESENCE, onPresence);
      socket.off(WebsocketEvents.SCENE_ACTIVATE, onSceneActivate);
    };
  }, [id, socket]);
}
