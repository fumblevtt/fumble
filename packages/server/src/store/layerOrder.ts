import { generateNKeysBetween } from '@excalidraw/fractional-indexing';
import { type LayeredElement, Layers } from '@fumblevtt/shared';

const RANK: Record<string, number> = { [Layers.Background]: 0, [Layers.GM]: 1, [Layers.Token]: 2 };
const rankOf = (element: LayeredElement) => RANK[element.customData?.layerId ?? ''] ?? 2;

/**
 * New indices that keep every background element below every GM element, and those below tokens.
 * The longest run already in that order keeps its indices, so mostly only the moved element changes.
 */
export function layerOrderFixes(
  elements: readonly LayeredElement[],
  movedId?: string,
): Map<string, string> {
  const ordered = elements.toSorted(
    (a, b) => rankOf(a) - rankOf(b) || ((a.index ?? '') < (b.index ?? '') ? -1 : 1),
  );

  // Longest strictly increasing run of indices (patience sorting), as positions in `ordered`.
  const tails: number[] = [];
  const previous = Array.from({ length: ordered.length }, () => -1);
  ordered.forEach((element, position) => {
    // The moved element is placed against the others, rather than the others against it.
    if (!element.index || element.id === movedId) return;
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (ordered[tails[middle]!]!.index! < element.index) low = middle + 1;
      else high = middle;
    }
    if (low > 0) previous[position] = tails[low - 1]!;
    tails[low] = position;
  });
  const kept = new Set<number>();
  for (let position = tails.at(-1) ?? -1; position >= 0; position = previous[position]!) {
    kept.add(position);
  }

  const fixes = new Map<string, string>();
  let lower: string | null = null;
  let run: LayeredElement[] = [];
  const place = (upper: string | null) => {
    if (!run.length) return;
    const [only] = run;
    const fits =
      run.length === 1 &&
      !!only!.index &&
      (lower === null || lower < only!.index) &&
      (upper === null || only!.index < upper);
    if (fits) {
      run = [];
      return;
    }
    const keys = generateNKeysBetween(lower, upper, run.length);
    run.forEach((element, offset) => fixes.set(element.id, keys[offset]!));
    run = [];
  };
  ordered.forEach((element, position) => {
    if (!kept.has(position)) {
      run.push(element);
      return;
    }
    place(element.index);
    lower = element.index;
  });
  place(null);
  return fixes;
}
