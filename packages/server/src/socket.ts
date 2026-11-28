import {
  type AudioAction,
  type ElementActions,
  type EmitEventMap,
  type ListenEventMap,
  isRoomAdmin,
  RolePermission,
  type SceneSettings,
  WebsocketEvents,
} from '@fumblevtt/shared';
import { Server as Engine } from '@socket.io/bun-engine';
import { Server } from 'socket.io';
import { accessCookieName, PlayerAuthentication } from '@server/auth/player';
import { getCurrentRole } from '@server/auth/role';
import { PermissionService } from './modules/permission/service';
import { RoomService } from './modules/room/service';
import { PlayerService } from './modules/player/service';
import { SceneService } from './modules/scene/service';
import { t } from 'elysia';
import { TypeCompiler } from 'elysia/type-system';
import { normalizeGridStep, RoomStore } from './store/rooms';
import { SocketStore } from './store/socket';
import { NoteStore } from './store/notes';
import { CookieMap } from 'bun';
import { authorizeElementAction, hideLink } from './socket-elements';
import { TokenService } from './modules/token/service';
import { AudioModel } from './modules/audio/model';
import { AudioService } from './modules/audio/service';
import {
  type AppSocket,
  elementViewer,
  emitElementAction,
  noteAudience,
  type SocketServer,
  socketServerRef,
} from './socket-server';
import { isSameOriginRequest } from './socket-origin';
import { projectTokenAction } from './socket-tokens';
import { registerCharacterHandlers } from './modules/character/socket';
import { registerChatHandlers } from './modules/chat/socket';

export { socketServerRef };

export const engine = new Engine({
  path: '/socket.io/',
  maxHttpBufferSize: 1e7,
  // Same-origin requests need no CORS headers; cross-origin polling is denied.
  cors: { origin: [] },
  allowRequest: async (request) => {
    if (!isSameOriginRequest(request)) throw new Error('Origin not allowed');
  },
});

export function initSocketServer(): SocketServer {
  const server = new Server<ListenEventMap, EmitEventMap>();
  server.bind(engine);
  registerSocketHandlers(server);
  socketServerRef.current = server;
  return server;
}

export async function leaveScene(server: SocketServer, socket: AppSocket): Promise<void> {
  const { sceneId, profile } = socket.data;
  if (!sceneId) return;
  const { roomId, userId } = profile;

  await socket.leave(sceneId);
  RoomStore.leaveScene({ roomId, sceneId, socketId: socket.id });
  socket.data.sceneId = undefined;
  socket.data.pointer = undefined;

  // The user may still show the scene in another tab.
  if (SocketStore.isInScene({ roomId, userId, sceneId })) return;
  server.to(roomId).emit(WebsocketEvents.SCENE_LEAVE, { userId, sceneId });
}

export async function joinScene(
  server: SocketServer,
  socket: AppSocket,
  sceneId: string,
  { moved = false }: { moved?: boolean } = {},
): Promise<void> {
  const { roomId, userId } = socket.data.profile;

  // Changes to a scene that is not loaded would overwrite its file.
  await RoomStore.loadScene({ roomId, sceneId });
  await leaveScene(server, socket);

  await socket.join(sceneId);
  socket.data.sceneId = sceneId;
  RoomStore.joinScene({ roomId, sceneId, socketId: socket.id, userId });
  AudioService.followScenes(roomId, sceneId);

  server.to(roomId).emit(WebsocketEvents.SCENE_JOIN, { sceneId, userId });
  if (moved) socket.emit(WebsocketEvents.SCENE_MOVED, { sceneId });
}

async function stopEditingNotes(socket: AppSocket) {
  const { roomId } = socket.data.profile;
  for (const room of socket.rooms) {
    if (!room.startsWith(noteAudience(roomId, ''))) continue;
    await socket.leave(room);
  }
  NoteStore.closeAll(roomId, socket.id);
}

