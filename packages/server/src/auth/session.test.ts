import { Permission } from '@fumblevtt/shared';
import { accessCookieName, PlayerAuthentication } from '@server/auth/player';
import { AccountRoomsController } from '@server/modules/account-rooms';
import { AuthController } from '@server/modules/auth';
import { RoomsController } from '@server/modules/room';
import { SocketStore } from '@server/store/socket';
import { createRoomFixture, getTestDatabase, playerCookie } from '@server/test/helpers';
import { signInLimiter } from '@server/utils/rateLimit';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import Elysia from 'elysia';

const db = getTestDatabase();
const app = new Elysia().use(AuthController).use(RoomsController).use(AccountRoomsController);

function request(
  method: string,
  path: string,
  init: { body?: unknown; cookie?: string } = {},
): Promise<Response> {
  return app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: {
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...(init.cookie ? { cookie: init.cookie } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    }),
  );
}

function cookieOf(response: Response, name: string) {
  const header = response.headers.getSetCookie().find((cookie) => cookie.startsWith(`${name}=`));
  return header?.split(';')[0];
}

async function register(password = 'first-password') {
  const email = `${crypto.randomUUID()}@example.com`;
  const response = await request('POST', '/auth/register', {
    body: { name: 'Test', email, password, confirmPassword: password },
  });
  expect(response.status).toBe(201);
  return { email, access: cookieOf(response, 'account_access_token')! };
}

async function login(email: string, password: string) {
  return request('POST', '/auth/login', { body: { email, password } });
}

beforeEach(() => signInLimiter.clear());

describe('account sessions', () => {
  test('logging out ends the session: its token no longer works', async () => {
    const { access } = await register();
    expect((await request('GET', '/auth/me', { cookie: access })).status).toBe(200);

    expect((await request('POST', '/auth/logout', { cookie: access })).status).toBe(204);
    expect((await request('GET', '/auth/me', { cookie: access })).status).toBe(401);
  });

  test('a new password ends the other sessions, not the one that set it', async () => {
    const { email, access } = await register();
    const other = cookieOf(await login(email, 'first-password'), 'account_access_token')!;

    const change = await request('PATCH', '/auth/me', {
      cookie: access,
      body: {
        password: 'second-password',
        confirmPassword: 'second-password',
        currentPassword: 'first-password',
      },
    });
    expect(change.status).toBe(204);

    expect((await request('GET', '/auth/me', { cookie: access })).status).toBe(200);
    expect((await request('GET', '/auth/me', { cookie: other })).status).toBe(401);
    expect((await login(email, 'second-password')).status).toBe(204);
  });

  test('changing the password or email takes the current password', async () => {
    const { access } = await register();
    for (const body of [
      { password: 'second-password', confirmPassword: 'second-password' },
      { email: 'someone-else@example.com', currentPassword: 'wrong-password' },
    ]) {
      expect((await request('PATCH', '/auth/me', { cookie: access, body })).status).toBe(401);
    }
    // The name alone does not.
    const rename = await request('PATCH', '/auth/me', { cookie: access, body: { name: 'New' } });
    expect(rename.status).toBe(204);
  });

  test('emails are one whatever their case', async () => {
    const { email } = await register();
    expect((await login(email.toUpperCase(), 'first-password')).status).toBe(204);
  });

  test('too many wrong passwords block signing in for a while, even with the right one', async () => {
    const { email } = await register();
    for (let attempt = 0; attempt < 10; attempt++) {
      expect((await login(email, 'wrong-password')).status).toBe(401);
    }
    expect((await login(email, 'first-password')).status).toBe(429);
  });
});

describe('player sessions', () => {
  let roomId: string;
  let ownerId: string;

  beforeEach(() => {
    ({ roomId, ownerId } = createRoomFixture(db));
  });

  afterEach(() => {
    SocketStore.sockets = {};
  });

  test('logging out ends the session: neither its access nor its refresh token works', async () => {
    const { accessToken, refreshToken } = await PlayerAuthentication.createSession({
      userId: ownerId,
      roomId,
      name: 'GM',
      role: Permission.Gamemaster,
    });
    const access = playerCookie(accessToken);

    expect((await request('POST', `/rooms/${roomId}/logout`, { cookie: access })).status).toBe(204);

    expect(await PlayerAuthentication.authenticate(accessToken)).toBeNull();
    const refresh = await request('POST', `/rooms/${roomId}/refreshToken`, {
      cookie: `player_refresh_token=${refreshToken}`,
    });
    expect(refresh.status).toBe(401);
  });

  test('refreshing keeps the session going, with the role the player has now', async () => {
    const { refreshToken } = await PlayerAuthentication.createSession({
      userId: ownerId,
      roomId,
      name: 'GM',
      role: Permission.Gamemaster,
    });
    db.query(`UPDATE player SET permission = ? WHERE id = ?`).run(Permission.Player, ownerId);

    const response = await request('POST', `/rooms/${roomId}/refreshToken`, {
      cookie: `player_refresh_token=${refreshToken}`,
    });
    expect(response.status).toBe(204);
    const access = cookieOf(response, accessCookieName(roomId))!.split('=')[1];
    expect((await PlayerAuthentication.authenticate(access))?.role).toBe(Permission.Player);
  });
});
