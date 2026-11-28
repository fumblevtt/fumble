import { t } from 'elysia';
import { TypeCompiler } from 'elysia/type-system';

export const imageCropProperties = {
  x: t.Number({ minimum: 0, maximum: 1 }),
  y: t.Number({ minimum: 0, maximum: 1 }),
  zoom: t.Number({ minimum: 1, maximum: 4 }),
};

export const imageCropModel = t.Object(imageCropProperties);

export const imageCropValidator = TypeCompiler.Compile(imageCropModel);
