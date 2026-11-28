import type { EmitEventMap, ListenEventMap } from '@fumblevtt/shared';
import { Permission, WebsocketEvents } from '@fumblevtt/shared';
import type { LayeredBinaryFileData, LayeredElement } from '@fumblevtt/shared';
import { PlayerAuthentication } from '@server/auth/player';
import { STORAGE } from '@server/config/storage';
import { registerSocketHandlers, socketServerRef } from '@server/socket';
import { SocketStore } from '@server/store/socket';
import {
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
    raw.emit(WebsocketEvents.ELEMENTS, null);
    raw.emit(WebsocketEvents.ELEMENTS, ['update', 'e1']);
    raw.emit(WebsocketEvents.POINTER, null);
    raw.emit(WebsocketEvents.POINTERS, 'not a callback');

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

    const element = {
      id: 'persisted-element',
      index: 'a0',
      type: 'rectangle',
      isDeleted: false,
      customData: { layerId: 'token' },
    } as LayeredElement;
    clientSocket.emit(WebsocketEvents.ELEMENTS, ['create', element.id, element]);

    await Bun.sleep(100);

    const sceneFile = (await Bun.file(
      STORAGE.getSceneFilePath(roomId, 'Default Scene'),
    ).json()) as { elements: LayeredElement[] };
    expect(sceneFile.elements).toContainEqual(element);
  });

  test('relays file updates to other clients in the same scene', async () => {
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

    try {
      await waitFor(client2, 'connect');
      await new Promise<void>((resolve) =>
        clientSocket.emit(WebsocketEvents.ROOM_JOIN, () => resolve()),
      );
      await new Promise<void>((resolve) =>
        client2.emit(WebsocketEvents.ROOM_JOIN, () => resolve()),
      );

      const file: LayeredBinaryFileData = {
        id: 'file-1' as LayeredBinaryFileData['id'],
        dataURL: 'data:image/png;base64,abc' as LayeredBinaryFileData['dataURL'],
        mimeType: 'image/png',
        created: Date.now(),
        layerId: 'token',
        ownerId,
      };
      const received = waitFor<[string, string, LayeredBinaryFileData]>(
        client2,
        WebsocketEvents.FILES,
      );
      clientSocket.emit(WebsocketEvents.FILES, ['create', file.id, file]);

      expect(await received).toEqual(['create', file.id, file]);
    } finally {
      client2.disconnect();
    }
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

  describe('PING', () => {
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

      const pingReceived = waitFor<[string, number, number]>(client2, WebsocketEvents.PING);
      clientSocket.emit(WebsocketEvents.PING, [100, 200]);
      const [receivedUserId, x, y] = await pingReceived;

      expect(receivedUserId).toBe(ownerId);
      expect(x).toBe(100);
      expect(y).toBe(200);
    });

    test('sender does not receive their own PING', async () => {
      await waitFor(clientSocket, 'connect');
      await new Promise<void>((resolve) =>
        clientSocket.emit(WebsocketEvents.ROOM_JOIN, () => resolve()),
      );

      let received = false;
      clientSocket.once(WebsocketEvents.PING, () => {
        received = true;
      });
      clientSocket.emit(WebsocketEvents.PING, [50, 75]);
      await Bun.sleep(50);

      expect(received).toBe(false);
    });

    test('does not relay PING if client has not joined a scene', async () => {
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
      client2.once(WebsocketEvents.PING, () => {
        received = true;
      });
      clientSocket.emit(WebsocketEvents.PING, [10, 20]);
      await Bun.sleep(50);

      expect(received).toBe(false);
    });
  });

  describe('POINTER', () => {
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

      const pointerReceived = waitFor<[string, number, number]>(client2, WebsocketEvents.POINTER);
      clientSocket.emit(WebsocketEvents.POINTER, [300, 400]);
      const [receivedUserId, x, y] = await pointerReceived;

      expect(receivedUserId).toBe(ownerId);
      expect(x).toBe(300);
      expect(y).toBe(400);
    });

    test('sender does not receive their own POINTER', async () => {
      await waitFor(clientSocket, 'connect');
      await new Promise<void>((resolve) =>
        clientSocket.emit(WebsocketEvents.ROOM_JOIN, () => resolve()),
      );

      let received = false;
      clientSocket.once(WebsocketEvents.POINTER, () => {
        received = true;
      });
      clientSocket.emit(WebsocketEvents.POINTER, [50, 75]);
      await Bun.sleep(50);

      expect(received).toBe(false);
    });

    test('does not relay POINTER if client has not joined a scene', async () => {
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
      client2.once(WebsocketEvents.POINTER, () => {
        received = true;
      });
      clientSocket.emit(WebsocketEvents.POINTER, [10, 20]);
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
