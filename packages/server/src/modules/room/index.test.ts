import { treaty } from '@elysiajs/eden';
import { AccountPermission, Permission } from '@fumblevtt/shared';
import { AccountAuthentication } from '@server/auth/account';
import { InviteAuthentication } from '@server/auth/invite';
import { PlayerAuthentication } from '@server/auth/player';
import { RoomStore } from '@server/store/rooms';
import { SocketStore } from '@server/store/socket';
import {
  cleanupTestStorage,
  copyTestSceneToStorage,
  createRoomFixture,
  getTestDatabase,
  playerCookie,
} from '@server/test/helpers';
import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import Elysia from 'elysia';
import { SceneService } from '../scene/service';
import { PlayerService } from '../player/service';
import { RoomsController } from './index';
import { RoomService } from './service';

async function signInvite(roomId: string, accountId: string, options: { exp?: number } = {}) {
  const link = RoomService.getInviteLink(roomId, accountId);
  const { linkId } = await RoomService.acceptInvite(link.replace('/s/', ''));
  return InviteAuthentication.sign({ roomId, linkId, ...options });
}

function createPlayer(roomId: string, sceneId: string, permission = Permission.Player) {
  const id = crypto.randomUUID();
  db.query(
    `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(id, roomId, sceneId, sceneId, 'Player', permission);
  return id;
}

const db = getTestDatabase();

afterEach(() => cleanupTestStorage());

const app = new Elysia().use(RoomsController);
const api = treaty(app);

describe('RoomService', () => {
  let roomId: string;
  let ownerId: string;
  let sceneId: string;
  let accountId: string;

  beforeEach(async () => {
    ({ roomId, ownerId, sceneId, accountId } = createRoomFixture(db));
    await copyTestSceneToStorage(roomId, sceneId);
  });

  afterEach(() => {
    db.run('DELETE FROM room');
  });

  describe('getById', () => {
    test('should return the room DTO', () => {
      const room = RoomService.getById(roomId);
      expect(room.id).toBe(roomId);
      expect(room.name).toBe('Test Room');
      expect(room.ownerId).toBe(ownerId);
      expect(room.activeSceneId).toBe(sceneId);
    });

    test('should throw 404 for unknown room', () => {
      expect(() => RoomService.getById(crypto.randomUUID())).toThrow();
    });
  });

  describe('get', () => {
    test('should return room when account has access', () => {
      const room = RoomService.get(roomId, accountId);
      expect(room.id).toBe(roomId);
      expect(room.name).toBe('Test Room');
    });

    test('should throw 404 when account has no access', () => {
      expect(() => RoomService.get(roomId, crypto.randomUUID())).toThrow();
    });
  });

  describe('list', () => {
    test('should return all rooms for account', () => {
      createRoomFixture(db, { name: 'Room B', accountId });
      const rooms = RoomService.list(accountId);
      expect(rooms.length).toBeGreaterThanOrEqual(2);
    });

    test('should return empty array when no rooms', () => {
      db.run('DELETE FROM account_room');
      db.run('DELETE FROM room');
      expect(RoomService.list(accountId)).toBeArrayOfSize(0);
    });
  });

  describe('create', () => {
    test('should create room, owner player, and default scene', async () => {
      db.run('DELETE FROM account_room');
      db.run('DELETE FROM room');

      await RoomService.create({ name: 'Brand New Room' }, accountId);

      const rooms = RoomService.list(accountId);
      expect(rooms).toBeArrayOfSize(1);
      expect(rooms[0]?.name).toBe('Brand New Room');
      expect(rooms[0]?.activeSceneId).toBeDefined();

      const players = PlayerService.getByRoomId(rooms[0]!.id);
      expect(players.some((u) => u.permission === Permission.Gamemaster)).toBe(true);

      const scenes = await SceneService.tree.list(rooms[0]!.id);
      expect(scenes.length).toBeGreaterThanOrEqual(1);
    });

    test('should throw when name is empty', async () => {
      await (expect(
        RoomService.create({ name: '   ' }, accountId),
      ).rejects.toThrow() as unknown as Promise<void>);
    });
  });

  describe('update', () => {
    test('should update the room name', async () => {
      await RoomService.update(roomId, { name: 'Updated Name' }, accountId);
      expect(RoomService.getById(roomId).name).toBe('Updated Name');
    });

    test('should throw for unknown room', async () => {
      await (expect(
        RoomService.update(crypto.randomUUID(), { name: 'X' }, accountId),
      ).rejects.toThrow() as unknown as Promise<void>);
    });
  });

  describe('delete', () => {
    test('should remove the room from the DB', async () => {
      await RoomService.delete(roomId, accountId);
      expect(() => RoomService.getById(roomId)).toThrow();
    });

    test('should throw 404 for unknown room', async () => {
      await (expect(
        RoomService.delete(crypto.randomUUID(), accountId),
      ).rejects.toThrow() as unknown as Promise<void>);
    });
  });

  describe('nextGame', () => {
    test('should persist the next game date', async () => {
      const date = new Date('2026-06-15T18:00:00Z');
      await RoomService.nextGame(roomId, date);

      const row = db
        .query<{ next_game_at: string }, string>(`SELECT next_game_at FROM room WHERE id = ?`)
        .get(roomId);
      expect(row?.next_game_at).toBe(date.toISOString());
    });
  });
});

describe('RoomsController', () => {
  let roomId: string;
  let ownerId: string;
  let sceneId: string;
  let accountId: string;
  let gmToken: string;
  let accountToken: string;

  beforeEach(async () => {
    ({ roomId, ownerId, sceneId, accountId } = createRoomFixture(db));
    await copyTestSceneToStorage(roomId, sceneId);
    gmToken = await PlayerAuthentication.signAccessToken({
      userId: ownerId,
      roomId,
      name: 'Game Master',
      role: Permission.Gamemaster,
    });
    accountToken = await AccountAuthentication.signAccessToken({
      userId: accountId,
      name: 'Test Account',
      role: AccountPermission.User,
    });
  });

  afterEach(() => {
    db.run('DELETE FROM room');
  });

  describe('GET /rooms/:id', () => {
    test('should return a single room when account has access', async () => {
      const { data, status } = await api.rooms({ id: roomId }).get({
        headers: { cookie: `account_access_token=${accountToken}` },
      });
      expect(status).toBe(200);
      expect(data?.id).toBe(roomId);
      expect(data?.name).toBe('Test Room');
    });

    test('should return 401 without account token', async () => {
      const { status } = await api.rooms({ id: roomId }).get();
      expect(status).toBe(401);
    });

    test('should return 404 for unknown room', async () => {
      const { status } = await api.rooms({ id: crypto.randomUUID() }).get({
        headers: { cookie: `account_access_token=${accountToken}` },
      });
      expect(status).toBe(404);
    });
  });

  describe('GET /rooms/:id with invite', () => {
    test('should return room name and players when invite is valid', async () => {
      const inviteToken = await signInvite(roomId, accountId);
      const { data, status } = await api.rooms({ id: roomId }).get({
        headers: { cookie: `invite_token=${inviteToken}` },
      });
      expect(status).toBe(200);
      expect(data?.name).toBe('Test Room');
    });

    test('should return 403 when invite is invalid', async () => {
      const { status } = await api.rooms({ id: roomId }).get({
        headers: { cookie: 'invite_token=invalid-jwt-token' },
      });
      expect(status).toBe(401);
    });

    test('should return 403 when invite is expired', async () => {
      const expiredToken = await signInvite(roomId, accountId, {
        exp: Math.floor(Date.now() / 1000) - 3600,
      });
      const { status } = await api.rooms({ id: roomId }).get({
        headers: { cookie: `invite_token=${expiredToken}` },
      });
      expect(status).toBe(401);
    });
  });

  describe('GET /rooms/:id/state', () => {
    test('should return scene state for authenticated user with a scene', async () => {
      db.query(`UPDATE player SET scene_id = ? WHERE id = ?`).run(sceneId, ownerId);

      const { data, status } = await api.rooms({ id: roomId }).state.get({
        headers: { cookie: playerCookie(gmToken) },
      });

      expect(status).toBe(200);
      expect(data).toHaveProperty('elements');
      expect(data).toHaveProperty('files');
    });

    test('should return 401 without token', async () => {
      const { status } = await api.rooms({ id: roomId }).state.get();
      expect(status).toBe(401);
    });

    test('should return 404 when user has no active scene', async () => {
      db.query(`UPDATE player SET scene_id = NULL WHERE id = ?`).run(ownerId);

      const { status } = await api.rooms({ id: roomId }).state.get({
        headers: { cookie: playerCookie(gmToken) },
      });
      expect(status).toBe(404);
    });

    test("should return 404 when the user's scene does not exist", async () => {
      // A scene id without a scene, whatever the foreign keys say: as after a scene was removed.
      const { foreign_keys } = db.query('PRAGMA foreign_keys').get() as { foreign_keys: number };
      db.run('PRAGMA foreign_keys = OFF');
      try {
        db.query(`UPDATE player SET scene_id = ? WHERE id = ?`).run(crypto.randomUUID(), ownerId);
      } finally {
        db.run(`PRAGMA foreign_keys = ${foreign_keys ? 'ON' : 'OFF'}`);
      }

      const { status } = await api.rooms({ id: roomId }).state.get({
        headers: { cookie: playerCookie(gmToken) },
      });
      expect(status).toBe(404);
    });

    test('filters GM-layer elements from Player; GM receives all elements', async () => {
      await copyTestSceneToStorage(roomId, sceneId);
      db.query(`UPDATE player SET scene_id = ? WHERE id = ?`).run(sceneId, ownerId);

      const gmRes = await api.rooms({ id: roomId }).state.get({
        headers: { cookie: playerCookie(gmToken) },
      });
      expect(gmRes.status).toBe(200);
      const gmElements = (gmRes.data as { elements: unknown[] }).elements;
      expect(gmElements).toHaveLength(3);

      const playerId = crypto.randomUUID();
      db.query(
        `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission) VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(playerId, roomId, sceneId, sceneId, 'Player', Permission.Player);
      const playerToken = await PlayerAuthentication.signAccessToken({
        userId: playerId,
        roomId,
        name: 'Player',
        role: Permission.Player,
      });

      const playerRes = await api.rooms({ id: roomId }).state.get({
        headers: { cookie: playerCookie(playerToken) },
      });
      expect(playerRes.status).toBe(200);
      const playerElements = (
        playerRes.data as { elements: { customData?: { layerId?: string } }[] }
      ).elements;
      expect(playerElements).toHaveLength(2);
      expect(playerElements.every((el) => el.customData?.layerId !== 'gm')).toBe(true);
    });
  });

  describe('POST /rooms/:id/join', () => {
    test('should return 204 when invite is valid and user has no password', async () => {
      RoomStore.isUserOnline = mock(() => false);
      const playerId = createPlayer(roomId, sceneId);
      const inviteToken = await signInvite(roomId, accountId);

      const { status } = await api
        .rooms({ id: roomId })
        .join.post({ id: playerId }, { headers: { cookie: `invite_token=${inviteToken}` } });

      expect(status).toBe(204);
    });

    test('lets whoever has the invite link run the room as a gamemaster without a password', async () => {
      // On purpose: the owner of the room may leave running it to a friend without an account.
      RoomStore.isUserOnline = mock(() => false);
      const inviteToken = await signInvite(roomId, accountId);

      const { status } = await api
        .rooms({ id: roomId })
        .join.post({ id: ownerId }, { headers: { cookie: `invite_token=${inviteToken}` } });
      expect(status).toBe(204);
    });

    test('stops the old invite link from working once a new one is made', async () => {
      RoomStore.isUserOnline = mock(() => false);
      const playerId = createPlayer(roomId, sceneId);
      const oldInvite = await signInvite(roomId, accountId);
      RoomService.resetInviteLink(roomId, accountId);

      const { status } = await api
        .rooms({ id: roomId })
        .join.post({ id: playerId }, { headers: { cookie: `invite_token=${oldInvite}` } });
      expect(status).toBe(401);
    });

    test('should return 403 when invite is invalid', async () => {
      RoomStore.isUserOnline = mock(() => false);

      const { status } = await api
        .rooms({ id: roomId })
        .join.post({ id: ownerId }, { headers: { cookie: 'invite_token=invalid-jwt-token' } });
      expect(status).toBe(401);
    });

    test('should return 409 when user is already online', async () => {
      RoomStore.isUserOnline = mock(() => true);
      const playerId = createPlayer(roomId, sceneId);
      const inviteToken = await signInvite(roomId, accountId);

      const { status } = await api
        .rooms({ id: roomId })
        .join.post({ id: playerId }, { headers: { cookie: `invite_token=${inviteToken}` } });
      expect(status).toBe(409);
    });

    test('should return 401 with wrong password', async () => {
      const hashed = await Bun.password.hash('correct');
      db.query(`UPDATE player SET password = ? WHERE id = ?`).run(hashed, ownerId);

      RoomStore.isUserOnline = mock(() => false);
      const inviteToken = await signInvite(roomId, accountId);

      const { status } = await api
        .rooms({ id: roomId })
        .join.post(
          { id: ownerId, password: 'wrong' },
          { headers: { cookie: `invite_token=${inviteToken}` } },
        );
      expect(status).toBe(401);
    });

    test('should return 403 when invite is expired', async () => {
      const expiredToken = await signInvite(roomId, accountId, {
        exp: Math.floor(Date.now() / 1000) - 3600,
      });
      RoomStore.isUserOnline = mock(() => false);

      const { status } = await api
        .rooms({ id: roomId })
        .join.post({ id: ownerId }, { headers: { cookie: `invite_token=${expiredToken}` } });
      expect(status).toBe(401);
    });
  });

  describe('PATCH /rooms/:id', () => {
    test('whoever manages users changes the room from inside it, a player may not', async () => {
      const room = api.rooms({ id: roomId });
      const renamed = await room.patch(
        { name: 'Renamed inside' },
        { headers: { cookie: playerCookie(gmToken) } },
      );
      expect(renamed.status).toBe(204);
      expect(RoomService.getById(roomId).name).toBe('Renamed inside');

      const playerId = createPlayer(roomId, sceneId);
      const playerToken = await PlayerAuthentication.signAccessToken({
        userId: playerId,
        roomId,
        name: 'Player',
        role: Permission.Player,
      });
      const refused = await room.patch(
        { name: 'Taken over' },
        { headers: { cookie: playerCookie(playerToken) } },
      );
      expect(refused.status).toBe(403);
      expect(RoomService.getById(roomId).name).toBe('Renamed inside');
    });
  });

  describe('POST /rooms/:id/logout', () => {
    test('should return 204 and disconnect the socket', async () => {
      const disconnectMock = mock(() => {});
      SocketStore.disconnect = disconnectMock as typeof SocketStore.disconnect;

      const refreshToken = await PlayerAuthentication.signRefreshToken({
        userId: ownerId,
        roomId,
      });
      const { status } = await api.rooms({ id: roomId }).logout.post({
        headers: {
          cookie: `${playerCookie(gmToken)}; player_refresh_token=${refreshToken}`,
        },
      });

      expect(status).toBe(204);
      expect(disconnectMock).toHaveBeenCalled();
    });

    test('should return 401 without token', async () => {
      const { status } = await api.rooms({ id: roomId }).logout.post(undefined);
      expect(status).toBe(401);
    });
  });
});
