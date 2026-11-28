import { useRolePermissions } from '@client/api/permissions';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { useRoomUsers } from '@client/api/room/useRoomUsers';
import { useRoomId } from '@client/components/Room/RoomContext';
import { userAvatarProps, userCssColor } from '@client/utils/userAppearance';
import type { Collaborator, ExcalidrawImperativeAPI, SocketId } from '@excalidraw/excalidraw/types';
import type { PlayerDTO } from '@server/modules/player/model';
import {
  displayName,
  normalizeCoords,
  type Permission,
  ROLE_PERMISSION_DEFAULTS,
  RolePermission,
  WebsocketEvents,
} from '@fumblevtt/shared';
import { Avatar, makeStyles, tokens } from '@fluentui/react-components';
import { Cursor20Filled } from '@fluentui/react-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SYNC_INTERVAL } from '../utils/boardSync';

const useStyles = makeStyles({
  overlay: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    zIndex: 3,
    overflow: 'hidden',
  },
  pointer: {
    position: 'absolute',
    transitionProperty: 'left, top',
    transitionDuration: `${SYNC_INTERVAL}ms`,
    transitionTimingFunction: 'linear',
  },
  label: {
    position: 'absolute',
    left: '12px',
    top: '-14px',
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    lineHeight: '1',
    whiteSpace: 'nowrap',
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightSemibold,
    fontFamily: tokens.fontFamilyBase,
  },
});

export interface UserPointersProps {
  api: ExcalidrawImperativeAPI | null;
}

export function UserPointers({ api }: UserPointersProps) {
  const { socket, joinCount } = useRoomSocket();
  const classes = useStyles();

  const roomId = useRoomId();

  const [userPointers, setUserPointers] = useState<
    Record<string, { id: string; x: number; y: number }>
  >({});

  const { data: users } = useRoomUsers(roomId);
  const { data: profile } = usePlayerProfile(roomId);
  const { data: permissions } = useRolePermissions(roomId);
  const overlayRef = useRef<HTMLDivElement>(null);

  const idUserMap = useMemo(
    () =>
      Object.fromEntries(users?.map((user) => [user.id, user]) ?? []) as Record<string, PlayerDTO>,
    [users],
  );

  useEffect(() => {
    if (!socket.active) return;

    // Others' laser trails are drawn by Excalidraw as collaborators without a cursor or username.
    const lasers = new Map<SocketId, Collaborator>();
    const pointerColor = (id: string) => {
      const cursor = overlayRef.current?.querySelector(`[data-pointer="${CSS.escape(id)}"] svg`);
      return cursor ? getComputedStyle(cursor).color : undefined;
    };
    const showLaser = (id: string, x: number, y: number, drawing: boolean) => {
      const key = id as SocketId;
      // Once more after drawing ends, so the trail fades out.
      if (!api || (!drawing && lasers.get(key)?.button !== 'down')) return;
      lasers.set(key, {
        id,
        button: drawing ? 'down' : 'up',
        pointer: { x, y, tool: 'laser', renderCursor: false, laserColor: pointerColor(id) },
      });
      api.updateScene({ collaborators: new Map(lasers) });
    };
    const forgetLaser = (id: string) => {
      if (lasers.delete(id as SocketId)) api?.updateScene({ collaborators: new Map(lasers) });
    };

    const onSceneLeave = ({ userId }: { sceneId: string; userId: string }) => {
      forgetLaser(userId);
      setUserPointers((prev) => {
        const copy = { ...prev };
        delete copy[userId];
        return copy;
      });
    };

    const onPointer = ([id, x, y, laser]: [string, number, number, (0 | 1)?]) => {
      showLaser(id, x, y, laser === 1);
      setUserPointers((prev) => ({
        ...prev,
        [id]: { id, ...normalizeCoords(x, y, api?.getAppState()) },
      }));
    };

    const onDisconnect = () => setUserPointers({});

    socket.on('disconnect', onDisconnect);
    socket.on(WebsocketEvents.POINTER, onPointer);
    socket.on(WebsocketEvents.SCENE_LEAVE, onSceneLeave);

    // A pointer that moved meanwhile is newer, and stays.
    socket.emit(WebsocketEvents.POINTERS, (pointers) => {
      setUserPointers((prev) => {
        const next = { ...prev };
        for (const [id, x, y] of pointers) {
          next[id] ??= { id, ...normalizeCoords(x, y, api?.getAppState()) };
        }
        return next;
      });
    });
    return () => {
      socket.off('disconnect', onDisconnect);
      socket.off(WebsocketEvents.POINTER, onPointer);
      socket.off(WebsocketEvents.SCENE_LEAVE, onSceneLeave);
      if (lasers.size > 0) api?.updateScene({ collaborators: new Map() });
    };
  }, [api, socket]);

  // Pointers the server held back (role not allowed to show them) or missed while disconnected.
  useEffect(() => {
    if (!socket.active || !permissions) return;
    socket.emit(WebsocketEvents.POINTERS, (pointers) => {
      setUserPointers((prev) => {
        const next = { ...prev };
        for (const [id, x, y] of pointers) {
          next[id] = { id, ...normalizeCoords(x, y, api?.getAppState()) };
        }
        return next;
      });
    });
  }, [permissions, socket, api, idUserMap, joinCount]);

  const showsPointer = (userId: string) => {
    // The own pointer arrives from the user's other tabs.
    if (userId === profile?.id) return false;
    const role = idUserMap[userId]?.permission as Permission | undefined;
    return !role || (permissions ?? ROLE_PERMISSION_DEFAULTS)[role][RolePermission.ShowPointer];
  };

  return (
    <div
      ref={overlayRef}
      className={classes.overlay}
    >
      {Object.values(userPointers)
        .filter((p) => showsPointer(p.id))
        .map((p) => {
          const user = idUserMap[p.id];
          return (
            <div
              key={p.id}
              data-pointer={p.id}
              className={classes.pointer}
              style={{ left: p.x - 6, top: p.y - 2 }}
            >
              <Cursor20Filled
                style={{ color: userCssColor(user ?? { name: '' }), backgroundClip: 'text' }}
              />
              {user ? (
                <div className={classes.label}>
                  <Avatar
                    {...userAvatarProps(user)}
                    size={16}
                    aria-hidden
                  />
                  {displayName(user)}
                </div>
              ) : null}
            </div>
          );
        })}
    </div>
  );
}
