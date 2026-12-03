import type { BoardEditor } from './boardEditor';

interface SavedViewport {
  x: number;
  y: number;
  zoom: number;
}

const SAVE_DELAY = 300;

const key = (roomId: string, sceneId: string) => `fumble.viewport.${roomId}.${sceneId}`;

function load(roomId: string, sceneId: string): SavedViewport | undefined {
  try {
    const raw = localStorage.getItem(key(roomId, sceneId));
    if (!raw) return undefined;
    const value = JSON.parse(raw) as Partial<SavedViewport>;
    const { x, y, zoom } = value;
    return [x, y, zoom].every(Number.isFinite) && (zoom as number) > 0
      ? { x: x as number, y: y as number, zoom: zoom as number }
      : undefined;
  } catch {
    return undefined;
  }
}

/** Writes this scene's viewport to localStorage whenever it changes; returns the unsubscribe. */
export function persistViewport(editor: BoardEditor, roomId: string, sceneId: string): () => void {
  let timer: number | undefined;
  const save = () => {
    timer = undefined;
    const { x, y, zoom } = editor.viewport.get();
    try {
      localStorage.setItem(key(roomId, sceneId), JSON.stringify({ x, y, zoom }));
    } catch {
      // Storage full or unavailable: the viewport just won't survive a reload.
    }
  };
  const unsubscribe = editor.viewport.subscribe(() => {
    window.clearTimeout(timer);
    timer = window.setTimeout(save, SAVE_DELAY);
  });
  const flush = () => {
    if (timer !== undefined) {
      window.clearTimeout(timer);
      save();
    }
  };
  window.addEventListener('pagehide', flush);
  return () => {
    flush();
    unsubscribe();
    window.removeEventListener('pagehide', flush);
  };
}

const FIT_PADDING = 48;

/**
 * Restores the viewport saved for this scene; a scene never shown here before opens on its
 * content instead. Call once the canvas is mounted.
 */
export function restoreViewport(editor: BoardEditor, roomId: string, sceneId: string): void {
  const saved = load(roomId, sceneId);
  const shown = saved
    ? editor.viewport.set(saved)
    : editor.viewport.zoomToFit({ padding: FIT_PADDING, maxZoom: 1 });
  void shown.catch(() => undefined);
}
