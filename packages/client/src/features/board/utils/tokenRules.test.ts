import { describe, expect, test } from 'bun:test';
import { playerTokenChange } from './tokenRules';

describe('playerTokenChange', () => {
  test('keeps a plain move with its version fields', () => {
    expect(playerTokenChange({ x: 10, y: 20, version: 3, versionNonce: 7, updated: 1 })).toEqual({
      type: 'move',
      move: { x: 10, y: 20, version: 3, versionNonce: 7, updated: 1 },
    });
  });

  test('moves a token whose portrait the board swapped in, without sending the swap', () => {
    expect(
      playerTokenChange({ x: 10, y: 20, version: 3, fileId: 'vtt-token:render:a' as never }),
    ).toEqual({ type: 'move', move: { x: 10, y: 20, version: 3 } });
  });

  test('ignores changes the board makes for display only', () => {
    expect(playerTokenChange({ version: 3, versionNonce: 7 })).toEqual({ type: 'ignored' });
    expect(playerTokenChange({ status: 'saved', locked: false, version: 4 })).toEqual({
      type: 'ignored',
    });
    expect(playerTokenChange({ x: 5, boundElements: null, version: 5 })).toEqual({
      type: 'move',
      move: { x: 5, version: 5 },
    });
  });

  test('refuses a resize, even when it also moves the token', () => {
    expect(playerTokenChange({ x: 10, width: 120, version: 3 })).toEqual({ type: 'refused' });
  });

  test('refuses restyles', () => {
    expect(playerTokenChange({ angle: 1 as never })).toEqual({ type: 'refused' });
  });
});
