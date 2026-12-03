import { BadRequestError } from '@server/exceptions';
import { DICE_ERRORS, type DiceTerm, MAX_DICE, parseDiceFormula } from '@fumblevtt/shared';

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

function droppedDice(
  dice: readonly number[],
  rerolled: ReadonlySet<number>,
  pick: DiceTerm['pick'],
): Set<number> {
  if (!pick) return new Set(rerolled);
  const lowestFirst = pick.mode === 'dl' || pick.mode === 'kh';
  const order = dice
    .map((value, index) => ({ value, index }))
    .filter(({ index }) => !rerolled.has(index))
    .sort((a, b) => (lowestFirst ? a.value - b.value : b.value - a.value) || b.index - a.index);
  const drop = pick.mode.startsWith('k') ? order.length - pick.count : pick.count;
  return new Set([...rerolled, ...order.slice(0, drop).map(({ index }) => index)]);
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
  if ('error' in parsed) throw new BadRequestError(DICE_ERRORS[parsed.error]);
  const dice: number[] = [];
  const dropped: number[] = [];
  const exploded: number[] = [];
  let total = parsed.modifier;
  for (const term of parsed.terms) {
    const termDice: number[] = [];
    const rerolled = new Set<number>();
    const rollTermDie = () => {
      let value = roll(term.sides);
      if (value <= (term.reroll ?? 0)) {
        rerolled.add(termDice.length);
        termDice.push(value);
        value = roll(term.sides);
      }
      termDice.push(value);
      return value;
    };
    for (let die = 0; die < term.count; die += 1) {
      let value = rollTermDie();
      // shortcut: explosions stop once the whole roll has MAX_DICE dice; fine for game use.
      const unrolled = term.count - die - 1;
      while (
        term.explode &&
        value === term.sides &&
        dice.length + termDice.length + unrolled < MAX_DICE
      ) {
        exploded.push(dice.length + termDice.length - 1);
        value = rollTermDie();
      }
    }
    const termDropped = droppedDice(termDice, rerolled, term.pick);
    termDice.forEach((value, index) => {
      if (termDropped.has(index)) dropped.push(dice.length + index);
      else total += term.sign * value;
    });
    dice.push(...termDice);
  }
  return { dice, total, dropped, exploded };
}
