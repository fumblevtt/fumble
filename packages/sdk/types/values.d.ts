export declare const isRecord: (value: unknown) => value is Record<string, unknown>;
export declare const clamp: (value: number, min: number, max: number) => number;
/** Typed text as a whole number inside the range; what is no number counts as 0. */
export declare function wholeNumber(text: string, min?: number, max?: number): number;
/** For display, with a real minus sign: `+2`, `−1`, `+0`. */
export declare const signed: (value: number) => string;
/** A constant to append to a roll formula: `+2`, `-1`, and nothing for 0. */
export declare const formulaConstant: (value: number) => string;
/** The rows with `patch` merged into the one at `index`. */
export declare const patchAt: <T extends object>(
  rows: readonly T[],
  index: number,
  patch: Partial<T>,
) => T[];
