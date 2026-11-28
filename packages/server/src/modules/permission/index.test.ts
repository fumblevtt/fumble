import { treaty } from '@elysiajs/eden';
import {
  Permission,
  ROLE_PERMISSION_DEFAULTS,
  RolePermission,
  WebsocketEvents,
} from '@fumblevtt/shared';
import { PlayerAuthentication } from '@server/auth/player';
import {
  cleanupTestStorage,
  cookieAuth,
  createRoomFixture,
  getTestDatabase,
  initSocketServerForTests,
  type TestSocketServer,
  playerCookie,
  waitFor,
} from '@server/test/helpers';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import Elysia from 'elysia';
import { io as ioClient } from 'socket.io-client';
import { PlayersController } from '../player';
import { ScenesController } from '../scene';
import { PermissionsController } from './index';
import { PermissionService } from './service';

const db = getTestDatabase();
const api = treaty(
  new Elysia().use(PermissionsController).use(ScenesController).use(PlayersController),
);

let roomId: string;
let gmId: string;

let socketServer: TestSocketServer;
beforeAll(async () => {
  socketServer = await initSocketServerForTests();
});
afterAll(() => socketServer.cleanup());

async function player(role: Permission, userId: string = crypto.randomUUID()) {
  if (userId !== gmId) {
    db.query(`INSERT INTO player (id, room_id, name, permission) VALUES (?, ?, ?, ?)`).run(
      userId,
      roomId,
      role,
      role,
    );
  }
  const token = await PlayerAuthentication.signAccessToken({ userId, roomId, name: role, role });
  return { userId, token, headers: { cookie: playerCookie(token) } };
}

beforeEach(() => {
  ({ roomId, ownerId: gmId } = createRoomFixture(db));
});

afterEach(() => {
  db.run('DELETE FROM role_permission');
  db.run('DELETE FROM player');
  db.run('DELETE FROM room');
  PermissionService.clearCache();
  cleanupTestStorage();
});

describe('permissions', () => {
  test('are the defaults until the gamemaster sets them, for everyone in the room to read', async () => {
    const { headers } = await player(Permission.Viewer);
    const { data } = await api.rooms({ id: roomId }).permissions.get({ headers });
    expect(data).toEqual(ROLE_PERMISSION_DEFAULTS);
  });

  test('are set by the gamemaster, but the gamemaster’s own stay', async () => {
    const { headers } = await player(Permission.Gamemaster, gmId);
    const { data, status } = await api.rooms({ id: roomId }).permissions.put(
      {
        [Permission.Player]: { [RolePermission.NavigateScenes]: true },
        [Permission.Assistant]: { [RolePermission.Draw]: false },
        [Permission.Gamemaster]: { [RolePermission.Draw]: false },
      },
      { headers },
    );

    expect(status).toBe(200);
    expect(data?.[Permission.Player][RolePermission.NavigateScenes]).toBe(true);
    expect(data?.[Permission.Player][RolePermission.Draw]).toBe(true);
    expect(data?.[Permission.Assistant][RolePermission.Draw]).toBe(false);
    expect(data?.[Permission.Gamemaster][RolePermission.Draw]).toBe(true);
    expect(PermissionService.get(roomId)).toEqual(data!);
  });

  test('are set by an assistant for player and viewer roles', async () => {
    const { headers } = await player(Permission.Assistant);
    const { data, status } = await api.rooms({ id: roomId }).permissions.put(
      {
        [Permission.Player]: { [RolePermission.Draw]: false },
        [Permission.Viewer]: { [RolePermission.Ping]: true },
      },
      { headers },
    );

    expect(status).toBe(200);
    expect(data?.[Permission.Player][RolePermission.Draw]).toBe(false);
    expect(data?.[Permission.Viewer][RolePermission.Ping]).toBe(true);
    expect(data?.[Permission.Assistant]).toEqual(ROLE_PERMISSION_DEFAULTS[Permission.Assistant]);
    expect(data?.[Permission.Gamemaster]).toEqual(ROLE_PERMISSION_DEFAULTS[Permission.Gamemaster]);
  });

  test('notifies room clients of permission changes', async () => {
    const { headers } = await player(Permission.Gamemaster, gmId);
    const recipient = await player(Permission.Assistant);
    const client = ioClient(`http://localhost:${socketServer.port}`, {
      ...cookieAuth(recipient.token),
      auth: { roomId, sceneId: null },
      transports: ['websocket'],
    });

    try {
      await waitFor(client, 'connect');
      await new Promise<void>((resolve) => client.emit(WebsocketEvents.ROOM_JOIN, () => resolve()));
      const received = waitFor(client, WebsocketEvents.PERMISSIONS_UPDATE);
      const { status } = await api
        .rooms({ id: roomId })
        .permissions.put({ [Permission.Player]: { [RolePermission.Draw]: false } }, { headers });

      expect(status).toBe(200);
      await received;
    } finally {
      client.disconnect();
    }
  });

  test('assistants cannot change gamemaster or assistant permissions', async () => {
    const { headers } = await player(Permission.Assistant);
    for (const role of [Permission.Gamemaster, Permission.Assistant]) {
      const { status } = await api.rooms({ id: roomId }).permissions.put(
        {
          [Permission.Player]: { [RolePermission.Draw]: false },
          [role]: { [RolePermission.Draw]: false },
        },
        { headers },
      );
      expect(status).toBe(403);
      expect(PermissionService.get(roomId)).toEqual(ROLE_PERMISSION_DEFAULTS);
    }
  });

  test('are not set by players', async () => {
    const { headers } = await player(Permission.Player);
    const { status } = await api
      .rooms({ id: roomId })
      .permissions.put({ [Permission.Player]: { [RolePermission.Draw]: false } }, { headers });
    expect(status).toBe(403);
  });
});

