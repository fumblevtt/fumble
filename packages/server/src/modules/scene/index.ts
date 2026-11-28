import { WebsocketEvents } from '@fumblevtt/shared';
import { PlayerAuthMiddleware } from '@server/middleware';
import { socketServerRef } from '@server/socket';
import Elysia, { t } from 'elysia';
import { RolePermission } from '@fumblevtt/shared';
import { PlayerService } from '../player/service';
import { SceneService } from './service';

export * from './model';
export * from './service';

const path = t.String({ minLength: 1, maxLength: 4096 });
const name = t.String({ minLength: 1, maxLength: 200 });

function changedTree<T>(roomId: string, result: T) {
  socketServerRef.current?.to(roomId).emit(WebsocketEvents.SCENES_UPDATE);
  return result;
}

export const ScenesController = new Elysia({ prefix: '/rooms/:id' })
  .use(PlayerAuthMiddleware)
  .get('/scenes/', ({ profile }) => SceneService.tree.list(profile.roomId), {
    requirePermission: RolePermission.NavigateScenes,
  })
  .post(
    '/scenes/',
    ({ body, profile }) =>
      changedTree(profile.roomId, SceneService.tree.create(profile.roomId, body)),
    {
      isPlayerAdmin: true,
      body: t.Object({
        name,
        parentPath: t.Optional(t.Nullable(path)),
        isFolder: t.Optional(t.Boolean()),
      }),
    },
  )
  .post(
    '/scenes/rename',
    ({ body, profile }) =>
      changedTree(profile.roomId, SceneService.tree.rename(profile.roomId, body)),
    {
      isPlayerAdmin: true,
      body: t.Object({ path, name }),
    },
  )
  .post(
    '/scenes/move',
    ({ body, profile }) =>
      changedTree(profile.roomId, SceneService.tree.move(profile.roomId, body)),
    {
      isPlayerAdmin: true,
      body: t.Object({ path, parentPath: path }),
    },
  )
  .post(
    '/scenes/copy',
    async ({ body, profile }) =>
      changedTree(profile.roomId, await SceneService.tree.copy(profile.roomId, body)),
    {
      isPlayerAdmin: true,
      body: t.Object({ path, parentPath: path }),
    },
  )
  .delete(
    '/scenes/',
    async ({ body, status, profile }) => {
      await SceneService.tree.delete(profile.roomId, body);
      return changedTree(profile.roomId, status(204));
    },
    {
      isPlayerAdmin: true,
      body: t.Object({ path }),
    },
  )
  .get(
    '/scenes/:sceneId',
    ({ params, profile }) =>
      SceneService.getContentById({ roomId: profile.roomId, sceneId: params.sceneId }),
    { isPlayerAdmin: true },
  )
  .post(
    '/scenes/:sceneId/navigate',
    async ({ params, status, profile }) => {
      await PlayerService.navigate({ ...profile, sceneId: params.sceneId });
      return status(204);
    },
    { requirePermission: RolePermission.NavigateScenes },
  )
  .post(
    '/scenes/:sceneId/summon',
    async ({ params, body, status, profile }) => {
      await PlayerService.summon({
        roomId: profile.roomId,
        sceneId: params.sceneId,
        userIds: body.userIds,
      });
      return status(204);
    },
    {
      isPlayerAdmin: true,
      body: t.Object({ userIds: t.Array(t.String(), { minItems: 1 }) }),
    },
  )
  .post(
    '/scenes/:sceneId/activate',
    async ({ params, status, profile }) => {
      await SceneService.activate({ roomId: profile.roomId, sceneId: params.sceneId });
      return status(204);
    },
    { isPlayerAdmin: true },
  );
