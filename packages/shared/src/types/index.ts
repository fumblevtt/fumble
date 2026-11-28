import type { OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { BinaryFileData } from '@excalidraw/excalidraw/types';
import type { PlacedToken } from './tokens';

export type CustomData = {
  layerId?: string;
  ownerId?: string;
  token?: PlacedToken;
};

export type LayeredElement = OrderedExcalidrawElement & { customData: CustomData };

export type LayeredBinaryFileData = BinaryFileData & CustomData;

export type ElementActions =
  | ['create', string, LayeredElement]
  | ['update', string, Partial<LayeredElement>]
  | ['delete', string];

export type FileActions =
  | ['create', string, LayeredBinaryFileData]
  | ['update', string, Partial<LayeredBinaryFileData>]
  | ['delete', string];

export type UserActions = ['create', string] | ['update', string[]] | ['delete', string];

export enum AccountPermission {
  Admin = 'Administrator',
  User = 'User',
}

export enum Layers {
  Token = 'token',
  GM = 'gm',
  Background = 'background',
}

export * from './audio';
export * from './roles';
export * from './permissions';
export * from './socket';
export * from './tree';
export * from './users';
export * from './tokens';
