import { AccountAuthMiddleware } from '@server/middleware';
import Elysia, { t } from 'elysia';
import { WebsocketEvents } from '@fumblevtt/shared';
import { socketServerRef } from '@server/socket';
import { PermissionService, permissionsBody } from '../permission';
import { PlayerModel } from '../player/model';
import { PlayerService } from '../player/service';
import { RoomModel } from '../room/model';
import { RoomService } from '../room/service';
import { notifyModulesChanged, RoomModuleModel, RoomModuleService } from '../room-module';

export const AccountRoomsController = new Elysia()
  .use(AccountAuthMiddleware)
  .get('/account/rooms', ({ profile }) => RoomService.list(profile.userId), {
    requireAccount: true,
  })
  .post(
    '/account/rooms',
    async ({ body, profile, status }) => {
      await RoomService.create(body, profile.userId);
      return status(201);
    },
    {
      requireAccount: true,
      body: RoomModel.roomCreateModel,
    },
  )
  .patch(
    '/account/rooms/:id',
    async ({ params: { id }, body, profile, status }) => {
      await RoomService.update(id, body, profile.userId);
      return status(204);
    },
    {
      requireAccount: true,
      body: RoomModel.roomInputModel,
    },
  )
  .delete(
    '/account/rooms/:id/image',
    async ({ params: { id }, profile, status }) => {
      await RoomService.removeImage(id, profile.userId);
      return status(204);
    },
    { requireAccount: true },
  )
  .delete(
    '/account/rooms/:id',
    async ({ params: { id }, profile, status }) => {
      await RoomService.delete(id, profile.userId);
      return status(204);
    },
    { requireAccount: true },
  )
  .get(
    '/account/rooms/:id/invite',
    ({ params: { id }, profile }) => {
      RoomService.assertCanManage(id, profile.userId);
      return RoomService.getInviteLink(id, profile.userId);
    },
    { requireAccount: true },
  )
  .post(
    '/account/rooms/:id/invite',
    ({ params: { id }, profile }) => {
      RoomService.assertCanManage(id, profile.userId);
      return RoomService.resetInviteLink(id, profile.userId);
    },
    { requireAccount: true },
  )
  .post('/account/module-downloads', ({ body }) => RoomModuleService.download(body), {
    requireAccount: true,
    body: RoomModuleModel.source,
    response: RoomModuleModel.download,
  })
  .post('/account/module-uploads', ({ body }) => RoomModuleService.upload(body.files, body.paths), {
    requireAccount: true,
    body: RoomModuleModel.upload,
    response: RoomModuleModel.download,
  })
  .delete(
    '/account/module-downloads',
    async ({ body, status }) => {
      await RoomModuleService.discard(body.downloads);
      return status(204);
    },
    { requireAccount: true, body: RoomModuleModel.discard },
  )
  .get(
    '/account/rooms/:id/users',
    ({ params: { id }, profile }) => {
      RoomService.assertCanManage(id, profile.userId);
      return PlayerService.getByRoomId(id);
    },
    { requireAccount: true, response: t.Array(PlayerModel.model) },
  )
  .patch(
    '/account/rooms/:id/users',
    async ({ params: { id }, body, profile, status }) => {
      RoomService.assertCanManage(id, profile.userId);
      await PlayerService.saveUsers(id, body.users, { managesGamemasters: true });
      return status(204);
    },
    { requireAccount: true, body: t.Object({ users: t.Array(PlayerModel.updateModel) }) },
  )
  .delete(
    '/account/rooms/:id/users/:userId',
    ({ params: { id, userId }, profile, status }) => {
      RoomService.assertCanManage(id, profile.userId);
      PlayerService.removeUser(id, userId, true);
      return status(204);
    },
    { requireAccount: true },
  )
  .get(
    '/account/rooms/:id/permissions',
    ({ params: { id }, profile }) => {
      RoomService.assertCanManage(id, profile.userId);
      return PermissionService.get(id);
    },
    { requireAccount: true },
  )
  .put(
    '/account/rooms/:id/permissions',
    ({ params: { id }, body, profile }) => {
      RoomService.assertCanManage(id, profile.userId);
      const permissions = PermissionService.set(id, body);
      socketServerRef.current?.to(id).emit(WebsocketEvents.PERMISSIONS_UPDATE);
      return permissions;
    },
    { requireAccount: true, body: permissionsBody },
  )
  .get(
    '/account/rooms/:id/modules',
    ({ params: { id }, profile }) => {
      RoomService.assertCanManage(id, profile.userId);
      return RoomModuleService.list(id);
    },
    { requireAccount: true, response: t.Array(RoomModuleModel.dto) },
  )
  .put(
    '/account/rooms/:id/modules',
    async ({ params: { id }, body, profile }) => {
      RoomService.assertCanManage(id, profile.userId);
      return notifyModulesChanged(id, await RoomModuleService.apply(id, body));
    },
    {
      requireAccount: true,
      body: RoomModuleModel.changes,
      response: t.Array(RoomModuleModel.dto),
    },
  )
  .post(
    '/account/rooms/:id/modules/:moduleId/check',
    async ({ params: { id, moduleId }, profile }) => {
      RoomService.assertCanManage(id, profile.userId);
      return { download: await RoomModuleService.checkUpdate(id, moduleId) };
    },
    {
      requireAccount: true,
      params: t.Object({ id: t.String(), moduleId: RoomModuleModel.moduleId }),
      response: RoomModuleModel.updateCheck,
    },
  );
