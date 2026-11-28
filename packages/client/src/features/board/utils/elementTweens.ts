import type { LayeredElement } from '@fumblevtt/shared';
import { SYNC_INTERVAL } from './boardSync';

const NUMBERS = ['x', 'y', 'width', 'height', 'angle', 'fontSize'] as const;
type NumberKey = (typeof NUMBERS)[number];

type Point = readonly [number, number];

type Values = Partial<Record<NumberKey, number>> & { points?: readonly Point[] };
type Tween = { from: Values; to: Values; start: number };

const TAU = Math.PI * 2;

function interpolate(key: NumberKey, from: number, to: number, progress: number): number {
  if (key !== 'angle') return from + (to - from) * progress;
  // The shorter way around.
  const delta = ((((to - from) % TAU) + TAU + Math.PI) % TAU) - Math.PI;
  return from + delta * progress;
}

const interpolatePoints = (from: readonly Point[], to: readonly Point[], progress: number) =>
  to.map(([x, y], index) => {
    const [fromX, fromY] = from[index]!;
    return [fromX + (x - fromX) * progress, fromY + (y - fromY) * progress] as const;
  });

const samePoints = (a: readonly Point[], b: readonly Point[]) =>
  a.length === b.length && a.every(([x, y], index) => x === b[index]![0] && y === b[index]![1]);

const pointsOf = (element: Partial<LayeredElement>) =>
  'points' in element ? (element.points as readonly Point[] | undefined) : undefined;

export function createElementTweens(duration = SYNC_INTERVAL) {
  const tweens = new Map<string, Tween>();

  const progressOf = (tween: Tween, now: number) => Math.min(1, (now - tween.start) / duration);

  const shownNumber = (
    id: string,
    element: Partial<LayeredElement>,
    key: NumberKey,
    now: number,
  ) => {
    const tween = tweens.get(id);
    const from = tween?.from[key];
    const to = tween?.to[key];
    if (tween && from !== undefined && to !== undefined) {
      return interpolate(key, from, to, progressOf(tween, now));
    }
    return element[key as keyof LayeredElement] as number | undefined;
  };

  const shownPoints = (id: string, element: Partial<LayeredElement>, now: number) => {
    const tween = tweens.get(id);
    if (tween?.from.points && tween.to.points) {
      return interpolatePoints(tween.from.points, tween.to.points, progressOf(tween, now));
    }
    return pointsOf(element);
  };

  return {
    start(id: string, before: LayeredElement, update: Partial<LayeredElement>, now: number) {
      const previous = tweens.get(id);
      const from: Values = {};
      const to: Values = {};

      const targetPoints = pointsOf(update) ?? previous?.to.points;
      if (targetPoints) {
        const current = shownPoints(id, before, now);
        if (!current || current.length !== targetPoints.length) {
          tweens.delete(id);
          return;
        }
        if (!samePoints(current, targetPoints)) {
          from.points = current;
          to.points = targetPoints;
        }
      }

      for (const key of NUMBERS) {
        const target =
          typeof update[key as keyof LayeredElement] === 'number'
            ? (update[key as keyof LayeredElement] as number)
            : previous?.to[key];
        if (target === undefined) continue;
        const current = shownNumber(id, before, key, now);
        if (typeof current !== 'number' || current === target) continue;
        from[key] = current;
        to[key] = target;
      }

      if (Object.keys(to).length === 0) tweens.delete(id);
      else tweens.set(id, { from, to, start: now });
    },

    at(id: string, now: number): Partial<LayeredElement> | undefined {
      const tween = tweens.get(id);
      if (!tween) return undefined;
      const progress = progressOf(tween, now);
      const shown: Values = {};
      for (const key of NUMBERS) {
        const from = tween.from[key];
        const to = tween.to[key];
        if (from !== undefined && to !== undefined)
          shown[key] = interpolate(key, from, to, progress);
      }
      if (tween.from.points && tween.to.points) {
        shown.points = interpolatePoints(tween.from.points, tween.to.points, progress);
      }
      return shown as Partial<LayeredElement>;
    },

    prune(now: number): boolean {
      for (const [id, tween] of tweens) if (now - tween.start >= duration) tweens.delete(id);
      return tweens.size > 0;
    },
    delete: (id: string) => tweens.delete(id),
  };
}
