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

    const onPresence = ({ userId, sceneId }: ScenePresence) => {
      queryClient.setQueryData(roomUsersQueryOptions(id).queryKey, (prev = []) => {
        const index = prev.findIndex((u) => u.id === userId);
        if (index === -1) return prev;
        return prev.with(index, { ...prev[index], currentSceneId: sceneId });
      });
    };
    const onSceneActivate = ({ sceneId }: { sceneId: string }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.room(id).detail });
      queryClient.setQueryData(roomUsersQueryOptions(id).queryKey, (prev = []) =>
        prev.map((user) => ({ ...user, sceneId, activeSceneId: sceneId })),
      );
    };

    socket.on(WebsocketEvents.SCENE_PRESENCE, onPresence);
    socket.on(WebsocketEvents.SCENE_ACTIVATE, onSceneActivate);
    return () => {
      socket.off(WebsocketEvents.SCENE_PRESENCE, onPresence);
      socket.off(WebsocketEvents.SCENE_ACTIVATE, onSceneActivate);
    };
  }, [id, socket]);
}
