import { TAB_ID } from '@client/utils/tabId';
import { type EmitEventMap, type ListenEventMap, WebsocketEvents } from '@fumblevtt/shared';
import { queryClient } from '@client/lib/queryClient';
import { useNavigate } from '@tanstack/react-router';
import React, {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import type { Socket } from 'socket.io-client';
import { Fetch, io, WebSocket } from 'socket.io-client';
import { refreshPlayerSession } from '../clients/player';
import { queryKeys } from '../queryKeys';
import { useRoomEventHandlers } from './useRoomEventHandlers';
import { useSceneEventHandlers } from './useSceneEventHandlers';
import { useUserEventHandler } from './useUserEventHandler';

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting';

export type RoomSocketContextType = {
  socket: Socket<EmitEventMap, ListenEventMap> | null;
  isReady: boolean;
  status: ConnectionStatus;
  /** Increments on every (re)join, so live state can be fetched again. */
  joinCount: number;
  sceneId: string | null;
  choosesScene: boolean;
};

export interface RoomSocketProviderProps {
  id: string;
  sceneId?: string | null;
  viewer?: boolean;
  onSceneChange?: (sceneId: string | null) => void;
  children?: ReactNode | ((props: RoomSocketContextType) => ReactNode);
}

const RoomSocketContext = createContext<RoomSocketContextType | null>(null);

const RETRY_DELAY = 2000;

export const RoomSocketProvider: React.FC<RoomSocketProviderProps> = ({
  id,
  sceneId,
  viewer = false,
  onSceneChange,
  children,
}) => {
  const [socket, setSocket] = useState<Socket<EmitEventMap, ListenEventMap> | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [joinCount, setJoinCount] = useState(0);
  const [joinedSceneId, setJoinedSceneId] = useState<string | null>(null);
  const handshake = useEffectEvent(() =>
    sceneId === undefined
      ? { roomId: id, tabId: TAB_ID }
      : { roomId: id, sceneId, viewer, tabId: TAB_ID },
  );
  const sceneChanged = useEffectEvent((next: string | null) => {
    setJoinedSceneId(next);
    if (sceneId !== undefined && next !== sceneId) onSceneChange?.(next);
  });
  const switchScene = useEffectEvent((target: string) => {
    // A reconnecting socket asks for the scene when it joins again.
    if (!socket?.connected || target === joinedSceneId) return;
    // Only a refusal sends the address back: a later switch may already be on its way.
    socket.emit(WebsocketEvents.SCENE_SWITCH, target, (switched) => {
      if (switched) setJoinedSceneId(target);
      else sceneChanged(joinedSceneId);
    });
  });
  const navigate = useNavigate();
  const toJoinPage = useEffectEvent(() => {
    void navigate({ to: '/room/$id/join', params: { id } });
  });
  const refetchRoom = useEffectEvent(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.room(id).all });
  });
  const refetchOwnStatus = useEffectEvent(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.room(id).users });
    void queryClient.invalidateQueries({ queryKey: queryKeys.room(id).me });
  });

  useLayoutEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket: Socket<EmitEventMap, ListenEventMap> = io(
      `${protocol}//${window.location.host}`,
      {
        autoConnect: false,
        path: `/socket.io/`,
        transports: [WebSocket, Fetch],
        withCredentials: true,
        auth: (send) => send(handshake()),
        reconnection: true,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 10_000,
      },
    );
    let disposed = false;
    let joins = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const retryConnection = () => {
      if (!disposed) retry = setTimeout(() => socket.connect(), RETRY_DELAY);
    };

    // A reconnected socket is a new one on the server: it has to join the room again.
    socket.on('connect', () => {
      socket.emit(WebsocketEvents.ROOM_JOIN, (joined) => {
        if (disposed) return;
        joins += 1;
        sceneChanged(joined);
        setSocket(socket);
        setStatus('connected');
        setJoinCount(joins);
        // Changes made while disconnected were not received.
        if (joins > 1) refetchRoom();
        else refetchOwnStatus();
      });
    });

    socket.on(WebsocketEvents.SCENE_MOVED, ({ sceneId: moved }) => {
      if (!disposed) sceneChanged(moved);
    });

    socket.on('disconnect', (reason) => {
      if (disposed) return;
      // Logged out or removed: socket.io does not reconnect after this.
      if (reason === 'io server disconnect') {
        toJoinPage();
        return;
      }
      setStatus('reconnecting');
    });

    socket.on('connect_error', () => {
      if (disposed) return;
      setStatus((current) => (current === 'connecting' ? 'connecting' : 'reconnecting'));
      if (socket.active) return;
      // Refused by the server, e.g. as the access token expired: renew the session and retry.
      void refreshPlayerSession(id).then(
        (renewed) => {
          if (disposed) return;
          if (!renewed) {
            toJoinPage();
            return;
          }
          retryConnection();
        },
        (error: unknown) => {
          console.error('Failed to refresh player session', error);
          retryConnection();
        },
      );
    });

    const onFocus = () => {
      if (socket.connected) socket.emit(WebsocketEvents.SCENE_FOCUS);
    };
    window.addEventListener('focus', onFocus);

    socket.connect();

    return () => {
      disposed = true;
      window.removeEventListener('focus', onFocus);
      clearTimeout(retry);
      socket.offAny();
      socket.removeAllListeners();
      socket.disconnect();
      setSocket(null);
      setStatus('connecting');
    };
  }, [id]);

  useEffect(() => {
    if (sceneId) switchScene(sceneId);
  }, [sceneId]);

  useRoomEventHandlers(id, socket);
  useSceneEventHandlers(id, socket);
  useUserEventHandler(id, socket);

  const value = useMemo<RoomSocketContextType>(
    () => ({
      socket,
      isReady: !!socket,
      status,
      joinCount,
      sceneId: joinedSceneId,
      choosesScene: sceneId !== undefined,
    }),
    [socket, status, joinCount, joinedSceneId, sceneId],
  );

  return (
    <RoomSocketContext.Provider value={value}>
      {typeof children === 'function' ? children(value) : children}
    </RoomSocketContext.Provider>
  );
};

export function useRoomSocket() {
  const context = useContext(RoomSocketContext);
  if (!context?.socket) throw new Error('Room socket is not ready');
  return { ...context, socket: context.socket };
}
