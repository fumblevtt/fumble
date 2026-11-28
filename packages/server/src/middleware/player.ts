import { isRoomAdmin, Permission, type RolePermission } from '@fumblevtt/shared';
import {
  accessCookieName,
  type PlayerAccessTokenPayload,
  PlayerAuthentication,
} from '@server/auth/player';
import { getCurrentRole } from '@server/auth/role';
import { PermissionService } from '@server/modules/permission/service';
import Elysia, { status, t } from 'elysia';

export const PlayerAuthMiddleware = new Elysia({ name: 'Auth.Player' })
  .macro('isPlayerAuthenticated', {
    params: t.Object(
      {
        id: t.String(),
      },
      { additionalProperties: true },
    ),
    resolve: async ({ cookie, params }) => {
      const profile = await PlayerAuthentication.authenticateRoom(
        cookie[accessCookieName(params.id)]?.value,
        params.id,
      );
      if (!profile) return status(401);

      return { profile };
    },
  })
  .macro('isPlayerAdmin', {
    isPlayerAuthenticated: true,
    resolve: async ({ status, profile }) => {
      if (!isRoomAdmin(getCurrentRole(profile))) return status(403);

      return { profile };
    },
  })
  .macro('isPlayerGamemaster', {
    isPlayerAuthenticated: true,
    resolve: async ({ status, profile }) => {
      if (getCurrentRole(profile) !== Permission.Gamemaster) {
        return status(403, 'Gamemaster only');
      }

      return { profile };
    },
  })
  .macro('requirePermission', (permission: RolePermission) => ({
    isPlayerAuthenticated: true,
    resolve: async ({ status, ...context }) => {
      const { profile } = context as unknown as { profile: PlayerAccessTokenPayload };
      if (!PermissionService.can(profile, permission)) {
        return status(403, `Not allowed: ${permission}`);
      }

      return { profile };
    },
  }));