export async function applyRoleChange({
  roomId,
  userId,
}: {
  roomId: string;
  userId: string;
}): Promise<void> {
  const role = getCurrentRole({ userId, roomId });
  for (const socket of SocketStore.getSockets({ roomId, userId })) {
    if (!isRoomAdmin(role)) await stopEditingNotes(socket);
  }
}

const noteId = t.String({ minLength: 1, maxLength: 64 });
const noteVersion = t.Integer({ minimum: 0 });
const notePush = TypeCompiler.Compile(
  t.Object({
    noteId,
    version: noteVersion,
    updates: t.Array(t.Object({ clientID: t.String({ maxLength: 64 }), changes: t.Unknown() }), {
      maxItems: 1000,
    }),
  }),
);
const notePull = TypeCompiler.Compile(t.Object({ noteId, version: noteVersion }));

const handshakeAuth = TypeCompiler.Compile(
  t.Object({
    roomId: t.String({ maxLength: 64 }),
    sceneId: t.Optional(t.Union([t.String({ maxLength: 64 }), t.Null()])),
  }),
);

function parseHandshake(socket: AppSocket) {
  const auth: unknown = socket.handshake.auth;
  return handshakeAuth.Check(auth) ? auth : null;
}

function sceneExists({ roomId, sceneId }: { roomId: string; sceneId: string }) {
  return SceneService.getEntityById({ roomId, sceneId }) !== null;
}

/** Errors thrown in socket.io listeners are uncaught and would end the process. */
const guard =
  <A extends unknown[]>(handler: (...args: A) => unknown) =>
  async (...args: A) => {
    try {
      await handler(...args);
    } catch (error) {
      console.error('Socket handler failed', error);
    }
  };

