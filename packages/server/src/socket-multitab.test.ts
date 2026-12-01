import type { EmitEventMap, ListenEventMap, ScenePresence } from '@fumblevtt/shared';
import { BoardLayer, Permission, WebsocketEvents } from '@fumblevtt/shared';
import { asElementId, type ChangeSet } from '@drawback/core';
import { SceneHosts } from '@server/board/scene-host';
import { accessCookieName, PlayerAuthentication } from '@server/auth/player';
import { PermissionService } from '@server/modules/permission/service';
import { PlayerService } from '@server/modules/player/service';
import { SceneService } from '@server/modules/scene/service';
import { joinScene, registerSocketHandlers, socketServerRef } from '@server/socket';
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
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { io as ioClient, type Socket } from 'socket.io-client';

const db = getTestDatabase();

let httpServer: ReturnType<typeof createServer>;
let io: Server<ListenEventMap, EmitEventMap>;
let roomId: string;
let sceneId: string;
let otherSceneId: string;
let otherScenePath: string;
let gmId: string;
const clients: Socket[] = [];

async function open(
  userId: string,
  role: Permission,
  auth?: { sceneId: string | null; viewer?: boolean },
) {
  const token = await PlayerAuthentication.signAccessToken({ userId, roomId, name: role, role });
  const port = (httpServer.address() as { port: number }).port;
  const credentials = cookieAuth(token);
  const client = ioClient(`http://localhost:${port}`, {
    ...credentials,
    auth: { ...credentials.auth, ...auth },
    transports: ['websocket'],
    forceNew: true,
  });
  clients.push(client);
  await waitFor(client, 'connect');
  const joined = await new Promise<string | null>((resolve) =>
    client.emit(WebsocketEvents.ROOM_JOIN, resolve),
  );
  return { client, joined };
}

async function connect(
  userId: string,
  role: Permission,
  auth?: { sceneId: string | null; viewer?: boolean },
) {
  return (await open(userId, role, auth)).client;
}

const sceneOf = (userId: string) =>
  db.query<{ scene_id: string }, [string]>(`SELECT scene_id FROM player WHERE id = ?`).get(userId)
    ?.scene_id;

const tabScenes = (userId: string) =>
  SocketStore.getSockets({ roomId, userId }).map((socket) => socket.data.sceneId);

