export const DICE = [4, 6, 8, 10, 12, 20, 100] as const;
export type Die = (typeof DICE)[number];

export type Pool = { dice: Partial<Record<Die, number>>; modifier: number };

const isDie = (sides: number): sides is Die => DICE.some((die) => die === sides);

export function parsePool(formula: string): Pool | null {
  const compact = formula.replace(/\s+/g, '');
  if (!compact) return { dice: {}, modifier: 0 };
  if (!/^[+-]?(\d+d\d+|\d+)([+-](\d+d\d+|\d+))*$/i.test(compact)) return null;

  const pool: Pool = { dice: {}, modifier: 0 };
  for (const [, sign, count, sides, constant] of compact.matchAll(
    /([+-]?)(?:(\d+)d(\d+)|(\d+))/gi,
  )) {
    if (constant !== undefined) {
      pool.modifier += sign === '-' ? -Number(constant) : Number(constant);
      continue;
    }
    const die = Number(sides);
    if (sign === '-' || !isDie(die)) return null;
    pool.dice[die] = (pool.dice[die] ?? 0) + Number(count);
  }
  return pool;
}

export function formatPool({ dice, modifier }: Pool): string {
  const terms = DICE.flatMap((die) => (dice[die] ? [`${dice[die]}d${die}`] : []));
  const formula = terms.join(' + ');
  if (!modifier) return formula;
  const sign = modifier < 0 ? '-' : '+';
  return formula ? `${formula} ${sign} ${Math.abs(modifier)}` : String(modifier);
}

export function addDie(formula: string, die: Die, change: 1 | -1): string {
  const pool = parsePool(formula);
  if (!pool) return change === 1 ? `${formula.trim()} + 1d${die}` : formula;
  const count = Math.max(0, (pool.dice[die] ?? 0) + change);
  return formatPool({ ...pool, dice: { ...pool.dice, [die]: count } });
}

export function setModifier(formula: string, modifier: number): string {
  const pool = parsePool(formula);
  return pool ? formatPool({ ...pool, modifier }) : formula;
}
