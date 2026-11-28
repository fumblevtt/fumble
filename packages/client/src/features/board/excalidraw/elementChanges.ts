import type { DurableIncrement } from '@excalidraw/excalidraw/element/store';
import type { OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types';

export type ElementChange =
  | { type: 'create'; id: string; element: OrderedExcalidrawElement }
  | {
      type: 'update';
      id: string;
      changes: Partial<OrderedExcalidrawElement>;
      element: OrderedExcalidrawElement;
    }
  | { type: 'delete'; id: string };

// Asked for before and after the commit of the same increment.
const changesByIncrement = new WeakMap<DurableIncrement, readonly ElementChange[]>();

export function elementChangesOf(increment: DurableIncrement): readonly ElementChange[] {
  const cached = changesByIncrement.get(increment);
  if (cached) return cached;

  const { added, removed, updated } = increment.delta.elements;
  const latest = increment.change.elements;
  const changes: ElementChange[] = [];
  for (const id of Object.keys(added)) {
    const element = latest[id];
    if (element) changes.push({ type: 'create', id, element });
  }
  for (const [id, delta] of Object.entries(updated)) {
    const element = latest[id];
    if (!element) continue;
    const { version, versionNonce, updated: at } = element;
    changes.push({
      type: 'update',
      id,
      changes: { ...delta.inserted, version, versionNonce, updated: at },
      element,
    });
  }
  for (const id of Object.keys(removed)) changes.push({ type: 'delete', id });

  changesByIncrement.set(increment, changes);
  return changes;
}
