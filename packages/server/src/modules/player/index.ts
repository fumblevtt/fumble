import Elysia, { status, t } from 'elysia';
import { PlayerModel, playerAvatarModel, playerSettingsModel } from './model';
import { avatarTypeOf, PlayerService } from './service';
import { STORAGE } from '@server/config/storage';

import { Permission, RolePermission } from '@fumblevtt/shared';
import { getCurrentRole } from '@server/auth/role';
import { InviteMiddleware, PlayerAuthMiddleware } from '@server/middleware';
import { ForbiddenError, ResourceNotFoundError } from '@server/exceptions';
import { Sessions } from '@server/auth/session';
import { PermissionService } from '@server/modules/permission/service';
import { TokenService } from '@server/modules/token/service';

const managesGamemasters = (profile: { userId: string; roomId: string }) =>
  getCurrentRole(profile) === Permission.Gamemaster;

function assertMayChange(
  profile: { userId: string; roomId: string },
  target: { userId: string; roomId: string },
) {
  if (
    profile.userId === target.userId &&
    !PermissionService.can(profile, RolePermission.ManageSettings)
  ) {
    throw new ForbiddenError('Not allowed to manage personal settings');
  }
  if (!managesGamemasters(profile) && getCurrentRole(target) === Permission.Gamemaster) {
    throw new ForbiddenError('Only gamemasters can change gamemasters');
  }
}

async function changeAppearance<T>(roomId: string, change: () => T | Promise<T>): Promise<T> {
  const result = await change();
  try {
    await TokenService.playerChanged(roomId);
  } catch (error) {
    console.error(`Failed to update player tokens in room ${roomId}`, error);
  }
  return result;
}

export const PlayersController = new Elysia()
  .use(PlayerAuthMiddleware)
  .use(InviteMiddleware)
  .get(
    '/rooms/:id/players/me',
    ({ profile }) => {
      const player = PlayerService.get(profile);
      if (!player) throw new ResourceNotFoundError();
      return { ...player, session: { expiresAt: profile.exp ?? null } };
    },
    {
      isPlayerAuthenticated: true,
    },
  )
  .patch(
    '/rooms/:id/players/me',
    ({ profile, body }) =>
      changeAppearance(profile.roomId, () => PlayerService.updateSettings(profile, body)),
    {
      requirePermission: RolePermission.ManageSettings,
      body: playerSettingsModel,
    },
  )
  .put(
    '/rooms/:id/players/me/avatar',
    ({ profile, body }) =>
      changeAppearance(profile.roomId, () => PlayerService.setAvatar(profile, body)),
    { requirePermission: RolePermission.ManageSettings, body: playerAvatarModel },
  )
  .delete(
    '/rooms/:id/players/me/avatar',
    ({ profile }) => changeAppearance(profile.roomId, () => PlayerService.removeAvatar(profile)),
    {
      requirePermission: RolePermission.ManageSettings,
    },
  )
  .get(
    '/rooms/:id/avatars/:file',
    async ({ params, set }) => {
      const type = avatarTypeOf(params.file);
      let path: string;
      try {
        path = STORAGE.getAvatarPath(params.id, params.file);
      } catch {
        return status(400, 'Invalid path');
      }
      const file = Bun.file(path);
      if (!type || !(await file.exists())) return status(404, 'Not Found');

      // Each upload gets a new file name, so it can be cached forever.
      set.headers['content-type'] = type;
      set.headers['content-security-policy'] = "default-src 'none'; sandbox";
      set.headers['cache-control'] = 'private, max-age=31536000, immutable';
      return file;
    },
    { isRoomAccessible: true },
  )
  .get('/rooms/:id/users', ({ params }) => PlayerService.getByRoomId(params.id), {
    isRoomAccessible: true,
    response: t.Array(PlayerModel.model),
  })
  .post(
    '/rooms/:id/users',
    async ({ params, body, status, profile }) => {
      if (!managesGamemasters(profile) && body.permission === Permission.Gamemaster) {
        throw new ForbiddenError('Only gamemasters can add gamemasters');
      }

      await PlayerService.create({ ...body, roomId: params.id });
      return status(204);
    },
    {
      requirePermission: RolePermission.ManageUsers,
      body: PlayerModel.updateModel,
    },
  )
  .patch(
    '/rooms/:id/users',
    async ({ params, body, status, profile }) => {
      const roomId = params.id;

      if (!managesGamemasters(profile)) {
        for (const update of body.users) {
          const existing = update.id
            ? PlayerService.getEntity({ userId: update.id, roomId })
            : null;
          const changesGamemaster =
            existing?.permission === Permission.Gamemaster
              ? update.permission !== Permission.Gamemaster ||
                update.name !== existing.name ||
                (update.password !== undefined && update.password !== '')
              : update.permission === Permission.Gamemaster;
          if (changesGamemaster)
            throw new ForbiddenError('Only gamemasters can manage gamemasters');
        }
      }

      await PlayerService.updateUsers({ ...body, roomId });
      for (const user of body.users) {
        if (user.id && user.password) {
          Sessions.endAll({ kind: 'player', subjectId: user.id, roomId }, profile.sid);
        }
      }
      return status(204);
    },
    {
      requirePermission: RolePermission.ManageUsers,
      body: t.Object({
        users: t.Array(PlayerModel.updateModel),
      }),
    },
  )
  .patch(
    '/rooms/:id/users/:userId/settings',
    ({ params: { id: roomId, userId }, profile, body }) => {
      assertMayChange(profile, { userId, roomId });
      return changeAppearance(roomId, () => PlayerService.updateSettings({ userId, roomId }, body));
    },
    { requirePermission: RolePermission.ManageUsers, body: playerSettingsModel },
  )
  .put(
    '/rooms/:id/users/:userId/avatar',
    ({ params: { id: roomId, userId }, profile, body }) => {
      assertMayChange(profile, { userId, roomId });
      return changeAppearance(roomId, () => PlayerService.setAvatar({ userId, roomId }, body));
    },
    { requirePermission: RolePermission.ManageUsers, body: playerAvatarModel },
  )
  .delete(
    '/rooms/:id/users/:userId/avatar',
    ({ params: { id: roomId, userId }, profile }) => {
      assertMayChange(profile, { userId, roomId });
      return changeAppearance(roomId, () => PlayerService.removeAvatar({ userId, roomId }));
    },
    { requirePermission: RolePermission.ManageUsers },
  )
  .delete(
    '/rooms/:id/users/:userId',
    async ({ params: { id: roomId, userId }, status, profile }) => {
      if (
        !managesGamemasters(profile) &&
        getCurrentRole({ userId, roomId }) === Permission.Gamemaster
      ) {
        throw new ForbiddenError('Only gamemasters can remove gamemasters');
      }

      PlayerService.deleteUser({ roomId, userId });
      return status(204);
    },
    { requirePermission: RolePermission.ManageUsers },
  );
