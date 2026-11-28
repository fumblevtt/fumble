import { treaty } from '@elysiajs/eden';
import { Permission } from '@fumblevtt/shared';
import { accessCookieName, PlayerAuthentication } from '@server/auth/player';
import { RoomStore } from '@server/store/rooms';
import {
  cleanupTestStorage,
  copyTestSceneToStorage,
  createRoomFixture,
  getTestDatabase,
} from '@server/test/helpers';
import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import Elysia from 'elysia';
import { RoomsController } from '../room';

const db = getTestDatabase();

// Restored after each test so the mock does not leak into other test files.
const realIsUserOnline = Object.getOwnPropertyDescriptor(RoomStore, 'isUserOnline')!;
afterEach(() => {
  Object.defineProperty(RoomStore, 'isUserOnline', realIsUserOnline);
  cleanupTestStorage();
});

const app = new Elysia().use(RoomsController);
const api = treaty(app);

describe('PlayerAuthentication (tokens)', () => {
  describe('signAccessToken / signRefreshToken', () => {
    test('returns a verifiable access token and refresh token', async () => {
      const profile = {
        userId: crypto.randomUUID(),
        roomId: crypto.randomUUID(),
        name: 'Tester',
        role: Permission.Player,
      };

      const accessToken = await PlayerAuthentication.signAccessToken(profile);
      const refreshToken = await PlayerAuthentication.signRefreshToken({
        userId: profile.userId,
        roomId: profile.roomId,
      });

      expect(typeof accessToken).toBe('string');
      expect(accessToken.length).toBeGreaterThan(10);

      expect(typeof refreshToken).toBe('string');
      expect(refreshToken.length).toBeGreaterThan(10);
    });

    test('access token payload contains correct fields', async () => {
      const userId = crypto.randomUUID();
      const roomId = crypto.randomUUID();

      const accessToken = await PlayerAuthentication.signAccessToken({
        userId,
        roomId,
        name: 'Hero',
        role: Permission.Gamemaster,
      });

      const payload = await PlayerAuthentication.authenticate(accessToken);
      expect(payload).toBeTruthy();
      if (!payload) throw new Error('Expected access token payload');
      expect(payload.userId).toBe(userId);
      expect(payload.roomId).toBe(roomId);
      expect(payload.type).toBe('access');
    });

    test('refresh token payload contains correct fields', async () => {
      const userId = crypto.randomUUID();
      const roomId = crypto.randomUUID();

      const refreshToken = await PlayerAuthentication.signRefreshToken({
        userId,
        roomId,
      });

      const payload = await PlayerAuthentication.authenticateRefresh(refreshToken);
      expect(payload).toBeTruthy();
      if (!payload) throw new Error('Expected refresh token payload');
      expect(payload.userId).toBe(userId);
      expect(payload.roomId).toBe(roomId);
      expect(payload.type).toBe('refresh');
    });
  });
});

describe('RoomsController — POST /rooms/:id/refreshToken', () => {
  let roomId: string;
  let ownerId: string;

  beforeEach(async () => {
    RoomStore.isUserOnline = mock(() => false) as typeof RoomStore.isUserOnline;
    const fixture = createRoomFixture(db);
    roomId = fixture.roomId;
    ownerId = fixture.ownerId;
    await copyTestSceneToStorage(fixture.roomId, fixture.sceneId);
  });

  afterEach(() => {
    db.run('DELETE FROM room');
  });

  test('should return 204 and set cookies given a valid refresh token cookie', async () => {
    const refreshToken = await PlayerAuthentication.signRefreshToken({
      userId: ownerId,
      roomId,
    });

    const { response, status } = await api.rooms({ id: roomId }).refreshToken.post(undefined, {
      headers: { cookie: `player_refresh_token=${refreshToken}` },
    });

    expect(status).toBe(204);
    const setCookie = response?.headers.get('set-cookie');
    expect(setCookie).toBeTruthy();
    expect(setCookie).toContain(`${accessCookieName(roomId)}=`);
  });

  test('should return 401 when refresh token cookie is missing', async () => {
    const { status } = await api.rooms({ id: roomId }).refreshToken.post(undefined);
    expect(status).toBe(401);
  });

  test('should return 401 when refresh token is invalid', async () => {
    const { status } = await api.rooms({ id: roomId }).refreshToken.post(undefined, {
      headers: { cookie: 'player_refresh_token=this.is.not.a.valid.jwt' },
    });
    expect(status).toBe(401);
  });

  test('should return 401 when an access token is passed as refresh token', async () => {
    const accessToken = await PlayerAuthentication.signAccessToken({
      userId: ownerId,
      roomId,
      name: 'GM',
      role: Permission.Gamemaster,
    });

    const { status } = await api.rooms({ id: roomId }).refreshToken.post(undefined, {
      headers: { cookie: `player_refresh_token=${accessToken}` },
    });
    expect(status).toBe(401);
  });

  test('should return 401 when user from token does not exist in DB: their session is over', async () => {
    const ghostId = crypto.randomUUID();
    const refreshToken = await PlayerAuthentication.signRefreshToken({
      userId: ghostId,
      roomId,
    });

    const { status } = await api.rooms({ id: roomId }).refreshToken.post(undefined, {
      headers: { cookie: `player_refresh_token=${refreshToken}` },
    });
    expect(status).toBe(401);
  });
});
