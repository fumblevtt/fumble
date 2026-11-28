import jwt from '@elysiajs/jwt';
import { Permission } from '@fumblevtt/shared';
import type { Cookie } from 'elysia';
import { t } from 'elysia';
import { SESSION_TTL_SECONDS, Sessions } from './session';

const accessTokenSchema = t.Object({
  roomId: t.String(),
  userId: t.String(),
  name: t.String(),
  role: t.Enum(Permission),
  sid: t.String(),
  type: t.Literal('access'),
  exp: t.Optional(t.Number()),
});

const refreshTokenSchema = t.Object({
  roomId: t.String(),
  userId: t.String(),
  sid: t.String(),
  type: t.Literal('refresh'),
  exp: t.Optional(t.Number()),
});

export type PlayerAccessTokenPayload = typeof accessTokenSchema.static;
export type PlayerRefreshTokenPayload = typeof refreshTokenSchema.static;
export type PlayerProfile = Omit<PlayerAccessTokenPayload, 'type' | 'sid' | 'exp'>;

type PlayerSessionCookies = Record<string, Cookie<unknown>> & {
  player_refresh_token: Cookie<string | undefined>;
};

export const accessCookieName = (roomId: string) => `player_access_token_${roomId}`;

const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;

const refreshTokenPath = (roomId: string) => `/api/rooms/${roomId}/refreshToken`;

const playerSession = (payload: { userId: string; roomId: string }) =>
  ({ kind: 'player', subjectId: payload.userId, roomId: payload.roomId }) as const;

export abstract class PlayerAuthentication {
  static accessJWT = jwt({
    name: 'jwt',
    secret: process.env.PLAYER_ACCESS_JWT_SECRET!,
    exp: `${ACCESS_TOKEN_TTL_SECONDS}s`,
    schema: accessTokenSchema,
  });

  static refreshJWT = jwt({
    name: 'refreshJWT',
    secret: process.env.PLAYER_REFRESH_JWT_SECRET!,
    exp: `${SESSION_TTL_SECONDS}s`,
    schema: refreshTokenSchema,
  });

  static signAccessToken = async (payload: PlayerProfile & { sid?: string }) =>
    PlayerAuthentication.accessJWT.decorator.jwt.sign({
      ...payload,
      sid: payload.sid ?? Sessions.start(playerSession(payload)),
      type: 'access',
    });

  static signRefreshToken = async (payload: { userId: string; roomId: string; sid?: string }) =>
    PlayerAuthentication.refreshJWT.decorator.refreshJWT.sign({
      userId: payload.userId,
      roomId: payload.roomId,
      sid: payload.sid ?? Sessions.start(playerSession(payload)),
      type: 'refresh',
    });

  static async authenticateRoom(
    token: unknown,
    roomId: string,
  ): Promise<PlayerAccessTokenPayload | null> {
    const profile = await this.authenticate(typeof token === 'string' ? token : undefined);
    return profile?.roomId === roomId ? profile : null;
  }

  static async authenticate(token: string | undefined): Promise<PlayerAccessTokenPayload | null> {
    if (!token) return null;
    const payload = await PlayerAuthentication.accessJWT.decorator.jwt.verify(token);
    if (!payload || payload.type !== 'access') return null;
    return Sessions.isActive(payload.sid, playerSession(payload)) ? payload : null;
  }

  static async authenticateRefresh(
    token: string | undefined,
  ): Promise<PlayerRefreshTokenPayload | null> {
    if (!token) return null;
    const payload = await PlayerAuthentication.refreshJWT.decorator.refreshJWT.verify(token);
    if (!payload || payload.type !== 'refresh') return null;
    return Sessions.isActive(payload.sid, playerSession(payload)) ? payload : null;
  }

  static async createSession(profile: PlayerProfile, sid?: string) {
    if (sid) Sessions.renew(sid);
    const session = sid ?? Sessions.start(playerSession(profile));
    const [accessToken, refreshToken] = await Promise.all([
      this.signAccessToken({ ...profile, sid: session }),
      this.signRefreshToken({ ...profile, sid: session }),
    ]);
    return { accessToken, refreshToken };
  }

  static setCookies = (
    roomId: string,
    cookie: PlayerSessionCookies,
    session: { accessToken: string; refreshToken: string },
    secure: boolean,
  ) => {
    cookie[accessCookieName(roomId)]?.set({
      value: session.accessToken,
      httpOnly: true,
      maxAge: ACCESS_TOKEN_TTL_SECONDS,
      path: '/',
      sameSite: 'strict',
      secure,
      priority: 'high',
    });
    cookie.player_refresh_token.set({
      value: session.refreshToken,
      httpOnly: true,
      maxAge: SESSION_TTL_SECONDS,
      path: refreshTokenPath(roomId),
      sameSite: 'strict',
      secure,
      priority: 'high',
    });
  };

  static clearCookies = (roomId: string, cookie: PlayerSessionCookies, secure: boolean) => {
    cookie[accessCookieName(roomId)]?.set({
      value: '',
      maxAge: 0,
      httpOnly: true,
      path: '/',
      sameSite: 'strict',
      secure,
    });
    cookie.player_refresh_token.set({
      value: '',
      maxAge: 0,
      httpOnly: true,
      path: refreshTokenPath(roomId),
      sameSite: 'strict',
      secure,
    });
  };
}
