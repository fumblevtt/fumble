import {
  type AudioAction,
  type EmitEventMap,
  type ListenEventMap,
  isRoomAdmin,
  WebsocketEvents,
} from '@fumblevtt/shared';
import { Server as Engine } from '@socket.io/bun-engine';
import { Server } from 'socket.io';
import { accessCookieName, PlayerAuthentication } from '@server/auth/player';
import { getCurrentRole } from '@server/auth/role';
import { RoomService } from './modules/room/service';
import { PlayerService } from './modules/player/service';
import { SceneService } from './modules/scene/service';
import { type NoteAccess, NoteService } from './modules/note/service';
import { t } from 'elysia';
import { TypeCompiler } from 'elysia/type-system';
import { RoomStore } from './store/rooms';
import { AudioStore } from './store/audio';
import { SocketStore } from './store/socket';
import { NoteStore } from './store/notes';
import { CookieMap } from 'bun';
import { TokenService } from './modules/token/service';
import { AudioModel } from './modules/audio/model';
import { AudioService } from './modules/audio/service';
import {
  type AppSocket,
  LOBBY_NAMESPACE,
  noteAudience,
  notifyLobby,
  type SocketServer,
  socketServerRef,
} from './socket-server';
import { LobbyTicket } from './auth/lobby';
import { isSameOriginRequest } from './socket-origin';
import { registerCharacterHandlers } from './modules/character/socket';
import { registerChatHandlers } from './modules/chat/socket';
import { leaveBoard, registerBoardHandlers } from './board/socket';
import { SceneHosts } from './board/scene-host';
import { boardActorOf } from './board/actor';
import { Trash } from './storage/trash';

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

function announcePresence(server: SocketServer, user: { roomId: string; userId: string }) {
  server.to(user.roomId).emit(WebsocketEvents.SCENE_PRESENCE, SocketStore.presence(user));
}

async function exitScene(socket: AppSocket): Promise<boolean> {
  const { sceneId, profile } = socket.data;
  if (!sceneId) return false;

  await socket.leave(sceneId);
  RoomStore.leaveScene({ roomId: profile.roomId, sceneId, socketId: socket.id });
  socket.data.sceneId = undefined;
  leaveBoard(socket, sceneId);
  return true;
}

export async function leaveScene(server: SocketServer, socket: AppSocket): Promise<void> {
  if (await exitScene(socket)) announcePresence(server, socket.data.profile);
}

export async function joinScene(
  server: SocketServer,
  socket: AppSocket,
  sceneId: string,
  { moved = false }: { moved?: boolean } = {},
): Promise<void> {
  const { roomId, userId } = socket.data.profile;

  await SceneHosts.load(roomId, sceneId);
  await exitScene(socket);

  await socket.join(sceneId);
  socket.data.sceneId = sceneId;
  socket.data.focusedAt = Date.now();
  RoomStore.joinScene({ roomId, sceneId, socketId: socket.id, userId });
  AudioService.followScenes(roomId, sceneId);

  announcePresence(server, socket.data.profile);
  if (moved) socket.emit(WebsocketEvents.SCENE_MOVED, { sceneId });
}

async function closeForbiddenNotes(socket: AppSocket) {
  const { roomId, userId } = socket.data.profile;
  const prefix = noteAudience(roomId, '');
  for (const room of socket.rooms) {
    if (!room.startsWith(prefix)) continue;
    const noteId = room.slice(prefix.length);
    if (NoteService.canAccess(roomId, noteId, userId, 'view')) continue;
    await socket.leave(room);
    NoteStore.close({ roomId, noteId }, socket.id);
  }
}