function addPlayer(permission = Permission.Player) {
  const id = crypto.randomUUID();
  db.query(
    `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(id, roomId, sceneId, sceneId, 'Player', permission);
  return id;
}

async function moveTab(userId: string, client: Socket, targetSceneId: string) {
  const socket = SocketStore.getSockets({ roomId, userId }).find((s) => s.id === client.id);
  if (!socket) throw new Error('socket missing');
  await joinScene(io, socket, targetSceneId);
}

const create = (client: Socket, id: string, overrides: Parameters<typeof boardElement>[1] = {}) =>
  new Promise<unknown>((resolve) =>
    client.emit(
      WebsocketEvents.BOARD_CHANGES,
      changeSet([{ op: 'put', record: boardElement(id, overrides) }]),
      resolve,
    ),
  );

const putIds = (changes: ChangeSet) =>
  changes.ops.flatMap((op) => (op.op === 'put' ? [String(op.record.id)] : []));

function collect<T>(client: Socket, event: string) {
  const received: T[] = [];
  client.on(event, (payload: T) => received.push(payload));
  return received;
}

beforeEach(async () => {
  const fixture = createRoomFixture(db);
  roomId = fixture.roomId;
  sceneId = fixture.sceneId;
  gmId = fixture.ownerId;
  await copyTestSceneToStorage(roomId, sceneId);
  otherSceneId = crypto.randomUUID();
  otherScenePath = SceneService.create({ roomId, sceneId: otherSceneId, name: 'Other' }).path;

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

test('each tab gets the changes of the scene it shows', async () => {
  const sceneTab = await connect(gmId, Permission.Gamemaster);
  const otherTab = await connect(gmId, Permission.Gamemaster);
  await moveTab(gmId, otherTab, otherSceneId);
  const player = await connect(addPlayer(), Permission.Player);

  const playerId = SocketStore.getRoomSockets(roomId).find((socket) => socket.id === player.id)
    ?.data.profile.userId;
  const leaked = collect<ChangeSet>(otherTab, WebsocketEvents.BOARD_CHANGES);
  const received = waitFor<ChangeSet>(sceneTab, WebsocketEvents.BOARD_CHANGES);
  await create(player, 'p1', playerId ? { owner: playerId } : {});

  expect(putIds(await received)).toEqual(['p1']);
  await Bun.sleep(50);
  expect(leaked).toEqual([]);
});

test('a tab changes the scene it shows, not the last one the user moved to', async () => {
  const sceneTab = await connect(gmId, Permission.Gamemaster);
  const otherTab = await connect(gmId, Permission.Gamemaster);
  await moveTab(gmId, otherTab, otherSceneId);

  const leaked = collect<ChangeSet>(otherTab, WebsocketEvents.BOARD_CHANGES);
  await create(sceneTab, 'g1');
  await Bun.sleep(100);

  expect(leaked).toEqual([]);
  const g1 = asElementId('g1');
  expect(SceneHosts.loaded(roomId, sceneId)?.editor.elements.get(g1)).toBeDefined();
  expect(SceneHosts.loaded(roomId, otherSceneId)?.editor.elements.get(g1)).toBeUndefined();
});

test('closing one of two tabs keeps the user in the room and the scene', async () => {
  const playerId = addPlayer();
  const gm = await connect(gmId, Permission.Gamemaster);
  const left = collect<unknown>(gm, WebsocketEvents.ROOM_LEAVE);
  const presence = collect<ScenePresence>(gm, WebsocketEvents.SCENE_PRESENCE);
  const first = await connect(playerId, Permission.Player);
  const second = await connect(playerId, Permission.Player);

  first.disconnect();
  await Bun.sleep(100);
  expect(left).toEqual([]);
  expect(presence.at(-1)).toEqual({
    userId: playerId,
    sceneId,
  });
  expect(RoomStore.isUserOnline({ roomId, userId: playerId })).toBe(true);

  const roomLeave = waitFor<string>(gm, WebsocketEvents.ROOM_LEAVE);
  second.disconnect();
  expect(await roomLeave).toBe(playerId);
  expect(RoomStore.isUserOnline({ roomId, userId: playerId })).toBe(false);
});

test('a tab moving to another scene makes it the scene the user is in', async () => {
  const gm = await connect(gmId, Permission.Gamemaster);
  const playerId = addPlayer();
  const first = await connect(playerId, Permission.Player);
  await connect(playerId, Permission.Player);
  const presence = collect<ScenePresence>(gm, WebsocketEvents.SCENE_PRESENCE);

  await moveTab(playerId, first, otherSceneId);
  await Bun.sleep(50);

  expect(presence).toEqual([{ userId: playerId, sceneId: otherSceneId }]);
});

test('a pop-out viewer shows a scene without moving its user there', async () => {
  const observer = await connect(gmId, Permission.Gamemaster);
  const assistantId = addPlayer(Permission.Gamemaster);
  await connect(assistantId, Permission.Gamemaster, { sceneId });
  const presence = collect<ScenePresence>(observer, WebsocketEvents.SCENE_PRESENCE);
  const viewer = await connect(assistantId, Permission.Gamemaster, {
    sceneId: otherSceneId,
    viewer: true,
  });
  viewer.emit(WebsocketEvents.SCENE_FOCUS);
  await Bun.sleep(100);

  expect(tabScenes(assistantId)).toEqual([sceneId, otherSceneId]);
  expect(presence.every((entry) => entry.sceneId === sceneId)).toBe(true);
  expect(SocketStore.presence({ roomId, userId: assistantId }).sceneId).toBe(sceneId);
});

test('a viewer switching scenes keeps the scene its user returns to', async () => {
  const assistantId = addPlayer(Permission.Gamemaster);
  const viewer = await connect(assistantId, Permission.Gamemaster, { sceneId, viewer: true });
  const switched = await new Promise<boolean>((resolve) =>
    viewer.emit(WebsocketEvents.SCENE_SWITCH, otherSceneId, resolve),
  );

  expect(switched).toBe(true);
  expect(sceneOf(assistantId)).toBe(sceneId);
});

test('navigating a player moves every tab of theirs', async () => {
  const playerId = addPlayer();
  const first = await connect(playerId, Permission.Player);
  const second = await connect(playerId, Permission.Player);

  const moved = Promise.all([
    waitFor<{ sceneId: string }>(first, WebsocketEvents.SCENE_MOVED),
    waitFor<{ sceneId: string }>(second, WebsocketEvents.SCENE_MOVED),
  ]);
  await PlayerService.navigate({ roomId, sceneId: otherSceneId, userId: playerId });

  expect(await moved).toEqual([{ sceneId: otherSceneId }, { sceneId: otherSceneId }]);
  expect(
    SocketStore.getSockets({ roomId, userId: playerId }).map((socket) => socket.data.sceneId),
  ).toEqual([otherSceneId, otherSceneId]);
});

test('after a role change, every tab sees what the new role sees', async () => {
  const playerId = addPlayer();
  const gm = await connect(gmId, Permission.Gamemaster);
  const clientsOfPlayer = [
    await connect(playerId, Permission.Player),
    await connect(playerId, Permission.Player),
  ];
  const tabs = clientsOfPlayer.map((client) =>
    collect<ChangeSet>(client, WebsocketEvents.BOARD_CHANGES),
  );
  const resets = clientsOfPlayer.map((client) => waitFor(client, WebsocketEvents.BOARD_RESET));

  await PlayerService.updateUsers({
    roomId,
    users: [
      { id: gmId, name: 'GM', permission: Permission.Gamemaster },
      { id: playerId, name: 'Player', permission: Permission.Assistant },
    ],
  });

  await Promise.all(resets);
  await create(gm, 'e1', { layerId: BoardLayer.GM });
  await Bun.sleep(100);
  for (const received of tabs) expect(received.flatMap(putIds)).toEqual(['e1']);
});

test('a gamemaster tab joins the scene it asks for', async () => {
  const { joined } = await open(gmId, Permission.Gamemaster, { sceneId: otherSceneId });

  expect(joined).toBe(otherSceneId);
  expect(tabScenes(gmId)).toEqual([otherSceneId]);
});

test('a player tab ignores the scene it asks for', async () => {
  const playerId = addPlayer();
  const { joined } = await open(playerId, Permission.Player, { sceneId: otherSceneId });

  expect(joined).toBe(sceneId);
});

test('a gamemaster tab asking for a missing scene gets the last one', async () => {
  const { joined } = await open(gmId, Permission.Gamemaster, { sceneId: crypto.randomUUID() });

  expect(joined).toBe(sceneId);
});

test('a gamemaster tab without a scene joins only the room', async () => {
  const { joined } = await open(gmId, Permission.Gamemaster, { sceneId: null });

  expect(joined).toBeNull();
  expect(tabScenes(gmId)).toEqual([undefined]);
  expect(RoomStore.isUserOnline({ roomId, userId: gmId })).toBe(true);
});

test('switching moves only that tab and remembers the scene', async () => {
  const first = await connect(gmId, Permission.Gamemaster, { sceneId });
  const second = await connect(gmId, Permission.Gamemaster, { sceneId });

  const switched = await new Promise<boolean>((resolve) =>
    second.emit(WebsocketEvents.SCENE_SWITCH, otherSceneId, resolve),
  );

  expect(switched).toBe(true);
  const scenes = Object.fromEntries(
    SocketStore.getSockets({ roomId, userId: gmId }).map((s) => [s.id, s.data.sceneId]),
  );
  expect(scenes).toEqual({ [first.id ?? '']: sceneId, [second.id ?? '']: otherSceneId });
  expect(sceneOf(gmId)).toBe(otherSceneId);
});

test('a player may not switch scenes', async () => {
  const playerId = addPlayer();
  const player = await connect(playerId, Permission.Player);

  const switched = await new Promise<boolean>((resolve) =>
    player.emit(WebsocketEvents.SCENE_SWITCH, otherSceneId, resolve),
  );

  expect(switched).toBe(false);
  expect(tabScenes(playerId)).toEqual([sceneId]);
});

test('navigating does not move a tab that chose its scene', async () => {
  await connect(gmId, Permission.Gamemaster, { sceneId });

  await PlayerService.navigate({ roomId, sceneId: otherSceneId, userId: gmId });

  expect(tabScenes(gmId)).toEqual([sceneId]);
  expect(sceneOf(gmId)).toBe(otherSceneId);
});

test('deleting a scene moves the tabs that show it', async () => {
  const tab = await connect(gmId, Permission.Gamemaster, { sceneId: otherSceneId });
  const moved = waitFor<{ sceneId: string }>(tab, WebsocketEvents.SCENE_MOVED);

  await SceneService.tree.delete(roomId, { path: otherScenePath });

  expect(await moved).toEqual({ sceneId });
  expect(tabScenes(gmId)).toEqual([sceneId]);
});

test('a connection for another room than its cookie is refused', async () => {
  const token = await PlayerAuthentication.signAccessToken({
    userId: gmId,
    roomId,
    name: 'GM',
    role: Permission.Gamemaster,
  });
  const port = (httpServer.address() as { port: number }).port;
  const client = ioClient(`http://localhost:${port}`, {
    extraHeaders: { cookie: `${accessCookieName(roomId)}=${token}` },
    auth: { roomId: crypto.randomUUID() },
    transports: ['websocket'],
    forceNew: true,
  });
  clients.push(client);

  const error = await waitFor<Error>(client, 'connect_error');
  expect(error.message).toBe('Authentication failed');
});
