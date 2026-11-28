import type { PlayerDTO } from '@server/modules/player/model';
import { useCan } from '@client/api/permissions';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { useRoomUsers } from '@client/api/room/useRoomUsers';
import { useRoomId } from '@client/components/Room/RoomContext';
import { userCssColor } from '@client/utils/userAppearance';
import { type ExcalidrawImperativeAPI, type ExcalidrawProps } from '@excalidraw/excalidraw/types';
import { distance, normalizeCoords, RolePermission, WebsocketEvents } from '@fumblevtt/shared';
import { makeStyles } from '@fluentui/react-components';
import { useEffect, useMemo, useRef, useState } from 'react';

export interface UserPingsProps {
  api: ExcalidrawImperativeAPI | null;
}

const useStyles = makeStyles({
  overlay: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    zIndex: 3,
    overflow: 'hidden',
  },
  ping: {
    position: 'absolute',
    width: 0,
    height: 0,
    borderRadius: '50%',
    backgroundColor: 'rgba(0, 120, 212, 0.5)',
    animation: 'ping 1s ease-out',
    animationIterationCount: '1',
    animationDuration: '1s',
    animationName: {
      from: {
        width: '0px',
        height: '0px',
        opacity: 1,
      },
      to: {
        width: '100px',
        height: '100px',
        marginLeft: '-50px',
        marginTop: '-50px',
        opacity: 0,
      },
    },
  },
});

type Ping = { id: number; x: number; y: number; userId?: string };

export function UserPings({ api }: UserPingsProps) {
  const { socket } = useRoomSocket();
  const classes = useStyles();

  const pointerLongpress = useRef<number | null>(null);
  const [pingPositions, setPingPositions] = useState<Ping[]>([]);
  const nextPingId = useRef(0);

  const roomId = useRoomId();
  const canPing = useCan(roomId)(RolePermission.Ping);
  const { data: users } = useRoomUsers(roomId);
  const { data: me } = usePlayerProfile(roomId);

  const idUserMap = useMemo(
    () =>
      Object.fromEntries(users?.map((user) => [user.id, user]) ?? []) as Record<string, PlayerDTO>,
    [users],
  );

  useEffect(() => {
    const clearLongpress = () => {
      if (pointerLongpress.current !== null) clearTimeout(pointerLongpress.current);
      pointerLongpress.current = null;
    };

    const onPointerDown: ExcalidrawProps['onPointerDown'] = (tool, state) => {
      if (tool.type !== 'selection' && tool.type !== 'hand') return;
      if (!canPing) return;

      clearLongpress();
      pointerLongpress.current = window.setTimeout(() => {
        if (
          state.drag.hasOccurred ||
          distance(state.origin.x, state.origin.y, state.lastCoords.x, state.lastCoords.y) > 2
        )
          return;
        socket.emit(WebsocketEvents.PING, [state.origin.x, state.origin.y]);
        const { x, y } = normalizeCoords(state.origin.x, state.origin.y, api?.getAppState());
        setPingPositions((prev) => [...prev, { id: nextPingId.current++, x, y }]);
      }, 300);
    };

    const onPointerUp: ExcalidrawProps['onPointerUp'] = (tool) => {
      if (tool.type !== 'selection' && tool.type !== 'hand') return;
      clearLongpress();
    };

    const offPointerDown = canPing ? api?.onPointerDown(onPointerDown) : undefined;
    const offPointerUp = canPing ? api?.onPointerUp(onPointerUp) : undefined;

    const onPing = ([id, x, y]: [string, number, number]) => {
      setPingPositions((prev) => [
        ...prev,
        { id: nextPingId.current++, ...normalizeCoords(x, y, api?.getAppState()), userId: id },
      ]);
    };
    socket.on(WebsocketEvents.PING, onPing);

    return () => {
      clearLongpress();
      offPointerDown?.();
      offPointerUp?.();
      socket.off(WebsocketEvents.PING, onPing);
    };
  }, [api, canPing, socket]);

  return (
    <div className={classes.overlay}>
      {pingPositions.map((p) => {
        const user = p.userId ? idUserMap[p.userId] : me;
        return (
          <div
            key={p.id}
            className={classes.ping}
            style={{
              backgroundColor: `color-mix(in srgb, ${userCssColor(user ?? { name: '' })} 50%, transparent)`,
              left: `${p.x}px`,
              top: `${p.y}px`,
            }}
            onAnimationEnd={() => {
              setPingPositions((prev) => prev.filter((ping) => ping.id !== p.id));
            }}
          />
        );
      })}
    </div>
  );
}
