import {
  DEFAULT_CROP,
  displayName,
  type ImageCrop,
  nameColor,
  parseColor,
  type Rgb,
  type TokenAppearance,
  USER_COLORS,
  type UserColor,
  userColor,
} from '@fumblevtt/shared';
import { useResolvedTheme } from '@client/stores/theme';
import { cropRegion } from './crop';
import {
  type AvatarNamedColor,
  type AvatarProps,
  tokens,
  webDarkTheme,
  webLightTheme,
} from '@fluentui/react-components';
import { useCallback } from 'react';
import { darkTheme, lightTheme } from '@client/lib/theme';

export type UserAppearance = {
  name: string;
  alias?: string | null;
  color?: string | null;
  avatarUrl?: string | null;
};

const pascalCase = (color: UserColor) =>
  color.replace(/(^|-)([a-z])/g, (_, __, letter: string) => letter.toUpperCase());

export function readableTextColor({ r, g, b }: Rgb): string {
  const [red, green, blue] = [r, g, b].map((value) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return luminance > 0.179 ? '#000000' : '#ffffff';
}

export function userCssColor(user: UserAppearance): string {
  const chosen = parseColor(user.color);
  if (chosen) return chosen.value;
  return tokens[
    `colorPalette${pascalCase(userColor(user) as UserColor)}Foreground2` as keyof typeof tokens
  ];
}

export function userAvatarProps(
  user: UserAppearance,
): Pick<AvatarProps, 'name' | 'color' | 'image' | 'initials'> {
  const chosen = parseColor(user.color);
  return {
    name: displayName(user),
    color: chosen ? 'neutral' : (userColor(user) as AvatarNamedColor),
    image: user.avatarUrl ? { src: user.avatarUrl, alt: '' } : undefined,
    initials: chosen
      ? { style: { backgroundColor: chosen.value, color: readableTextColor(chosen.rgb) } }
      : undefined,
  };
}

export type Hsv = { h: number; s: number; v: number; a?: number };

export function hsvToRgb({ h, s, v }: Hsv): Rgb {
  const channel = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return { r: channel(5), g: channel(3), b: channel(1) };
}

function hueOf(red: number, green: number, blue: number, max: number, delta: number): number {
  if (delta === 0) return 0;
  if (max === red) return ((green - blue) / delta) % 6;
  if (max === green) return (blue - red) / delta + 2;
  return (red - green) / delta + 4;
}

export function rgbToHsv({ r, g, b }: Rgb): Hsv {
  const [red, green, blue] = [r / 255, g / 255, b / 255];
  const max = Math.max(red, green, blue);
  const delta = max - Math.min(red, green, blue);
  const hue = hueOf(red, green, blue, max, delta);
  return { h: (hue * 60 + 360) % 360, s: max === 0 ? 0 : delta / max, v: max, a: 1 };
}

export function usePaletteRgb(): (color: UserColor) => Rgb {
  const isLight = useResolvedTheme() === 'light';
  return useCallback(
    (color: UserColor) => {
      const theme = isLight ? lightTheme : darkTheme;
      const key = `colorPalette${pascalCase(color)}Foreground2` as keyof typeof theme;
      return parseColor(theme[key])?.rgb ?? { r: 0, g: 0, b: 0 };
    },
    [isLight],
  );
}

export function useUserRgb(): (user: UserAppearance) => Rgb {
  const paletteRgb = usePaletteRgb();
  return useCallback(
    (user: UserAppearance) => parseColor(user.color)?.rgb ?? paletteRgb(nameColor(user.name)),
    [paletteRgb],
  );
}

export function useRingRgb(): (ringColor: string) => Rgb {
  const paletteRgb = usePaletteRgb();
  return useCallback(
    (ringColor: string) => {
      const named = USER_COLORS.find((color) => color === ringColor);
      return parseColor(ringColor)?.rgb ?? paletteRgb(named ?? 'cranberry');
    },
    [paletteRgb],
  );
}

export const isImageFile = (file: Blob) =>
  file.type.startsWith('image/') && file.type !== 'image/svg+xml';

const AVATAR_SIZE = 256;

async function decodeImage(
  file: Blob,
): Promise<CanvasImageSource & { width: number; height: number }> {
  try {
    return await createImageBitmap(file);
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      return Object.assign(image, { width: image.naturalWidth, height: image.naturalHeight });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

export async function limitImageSize(file: Blob, maxSide: number): Promise<Blob> {
  const image = await decodeImage(file).catch(() => null);
  if (!image) return file;
  const scale = maxSide / Math.max(image.width, image.height);
  if (scale >= 1) {
    if ('close' in image) image.close();
    return file;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
  if ('close' in image) image.close();
  const toBlob = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.9));
  const webp = await toBlob('image/webp');
  return webp?.type === 'image/webp' ? webp : ((await toBlob('image/jpeg')) ?? file);
}

export async function cropImage(
  file: Blob,
  crop: ImageCrop,
  { aspect, maxWidth }: { aspect: number; maxWidth: number },
): Promise<Blob | null> {
  const image = await decodeImage(file).catch(() => null);
  if (!image) return isImageFile(file) ? file : null;

  const region = cropRegion(image.width, image.height, crop, aspect);
  const width = Math.max(1, Math.round(Math.min(region.width, maxWidth)));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.max(1, Math.round(width / aspect));
  canvas
    .getContext('2d')
    ?.drawImage(
      image,
      region.x,
      region.y,
      region.width,
      region.height,
      0,
      0,
      canvas.width,
      canvas.height,
    );
  if ('close' in image) image.close();

  const toBlob = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.9));
  const webp = await toBlob('image/webp');
  return webp?.type === 'image/webp' ? webp : ((await toBlob('image/png')) ?? file);
}

