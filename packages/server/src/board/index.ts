import { PlayerAuthMiddleware } from '@server/middleware';
import Elysia, { status, t } from 'elysia';
import { BOARD_ASSET_FILE, BoardAssets, MAX_BOARD_ASSET_BYTES } from './assets';

export const BoardAssetsController = new Elysia({ prefix: '/rooms/:id/board-assets' })
  .use(PlayerAuthMiddleware)
  .post(
    '/',
    async ({ profile, body }) => {
      const stored = BoardAssets.store(
        profile.roomId,
        new Uint8Array(await body.file.arrayBuffer()),
      );
      void BoardAssets.webp(profile.roomId, stored.hash);
      return stored;
    },
    {
      isPlayerAdmin: true,
      body: t.Object({ file: t.File({ maxSize: MAX_BOARD_ASSET_BYTES }) }),
    },
  )
  .get(
    '/:file',
    async ({ profile, params, set }) => {
      if (!BOARD_ASSET_FILE.test(params.file)) return status(400, 'Invalid file');
      if (!(await BoardAssets.canRead(profile, params.file))) return status(404, 'Not Found');
      const served = await BoardAssets.servedFile(profile.roomId, params.file);
      if (!served) return status(404, 'Not Found');
      const file = Bun.file(BoardAssets.path(profile.roomId, served));
      set.headers['content-security-policy'] = "default-src 'none'; sandbox";
      set.headers['cache-control'] = 'private, max-age=31536000, immutable';
      return file;
    },
    { isPlayerAuthenticated: true },
  );
