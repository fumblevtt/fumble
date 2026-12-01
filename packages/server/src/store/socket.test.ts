import { Permission } from '@fumblevtt/shared';
import { PlayerAuthentication } from '@server/auth/player';
import {
  cookieAuth,
  copyTestSceneToStorage,
  createRoomFixture,
  getTestDatabase,
  initSocketServerForTests,
  waitFor,
} from '@server/test/helpers';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { io as ioClient } from 'socket.io-client';
import { SocketStore } from './socket';

const db = getTestDatabase();

let socketServer: Awaited<ReturnType<typeof initSocketServerForTests>>;
let roomId: string;
let ownerId: string;
let sceneId: string;
let token: string;

beforeAll(async () => {
  socketServer = await initSocketServerForTests();
});

afterAll(() => {
  void socketServer.cleanup(); // fire-and-forget so afterAll does not hit hook timeout; process exit closes handles
});

afterEach(() => {
  SocketStore.sockets = {};
  db.run('DELETE FROM room');
});

async function connectClient(token: string) {
  const client = ioClient(`http://localhost:${socketServer.port}`, {
    ...cookieAuth(token),
    transports: ['websocket'],
  });
  await waitFor(client, 'connect');
  return client;
}

describe('SocketStore', () => {
  let playerId: string;
  let playerToken: string;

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
    playerId = crypto.randomUUID();
    db.query(
      `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission) VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(playerId, roomId, sceneId, sceneId, 'Player', Permission.Player);
    playerToken = await PlayerAuthentication.signAccessToken({
      userId: playerId,
      roomId,
      name: 'Player',
      role: Permission.Player,
    });
  });

  describe('addSocket / getSockets', () => {
    test('getSockets returns the connected socket', async () => {
      const client = await connectClient(token);
      expect(SocketStore.getSockets({ roomId, userId: ownerId }).map((s) => s.id)).toEqual([
        client.id!,
      ]);
      client.disconnect();
    });

    test('getSockets is empty for an unknown user or room', async () => {
      const client = await connectClient(token);
      expect(SocketStore.getSockets({ roomId, userId: 'ghost' })).toEqual([]);
      expect(SocketStore.getSockets({ roomId: crypto.randomUUID(), userId: ownerId })).toEqual([]);
      client.disconnect();
    });

    test('keeps every connection of the same user', async () => {
      const first = await connectClient(token);
      const second = await connectClient(token);
      const ids = SocketStore.getSockets({ roomId, userId: ownerId }).map((s) => s.id);
      expect(ids.sort()).toEqual([first.id!, second.id!].sort());
      first.disconnect();
      second.disconnect();
    });

    test('getRoomSockets returns the sockets of all users', async () => {
      const ownerClient = await connectClient(token);
      const playerClient = await connectClient(playerToken);
      const ids = SocketStore.getRoomSockets(roomId).map((s) => s.id);
      expect(ids.sort()).toEqual([ownerClient.id!, playerClient.id!].sort());
      ownerClient.disconnect();
      playerClient.disconnect();
    });
  });

  describe('removeSocket', () => {
    test('answers whether the last connection of the user was removed', async () => {
      const first = await connectClient(token);
      const second = await connectClient(token);
      const [a, b] = SocketStore.getSockets({ roomId, userId: ownerId });
      expect(a && SocketStore.removeSocket({ roomId, userId: ownerId }, a)).toBe(false);
      expect(b && SocketStore.removeSocket({ roomId, userId: ownerId }, b)).toBe(true);
      expect(SocketStore.getSockets({ roomId, userId: ownerId })).toEqual([]);
      first.disconnect();
      second.disconnect();
    });

    test('a disconnect removes only that connection', async () => {
      const first = await connectClient(token);
      const second = await connectClient(token);
      const disconnected = waitFor(first, 'disconnect');
      first.disconnect();
      await disconnected;
      await Bun.sleep(20);
      expect(SocketStore.getSockets({ roomId, userId: ownerId }).map((s) => s.id)).toEqual([
        second.id!,
      ]);
      second.disconnect();
    });
  });

  describe('disconnect', () => {
    test('disconnects every connection of the user and removes them', async () => {
      const first = await connectClient(token);
      const second = await connectClient(token);
      const disconnected = Promise.all([
        waitFor(first, 'disconnect'),
        waitFor(second, 'disconnect'),
      ]);
      SocketStore.disconnect({ roomId, userId: ownerId });
      expect(SocketStore.getSockets({ roomId, userId: ownerId })).toEqual([]);
      await disconnected;
      expect(first.connected).toBe(false);
      expect(second.connected).toBe(false);
    });

    test('is a no-op when there is no socket for the user', () => {
      expect(() =>
        SocketStore.disconnect({ roomId: crypto.randomUUID(), userId: 'nobody' }),
      ).not.toThrow();
    });

    test('does not disconnect sockets for other users', async () => {
      const ownerClient = await connectClient(token);
      const playerClient = await connectClient(playerToken);

      SocketStore.disconnect({ roomId, userId: ownerId });
      expect(SocketStore.getSockets({ roomId, userId: playerId }).map((s) => s.id)).toEqual([
        playerClient.id!,
      ]);
      expect(playerClient.connected).toBe(true);

      ownerClient.disconnect();
      playerClient.disconnect();
    });
  });

  describe('presence', () => {
    test('lists the scenes of all connections and the one focused last', async () => {
      const first = await connectClient(token);
      const second = await connectClient(token);
      const third = await connectClient(token);
      const [a, b, c] = SocketStore.getSockets({ roomId, userId: ownerId });
      if (!a || !b || !c) throw new Error('socket missing');
      expect(SocketStore.presence({ roomId, userId: ownerId })).toEqual({
        userId: ownerId,
        sceneIds: [],
        focusedSceneId: null,
      });

      a.data.sceneId = 'scene-a';
      a.data.focusedAt = 1;
      b.data.sceneId = 'scene-b';
      b.data.focusedAt = 3;
      c.data.focusedAt = 5;
      expect(SocketStore.presence({ roomId, userId: ownerId })).toEqual({
        userId: ownerId,
        sceneIds: ['scene-a', 'scene-b'],
        focusedSceneId: 'scene-b',
      });

      first.disconnect();
      second.disconnect();
      third.disconnect();
    });
  });
});
