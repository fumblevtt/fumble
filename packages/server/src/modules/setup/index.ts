import { AccountAuthentication } from '@server/auth';
import { signInLimiter } from '@server/utils/rateLimit';
import { isSecureRequest } from '@server/utils/request';
import Elysia, { status, t } from 'elysia';
import { ForbiddenError } from '@server/exceptions';
import { SetupModel } from './model';
import { SetupService } from './service';

export * from './model';
export * from './service';

const SETUP_ATTEMPTS = 'setup';

export const SetupController = new Elysia()
  .get('/setup', () => ({ required: SetupService.isRequired() }), {
    response: SetupModel.status,
  })
  .post(
    '/setup',
    async ({ body, cookie, request }) => {
      if (signInLimiter.isBlocked(SETUP_ATTEMPTS)) {
        return status(429, 'Too many setup attempts');
      }

      const account = await SetupService.createAdministrator(body).catch((error: unknown) => {
        if (error instanceof ForbiddenError) signInLimiter.fail(SETUP_ATTEMPTS);
        throw error;
      });
      signInLimiter.succeed(SETUP_ATTEMPTS);

      const session = await AccountAuthentication.createSession({
        userId: account.id,
        name: account.name,
        role: account.permission,
      });
      AccountAuthentication.setCookies(cookie, session, isSecureRequest(request));
      return status(201);
    },
    {
      body: SetupModel.createAdministrator,
      cookie: t.Cookie({
        account_access_token: t.Optional(t.String()),
        account_refresh_token: t.Optional(t.String()),
      }),
    },
  );
