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
});
