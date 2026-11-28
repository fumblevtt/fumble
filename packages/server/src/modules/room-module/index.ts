import { WebsocketEvents } from '@fumblevtt/shared';
import { PlayerAuthMiddleware } from '@server/middleware';
import { socketServerRef } from '@server/socket-server';
import Elysia, { t } from 'elysia';
import { RoomModuleModel } from './model';
import { RoomModuleService } from './service';

export * from './model';
export * from './service';

export function notifyModulesChanged<T>(roomId: string, result: T): T {
  socketServerRef.current?.to(roomId).emit(WebsocketEvents.MODULES_UPDATE);
  return result;
}

export const ModuleRegistryController = new Elysia().get(
  '/module-registry',
  () => RoomModuleService.known(),
  { response: t.Array(RoomModuleModel.knownModule) },
);

export const RoomModulesController = new Elysia({ prefix: '/rooms/:id/modules' })
  .use(PlayerAuthMiddleware)
  .get('/', ({ profile }) => RoomModuleService.list(profile.roomId), {
    isPlayerAuthenticated: true,
    response: t.Array(RoomModuleModel.dto),
  })
  .put(
    '/',
    async ({ body, profile }) =>
      notifyModulesChanged(profile.roomId, await RoomModuleService.apply(profile.roomId, body)),
    {
      isPlayerAdmin: true,
      body: RoomModuleModel.changes,
      response: t.Array(RoomModuleModel.dto),
    },
  )
  .post('/downloads', ({ body }) => RoomModuleService.download(body), {
    isPlayerAdmin: true,
    body: RoomModuleModel.source,
    response: RoomModuleModel.download,
  })
  .post('/uploads', ({ body }) => RoomModuleService.upload(body.files, body.paths), {
    isPlayerAdmin: true,
    body: RoomModuleModel.upload,
    response: RoomModuleModel.download,
  })
  .delete(
    '/downloads',
    async ({ body, status }) => {
      await RoomModuleService.discard(body.downloads);
      return status(204);
    },
    { isPlayerAdmin: true, body: RoomModuleModel.discard },
  )
  .post(
    '/:moduleId/check',
    async ({ params, profile }) => ({
      download: await RoomModuleService.checkUpdate(profile.roomId, params.moduleId),
    }),
    {
      isPlayerAdmin: true,
      params: t.Object({ id: t.String(), moduleId: RoomModuleModel.moduleId }),
      response: RoomModuleModel.updateCheck,
    },
  );
