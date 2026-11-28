import { BadRequestError } from '@server/exceptions';

export type DiceTerm = {
  count: number;
  sides: number;
  sign: 1 | -1;
  explode: boolean;
  keep?: { mode: 'high' | 'low'; count: number };
};
export type ParsedDiceFormula = { terms: DiceTerm[]; modifier: number };

const MAX_DICE = 100;
const MAX_SIDES = 1000;
const MAX_FORMULA_LENGTH = 256;
const termPattern = /([+-]?)(\d+)d(\d+)(!?)(?:k([hl])(\d*))?|([+-]?\d+)/giy;

export function parseDiceFormula(formula: string): ParsedDiceFormula {
  if (formula.length > MAX_FORMULA_LENGTH) throw new BadRequestError('Formula is too long');
  const compact = formula.replace(/\s+/g, '');
  if (!compact) throw new BadRequestError('Formula is required');

  const terms: DiceTerm[] = [];
  let diceCount = 0;
  let modifier = 0;
  termPattern.lastIndex = 0;
  while (termPattern.lastIndex < compact.length) {
    const match = termPattern.exec(compact);
    if (!match) throw new BadRequestError('Invalid dice formula');

    const countText = match[2];
    const sidesText = match[3];
    if (countText !== undefined && sidesText !== undefined) {
      const count = Number(countText);
      const sides = Number(sidesText);
      if (!Number.isSafeInteger(count) || count < 1 || diceCount + count > MAX_DICE) {
        throw new BadRequestError(`A roll may contain at most ${MAX_DICE} dice`);
      }
      if (!Number.isSafeInteger(sides) || sides < 2 || sides > MAX_SIDES) {
        throw new BadRequestError(`Dice must have between 2 and ${MAX_SIDES} sides`);
      }
      diceCount += count;
      const term: DiceTerm = {
        count,
        sides,
        sign: match[1] === '-' ? -1 : 1,
        explode: match[4] === '!',
      };
      const mode = match[5]?.toLowerCase();
      if (mode) {
        const keep = match[6] ? Number(match[6]) : 1;
        if (!Number.isSafeInteger(keep) || keep < 1 || keep > count) {
          throw new BadRequestError('Keep between 1 and the number of dice');
        }
        term.keep = { mode: mode === 'h' ? 'high' : 'low', count: keep };
      }
      terms.push(term);
      continue;
    }

    const constantText = match[7];
    const constant = Number(constantText);
    if (!Number.isSafeInteger(constant) || !Number.isSafeInteger(modifier + constant)) {
      throw new BadRequestError('Formula modifier is out of range');
    }
    modifier += constant;
  }

  return { terms, modifier };
}

function rollDie(sides: number): number {
  const sample = new Uint32Array(1);
  const range = 0x1_0000_0000;
  const limit = Math.floor(range / sides) * sides;
  while (true) {
    crypto.getRandomValues(sample);
    const value = sample[0];
    if (value !== undefined && value < limit) return (value % sides) + 1;
  }
}

function droppedDice(dice: readonly number[], keep: NonNullable<DiceTerm['keep']>): number[] {
  const order = dice
    .map((value, index) => ({ value, index }))
    .sort((a, b) => (keep.mode === 'high' ? b.value - a.value : a.value - b.value));
  return order.slice(keep.count).map(({ index }) => index);
}

export type DiceResult = {
  dice: number[];
  total: number;
  dropped: number[];
  /** Dice that rolled their maximum and added the one after them. */
  exploded: number[];
};

export function rollDice(formula: string, roll: (sides: number) => number = rollDie): DiceResult {
  const parsed = parseDiceFormula(formula);
  const dice: number[] = [];
  const dropped: number[] = [];
  const exploded: number[] = [];
  let total = parsed.modifier;
  for (const term of parsed.terms) {
    const termDice: number[] = [];
    for (let die = 0; die < term.count; die += 1) {
      let value = roll(term.sides);
      termDice.push(value);
      // shortcut: explosions stop once the whole roll has MAX_DICE dice; fine for game use.
      const unrolled = term.count - die - 1;
      while (
        term.explode &&
        value === term.sides &&
        dice.length + termDice.length + unrolled < MAX_DICE
      ) {
        exploded.push(dice.length + termDice.length - 1);
        value = roll(term.sides);
        termDice.push(value);
      }
    }
    const termDropped = new Set(term.keep ? droppedDice(termDice, term.keep) : []);
    termDice.forEach((value, index) => {
      if (termDropped.has(index)) dropped.push(dice.length + index);
      else total += term.sign * value;
    });
    dice.push(...termDice);
  }
  return { dice, total, dropped, exploded };
}
