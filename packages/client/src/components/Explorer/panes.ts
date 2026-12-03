export const MIN_PANE_HEIGHT = 66;

export type Pane = { key: string; height: number; min: number; open: boolean };

const roomIn = (panes: readonly Pane[]) =>
  panes.reduce((room, pane) => room + Math.max(0, pane.height - pane.min), 0);

function shrink(panes: readonly Pane[], amount: number): Record<string, number> {
  let left = amount;
  const heights: Record<string, number> = {};
  for (const pane of panes) {
    const taken = Math.min(left, Math.max(0, pane.height - pane.min));
    if (taken > 0) heights[pane.key] = pane.height - taken;
    left -= taken;
  }
  return heights;
}

export function resizePanes(
  panes: readonly Pane[],
  sash: number,
  delta: number,
): Record<string, number> {
  const above = panes
    .slice(0, sash)
    .filter((pane) => pane.open)
    .toReversed();
  const below = panes.slice(sash).filter((pane) => pane.open);
  const [grown, shrunk] = delta > 0 ? [above, below] : [below, above];
  const [nearest] = grown;
  if (!nearest || !shrunk.length) return {};
  const amount = Math.min(Math.abs(delta), roomIn(shrunk));
  if (amount <= 0) return {};
  return { ...shrink(shrunk, amount), [nearest.key]: nearest.height + amount };
}
