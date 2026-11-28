import { PlayerAuthMiddleware } from '@server/middleware';
import Elysia, { t } from 'elysia';
import { tokenModel } from './model';
import { TokenService } from './service';

const path = t.String({ minLength: 1, maxLength: 4096 });
const name = t.String({ minLength: 1, maxLength: 200 });

export const TokensController = new Elysia({ prefix: '/rooms/:id/tokens' })
  .use(PlayerAuthMiddleware)
  .get('/', ({ profile }) => TokenService.list(profile.roomId), { isPlayerAdmin: true })
  .post(
    '/',
    ({ profile, body }) =>
      TokenService.enqueue(profile.roomId, () => TokenService.create(profile.roomId, body)),
    {
      isPlayerAdmin: true,
      body: t.Object({
        name,
        parentPath: t.Optional(t.Nullable(path)),
        isFolder: t.Optional(t.Boolean()),
        token: t.Optional(tokenModel),
      }),
    },
  )
  .put(
    '/:tokenId',
    ({ profile, params, body }) =>
      TokenService.enqueue(profile.roomId, () =>
        TokenService.update(profile.roomId, params.tokenId, body),
      ),
    { isPlayerAdmin: true, body: tokenModel },
  )
  .post(
    '/rename',
    ({ profile, body }) =>
      TokenService.enqueue(profile.roomId, () => TokenService.rename(profile.roomId, body)),
    {
      isPlayerAdmin: true,
      body: t.Object({ path, name }),
    },
  )
  .post(
    '/move',
    ({ profile, body }) =>
      TokenService.enqueue(profile.roomId, () => TokenService.move(profile.roomId, body)),
    {
      isPlayerAdmin: true,
      body: t.Object({ path, parentPath: path }),
    },
  )
  .delete(
    '/',
    async ({ profile, body, status }) => {
      await TokenService.enqueue(profile.roomId, () =>
        TokenService.remove(profile.roomId, body.path),
      );
      return status(204);
    },
    { isPlayerAdmin: true, body: t.Object({ path }) },
  );
