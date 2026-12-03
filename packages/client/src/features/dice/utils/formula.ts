import {
  type DiceError,
  type DiceFormula,
  type DicePick,
  type DiceTerm,
  maxPick,
  parseDiceFormula,
} from '@fumblevtt/shared';

export const DICE = [4, 6, 8, 10, 12, 20, 100] as const;
export type Die = (typeof DICE)[number];

export function formulaError(formula: string): DiceError | null {
  if (!formula.trim()) return null;
  const parsed = parseDiceFormula(formula);
  return 'error' in parsed ? parsed.error : null;
}

export function parsePool(formula: string): DiceFormula | null {
  if (!formula.trim()) return { terms: [], modifier: 0 };
  const parsed = parseDiceFormula(formula);
  return 'error' in parsed ? null : parsed;
}

export function formatTerm({ count, sides, reroll, explode, pick }: DiceTerm): string {
  return [
    `${count}d${sides}`,
    reroll ? `r${reroll}` : '',
    explode ? '!' : '',
    pick ? `${pick.mode}${pick.count}` : '',
  ].join('');
}

export function formatPool({ terms, modifier }: DiceFormula): string {
  const parts = terms.map((term) => ({ negative: term.sign < 0, text: formatTerm(term) }));
  if (modifier) parts.push({ negative: modifier < 0, text: String(Math.abs(modifier)) });
  return parts
    .map(({ negative, text }, index) =>
      index ? `${negative ? '-' : '+'} ${text}` : `${negative ? '-' : ''}${text}`,
    )
    .join(' ');
}

export function withPick(term: DiceTerm, mode: DicePick | null, count = 1): DiceTerm {
  const { pick: _, ...rest } = term;
  const limit = mode ? maxPick(mode, term.count) : 0;
  return mode && limit > 0 ? { ...rest, pick: { mode, count: Math.min(count, limit) } } : rest;
}

export type Kept = { mode: 'kh' | 'kl'; count: number };

export function keptDice({ count, pick }: DiceTerm): Kept | null {
  if (!pick) return null;
  if (pick.mode === 'kh' || pick.mode === 'kl') return { mode: pick.mode, count: pick.count };
  return { mode: pick.mode === 'dl' ? 'kh' : 'kl', count: count - pick.count };
}

export function advantageOf(term: DiceTerm): Kept['mode'] | null | undefined {
  if (term.sides !== 20 || term.count > 2) return undefined;
  if (term.count === 1) return null;
  const kept = keptDice(term);
  return kept?.count === 1 ? kept.mode : undefined;
}

export const withAdvantage = (term: DiceTerm, mode: Kept['mode'] | null) =>
  withPick({ ...term, count: mode ? 2 : 1 }, mode);

export const changePick = (term: DiceTerm, mode: DicePick | null) => {
  const count = mode ? Math.max(2, term.count) : term.count;
  const keeps = mode === 'kh' || mode === 'kl';
  const kept = term.pick?.mode === 'kh' || term.pick?.mode === 'kl';
  const amount = term.pick && keeps === kept ? term.pick.count : keeps ? count - 1 : 1;
  return withPick({ ...term, count }, mode, amount);
};

export const withCount = (term: DiceTerm, count: number) =>
  withPick({ ...term, count }, term.pick?.mode ?? null, term.pick?.count);

export const diceInPool = (pool: DiceFormula | null, die: Die) =>
  pool?.terms.reduce(
    (sum, term) => sum + (term.sides === die && term.sign > 0 ? term.count : 0),
    0,
  ) ?? 0;

export function addDie(formula: string, die: Die, change: 1 | -1): string {
  const pool = parsePool(formula);
  if (!pool) return change === 1 ? `${formula.trim()} + 1d${die}` : formula;
  const { terms, modifier } = pool;
  const index = terms.findLastIndex((term) => term.sides === die && term.sign > 0);
  const term = terms[index];
  if (!term) {
    if (change < 0) return formula;
    terms.push({ count: 1, sides: die, sign: 1, explode: false });
  } else if (term.count + change > 0) {
    terms[index] = withCount(term, term.count + change);
  } else {
    terms.splice(index, 1);
  }
  const next = formatPool({ terms, modifier });
  return parsePool(next) ? next : formula;
}

export function setModifier(formula: string, modifier: number): string {
  const pool = parsePool(formula);
  return pool ? formatPool({ ...pool, modifier }) : formula;
}

export function setTerm(formula: string, index: number, term: DiceTerm): string {
  const pool = parsePool(formula);
  if (!pool) return formula;
  const next = formatPool({ ...pool, terms: pool.terms.with(index, term) });
  return parsePool(next) ? next : formula;
}

export type PoolStats = { min: number; max: number; average: number | null };

function expectedPick(dice: number, chance: number, keep: number, highest: boolean): number {
  if (chance >= 1) return keep;
  let probability = (1 - chance) ** dice;
  let expected = 0;
  for (let hits = 0; hits <= dice; hits += 1) {
    expected += probability * (highest ? Math.min(hits, keep) : Math.max(0, hits - dice + keep));
    probability *= ((dice - hits) / (hits + 1)) * (chance / (1 - chance));
  }
  return expected;
}

function termStats({ count, sides, explode, reroll = 0, pick }: DiceTerm): PoolStats {
  const keeps = !pick || pick.mode.startsWith('k');
  const kept = pick ? (keeps ? pick.count : count - pick.count) : count;
  const highest = pick?.mode === 'kh' || pick?.mode === 'dl';
  const atLeast = (value: number) => {
    const once = (sides - value + 1) / sides;
    return (reroll / sides) * once + (value > reroll ? once : (sides - reroll) / sides);
  };
  const values = Array.from({ length: sides }, (_, index) => atLeast(index + 1));

  if (!explode) {
    const average = values.reduce(
      (sum, chance) => sum + (pick ? expectedPick(count, chance, kept, highest) : count * chance),
      0,
    );
    return { min: kept, max: kept * sides, average };
  }
  if (pick) {
    const max = keeps ? kept * (highest ? sides : sides - 1) : Infinity;
    return { min: kept, max, average: null };
  }
  const single = values.reduce((sum, chance) => sum + chance, 0);
  return { min: count, max: Infinity, average: (count * single) / (1 - atLeast(sides)) };
}

export function poolStats(pool: DiceFormula | null): PoolStats | null {
  if (!pool?.terms.length) return null;
  const stats = pool.terms.reduce<PoolStats>(
    (total, term) => {
      const { min, max, average } = termStats(term);
      return {
        min: total.min + (term.sign > 0 ? min : -max),
        max: total.max + (term.sign > 0 ? max : -min),
        average:
          total.average === null || average === null ? null : total.average + term.sign * average,
      };
    },
    { min: pool.modifier, max: pool.modifier, average: pool.modifier },
  );
  return {
    ...stats,
    average: stats.average === null ? null : Math.round(stats.average * 10) / 10,
  };
}
