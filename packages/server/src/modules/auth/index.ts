import { AccountAuthentication } from '@server/auth';
import { Sessions } from '@server/auth/session';
import { INSTANCE } from '@server/config/instance';
import { ForbiddenError, UnauthorizedError } from '@server/exceptions';
import { AccountAuthMiddleware } from '@server/middleware';
import { signInLimiter } from '@server/utils/rateLimit';
import { isSecureRequest } from '@server/utils/request';
import Elysia, { status, t } from 'elysia';
import { AccountModel, normalizeEmail } from './model';
import { AccountService } from './service';

export * from './model';
export * from './service';

const sessionCookies = t.Cookie({
  account_access_token: t.Optional(t.String()),
  account_refresh_token: t.Optional(t.String()),
});

export const AuthController = new Elysia()
  .use(AccountAuthMiddleware)
  .get(
    '/auth/me',
    ({ profile }) => ({
      ...AccountService.getOrFail(profile.userId),
      hasPassword: AccountService.hasPassword(profile.userId),
    }),
    {
      requireAccount: true,
    },
  )
  .patch(
    '/auth/me',
    async ({ profile, body }) => {
      const passwordChanged = await AccountService.update(profile.userId, body);
      if (passwordChanged) {
        Sessions.endAll({ kind: 'account', subjectId: profile.userId, roomId: null }, profile.sid);
      }
      return status(204);
    },
    {
      requireAccount: true,
      body: AccountModel.updateModel,
    },
  )
  .post(
    '/auth/register',
    async ({ body, cookie, request }) => {
      if (!INSTANCE.isSignUpEnabled()) throw new ForbiddenError('Sign-up is disabled');
      const account = await AccountService.create(body);

      const session = await AccountAuthentication.createSession({
        userId: account.id,
        name: account.name,
        role: account.permission,
      });

      AccountAuthentication.setCookies(cookie, session, isSecureRequest(request));
      return status(201);
    },
    {
      body: AccountModel.createModel,
      cookie: sessionCookies,
    },
  )
  .post(
    '/auth/login',
    async ({ body, cookie, request }) => {
      const attempts = `account:${normalizeEmail(body.email)}`;
      if (signInLimiter.isBlocked(attempts)) {
        return status(429, 'Too many sign-in attempts');
      }

      const user = await AccountService.verifyCredentials(body);
      if (!user) {
        signInLimiter.fail(attempts);
        throw new UnauthorizedError();
      }
      signInLimiter.succeed(attempts);

      const session = await AccountAuthentication.createSession({
        userId: user.id,
        name: user.name,
        role: user.permission,
      });

      AccountAuthentication.setCookies(cookie, session, isSecureRequest(request));
      return status(204);
    },
    {
      body: AccountModel.loginModel,
      cookie: sessionCookies,
    },
  )
  .post(
    '/auth/logout',
    async ({ cookie, profile, request }) => {
      Sessions.end(profile.sid);
      AccountAuthentication.clearCookies(cookie, isSecureRequest(request));
      return status(204);
    },
    {
      requireAccount: true,
    },
  )
  .post(
    '/auth/refreshToken',
    async ({ cookie, request }) => {
      const payload = await AccountAuthentication.authenticateRefresh(
        cookie.account_refresh_token.value,
      );
      const user = payload ? AccountService.getEntity(payload.userId) : null;
      if (!payload || !user) {
        AccountAuthentication.clearCookies(cookie, isSecureRequest(request));
        throw new UnauthorizedError();
      }

      const session = await AccountAuthentication.createSession(
        { userId: user.id, name: user.name, role: user.permission },
        payload.sid,
      );

      AccountAuthentication.setCookies(cookie, session, isSecureRequest(request));
      return status(204);
    },
    {
      cookie: sessionCookies,
    },
  );
