import type { OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { LayeredElement } from '@fumblevtt/shared';
import { describe, expect, test } from 'bun:test';
import { toElementAction } from './elementActions';

const stored = {
  id: 'e',
  x: 0,
  customData: { layerId: 'token', ownerId: 'p' },
} as unknown as LayeredElement;
const board = (element: object) => element as OrderedExcalidrawElement;

describe('toElementAction', () => {
  test('creates and deletes as they are', () => {
    expect(toElementAction({ type: 'create', id: 'e', element: board(stored) }, undefined)).toEqual(
      ['create', 'e', stored],
    );
    expect(toElementAction({ type: 'delete', id: 'e' }, stored)).toEqual(['delete', 'e']);
  });

  test('sends custom data whole, as the server keeps it whole', () => {
    const change = { customData: { layerId: 'gm' } } as Partial<OrderedExcalidrawElement>;
    expect(
      toElementAction({ type: 'update', id: 'e', changes: change, element: board(stored) }, stored),
    ).toEqual(['update', 'e', { customData: { layerId: 'gm', ownerId: 'p' } }]);
  });

  test('drops updates to elements the store does not know', () => {
    const update = { type: 'update', id: 'e', changes: { x: 1 }, element: board(stored) } as const;
    expect(toElementAction(update, undefined)).toBeNull();
  });
});
