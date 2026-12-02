import { playerClient } from '@client/api/clients/player';
import { queryKeys } from '@client/api/queryKeys';
import { queryClient } from '@client/lib/queryClient';
import { type EmitEventMap, type ListenEventMap, WebsocketEvents } from '@fumblevtt/shared';
import { useEffect, useEffectEvent } from 'react';
import { Fetch, io, type Socket, WebSocket } from 'socket.io-client';

export function useLobbyUpdates(roomId: string) {
  const refreshUsers = useEffectEvent(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).users });
  });

  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket: Socket<EmitEventMap, ListenEventMap> = io(
      `${protocol}//${window.location.host}/lobby`,
      {
        path: '/socket.io/',
        transports: [WebSocket, Fetch],
        withCredentials: true,
        auth: (send) => {
          void playerClient
            .rooms({ id: roomId })
            ['lobby-ticket'].get()
            .then(({ data }) => send({ roomId, ticket: data ?? '' }))
            .catch(() => send({ roomId, ticket: '' }));
        },
      },
    );
    socket.on('connect', refreshUsers);
    socket.on('disconnect', (reason) => {
      refreshUsers();
      if (reason === 'io server disconnect') socket.connect();
    });
    socket.on(WebsocketEvents.LOBBY_UPDATE, refreshUsers);
    return () => {
      socket.disconnect();
    };
  }, [roomId]);
}
