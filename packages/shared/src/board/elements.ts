import { defineElement, type ElementRecord } from '@neo-excalidraw/core';
import * as v from 'valibot';

export const TOKEN_TYPE = 'fumble.token';
export const OWNER_KEY = 'fumble.owner';
export const IMAGE_TYPE_ID = 'core.image';

const cropSchema = v.object({
  x: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
  y: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
  zoom: v.pipe(v.number(), v.minValue(1), v.maxValue(10)),
});

export const tokenPropsSchema = v.object({
  templateId: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(100))),
  appearance: v.object({
    name: v.pipe(v.string(), v.maxLength(200)),
    assetId: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(200))),
    crop: cropSchema,
    ringColor: v.pipe(v.string(), v.minLength(1), v.maxLength(64)),
    ringWidth: v.pipe(v.number(), v.minValue(0), v.maxValue(32)),
  }),
});

export type TokenProps = v.InferOutput<typeof tokenPropsSchema>;
export type TokenRecord = ElementRecord<typeof TOKEN_TYPE, TokenProps>;

declare module '@neo-excalidraw/core' {
  interface ElementTypes {
    'fumble.token': TokenProps;
  }
}

export const tokenElement = defineElement({
  type: TOKEN_TYPE,
  version: 1,
  schema: tokenPropsSchema,
  defaults: () => ({
    templateId: null,
    appearance: {
      name: '',
      crop: { x: 0.5, y: 0.5, zoom: 1 },
      ringColor: '#bd425b',
      ringWidth: 10,
    },
  }),
  geometry: {
    shape: (token) => ({
      kind: 'ellipse',
      cx: token.w / 2,
      cy: token.h / 2,
      rx: token.w / 2,
      ry: token.h / 2,
    }),
    filled: () => true,
  },
  style: { keys: [] },
  capabilities: () => ({ resize: 'uniform', rotate: false, flip: false, bindable: false }),
  describe: (token) => ({ label: token.props.appearance.name || 'Token', icon: 'token' }),
  assets: (token) =>
    token.props.appearance.assetId === undefined ? [] : [token.props.appearance.assetId],
});

export const boardElements = [tokenElement] as const;

export function ownerOf(element: Pick<ElementRecord, 'data'>): string | undefined {
  const owner = element.data?.[OWNER_KEY];
  return typeof owner === 'string' ? owner : undefined;
}

export const isToken = (element: Pick<ElementRecord, 'type'>): element is TokenRecord =>
  element.type === TOKEN_TYPE;
