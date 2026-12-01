import { SceneHosts } from '@server/board/scene-host';
import { treaty } from '@elysiajs/eden';
import { Permission, type ScenePresence, WebsocketEvents } from '@fumblevtt/shared';
import { PlayerAuthentication } from '@server/auth/player';
import { _clearRoomStateForTesting } from '@server/store/rooms';
import { SocketStore } from '@server/store/socket';
import {
  cleanupTestStorage,
  cookieAuth,
  copyTestSceneToStorage,
  createRoomFixture,
  getTestDatabase,
  initSocketServerForTests,
  type TestSocketServer,
  waitFor,
  playerCookie,
} from '@server/test/helpers';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import Elysia from 'elysia';
import { io as ioClient, type Socket } from 'socket.io-client';
import { ScenesController } from './index';
import { SceneService } from './service';

const db = getTestDatabase();
const api = treaty(new Elysia().use(ScenesController));

let socketServer: TestSocketServer;
beforeAll(async () => {
  socketServer = await initSocketServerForTests();
});
afterAll(() => socketServer.cleanup());

describe('POST /rooms/:id/scenes/:sceneId/summon', () => {
  let roomId: string;
  let gmId: string;
  let startSceneId: string;
  let targetSceneId: string;
  const clients: Socket[] = [];

  const sceneOf = (userId: string) =>
    db.query<{ scene_id: string }, [string]>(`SELECT scene_id FROM player WHERE id = ?`).get(userId)
      ?.scene_id;

  function addPlayer(role = Permission.Player) {
    const id = crypto.randomUUID();
    db.query(
      `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission) VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(id, roomId, startSceneId, startSceneId, role, role);
    return id;
  }

  const tokenOf = (userId: string, role: Permission) =>
    PlayerAuthentication.signAccessToken({ userId, roomId, name: role, role });
  const headersOf = async (userId: string, role: Permission) => ({
    cookie: playerCookie(await tokenOf(userId, role)),
  });

  async function connect(userId: string, role: Permission) {
    const client = ioClient(`http://localhost:${socketServer.port}`, {
      ...cookieAuth(await tokenOf(userId, role)),
      transports: ['websocket'],
    });
    clients.push(client);
    await waitFor(client, 'connect');
    await new Promise<void>((resolve) => client.emit(WebsocketEvents.ROOM_JOIN, () => resolve()));
    return client;
  }

  beforeEach(async () => {
    const fixture = createRoomFixture(db);
    roomId = fixture.roomId;
    gmId = fixture.ownerId;
    startSceneId = fixture.sceneId;
    await copyTestSceneToStorage(roomId, startSceneId);
    targetSceneId = crypto.randomUUID();
    SceneService.create({ roomId, sceneId: targetSceneId, name: 'Dungeon' });
  });

  afterEach(() => {
    for (const client of clients.splice(0)) client.disconnect();
    SocketStore.sockets = {};
    _clearRoomStateForTesting();
    SceneHosts._clearForTesting();
    db.run('DELETE FROM player WHERE room_id = ?', [roomId]);
    db.run('DELETE FROM room');
    cleanupTestStorage();
  });

  test('moves a connected player, and puts one who is not connected on the scene', async () => {
    const online = addPlayer();
    const offline = addPlayer();
    const bystander = addPlayer();
    const gm = await connect(gmId, Permission.Gamemaster);
    const onlineClient = await connect(online, Permission.Player);
    await connect(bystander, Permission.Player);

    const joined = waitFor<ScenePresence>(onlineClient, WebsocketEvents.SCENE_PRESENCE);
    const { status } = await api
      .rooms({ id: roomId })
      .scenes({ sceneId: targetSceneId })
      .summon.post(
        { userIds: [online, offline] },
        { headers: await headersOf(gmId, Permission.Gamemaster) },
      );

    expect(status).toBe(204);
    expect(await joined).toEqual({
      userId: online,
      sceneIds: [targetSceneId],
      focusedSceneId: targetSceneId,
    });
    expect(SocketStore.getSockets({ roomId, userId: online })[0]?.data.sceneId).toBe(targetSceneId);
    expect(sceneOf(online)).toBe(targetSceneId);
    expect(sceneOf(offline)).toBe(targetSceneId);
    // Only those summoned move; the room's scene stays.
    expect(sceneOf(bystander)).toBe(startSceneId);
    expect(SocketStore.getSockets({ roomId, userId: gmId })[0]?.data.sceneId).toBe(startSceneId);
    gm.disconnect();
  });

  test('tells the room about a player who is not connected, so their scene shows', async () => {
    const offline = addPlayer();
    const gm = await connect(gmId, Permission.Gamemaster);
    const updated = waitFor(gm, WebsocketEvents.USER_UPDATE);

    await api
      .rooms({ id: roomId })
      .scenes({ sceneId: targetSceneId })
      .summon.post(
        { userIds: [offline] },
        { headers: await headersOf(gmId, Permission.Gamemaster) },
      );

    expect(await updated).toEqual(['update', [offline]]);
  });

  test('moves nobody if one of the players is not in the room', async () => {
    const player = addPlayer();
    const { status } = await api
      .rooms({ id: roomId })
      .scenes({ sceneId: targetSceneId })
      .summon.post(
        { userIds: [player, crypto.randomUUID()] },
        { headers: await headersOf(gmId, Permission.Gamemaster) },
      );

    expect(status).toBe(404);
    expect(sceneOf(player)).toBe(startSceneId);
  });

  test('is not for players', async () => {
    const player = addPlayer();
    const { status } = await api
      .rooms({ id: roomId })
      .scenes({ sceneId: targetSceneId })
      .summon.post({ userIds: [player] }, { headers: await headersOf(player, Permission.Player) });

    expect(status).toBe(403);
    expect(sceneOf(player)).toBe(startSceneId);
  });
});
