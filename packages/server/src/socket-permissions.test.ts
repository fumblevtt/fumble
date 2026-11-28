import type { EmitEventMap, ListenEventMap, SceneSettings } from '@fumblevtt/shared';
import { Permission, WebsocketEvents } from '@fumblevtt/shared';
import { PlayerAuthentication } from '@server/auth/player';
import { PermissionService } from '@server/modules/permission/service';
import { SceneService } from '@server/modules/scene/service';
import { registerSocketHandlers, socketServerRef } from '@server/socket';
import { RoomStore, _clearRoomStateForTesting } from '@server/store/rooms';
import { SocketStore } from '@server/store/socket';
import {
  cleanupTestStorage,
  cookieAuth,
  copyTestSceneToStorage,
  createRoomFixture,
  getTestDatabase,
  waitFor,
} from '@server/test/helpers';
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

async function connect(role: Permission, userId: string = crypto.randomUUID()) {
  if (userId !== gmId) {
    db.query(
      `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission) VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(userId, roomId, sceneId, sceneId, role, role);
  }
  const token = await PlayerAuthentication.signAccessToken({ userId, roomId, name: role, role });
  const port = (httpServer.address() as { port: number }).port;
  const client = ioClient(`http://localhost:${port}`, {
    ...cookieAuth(token),
    transports: ['websocket'],
  });
  clients.push(client);
  await waitFor(client, 'connect');
  await new Promise<void>((resolve) => client.emit(WebsocketEvents.ROOM_JOIN, () => resolve()));
  return { client, userId };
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
  PermissionService.clearCache();
  db.run('DELETE FROM player WHERE room_id = ?', [roomId]);
  db.run('DELETE FROM room');
  cleanupTestStorage();
});

test('the gamemaster turns the grid on for everyone on the scene, and it is kept', async () => {
  const gm = await connect(Permission.Gamemaster, gmId);
  const player = await connect(Permission.Player);

  const received = waitFor<SceneSettings>(player.client, WebsocketEvents.SCENE_SETTINGS);
  gm.client.emit(WebsocketEvents.SCENE_SETTINGS, { gridModeEnabled: true });

  expect(await received).toEqual({ gridModeEnabled: true, gridStep: 5 });

  // The grid step too, kept as Excalidraw keeps it.
  const stepped = waitFor<SceneSettings>(player.client, WebsocketEvents.SCENE_SETTINGS);
  gm.client.emit(WebsocketEvents.SCENE_SETTINGS, { gridStep: 250.4 });
  expect(await stepped).toEqual({ gridModeEnabled: true, gridStep: 100 });

  await RoomStore.persistScene({ roomId, sceneId });
  const file = await Bun.file(SceneService.getFilePathById({ roomId, sceneId })).json();
  expect(file.appState).toEqual({ gridModeEnabled: true, gridStep: 100 });
});

test('a player cannot change the grid', async () => {
  const gm = await connect(Permission.Gamemaster, gmId);
  const gmSettings: SceneSettings[] = [];
  gm.client.on(WebsocketEvents.SCENE_SETTINGS, (settings: SceneSettings) =>
    gmSettings.push(settings),
  );
  const player = await connect(Permission.Player);

  player.client.emit(WebsocketEvents.SCENE_SETTINGS, { gridModeEnabled: true });
  await Bun.sleep(100);

  expect(gmSettings).toEqual([]);
  expect(RoomStore.getScene({ roomId, sceneId }).settings.gridModeEnabled).toBe(false);
});

test('the pointer of a role that may not show it is not passed on, nor restored', async () => {
  const gm = await connect(Permission.Gamemaster, gmId);
  const pointers: unknown[] = [];
  gm.client.on(WebsocketEvents.POINTER, (pointer: unknown) => pointers.push(pointer));
  const viewer = await connect(Permission.Viewer);
  const player = await connect(Permission.Player);

  viewer.client.emit(WebsocketEvents.POINTER, [1, 2]);
  player.client.emit(WebsocketEvents.POINTER, [3, 4]);
  await Bun.sleep(100);

  expect(pointers).toEqual([[player.userId, 3, 4]]);
  const restored = await new Promise<unknown[]>((resolve) =>
    gm.client.emit(WebsocketEvents.POINTERS, resolve),
  );
  expect(restored).toEqual([[player.userId, 3, 4]]);
});
