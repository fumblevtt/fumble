import type { EmitEventMap, ListenEventMap } from '@fumblevtt/shared';
import { Permission, WebsocketEvents } from '@fumblevtt/shared';
import { PlayerAuthentication } from '@server/auth/player';
import { STORAGE } from '@server/config/storage';
import { registerSocketHandlers, socketServerRef } from '@server/socket';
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
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { io as ioClient } from 'socket.io-client';
const db = getTestDatabase();
afterEach(() => cleanupTestStorage());

describe('Socket.IO server', () => {
  let httpServer: ReturnType<typeof createServer>;
  let io: Server<ListenEventMap, EmitEventMap>;
  let clientSocket: ReturnType<typeof ioClient>;
  let roomId: string;
  let ownerId: string;
  let sceneId: string;
  let token: string;

  beforeEach(async () => {
    const fixture = createRoomFixture(db);
    roomId = fixture.roomId;
    ownerId = fixture.ownerId;
    sceneId = fixture.sceneId;
    await copyTestSceneToStorage(roomId, sceneId);

    token = await PlayerAuthentication.signAccessToken({
      userId: ownerId,
      roomId,
      name: 'Game Master',
      role: Permission.Gamemaster,
    });

    httpServer = createServer();
    io = new Server<ListenEventMap, EmitEventMap>(httpServer);
    registerSocketHandlers(io);
    socketServerRef.current = io;
    await new Promise<void>((resolve) => {
      httpServer.listen(0, () => resolve());
    });

    const port = (httpServer.address() as { port: number }).port;
    clientSocket = ioClient(`http://localhost:${port}`, {
      ...cookieAuth(token),
      transports: ['websocket'],
    });
  });

  afterEach(async () => {
    clientSocket.disconnect();
    socketServerRef.current = null;
    io.disconnectSockets(true);
    httpServer.closeAllConnections();
    await io.close();
    SocketStore.sockets = {};
    db.run('DELETE FROM room');
  });

  test('client connects with valid token', async () => {
    const connected = waitFor(clientSocket, 'connect');
    await connected;
    expect(clientSocket.connected).toBe(true);
  });

  test('client is rejected without token', async () => {
    const port = (httpServer.address() as { port: number }).port;
    const badClient = ioClient(`http://localhost:${port}`, {
      transports: ['websocket'],
    });

    await waitFor(badClient, 'connect_error');
    expect(badClient.connected).toBe(false);
    badClient.disconnect();
  });

  test('client is rejected with an invalid cookie token', async () => {
    const port = (httpServer.address() as { port: number }).port;
    const badClient = ioClient(`http://localhost:${port}`, {
      extraHeaders: { cookie: 'player_access_token=bad.token.value' },
      transports: ['websocket'],
    });

    await waitFor(badClient, 'connect_error');
    expect(badClient.connected).toBe(false);
    badClient.disconnect();
  });

  test('ROOM_JOIN invokes callback', async () => {
    await waitFor(clientSocket, 'connect');

    const callbackCalled = new Promise<void>((resolve) => {
      clientSocket.emit(WebsocketEvents.ROOM_JOIN, () => {
        resolve();
      });
    });

    await callbackCalled;
  });

  test('survives malformed messages', async () => {
    await waitFor(clientSocket, 'connect');
    await new Promise<void>((resolve) =>
      clientSocket.emit(WebsocketEvents.ROOM_JOIN, () => resolve()),
    );

    const raw = clientSocket as unknown as { emit: (event: string, ...args: unknown[]) => void };
    raw.emit(WebsocketEvents.BOARD_CHANGES, null);
    raw.emit(WebsocketEvents.BOARD_CHANGES, { ops: [{ op: 'patch' }] }, 'not a callback');
    raw.emit(WebsocketEvents.BOARD_PREVIEW, null);
    raw.emit(WebsocketEvents.BOARD_PRESENCE, 'cursor');
    raw.emit(WebsocketEvents.BOARD_PING, null);
    raw.emit(WebsocketEvents.BOARD_RESYNC, 'not a callback');

    const saved = await new Promise<boolean>((resolve) =>
      clientSocket.emit(WebsocketEvents.SCENE_SAVE, resolve),
    );
    expect(saved).toBe(true);
  });

  test('persists element updates to the scene file by name', async () => {
    await copyTestSceneToStorage(roomId, 'Default Scene');
    await waitFor(clientSocket, 'connect');
    await new Promise<void>((resolve) =>
      clientSocket.emit(WebsocketEvents.ROOM_JOIN, () => resolve()),
    );

    const element = boardElement('persisted-element', { owner: ownerId });
    const ack = await new Promise((resolve) =>
      clientSocket.emit(
        WebsocketEvents.BOARD_CHANGES,
        changeSet([{ op: 'put', record: element }]),
        resolve,
      ),
    );
    expect(ack).toEqual({ ok: true });
    await new Promise((resolve) => clientSocket.emit(WebsocketEvents.SCENE_SAVE, resolve));

    const sceneFile = (await Bun.file(
      STORAGE.getSceneFilePath(roomId, 'Default Scene'),
    ).json()) as { document: { records: { id: string }[] } };
    expect(sceneFile.document.records.map((record) => record.id)).toContain(element.id);
  });

  test('second client receives ROOM_JOIN when first joins', async () => {
    await waitFor(clientSocket, 'connect');

    const playerId = crypto.randomUUID();
    db.query(
      `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission) VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(playerId, roomId, sceneId, sceneId, 'Player', Permission.Player);

    const token2 = await PlayerAuthentication.signAccessToken({
      userId: playerId,
      roomId,
      name: 'Player',
      role: Permission.Player,
    });

    const port = (httpServer.address() as { port: number }).port;
    const client2 = ioClient(`http://localhost:${port}`, {
      ...cookieAuth(token2),
      transports: ['websocket'],
    });

    await waitFor(client2, 'connect');

    await new Promise<void>((resolve) => {
      client2.emit(WebsocketEvents.ROOM_JOIN, () => resolve());
    });

    // client2 joins first, so it is in the room to receive client1's ROOM_JOIN.
    const roomJoinReceived = waitFor<string>(client2, WebsocketEvents.ROOM_JOIN);
    clientSocket.emit(WebsocketEvents.ROOM_JOIN, () => {});

    const userId = await roomJoinReceived;
    expect(userId).toBe(ownerId);
  });

  describe('BOARD_PING', () => {
    test('relays [userId, x, y] to other clients in the same scene', async () => {
      await waitFor(clientSocket, 'connect');

      const playerId = crypto.randomUUID();
      db.query(
        `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission) VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(playerId, roomId, sceneId, sceneId, 'Player', Permission.Player);
      const token2 = await PlayerAuthentication.signAccessToken({
        userId: playerId,
        roomId,
        name: 'Player',
        role: Permission.Player,
      });
      const port = (httpServer.address() as { port: number }).port;
      const client2 = ioClient(`http://localhost:${port}`, {
        ...cookieAuth(token2),
        transports: ['websocket'],
      });
      await waitFor(client2, 'connect');

      await new Promise<void>((resolve) =>
        clientSocket.emit(WebsocketEvents.ROOM_JOIN, () => resolve()),
      );
      await new Promise<void>((resolve) =>
        client2.emit(WebsocketEvents.ROOM_JOIN, () => resolve()),
      );

      const pingReceived = waitFor<[string, number, number]>(client2, WebsocketEvents.BOARD_PING);
      clientSocket.emit(WebsocketEvents.BOARD_PING, [100, 200]);
      const [receivedUserId, x, y] = await pingReceived;

      expect(receivedUserId).toBe(ownerId);
      expect(x).toBe(100);
      expect(y).toBe(200);
    });

    test('sender does not receive their own ping', async () => {
      await waitFor(clientSocket, 'connect');
      await new Promise<void>((resolve) =>
        clientSocket.emit(WebsocketEvents.ROOM_JOIN, () => resolve()),
      );

      let received = false;
      clientSocket.once(WebsocketEvents.BOARD_PING, () => {
        received = true;
      });
      clientSocket.emit(WebsocketEvents.BOARD_PING, [50, 75]);
      await Bun.sleep(50);

      expect(received).toBe(false);
    });

    test('does not relay pings if client has not joined a scene', async () => {
      await waitFor(clientSocket, 'connect');
      // deliberately skip ROOM_JOIN so no sceneId is registered in SocketStore

      const playerId = crypto.randomUUID();
      db.query(
        `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission) VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(playerId, roomId, sceneId, sceneId, 'Player', Permission.Player);
      const token2 = await PlayerAuthentication.signAccessToken({
        userId: playerId,
        roomId,
        name: 'Player',
        role: Permission.Player,
      });
      const port = (httpServer.address() as { port: number }).port;
      const client2 = ioClient(`http://localhost:${port}`, {
        ...cookieAuth(token2),
        transports: ['websocket'],
      });
      await waitFor(client2, 'connect');
      await new Promise<void>((resolve) =>
        client2.emit(WebsocketEvents.ROOM_JOIN, () => resolve()),
      );

      let received = false;
      client2.once(WebsocketEvents.BOARD_PING, () => {
        received = true;
      });
      clientSocket.emit(WebsocketEvents.BOARD_PING, [10, 20]);
      await Bun.sleep(50);

      expect(received).toBe(false);
    });
  });

  describe('BOARD_PRESENCE', () => {
    test('relays [userId, x, y] to other clients in the same scene', async () => {
      await waitFor(clientSocket, 'connect');

      const playerId = crypto.randomUUID();
      db.query(
        `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission) VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(playerId, roomId, sceneId, sceneId, 'Player', Permission.Player);
      const token2 = await PlayerAuthentication.signAccessToken({
        userId: playerId,
        roomId,
        name: 'Player',
        role: Permission.Player,
      });
      const port = (httpServer.address() as { port: number }).port;
      const client2 = ioClient(`http://localhost:${port}`, {
        ...cookieAuth(token2),
        transports: ['websocket'],
      });
      await waitFor(client2, 'connect');

      await new Promise<void>((resolve) =>
        clientSocket.emit(WebsocketEvents.ROOM_JOIN, () => resolve()),
      );
      await new Promise<void>((resolve) =>
        client2.emit(WebsocketEvents.ROOM_JOIN, () => resolve()),
      );

      const presence = waitFor<{ userId: string; state: unknown }>(
        client2,
        WebsocketEvents.BOARD_PRESENCE,
      );
      clientSocket.emit(WebsocketEvents.BOARD_PRESENCE, {
        cursor: { x: 300, y: 400 },
        selection: ['secret'],
      });

      expect(await presence).toMatchObject({
        userId: ownerId,
        state: { cursor: { x: 300, y: 400 } },
      });
      expect((await presence).state).not.toHaveProperty('selection');
    });

    test('sender does not receive their own presence', async () => {
      await waitFor(clientSocket, 'connect');
      await new Promise<void>((resolve) =>
        clientSocket.emit(WebsocketEvents.ROOM_JOIN, () => resolve()),
      );

      let received = false;
      clientSocket.once(WebsocketEvents.BOARD_PRESENCE, () => {
        received = true;
      });
      clientSocket.emit(WebsocketEvents.BOARD_PRESENCE, { cursor: { x: 50, y: 75 } });
      await Bun.sleep(50);

      expect(received).toBe(false);
    });

    test('does not relay presence if client has not joined a scene', async () => {
      await waitFor(clientSocket, 'connect');
      // deliberately skip ROOM_JOIN so no sceneId is registered in SocketStore

      const playerId = crypto.randomUUID();
      db.query(
        `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission) VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(playerId, roomId, sceneId, sceneId, 'Player', Permission.Player);
      const token2 = await PlayerAuthentication.signAccessToken({
        userId: playerId,
        roomId,
        name: 'Player',
        role: Permission.Player,
      });
      const port = (httpServer.address() as { port: number }).port;
      const client2 = ioClient(`http://localhost:${port}`, {
        ...cookieAuth(token2),
        transports: ['websocket'],
      });
      await waitFor(client2, 'connect');
      await new Promise<void>((resolve) =>
        client2.emit(WebsocketEvents.ROOM_JOIN, () => resolve()),
      );

      let received = false;
      client2.once(WebsocketEvents.BOARD_PRESENCE, () => {
        received = true;
      });
      clientSocket.emit(WebsocketEvents.BOARD_PRESENCE, { cursor: { x: 10, y: 20 } });
      await Bun.sleep(50);

      expect(received).toBe(false);
    });
  });

  test('client in room B does not receive ROOM_JOIN when client joins room A (cross-room isolation)', async () => {
    await waitFor(clientSocket, 'connect');
    await new Promise<void>((resolve) =>
      clientSocket.emit(WebsocketEvents.ROOM_JOIN, () => resolve()),
    );

    const fixtureB = createRoomFixture(db);
    await copyTestSceneToStorage(fixtureB.roomId, fixtureB.sceneId);
    const tokenB = await PlayerAuthentication.signAccessToken({
      userId: fixtureB.ownerId,
      roomId: fixtureB.roomId,
      name: 'GM B',
      role: Permission.Gamemaster,
    });
    const port = (httpServer.address() as { port: number }).port;
    const clientB = ioClient(`http://localhost:${port}`, {
      ...cookieAuth(tokenB),
      transports: ['websocket'],
    });
    await waitFor(clientB, 'connect');
    await new Promise<void>((resolve) => clientB.emit(WebsocketEvents.ROOM_JOIN, () => resolve()));

    let roomBReceivedRoomJoin = false;
    clientB.once(WebsocketEvents.ROOM_JOIN, () => {
      roomBReceivedRoomJoin = true;
    });

    const playerIdA = crypto.randomUUID();
    db.query(
      `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission) VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(playerIdA, roomId, sceneId, sceneId, 'Player A', Permission.Player);
    const tokenA2 = await PlayerAuthentication.signAccessToken({
      userId: playerIdA,
      roomId,
      name: 'Player A',
      role: Permission.Player,
    });
    const clientA2 = ioClient(`http://localhost:${port}`, {
      ...cookieAuth(tokenA2),
      transports: ['websocket'],
    });
    await waitFor(clientA2, 'connect');
    await new Promise<void>((resolve) => clientA2.emit(WebsocketEvents.ROOM_JOIN, () => resolve()));

    await Bun.sleep(50);
    expect(roomBReceivedRoomJoin).toBe(false);
  });
});
