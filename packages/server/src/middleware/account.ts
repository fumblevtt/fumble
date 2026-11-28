import { type AccountAccessTokenPayload, AccountAuthentication } from '@server/auth';
import { AccountService } from '@server/modules/auth/service';
import Elysia, { status, t } from 'elysia';

export const AccountAuthMiddleware = new Elysia({ name: 'Auth.Account' })
  .macro('requireAccount', {
    cookie: t.Cookie({
      account_access_token: t.Optional(t.String()),
      account_refresh_token: t.Optional(t.String()),
    }),
    resolve: async ({ cookie }) => {
      const profile = await AccountAuthentication.authenticate(cookie.account_access_token?.value);
      if (!profile) return status(401);

      return { profile };
    },
  })
  .macro('isMaybeAccountAuthenticated', {
    cookie: t.Cookie({
      account_access_token: t.Optional(t.String()),
    }),
    resolve: async ({ cookie }): Promise<{ profile: AccountAccessTokenPayload | null }> => ({
      profile: await AccountAuthentication.authenticate(cookie.account_access_token?.value),
    }),
  })
  .macro('requireAdmin', {
    requireAccount: true,
    resolve: ({ profile }) => {
      if (!AccountService.isAdministrator(profile.userId)) return status(403);
      return { profile };
    },
  });
