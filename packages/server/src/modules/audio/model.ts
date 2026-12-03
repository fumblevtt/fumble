import { MAX_AUDIO_FILE_SIZE } from '@fumblevtt/shared';
import { t } from 'elysia';
import { TypeCompiler } from 'elysia/type-system';
import { peaksModel } from '@server/storage/audio-library';

const name = t.String({ minLength: 1, maxLength: 200 });
const path = t.String({ minLength: 1, maxLength: 4096 });
const trackId = t.String({ minLength: 1, maxLength: 100 });

export namespace AudioModel {
  export const upload = t.Object({
    file: t.File({ maxSize: MAX_AUDIO_FILE_SIZE }),
    name: t.Optional(name),
    parentPath: t.Optional(path),
  });

  export const folder = t.Object({ name, parentPath: t.Optional(t.Nullable(path)) });

  export const update = t.Object({
    volume: t.Optional(t.Number({ minimum: 0, maximum: 1 })),
    loop: t.Optional(t.Boolean()),
    duration: t.Optional(t.Number({ exclusiveMinimum: 0, maximum: 86_400 })),
    peaks: t.Optional(peaksModel),
  });

  export const sceneTrack = t.Pick(update, ['volume', 'loop']);

  export const rename = t.Object({ path, name });

  export const move = t.Object({ path, parentPath: path });

  export const remove = t.Object({
    path,
    tabId: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
  });

  export const restore = t.Object({ trashId: t.String({ format: 'uuid' }) });

  export const sceneTracks = t.Object({
    trackIds: t.Array(trackId, { maxItems: 100, uniqueItems: true }),
  });

  export const action = TypeCompiler.Compile(
    t.Union([
      t.Tuple([
        t.Union([t.Literal('play'), t.Literal('playOnce'), t.Literal('pause'), t.Literal('stop')]),
        trackId,
      ]),
      t.Tuple([t.Literal('seek'), trackId, t.Number({ minimum: 0, maximum: 86_400 })]),
      t.Tuple([t.Literal('stopAll')]),
    ]),
  );
}

export type AudioUpload = typeof AudioModel.upload.static;
export type AudioUpdate = typeof AudioModel.update.static;
