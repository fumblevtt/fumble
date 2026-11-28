import type { ElementActions, LayeredElement, PointerUpdate } from '@fumblevtt/shared';

/** Receivers animate pointers and elements over the same time. */
export const SYNC_INTERVAL = 50;

/** Custom data is merged too, as the server does. */
function mergeUpdates(
  previous: Partial<LayeredElement>,
  next: Partial<LayeredElement>,
): Partial<LayeredElement> {
  const merged = { ...previous, ...next };
  if (previous.customData || next.customData) {
    merged.customData = { ...previous.customData, ...next.customData };
  }
  return merged;
}

// Creates and deletes go out at once, after pending updates, to keep the order; the pointer rides along so it moves with what it drags.
export function createBoardSync(
  {
    sendElement,
    sendPointer,
  }: {
    sendElement: (action: ElementActions) => void;
    sendPointer: (pointer: PointerUpdate) => void;
  },
  interval = SYNC_INTERVAL,
) {
  const updates = new Map<string, Partial<LayeredElement>>();
  let pointer: PointerUpdate | null = null;
  let lastFlush = -Infinity;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    lastFlush = Date.now();
    for (const [id, update] of updates) sendElement(['update', id, update]);
    updates.clear();
    if (pointer) sendPointer(pointer);
    pointer = null;
  };

  const schedule = () => {
    if (timer !== null) return;
    const wait = lastFlush + interval - Date.now();
    if (wait <= 0) flush();
    else timer = setTimeout(flush, wait);
  };

  return {
    element(action: ElementActions) {
      const [type, id] = action;
      if (type === 'update') {
        const pending = updates.get(id);
        updates.set(id, pending ? mergeUpdates(pending, action[2]) : action[2]);
        schedule();
        return;
      }
      if (type === 'delete') updates.delete(id);
      if (updates.size > 0) flush();
      sendElement(action);
    },
    pointer(position: PointerUpdate) {
      pointer = position;
      schedule();
    },
    flush: () => {
      if (updates.size > 0 || pointer) flush();
    },
    dispose() {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      updates.clear();
      pointer = null;
    },
  };
}
