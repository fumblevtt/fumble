import {
  isRoomAdmin,
  Permission,
  ROLE_PERMISSIONS,
  RolePermission,
  ROLES,
  WebsocketEvents,
} from '@fumblevtt/shared';
import { getCurrentRole } from '@server/auth/role';
import { PlayerAuthMiddleware } from '@server/middleware';
import { socketServerRef } from '@server/socket';
import Elysia, { t } from 'elysia';
import { PermissionService } from './service';

export * from './service';

export const permissionsBody = t.Partial(
  t.Object(
    Object.fromEntries(
      ROLES.map((role) => [
        role,
        t.Partial(
          t.Object(
            Object.fromEntries(ROLE_PERMISSIONS.map((permission) => [permission, t.Boolean()])),
          ),
        ),
      ]),
    ),
  ),
);

export const PermissionsController = new Elysia({ prefix: '/rooms/:id' })
  .use(PlayerAuthMiddleware)
  .get('/permissions', ({ profile }) => PermissionService.get(profile.roomId), {
    isPlayerAuthenticated: true,
  })
  .put(
    '/permissions',
    ({ body, profile, status }) => {
      const role = getCurrentRole(profile);
      if (!isRoomAdmin(role)) return status(403);
      if (
        role === Permission.Assistant &&
        (Permission.Gamemaster in body || Permission.Assistant in body)
      ) {
        return status(403);
      }

      const permissions = PermissionService.set(profile.roomId, body);
      socketServerRef.current?.to(profile.roomId).emit(WebsocketEvents.PERMISSIONS_UPDATE);
      return permissions;
    },
    {
      requirePermission: RolePermission.ManageUsers,
      body: permissionsBody,
    },
  );
