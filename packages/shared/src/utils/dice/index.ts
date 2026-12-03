export const DICE_PICKS = ['kh', 'kl', 'dl', 'dh'] as const;
export type DicePick = (typeof DICE_PICKS)[number];

export type DiceTerm = {
  count: number;
  sides: number;
  sign: 1 | -1;
  explode: boolean;
  reroll?: number;
  pick?: { mode: DicePick; count: number };
};
export type DiceFormula = { terms: DiceTerm[]; modifier: number };

export const DICE_ERRORS = {
  empty: 'Formula is required',
  length: 'Formula is too long',
  syntax: 'Invalid dice formula',
  modifier: 'Formula modifier is out of range',
  dice: 'A roll may contain at most 100 dice',
  sides: 'Dice must have between 2 and 1000 sides',
  reroll: 'Reroll results below the highest side',
  keep: 'Keep between 1 and the number of dice',
  drop: 'Drop at least 1 die, but not all of them',
} as const;
export type DiceError = keyof typeof DICE_ERRORS;

export const MAX_DICE = 100;
const MAX_SIDES = 1000;
const MAX_FORMULA_LENGTH = 256;
const termPattern = /([+-]?)(\d+)d(\d+)(?:(r)(\d*))?(!?)(?:([kd][hl])(\d*))?|([+-]?\d+)/iy;

export function parseDiceFormula(formula: string): DiceFormula | { error: DiceError } {
  if (formula.length > MAX_FORMULA_LENGTH) return { error: 'length' };
  const compact = formula.replace(/\s+/g, '');
  if (!compact) return { error: 'empty' };

  const terms: DiceTerm[] = [];
  const pattern = new RegExp(termPattern);
  let diceCount = 0;
  let modifier = 0;
  while (pattern.lastIndex < compact.length) {
    const match = pattern.exec(compact);
    if (!match) return { error: 'syntax' };

    const [, sign, countText, sidesText, reroll, rerollText, explode, pickText, pickCount] = match;
    if (countText === undefined || sidesText === undefined) {
      modifier += Number(match[9]);
      if (!Number.isSafeInteger(modifier)) return { error: 'modifier' };
      continue;
    }

    const count = Number(countText);
    const sides = Number(sidesText);
    if (count < 1 || diceCount + count > MAX_DICE) {
      return { error: 'dice' };
    }
    if (sides < 2 || sides > MAX_SIDES) {
      return { error: 'sides' };
    }
    diceCount += count;
    const term: DiceTerm = { count, sides, sign: sign === '-' ? -1 : 1, explode: explode === '!' };
    if (reroll) {
      term.reroll = rerollText ? Number(rerollText) : 1;
      if (term.reroll < 1 || term.reroll >= sides) {
        return { error: 'reroll' };
      }
    }
    const mode = DICE_PICKS.find((pick) => pick === pickText?.toLowerCase());
    if (mode) {
      term.pick = { mode, count: pickCount ? Number(pickCount) : 1 };
      if (term.pick.count < 1 || term.pick.count > maxPick(mode, count)) {
        return { error: mode.startsWith('k') ? 'keep' : 'drop' };
      }
    }
    terms.push(term);
  }

  return { terms, modifier };
}

export const maxPick = (mode: DicePick, count: number) =>
  mode.startsWith('k') ? count : count - 1;
