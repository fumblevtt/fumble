import type { TreeEntry } from '@fumblevtt/shared';
import { describe, expect, test } from 'bun:test';
import { canPasteInto } from './clipboard';

const entry = (path: string, isFolder = false): TreeEntry => {
  const parent = path.slice(0, path.lastIndexOf('/'));
  return {
    id: isFolder ? null : path,
    path,
    parentPath: parent || null,
    name: path.split('/').at(-1) ?? '',
    isFolder,
    updatedAt: 0,
  };
};

describe('canPasteInto', () => {
  const agent = entry('/Cell A/Smith.json');
  const cell = entry('/Cell A', true);
  const mine = (folder: string | null) => ({ playerId: 'me', folder });
  const theirs = (folder: string | null) => ({ playerId: 'them', folder });

  test('copies a character anywhere, including its own folder', () => {
    const copy = { action: 'copy' as const, playerId: 'me', path: agent.path };
    expect(canPasteInto(copy, agent, mine('/Cell A'))).toBe(true);
    expect(canPasteInto(copy, agent, mine(null))).toBe(true);
  });

  test('cutting into the same folder does nothing, so it is not offered', () => {
    const cut = { action: 'cut' as const, playerId: 'me', path: agent.path };
    expect(canPasteInto(cut, agent, mine('/Cell A'))).toBe(false);
    expect(canPasteInto(cut, agent, mine(null))).toBe(true);
  });

  test('a folder never goes into itself or its subfolders', () => {
    const copy = { action: 'copy' as const, playerId: 'me', path: cell.path };
    expect(canPasteInto(copy, cell, mine('/Cell A'))).toBe(false);
    expect(canPasteInto(copy, cell, mine('/Cell A/Sub'))).toBe(false);
    expect(canPasteInto(copy, cell, mine(null))).toBe(true);
  });

  test("copies go into other players' trees, even into a folder of the same name", () => {
    const copy = { action: 'copy' as const, playerId: 'me', path: cell.path };
    expect(canPasteInto(copy, cell, theirs('/Cell A'))).toBe(true);
    expect(canPasteInto(copy, cell, theirs(null))).toBe(true);
  });

  test('cut entries move into other trees, even their root', () => {
    const cut = { action: 'cut' as const, playerId: 'me', path: agent.path };
    expect(canPasteInto(cut, agent, theirs(null))).toBe(true);
  });

  test('nothing to paste without a clipboard entry', () => {
    expect(canPasteInto(null, agent, mine(null))).toBe(false);
    expect(
      canPasteInto({ action: 'copy', playerId: 'me', path: '/Gone.json' }, undefined, mine(null)),
    ).toBe(false);
  });
});
