import { AccountAuthentication } from '@server/auth';
import { InviteAuthentication } from '@server/auth/invite';
import { accessCookieName, PlayerAuthentication } from '@server/auth/player';
import { db } from '@server/db/client';
import { AccountService } from '@server/modules/auth/service';
import Elysia, { status, t } from 'elysia';

export const InviteMiddleware = new Elysia({ name: 'Auth.Invite' })
  .macro('isInviteValid', {
    params: t.Object({
      id: t.String(),
    }),
    cookie: t.Cookie({
      invite_token: t.Optional(t.String()),
    }),
    resolve: async ({ cookie, params }) => {
      const profile = await InviteAuthentication.authenticate(
        cookie.invite_token?.value,
        params.id,
      );
      if (!profile) return status(401);

      return { profile };
    },
  })
  .macro('isRoomAccessible', {
    params: t.Object(
      {
        id: t.String(),
      },
      {
        additionalProperties: true,
      },
    ),
    cookie: t.Cookie({
      account_access_token: t.Optional(t.String()),
      invite_token: t.Optional(t.String()),
    }),
    resolve: async ({ cookie, params }) => {
      const account = await AccountAuthentication.authenticate(cookie.account_access_token?.value);
      if (account) {
        const isMember = db
          .query(`SELECT 1 FROM account_room WHERE account_id = $accountId AND room_id = $roomId`)
          .get({ $accountId: account.userId, $roomId: params.id });
        if (isMember || AccountService.isAdministrator(account.userId)) return { profile: account };
      }

      const player = await PlayerAuthentication.authenticateRoom(
        cookie[accessCookieName(params.id)]?.value,
        params.id,
      );
      if (player) return { profile: player };

      const invite = await InviteAuthentication.authenticate(cookie.invite_token?.value, params.id);
      if (!invite) return status(401);

      return { profile: invite };
    },
  });
