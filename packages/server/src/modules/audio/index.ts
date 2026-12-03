import { PlayerAuthMiddleware } from '@server/middleware';
import Elysia, { status } from 'elysia';
import { SceneService } from '../scene/service';
import { AudioModel } from './model';
import { AudioService } from './service';

export const AudioController = new Elysia({ prefix: '/rooms/:id/audio' })
  .use(PlayerAuthMiddleware)
  .get('/', ({ profile }) => AudioService.list(profile.roomId), { isPlayerAdmin: true })
  .get(
    '/scenes/:sceneId',
    ({ profile, params }) => AudioService.sceneTracks(profile.roomId, params.sceneId),
    { isPlayerAdmin: true },
  )
  .put(
    '/scenes/:sceneId',
    ({ profile, params, body }) => {
      SceneService.getById({ roomId: profile.roomId, sceneId: params.sceneId });
      return AudioService.setSceneTracks(profile.roomId, params.sceneId, body.trackIds);
    },
    { isPlayerAdmin: true, body: AudioModel.sceneTracks },
  )
  .patch(
    '/scenes/:sceneId/:trackId',
    ({ profile, params, body }) =>
      AudioService.updateSceneTrack(profile.roomId, params.sceneId, params.trackId, body),
    { isPlayerAdmin: true, body: AudioModel.sceneTrack },
  )
  .post('/', ({ profile, body }) => AudioService.upload(profile.roomId, body), {
    isPlayerAdmin: true,
    body: AudioModel.upload,
  })
  .post('/folders', ({ profile, body }) => AudioService.createFolder(profile.roomId, body), {
    isPlayerAdmin: true,
    body: AudioModel.folder,
  })
  .post('/rename', ({ profile, body }) => AudioService.rename(profile.roomId, body), {
    isPlayerAdmin: true,
    body: AudioModel.rename,
  })
  .post('/move', ({ profile, body }) => AudioService.move(profile.roomId, body), {
    isPlayerAdmin: true,
    body: AudioModel.move,
  })
  .delete(
    '/',
    async ({ profile, body }) => {
      return { trashId: await AudioService.remove(profile.roomId, body.path, body.tabId) };
    },
    { isPlayerAdmin: true, body: AudioModel.remove },
  )
  .post('/restore', ({ profile, body }) => AudioService.restore(profile.roomId, body.trashId), {
    isPlayerAdmin: true,
    body: AudioModel.restore,
  })
  .patch(
    '/:trackId',
    ({ profile, params, body }) => AudioService.update(profile.roomId, params.trackId, body),
    { isPlayerAdmin: true, body: AudioModel.update },
  )
  .get(
    '/:trackId/file',
    async ({ profile, params, set }) => {
      const { path, type } = AudioService.getFile(profile.roomId, params.trackId);
      const file = Bun.file(path);
      if (!type || !(await file.exists())) return status(404, 'Not Found');
      set.headers['content-type'] = type;
      set.headers['content-security-policy'] = "default-src 'none'; sandbox";
      set.headers['cache-control'] = 'private, max-age=31536000, immutable';
      return file;
    },
    { isPlayerAuthenticated: true },
  );
