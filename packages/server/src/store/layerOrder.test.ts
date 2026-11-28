import { type LayeredElement, Layers } from '@fumblevtt/shared';
import { describe, expect, test } from 'bun:test';
import { layerOrderFixes } from './layerOrder';

const element = (id: string, index: string, layerId: Layers) =>
  ({ id, index, customData: { layerId } }) as unknown as LayeredElement;

const stacked = (elements: LayeredElement[], fixes: Map<string, string>) =>
  elements
    .map((one) => ({ id: one.id, index: fixes.get(one.id) ?? one.index! }))
    .sort((a, b) => (a.index < b.index ? -1 : 1))
    .map((one) => one.id);

describe('layerOrderFixes', () => {
  const scene = [
    element('map', 'a0', Layers.Background),
    element('note', 'a1', Layers.GM),
    element('token', 'a2', Layers.Token),
  ];

  test('leaves a scene alone whose layers are in order', () => {
    expect(layerOrderFixes(scene).size).toBe(0);
  });

  test('moves only the element brought in front of a higher layer, to the top of its own', () => {
    const moved = [...scene, element('map2', 'a3', Layers.Background)];
    const fixes = layerOrderFixes(moved);
    expect([...fixes.keys()]).toEqual(['map2']);
    expect(stacked(moved, fixes)).toEqual(['map', 'map2', 'note', 'token']);
  });

  test('moves only a token sent behind the background, to the bottom of its layer', () => {
    const moved = [element('token2', 'Zz', Layers.Token), ...scene];
    const fixes = layerOrderFixes(moved);
    expect([...fixes.keys()]).toEqual(['token2']);
    expect(stacked(moved, fixes)).toEqual(['map', 'note', 'token2', 'token']);
  });

  test('sorts a mixed up scene into bands, keeping each layer in its order, and repairs missing indices', () => {
    const mixed = [
      element('token', 'a0', Layers.Token),
      element('map', 'a1', Layers.Background),
      element('note', 'a2', Layers.GM),
      element('map2', 'a3', Layers.Background),
      { ...element('token2', 'a4', Layers.Token), index: null } as unknown as LayeredElement,
    ];
    const fixes = layerOrderFixes(mixed);
    // Without an index, an element goes to the bottom of its layer.
    expect(stacked(mixed, fixes)).toEqual(['map', 'map2', 'note', 'token2', 'token']);
  });

  test('moves the changed element rather than one it ties with, and leaves it alone when it fits', () => {
    const tie = [element('note', 'a3', Layers.GM), element('token', 'a2', Layers.Token)];
    expect([...layerOrderFixes(tie, 'note').keys()]).toEqual(['note']);
    expect([...layerOrderFixes(tie, 'token').keys()]).toEqual(['token']);
    expect(layerOrderFixes(scene, 'note').size).toBe(0);
  });
});
