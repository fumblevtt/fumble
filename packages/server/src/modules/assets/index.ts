import { STORAGE } from '@server/config/storage';
import { InviteMiddleware } from '@server/middleware';
import Elysia, { status } from 'elysia';
import { stat } from 'node:fs/promises';

// Only files directly in the room's folder: scenes and notes live in subfolders and are GM-only.
export const AssetsController = new Elysia().use(InviteMiddleware).get(
  '/assets/:id/:file',
  async ({ params, set }) => {
    let filePath: string;
    try {
      filePath = STORAGE.resolve(params.id, params.file);
    } catch {
      return status(400, 'Invalid path');
    }

    const isFile = await stat(filePath).then(
      (stats) => stats.isFile(),
      () => false,
    );
    if (!isFile) return status(404, 'Not Found');

    set.headers['content-security-policy'] = "default-src 'none'; sandbox";
    set.headers['cache-control'] = 'private, max-age=3600';
    return Bun.file(filePath);
  },
  {
    isRoomAccessible: true,
  },
);
