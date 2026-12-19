import { treaty } from '@elysiajs/eden';
import { Permission, WebsocketEvents } from '@fumblevtt/shared';
import { PlayerAuthentication } from '@server/auth/player';
import { RoomStore } from '@server/store/rooms';
import { SocketStore } from '@server/store/socket';
import {
  cleanupTestStorage,
  cookieAuth,
  copyTestSceneToStorage,
  createRoomFixture,
  getTestDatabase,
  initSocketServerForTests,
  waitFor,
  playerCookie,
} from '@server/test/helpers';
import type { TestSocketServer } from '@server/test/helpers';
import type { Database } from 'bun:sqlite';
import { SceneHosts } from '@server/board/scene-host';
import { LobbyTicket } from '@server/auth/lobby';
import { afterEach, beforeAll, afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';
import Elysia from 'elysia';
import { io as ioClient } from 'socket.io-client';
import { RoomService } from '../room/service';
import { SceneService } from '../scene/service';
import { PlayersController } from './index';
import { PlayerModel } from './model';
import { PlayerService } from './service';

const db = getTestDatabase();

// Some tests replace RoomStore.getRoom. Restore it, so the mock does not leak into other test files.
const getRoom = RoomStore.getRoom.bind(RoomStore);
afterEach(() => {
  RoomStore.getRoom = getRoom;
});

let socketServer: TestSocketServer;
beforeAll(async () => {
  socketServer = await initSocketServerForTests();
});
afterAll(() => socketServer.cleanup());

beforeEach(() => {});
afterEach(() => cleanupTestStorage());

const app = new Elysia().use(PlayersController);
const api = treaty(app);

function insertUser(
  db: Database,
  opts: {
    id: string;
    roomId: string;
    name: string;
    permission: Permission;
    sceneId?: string | null;
    password?: string | null;
  },
): void {
  db.query(
    `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission, password)
     VALUES ($id, $roomId, $sceneId, $activeSceneId, $name, $permission, $password)`,
  ).run({
    $id: opts.id,
    $roomId: opts.roomId,
    $sceneId: opts.sceneId ?? null,
    $activeSceneId: opts.sceneId ?? null,
    $name: opts.name,
    $permission: opts.permission,
    $password: opts.password ?? null,
  });
}

describe('UserService', () => {
  let testRoomId: string;
  let testUserId: string;
  let testSceneId: string;

  beforeEach(async () => {
    testRoomId = crypto.randomUUID();
    testUserId = crypto.randomUUID();
    const fixture = createRoomFixture(db, { roomId: testRoomId });
    testSceneId = fixture.sceneId;
    await copyTestSceneToStorage(testRoomId, testSceneId);
    RoomStore.getRoom = mock(() => ({ users: {}, scenes: {} }));
  });

  afterEach(() => {
    db.run('DELETE FROM room');
  });

  describe('createUser', () => {
    test('should create a new user', async () => {
      const token = await PlayerAuthentication.signAccessToken({
        userId: RoomService.getById(testRoomId).ownerId,
        roomId: testRoomId,
        name: 'GM',
        role: Permission.Gamemaster,
      });
      const client = ioClient(`http://localhost:${socketServer.port}`, {
        ...cookieAuth(token),
        transports: ['websocket'],
      });
      try {
        await waitFor(client, 'connect');
        await new Promise<void>((resolve) =>
          client.emit(WebsocketEvents.ROOM_JOIN, () => resolve()),
        );

        const userData = {
          roomId: testRoomId,
          name: 'Test User',
          permission: Permission.Player,
        };
        const user = await PlayerService.create(userData);

        expect(user).toBeDefined();
        if (!user) throw new Error('Expected created user');
        expect(user.name).toBe('Test User');
        expect(user.permission).toBe(Permission.Player);
        expect(user.roomId).toBe(testRoomId);
        expect(user.id).toBeDefined();

        const payload = await waitFor<[string, string]>(client, WebsocketEvents.USER_UPDATE);
        expect(payload).toEqual(['create', user.id]);
      } finally {
        client.disconnect();
        SocketStore.sockets = {};
      }
    });

    test('should create user with Gamemaster permission', async () => {
      const userData = {
        roomId: testRoomId,
        name: 'GM User',
        permission: Permission.Gamemaster,
      };

      const user = await PlayerService.create(userData);

      if (!user) throw new Error('Expected created user');
      expect(user.permission).toBe(Permission.Gamemaster);
    });
  });

  describe('get and getEntityById', () => {
    beforeEach(() => {
      insertUser(db, {
        id: testUserId,
        roomId: testRoomId,
        name: 'Test User',
        permission: Permission.Player,
      });
    });

    test('get should return UserDTO', () => {
      const user = PlayerService.get({ userId: testUserId, roomId: testRoomId });

      expect(user).toBeDefined();
      if (!user) throw new Error('Expected user');
      expect(user.id).toBe(testUserId);
      expect(user.name).toBe('Test User');
      expect(user.permission).toBe(Permission.Player);
      expect(user.isOnline).toBe(false);
      expect(user.isPasswordProtected).toBe(false);
    });

    test('getEntityById should return database entity', () => {
      const entity = PlayerService.getEntity({ userId: testUserId, roomId: testRoomId });

      expect(entity).toBeDefined();
      if (!entity) throw new Error('Expected user entity');
      expect(entity.id).toBe(testUserId);
      expect(entity.name).toBe('Test User');
      expect(entity.room_id).toBe(testRoomId);
    });

    test('should return null for non-existent user', () => {
      expect(PlayerService.get({ userId: 'nonexistent', roomId: testRoomId })).toBeNull();
    });
  });

  describe('getUsersByRoomId', () => {
    beforeEach(() => {
      insertUser(db, {
        id: crypto.randomUUID(),
        roomId: testRoomId,
        name: 'User 1',
        permission: Permission.Gamemaster,
      });
      insertUser(db, {
        id: crypto.randomUUID(),
        roomId: testRoomId,
        name: 'User 2',
        permission: Permission.Player,
      });
    });

    test('should return all users in a room', () => {
      const users = PlayerService.getByRoomId(testRoomId);

      // 3 = Room Owner (from insertRoom) + User 1 + User 2
      expect(users).toBeArrayOfSize(3);
      expect(users.every((u) => u.roomId === testRoomId)).toBe(true);
    });

    test('should return empty array for unknown room id', () => {
      const unknownRoomId = crypto.randomUUID();
      const users = PlayerService.getByRoomId(unknownRoomId);

      expect(users).toBeArrayOfSize(0);
    });
  });

  describe('login', () => {
    test('should login user without password', async () => {
      insertUser(db, {
        id: testUserId,
        roomId: testRoomId,
        name: 'Test User',
        permission: Permission.Player,
      });

      const result = await PlayerService.login({ userId: testUserId, roomId: testRoomId });

      expect(result).toBeDefined();
      expect(result.id).toBe(testUserId);
    });

    test('should login user with correct password', async () => {
      const hashedPassword = await Bun.password.hash('testpassword');
      insertUser(db, {
        id: testUserId,
        roomId: testRoomId,
        name: 'Test User',
        permission: Permission.Player,
        password: hashedPassword,
      });

      const result = await PlayerService.login({
        userId: testUserId,
        roomId: testRoomId,
        password: 'testpassword',
      });

      expect(result.id).toBe(testUserId);
    });

    test('should reject incorrect password', async () => {
      const hashedPassword = await Bun.password.hash('testpassword');
      insertUser(db, {
        id: testUserId,
        roomId: testRoomId,
        name: 'Test User',
        permission: Permission.Player,
        password: hashedPassword,
      });

      return expect(
        PlayerService.login({
          userId: testUserId,
          roomId: testRoomId,
          password: 'wrongpassword',
        }),
      ).rejects.toMatchObject({ status: 401 });
    });

    test('should throw when password required but not provided', async () => {
      const hashedPassword = await Bun.password.hash('testpassword');
      insertUser(db, {
        id: testUserId,
        roomId: testRoomId,
        name: 'Test User',
        permission: Permission.Player,
        password: hashedPassword,
      });

      return expect(
        PlayerService.login({ userId: testUserId, roomId: testRoomId }),
      ).rejects.toMatchObject({ status: 401 });
    });
  });

  describe('navigate', () => {
    let testSceneId: string;

    test('should update user scene in DB and move the connection', async () => {
      testSceneId = crypto.randomUUID();
      SceneService.create({ roomId: testRoomId, sceneId: testSceneId, name: 'Target' });
      insertUser(db, {
        id: testUserId,
        roomId: testRoomId,
        name: 'Test User',
        permission: Permission.Player,
        sceneId: RoomService.getById(testRoomId).activeSceneId,
      });

      const { _clearRoomStateForTesting } = await import('@server/store/rooms');
      _clearRoomStateForTesting();
      SceneHosts._clearForTesting();

      const token = await PlayerAuthentication.signAccessToken({
        userId: testUserId,
        roomId: testRoomId,
        name: 'Test User',
        role: Permission.Player,
      });
      const client = ioClient(`http://localhost:${socketServer.port}`, {
        ...cookieAuth(token),
      });

      try {
        await waitFor(client, 'connect');
        await new Promise<void>((resolve) =>
          client.emit(WebsocketEvents.ROOM_JOIN, () => resolve()),
        );
        const moved = waitFor<{ sceneId: string }>(client, WebsocketEvents.SCENE_MOVED);

        await PlayerService.navigate({
          roomId: testRoomId,
          sceneId: testSceneId,
          userId: testUserId,
        });

        const user = PlayerService.getEntity({ userId: testUserId, roomId: testRoomId });
        if (!user) throw new Error('Expected user entity');
        expect(user.scene_id).toBe(testSceneId);
        expect((await moved).sceneId).toBe(testSceneId);
        expect(
          SocketStore.getSockets({ userId: testUserId, roomId: testRoomId }).map(
            (socket) => socket.data.sceneId,
          ),
        ).toEqual([testSceneId]);
      } finally {
        client.disconnect();
        SocketStore.sockets = {};
      }
    });
  });

  describe('updateUsers', () => {
    test('should update existing users', async () => {
      const existingUserId = crypto.randomUUID();
      insertUser(db, {
        id: existingUserId,
        roomId: testRoomId,
        name: 'Old Name',
        permission: Permission.Player,
      });

      await PlayerService.updateUsers({
        roomId: testRoomId,
        users: [
          {
            id: existingUserId,
            name: 'Updated Name',
            permission: Permission.Gamemaster,
          },
        ],
      });

      const user = PlayerService.getEntity({ userId: existingUserId, roomId: testRoomId });
      if (!user) throw new Error('Expected updated user');
      expect(user.name).toBe('Updated Name');
      expect(user.permission).toBe(Permission.Gamemaster);
    });

    test('should create new users without id', async () => {
      await PlayerService.updateUsers({
        roomId: testRoomId,
        users: [
          {
            name: 'New User',
            permission: Permission.Gamemaster,
          },
        ],
      });

      const users = PlayerService.getByRoomId(testRoomId);
      // 2 = Room Owner (from insertRoom) + New User
      expect(users.find((u) => u.name === 'New User')).toBeDefined();
    });

    test('should hash passwords when provided', async () => {
      await PlayerService.updateUsers({
        roomId: testRoomId,
        users: [
          {
            name: 'Secured User',
            permission: Permission.Gamemaster,
            password: 'mysecret',
          },
        ],
      });

      const users = PlayerService.getByRoomId(testRoomId);
      const securedUser = users.find((u) => u.name === 'Secured User')!;
      const entity = PlayerService.getEntity({ userId: securedUser.id, roomId: testRoomId });
      if (!entity) throw new Error('Expected secured user entity');

      expect(entity.password).toBeDefined();
      expect(entity.password).not.toBe('mysecret');
      expect(securedUser.isPasswordProtected).toBe(true);
    });

    test('should keep, remove or replace existing passwords', async () => {
      const keepId = crypto.randomUUID();
      const removeId = crypto.randomUUID();
      const hashed = await Bun.password.hash('secret');
      insertUser(db, {
        id: keepId,
        roomId: testRoomId,
        name: 'Keep',
        permission: Permission.Gamemaster,
        password: hashed,
      });
      insertUser(db, {
        id: removeId,
        roomId: testRoomId,
        name: 'Remove',
        permission: Permission.Player,
        password: hashed,
      });

      await PlayerService.updateUsers({
        roomId: testRoomId,
        users: [
          { id: keepId, name: 'Keep', permission: Permission.Gamemaster, password: '' },
          { id: removeId, name: 'Remove', permission: Permission.Player, password: null },
        ],
      });

      expect(PlayerService.getEntity({ userId: keepId, roomId: testRoomId })?.password).toBe(
        hashed,
      );
      expect(
        PlayerService.getEntity({ userId: removeId, roomId: testRoomId })?.password,
      ).toBeNull();
    });

    test('should throw error if no Gamemaster', async () => {
      await expect(
        PlayerService.updateUsers({
          roomId: testRoomId,
          users: [
            {
              name: 'Player Only',
              permission: Permission.Player,
            },
          ],
        }),
      ).rejects.toThrow('At least one user must have Gamemaster permission.');
    });

    test('should emit USER_UPDATE event', async () => {
      const token = await PlayerAuthentication.signAccessToken({
        userId: RoomService.getById(testRoomId).ownerId,
        roomId: testRoomId,
        name: 'GM',
        role: Permission.Gamemaster,
      });
      const client = ioClient(`http://localhost:${socketServer.port}`, {
        ...cookieAuth(token),
      });
      try {
        await waitFor(client, 'connect');
        await new Promise<void>((resolve) =>
          client.emit(WebsocketEvents.ROOM_JOIN, () => resolve()),
        );

        await PlayerService.updateUsers({
          roomId: testRoomId,
          users: [
            {
              name: 'New User',
              permission: Permission.Gamemaster,
            },
          ],
        });

        const payload = await waitFor<[string, unknown]>(client, WebsocketEvents.USER_UPDATE);
        expect(payload[0]).toBe('update');
        expect(Array.isArray(payload[1])).toBe(true);
      } finally {
        client.disconnect();
        SocketStore.sockets = {};
      }
    });
  });

  describe('deleteUser', () => {
    test('should delete a player user', () => {
      const playerId = crypto.randomUUID();
      const gmId = crypto.randomUUID();
      insertUser(db, {
        id: gmId,
        roomId: testRoomId,
        name: 'GM',
        permission: Permission.Gamemaster,
      });
      insertUser(db, {
        id: playerId,
        roomId: testRoomId,
        name: 'Player',
        permission: Permission.Player,
      });

      PlayerService.deleteUser({ userId: playerId, roomId: testRoomId });

      const users = PlayerService.getByRoomId(testRoomId);
      expect(users.find((u) => u.id === playerId)).toBeUndefined();
      expect(users.find((u) => u.id === gmId)).toBeDefined();
    });

    test('should throw error when deleting last Gamemaster', () => {
      const gmId = crypto.randomUUID();
      insertUser(db, {
        id: gmId,
        roomId: testRoomId,
        name: 'GM',
        permission: Permission.Gamemaster,
      });
      db.query(`DELETE FROM player WHERE room_id = ? AND permission = ? AND id != ?`).run(
        testRoomId,
        Permission.Gamemaster,
        gmId,
      );

      expect(() => {
        PlayerService.deleteUser({ userId: gmId, roomId: testRoomId });
      }).toThrow();
    });

    test('should disconnect socket when user is online', () => {
      const playerId = crypto.randomUUID();
      const gmId = crypto.randomUUID();
      insertUser(db, {
        id: gmId,
        roomId: testRoomId,
        name: 'GM',
        permission: Permission.Gamemaster,
      });
      insertUser(db, {
        id: playerId,
        roomId: testRoomId,
        name: 'Player',
        permission: Permission.Player,
      });

      const mockSocket = {
        id: 'socket-123',
        disconnect: mock(() => {}),
      };

      SocketStore.sockets = { [testRoomId]: { [playerId]: new Set([mockSocket as any]) } };

      try {
        PlayerService.deleteUser({ userId: playerId, roomId: testRoomId });
        expect(mockSocket.disconnect).toHaveBeenCalled();
      } finally {
        SocketStore.sockets = {};
      }
    });
  });
});

describe('UsersController', () => {
  let testRoomId: string;
  let testUserId: string;
  let testToken: string;

  beforeEach(async () => {
    testRoomId = crypto.randomUUID();
    testUserId = crypto.randomUUID();
    createRoomFixture(db, { roomId: testRoomId });
    insertUser(db, {
      id: testUserId,
      roomId: testRoomId,
      name: 'Test GM',
      permission: Permission.Gamemaster,
    });

    testToken = await PlayerAuthentication.signAccessToken({
      userId: testUserId,
      roomId: testRoomId,
      name: 'Test GM',
      role: Permission.Gamemaster,
    });

    RoomStore.getRoom = mock(() => ({ users: {}, scenes: {} }));
  });

  afterEach(() => {
    db.run('DELETE FROM room');
  });

  describe('GET /rooms/:id/players/me', () => {
    test('should return the authenticated user', async () => {
      const { data, status } = await api.rooms({ id: testRoomId }).players.me.get({
        headers: { cookie: playerCookie(testToken) },
      });

      expect(status).toBe(200);
      expect(data!.id).toBe(testUserId);
      expect(data!.name).toBe('Test GM');
    });

    test('should return 401 without a token', async () => {
      const { status } = await api.rooms({ id: testRoomId }).players.me.get();

      expect(status).toBe(401);
    });
  });

  describe('GET /rooms/:id/users', () => {
    test('should return all users in a room', async () => {
      const { data, status } = await api
        .rooms({ id: testRoomId })
        .users.get({ headers: { cookie: playerCookie(testToken) } });

      expect(status).toBe(200);
      expect(Array.isArray(data)).toBe(true);
      expect(data!.length).toBeGreaterThan(0);
    });

    test('should return 401 to those who may not see the room', async () => {
      const { status } = await api.rooms({ id: testRoomId }).users.get();
      expect(status).toBe(401);
    });
  });

  describe('GET /rooms/:id/lobby-ticket', () => {
    test('issues a ticket for the lobby socket to those who may see the room', async () => {
      const { data, status } = await api
        .rooms({ id: testRoomId })
        ['lobby-ticket'].get({ headers: { cookie: playerCookie(testToken) } });
      expect(status).toBe(200);
      expect(LobbyTicket.verify(data ?? '', testRoomId)).toBe(true);
    });

    test('refuses a ticket to those who may not see the room', async () => {
      const { status } = await api.rooms({ id: testRoomId })['lobby-ticket'].get();
      expect(status).toBe(401);
    });
  });

  describe('POST /rooms/:id/users', () => {
    test('should create a new user as Gamemaster', async () => {
      const { status } = await api
        .rooms({ id: testRoomId })
        .users.post(
          { name: 'New Player', permission: Permission.Player },
          { headers: { cookie: playerCookie(testToken) } },
        );

      expect(status).toBe(204);
      expect(
        PlayerService.getByRoomId(testRoomId).find((u) => u.name === 'New Player'),
      ).toBeDefined();
    });

    test('should return 403 for a non-Gamemaster', async () => {
      const playerId = crypto.randomUUID();
      insertUser(db, {
        id: playerId,
        roomId: testRoomId,
        name: 'Player',
        permission: Permission.Player,
      });

      const playerToken = await PlayerAuthentication.signAccessToken({
        userId: playerId,
        roomId: testRoomId,
        name: 'Player',
        role: Permission.Player,
      });

      const { status } = await api
        .rooms({ id: testRoomId })
        .users.post(
          { name: 'Unauthorized User', permission: Permission.Player },
          { headers: { cookie: playerCookie(playerToken) } },
        );

      expect(status).toBe(403);
    });
  });

  describe('PATCH /rooms/:id/users', () => {
    test('should bulk-update users as Gamemaster', async () => {
      const playerId = crypto.randomUUID();
      insertUser(db, {
        id: playerId,
        roomId: testRoomId,
        name: 'Player',
        permission: Permission.Player,
      });

      const { status } = await api.rooms({ id: testRoomId }).users.patch(
        {
          users: [
            { id: testUserId, name: 'Updated GM', permission: Permission.Gamemaster },
            { id: playerId, name: 'Updated Player', permission: Permission.Assistant },
          ],
        },
        { headers: { cookie: playerCookie(testToken) } },
      );

      expect(status).toBe(204);

      const updated = PlayerService.get({ userId: playerId, roomId: testRoomId });
      if (!updated) throw new Error('Expected updated player');
      expect(updated.name).toBe('Updated Player');
      expect(updated.permission).toBe(Permission.Assistant);
    });

    test('should return 403 for a non-Gamemaster', async () => {
      const playerId = crypto.randomUUID();
      insertUser(db, {
        id: playerId,
        roomId: testRoomId,
        name: 'Player',
        permission: Permission.Player,
      });
      const playerToken = await PlayerAuthentication.signAccessToken({
        userId: playerId,
        roomId: testRoomId,
        name: 'Player',
        role: Permission.Player,
      });
      const { status } = await api
        .rooms({ id: testRoomId })
        .users.patch(
          { users: [{ id: testUserId, name: 'Hacked Name', permission: Permission.Gamemaster }] },
          { headers: { cookie: playerCookie(playerToken) } },
        );

      expect(status).toBe(403);
    });
  });

  describe('DELETE /rooms/:id/users/:userId', () => {
    test('should delete a user as Gamemaster', async () => {
      const playerId = crypto.randomUUID();
      insertUser(db, {
        id: playerId,
        roomId: testRoomId,
        name: 'Player',
        permission: Permission.Player,
      });

      const { status } = await api
        .rooms({ id: testRoomId })
        .users({ userId: playerId })
        .delete(undefined, {
          headers: { cookie: playerCookie(testToken) },
        });

      expect(status).toBe(204);
      expect(PlayerService.get({ userId: playerId, roomId: testRoomId })).toBeNull();
    });

    test('should return 403 for a non-Gamemaster', async () => {
      const playerId = crypto.randomUUID();
      const otherPlayerId = crypto.randomUUID();
      insertUser(db, {
        id: playerId,
        roomId: testRoomId,
        name: 'Player',
        permission: Permission.Player,
      });
      insertUser(db, {
        id: otherPlayerId,
        roomId: testRoomId,
        name: 'Other Player',
        permission: Permission.Player,
      });

      const playerToken = await PlayerAuthentication.signAccessToken({
        userId: playerId,
        roomId: testRoomId,
        name: 'Player',
        role: Permission.Player,
      });

      const { status } = await api
        .rooms({ id: testRoomId })
        .users({ userId: otherPlayerId })
        .delete(undefined, {
          headers: { cookie: playerCookie(playerToken) },
        });

      expect(status).toBe(403);
    });
  });
});

describe('UserModel', () => {
  test('fromEntity should convert database entity to DTO', () => {
    const testRoomId = crypto.randomUUID();
    const testUserId = crypto.randomUUID();

    RoomStore.getRoom = mock(() => ({
      users: { 'socket-1': testUserId },
      scenes: {},
    }));

    const entity: PlayerModel.Entity = {
      id: testUserId,
      room_id: testRoomId,
      scene_id: 'scene-123',
      active_scene_id: 'scene-123',
      name: 'Test User',
      permission: Permission.Player,
      password: undefined,
      avatar: undefined,
      created_at: new Date(),
      updated_at: new Date(),
    };

    const dto = PlayerModel.fromEntity(entity);

    expect(dto.id).toBe(testUserId);
    expect(dto.roomId).toBe(testRoomId);
    expect(dto.sceneId).toBe('scene-123');
    expect(dto.name).toBe('Test User');
    expect(dto.permission).toBe(Permission.Player);
    expect(dto.isOnline).toBe(true);
    expect(dto.isPasswordProtected).toBe(false);
  });

  test('fromEntity should detect password protection', () => {
    const testRoomId = crypto.randomUUID();
    const testUserId = crypto.randomUUID();

    RoomStore.getRoom = mock(() => ({
      users: {},
      scenes: {},
    }));

    const entity: PlayerModel.Entity = {
      id: testUserId,
      room_id: testRoomId,
      scene_id: 'scene-123',
      active_scene_id: 'scene-123',
      name: 'Test User',
      permission: Permission.Player,
      password: 'hashed_password',
      avatar: undefined,
      created_at: new Date(),
      updated_at: new Date(),
    };

    const dto = PlayerModel.fromEntity(entity);

    expect(dto.isPasswordProtected).toBe(true);
    expect(dto.isOnline).toBe(false);
  });
});
