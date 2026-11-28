import type { LayeredElement } from '@fumblevtt/shared';
import { describe, expect, test } from 'bun:test';
import { type BoardViewer, toBoardElement } from './tokens';

const player: BoardViewer = {
  userId: 'player',
  canEditAll: false,
  canManageTokens: false,
  canMoveOwnTokens: true,
  tokenFiles: {},
};

const element = (customData: LayeredElement['customData']) =>
  ({ id: 'e', type: 'image', locked: false, customData }) as unknown as LayeredElement;

const token = (ownerId: string) =>
  element({ ownerId, token: { templateId: null, appearance: {} as never } });

const isLocked = (target: LayeredElement, viewer: BoardViewer) =>
  toBoardElement(target, viewer).locked;

describe('locking elements a viewer cannot change', () => {
  test('players can grab their own token and drawings, not anyone else’s', () => {
    expect(isLocked(token('player'), player)).toBe(false);
    expect(isLocked(element({ ownerId: 'player' }), player)).toBe(false);
    expect(isLocked(token('other'), player)).toBe(true);
    expect(isLocked(element({ ownerId: 'other' }), player)).toBe(true);
  });

  test('a token stays locked for an owner whose role may not move tokens', () => {
    expect(isLocked(token('player'), { ...player, canMoveOwnTokens: false })).toBe(true);
  });

  test('nothing without an owner is grabbable before the viewer is known', () => {
    expect(isLocked(element({}), { ...player, userId: undefined })).toBe(true);
  });

  test('admins change every token, and everything when they may draw', () => {
    const admin = { ...player, userId: 'gm', canManageTokens: true };
    expect(isLocked(token('other'), admin)).toBe(false);
    expect(isLocked(element({ ownerId: 'other' }), admin)).toBe(true);
    expect(isLocked(element({ ownerId: 'other' }), { ...admin, canEditAll: true })).toBe(false);
  });

  test('an element locked on purpose stays locked', () => {
    expect(isLocked({ ...token('player'), locked: true }, player)).toBe(true);
  });
});
