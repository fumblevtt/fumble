import type { RoomDTO } from '@server/modules/room/model';

export function getRoomImageSrc(image?: string | null) {
  if (!image) return '';

  if (
    image.startsWith('blob:') ||
    image.startsWith('data:') ||
    image.startsWith('http://') ||
    image.startsWith('https://')
  ) {
    return image;
  }

  return `/api/assets${image}`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export interface NextGameInfo {
  date: Date;
  daysAway: number;
  longLabel: string;
}

export function getNextGameInfo(
  nextGameAt: RoomDTO['nextGameAt'],
  language: string | undefined,
  now = new Date(),
): NextGameInfo | null {
  if (!nextGameAt) return null;
  const date = new Date(nextGameAt);
  if (Number.isNaN(date.getTime())) return null;

  const daysAway = Math.round((startOfDay(date).getTime() - startOfDay(now).getTime()) / DAY_MS);
  if (daysAway < 0) return null;

  const sameYear = date.getFullYear() === now.getFullYear();
  const longLabel = date.toLocaleDateString(language, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: sameYear ? undefined : 'numeric',
  });

  return { date, daysAway, longLabel };
}

export function formatDaysAway(daysAway: number, language: string | undefined) {
  return new Intl.RelativeTimeFormat(language, { numeric: 'auto' }).format(daysAway, 'day');
}
