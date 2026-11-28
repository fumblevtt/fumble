import { afterEach, describe, expect, test } from 'bun:test';
import type { ElementActions, PointerUpdate } from '@fumblevtt/shared';
import { createBoardSync } from './boardSync';

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

function setup() {
  const sent: (ElementActions | PointerUpdate)[] = [];
  const sync = createBoardSync(
    {
      sendElement: (action) => sent.push(action),
      sendPointer: (pointer) => sent.push(pointer),
    },
    60_000,
  );
  cleanups.push(() => sync.dispose());
  sync.pointer([0, 0]);
  sent.length = 0;
  return { sync, sent };
}

describe('board synchronization ordering', () => {
  test('coalesces changes and custom data, then sends the latest pointer', () => {
    const { sync, sent } = setup();
    sync.element(['update', 'a', { x: 10, customData: { ownerId: 'player' } }]);
    sync.element(['update', 'a', { y: 20, customData: { layerId: 'token' } }]);
    sync.pointer([1, 2]);
    sync.pointer([3, 4, 1]);
    expect(sent).toEqual([]);
    sync.flush();
    expect(sent).toEqual([
      ['update', 'a', { x: 10, y: 20, customData: { ownerId: 'player', layerId: 'token' } }],
      [3, 4, 1],
    ]);
  });

  test('drops a deleted element pending update without reordering other updates', () => {
    const { sync, sent } = setup();
    sync.element(['update', 'a', { x: 10 }]);
    sync.element(['update', 'b', { x: 20 }]);
    sync.element(['delete', 'a']);
    expect(sent).toEqual([
      ['update', 'b', { x: 20 }],
      ['delete', 'a'],
    ]);
    sync.flush();
    expect(sent).toHaveLength(2);
  });
});
