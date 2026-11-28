import type { AppState } from '@excalidraw/excalidraw/types';

export function normalizeCoords(x: number, y: number, appState?: AppState) {
  const {
    scrollX,
    scrollY,
    zoom: { value: zoom },
  } = appState || { scrollX: 0, scrollY: 0, zoom: { value: 1 } };

  return {
    x: (x + scrollX) * zoom,
    y: (y + scrollY) * zoom,
  };
}
