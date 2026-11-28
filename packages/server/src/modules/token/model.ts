import { t } from 'elysia';
import { TypeCompiler } from 'elysia/type-system';
import { imageCropModel } from '@server/utils/image-crop';

export const tokenModel = t.Object({
  name: t.String({ minLength: 1, maxLength: 200 }),
  image: t.Nullable(
    t.String({
      maxLength: 2_000_000,
      pattern:
        '^data:image/(png|jpeg|webp|gif|avif|heic|bmp|x-icon|tiff);base64,[A-Za-z0-9+/]+={0,2}$',
    }),
  ),
  crop: imageCropModel,
  ringColor: t.String({ minLength: 1, maxLength: 64 }),
  ringWidth: t.Number({ minimum: 0, maximum: 32 }),
  playerId: t.Nullable(t.String({ minLength: 1, maxLength: 64 })),
  width: t.Number({ minimum: 0.25, maximum: 20 }),
  height: t.Number({ minimum: 0.25, maximum: 20 }),
});

export const tokenValidator = TypeCompiler.Compile(tokenModel);

export const placedTokenValidator = TypeCompiler.Compile(
  t.Object({
    templateId: t.Nullable(t.String({ minLength: 1, maxLength: 100 })),
    appearance: t.Omit(tokenModel, ['width', 'height', 'playerId']),
  }),
);
