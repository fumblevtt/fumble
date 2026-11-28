/** Stacking order: Excalidraw's fractional indices compare by character code, not by locale. */
export const byIndex = (a: { index: string | null }, b: { index: string | null }) =>
  (a.index ?? '') < (b.index ?? '') ? -1 : (a.index ?? '') > (b.index ?? '') ? 1 : 0;
