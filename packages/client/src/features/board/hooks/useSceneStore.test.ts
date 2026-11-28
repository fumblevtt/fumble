import type { LayeredElement } from '@fumblevtt/shared';
import { describe, expect, test } from 'bun:test';
import { createSceneStore } from './useSceneStore';

const stored = {
  id: 'e',
  x: 0,
  customData: { layerId: 'token', ownerId: 'p' },
} as unknown as LayeredElement;

describe('createSceneStore', () => {
  test('loads copies, and merges custom data on updates as the server does', () => {
    const store = createSceneStore();
    store.load({ elements: [stored], files: {} });
    store.apply(['update', 'e', { x: 3, customData: { layerId: 'gm' } }]);

    expect(store.get('e')).toMatchObject({ x: 3, customData: { layerId: 'gm', ownerId: 'p' } });
    expect(stored.x).toBe(0);
    store.apply(['delete', 'e']);
    expect(store.elements()).toEqual([]);
  });

  test('lists elements in stacking order, also after an index changes', () => {
    const at = (id: string, index: string) => ({ ...stored, id, index }) as LayeredElement;
    const store = createSceneStore();
    // By character code, 'Z' sorts before 'a', unlike in locale order.
    store.load({ elements: [at('low', 'a0'), at('high', 'aZ'), at('mid', 'a1')], files: {} });
    expect(store.elements().map((element) => element.id)).toEqual(['low', 'mid', 'high']);

    store.apply(['update', 'low', { index: 'b0' } as Partial<LayeredElement>]);
    expect(store.elements().map((element) => element.id)).toEqual(['mid', 'high', 'low']);
  });
});
