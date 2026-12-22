export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** Typed text as a whole number inside the range; what is no number counts as 0. */
export function wholeNumber(text: string, min = -Infinity, max = Infinity): number {
  const parsed = Math.trunc(Number(text));
  return clamp(Number.isFinite(parsed) ? parsed : 0, min, max);
}

/** For display, with a real minus sign: `+2`, `−1`, `+0`. */
export const signed = (value: number) => (value < 0 ? `−${-value}` : `+${value}`);

/** A constant to append to a roll formula: `+2`, `-1`, and nothing for 0. */
export const formulaConstant = (value: number) =>
  value === 0 ? '' : value < 0 ? `${value}` : `+${value}`;

/** The rows with `patch` merged into the one at `index`. */
export const patchAt = <T extends object>(
  rows: readonly T[],
  index: number,
  patch: Partial<T>,
): T[] => rows.map((row, at) => (at === index ? { ...row, ...patch } : row));
