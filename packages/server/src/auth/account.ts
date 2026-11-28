import jwt from '@elysiajs/jwt';
import { AccountPermission } from '@fumblevtt/shared';
import type { Cookie } from 'elysia';
import { t } from 'elysia';
import { SESSION_TTL_SECONDS, Sessions } from './session';

const accessTokenSchema = t.Object({
  userId: t.String(),
  name: t.String(),
  role: t.Enum(AccountPermission),
  sid: t.String(),
  type: t.Literal('access'),
  exp: t.Optional(t.Number()),
});

const refreshTokenSchema = t.Object({
  userId: t.String(),
  sid: t.String(),
  type: t.Literal('refresh'),
  exp: t.Optional(t.Number()),
});

export type AccountAccessTokenPayload = typeof accessTokenSchema.static;
export type AccountRefreshTokenPayload = typeof refreshTokenSchema.static;
export type AccountProfile = Omit<AccountAccessTokenPayload, 'type' | 'sid' | 'exp'>;

type AccountSessionCookies = Record<string, Cookie<unknown>> & {
  account_access_token: Cookie<string | undefined>;
  account_refresh_token: Cookie<string | undefined>;
};

const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;
const REFRESH_TOKEN_PATH = '/api/auth/refreshToken';

const accountSession = (payload: { userId: string }) =>
  ({ kind: 'account', subjectId: payload.userId, roomId: null }) as const;

export abstract class AccountAuthentication {
  static accessJWT = jwt({
    name: 'jwt',
    secret: process.env.ACCOUNT_ACCESS_JWT_SECRET!,
    exp: `${ACCESS_TOKEN_TTL_SECONDS}s`,
    schema: accessTokenSchema,
  });

  static refreshJWT = jwt({
    name: 'refreshJWT',
    secret: process.env.ACCOUNT_REFRESH_JWT_SECRET!,
    exp: `${SESSION_TTL_SECONDS}s`,
    schema: refreshTokenSchema,
  });

  static signAccessToken = async (payload: AccountProfile & { sid?: string }) =>
    AccountAuthentication.accessJWT.decorator.jwt.sign({
      ...payload,
      sid: payload.sid ?? Sessions.start(accountSession(payload)),
      type: 'access',
    });

  static signRefreshToken = async (payload: { userId: string; sid?: string }) =>
    AccountAuthentication.refreshJWT.decorator.refreshJWT.sign({
      userId: payload.userId,
      sid: payload.sid ?? Sessions.start(accountSession(payload)),
      type: 'refresh',
    });

  static async authenticate(token: string | undefined): Promise<AccountAccessTokenPayload | null> {
    if (!token) return null;
    const payload = await AccountAuthentication.accessJWT.decorator.jwt.verify(token);
    if (!payload || payload.type !== 'access') return null;
    return Sessions.isActive(payload.sid, accountSession(payload)) ? payload : null;
  }

  static async authenticateRefresh(
    token: string | undefined,
  ): Promise<AccountRefreshTokenPayload | null> {
    if (!token) return null;
    const payload = await AccountAuthentication.refreshJWT.decorator.refreshJWT.verify(token);
    if (!payload || payload.type !== 'refresh') return null;
    return Sessions.isActive(payload.sid, accountSession(payload)) ? payload : null;
  }

  static async createSession(profile: AccountProfile, sid?: string) {
    if (sid) Sessions.renew(sid);
    const session = sid ?? Sessions.start(accountSession(profile));
    const [accessToken, refreshToken] = await Promise.all([
      this.signAccessToken({ ...profile, sid: session }),
      this.signRefreshToken({ userId: profile.userId, sid: session }),
    ]);
    return { accessToken, refreshToken };
  }

  static setCookies = (
    cookie: AccountSessionCookies,
    session: { accessToken: string; refreshToken: string },
    secure: boolean,
  ) => {
    cookie.account_access_token.set({
      value: session.accessToken,
      httpOnly: true,
      maxAge: ACCESS_TOKEN_TTL_SECONDS,
      path: '/',
      sameSite: 'strict',
      secure,
      priority: 'high',
    });

    cookie.account_refresh_token.set({
      value: session.refreshToken,
      httpOnly: true,
      maxAge: SESSION_TTL_SECONDS,
      path: REFRESH_TOKEN_PATH,
      sameSite: 'strict',
      secure,
      priority: 'high',
    });

    // Readable by the client, to know there is a session.
    cookie.account_session.set({
      value: '1',
      httpOnly: false,
      maxAge: SESSION_TTL_SECONDS,
      path: '/',
      sameSite: 'strict',
      secure,
    });
  };

  /** With the attributes they were set with, so the browser drops them. */
  static clearCookies = (cookie: AccountSessionCookies, secure: boolean) => {
    cookie.account_access_token.set({
      value: '',
      maxAge: 0,
      httpOnly: true,
      path: '/',
      sameSite: 'strict',
      secure,
    });

    cookie.account_refresh_token.set({
      value: '',
      maxAge: 0,
      httpOnly: true,
      path: REFRESH_TOKEN_PATH,
      sameSite: 'strict',
      secure,
    });

    cookie.account_session.set({
      value: '',
      maxAge: 0,
      path: '/',
      sameSite: 'strict',
      secure,
    });
  };
}
