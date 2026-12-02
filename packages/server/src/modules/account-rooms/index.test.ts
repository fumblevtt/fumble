import { treaty } from '@elysiajs/eden';
import { AccountPermission, Permission, RolePermission } from '@fumblevtt/shared';
import { AccountAuthentication } from '@server/auth/account';
import {
  cleanupTestStorage,
  copyTestSceneToStorage,
  createRoomFixture,
  getTestDatabase,
  initSocketServerForTests,
  type TestSocketServer,
} from '@server/test/helpers';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import Elysia from 'elysia';
import { STORAGE } from '@server/config/storage';
import { RoomService } from '../room/service';
import { RoomModuleService } from '../room-module/service';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AccountRoomsController } from './index';

const db = getTestDatabase();

afterEach(() => cleanupTestStorage());

let socketServer: TestSocketServer;
beforeAll(async () => {
  socketServer = await initSocketServerForTests();
});
afterAll(() => socketServer.cleanup());

function createApp() {
  return new Elysia().use(AccountRoomsController);
}

describe('AccountRoomsController', () => {
  describe('admin room CRUD with account auth', () => {
    let roomId: string;
    let sceneId: string;
    let accountId: string;
    let adminCookie: string;

    beforeEach(async () => {
      const fixture = createRoomFixture(db);
      roomId = fixture.roomId;
      sceneId = fixture.sceneId;
      accountId = fixture.accountId;
      await copyTestSceneToStorage(roomId, sceneId);

      // Admin rights go by the account as it is, not by the role in the token.
      db.query(`UPDATE accounts SET permission = ? WHERE id = ?`).run(
        AccountPermission.Admin,
        accountId,
      );
      const token = await AccountAuthentication.signAccessToken({
        userId: accountId,
        name: 'Test Admin',
        role: AccountPermission.Admin,
      });
      adminCookie = `account_access_token=${token}`;
    });

    afterEach(() => {
      db.run('DELETE FROM room');
    });

    test('POST /account/rooms installs its downloads, and creates no room for a missing one', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'fumblevtt-module-'));
      writeFileSync(
        join(dir, 'module.json'),
        JSON.stringify({ id: 'sheet', title: 'Sheet', version: '1.0.0', esmodule: 'index.js' }),
      );
      // A form, as sent with an image, or JSON; both carry the modules as a JSON string.
      const create = (name: string, modules: unknown[], asForm = true) => {
        const form = new FormData();
        form.set('name', name);
        form.set('modules', JSON.stringify(modules));
        return createApp().handle(
          new Request('http://localhost/account/rooms', {
            method: 'POST',
            headers: asForm
              ? { cookie: adminCookie }
              : { cookie: adminCookie, 'content-type': 'application/json' },
            body: asForm ? form : JSON.stringify({ name, modules: JSON.stringify(modules) }),
          }),
        );
      };
      const roomCount = () => RoomService.listAll(accountId).length;
      const hasSheet = (name: string) => {
        const room = RoomService.listAll(accountId).find((entry) => entry.name === name);
        return !!room && RoomModuleService.has(room.id, 'sheet');
      };

      const downloadId = async () => (await RoomModuleService.download({ folder: dir })).downloadId;

      const before = roomCount();
      expect((await create('Bad', ['missing'])).status).toBe(400);
      expect(roomCount()).toBe(before);

      expect((await create('Form', [await downloadId()])).status).toBe(201);
      expect(hasSheet('Form')).toBe(true);
      expect((await create('Json', [await downloadId()], false)).status).toBe(201);
      expect(hasSheet('Json')).toBe(true);
    });

    test('GET and PUT /account/rooms/:id/modules list and change its modules', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'fumblevtt-module-'));
      writeFileSync(
        join(dir, 'module.json'),
        JSON.stringify({ id: 'sheet', title: 'Sheet', version: '1.0.0', esmodule: 'index.js' }),
      );
      const modules = treaty(createApp()).account.rooms({ id: roomId }).modules;
      const headers = { cookie: adminCookie };

      const download = await treaty(createApp()).account['module-downloads'].post(
        { folder: dir },
        { headers },
      );
      expect(download.data).toMatchObject({ id: 'sheet', title: 'Sheet', version: '1.0.0' });
      expect((await modules.get({ headers })).data).toEqual([]);
      const installed = await modules.put(
        { install: [download.data?.downloadId ?? ''], remove: [] },
        { headers },
      );
      expect(installed.status).toBe(200);
      expect(installed.data?.map((module) => module.moduleId)).toEqual(['sheet']);
      const check = await modules({ moduleId: 'sheet' }).check.post(undefined, { headers });
      expect(check.data).toEqual({ download: null });

      // A folder picked in the browser, as multipart; one file is enough for a module.json alone.
      const manifest = { id: 'up', title: 'Up', version: '1.0.0', esmodule: 'index.js' };
      const uploaded = await treaty(createApp()).account['module-uploads'].post(
        {
          files: [new File([JSON.stringify(manifest)], 'module.json')],
          paths: JSON.stringify(['picked/module.json']),
        },
        { headers },
      );
      expect(uploaded.data).toMatchObject({ id: 'up', title: 'Up' });

      const removed = await modules.put({ install: [], remove: ['sheet'] }, { headers });
      expect(removed.data).toEqual([]);
      expect(RoomModuleService.has(roomId, 'sheet')).toBe(false);
    });

    test('GET /account/rooms returns all rooms when authenticated', async () => {
      createRoomFixture(db, { name: 'Room B', accountId });
      const app = createApp();
      const api = treaty(app);

      const { data, status } = await api.account.rooms.get({
        headers: { cookie: adminCookie },
      });

      expect(status).toBe(200);
      expect(Array.isArray(data)).toBe(true);
      expect((data ?? []).length).toBeGreaterThanOrEqual(2);
    });

    test('GET /account/rooms lists only the rooms an administrator created or joined', async () => {
      const { roomId: otherRoomId } = createRoomFixture(db, { name: 'Not joined' });
      const { data } = await treaty(createApp()).account.rooms.get({
        headers: { cookie: adminCookie },
      });

      expect(data?.map((room) => room.id)).toContain(roomId);
      expect(data?.map((room) => room.id)).not.toContain(otherRoomId);
    });

    test('GET /account/rooms returns 401 when not authenticated', async () => {
      const app = createApp();
      const api = treaty(app);

      const { status } = await api.account.rooms.get();

      expect(status).toBe(401);
    });

    test('POST /account/rooms creates room when authenticated', async () => {
      db.run('DELETE FROM account_room');
      db.run('DELETE FROM room');
      const app = createApp();
      const api = treaty(app);

      const { status } = await api.account.rooms.post(
        { name: 'Admin Created Room' },
        {
          headers: { cookie: adminCookie },
        },
      );

      expect(status).toBe(201);
      expect(
        RoomService.list(accountId).find((room) => room.name === 'Admin Created Room'),
      ).toBeDefined();
    });

    test('PATCH /account/rooms/:id updates room when authenticated', async () => {
      const app = createApp();
      const api = treaty(app);

      const { status } = await api.account
        .rooms({ id: roomId })
        .patch({ name: 'Updated By Admin' }, { headers: { cookie: adminCookie } });

      expect(status).toBe(204);
      expect(RoomService.getById(roomId).name).toBe('Updated By Admin');
    });

    test('PATCH /account/rooms/:id updates the next game date when authenticated', async () => {
      const app = createApp();
      const api = treaty(app);
      const date = new Date('2026-07-01T20:00:00.000Z');

      const { status } = await api.account
        .rooms({ id: roomId })
        .patch({ name: 'Test Room', nextGameAt: date }, { headers: { cookie: adminCookie } });

      expect(status).toBe(204);
      const row = db
        .query<{ next_game_at: string }, string>(`SELECT next_game_at FROM room WHERE id = ?`)
        .get(roomId);
      expect(row?.next_game_at).toBe(date.toISOString());

      const cleared = await api.account
        .rooms({ id: roomId })
        .patch({ name: 'Test Room', nextGameAt: null }, { headers: { cookie: adminCookie } });
      expect(cleared.status).toBe(204);
      expect(RoomService.getById(roomId).nextGameAt).toBeNull();
    });

    test('DELETE /account/rooms/:id/image removes the room image', async () => {
      const app = createApp();
      const api = treaty(app);
      const headers = { cookie: adminCookie };
      const image = new File([new Uint8Array([1, 2, 3])], 'cover.png', { type: 'image/png' });
      await api.account.rooms({ id: roomId }).patch({ name: 'Test Room', image }, { headers });
      const uploaded = RoomService.getById(roomId).image;
      if (!uploaded) throw new Error('Missing uploaded image');
      const [, fileName] = uploaded.replace(/^\//, '').split('/');

      const { status } = await api.account
        .rooms({ id: roomId })
        .image.delete(undefined, { headers });

      expect(status).toBe(204);
      expect(RoomService.getById(roomId).image).toBeFalsy();
      expect(await Bun.file(STORAGE.getRoomFilePath(roomId, fileName ?? '')).exists()).toBe(false);
    });

    test('DELETE /account/rooms/:id deletes room when authenticated', async () => {
      const app = createApp();
      const api = treaty(app);

      const { status } = await api.account.rooms({ id: roomId }).delete(undefined, {
        headers: { cookie: adminCookie },
      });

      expect(status).toBe(204);
      expect(() => RoomService.getById(roomId)).toThrow();
    });

    test('GET /account/rooms/:id/invite returns the same share link each time', async () => {
      const api = treaty(createApp());
      const headers = { cookie: adminCookie };
      const first = await api.account.rooms({ id: roomId }).invite.get({ headers });
      const second = await api.account.rooms({ id: roomId }).invite.get({ headers });

      expect(first.status).toBe(200);
      expect(first.data).toMatch(/^\/s\//);
      expect(second.data).toBe(first.data);
    });

    test('POST /account/rooms/:id/invite replaces the share link', async () => {
      const api = treaty(createApp());
      const headers = { cookie: adminCookie };
      const first = await api.account.rooms({ id: roomId }).invite.get({ headers });
      const { data, status } = await api.account.rooms({ id: roomId }).invite.post(undefined, {
        headers,
      });

      expect(status).toBe(200);
      expect(data).toMatch(/^\/s\//);
      expect(data).not.toBe(first.data);
    });
  });

  describe('rooms of regular accounts', () => {
    async function userCookie(accountId: string) {
      const token = await AccountAuthentication.signAccessToken({
        userId: accountId,
        name: 'Test User',
        role: AccountPermission.User,
      });
      return { cookie: `account_access_token=${token}` };
    }

    afterEach(() => {
      db.run('DELETE FROM room');
    });

    test('a regular account can create a room and manage it', async () => {
      const { accountId } = createRoomFixture(db);
      const api = treaty(createApp());
      const headers = await userCookie(accountId);

      const created = await api.account.rooms.post({ name: 'User Room' }, { headers });
      expect(created.status).toBe(201);

      const room = RoomService.list(accountId).find((entry) => entry.name === 'User Room');
      if (!room) throw new Error('Missing created room');

      expect(room.isCreator).toBe(true);

      const rooms = api.account.rooms({ id: room.id });
      expect((await rooms.patch({ name: 'Renamed' }, { headers })).status).toBe(204);
      expect((await rooms.invite.get({ headers })).status).toBe(200);
      expect((await rooms.delete(undefined, { headers })).status).toBe(204);
    });

    test('an invited member cannot change or delete a room they did not create', async () => {
      const { roomId } = createRoomFixture(db);
      const { accountId: memberId } = createRoomFixture(db);
      db.query(`INSERT INTO account_room (account_id, room_id) VALUES (?, ?)`).run(
        memberId,
        roomId,
      );
      const api = treaty(createApp());
      const headers = await userCookie(memberId);
      const rooms = api.account.rooms({ id: roomId });

      const { data: listed } = await api.account.rooms.get({ headers });
      expect(listed?.find((room) => room.id === roomId)?.isCreator).toBe(false);
      expect(listed?.find((room) => room.id === roomId)?.canManage).toBe(false);
      expect(listed?.find((room) => room.id !== roomId)?.isCreator).toBe(true);

      expect((await rooms.patch({ name: 'Taken over' }, { headers })).status).toBe(403);
      expect((await rooms.image.delete(undefined, { headers })).status).toBe(403);
      expect((await rooms.invite.get({ headers })).status).toBe(403);
      expect((await rooms.modules.get({ headers })).status).toBe(403);
      expect((await rooms.modules.put({ install: [], remove: [] }, { headers })).status).toBe(403);
      expect((await rooms.users.get({ headers })).status).toBe(403);
      expect((await rooms.users.patch({ users: [] }, { headers })).status).toBe(403);
      expect((await rooms.permissions.get({ headers })).status).toBe(403);
      expect((await rooms.permissions.put({}, { headers })).status).toBe(403);
      expect((await rooms.delete(undefined, { headers })).status).toBe(403);
      expect(RoomService.getById(roomId).name).not.toBe('Taken over');
    });

    test('the creator manages users and permissions from the start page, gamemasters included', async () => {
      const { roomId, ownerId, accountId } = createRoomFixture(db);
      const headers = await userCookie(accountId);
      const rooms = treaty(createApp()).account.rooms({ id: roomId });

      const saved = await rooms.users.patch(
        {
          users: [
            { id: ownerId, name: 'Renamed GM', permission: Permission.Gamemaster },
            { name: 'Newcomer', permission: Permission.Gamemaster },
          ],
        },
        { headers },
      );
      expect(saved.status).toBe(204);
      const { data: users } = await rooms.users.get({ headers });
      expect(users?.map((user) => user.name).sort()).toEqual(['Newcomer', 'Renamed GM']);

      const newcomer = users?.find((user) => user.name === 'Newcomer');
      expect(
        (await rooms.users({ userId: newcomer?.id ?? '' }).delete(undefined, { headers })).status,
      ).toBe(204);

      const put = await rooms.permissions.put(
        { [Permission.Player]: { [RolePermission.Draw]: false } },
        { headers },
      );
      expect(put.status).toBe(200);
      const { data: permissions } = await rooms.permissions.get({ headers });
      expect(permissions?.[Permission.Player]?.[RolePermission.Draw]).toBe(false);
    });

    test("the room's first gamemaster can go once there is another; the room passes to them", async () => {
      const { roomId, ownerId, accountId } = createRoomFixture(db);
      const headers = await userCookie(accountId);
      const rooms = treaty(createApp()).account.rooms({ id: roomId });

      // The only gamemaster stays.
      expect((await rooms.users({ userId: ownerId }).delete(undefined, { headers })).status).toBe(
        409,
      );

      await rooms.users.patch(
        {
          users: [
            { id: ownerId, name: 'Founder', permission: Permission.Gamemaster },
            { name: 'Successor', permission: Permission.Gamemaster },
          ],
        },
        { headers },
      );
      const removed = await rooms.users({ userId: ownerId }).delete(undefined, { headers });
      expect(removed.status).toBe(204);
      const { data: users } = await rooms.users.get({ headers });
      expect(users?.map((user) => user.name)).toEqual(['Successor']);
      expect(RoomService.getById(roomId).ownerId).toBe(users?.[0]?.id ?? 'missing');
    });

    test('the administrator can manage rooms they did not create', async () => {
      const { roomId } = createRoomFixture(db, { name: 'Group room' });
      const { accountId: adminId } = createRoomFixture(db);
      db.query(`UPDATE accounts SET permission = ? WHERE id = ?`).run(
        AccountPermission.Admin,
        adminId,
      );
      const api = treaty(createApp());
      const headers = await userCookie(adminId);
      const rooms = api.account.rooms({ id: roomId });

      expect((await rooms.patch({ name: 'Renamed by admin' }, { headers })).status).toBe(204);
      expect(RoomService.getById(roomId).name).toBe('Renamed by admin');
      expect((await rooms.invite.get({ headers })).status).toBe(200);
      expect((await rooms.delete(undefined, { headers })).status).toBe(204);
    });
  });
});
