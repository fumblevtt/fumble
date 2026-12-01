import { boardActorJson, RolePermission, WebsocketEvents } from '@fumblevtt/shared';
import type { InteractionPreviewEvent, PresenceState } from '@drawback/core';
import { PermissionService } from '@server/modules/permission/service';
import { TokenService } from '@server/modules/token/service';
import { SocketStore } from '@server/store/socket';
import type { AppSocket, SocketServer } from '@server/socket-server';
import { boardActorOf } from './actor';
import { hideLinks } from './links';
import { SceneHosts } from './scene-host';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isPreview = (value: unknown): value is InteractionPreviewEvent =>
  isObject(value) &&
  typeof value.previewId === 'string' &&
  typeof value.kind === 'string' &&
  typeof value.done === 'boolean' &&
  isObject(value.patches) &&
  Array.isArray(value.creations);

const PRESENCE_FIELDS = ['name', 'color', 'cursor', 'laser'] as const;
const POINTER_FIELDS: ReadonlySet<string> = new Set(['cursor', 'laser']);

const ownSocketIds = (roomId: string, userId: string) =>
  SocketStore.getSockets({ userId, roomId }).map((socket) => socket.id);

function presenceOf(value: unknown, canPoint: boolean): Partial<PresenceState> | null {
  if (!isObject(value)) return null;
  const entries = PRESENCE_FIELDS.filter(
    (field) => field in value && (canPoint || !POINTER_FIELDS.has(field)),
  ).map((field) => [field, value[field]]);
  return entries.length > 0 ? (Object.fromEntries(entries) as Partial<PresenceState>) : null;
}

const guard =
  <A extends unknown[]>(handler: (...args: A) => unknown) =>
  async (...args: A) => {
    try {
      await handler(...args);
    } catch (error) {
      console.error('Board handler failed', error);
    }
  };

export function leaveBoard(socket: AppSocket, sceneId: string) {
  const { roomId, userId } = socket.data.profile;
  socket.data.presence = undefined;
  socket
    .to(sceneId)
    .except(ownSocketIds(roomId, userId))
    .emit(WebsocketEvents.BOARD_PRESENCE, { peerId: socket.id, userId, state: null });
  SceneHosts.release(roomId, sceneId);
}

export function registerBoardHandlers(server: SocketServer, socket: AppSocket) {
  const { profile } = socket.data;
  const { roomId, userId } = profile;
  const currentHost = () => {
    const sceneId = socket.data.sceneId;
    return sceneId ? SceneHosts.loaded(roomId, sceneId) : undefined;
  };

  socket.on(
    WebsocketEvents.BOARD_CHANGES,
    guard(async (changeSet, ack) => {
      await TokenService.settled(roomId);
      const host = currentHost();
      if (!host) return ack?.({ ok: false, reason: 'No scene' });
      ack?.(host.apply(changeSet, socket, boardActorOf(profile)));
    }),
  );

  socket.on(
    WebsocketEvents.BOARD_PREVIEW,
    guard((preview) => {
      const host = currentHost();
      if (!host || !isPreview(preview)) return;
      for (const other of host.sockets()) {
        if (other.id === socket.id) continue;
        const actor = boardActorOf(other.data.profile);
        const projected = host.editor.interactions.project(preview, boardActorJson(actor), {
          transform: hideLinks(roomId, actor),
        });
        if (projected)
          other.emit(WebsocketEvents.BOARD_PREVIEW, { peerId: socket.id, preview: projected });
      }
    }),
  );

  socket.on(
    WebsocketEvents.BOARD_PRESENCE,
    guard((presence) => {
      const sceneId = socket.data.sceneId;
      if (!sceneId || socket.data.viewer) return;
      const state = presenceOf(
        presence,
        PermissionService.can(profile, RolePermission.ShowPointer),
      );
      if (!state) return;
      socket.data.presence = { ...socket.data.presence, ...state };
      socket
        .to(sceneId)
        .except(ownSocketIds(roomId, userId))
        .emit(WebsocketEvents.BOARD_PRESENCE, { peerId: socket.id, userId, state });
    }),
  );

  socket.on(
    WebsocketEvents.BOARD_PING,
    guard((point) => {
      const sceneId = socket.data.sceneId;
      if (!sceneId || !PermissionService.can(profile, RolePermission.Ping)) return;
      if (!Array.isArray(point)) return;
      const [x, y] = point;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      server.to(sceneId).except(socket.id).emit(WebsocketEvents.BOARD_PING, [userId, x, y]);
    }),
  );

  socket.on(
    WebsocketEvents.BOARD_RESYNC,
    guard(async (callback) => {
      await TokenService.settled(roomId);
      const host = currentHost();
      callback?.(host ? host.snapshotFor(boardActorOf(profile)) : null);
      for (const other of host?.sockets() ?? []) {
        if (other.data.profile.userId === userId || !other.data.presence) continue;
        const { laser: _laser, ...cached } = other.data.presence;
        const state = presenceOf(
          cached,
          PermissionService.can(other.data.profile, RolePermission.ShowPointer),
        );
        if (!state) continue;
        socket.emit(WebsocketEvents.BOARD_PRESENCE, {
          peerId: other.id,
          userId: other.data.profile.userId,
          state,
        });
      }
    }),
  );
}
