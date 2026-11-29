import { type EmitEventMap, type ListenEventMap, WebsocketEvents } from '@fumblevtt/shared';
import { playerProfileQueryOptions } from '@client/api/player/useProfile';
import { queryKeys } from '@client/api/queryKeys';
import { queryClient } from '@client/lib/queryClient';
import { useEffect } from 'react';
import type { Socket } from 'socket.io-client';

export function useUserEventHandler(
  id: string,
  socket: Socket<EmitEventMap, ListenEventMap> | null,
) {
  useEffect(() => {
    if (!socket) return;

    const onUserUpdate = async () => {
      const meKey = playerProfileQueryOptions(id).queryKey;
      const before = queryClient.getQueryData(meKey)?.permission;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.room(id).users }),
        queryClient.invalidateQueries({ queryKey: meKey }),
        queryClient.invalidateQueries({ queryKey: queryKeys.room(id).characters }),
      ]);
      // The snapshot is filtered by role, e.g. the GM layer.
      const after = queryClient.getQueryData(meKey)?.permission;
      if (before && after && before !== after) {
        await queryClient.invalidateQueries({ queryKey: queryKeys.room(id).snapshot });
      }
    };
    // The snapshot shows scene links only to roles that may navigate scenes.
    const onPermissionsUpdate = () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.room(id).permissions }),
        queryClient.invalidateQueries({ queryKey: queryKeys.room(id).snapshot }),
      ]);

    socket.on(WebsocketEvents.USER_UPDATE, onUserUpdate);
    socket.on(WebsocketEvents.PERMISSIONS_UPDATE, onPermissionsUpdate);
    return () => {
      socket.off(WebsocketEvents.USER_UPDATE, onUserUpdate);
      socket.off(WebsocketEvents.PERMISSIONS_UPDATE, onPermissionsUpdate);
    };
  }, [id, socket]);
}