export function resizeAvatar(file: Blob, crop: ImageCrop = DEFAULT_CROP) {
  return cropImage(file, crop, { aspect: 1, maxWidth: AVATAR_SIZE });
}

export const TOKEN_SIZE = 256;

export type TokenImage = { dataURL: string; mimeType: 'image/webp' | 'image/png' };

export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return letters.map((word) => Array.from(word)[0]?.toUpperCase() ?? '').join('');
}

export async function createTokenImage(token: TokenAppearance, color: Rgb): Promise<TokenImage> {
  const avatar = token.image
    ? await fetch(token.image)
      .then((response) => (response.ok ? response.blob() : Promise.reject(response)))
      .then(decodeImage)
    : null;

  const canvas = document.createElement('canvas');
  canvas.width = TOKEN_SIZE;
  canvas.height = TOKEN_SIZE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D is not supported');

  const center = TOKEN_SIZE / 2;
  const inner = center - token.ringWidth;
  const fill = `rgb(${color.r}, ${color.g}, ${color.b})`;

  context.beginPath();
  context.arc(center, center, center, 0, Math.PI * 2);
  if (avatar) context.arc(center, center, inner, 0, Math.PI * 2, true);
  context.fillStyle = fill;
  context.fill();

  context.beginPath();
  context.arc(center, center, inner, 0, Math.PI * 2);
  context.clip();
  if (avatar) {
    const region = cropRegion(avatar.width, avatar.height, token.crop);
    context.drawImage(
      avatar,
      region.x,
      region.y,
      region.width,
      region.height,
      token.ringWidth,
      token.ringWidth,
      inner * 2,
      inner * 2,
    );
    if ('close' in avatar) avatar.close();
  } else {
    context.fillStyle = readableTextColor(color);
    context.font = `600 ${Math.round(inner * 0.8)}px sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(initialsOf(token.name), center, center);
  }

  const dataURL = canvas.toDataURL('image/webp', 0.9);
  return { dataURL, mimeType: dataURL.startsWith('data:image/webp') ? 'image/webp' : 'image/png' };
}

export async function readTokenImage(file: Blob): Promise<string> {
  const image = await decodeImage(file);
  const scale = Math.min(1, 1024 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D is not supported');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  if ('close' in image) image.close();
  const webp = canvas.toDataURL('image/webp', 0.9);
  const data = webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.9);
  if (data.length > 2_000_000) throw new Error('Token image is too large');
  return data;
}

export async function importTokenImage(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Image request failed with ${response.status}`);
  return readTokenImage(await response.blob());
}

export function playerAvatarProps(
  users: readonly (UserAppearance & { id: string })[] | undefined,
  playerId: string,
  fallbackName: string,
): Pick<AvatarProps, 'name' | 'color' | 'image' | 'initials'> {
  const user = users?.find((candidate) => candidate.id === playerId);
  return user ? userAvatarProps(user) : { name: fallbackName, color: 'colorful' };
}
