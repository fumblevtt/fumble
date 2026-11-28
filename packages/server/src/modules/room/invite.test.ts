import { treaty } from '@elysiajs/eden';
import { AccountPermission, Permission } from '@fumblevtt/shared';
import { AccountAuthentication } from '@server/auth/account';
import { accessCookieName, PlayerAuthentication } from '@server/auth/player';
import { ResourceNotFoundError } from '@server/exceptions';
import { cleanupTestStorage, createRoomFixture, getTestDatabase } from '@server/test/helpers';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import Elysia from 'elysia';
import { PlayersController } from '../player';
import { RoomsController } from './index';
import { RoomService } from './service';

const db = getTestDatabase();
const api = treaty(new Elysia().use(RoomsController).use(PlayersController));

afterEach(() => {
  db.run('DELETE FROM share_links');
  db.run('DELETE FROM player');
  db.run('DELETE FROM room');
  cleanupTestStorage();
});

async function playerCookie(roomId: string, role: Permission, userId?: string) {
  const id = userId ?? crypto.randomUUID();
  if (!userId) {
    db.query(`INSERT INTO player (id, room_id, name, permission) VALUES (?, ?, ?, ?)`).run(
      id,
      roomId,
      role,
      role,
    );
  }
  const token = await PlayerAuthentication.signAccessToken({
    userId: id,
    roomId,
    name: role,
    role,
  });
  return { cookie: `${accessCookieName(roomId)}=${token}` };
}

async function accountCookie(accountId: string) {
  const token = await AccountAuthentication.signAccessToken({
    userId: accountId,
    name: 'Test Account',
    role: AccountPermission.User,
  });
  return { cookie: `account_access_token=${token}` };
}

const tokenOf = (link: string) => link.replace('/s/', '');

describe('POST /rooms/:id/invite', () => {
  let roomId: string;
  let gmId: string;
  let accountId: string;

  beforeEach(() => {
    ({ roomId, ownerId: gmId, accountId } = createRoomFixture(db));
  });

  test('gives the gamemaster the same invite link each time', async () => {
    const headers = await playerCookie(roomId, Permission.Gamemaster, gmId);
    const first = await api.rooms({ id: roomId }).invite.get({ headers });
    expect(first.status).toBe(200);
    expect(first.data).toStartWith('/s/');
    expect((await RoomService.acceptInvite(tokenOf(first.data!))).roomId).toBe(roomId);

    const second = await api.rooms({ id: roomId }).invite.get({ headers });
    expect(second.data).toBe(first.data);
  });

  test('replaces a link that cannot be shown again', async () => {
    db.query(
      `INSERT INTO share_links (id, token, room_id, created_by) VALUES (?, 'unknown', ?, ?)`,
    ).run(crypto.randomUUID(), roomId, accountId);
    const headers = await playerCookie(roomId, Permission.Gamemaster, gmId);
    const { data } = await api.rooms({ id: roomId }).invite.get({ headers });
    expect((await RoomService.acceptInvite(tokenOf(data!))).roomId).toBe(roomId);
  });

  test('makes a new invite link, and the one before stops working', async () => {
    const headers = await playerCookie(roomId, Permission.Gamemaster, gmId);
    const first = await api.rooms({ id: roomId }).invite.get({ headers });
    const second = await api.rooms({ id: roomId }).invite.post(undefined, { headers });
    expect(second.data).not.toBe(first.data);
    expect((await RoomService.acceptInvite(tokenOf(second.data!))).roomId).toBe(roomId);
    expect((await api.rooms({ id: roomId }).invite.get({ headers })).data).toBe(second.data);

    const error = await RoomService.acceptInvite(tokenOf(first.data!)).catch((reason) => reason);
    expect(error).toBeInstanceOf(ResourceNotFoundError);
  });

  test('goes by the role a player has now, not the one in their token', async () => {
    // Demoted during the session: the token still says Gamemaster.
    const headers = await playerCookie(roomId, Permission.Gamemaster, gmId);
    db.query(`UPDATE player SET permission = ? WHERE id = ?`).run(Permission.Player, gmId);
    const { status } = await api.rooms({ id: roomId }).invite.post(undefined, { headers });
    expect(status).toBe(403);
  });

  test('is only for the gamemaster', async () => {
    for (const role of [Permission.Assistant, Permission.Player, Permission.Viewer]) {
      const headers = await playerCookie(roomId, role);
      expect((await api.rooms({ id: roomId }).invite.get({ headers })).status).toBe(403);
      const { status } = await api.rooms({ id: roomId }).invite.post(undefined, { headers });
      expect(status).toBe(403);
    }
    expect((await api.rooms({ id: roomId }).invite.get()).status).toBe(401);
    expect((await api.rooms({ id: roomId }).invite.post()).status).toBe(401);
  });
});

describe('GET /rooms/:id', () => {
  test('is open to players of the room in a session, without an invite', async () => {
    const { roomId } = createRoomFixture(db);
    const headers = await playerCookie(roomId, Permission.Player);
    expect((await api.rooms({ id: roomId }).get({ headers })).status).toBe(200);
  });

  test('is closed to anyone else', async () => {
    const { roomId } = createRoomFixture(db);
    const other = createRoomFixture(db).roomId;
    expect((await api.rooms({ id: roomId }).get()).status).toBe(401);
    const headers = await playerCookie(other, Permission.Gamemaster);
    expect((await api.rooms({ id: roomId }).get({ headers })).status).toBe(401);
  });

  test('is open to the administrator without an invite, and to no other account', async () => {
    const { roomId } = createRoomFixture(db);
    const { accountId } = createRoomFixture(db);
    const room = api.rooms({ id: roomId });
    expect((await room.get({ headers: await accountCookie(accountId) })).status).toBe(401);

    db.query(`UPDATE accounts SET permission = ? WHERE id = ?`).run(
      AccountPermission.Admin,
      accountId,
    );
    expect((await room.get({ headers: await accountCookie(accountId) })).status).toBe(200);
    expect((await room.users.get({ headers: await accountCookie(accountId) })).status).toBe(200);
  });
});
