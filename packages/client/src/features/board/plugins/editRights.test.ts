import type { OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { LayeredElement } from '@fumblevtt/shared';
import { describe, expect, test } from 'bun:test';
import { type BoardViewer, editRightOf, isMove, mayChange } from './editRights';

const player: BoardViewer = {
  userId: 'player',
  canDraw: true,
  canEditAll: false,
  canManageTokens: false,
  canMoveOwnTokens: true,
};
const admin: BoardViewer = { ...player, userId: 'gm', canManageTokens: true, canEditAll: true };

const element = (customData: LayeredElement['customData']) =>
  ({ id: 'e', type: 'image', locked: false, customData }) as unknown as LayeredElement;
const token = (ownerId: string) =>
  element({ ownerId, token: { templateId: null, appearance: {} as never } });
const board = (stored: LayeredElement) => stored as unknown as OrderedExcalidrawElement;

describe('edit rights', () => {
  test('players edit their drawings, move their tokens, and touch nothing else', () => {
    expect(editRightOf(element({ ownerId: 'player' }), player)).toBe('edit');
    expect(editRightOf(token('player'), player)).toBe('move');
    expect(editRightOf(token('other'), player)).toBe('none');
    expect(editRightOf(element({ ownerId: 'other' }), player)).toBe('none');
  });

  test('without drawing, own drawings may only be moved', () => {
    expect(editRightOf(element({ ownerId: 'player' }), { ...player, canDraw: false })).toBe('move');
  });

  test('roles that may not move tokens get none, admins edit everything', () => {
    expect(editRightOf(token('player'), { ...player, canMoveOwnTokens: false })).toBe('none');
    expect(editRightOf(token('other'), admin)).toBe('edit');
    expect(editRightOf(element({ ownerId: 'other' }), admin)).toBe('edit');
  });

  test('nothing is anyone’s before the viewer is known', () => {
    expect(editRightOf(element({}), { ...player, userId: undefined })).toBe('none');
  });
});

describe('moves', () => {
  test('position and what the editor changes on its own count as a move', () => {
    expect(isMove({ x: 1, y: 2, version: 3, versionNonce: 4, updated: 5 })).toBe(true);
    expect(isMove({ x: 5, boundElements: null, status: 'saved' })).toBe(true);
    expect(isMove({ x: 5, created: 1 })).toBe(true);
  });

  test('size, rotation and style do not', () => {
    expect(isMove({ x: 1, width: 120 })).toBe(false);
    expect(isMove({ angle: 1 as never })).toBe(false);
    expect(isMove({ strokeColor: 'red' })).toBe(false);
  });
});

describe('changes a viewer may make', () => {
  const update = (changes: Partial<OrderedExcalidrawElement>, stored: LayeredElement) =>
    ({ type: 'update', id: 'e', changes, element: board(stored) }) as const;

  test('a token may be moved by its owner, but not resized or deleted', () => {
    const own = token('player');
    expect(mayChange(update({ x: 1 }, own), own, player)).toBe(true);
    expect(mayChange(update({ width: 9 }, own), own, player)).toBe(false);
    expect(mayChange({ type: 'delete', id: 'e' }, own, player)).toBe(false);
  });

  test('only token managers create tokens, only drawers create drawings', () => {
    const create = (stored: LayeredElement) =>
      ({ type: 'create', id: 'e', element: board(stored) }) as const;
    expect(mayChange(create(token('player')), undefined, player)).toBe(false);
    expect(mayChange(create(token('player')), undefined, admin)).toBe(true);
    expect(mayChange(create(element({})), undefined, player)).toBe(true);
    expect(mayChange(create(element({})), undefined, { ...player, canDraw: false })).toBe(false);
  });

  test('the stored owner counts, so a change cannot claim an element', () => {
    const others = element({ ownerId: 'other' });
    const claim = update({ customData: { ownerId: 'player' } } as never, others);
    expect(mayChange(claim, others, player)).toBe(false);
  });
});
