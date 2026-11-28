import {
  type ElementActions,
  type EmitEventMap,
  isRoomAdmin,
  type LayeredElement,
  type ListenEventMap,
  parseAppLink,
  parseElementLink,
  type Permission,
  RolePermission,
  WebsocketEvents,
} from '@fumblevtt/shared';
import type { Server, Socket } from 'socket.io';
import type { PlayerAccessTokenPayload } from './auth/player';
import { getCurrentRole } from './auth/role';
import { CharacterService } from './modules/character/service';
import { PermissionService } from './modules/permission/service';
import { type ElementViewer, hideLink, isHidden, projectElementAction } from './socket-elements';
import { RoomStore } from './store/rooms';
import { SocketStore } from './store/socket';

type UserKey = { roomId: string; userId: string };

export type SocketData = {
  profile: PlayerAccessTokenPayload;
  sceneId?: string;
  pointer?: [x: number, y: number];
  follows?: boolean;
};

type ServerEventMap = Record<string, never>;

export type SocketServer = Server<ListenEventMap, EmitEventMap, ServerEventMap, SocketData>;
export type AppSocket = Socket<ListenEventMap, EmitEventMap, ServerEventMap, SocketData>;

export const socketServerRef: { current: SocketServer | null } = { current: null };

const isShown = (element: LayeredElement | undefined) =>
  !!element && !element.isDeleted && !isHidden(element);

function canSeeElementLink(
  roomId: string,
  target: { roomId: string; sceneId: string; elementId: string },
) {
  const scene = RoomStore.getRoom(roomId).scenes[target.sceneId];
  // shortcut: links into another room, or a scene not loaded yet, cannot be checked and stay.
  if (target.roomId !== roomId || !scene?.loaded) return true;
  return isShown(scene.elements[target.elementId]);
}

function canSeeLink(link: string, { roomId, userId }: UserKey, role: Permission | null): boolean {
  if (isRoomAdmin(role)) return true;
  const element = parseElementLink(link);
  if (element) return canSeeElementLink(roomId, element);
  const target = parseAppLink(link);
  if (!target || isRoomAdmin(role)) return true;
  if (target.kind === 'scene') {
    return !!role && PermissionService.get(roomId)[role][RolePermission.NavigateScenes];
  }
  if (target.kind === 'character') {
    try {
      CharacterService.access(roomId, target.id, userId);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function elementViewer(user: UserKey): ElementViewer {
  const role = getCurrentRole(user);
  return { isAdmin: isRoomAdmin(role), canSeeLink: (link) => canSeeLink(link, user, role) };
}

export function emitElementAction(
  { roomId, sceneId }: { roomId: string; sceneId: string },
  action: ElementActions,
  before: LayeredElement | undefined,
  after: LayeredElement | undefined,
  exceptSocketId?: string,
) {
  const viewers = new Map<string, ElementViewer>();
  for (const socket of SocketStore.getRoomSockets(roomId)) {
    if (socket.data.sceneId !== sceneId || socket.id === exceptSocketId) continue;
    const { userId } = socket.data.profile;
    const viewer = viewers.get(userId) ?? elementViewer({ roomId, userId });
    viewers.set(userId, viewer);
    const projected = projectElementAction(action, before, after, viewer);
    if (projected) socket.emit(WebsocketEvents.ELEMENTS, projected);
  }
  if (isShown(before) !== isShown(after)) emitLinksTo({ roomId, sceneId }, action[1], viewers);
}

/** Links to an element that was hidden, shown or deleted now lead somewhere, or nowhere, for players. */
function emitLinksTo(
  { roomId, sceneId }: { roomId: string; sceneId: string },
  elementId: string,
  viewers: Map<string, ElementViewer>,
) {
  const elements = Object.values(RoomStore.getRoom(roomId).scenes[sceneId]?.elements ?? {});
  const linking = elements.filter(
    (element) => !isHidden(element) && parseElementLink(element.link)?.elementId === elementId,
  );
  if (!linking.length) return;
  for (const socket of SocketStore.getRoomSockets(roomId)) {
    if (socket.data.sceneId !== sceneId) continue;
    const { userId } = socket.data.profile;
    const viewer = viewers.get(userId) ?? elementViewer({ roomId, userId });
    if (viewer.isAdmin) continue;
    for (const element of linking) {
      const update: ElementActions = ['update', element.id, { link: element.link }];
      socket.emit(WebsocketEvents.ELEMENTS, hideLink(update, viewer.canSeeLink));
    }
  }
}

export const noteAudience = (roomId: string, noteId: string) => `note:${roomId}:${noteId}`;

/** After characters change owner, sends their links again: each user's view of them may differ now. */
export function resendCharacterLinks(roomId: string) {
  for (const [sceneId, scene] of Object.entries(RoomStore.getRoom(roomId).scenes)) {
    for (const element of Object.values(scene.elements)) {
      if (element.isDeleted || parseAppLink(element.link)?.kind !== 'character') continue;
      const action: ElementActions = ['update', element.id, { link: element.link }];
      emitElementAction({ roomId, sceneId }, action, element, element);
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
