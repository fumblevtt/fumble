import type { DurableIncrement } from '@excalidraw/excalidraw/element/store';
import type { OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import { describe, expect, test } from 'bun:test';
import { elementChangesOf } from './elementChanges';

const element = (id: string, extra: object = {}) =>
  ({
    id,
    x: 0,
    version: 2,
    versionNonce: 7,
    updated: 9,
    ...extra,
  }) as unknown as OrderedExcalidrawElement;

const increment = (delta: { added?: object; removed?: object; updated?: object }, latest: object) =>
  ({
    change: { elements: latest },
    delta: { elements: { added: {}, removed: {}, updated: {}, ...delta } },
  }) as unknown as DurableIncrement;

describe('elementChangesOf', () => {
  test('adds create elements whole, updates with their changed fields and version, deletes', () => {
    const created = element('a');
    const moved = element('b', { x: 5 });
    const changes = elementChangesOf(
      increment(
        {
          added: { a: {} },
          updated: { b: { deleted: { x: 0 }, inserted: { x: 5 } } },
          removed: { c: {} },
        },
        { a: created, b: moved, c: element('c', { isDeleted: true }) },
      ),
    );

    expect(changes).toEqual([
      { type: 'create', id: 'a', element: created },
      {
        type: 'update',
        id: 'b',
        changes: { x: 5, version: 2, versionNonce: 7, updated: 9 },
        element: moved,
      },
      { type: 'delete', id: 'c' },
    ]);
  });

  test('works the changes out once per increment', () => {
    const once = increment({ added: { a: {} } }, { a: element('a') });
    expect(elementChangesOf(once)).toBe(elementChangesOf(once));
  });
});
