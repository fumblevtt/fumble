import { ExcalidrawElement, OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types';

export function hasChanges(
  prev: { id: string; versionNonce: number }[],
  next: ExcalidrawElement[] | readonly OrderedExcalidrawElement[],
): boolean {
  if (prev.length !== next.length) return true;

  for (const nextEl of next) {
    const prevEl = prev.find(e => e.id === nextEl.id);
    if (prevEl == null) {
      return true;
    }

    if (nextEl.versionNonce !== prevEl.versionNonce) {
      return true;
    }
  }

  // Find removed elements
  for (const prevEl of prev) {
    if (!next.find(e => e.id === prevEl.id)) {
      return true;
    }
  }

  return false;
}

