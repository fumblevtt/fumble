import { describe, expect, test } from 'bun:test';
import { MIN_PANE_HEIGHT, type Pane, resizePanes } from './panes';

const pane = (key: string, height: number, open = true, min = MIN_PANE_HEIGHT): Pane => ({
  key,
  height,
  min,
  open,
});

describe('resizePanes', () => {
  test('moves the height between the two sections next to the sash', () => {
    const panes = [pane('main', 500), pane('players', 100), pane('links', 100)];
    expect(resizePanes(panes, 1, -50)).toEqual({ main: 450, players: 150 });
    expect(resizePanes(panes, 2, 20)).toEqual({ players: 120, links: 80 });
  });

  test('takes from the next section once the nearest is at its minimum', () => {
    const panes = [pane('main', 500), pane('players', 80), pane('links', 100)];
    expect(resizePanes(panes, 2, -100)).toEqual({
      players: MIN_PANE_HEIGHT,
      main: 500 - 86,
      links: 200,
    });
  });

  test('never shrinks a section below the minimum', () => {
    const panes = [pane('main', 100), pane('players', 100)];
    expect(resizePanes(panes, 1, 1000)).toEqual({ main: 134, players: MIN_PANE_HEIGHT });
    expect(resizePanes(panes, 1, -1000)).toEqual({ main: MIN_PANE_HEIGHT, players: 134 });
  });

  test('keeps a section tall enough for its own minimum', () => {
    const panes = [pane('main', 300), pane('links', 120, true, 90)];
    expect(resizePanes(panes, 1, 1000)).toEqual({ main: 330, links: 90 });
  });

  test('keeps the total height', () => {
    const panes = [pane('a', 300), pane('b', 70), pane('c', 120), pane('d', 66)];
    const total = panes.reduce((sum, { height }) => sum + height, 0);
    for (const sash of [1, 2, 3]) {
      for (const delta of [-400, -30, 5, 400]) {
        const next = resizePanes(panes, sash, delta);
        const after = panes.reduce((sum, { key, height }) => sum + (next[key] ?? height), 0);
        expect(after).toBe(total);
      }
    }
  });

  test('reaches across collapsed sections', () => {
    const panes = [pane('main', 400), pane('players', 22, false), pane('links', 100)];
    expect(resizePanes(panes, 1, -40)).toEqual({ main: 360, links: 140 });
    expect(resizePanes(panes, 2, -40)).toEqual({ main: 360, links: 140 });
  });

  test('does nothing without an open section on both sides or without room', () => {
    expect(resizePanes([pane('main', 22, false), pane('players', 300)], 1, 50)).toEqual({});
    expect(resizePanes([pane('main', 300), pane('players', 22, false)], 1, -50)).toEqual({});
    expect(resizePanes([pane('main', 66), pane('players', 66)], 1, 50)).toEqual({});
    expect(resizePanes([pane('main', 40), pane('players', 300)], 1, -50)).toEqual({});
    expect(resizePanes([pane('main', 300), pane('players', 300)], 1, 0)).toEqual({});
  });
});
