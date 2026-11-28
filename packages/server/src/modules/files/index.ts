import Elysia from 'elysia';
import { FileModel } from './model';
import { FileService } from './service';
import { PlayerAuthMiddleware } from '@server/middleware';

export const FilesController = new Elysia()
  .use(PlayerAuthMiddleware)
  .post(
    '/rooms/:id/files',
    async ({ status, params, profile, body, query }) => {
      await FileService.addFile(params.id, profile.userId, body, query.socketId);
      return status(201);
    },
    {
      isPlayerAdmin: true,
      body: FileModel.fileInputModel,
      query: FileModel.senderQuery,
    },
  )
  .delete(
    '/rooms/:id/files/:fileId',
    async ({ status, params, profile, query }) => {
      await FileService.removeFile(params.id, profile.userId, params.fileId, query.socketId);
      return status(204);
    },
    {
      isPlayerAdmin: true,
      query: FileModel.senderQuery,
    },
  );
