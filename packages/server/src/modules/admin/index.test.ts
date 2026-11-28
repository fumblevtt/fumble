import { treaty } from '@elysiajs/eden';
import { AccountPermission } from '@fumblevtt/shared';
import { AccountAuthentication } from '@server/auth/account';
import { createRoomFixture, getTestDatabase } from '@server/test/helpers';
import { afterEach, describe, expect, test } from 'bun:test';
import Elysia from 'elysia';
import { AdminController } from './index';

const db = getTestDatabase();
const api = treaty(new Elysia().use(AdminController));

async function cookieFor(accountId: string) {
  const token = await AccountAuthentication.signAccessToken({
    userId: accountId,
    name: 'Test',
    role: AccountPermission.Admin,
  });
  return { cookie: `account_access_token=${token}` };
}

afterEach(() => {
  db.run('DELETE FROM room');
});

describe('AdminController', () => {
  test('GET /admin/rooms lists every room with its creator for the administrator', async () => {
    const { roomId: ownRoomId, accountId: adminId } = createRoomFixture(db);
    const { roomId: otherRoomId } = createRoomFixture(db, { name: 'Group room' });
    db.query(`UPDATE accounts SET permission = ? WHERE id = ?`).run(
      AccountPermission.Admin,
      adminId,
    );

    const { data, status } = await api.admin.rooms.get({ headers: await cookieFor(adminId) });

    expect(status).toBe(200);
    const other = data?.find((room) => room.id === otherRoomId);
    expect(other).toMatchObject({
      name: 'Group room',
      creatorName: 'Test Account',
      isCreator: false,
      canManage: true,
    });
    expect(data?.find((room) => room.id === ownRoomId)?.isCreator).toBe(true);
  });

  test('GET /admin/rooms goes by the account, not by the role in the token', async () => {
    const { accountId } = createRoomFixture(db);
    const { status } = await api.admin.rooms.get({ headers: await cookieFor(accountId) });
    expect(status).toBe(403);
  });

  test('GET /admin/rooms requires an account', async () => {
    expect((await api.admin.rooms.get()).status).toBe(401);
  });
});
