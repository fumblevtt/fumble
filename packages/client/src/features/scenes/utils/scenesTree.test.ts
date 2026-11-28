import { describe, expect, test } from 'bun:test';
import type { TreeEntry } from '@fumblevtt/shared';
import { getVisibleTreeItems } from '@client/components/Explorer/tree';
import { canCopyInto, canMoveInto, getVisibleSceneItems, toSceneTreeItems } from './scenesTree';

const entries: TreeEntry[] = [
  {
    id: 'outside',
    path: '/Outside.excalidraw',
    parentPath: null,
    name: 'Outside',
    isFolder: false,
    updatedAt: 0,
  },
  { id: null, path: '/A', parentPath: null, name: 'A', isFolder: true, updatedAt: 0 },
  { id: null, path: '/A/B', parentPath: '/A', name: 'B', isFolder: true, updatedAt: 0 },
  {
    id: 'inside',
    path: '/A/B/Inside.excalidraw',
    parentPath: '/A/B',
    name: 'Inside',
    isFolder: false,
    updatedAt: 0,
  },
];

describe('scene trees', () => {
  test('scene moves refuse the current parent and descendants but copies allow the current parent', () => {
    const folder = toSceneTreeItems(entries, 'room').find((entry) => entry.path === '/A');
    if (!folder) throw new Error('Missing fixture folder');
    expect(canMoveInto(folder, null)).toBe(false);
    expect(canCopyInto(folder, null)).toBe(true);
    expect(canMoveInto(folder, '/A/B')).toBe(false);
    expect(canCopyInto(folder, '/A')).toBe(false);
    expect(canMoveInto(folder, '/Another')).toBe(true);
  });

  test('scene and note trees reveal descendants only through expanded ancestors', () => {
    const scenes = toSceneTreeItems(entries, 'room');
    const expanded = new Set(['/A', '/A/B']);
    expect(getVisibleSceneItems(scenes, expanded).map((entry) => entry.path)).toEqual([
      '/A',
      '/A/B',
      '/A/B/Inside.excalidraw',
      '/Outside.excalidraw',
    ]);
    expect(getVisibleTreeItems(entries, expanded).map((entry) => entry.path)).toEqual(
      getVisibleSceneItems(scenes, expanded).map((entry) => entry.path),
    );
    expect(getVisibleSceneItems(scenes, new Set(['/A/B'])).map((entry) => entry.path)).toEqual([
      '/A',
      '/Outside.excalidraw',
    ]);
  });
});
