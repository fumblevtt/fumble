import type { EmitEventMap, LayeredElement, ListenEventMap } from '@fumblevtt/shared';
import { Permission, WebsocketEvents } from '@fumblevtt/shared';
import { PlayerAuthentication } from '@server/auth/player';
import { PlayerService } from '@server/modules/player/service';
import { SceneService } from '@server/modules/scene/service';
import { registerSocketHandlers, socketServerRef } from '@server/socket';
import { _clearRoomStateForTesting } from '@server/store/rooms';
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
const clients: Socket[] = [];

async function connect(name: string, role = Permission.Player) {
  const userId = crypto.randomUUID();
  db.query(
    `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(userId, roomId, sceneId, sceneId, name, role);
  const token = await PlayerAuthentication.signAccessToken({
    userId,
    roomId,
    name,
    role,
  });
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

const pointersOf = (client: Socket) =>
  new Promise<[string, number, number][]>((resolve) =>
    client.emit(WebsocketEvents.POINTERS, resolve),
  );

beforeEach(async () => {
  const fixture = createRoomFixture(db);
  roomId = fixture.roomId;
  sceneId = fixture.sceneId;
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
  db.run('DELETE FROM player WHERE room_id = ?', [roomId]);
  db.run('DELETE FROM room');
  cleanupTestStorage();
});

test('who arrives on a scene gets the last pointers of the others there, not their own', async () => {
  const alice = await connect('Alice');
  alice.client.emit(WebsocketEvents.POINTER, [10, 20]);
  alice.client.emit(WebsocketEvents.POINTER, [30, 40]);
  await Bun.sleep(50);

  const bob = await connect('Bob');
  expect(await pointersOf(bob.client)).toEqual([[alice.userId, 30, 40]]);
  expect(await pointersOf(alice.client)).toEqual([]);
});

test('a pointer is forgotten when its player leaves the scene', async () => {
  const alice = await connect('Alice');
  const bob = await connect('Bob');
  alice.client.emit(WebsocketEvents.POINTER, [10, 20]);
  await Bun.sleep(50);

  const otherSceneId = crypto.randomUUID();
  SceneService.create({ roomId, sceneId: otherSceneId, name: 'Elsewhere' });
  await PlayerService.navigate({ roomId, sceneId: otherSceneId, userId: alice.userId });
  expect(await pointersOf(bob.client)).toEqual([]);

  // Nor does it follow the player to the next scene.
  await PlayerService.navigate({ roomId, sceneId: otherSceneId, userId: bob.userId });
  expect(await pointersOf(bob.client)).toEqual([]);
});

test('the laser pointer goes to the others with the pointer, only while it is drawn with', async () => {
  const alice = await connect('Alice');
  const bob = await connect('Bob');

  const drawing = waitFor<[string, number, number, (0 | 1)?]>(bob.client, WebsocketEvents.POINTER);
  alice.client.emit(WebsocketEvents.POINTER, [10, 20, 1]);
  expect(await drawing).toEqual([alice.userId, 10, 20, 1]);

  const ended = waitFor<[string, number, number, (0 | 1)?]>(bob.client, WebsocketEvents.POINTER);
  alice.client.emit(WebsocketEvents.POINTER, [30, 40, 0]);
  expect(await ended).toEqual([alice.userId, 30, 40]);

  // Where it was is kept, without the laser.
  await Bun.sleep(50);
  const carol = await connect('Carol');
  expect(await pointersOf(carol.client)).toContainEqual([alice.userId, 30, 40]);
});

test('only roles with ping permission can send scene pings', async () => {
  const viewer = await connect('Viewer', Permission.Viewer);
  const player = await connect('Player');
  const received: unknown[] = [];
  player.client.on(WebsocketEvents.PING, (ping: unknown) => received.push(ping));

  viewer.client.emit(WebsocketEvents.PING, [10, 20]);
  await Bun.sleep(50);
  expect(received).toEqual([]);

  const ping = waitFor<[string, number, number]>(viewer.client, WebsocketEvents.PING);
  player.client.emit(WebsocketEvents.PING, [30, 40]);
  expect(await ping).toEqual([player.userId, 30, 40]);
});

test('a user saves their scene now: Ctrl+S', async () => {
  const alice = await connect('Alice');
  const saved = await new Promise<boolean>((resolve) =>
    alice.client.emit(WebsocketEvents.SCENE_SAVE, resolve),
  );
  expect(saved).toBe(true);
});

test('pointers reach the others while elements change with them, as in a drag', async () => {
  const alice = await connect('Alice');
  const bob = await connect('Bob');
  const pointers: unknown[] = [];
  bob.client.on(WebsocketEvents.POINTER, (pointer: unknown) => pointers.push(pointer));

  const element = { id: 'e1', index: 'a0', type: 'rectangle', customData: { layerId: 'token' } };
  alice.client.emit(WebsocketEvents.ELEMENTS, ['create', 'e1', element as LayeredElement]);
  for (let step = 1; step <= 5; step++) {
    // Each sync of a drag: the element's change, then the pointer, at once.
    alice.client.emit(WebsocketEvents.ELEMENTS, ['update', 'e1', { x: step }]);
    alice.client.emit(WebsocketEvents.POINTER, [step, step]);
    await Bun.sleep(10);
  }
  await Bun.sleep(100);

  expect(pointers).toEqual([1, 2, 3, 4, 5].map((step) => [alice.userId, step, step]));
});