export function registerSocketHandlers(server: SocketServer): void {
  server.use(async (socket, next) => {
    try {
      const handshake = parseHandshake(socket);
      const cookie = socket.handshake.headers.cookie;
      if (!handshake || !cookie) return next(new Error('Authentication failed'));
      const token = new CookieMap(cookie).get(accessCookieName(handshake.roomId));
      const profile = await PlayerAuthentication.authenticateRoom(token, handshake.roomId);
      if (!profile) return next(new Error('Authentication failed'));

      socket.data.profile = profile;
      next();
    } catch {
      next(new Error('Authentication failed'));
    }
  });

  server.on('connection', (socket: AppSocket) => {
    const { profile } = socket.data;
    const { roomId, userId } = profile;
    const isAdmin = () => isRoomAdmin(getCurrentRole(profile));

    SocketStore.addSocket(profile, socket);
    registerChatHandlers(server, socket);
    registerCharacterHandlers(socket);

    socket.on(
      'disconnecting',
      guard(async () => {
        const wasLast = SocketStore.removeSocket(profile, socket);
        RoomStore.leaveRoom({ roomId, socketId: socket.id });
        if (wasLast) server.to(roomId).except(socket.id).emit(WebsocketEvents.ROOM_LEAVE, userId);

        await leaveScene(server, socket);
        AudioService.followScenes(roomId);
        await socket.leave(roomId);
        NoteStore.closeAll(roomId, socket.id);
      }),
    );

    socket.on(
      WebsocketEvents.ROOM_JOIN,
      guard(async (callback) => {
        const user = PlayerService.get(profile);
        if (!user) {
          socket.disconnect();
          return;
        }

        await socket.join(roomId);

        RoomStore.joinRoom({ roomId, socketId: socket.id, userId });
        server.to(roomId).except(socket.id).emit(WebsocketEvents.ROOM_JOIN, userId);

        const requested = parseHandshake(socket)?.sceneId;
        const ownScene = isAdmin() && requested !== undefined;
        socket.data.follows = !ownScene;
        if (ownScene && requested === null) return callback?.(null);

        const sceneId =
          (ownScene && requested && sceneExists({ roomId, sceneId: requested }) && requested) ||
          user.sceneId ||
          RoomService.getById(roomId).activeSceneId;
        await joinScene(server, socket, sceneId);

        callback?.(sceneId);
      }),
    );

    socket.on(
      WebsocketEvents.SCENE_SWITCH,
      guard(async (sceneId, callback) => {
        const allowed =
          typeof sceneId === 'string' && isAdmin() && sceneExists({ roomId, sceneId });
        if (!allowed) return callback?.(false);

        socket.data.follows = false;
        await joinScene(server, socket, sceneId);
        PlayerService.setSceneId({ roomId, userId, sceneId });
        callback?.(true);
      }),
    );

    socket.on(
      WebsocketEvents.ELEMENTS,
      guard(async (update: ElementActions) => {
        const sceneId = socket.data.sceneId;
        if (!sceneId) return;
        await TokenService.settled(roomId);

        // Updates replace the element in the store, so this keeps the element as it was.
        const before = RoomStore.getScene({ roomId, sceneId }).elements[update[1]];
        const role = getCurrentRole(profile);
        const authorized = authorizeElementAction(update, before, {
          userId,
          role,
          canDraw: PermissionService.can(profile, RolePermission.Draw),
        });
        // Corrections hold the whole element, link and all.
        const { canSeeLink } = elementViewer(profile);
        if (authorized.correction) {
          socket.emit(WebsocketEvents.ELEMENTS, hideLink(authorized.correction, canSeeLink));
        }
        if (!authorized.action) return;
        const { action, correction } = projectTokenAction(roomId, authorized.action, before, role);
        if (correction) socket.emit(WebsocketEvents.ELEMENTS, hideLink(correction, canSeeLink));
        if (!action) return;

        const { scene, id } = RoomStore.processElementAction(roomId, sceneId, action);
        RoomStore.schedulePersist({ roomId, sceneId });
        emitElementAction({ roomId, sceneId }, action, before, scene.elements[id], socket.id);
        const restacks =
          action[0] === 'create' ||
          (action[0] === 'update' && ('index' in action[2] || !!action[2].customData?.layerId));
        if (!restacks) return;
        for (const fix of RoomStore.fixLayerOrder({ roomId, sceneId }, id)) {
          emitElementAction({ roomId, sceneId }, fix.action, fix.before, fix.after);
        }
      }),
    );

    socket.on(
      WebsocketEvents.FILES,
      guard((update) => {
        const sceneId = socket.data.sceneId;
        if (!sceneId || !isAdmin()) return;

        RoomStore.processFileAction(roomId, sceneId, update);
        RoomStore.schedulePersist({ roomId, sceneId });
        server.to(sceneId).except(socket.id).emit(WebsocketEvents.FILES, update);
      }),
    );

    // Kept even when not passed on, so it shows as soon as the role may show it.
    socket.on(
      WebsocketEvents.POINTER,
      guard(([x, y, laser]) => {
        const sceneId = socket.data.sceneId;
        if (!sceneId) return;

        socket.data.pointer = [x, y];
        if (!PermissionService.can(profile, RolePermission.ShowPointer)) return;
        // Not volatile: volatile messages are dropped while the client's socket is still writing a drag's changes.
        server
          .to(sceneId)
          .except(socket.id)
          .emit(WebsocketEvents.POINTER, laser === 1 ? [userId, x, y, 1] : [userId, x, y]);
      }),
    );

    socket.on(
      WebsocketEvents.POINTERS,
      guard((callback) => {
        const sceneId = socket.data.sceneId;
        const pointers = sceneId ? SocketStore.getPointers({ roomId, sceneId }) : [];
        callback(
          pointers.filter(
            ([id]) =>
              id !== userId &&
              PermissionService.can({ userId: id, roomId }, RolePermission.ShowPointer),
          ),
        );
      }),
    );

    // Changes arrive in order, so the ones sent before this are in the scene when it is written.
    socket.on(
      WebsocketEvents.SCENE_SAVE,
      guard(async (callback) => {
        const sceneId = socket.data.sceneId;
        if (!sceneId) return callback?.(false);
        try {
          await TokenService.settled(roomId);
          await RoomStore.persistScene({ roomId, sceneId });
          callback?.(true);
        } catch {
          callback?.(false);
        }
      }),
    );

    socket.on(
      WebsocketEvents.SCENE_SETTINGS,
      guard((settings) => {
        const sceneId = socket.data.sceneId;
        if (!sceneId || !isAdmin()) return;

        const change: Partial<SceneSettings> = {};
        if (typeof settings?.gridModeEnabled === 'boolean') {
          change.gridModeEnabled = settings.gridModeEnabled;
        }
        if (typeof settings?.gridStep === 'number' && Number.isFinite(settings.gridStep)) {
          change.gridStep = normalizeGridStep(settings.gridStep);
        }
        if (Object.keys(change).length === 0) return;

        const updated = RoomStore.updateSceneSettings(roomId, sceneId, change);
        RoomStore.schedulePersist({ roomId, sceneId });
        server.to(sceneId).except(socket.id).emit(WebsocketEvents.SCENE_SETTINGS, updated);
      }),
    );

    socket.on(
      WebsocketEvents.AUDIO_SYNC,
      guard((callback) => {
        if (typeof callback === 'function') callback(AudioService.snapshot(roomId));
      }),
    );

    socket.on(
      WebsocketEvents.AUDIO_CONTROL,
      guard((action: AudioAction) => {
        if (!isAdmin() || !AudioModel.action.Check(action)) return;
        AudioService.control(roomId, action);
      }),
    );

    const editsNote = (id: string) => isAdmin() && socket.rooms.has(noteAudience(roomId, id));

    socket.on(
      WebsocketEvents.NOTE_OPEN,
      guard(async (id, callback) => {
        if (typeof id !== 'string' || !isAdmin()) return callback?.(null);
        let session;
        try {
          session = NoteStore.open({ roomId, noteId: id }, socket.id);
        } catch {
          return callback?.(null);
        }
        await socket.join(noteAudience(roomId, id));
        callback?.(session);
      }),
    );

    socket.on(
      WebsocketEvents.NOTE_PUSH,
      guard((data, callback) => {
        if (!notePush.Check(data) || !editsNote(data.noteId)) return callback?.(false);
        const applied = NoteStore.push({ roomId, noteId: data.noteId }, data.version, data.updates);
        if (!applied) return callback?.(false);
        // The sender's own updates confirm its changes.
        server.to(noteAudience(roomId, data.noteId)).emit(WebsocketEvents.NOTE_UPDATES, {
          noteId: data.noteId,
          version: data.version,
          updates: applied,
        });
        callback?.(true);
      }),
    );

    socket.on(
      WebsocketEvents.NOTE_PULL,
      guard((data, callback) => {
        if (!notePull.Check(data) || !editsNote(data.noteId)) return callback?.(null);
        callback?.(NoteStore.pull({ roomId, noteId: data.noteId }, data.version));
      }),
    );

    socket.on(
      WebsocketEvents.NOTE_SAVE,
      guard((id, callback) => {
        if (typeof id !== 'string' || !editsNote(id)) return callback?.(false);
        callback?.(NoteStore.save({ roomId, noteId: id }));
      }),
    );

    socket.on(
      WebsocketEvents.NOTE_CLOSE,
      guard(async (id) => {
        if (typeof id !== 'string') return;
        await socket.leave(noteAudience(roomId, id));
        NoteStore.close({ roomId, noteId: id }, socket.id);
      }),
    );

    socket.on(
      WebsocketEvents.PING,
      guard(([x, y]) => {
        const sceneId = socket.data.sceneId;
        if (!sceneId || !PermissionService.can(profile, RolePermission.Ping)) return;

        server.to(sceneId).except(socket.id).emit(WebsocketEvents.PING, [userId, x, y]);
      }),
    );
  });
}
