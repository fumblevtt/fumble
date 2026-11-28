import type { BinaryFileData } from '@excalidraw/excalidraw/types';
import { displayName, userColor } from './users';
import type { TreeEntry } from './tree';

export type ImageCrop = { x: number; y: number; zoom: number };

export const DEFAULT_CROP: ImageCrop = { x: 0.5, y: 0.5, zoom: 1 };

export type TokenAppearance = {
  name: string;
  image: string | null;
  crop: ImageCrop;
  ringColor: string;
  ringWidth: number;
};

export type TokenTemplate = TokenAppearance & {
  playerId: string | null;
  width: number;
  height: number;
};

export type TokenLibraryEntry = TreeEntry & { token: TokenTemplate | null };

export type TokenPlayer = {
  id: string;
  name: string;
  alias?: string | null;
  color?: string | null;
  avatarUrl?: string | null;
};

export type PlacedToken = {
  templateId: string | null;
  appearance: TokenAppearance;
};

export const DEFAULT_TOKEN: TokenTemplate = {
  name: '',
  image: null,
  crop: DEFAULT_CROP,
  ringColor: '#bd425b',
  ringWidth: 10,
  playerId: null,
  width: 1,
  height: 1,
};

export function createPlayerTokenTemplate(
  player: { id: string; name: string; alias?: string | null; color?: string | null },
  image: string | null,
): TokenTemplate {
  return {
    ...DEFAULT_TOKEN,
    name: displayName(player),
    image,
    ringColor: userColor(player),
    playerId: player.id,
  };
}

export const tokenFileId = (elementId: string) => `vtt-token:${elementId}` as BinaryFileData['id'];

export const isTokenFileId = (id: string | null | undefined): boolean =>
  !!id && (id.startsWith('vtt-token:') || id.startsWith('token:'));

export function tokenAppearance(template: TokenTemplate): TokenAppearance {
  const { width: _width, height: _height, playerId: _playerId, ...appearance } = template;
  return appearance;
}