export async function applyRoleChange({
  roomId,
  userId,
}: {
  roomId: string;
  userId: string;
}): Promise<void> {
  for (const socket of SocketStore.getSockets({ roomId, userId })) {
    await closeForbiddenNotes(socket);
    const host = socket.data.sceneId && SceneHosts.loaded(roomId, socket.data.sceneId);
    if (host)
      socket.emit(WebsocketEvents.BOARD_RESET, host.snapshotFor(boardActorOf(socket.data.profile)));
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
    viewer: t.Optional(t.Boolean()),
    tabId: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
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

const lobbyHandshake = TypeCompiler.Compile(
  t.Object({ roomId: t.String({ maxLength: 64 }), ticket: t.String({ maxLength: 256 }) }),
);

function registerLobbyHandlers(server: SocketServer) {
  const lobby = server.of(LOBBY_NAMESPACE);
  lobby.use((socket, next) => {
    const auth: unknown = socket.handshake.auth;
    if (!lobbyHandshake.Check(auth) || !LobbyTicket.verify(auth.ticket, auth.roomId)) {
      return next(new Error('Authentication failed'));
    }
    next();
  });
  lobby.on('connection', (socket) => {
    const auth: unknown = socket.handshake.auth;
    if (lobbyHandshake.Check(auth)) void socket.join(auth.roomId);
  });
}

export function registerSocketHandlers(server: SocketServer): void {
  registerLobbyHandlers(server);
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
    const tabId = parseHandshake(socket)?.tabId;
    if (tabId) Trash.connect(tabId);
    registerChatHandlers(server, socket);
    registerCharacterHandlers(socket);
    registerBoardHandlers(server, socket);

    socket.on(
      'disconnecting',
      guard(async () => {
        const wasLast = SocketStore.removeSocket(profile, socket);
        RoomStore.leaveRoom({ roomId, socketId: socket.id });
        if (wasLast) server.to(roomId).except(socket.id).emit(WebsocketEvents.ROOM_LEAVE, userId);
        notifyLobby(roomId);

        await leaveScene(server, socket);
        AudioService.followScenes(roomId);
        await socket.leave(roomId);
        NoteStore.closeAll(roomId, socket.id);
        if (tabId) Trash.disconnect(tabId);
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
        notifyLobby(roomId);

        const handshake = parseHandshake(socket);
        const requested = handshake?.sceneId;
        if (requested === null) {
          socket.data.follows = false;
          return callback?.(null);
        }
        const ownScene = isAdmin() && requested !== undefined;
        socket.data.follows = !ownScene;
        socket.data.viewer = ownScene && handshake?.viewer === true;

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
        if (!socket.data.viewer) PlayerService.setSceneId({ roomId, userId, sceneId });
        callback?.(true);
      }),
    );

    // Changes arrive in order, so the ones sent before this are in the scene when it is written.
    socket.on(
      WebsocketEvents.SCENE_FOCUS,
      guard(() => {
        if (!socket.data.sceneId) return;
        socket.data.focusedAt = Date.now();
        announcePresence(server, profile);
      }),
    );

    socket.on(
      WebsocketEvents.SCENE_SAVE,
      guard(async (callback) => {
        const sceneId = socket.data.sceneId;
        if (!sceneId) return callback?.(false);
        try {
          await TokenService.settled(roomId);
          SceneHosts.persist(roomId, sceneId);
          callback?.(true);
        } catch {
          callback?.(false);
        }
      }),
    );

    socket.on(
      WebsocketEvents.AUDIO_SYNC,
      guard((callback) => {
        if (typeof callback === 'function') callback(AudioStore.snapshot(roomId));
      }),
    );

    socket.on(
      WebsocketEvents.AUDIO_CONTROL,
      guard((action: AudioAction, sceneId?: string) => {
        if (!isAdmin() || !AudioModel.action.Check(action)) return;
        AudioService.control(roomId, action, typeof sceneId === 'string' ? sceneId : null);
      }),
    );

    const editsNote = (id: string, access: NoteAccess) =>
      socket.rooms.has(noteAudience(roomId, id)) &&
      NoteService.canAccess(roomId, id, userId, access);

    socket.on(
      WebsocketEvents.NOTE_OPEN,
      guard(async (id, callback) => {
        if (typeof id !== 'string' || !NoteService.canAccess(roomId, id, userId, 'view')) {
          return callback?.(null);
        }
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
        if (!notePush.Check(data) || !editsNote(data.noteId, 'edit')) return callback?.(false);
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
        if (!notePull.Check(data) || !editsNote(data.noteId, 'view')) return callback?.(null);
        callback?.(NoteStore.pull({ roomId, noteId: data.noteId }, data.version));
      }),
    );

    socket.on(
      WebsocketEvents.NOTE_SAVE,
      guard((id, callback) => {
        if (typeof id !== 'string' || !editsNote(id, 'edit')) return callback?.(false);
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
  });
}
