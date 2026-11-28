import { type ChosenColor, parseColor } from '../utils/color';
import { getHashCode } from '../utils/string/getHashCode';

/** Fluent's named avatar colors, in Fluent's order, so avatars match pointers, pings and laser. */
export const USER_COLORS = [
  'dark-red',
  'cranberry',
  'red',
  'pumpkin',
  'peach',
  'marigold',
  'gold',
  'brass',
  'brown',
  'forest',
  'seafoam',
  'dark-green',
  'light-teal',
  'teal',
  'steel',
  'blue',
  'royal-blue',
  'cornflower',
  'navy',
  'lavender',
  'purple',
  'grape',
  'lilac',
  'pink',
  'magenta',
  'plum',
  'beige',
  'mink',
  'platinum',
  'anchor',
] as const;

export type UserColor = (typeof USER_COLORS)[number];

export function nameColor(name: string): UserColor {
  return USER_COLORS[getHashCode(name) % USER_COLORS.length];
}

export function userColor(user: { name: string; color?: string | null }): UserColor | ChosenColor {
  return parseColor(user.color)?.value ?? nameColor(user.name);
}

export function displayName(user: { name: string; alias?: string | null }): string {
  return user.alias?.trim() || user.name;
}

export function fullName(user: { name: string; alias?: string | null }): string {
  const alias = user.alias?.trim();
  return alias ? `${alias} (${user.name})` : user.name;
}
