import {
  type EmitEventMap,
  isRoomAdmin,
  type ListenEventMap,
  type Permission,
  WebsocketEvents,
} from '@fumblevtt/shared';
import type { PresenceState } from '@drawback/core';
import type { Server, Socket } from 'socket.io';
import type { PlayerAccessTokenPayload } from './auth/player';
import { getCurrentRole } from './auth/role';
import { boardActorOf } from './board/actor';
import { SceneHosts } from './board/scene-host';
import { RoomStore } from './store/rooms';

export type SocketData = {
  profile: PlayerAccessTokenPayload;
  sceneId?: string;
  follows?: boolean;
  viewer?: boolean;
  focusedAt?: number;
  presence?: Partial<PresenceState>;
};

type ServerEventMap = Record<string, never>;

export type SocketServer = Server<ListenEventMap, EmitEventMap, ServerEventMap, SocketData>;
export type AppSocket = Socket<ListenEventMap, EmitEventMap, ServerEventMap, SocketData>;

export const socketServerRef: { current: SocketServer | null } = { current: null };

export const LOBBY_NAMESPACE = '/lobby';

export function notifyLobby(roomId: string) {
  socketServerRef.current?.of(LOBBY_NAMESPACE).to(roomId).emit(WebsocketEvents.LOBBY_UPDATE);
}

export function disconnectLobby(roomId: string) {
  socketServerRef.current?.of(LOBBY_NAMESPACE).in(roomId).disconnectSockets(true);
}

export const noteAudience = (roomId: string, noteId: string) => `note:${roomId}:${noteId}`;

/** After characters change owner, sends the scenes again: each user's view of their links may differ now. */
export function resendCharacterLinks(roomId: string) {
  for (const host of SceneHosts.all(roomId)) {
    for (const socket of host.sockets()) {
      socket.emit(WebsocketEvents.BOARD_RESET, host.snapshotFor(boardActorOf(socket.data.profile)));
    }
  }
}

export function notifyRoomAdmins(
  roomId: string,
  event:
    | WebsocketEvents.TOKENS_UPDATE
    | WebsocketEvents.AUDIO_LIBRARY_UPDATE
    | WebsocketEvents.NOTES_UPDATE,
) {
  const server = socketServerRef.current;
  if (!server) return;
  for (const [socketId, userId] of Object.entries(RoomStore.getRoom(roomId).users)) {
    if (isRoomAdmin(getCurrentRole({ roomId, userId }))) server.to(socketId).emit(event);
  }
}

export function roomSocketIds(
  roomId: string,
  include: (userId: string, role: Permission | null) => boolean,
): string[] {
  return Object.entries(RoomStore.getRoom(roomId).users).flatMap(([socketId, userId]) =>
    include(userId, getCurrentRole({ roomId, userId })) ? [socketId] : [],
  );
}

export const playerAndAdminSocketIds = (roomId: string, playerId: string) =>
  roomSocketIds(roomId, (userId, role) => userId === playerId || isRoomAdmin(role));