describe('navigating scenes', () => {
  test('is for the roles allowed to', async () => {
    const { headers } = await player(Permission.Player);
    const scenes = api.rooms({ id: roomId }).scenes;
    expect((await scenes.get({ headers })).status).toBe(403);

    PermissionService.set(roomId, {
      ...ROLE_PERMISSION_DEFAULTS,
      [Permission.Player]: {
        ...ROLE_PERMISSION_DEFAULTS[Permission.Player],
        [RolePermission.NavigateScenes]: true,
      },
    });
    expect((await scenes.get({ headers })).status).toBe(200);
    // Changing the scenes stays with gamemasters and assistants.
    expect((await scenes.post({ name: 'Mine' }, { headers })).status).toBe(403);
  });
});

describe('managing users', () => {
  test('is for the roles allowed to', async () => {
    const { headers } = await player(Permission.Player);
    const users = api.rooms({ id: roomId }).users;
    const { status } = await users.post(
      { name: 'Newcomer', permission: Permission.Player },
      { headers },
    );
    expect(status).toBe(403);
  });

  test('lets an assistant manage players, but not gamemasters', async () => {
    const { headers } = await player(Permission.Assistant);
    const users = api.rooms({ id: roomId }).users;

    expect(
      (await users.post({ name: 'Newcomer', permission: Permission.Player }, { headers })).status,
    ).toBe(204);
    expect(
      (await users.post({ name: 'Usurper', permission: Permission.Gamemaster }, { headers }))
        .status,
    ).toBe(403);

    const gm = db
      .query<{ name: string }, [string]>(`SELECT name FROM player WHERE id = ?`)
      .get(gmId)!;
    const demote = await users.patch(
      { users: [{ id: gmId, name: gm.name, permission: Permission.Player }] },
      { headers },
    );
    expect(demote.status).toBe(403);
    expect((await users({ userId: gmId }).delete(undefined, { headers })).status).toBe(403);

    // A save that leaves the gamemaster as they are is fine.
    const unchanged = await users.patch(
      { users: [{ id: gmId, name: gm.name, permission: Permission.Gamemaster }] },
      { headers },
    );
    expect(unchanged.status).toBe(204);
  });
});
