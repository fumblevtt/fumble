import { getTestDatabase, playerCookie } from '@server/test/helpers';
import { treaty } from '@elysiajs/eden';
import { Permission } from '@fumblevtt/shared';
import { describe, expect, test } from 'bun:test';
import Elysia from 'elysia';
import { accessCookieName, PlayerAuthentication } from '@server/auth/player';
import { PlayerAuthMiddleware } from './index';

getTestDatabase();

const protectedApp = new Elysia()
  .use(PlayerAuthMiddleware)
  .get('/rooms/:id/me', ({ profile }) => profile, { isPlayerAuthenticated: true });

const api = treaty(protectedApp);

describe('PlayerAuthMiddleware', () => {
  const validProfile = {
    userId: crypto.randomUUID(),
    roomId: crypto.randomUUID(),
    name: 'Test User',
    role: Permission.Gamemaster,
  };

  describe('isPlayerAuthenticated', () => {
    test('returns 200 and profile when valid player_access_token cookie is provided', async () => {
      const token = await PlayerAuthentication.signAccessToken(validProfile);

      const { data, status } = await api.rooms({ id: validProfile.roomId }).me.get({
        headers: { cookie: playerCookie(token) },
      });

      expect(status).toBe(200);
      expect(data).toBeDefined();
      if (!data) throw new Error('Expected data to be defined');

      expect(data.userId).toBe(validProfile.userId);
      expect(data.roomId).toBe(validProfile.roomId);
      expect(data.name).toBe(validProfile.name);
      expect(data.role).toBe(validProfile.role);
    });

    test('picks the cookie of the room when rooms are open side by side', async () => {
      const otherProfile = { ...validProfile, roomId: crypto.randomUUID(), name: 'Other' };
      const cookie = [
        playerCookie(await PlayerAuthentication.signAccessToken(validProfile)),
        playerCookie(await PlayerAuthentication.signAccessToken(otherProfile)),
      ].join('; ');

      const first = await api.rooms({ id: validProfile.roomId }).me.get({ headers: { cookie } });
      const second = await api.rooms({ id: otherProfile.roomId }).me.get({ headers: { cookie } });

      expect(first.data?.name).toBe(validProfile.name);
      expect(second.data?.name).toBe(otherProfile.name);
    });

    test('returns 401 for the access cookie of another room', async () => {
      const token = await PlayerAuthentication.signAccessToken(validProfile);

      const { status } = await api.rooms({ id: crypto.randomUUID() }).me.get({
        headers: { cookie: playerCookie(token) },
      });

      expect(status).toBe(401);
    });

    test('returns 401 when player_access_token cookie is missing', async () => {
      const { status } = await api.rooms({ id: validProfile.roomId }).me.get();

      expect(status).toBe(401);
    });

    test('returns 401 when token is invalid', async () => {
      const { status } = await api.rooms({ id: validProfile.roomId }).me.get({
        headers: { cookie: `${accessCookieName(validProfile.roomId)}=not.a.valid.jwt` },
      });

      expect(status).toBe(401);
    });

    test('returns 401 when refresh token is used instead of access token', async () => {
      const refreshToken = await PlayerAuthentication.signRefreshToken({
        userId: validProfile.userId,
        roomId: validProfile.roomId,
      });

      const { status } = await api.rooms({ id: validProfile.roomId }).me.get({
        headers: { cookie: playerCookie(refreshToken) },
      });

      expect(status).toBe(401);
    });
  });
});
