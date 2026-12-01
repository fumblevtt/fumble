/** A client may reconnect before the server noticed the old connection closing. */
import type { EmitEventMap, ListenEventMap, ScenePresence } from '@fumblevtt/shared';
import type { ChangeSet } from '@drawback/core';
import { Permission, WebsocketEvents } from '@fumblevtt/shared';
import { PlayerAuthentication } from '@server/auth/player';
import { PermissionService } from '@server/modules/permission/service';
import { registerSocketHandlers, socketServerRef } from '@server/socket';
import { RoomStore, _clearRoomStateForTesting } from '@server/store/rooms';
import { SocketStore } from '@server/store/socket';
import {
  boardElement,
  changeSet,
  cleanupTestStorage,
  cookieAuth,
  copyTestSceneToStorage,
  createRoomFixture,
  getTestDatabase,
  waitFor,
} from '@server/test/helpers';
import { SceneHosts } from '@server/board/scene-host';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { io as ioClient, type Socket } from 'socket.io-client';

const db = getTestDatabase();

let httpServer: ReturnType<typeof createServer>;
let io: Server<ListenEventMap, EmitEventMap>;
let roomId: string;
let sceneId: string;
let gmId: string;
const clients: Socket[] = [];

async function connect(userId: string, role: Permission) {
  const token = await PlayerAuthentication.signAccessToken({ userId, roomId, name: role, role });
  const port = (httpServer.address() as { port: number }).port;
  const client = ioClient(`http://localhost:${port}`, {
    ...cookieAuth(token),
    transports: ['websocket'],
    forceNew: true,
  });
  clients.push(client);
  await waitFor(client, 'connect');
  await new Promise<void>((resolve) => client.emit(WebsocketEvents.ROOM_JOIN, () => resolve()));
  return client;
}

beforeEach(async () => {
  const fixture = createRoomFixture(db);
  roomId = fixture.roomId;
  sceneId = fixture.sceneId;
  gmId = fixture.ownerId;
  await copyTestSceneToStorage(roomId, sceneId);

  httpServer = createServer();
  io = new Server<ListenEventMap, EmitEventMap>(httpServer);
  registerSocketHandlers(io);
  socketServerRef.current = io;
  await new Promise<void>((resolve) => httpServer.listen(0, () => resolve()));
});

afterEach(async () => {
  for (const client of clients.splice(0)) client.disconnect();
  socketServerRef.current = null;
  io.disconnectSockets(true);
  httpServer.closeAllConnections();
  await io.close();
  SocketStore.sockets = {};
  _clearRoomStateForTesting();
  SceneHosts._clearForTesting();
  PermissionService.clearCache();
  db.run('DELETE FROM player WHERE room_id = ?', [roomId]);
  db.run('DELETE FROM room');
  cleanupTestStorage();
});

test('one of two open connections going does not take the user out', async () => {
  const playerId = crypto.randomUUID();
  db.query(
    `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(playerId, roomId, sceneId, sceneId, 'Player', Permission.Player);

  const gm = await connect(gmId, Permission.Gamemaster);
  const left: unknown[] = [];
  gm.on(WebsocketEvents.ROOM_LEAVE, (userId: unknown) => left.push(userId));
  gm.on(WebsocketEvents.SCENE_PRESENCE, (presence: ScenePresence) => {
    if (presence.sceneIds.length === 0) left.push(presence);
  });

  const oldConnection = await connect(playerId, Permission.Player);
  const newConnection = await connect(playerId, Permission.Player);
  oldConnection.disconnect();
  await Bun.sleep(100);

  expect(left).toEqual([]);
  expect(RoomStore.isUserOnline({ roomId, userId: playerId })).toBe(true);
  expect(SocketStore.getSockets({ roomId, userId: playerId }).map((s) => s.id)).toEqual([
    newConnection.id ?? '',
  ]);

  // The new connection gets the scene's changes.
  const received = waitFor<ChangeSet>(newConnection, WebsocketEvents.BOARD_CHANGES);
  gm.emit(
    WebsocketEvents.BOARD_CHANGES,
    changeSet([{ op: 'put', record: boardElement('e1') }]),
    () => undefined,
  );
  const changes = await received;
  expect(changes.ops.map((op) => (op.op === 'put' ? op.record.id : op.id))).toEqual(['e1']);
});

test('a connection that ends, with none after it, takes the user out', async () => {
  const playerId = crypto.randomUUID();
  db.query(
    `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(playerId, roomId, sceneId, sceneId, 'Player', Permission.Player);

  const gm = await connect(gmId, Permission.Gamemaster);
  const player = await connect(playerId, Permission.Player);
  const left = waitFor<string>(gm, WebsocketEvents.ROOM_LEAVE);
  player.disconnect();

  expect(await left).toBe(playerId);
  expect(RoomStore.isUserOnline({ roomId, userId: playerId })).toBe(false);
});
